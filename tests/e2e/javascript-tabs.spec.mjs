import fs from "node:fs";
import { expect, test } from "@playwright/test";
import { plain } from "../../scripts/javascript-tabs.mjs";

// The JavaScript beside the BioLang examples (scripts/javascript-tabs.mjs): a
// tab of each block, with a Run button of its own.
const both = (page) => page.locator(".code-tabs", { has: page.locator('.code-tab-pane[data-lang="JavaScript"] .bl-js-btn') })
  .filter({ has: page.locator('.code-tab-pane[data-lang="BioLang"]') });
const pane = (block, language) => block.locator(`:scope > .code-tab-pane[data-lang="${language}"]`);

// What a run gave: its text, without BioLang's arrow and type, and its plots.
async function run(block, language) {
  await block.getByRole("tab", { name: language, exact: true }).click();
  const here = pane(block, language);
  const button = here.getByRole("button", { name: "Run" });
  await button.click();
  await expect(here.locator(".bl-timing")).not.toBeEmpty({ timeout: 60_000 });
  const given = await here.locator(".bl-result").evaluate((el) => {
    const plots = [...el.querySelectorAll("svg")].map((svg) => svg.outerHTML);
    const text = el.cloneNode(true);
    text.querySelectorAll("svg").forEach((svg) => svg.remove());
    return { plots, text: text.textContent };
  });
  return { plots: given.plots.map(plain), text: plain(given.text.replace(/^→ /gm, "").replace(/ : \w+\s*$/, "")) };
}

for (const url of ["/docs/builtins/collections.html", "/docs/bio/sequences.html", "/docs/reference/bio-motifs.html", "/docs/getting-started/quickstart.html"]) {
  test(`JavaScript gives what BioLang gives on ${url}`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto(url);
    await expect(both(page).first()).toBeVisible({ timeout: 15_000 });
    const count = await both(page).count();
    for (let i = 0; i < Math.min(count, 5); i++) {
      const block = both(page).nth(i);
      const biolang = await run(block, "BioLang");
      const javascript = await run(block, "JavaScript");
      expect(javascript, `example ${i + 1}`).toEqual(biolang);
    }
  });
}

test("the chosen language stays, and the code opens in the Playground", async ({ page, context }) => {
  test.setTimeout(60_000);
  await page.goto("/docs/builtins/collections.html");
  await page.locator("#examples-language").selectOption("javascript");
  await page.goto("/docs/bio/sequences.html");
  const block = both(page).first();
  await expect(pane(block, "JavaScript")).toBeVisible();
  await expect(pane(block, "BioLang")).toBeHidden();
  await pane(block, "JavaScript").getByRole("button", { name: "Run" }).click();
  await expect(pane(block, "JavaScript").locator(".bl-timing")).not.toBeEmpty({ timeout: 60_000 });
  // Code from a page must not reach the site's storage.
  await expect(page.locator('iframe[src$="playground-runner.html"]')).toHaveAttribute("sandbox", "allow-scripts");
  const opened = context.waitForEvent("page");
  await pane(block, "JavaScript").getByRole("link", { name: "Open in Playground" }).click();
  const playground = await opened;
  await expect(playground.locator("#pg-language")).toHaveValue("javascript");
  await expect(playground.locator("#pg-editor")).toHaveValue(/BioLang\.create\(\)/);
});

test("JavaScript reads the site's sample file on the home page", async ({ page }) => {
  await page.goto("/index.html");
  await page.getByRole("button", { name: "FASTQ: beside Python" }).click();
  const pane = page.locator('.code-tab-pane[data-lang="JavaScript"]', { hasText: 'readFastq("reads.fastq")' });
  await pane.locator(".bl-js-btn").click();
  await expect(pane.locator(".bl-result")).toContainText("0.494", { timeout: 60_000 });
});

test("a printed table wider than its place fades at the right and scrolls by keyboard", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/index.html");
  await page.getByRole("button", { name: "FASTQ: beside Python" }).click();
  const pane = page.locator('.code-tab-pane[data-lang="JavaScript"]', { hasText: 'readFastq("reads.fastq")' });
  await pane.locator(".bl-js-btn").click();
  await expect(pane.locator(".bl-result")).toContainText("0.494", { timeout: 60_000 });
  const frame = pane.locator(".bl-output pre");
  await expect(frame).toHaveClass(/bl-more-right/);
  await frame.focus();
  await page.keyboard.press("End");
  for (let i = 0; i < 12; i += 1) await page.keyboard.press("ArrowRight");
  await expect(frame).not.toHaveClass(/bl-more-right/);
});

test("JavaScript is the first tab, and a tab picked once holds for every example and page", async ({ page }) => {
  await page.goto("/docs/builtins/collections.html");
  const first = both(page).first(), last = both(page).last();
  await expect(first.getByRole("tab").first()).toHaveText("JavaScript");
  await expect(pane(first, "JavaScript")).toBeVisible();
  await expect(pane(first, "BioLang")).toBeHidden();
  // Nothing was chosen, so an example without JavaScript says nothing of it.
  await expect(page.locator(".code-tab-missing")).toHaveCount(0);

  await last.scrollIntoViewIfNeeded();
  const before = (await last.boundingBox()).y;
  await last.getByRole("tab", { name: "BioLang", exact: true }).click();
  await expect(pane(last, "BioLang")).toBeVisible();
  expect(Math.abs((await last.boundingBox()).y - before)).toBeLessThan(3);
  await expect(pane(first, "BioLang")).toBeVisible();
  await expect(page.locator("#examples-language")).toHaveValue("biolang");

  for (const url of ["/docs/reference/bio-motifs.html", "/index.html"]) {
    await page.goto(url);
    await expect(pane(both(page).first(), "BioLang")).toBeVisible();
    await expect(pane(both(page).first(), "JavaScript")).toBeHidden();
  }
  await both(page).first().getByRole("tab", { name: "JavaScript", exact: true }).press("Enter");
  await page.goto("/docs/bio/sequences.html");
  await expect(pane(both(page).first(), "JavaScript")).toBeVisible();
});

test('an example without a JavaScript version shows BioLang, and its tab says why', async ({ page }) => {
  await page.goto('/docs/language/modules.html');
  const block = page.locator('.code-tabs').first();
  await expect(block.getByRole('tab', { name: 'BioLang' })).toHaveAttribute('aria-selected', 'true');
  await block.getByRole('tab', { name: 'JavaScript' }).click();
  await expect(block.locator('.code-tab-none')).toContainText('import');
  await expect(block.locator('.code-tab-none')).toBeVisible();
});

test("two languages side by side each have their name above their own code", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/docs/bio/sequences.html");
  await page.locator("#examples-beside").selectOption("biopython");
  const blocks = await page.locator(".code-tabs-two").evaluateAll(all => all.map(block => {
    const at = el => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top }; };
    return {
      note: !!block.querySelector(".code-tab-note"),
      labels: [...block.querySelectorAll(":scope > .code-tab-strip > .code-tab")].map(at),
      panes: [...block.querySelectorAll(":scope > .code-tab-pane:not([hidden])")].sort((a, b) => a.style.order - b.style.order).map(at),
    };
  }));
  expect(blocks.length).toBeGreaterThan(5);
  expect(blocks.some(b => b.note)).toBe(true);
  for (const { labels, panes } of blocks) {
    expect(labels).toHaveLength(2);
    expect(labels[1].top).toBeCloseTo(labels[0].top, 0);
    for (const i of [0, 1]) expect(labels[i].left).toBeCloseTo(panes[i].left, 0);
  }
});

test("no example has tabs inside its tabs, and pages without Run buttons have tabs too", async ({ page }) => {
  await page.goto("/docs/bio/alignment.html");
  await expect(page.locator(".code-tab-strip").first()).toBeVisible();
  await expect(page.locator(".code-tabs .code-tabs")).toHaveCount(0);
  await page.goto("/docs/builtins/sqlite.html");
  await expect(page.locator(".code-tabs > .code-tab-pane:visible")).toHaveCount(await page.locator(".code-tabs").count());
});

test("what the npm package cannot do says what works with this release", async ({ page }) => {
  await page.goto("/docs/apis/ensembl.html");
  const notes = page.locator(".code-tab-next", { hasText: "This runs in the browser" });
  expect(await notes.count()).toBeGreaterThan(0);
  // Its button is there and works, and nothing promises a later release.
  await expect(page.locator(".code-tab-pane", { has: notes }).locator("button.bl-node-only")).toHaveCount(0);
  await expect(page.locator(".code-tab-next", { hasText: /package has this from/ })).toHaveCount(0);
  await page.goto("/docs/bio/formats.html");
  await expect(page.locator(".code-tab-none", { hasText: "It works with files on your computer" }).first()).toBeAttached();
  await page.goto("/docs/apis/galaxy.html");
  await expect(page.locator(".code-tab-none", { hasText: "a service that refuses web pages" }).first()).toBeAttached();
});

test("an example that prints nothing itself runs and shows its values", async ({ page }) => {
  await page.goto("/docs/bio/sequences.html");
  const block = page.locator(".code-tabs", { hasText: "Build a table of sequence properties" }).first();
  for (const language of ["JavaScript", "BioLang"]) expect((await run(block, language)).text).toContain("revcomp");
});

test("the site's sample files run in both languages, the binary ones too", async ({ page }) => {
  await page.goto("/docs/reference/singlecell.html");
  const block = page.locator(".code-tabs", { hasText: 'read_h5ad("singlecell-pbmc.h5ad"' }).first();
  for (const language of ["JavaScript", "BioLang"]) {
    const { text } = await run(block, language);
    expect(text).not.toBe("");
    expect(text).not.toContain("✖");
  }
});

test("Reset goes back to JavaScript, which a first visit shows", async ({ page }) => {
  await page.goto("/docs/bio/sequences.html");
  const language = page.locator("#examples-language");
  await expect(language).toHaveValue("javascript");
  await language.selectOption("biolang");
  await page.reload();
  await expect(language).toHaveValue("biolang");
  await page.getByRole("button", { name: "Reset" }).click();
  await expect(language).toHaveValue("javascript");
  await page.reload();
  await expect(language).toHaveValue("javascript");
});

test("an example that ends by saving a file runs, offers it, and links its sample file", async ({ page }) => {
  await page.goto("/docs/bio/intervals.html");
  const block = page.locator(".code-tabs", { hasText: "exon_blocks.bed" }).first();
  // Declared again, so that the code runs when it is copied.
  await expect(pane(block, "JavaScript").locator("code").first()).toContainText('let exons = bl.readBed("data/exons.bed");');
  for (const language of ["JavaScript", "BioLang"]) {
    const { text } = await run(block, language);
    expect(text).toContain("5 blocks after a 1 kb gap merge");
    expect(text).toContain("Download exon_blocks.bed");
    expect(text).not.toContain("✖");
    const link = pane(block, language).getByRole("link", { name: "exons.bed" });
    expect((await page.request.get(await link.getAttribute("href"))).ok()).toBe(true);
  }
});

test("a saved plot is shown, and BAM files are read", async ({ page }) => {
  await page.goto("/docs/builtins/plotting.html");
  const plot = page.locator(".code-tabs", { hasText: "umap.svg" }).first();
  for (const language of ["JavaScript", "BioLang"]) expect((await run(plot, language)).plots).toHaveLength(1);
  await page.goto("/docs/reference/bio-files.html");
  const bam = page.locator(".code-tabs", { hasText: 'bam("sample.bam") |> filter' }).first();
  for (const language of ["JavaScript", "BioLang"]) expect((await run(bam, language)).text).toMatch(/^\d+$/);
});

// Saved as counts.csv and read back, it would show the site's sample of that name.
test("an example that reads back what it saves has no Run button, also under a sample file's name", async ({ page }) => {
  for (const [url, code] of [
    ["/docs/reference/table.html", 'write_csv(t, "counts.csv")'],
    ["/docs/reference/table.html", 'write_tsv(t, "counts.tsv")'],
    ["/docs/reference/stream.html", 'write_text("reads.fastq"'],
    ["/docs/reference/bio-files.html", '"family.fa"'],
  ]) {
    await page.goto(url);
    const block = page.locator(".code-tabs", { has: page.locator("code.language-biolang", { hasText: code }) }).first();
    await expect(pane(block, "BioLang").locator(".bl-run-btn"), code).toHaveText(/CLI Only/);
    await expect(pane(block, "JavaScript").getByRole("button", { name: "▶ Run" }), code).toHaveCount(0);
  }
});

test("a file that an example saves is offered as a download, the same from both languages", async ({ page }) => {
  await page.goto("/docs/bio/intervals.html");
  const block = page.locator(".code-tabs", { has: page.locator("code.language-biolang", { hasText: '"regions_outside_exons.bed"' }) }).first();
  const texts = [];
  for (const name of ["JavaScript", "BioLang"]) {
    await block.getByRole("tab", { name, exact: true }).click();
    await expect(pane(block, name).locator(".code-not-saved")).toHaveText("Run shows the result here, with regions_outside_exons.bed to download.");
    await pane(block, name).getByRole("button", { name: "▶ Run" }).click();
    const link = pane(block, name).locator("a.bl-download");
    await expect(link).toContainText("bytes", { timeout: 60_000 });
    const [download] = await Promise.all([page.waitForEvent("download"), link.click()]);
    expect(download.suggestedFilename()).toBe("regions_outside_exons.bed");
    texts.push(fs.readFileSync(await download.path(), "utf8"));
  }
  expect(texts[0]).toMatch(/^chr\w+\t\d+\t\d+\t/);
  expect(texts[1]).toBe(texts[0]);
});

test("BioLang is loaded before the first click, and once for all runs", async ({ page }) => {
  let loads = 0;
  page.on("response", (response) => { if (response.url().includes("bl_wasm_bg.wasm")) loads += 1; });
  await page.goto("/docs/bio/sequences.html");
  const run = page.locator(".bl-js-btn:enabled:visible").first();
  await run.scrollIntoViewIfNeeded();
  await run.hover();
  await expect.poll(() => loads).toBe(1);
  for (const time of ["first", "second", "third"]) {
    await run.click();
    await expect(run, `the ${time} run ends`).toBeEnabled();
  }
  expect(loads).toBe(1);
});
