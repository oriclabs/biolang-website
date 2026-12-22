import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { expect, test } from "@playwright/test";

// These are about the BioLang examples; the pages show JavaScript first.
test.beforeEach(async ({ context, baseURL }) => {
  await context.addCookies([{ name: "biolang_language", value: "biolang", url: baseURL }]);
});

/**
 * Run buttons must be enabled for every pack problem that runs in the browser.
 *
 * The playground decides this by scanning a block for calls to builtins the
 * WASM build lacks. It used to scan comments and string literals too, so prose
 * like `renders as "DNA(ACGT)"` or `appears at least twice (counting ...)` read
 * as calls to missing functions, and the block was disabled with a tooltip
 * claiming it needed file I/O or the network. Nothing about it was true, and it
 * silently took away the ability to run correct examples.
 *
 * The pages are discovered rather than listed. This used to name three
 * Stronghold pages by hand, which covered them well and the other thirty not at
 * all — a whole section could ship with every button dead and nothing would
 * notice. Sections are generated from the packs, so the list has to be too.
 *
 * Note what this deliberately does *not* do: click Run on every block. Whether
 * the answers are right is settled by tests/run_pack_wasm.mjs, which puts all
 * of them through the same WASM module in about twenty seconds. Repeating that
 * through a browser would take roughly forty minutes to re-test the identical
 * code path, and a suite that slow is one people switch off. What only a
 * browser can show is that the button exists, is enabled, and is wired to
 * something that produces output — and that is a property of the page, not of
 * each block on it.
 */

const websiteRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const examplesRoot = path.join(websiteRoot, "docs", "examples");
const biolangRoot = process.env.BIOLANG_SOURCE
  ? path.resolve(process.env.BIOLANG_SOURCE)
  : path.resolve(websiteRoot, "..", "biolang");
const packsRoot = path.join(biolangRoot, "packs");

/**
 * Problems the manifests declare as needing the network. Their Run buttons are
 * *supposed* to open the Playground or, for a service that refuses web pages,
 * be disabled, so they are the one legitimate exception, read from the manifests
 * rather than listed here so a new one does not have to be remembered.
 */
function networkProblemIds() {
  const ids = new Set();
  for (const pack of fs.readdirSync(packsRoot, { withFileTypes: true })) {
    if (!pack.isDirectory()) continue;
    const manifest = path.join(packsRoot, pack.name, "pack.toml");
    if (!fs.existsSync(manifest)) continue;
    for (const block of fs.readFileSync(manifest, "utf8").split("[[problem]]").slice(1)) {
      const id = block.match(/id = "([^"]+)"/);
      if (id && /^network = true/m.test(block)) ids.add(id[1].toLowerCase());
    }
  }
  return ids;
}

const NETWORK = networkProblemIds();

/**
 * Packs whose pages carry their source, and therefore have Run buttons at all.
 *
 * A pack that sets `publish_source = false` renders coverage without code, so
 * there is no block to offer a button for and nothing here to check. Read from
 * the manifest rather than listed, for the same reason the network ids are.
 */
function publishingPacks() {
  const packs = new Set();
  for (const pack of fs.readdirSync(packsRoot, { withFileTypes: true })) {
    if (!pack.isDirectory()) continue;
    const manifest = path.join(packsRoot, pack.name, "pack.toml");
    if (!fs.existsSync(manifest)) continue;
    if (!/^publish_source = false$/m.test(fs.readFileSync(manifest, "utf8"))) {
      packs.add(pack.name);
    }
  }
  return packs;
}

const PUBLISHING = publishingPacks();

/** Every generated pack section page, as a served URL. */
function sectionPages() {
  const pages = [];
  for (const pack of fs.readdirSync(examplesRoot, { withFileTypes: true })) {
    if (!pack.isDirectory()) continue;
    if (!PUBLISHING.has(pack.name)) continue;
    for (const file of fs.readdirSync(path.join(examplesRoot, pack.name))) {
      // `all.html` repeats every section on one page; skipping it keeps the
      // suite from checking the same blocks twice.
      if (!file.endsWith(".html") || file === "all.html") continue;
      pages.push(`/docs/examples/${pack.name}/${file}`);
    }
  }
  return pages.sort();
}

const PAGES = sectionPages();

test("the section pages were found at all", () => {
  // A generation failure would otherwise show up as a suite that passes by
  // testing nothing. Skipped rather than failed when every pack withholds its
  // source: there are then legitimately no pages with buttons to check, and a
  // red suite for that would be noise rather than signal.
  test.skip(PUBLISHING.size === 0, "no pack publishes its source");
  expect(PAGES.length).toBeGreaterThan(20);
});

for (const url of PAGES) {
  const name = url.split("/").slice(-2).join("/");
  test(`every block on ${name} offers Run`, async ({ page }) => {
    await page.goto(url);
    // Buttons are attached after the builtin catalog is fetched.
    await expect(page.locator(".bl-run-btn").first()).toBeVisible({ timeout: 30_000 });

    const disabled = await page.evaluate(() =>
      [...document.querySelectorAll("section[id]")]
        .filter((s) => {
          const button = s.querySelector(".bl-run-btn");
          return button && button.disabled;
        })
        .map((s) => s.id),
    );

    const unexpected = disabled.filter((id) => !NETWORK.has(id));
    expect(unexpected, `disabled Run buttons: ${unexpected.join(", ")}`).toEqual([]);
  });
}

test("a block whose comment mentions a call still offers Run", async ({ page }) => {
  // This used to point at a Rosalind section page. Those pages no longer carry
  // their source, so the fixture moved to a block with the same shape and a
  // sharper one: its comment names `read_csv(`, which the browser build does
  // not have, while the code itself never calls it.
  //
  // The regression is a button wrongly *disabled*, so that is what is asserted.
  // Whether the block produces the right answer is settled by the WASM suite.
  await page.goto("/docs/language/style.html");

  const block = page.locator("pre", { hasText: 'read_csv("missing.csv")' }).first();
  await block.scrollIntoViewIfNeeded();
  const button = block.locator("xpath=..").locator(".bl-run-btn").first();
  await expect(button).toBeEnabled({ timeout: 30_000 });
});

test("both languages refuse what a browser cannot do, and nothing offers to run a mistake or a comment", async ({ page }) => {
  // One that only saves runs without that step, and says so before and after.
  await page.goto("/docs/reference/table.html");
  const writes = page.locator(".code-tab-pane[data-lang='JavaScript']", { hasText: "bl.writeCsv(" }).filter({ hasNotText: /read(Text|Lines|Csv)\(/ }).first();
  await expect(writes.locator(".code-not-saved")).toContainText("does not save");
  await writes.locator("xpath=..").getByRole("tab", { name: "JavaScript", exact: true }).click();
  await expect(writes.locator(".bl-js-btn")).toHaveText("▶ Run");
  await writes.locator(".bl-js-btn").click();
  await expect(writes.locator(".bl-result")).toContainText("a web page cannot write files", { timeout: 60_000 });
  // One that needs a disk, or a function the page does not have, has no Run.
  for (const url of ["/docs/reference/provenance.html", "/docs/reference/stream.html", "/docs/builtins/pdb-enrichment.html"]) {
    await page.goto(url);
    await expect(page.locator(".bl-js-btn").first()).toBeAttached();
    const offered = await page.locator(".code-tab-pane[data-lang='JavaScript']").evaluateAll((panes) => panes
      .filter((p) => /bl\.(checkpoint|resumeCheckpoint|appendText|indexFile)\(/.test(p.querySelector("pre")?.textContent ?? ""))
      .map((p) => p.querySelector(".bl-js-btn")?.textContent.trim() ?? "none").filter((t) => /Run$/.test(t)));
    expect(offered, url).toEqual([]);
  }
  for (const url of ["/docs/getting-started/troubleshooting.html", "/docs/apis/index.html", "/docs/bio/advanced.html"]) {
    await page.goto(url);
    await expect(page.locator(".bl-run-btn").first()).toBeAttached();
    const wrong = await page.locator(".bl-run-btn").evaluateAll((all) => all.map((b) => b.parentNode.querySelector("pre code").textContent)
      .filter((code) => /^\s*#\s*illustrative/i.test(code) || !code.split("\n").some((l) => l.trim() && !l.trim().startsWith("#"))));
    expect(wrong, url).toEqual([]);
  }
});

test("earlier code goes after the line that makes a session, whatever its options", async ({ page }) => {
  await page.goto("/docs/reference/table.html");
  const result = await page.evaluate(async () => {
    await new Promise((resolve, reject) => { const s = document.createElement("script"); s.src = "/js/javascript-runner.js"; s.onload = resolve; s.onerror = reject; document.head.append(s); });
    let printed = "";
    const run = window.BlJavaScript.run('import { BioLang } from "biolang";\nconst bl = await BioLang.create({ limits: {} });\nconsole.log(twice);\n', { before: "const twice = bl.len(\"AC\") * 2;", onOutput: (text) => { printed += text; } });
    return { error: (await run.done).error ?? null, printed: printed.trim() };
  });
  expect(result).toEqual({ error: null, printed: "4" });
});
