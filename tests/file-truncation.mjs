// A file too large for the reader is cut short. That is defensible; doing it
// in silence is not, because a VCF that loses its tail still counts, filters
// and plots, and every number downstream is wrong with nothing on screen to
// say so. This pins the disclosure.
import { chromium } from "@playwright/test";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const CAP = 50 * 1024 * 1024;
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));

// Playwright refuses in-memory buffers above 50 MB, which is exactly the size
// in question, so the oversize case goes through a real file on disk.
const huge = path.join(os.tmpdir(), "biolang-truncation-huge.csv");
const oversize = Buffer.alloc(CAP + 1, 0x41);
oversize.write("id,value\n", 0);
await fs.writeFile(huge, oversize);

try {
  await page.goto("http://127.0.0.1:3000/workbench.html");
  await page.locator('[data-tab="files"]').click();

  // One byte over the cap is the whole point: at the cap nothing is lost and
  // nothing should be claimed.
  await page.locator("#file-input").setInputFiles(huge);

  // The console lives on the editor tab, so wait on the card, which is on the
  // tab the file was just dropped into.
  await page.locator("#file-grid").getByText("incomplete", { exact: false })
    .waitFor({ timeout: 120_000 });
  const output = await page.locator("#editor-output").textContent();
  if (!output.includes("Truncated biolang-truncation-huge.csv")) {
    throw new Error(`no truncation notice in the console: ${output}`);
  }
  if (!output.includes("Results from this file are incomplete")) {
    throw new Error(`truncation notice did not explain the consequence: ${output}`);
  }
  // Rounding must never make the loss disappear: reporting the two totals
  // renders a one-byte overflow as "50.0 MB of 50.0 MB".
  if (!output.includes("1 B not read")) {
    throw new Error(`truncation notice hid the size of the loss: ${output}`);
  }

  // The console message scrolls away; the file card has to keep saying it.
  const card = await page.locator("#file-grid").innerText();
  if (!card.includes("incomplete")) {
    throw new Error(`file card did not mark the file incomplete: ${card}`);
  }

  // A file within the cap must not be labelled.
  await page.locator("#file-input").setInputFiles({
    name: "small.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("id,value\n1,2\n"),
  });
  await page.getByText("small.csv").waitFor();
  const after = await page.locator("#file-grid").innerText();
  if (after.split("incomplete").length - 1 !== 1) {
    throw new Error(`a file within the cap was marked incomplete: ${after}`);
  }

  if (errors.length) throw new Error(`Browser errors: ${errors.join("; ")}`);
  console.log("file truncation is disclosed in the console and on the file card");
} finally {
  await browser.close();
  await fs.rm(huge, { force: true });
}
