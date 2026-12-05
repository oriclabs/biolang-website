import { expect, test } from "@playwright/test";

const highlighted = (page) => page.locator("pre code span[class^='hljs-']");

test("code on a docs page is highlighted without any other site", async ({ page }) => {
  const elsewhere = [];
  // Refuse everything not served by this site: what is left is what a reader
  // behind a strict firewall, or one of the CDN's bad days, would see.
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin === new URL(page.url() === "about:blank" ? "http://localhost:3000" : page.url()).origin) {
      return route.continue();
    }
    elsewhere.push(url.host + url.pathname);
    return route.abort();
  });
  await page.goto("/docs/bio/formats.html", { waitUntil: "load" });
  await expect(highlighted(page).first()).toBeVisible();
  expect(elsewhere.filter((url) => /highlight/.test(url))).toEqual([]);

  // Both themes' colours come from this site too.
  const toggle = page.getByRole("button", { name: "Switch between light and dark" }).first();
  const seen = [];
  for (let i = 0; i < 2; i++) {
    await toggle.click();
    const dark = await page.evaluate(() => document.documentElement.classList.contains("dark"));
    const theme = await page.locator("#hljs-theme").getAttribute("href");
    expect(theme).toMatch(dark ? /github-dark\.min\.css(\?v=\w+)?$/ : /github\.min\.css(\?v=\w+)?$/);
    expect(theme).not.toMatch(/^https?:/);
    expect(await page.evaluate((href) => fetch(new URL(href, location.href)).then((r) => r.status), theme)).toBe(200);
    seen.push(theme);
  }
  expect(new Set(seen).size).toBe(2);
});

test("a first visit does not download the interpreter, and tools still work offline later", async ({ page, context }) => {
  const fetched = [];
  page.on("request", (request) => fetched.push(new URL(request.url()).pathname));
  const cached = (path) => page.evaluate(async (p) => !!(await caches.match(p, { ignoreSearch: true })), path);

  // `?offline-test` makes the worker behave on localhost as it does live.
  await page.goto("/index.html?offline-test", { waitUntil: "load" });
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => cached("/offline.html")).toBe(true);
  await expect.poll(() => cached("/playground.html")).toBe(true);
  await expect.poll(() => cached("/js/wasm-playground.js")).toBe(true);
  await expect.poll(() => cached("/assets/vendor/highlight/highlight.min.js")).toBe(true);
  // Ten megabytes that a reader of the home page never asked for.
  await page.waitForTimeout(1500);
  expect(await cached("/wasm/bl_wasm_bg.wasm")).toBe(false);
  expect(fetched.filter((path) => path.endsWith(".wasm"))).toEqual([]);

  // Opening a tool fetches the interpreter, and that copy is kept.
  await page.goto("/playground.html?offline-test", { waitUntil: "load" });
  await expect(page.locator("#pg-status-text")).toHaveText("Ready", { timeout: 60_000 });
  await expect.poll(() => cached("/wasm/bl_wasm_bg.wasm")).toBe(true);

  await context.setOffline(true);
  await page.goto("/playground.html?offline-test", { waitUntil: "load" });
  await expect(page.locator("#pg-status-text")).toHaveText("Ready", { timeout: 60_000 });
  await page.locator("#pg-editor").fill("println(40 + 2)");
  await page.locator("#pg-run").click();
  await expect(page.locator("#pg-output")).toContainText("42");
  await context.setOffline(false);
});

test("opening BioPeek keeps the interpreter for offline use", async ({ page }) => {
  await page.goto("/viewer.html?offline-test", { waitUntil: "load" });
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect
    .poll(() => page.evaluate(async () => !!(await caches.match("/wasm/bl_wasm_bg.wasm"))), { timeout: 60_000 })
    .toBe(true);
});
