import { expect, test } from "@playwright/test";

// An SVG a script can return as its value. Shown as markup it would run code
// in the page: the handler on load, and the handler on the image that fails.
const HOSTILE =
  `println("<svg xmlns='http://www.w3.org/2000/svg' width='40' height='40' onload='window.__ran = 1'>` +
  `<script>window.__ran = 2</script>` +
  `<foreignObject><img src='x' onerror='window.__ran = 3'/></foreignObject>` +
  `<a href='javascript:window.__ran = 4'><circle id='kept' r='5' onclick='window.__ran = 5'/></a></svg>")`;

async function expectHarmless(page, output) {
  const svg = output.locator("svg");
  await expect(svg).toHaveCount(1);
  // The drawing survives; what could run does not.
  await expect(svg.locator("#kept")).toHaveCount(1);
  await expect(svg.locator("script, foreignObject, img")).toHaveCount(0);
  const leftovers = await svg.evaluate((root) =>
    [root, ...root.querySelectorAll("*")].flatMap((node) =>
      Array.from(node.attributes)
        .filter((a) => a.name.startsWith("on") || /javascript:/i.test(a.value))
        .map((a) => a.name)
    )
  );
  expect(leftovers).toEqual([]);
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.__ran)).toBeUndefined();
}

test("the playground shows an SVG result without running what is inside it", async ({ page }) => {
  await page.goto("/playground.html");
  await expect(page.locator("#pg-status-text")).toHaveText("Ready", { timeout: 60_000 });
  await page.locator("#pg-editor").fill(HOSTILE);
  await page.locator("#pg-run").click();
  await expectHarmless(page, page.locator("#pg-output"));
});

test("the workbench shows an SVG result without running what is inside it", async ({ page }) => {
  await page.goto("/workbench.html");
  await expect(page.locator("#wasm-status")).toHaveText("WASM ready", { timeout: 60_000 });
  await page.locator('[data-tab="editor"]').click();
  await page.locator("#editor-code").fill(HOSTILE);
  await page.locator("#editor-run").click();
  await expectHarmless(page, page.locator("#editor-output"));
});

test("the playground reports a file it cannot read instead of crashing", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  await page.goto("/playground.html");
  await expect(page.locator("#pg-status-text")).toHaveText("Ready", { timeout: 60_000 });
  await page.locator("#pg-editor").fill('read_fasta("absent.fa")');
  await page.locator("#pg-run").click();
  await expect(page.locator("#pg-output .pg-output-error")).toContainText("absent.fa");
  // And it still runs the next thing.
  await page.locator("#pg-editor").fill("println(40 + 2)");
  await page.locator("#pg-run").click();
  await expect(page.locator("#pg-output")).toContainText("42");
  expect(errors).toEqual([]);
});

const FASTA = { name: "two.fa", mimeType: "text/plain", buffer: Buffer.from(">a\nACGT\n>b\nGGCC\n") };

async function biopeekOpensAFile(page) {
  await page.goto("/viewer.html");
  await page.locator("#vw-file-input").setInputFiles(FASTA);
  await expect(page.locator("#vw-count-chip")).toContainText("2");
}

test("BioPeek starts when its saved settings are damaged", async ({ page }) => {
  await page.addInitScript(() => {
    try { localStorage.setItem("vw-saved-views", "{not json"); } catch (e) { /* first load only */ }
  });
  await biopeekOpensAFile(page);
});

test("BioPeek starts when the browser refuses storage", async ({ page }) => {
  await page.addInitScript(() => {
    const refuse = () => { throw new DOMException("The operation is insecure.", "SecurityError"); };
    Storage.prototype.getItem = refuse;
    Storage.prototype.setItem = refuse;
    Storage.prototype.removeItem = refuse;
  });
  await biopeekOpensAFile(page);
  // Changing a setting, which is saved, must not throw either.
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  await page.locator("#vw-theme-toggle").click();
  expect(errors).toEqual([]);
});

test("the playground draws a plot, printed or left as the last value", async ({ page }) => {
  await page.goto("/playground.html");
  await expect(page.locator("#pg-status-text")).toHaveText("Ready", { timeout: 60_000 });
  for (const code of ["histogram([1, 2, 2, 3, 3, 3, 4])", "println(histogram([1, 2, 2, 3, 3, 3, 4]))"]) {
    await page.locator("#pg-editor").fill(code);
    await page.locator("#pg-run").click();
    await expect(page.locator("#pg-output svg")).toHaveCount(1);
    // A figure, not the text of one.
    await expect(page.locator("#pg-output")).not.toContainText("xmlns");
  }
});

test("Format lays the code out as bl fmt does", async ({ page }) => {
  await page.goto("/playground.html");
  await expect(page.locator("#pg-status-text")).toHaveText("Ready", { timeout: 60_000 });
  await page.locator("#pg-editor").fill("let x = 3\nif x > 2 {\nprintln(x)\n      println(x + 1)\n}\n");
  await page.locator("#pg-format").click();
  await expect(page.locator("#pg-editor")).toHaveValue("let x = 3\nif x > 2 {\n    println(x)\n    println(x + 1)\n}\n");
});

test("a shared link opens the same code and waits for Run", async ({ page, context }) => {
  const code = 'let name = "Zoë — β-globin"\nprintln(name)\nprintln(6 * 7)\n';
  await page.goto("/playground.html");
  await expect(page.locator("#pg-status-text")).toHaveText("Ready", { timeout: 60_000 });
  await page.locator("#pg-editor").fill(code);
  await page.locator("#pg-share").click();
  await expect.poll(() => page.url()).toContain("#code=");

  const reader = await context.newPage();
  await reader.goto(page.url());
  await expect(reader.locator("#pg-status-text")).toHaveText("Ready", { timeout: 60_000 });
  await expect(reader.locator("#pg-editor")).toHaveValue(code);
  // Someone else's code is shown, not run.
  await expect(reader.locator("#pg-output")).toContainText("shared link");
  await expect(reader.locator("#pg-output")).not.toContainText("42");
  await reader.locator("#pg-run").click();
  await expect(reader.locator("#pg-output")).toContainText("42");
  await expect(reader.locator("#pg-output")).toContainText("Zoë — β-globin");
});

test("a damaged shared link says so and leaves the editor alone", async ({ page }) => {
  await page.goto("/playground.html#code=%%%not-base64");
  await expect(page.locator("#pg-output")).toContainText("does not hold readable code");
  await expect(page.locator("#pg-editor")).not.toHaveValue("");
});
