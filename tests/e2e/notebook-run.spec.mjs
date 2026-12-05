import { expect, test } from "@playwright/test";

const fence = "```";
const ENDLESS = "let n = 0\nwhile n < 1000000000000 {\n  n = n + 1\n}";
const NOTEBOOK =
  `# Probe\n\n${fence}biolang\nlet x = 21\nprintln(x * 2)\n${fence}\n\n` +
  `${fence}biolang\nprintln(nrow(read_csv("rows.csv")) + 100)\n${fence}\n\n` +
  `${fence}biolang\n${ENDLESS}\n${fence}\n`;

async function open(page) {
  await page.goto("/notebook/");
  await page.locator("#notebook-file-input").setInputFiles({
    name: "probe.bln", mimeType: "text/plain", buffer: Buffer.from(NOTEBOOK),
  });
  await expect(page.locator("#cells article")).toHaveCount(4);
  await page.locator("#data-file-input").setInputFiles({
    name: "rows.csv", mimeType: "text/csv", buffer: Buffer.from("a,b\n1,2\n3,4\n5,6\n"),
  });
  await expect(page.locator("#file-list")).toContainText("rows.csv");
}

const cell = (page, n) => page.locator("#cells article").nth(n);

test("a notebook run can be stopped, and the notebook works afterwards", async ({ page }) => {
  await open(page);
  await page.locator("#run-all-button").click();
  await expect(cell(page, 1)).toContainText("42", { timeout: 60_000 });
  await expect(cell(page, 2)).toContainText("103");
  await expect(cell(page, 3).locator('[data-role="cell-state"]')).toHaveText("running");

  // The page is still alive while the loop spins.
  const started = Date.now();
  expect(await page.evaluate(() => 6 * 7)).toBe(42);
  expect(Date.now() - started).toBeLessThan(2000);

  await expect(page.locator("#stop-button")).toBeVisible();
  await page.locator("#stop-button").click();
  await expect(page.locator("#notice")).toContainText("Stopped");
  await expect(page.locator("#stop-button")).toBeHidden();
  await expect(cell(page, 3).locator('[data-role="cell-state"]')).toHaveText("stopped");
  await expect(page.locator("#kernel-badge")).toContainText("ready", { timeout: 60_000 });

  // A fresh interpreter: the earlier cells run again, and the attached file is still there.
  await cell(page, 2).locator('[data-action="run"]').click();
  await expect(page.locator("#notice")).toContainText("finished");
  await expect(cell(page, 2)).toContainText("103");
});

test("running one cell leaves the editors of the others as they were", async ({ page }) => {
  await open(page);
  const second = cell(page, 2).locator("textarea");
  await second.click();
  await second.press("End");
  await page.keyboard.type("  # edited");
  await second.evaluate((node) => { node.__same = true; });

  await cell(page, 1).locator('[data-action="run"]').click();
  await expect(cell(page, 1)).toContainText("42", { timeout: 60_000 });

  // The same element, so what was typed can still be undone.
  expect(await second.evaluate((node) => node.__same === true)).toBe(true);
  await expect(second).toHaveValue(/# edited$/);
  await second.focus();
  await page.keyboard.press("Control+z");
  await expect(second).not.toHaveValue(/# edited$/);

  // Moving a cell keeps its editor too.
  await cell(page, 2).locator('[data-action="up"]').click();
  expect(await cell(page, 1).locator("textarea").evaluate((node) => node.__same === true)).toBe(true);
  await expect(cell(page, 1).locator('[data-role="cell-number"]')).toHaveText("[2]");
});
