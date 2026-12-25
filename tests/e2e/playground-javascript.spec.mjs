import { readdirSync } from "node:fs";
import fs from "node:fs";
import { expect, test } from "@playwright/test";

// JavaScript in the Playground, with the npm package's files the site serves
// under wasm/npm (.github/workflows/pages.yml).
const { examples } = JSON.parse(fs.readFileSync("js/playground-sdk-examples.json", "utf8"));
const { examples: javascript } = JSON.parse(fs.readFileSync("js/playground-javascript.json", "utf8"));

// The plots of the output, their numbers to eight digits.
const plots = (page) => page.locator("#pg-output .pg-figure > div > svg").evaluateAll((all) =>
  all.map((svg) => svg.outerHTML.replace(/-?\d+\.\d+/g, (x) => Number(x).toPrecision(8))));

// The database examples ask live services, and three read their data from
// GitHub: neither may fail this test when a service is down.
test("JavaScript has BioLang's examples, and each draws the same plots", async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto("/playground.html");
  const toggle = page.locator("#pg-examples-toggle");
  const language = page.locator("#pg-language");
  const run = page.locator("#pg-run");
  const output = page.locator("#pg-output");
  await expect(toggle).toHaveText(new RegExp(`Examples \\(${javascript.length}\\)`));
  await expect(page.locator("#pg-status-text")).toHaveText("Ready", { timeout: 60_000 });
  for (const { title, code } of javascript.filter((e) => !e.network && !e.code.javascript.includes("https://raw."))) {
    await toggle.click();
    await page.locator("#pg-examples-list button", { has: page.getByText(title, { exact: true }) }).click();
    await expect(page.locator("#pg-timing"), title).not.toBeEmpty({ timeout: 30_000 });
    const drawn = await plots(page);
    // The other language opens the same example.
    await language.selectOption("javascript");
    await expect(page.locator("#pg-title")).toHaveText(title);
    await expect(page.locator("#pg-editor")).toHaveValue(code.javascript);
    await expect(toggle).toHaveText(new RegExp(`Examples \\(${javascript.length}\\)`));
    await expect(run).toBeEnabled();
    await run.click();
    await expect(page.locator("#pg-timing"), title).not.toBeEmpty({ timeout: 30_000 });
    await expect(output.locator(".pg-output-error"), title).toHaveCount(0);
    await expect(output, title).not.toContainText("printed nothing");
    expect(await plots(page), title).toEqual(drawn);
    await language.selectOption("biolang");
    await expect(page.locator("#pg-title")).toHaveText(title);
  }
});

test("choosing a JavaScript example runs it, and going back opens BioLang's, never over the reader's code", async ({ page }) => {
  await page.goto("/playground.html");
  const editor = page.locator("#pg-editor");
  await page.locator("#pg-language").selectOption("javascript");
  await expect(page.locator("#pg-run")).toBeEnabled();
  await page.locator("#pg-examples-toggle").click();
  await page.locator('[data-sdk-ex="playground/Forest plot"]').click();
  await expect(page.locator("#pg-output .pg-figure svg").first()).toBeVisible({ timeout: 30_000 });
  await page.locator("#pg-language").selectOption("biolang");
  await expect(page.locator("#pg-title")).toHaveText("Forest plot");
  await editor.fill('println("mine")');
  await page.locator("#pg-language").selectOption("javascript");
  await page.locator("#pg-language").selectOption("biolang");
  await expect(editor).toHaveValue('println("mine")');
});

test("edited JavaScript runs, and Stop ends it", async ({ page }) => {
  await page.goto("/playground.html");
  await page.locator("#pg-language").selectOption("javascript");
  const run = page.locator("#pg-run");
  await expect(run).toBeEnabled();
  await page.locator("#pg-editor").fill('import { BioLang } from "biolang";\nconst bl = await BioLang.create();\nconsole.log(bl.mean([1, 3]), 6 * 7);\n');
  await run.click();
  await expect(page.locator("#pg-output")).toContainText("2 42", { timeout: 30_000 });
  await page.locator("#pg-editor").fill("while (true) {}");
  await run.click();
  await expect(run).toHaveText(/Stop/);
  await run.click();
  await expect(page.locator("#pg-output")).toContainText("Stopped");
});

// The runner starts the next worker ahead, from the module it compiled once.
test("every run starts clean, also after Stop, and BioLang is loaded once", async ({ page }) => {
  let loads = 0;
  // The Playground loads its own BioLang too: only the runner's frame counts.
  page.on("request", (request) => {
    if (request.url().includes("bl_wasm_bg.wasm") && request.frame().url().includes("playground-runner")) loads += 1;
  });
  await page.goto("/playground.html");
  await page.locator("#pg-language").selectOption("javascript");
  const run = page.locator("#pg-run"), editor = page.locator("#pg-editor"), output = page.locator("#pg-output");
  await expect(run).toBeEnabled();
  const code = (n) => `import { BioLang } from "biolang";
const bl = await BioLang.create();
let known = true;
try { bl.evalValue("left_over"); } catch { known = false; }
bl.evalValue("let left_over = 1");
console.log("run ${n}", "left", globalThis.leftOver ?? "none", known);
globalThis.leftOver = ${n};
`;
  await editor.fill(code(1));
  await run.click();
  await expect(output).toContainText("run 1 left none false", { timeout: 30_000 });
  await page.waitForTimeout(3000);
  await editor.fill(code(2));
  await run.click();
  await expect(output).toContainText("run 2 left none false", { timeout: 30_000 });
  await editor.fill("while (true) {}");
  await run.click();
  await expect(run).toHaveText(/Stop/);
  await run.click();
  await expect(output).toContainText("Stopped");
  await editor.fill(code(3));
  await run.click();
  await expect(output).toContainText("run 3 left none false", { timeout: 30_000 });
  expect(loads).toBe(1);
});

test("the Examples panel lists the language's own samples, and BioLang's again after", async ({ page }) => {
  await page.goto("/playground.html");
  const toggle = page.locator("#pg-examples-toggle");
  const before = await toggle.textContent();
  await page.locator("#pg-language").selectOption("python");
  await expect(toggle).toHaveText(new RegExp(`Examples \\(${examples.length}\\)`));
  await toggle.click();
  await expect(page.locator("#pg-examples-topics button")).toHaveCount(1 + new Set(examples.map((e) => e.group)).size);
  await page.locator("#pg-examples-topics button", { hasText: "Tables" }).click();
  await page.locator("#pg-examples-list button:visible").first().click();
  await expect(page.locator("#pg-title")).toHaveText("Table verbs");
  await page.locator("#pg-next").click();
  await expect(page.locator("#pg-title")).toHaveText("Joins, pivots and missing values");
  await page.locator("#pg-language").selectOption("biolang");
  await expect(toggle).toHaveText(before.trim());
  await expect(page.locator("#pg-title")).toHaveText("A first look");
});

test("a JavaScript example on a page opens in the Playground and runs there", async ({ page, context }) => {
  await page.goto("/index.html");
  await page.locator(".code-tab", { hasText: /^JavaScript$/ }).first().click();
  // Run gives the result on the page; the way to the Playground is beside it.
  const shown = page.locator('.code-tab-pane[data-lang="JavaScript"]:visible').first();
  await shown.locator(".bl-js-btn").click();
  await expect(shown.locator(".bl-timing")).not.toBeEmpty({ timeout: 60_000 });
  const opening = context.waitForEvent("page");
  await expect(page.locator(".hero-gradient").getByRole("link", { name: "Open in Playground" }).filter({ visible: true })).toHaveCount(1);
  await page.locator("#hero-playground-link").click();
  const playground = await opening;
  await expect(playground.locator("#pg-language")).toHaveValue("javascript");
  await expect(playground.locator("#pg-output")).toContainText("press Run");
  await expect(playground.locator("#pg-run")).toBeEnabled();
  await playground.locator("#pg-run").click();
  await expect(playground.locator("#pg-output")).toContainText("0.5", { timeout: 30_000 });
  await expect(playground.locator(".pg-output-error")).toHaveCount(0);
  // Back to BioLang, and a BioLang link after it, each in its own language.
  await playground.locator("#pg-language").selectOption("biolang");
  await expect(playground.locator("#pg-editor")).not.toHaveValue(/import \{ BioLang/);
  await playground.locator("#pg-language").selectOption("python");
  await playground.evaluate((code) => { location.hash = "code=" + btoa(code); }, "println(1 + 1)");
  await expect(playground.locator("#pg-language")).toHaveValue("biolang");
  await expect(playground.locator("#pg-editor")).toHaveValue("println(1 + 1)");
});

test("only JavaScript that can run in a browser has the button", async ({ page }) => {
  await page.goto("/docs/bio/formats.html");
  await expect(page.locator(".bl-run-btn").first()).toBeAttached();
  // Run may read the site's own sample files; the reader's are for Node.js.
  const served = new Set(readdirSync("books/data"));
  const reads = (code) => [...code.matchAll(/\bread[A-Z]\w*\(\s*["'`](?!https?:)(?:data\/)?([^"'`]+)/g)].map((m) => m[1]);
  await expect(page.locator(".bl-js-btn").first()).toBeAttached();
  const buttons = await page.locator(".bl-js-btn").evaluateAll((all) => all.map((b) => ({ label: b.textContent.trim(), off: b.disabled, code: b.parentNode.querySelector("pre code").textContent })));
  const run = buttons.filter((b) => !b.off);
  expect(run.some((b) => reads(b.code).length)).toBe(true);
  expect(run.flatMap((b) => reads(b.code)).filter((name) => !served.has(name))).toEqual([]);
  const node = buttons.filter((b) => b.off);
  expect(node.length).toBeGreaterThan(0);
  expect(node.every((b) => /Node\.js Only$/.test(b.label))).toBe(true);
  await page.goto("/docs/bio/kmers.html");
  await expect(page.locator(".bl-js-btn").nth(2)).toBeAttached();
});
