import { execFileSync } from "node:child_process";
import { expect, test } from "@playwright/test";
import { examples } from "../../scripts/build-playground-examples.mjs";

// These are about the BioLang examples; the pages show JavaScript first.
test.beforeEach(async ({ context, baseURL }) => {
  await context.addCookies([{ name: "biolang_language", value: "biolang", url: baseURL }]);
});

// The plot and database examples in the Playground's menu (scripts/playground).

const all = examples();
const offline = all.filter((e) => e.code && !e.network && !/https:\/\/raw\./.test(e.code));

async function ready(page) {
  await page.goto("/playground.html");
  await expect(page.locator("#pg-status-text")).toHaveText("Ready", { timeout: 60_000 });
}

async function choose(page, name) {
  await page.locator("#pg-examples-toggle").click();
  await page.locator("#pg-examples-list [data-ex]").filter({ hasText: name }).first().click();
  await expect(page.locator("#pg-timing")).toHaveText(/ms/, { timeout: 60_000 });
}

test("js/playground-examples.js is built from scripts/playground", () => {
  execFileSync(process.execPath, ["scripts/build-playground-examples.mjs", "--check"]);
});

test("every plot example draws a figure", async ({ page }) => {
  await ready(page);
  for (const { name } of offline) {
    await choose(page, name);
    await expect(page.locator("#pg-output svg").first(), name).toBeVisible();
    await expect(page.locator("#pg-output [class*=error]"), name).toHaveCount(0);
  }
});

test("a database function sends its request and reads the answer", async ({ page, context }) => {
  await context.route("https://rest.uniprot.org/**", (route) => route.fulfill({
    headers: { "access-control-allow-origin": "*", "content-type": "text/plain" },
    body: ">sp|P1|TEST\nMKV\n",
  }));
  await ready(page);
  await page.locator("#pg-editor").fill('uniprot_fasta("P38398")');
  await page.locator("#pg-run").click();
  await expect(page.locator("#pg-output")).toContainText("MKV");
});

test("a database example in the docs opens in the Playground with what it needs", async ({ page, context }) => {
  await page.goto("/docs/apis/ncbi.html");
  const button = page.locator(".bl-run-btn", { hasText: "Open in Playground" }).first();
  await expect(button).toBeEnabled();

  const [tab] = await Promise.all([context.waitForEvent("page"), button.click()]);
  await tab.waitForLoadState("domcontentloaded");
  await expect(tab.locator("#pg-editor")).toHaveValue(/ncbi_|pubmed_/);

});

test("the home page comparison runs on the site's sample file", async ({ page }) => {
  await page.goto("/index.html", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "FASTQ: beside Python" }).click();
  const block = page.locator("pre", { hasText: 'read_fastq("reads.fastq")' }).locator("xpath=..");
  await block.locator(".bl-run-btn").click();
  await expect(block.locator(".bl-output")).toContainText("0.494", { timeout: 60_000 });
});

test("a service that gives no answer is reported by name", async ({ page, context }) => {
  await context.route("https://rest.kegg.jp/**", (route) => route.abort());
  await ready(page);
  await page.locator("#pg-editor").fill('kegg_get("hsa:7157")');
  await page.locator("#pg-run").click();
  await expect(page.locator("#pg-output")).toContainText("no answer from rest.kegg.jp");
});
