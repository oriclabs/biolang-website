import { expect, test } from "@playwright/test";

// These are about the BioLang examples; the pages show JavaScript first.
test.beforeEach(async ({ context, baseURL }) => {
  await context.addCookies([{ name: "biolang_language", value: "biolang", url: baseURL }]);
});

// A page of the kind the docs are made of: one block that uses a keyword
// followed by a parenthesis, which the runner once took for a call to a
// function the browser does not have.
const PAGE = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>keywords</title></head>
<body class="components-loaded">
<pre><code class="language-biolang">let x = 1
unless (x > 2) {
  println("small")
}
</code></pre>
<pre><code class="language-biolang">let y = 2
not_a_builtin_anywhere(y)
println(y)
</code></pre>
<script src="../../js/playground.js"></script>
</body></html>`;

test("a block that uses a keyword the runner was never told about can still be run", async ({ page }) => {
  await page.route("**/docs/zz/keywords.html", (route) =>
    route.fulfill({ contentType: "text/html", body: PAGE })
  );
  // The catalog as the site publishes it once the interpreter lists its keywords.
  await page.route("**/wasm/builtins.json", async (route) => {
    const response = await route.fetch();
    const catalog = await response.json();
    catalog.keywords = catalog.keywords || ["let", "if", "unless", "guard", "when", "while", "match"];
    await route.fulfill({ response, json: catalog });
  });
  await page.goto("/docs/zz/keywords.html");
  const buttons = page.locator(".bl-run-btn");
  await expect(buttons).toHaveCount(2);
  await expect(buttons.nth(0)).toHaveText(/Run/);
  await expect(buttons.nth(0)).toBeEnabled();
  // A name that really is unknown is still caught.
  await expect(buttons.nth(1)).toHaveText(/CLI Only/);

  await buttons.nth(0).click();
  await expect(page.locator(".bl-output").first()).toContainText("small", { timeout: 60_000 });
});
