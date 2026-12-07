import { expect, test } from "@playwright/test";

test("home hero is editable and runs in the browser", async ({ page }) => {
  await page.goto("/index.html", { waitUntil: "domcontentloaded" });
  const editor = page.getByLabel("Editable BioLang example");
  await expect(editor).toContainText('let sequence = dna"ATCGATCGATCG"');
  const wrapper = editor.locator("xpath=ancestor::div[1]");
  const run = wrapper.locator(".bl-run-btn");
  await expect(run).toBeEnabled();
  await run.click();
  await expect(wrapper.locator(".bl-result")).toContainText("0.5", { timeout: 30_000 });
  await editor.fill('let sequence = dna"GCGC"\ngc_content(sequence)');
  await run.click();
  await expect(wrapper.locator(".bl-result")).toContainText("1", { timeout: 30_000 });
});

test("a function of an imported package runs in the browser", async ({ page }) => {
  await page.goto("/index.html", { waitUntil: "domcontentloaded" });
  const editor = page.getByLabel("Editable BioLang example");
  const wrapper = editor.locator("xpath=ancestor::div[1]");
  const run = wrapper.locator(".bl-run-btn");
  await expect(run).toBeEnabled();
  await editor.fill('import "statistics" as stat\nround(stat.bayes_proportion(7, 20).mean, 4)');
  await run.click();
  await expect(wrapper.locator(".bl-result")).toContainText("0.3636", { timeout: 60_000 });
});

test("the hero's link takes the edited code to the Playground", async ({ page, context }) => {
  await page.goto("/index.html", { waitUntil: "domcontentloaded" });
  const editor = page.getByLabel("Editable BioLang example");
  const edited = 'let sequence = dna"GCGC"\ngc_content(sequence)';
  await editor.fill(edited);
  const link = page.getByRole("link", { name: "Open in Playground" });
  const [tab] = await Promise.all([context.waitForEvent("page"), link.click()]);
  await tab.waitForLoadState("domcontentloaded");
  await expect(tab.locator("#pg-editor")).toHaveValue(edited);
});
