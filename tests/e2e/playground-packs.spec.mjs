import { expect, test } from "@playwright/test";

/**
 * The playground's example menu is driven by the published pack catalog rather
 * than a hardcoded list, so a new pack appears without editing wasm-playground.js.
 *
 * The catalog here is a small one of the test's own, in the shape
 * scripts/build-packs.mjs writes: the Rosalind packs' solutions are private,
 * so a checkout cannot build those packs whole.
 */
const PACK = {
  id: "test-pack",
  name: "Test pack",
  bundle: { file: "test-pack.json" },
  index: [
    { id: "ONE", title: "Counting bases", file: "examples/one.bl", status: "solved", network: false },
    { id: "TWO", title: "Asking a database", file: "examples/two.bl", status: "solved", network: true },
  ],
};
const BUNDLE = { files: {
  "examples/one.bl": '# Pack example one\nprintln(seq_len(dna"ACGTAC") * 7)\n',
  "examples/two.bl": "# Pack example two\nprintln(1)\n",
} };

async function withPack(page) {
  await page.route("**/packs/index.json", (route) => route.fulfill({ json: { schemaVersion: 1, packs: [PACK] } }));
  await page.route("**/packs/test-pack.json", (route) => route.fulfill({ json: BUNDLE }));
  await page.goto("/playground.html");
  await page.locator("#pg-examples-toggle").click();
  return page.locator("#pg-examples-menu");
}

test("pack problems appear in the examples menu and run", async ({ page }) => {
  const menu = await withPack(page);
  await expect(menu.locator(".pg-ex-cat", { hasText: "Test pack" })).toBeVisible();
  // The pack is a topic like the others.
  await menu.locator("#pg-examples-topics button", { hasText: "Test pack" }).click();
  const one = menu.locator('[data-pack-ex="test-pack:ONE"]');
  await expect(one).toContainText("Counting bases");
  await one.click();
  await expect(page.locator("#pg-editor")).toHaveValue(/Pack example one/);
  await expect(page.locator("#pg-output")).toContainText("42", { timeout: 60_000 });
});

test("network problems are labelled before they are chosen", async ({ page }) => {
  const menu = await withPack(page);
  await expect(menu.locator('[data-pack-ex="test-pack:TWO"]')).toContainText("needs NCBI");
  await expect(menu.locator('[data-pack-ex="test-pack:ONE"]')).not.toContainText("needs NCBI");
});

test("the built-in examples still work when no catalog is published", async ({ page }) => {
  // A site built before packs existed, or an offline copy, must not lose its
  // own examples because a fetch failed.
  await page.route("**/packs/index.json", (route) => route.fulfill({ status: 404, body: "" }));
  await page.goto("/playground.html");

  await page.locator("#pg-examples-toggle").click();
  const hello = page.locator("#pg-examples-menu button", { hasText: "Hello DNA" });
  await expect(hello).toBeVisible();
  await hello.click();
  await expect(page.locator("#pg-output")).toContainText("GC", { timeout: 120_000 });
});
