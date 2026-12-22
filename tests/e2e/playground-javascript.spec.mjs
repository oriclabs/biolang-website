import fs from "node:fs";
import { expect, test } from "@playwright/test";

// JavaScript in the Playground, with the npm package's files the site serves
// under wasm/npm (.github/workflows/pages.yml). Every sample must print what
// the samples' own CI checks.
const { examples } = JSON.parse(fs.readFileSync("js/playground-sdk-examples.json", "utf8"));

test("every JavaScript sample runs and prints what its CI expects", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/playground.html");
  await page.locator("#pg-language").selectOption("javascript");
  const run = page.locator("#pg-run");
  const output = page.locator("#pg-output");
  for (const { id } of examples) {
    await page.locator("#pg-examples-toggle").click();
    await page.locator(`[data-sdk-ex="${id}"]`).click();
    await expect(run).toBeEnabled();
    await run.click();
    await expect(output, id).toContainText("This is the output the samples", { timeout: 30_000 });
    await expect(output.locator(".pg-output-error"), id).toHaveCount(0);
  }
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
  const link = page.locator(".bl-js-btn").first();
  await expect(link).toBeVisible();
  const opening = context.waitForEvent("page");
  await link.click();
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
  await expect(page.locator(".bl-js-btn")).toHaveCount(0);
  await page.goto("/docs/bio/kmers.html");
  await expect(page.locator(".bl-js-btn")).toHaveCount(3);
});
