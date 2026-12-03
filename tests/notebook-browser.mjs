// End-to-end cover for the browser notebook.
//
// notebook-format.mjs checks the .bln parser and notebook-wasm-smoke.mjs
// checks the module boots in node. Neither loads the page, so nothing until
// now exercised the part a user actually touches: opening a notebook,
// attaching data, running a cell against it, and saving the result back.
//
// Needs the site built and served on 127.0.0.1:3000 (npm run build, npm run serve).
import { chromium } from "@playwright/test";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const ORIGIN = "http://127.0.0.1:3000";
const tmp = os.tmpdir();
const notebook = "# Probe\n\nSome prose with *emphasis*.\n\n```biolang\nlet x = 21\nx * 2\n```\n";
const blnPath = path.join(tmp, "biolang-notebook-probe.bln");
const csvPath = path.join(tmp, "biolang-notebook-probe.csv");
const savedPath = path.join(tmp, "biolang-notebook-saved.bln");
// The page is served from the built site (dist), so the probe goes there.
const remotePath = path.resolve(process.env.BL_SITE_DIR || "dist", "notebook", "_notebook-browser-test.bln");

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
// Headless Chromium never settles showSaveFilePicker, so save is exercised on
// the download path -- the one Firefox and Safari take in any case.
await page.addInitScript(() => { delete window.showSaveFilePicker; });
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
page.on("console", (message) => { if (message.type() === "error") errors.push("console: " + message.text()); });

function fail(message) { throw new Error(message); }

try {
  await fs.writeFile(blnPath, notebook);
  await fs.writeFile(csvPath, "a,b\n1,2\n3,4\n5,6\n");
  await fs.writeFile(remotePath, "# Remote\n\n```biolang\n7 * 6\n```\n");

  // 1. A notebook loaded by URL. The form lives on the welcome panel, so this
  //    has to run before anything else opens.
  await page.goto(`${ORIGIN}/notebook/`, { waitUntil: "networkidle" });
  await page.locator("#url-input").fill(`${ORIGIN}/notebook/_notebook-browser-test.bln`);
  await page.locator("#url-form").evaluate((form) => form.requestSubmit());
  await page.locator("#notebook-panel").waitFor({ timeout: 15_000 });
  if (await page.locator("#cells > *").count() !== 2) fail("URL notebook did not load two cells");

  // 2. A notebook opened from disk.
  await page.goto(`${ORIGIN}/notebook/`, { waitUntil: "networkidle" });
  await page.locator("#notebook-file-input").setInputFiles(blnPath);
  await page.locator("#notebook-panel").waitFor({ timeout: 15_000 });
  const title = await page.locator("#notebook-title").innerText();
  if (!title.includes("biolang-notebook-probe.bln")) fail(`unexpected title: ${title}`);
  if (await page.locator("#cells > *").count() !== 2) fail("local notebook did not split into two cells");

  const firstCodeEditor = page.locator("#cells textarea.nb-editor").first();
  const originalCode = await firstCodeEditor.inputValue();
  await firstCodeEditor.fill("let x = [1, 2");
  await page.locator(".nb-diagnostics").filter({ hasText: /Line 1:/ }).waitFor({ timeout: 15_000 });
  await firstCodeEditor.fill(originalCode);
  await page.locator(".nb-diagnostics").waitFor({ state: "hidden", timeout: 15_000 });

  // 3. Saving returns exactly what was opened. Checked before anything is
  //    edited, because a notebook that drifts on a round-trip silently
  //    rewrites the reader's file.
  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: 20_000 }),
    page.locator("#save-button").click(),
  ]);
  await download.saveAs(savedPath);
  const saved = await fs.readFile(savedPath, "utf8");
  if (saved !== notebook) {
    fail(`save did not round-trip.\n  opened: ${JSON.stringify(notebook)}\n  saved:  ${JSON.stringify(saved)}`);
  }

  // 4. Attached data has to reach the runtime, not just the file list.
  await page.locator("#data-file-input").setInputFiles(csvPath);
  await page.locator("#add-code-button").click();
  const editors = page.locator("#cells textarea");
  await editors.nth(await editors.count() - 1)
    .fill(`nrow(read_csv("${path.basename(csvPath)}"))`);

  // The statistics workshop notebooks import their teaching package. Browser
  // data support is incomplete if the attached file works but package-backed
  // cells still fail.
  await page.locator("#add-code-button").click();
  await editors.nth(await editors.count() - 1)
    .fill('import "statistics" as stat\nstat.show(stat.explore([1, 2, 3]), {format: "raw"}).kind');

  // 5. Running everything boots the kernel on first use and runs the
  //    prerequisite cell before the one that depends on it.
  await page.locator("#run-all-button").click();
  const deadline = Date.now() + 180_000;
  let rendered = "";
  let done = false;
  while (Date.now() < deadline && !done) {
    rendered = await page.locator("#cells").innerText();
    done = rendered.includes("42") && /\b3\b/.test(rendered.split("42").pop()) && rendered.includes("numeric");
    if (!done && /\berror\b/i.test(rendered)) fail(`a cell reported an error:\n${rendered}`);
    if (!done) await page.waitForTimeout(1000);
  }
  if (!rendered.includes("42")) fail(`the code cell did not evaluate:\n${rendered}`);
  if (!/\b3\b/.test(rendered.split("42").pop())) {
    fail(`read_csv did not see the attached file:\n${rendered}`);
  }
  if (!rendered.includes("numeric")) fail(`the browser statistics package did not import:\n${rendered}`);

  if (errors.length) fail(`browser errors: ${errors.join("; ")}`);
  console.log("notebook browser tests passed: url load, live diagnostics, file open, save round-trip, attach, package import, execute");
} finally {
  await browser.close();
  await Promise.all([blnPath, csvPath, savedPath, remotePath].map((f) => fs.rm(f, { force: true })));
}
