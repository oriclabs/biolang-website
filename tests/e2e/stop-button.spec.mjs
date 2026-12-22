import { expect, test } from "@playwright/test";

// A script that would hold the interpreter for hours. On the page's own
// thread it froze the tab: no repaint, no clicks, nothing to do but close it.
const ENDLESS = "let n = 0\nwhile n < 1000000000000 {\n  n = n + 1\n}\nprintln(n)\n";

// Runs in the page. If the interpreter held the page's thread this would not
// come back until the script finished, and the test would time out.
async function pageAnswers(page) {
  const started = Date.now();
  const answer = await page.evaluate(() => 6 * 7);
  expect(answer).toBe(42);
  expect(Date.now() - started).toBeLessThan(2000);
}

test("the playground stays usable while a script runs, and Stop ends it", async ({ page }) => {
  await page.goto("/playground.html");
  await expect(page.locator("#pg-status-text")).toHaveText("Ready", { timeout: 60_000 });

  await page.locator("#pg-editor").fill(ENDLESS);
  await page.locator("#pg-run").click();
  await expect(page.locator("#pg-run")).toHaveText(/Stop/);
  await pageAnswers(page);
  await expect(page.locator("#pg-status-text")).toHaveText(/Running/);
  // A long run says that it is going on, and for how long.
  await expect(page.locator("#pg-progress")).toHaveText(/Running: [2-9] s/);

  await page.locator("#pg-run").click();
  await expect(page.locator("#pg-output")).toContainText("Stopped");
  await expect(page.locator("#pg-progress")).toBeHidden();
  await expect(page.locator("#pg-run")).toHaveText(/Run/);
  await expect(page.locator("#pg-status-text")).toHaveText("Ready", { timeout: 60_000 });

  // The interpreter that comes back works, and starts clean.
  await page.locator("#pg-editor").fill("println(40 + 2)\nn");
  await page.locator("#pg-run").click();
  await expect(page.locator("#pg-output")).toContainText("42");
  await expect(page.locator("#pg-output .pg-output-error")).toHaveCount(1);
});

test("the playground keeps variables between runs that finish", async ({ page }) => {
  await page.goto("/playground.html");
  await expect(page.locator("#pg-status-text")).toHaveText("Ready", { timeout: 60_000 });
  await page.locator("#pg-editor").fill("let kept = 7");
  await page.locator("#pg-run").click();
  await expect(page.locator("#pg-vars")).toContainText("kept");
  await page.locator("#pg-editor").fill("println(kept * 6)");
  await page.locator("#pg-run").click();
  await expect(page.locator("#pg-output")).toContainText("42");
});

test("the workbench stays usable while a script runs, and Stop ends it", async ({ page }) => {
  await page.goto("/workbench.html");
  await expect(page.locator("#wasm-status")).toHaveText("WASM ready", { timeout: 60_000 });
  await page.locator('[data-tab="editor"]').click();

  await page.locator("#editor-code").fill(ENDLESS);
  await page.locator("#editor-run").click();
  await expect(page.locator("#editor-run")).toHaveText(/Stop/);
  await pageAnswers(page);

  await page.locator("#editor-run").click();
  await expect(page.locator("#editor-output")).toContainText("Stopped");
  await expect(page.locator("#editor-run")).toHaveText(/Run/);
  await expect(page.locator("#wasm-status")).toHaveText("WASM ready", { timeout: 60_000 });

  await page.locator("#editor-code").fill("println(40 + 2)");
  await page.locator("#editor-run").click();
  await expect(page.locator("#editor-output")).toContainText("42");
});

test("a file opened in the workbench is still readable after a stop", async ({ page }) => {
  await page.goto("/workbench.html");
  await expect(page.locator("#wasm-status")).toHaveText("WASM ready", { timeout: 60_000 });
  await page.locator("#file-input").setInputFiles({
    name: "peaks.bed",
    mimeType: "text/plain",
    buffer: Buffer.from("chr1\t10\t20\nchr1\t30\t40\nchr2\t5\t9\n"),
  });
  await page.locator('[data-tab="editor"]').click();
  const run = async (code) => {
    await page.locator("#editor-clear").click();
    await page.locator("#editor-code").fill(code);
    await page.locator("#editor-run").click();
  };
  await run('println(nrow(read_bed("peaks.bed")))');
  await expect(page.locator("#editor-output")).toContainText("3");

  await run(ENDLESS);
  await expect(page.locator("#editor-run")).toHaveText(/Stop/);
  await page.locator("#editor-run").click();
  await expect(page.locator("#wasm-status")).toHaveText("WASM ready", { timeout: 60_000 });

  await run('println(nrow(read_bed("peaks.bed")) + 100)');
  await expect(page.locator("#editor-output")).toContainText("103");
});

test("choosing an example while a script runs stops it and runs the example", async ({ page }) => {
  await page.goto("/playground.html");
  await expect(page.locator("#pg-status-text")).toHaveText("Ready", { timeout: 60_000 });
  await page.locator("#pg-editor").fill(ENDLESS);
  await page.locator("#pg-run").click();
  await expect(page.locator("#pg-run")).toHaveText(/Stop/);

  await page.locator("#pg-examples-toggle").click();
  await page.locator("#pg-examples-menu button", { hasText: "Hello DNA" }).click();
  await expect(page.locator("#pg-editor")).toHaveValue(/DNA sequence basics/);
  // The example's own output, once the fresh interpreter is up.
  await expect(page.locator("#pg-output")).toContainText("Sequence: ", { timeout: 60_000 });
  await expect(page.locator("#pg-output")).not.toContainText("not loaded yet");
  await expect(page.locator("#pg-run")).toHaveText(/Run/);
});

test("the engine's count of running calls returns to zero after a stop", async ({ page }) => {
  await page.goto("/playground.html");
  await expect(page.locator("#pg-status-text")).toHaveText("Ready", { timeout: 60_000 });
  const counts = await page.evaluate(async (endless) => {
    const engine = BlEngine.create({});
    await engine.ready;
    const seen = [];
    const run = engine.evaluate(endless);
    run.catch(() => {});
    seen.push(engine.running);
    const restarted = engine.stop();
    await run.catch(() => {});
    // The stopped call has settled by now: its bookkeeping has run.
    await new Promise((resolve) => setTimeout(resolve, 0));
    seen.push(engine.running);
    await restarted;
    const next = engine.evaluate("1 + 1");
    seen.push(engine.running);
    await next;
    seen.push(engine.running);
    return seen;
  }, ENDLESS);
  expect(counts).toEqual([1, 0, 1, 0]);
});
