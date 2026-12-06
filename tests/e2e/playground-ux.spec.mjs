import { expect, test } from "@playwright/test";

// How a newcomer finds the examples, how keyboard and screen-reader users get
// around, and that the playground does not throw work away.

async function ready(page) {
  await page.goto("/playground.html");
  await expect(page.locator("#pg-status-text")).toHaveText("Ready", { timeout: 60_000 });
}

test("a first visit shows starter examples where the output will go", async ({ page }) => {
  await ready(page);
  const starters = page.locator("#pg-output [data-starter]");
  await expect(starters.first()).toBeVisible();
  expect(await starters.count()).toBeGreaterThanOrEqual(3);
  await expect(page.locator("#pg-output")).toContainText("Browse all examples");

  await starters.filter({ hasText: "Hello DNA" }).click();
  await expect(page.locator("#pg-editor")).toHaveValue(/DNA sequence basics/);
  await expect(page.locator("#pg-output")).toContainText("Sequence: ", { timeout: 60_000 });
});

test("the Examples button says how many there are", async ({ page }) => {
  await ready(page);
  await expect(page.locator("#pg-examples-toggle")).toHaveText(/Examples \(\d+\)/);
});

test("the examples can be searched and used from the keyboard", async ({ page }) => {
  await ready(page);
  const toggle = page.locator("#pg-examples-toggle");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.focus();
  await page.keyboard.press("Enter");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");

  // Focus lands in the search box; typing narrows the list.
  const search = page.locator("#pg-examples-search");
  await expect(search).toBeFocused();
  await page.keyboard.type("hello dna");
  const visible = page.locator("#pg-examples-menu [data-ex]:visible");
  await expect(visible).toHaveCount(1);
  await expect(visible).toContainText("Hello DNA");

  // Arrow down to it, Enter runs it.
  await page.keyboard.press("ArrowDown");
  await expect(visible).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#pg-editor")).toHaveValue(/DNA sequence basics/);
  await expect(page.locator("#pg-examples-menu")).toBeHidden();
});

test("Escape closes the examples and returns focus to the button", async ({ page }) => {
  await ready(page);
  await page.locator("#pg-examples-toggle").click();
  await expect(page.locator("#pg-examples-menu")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#pg-examples-menu")).toBeHidden();
  await expect(page.locator("#pg-examples-toggle")).toBeFocused();
});

test("Tab indents in the editor, and Escape then Tab leaves it", async ({ page }) => {
  await ready(page);
  const editor = page.locator("#pg-editor");
  await editor.fill("");
  await editor.focus();
  await page.keyboard.press("Tab");
  await expect(editor).toHaveValue("  ");
  await expect(editor).toBeFocused();

  await page.keyboard.press("Escape");
  await page.keyboard.press("Tab");
  await expect(editor).not.toBeFocused();
  await expect(editor).toHaveValue("  ");

  // Back in the editor, Tab indents again.
  await editor.focus();
  await page.keyboard.press("Tab");
  await expect(editor).toHaveValue("    ");
});

test("the editor has a name and says how to leave it", async ({ page }) => {
  await ready(page);
  const editor = page.locator("#pg-editor");
  await expect(editor).toHaveAccessibleName(/code/i);
  await expect(editor).toHaveAccessibleDescription(/Escape/);
});

test("a finished run is announced to screen readers", async ({ page }) => {
  await ready(page);
  const announce = page.locator("#pg-announce");
  await expect(announce).toHaveAttribute("aria-live", "polite");
  await page.locator("#pg-editor").fill("println(6 * 7)");
  await page.locator("#pg-run").click();
  await expect(announce).toHaveText(/finished/i);
  await page.locator("#pg-editor").fill("undefined_name_here");
  await page.locator("#pg-run").click();
  await expect(announce).toHaveText(/error/i);
});

test("Clear and Copy act on the output, beside it", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await ready(page);
  const header = page.locator("#pg-output-panel .pg-panel-header");
  await expect(header.locator("#pg-clear")).toBeVisible();
  await expect(header.locator("#pg-copy")).toBeVisible();

  await page.locator("#pg-editor").fill('println("copied text 42")');
  await page.locator("#pg-run").click();
  await expect(page.locator("#pg-output")).toContainText("copied text 42");
  await page.locator("#pg-copy").click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("copied text 42");

  await page.locator("#pg-clear").click();
  await expect(page.locator("#pg-output")).not.toContainText("copied text 42");
});

test("clearing variables is named for what it does", async ({ page }) => {
  await ready(page);
  await page.locator("#pg-editor").fill("let kept = 7");
  await page.locator("#pg-run").click();
  await expect(page.locator("#pg-vars")).toContainText("kept");
  await page.locator("#pg-reset").click();
  await expect(page.locator("#pg-reset")).toHaveText(/Clear variables/);
  await expect(page.locator("#pg-vars")).not.toContainText("kept");
});

test("your code is still there after a reload", async ({ page }) => {
  await ready(page);
  await page.locator("#pg-editor").fill("println(\"kept across visits\")");
  await page.reload();
  await expect(page.locator("#pg-status-text")).toHaveText("Ready", { timeout: 60_000 });
  await expect(page.locator("#pg-editor")).toHaveValue('println("kept across visits")');
});

test("loading an example can be undone", async ({ page }) => {
  await ready(page);
  const mine = "let mine = 1\nprintln(mine)\n";
  await page.locator("#pg-editor").fill(mine);
  await page.locator("#pg-examples-toggle").click();
  await page.locator("#pg-examples-menu button", { hasText: "Hello DNA" }).click();
  await expect(page.locator("#pg-editor")).toHaveValue(/DNA sequence basics/);

  const restore = page.locator("#pg-restore");
  await expect(restore).toBeVisible();
  await restore.click();
  await expect(page.locator("#pg-editor")).toHaveValue(mine);
  await expect(restore).toBeHidden();
});

test("a shared link is not replaced by saved code", async ({ page, context }) => {
  await ready(page);
  await page.locator("#pg-editor").fill("println(\"saved earlier\")");
  const shared = await context.newPage();
  const code = 'println("from the link")\n';
  const encoded = Buffer.from(code).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  await shared.goto("/playground.html#code=" + encoded);
  await expect(shared.locator("#pg-editor")).toHaveValue(code);
});

test("the shortcut hint matches the keyboard", async ({ browser }) => {
  const mac = await browser.newContext({
    userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36",
  });
  const page = await mac.newPage();
  await page.addInitScript(() => Object.defineProperty(navigator, "platform", { get: () => "MacIntel" }));
  await page.goto("/playground.html");
  await expect(page.locator("#pg-shortcut")).toHaveText(/⌘/);
  await mac.close();
});
