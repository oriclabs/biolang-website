import { devices, expect, test } from "@playwright/test";

const { defaultBrowserType, ...phone } = devices["Pixel 7"];

test.describe("phone bar", () => {
  test.use({ ...phone });

  test("shows the four main places and marks the current one", async ({ page }) => {
    await page.goto("/playground.html", { waitUntil: "domcontentloaded" });
    const bar = page.getByRole("navigation", { name: "Main, small screens" });
    await expect(bar).toBeVisible();
    for (const name of ["Docs", "Playground", "Books", "Tools"]) await expect(bar.getByRole("link", { name })).toBeVisible();
    await expect(bar.locator('[aria-current="page"]')).toHaveText("Playground");
    // The bar sits on the bottom edge and the page is not wider than the screen.
    const box = await bar.boundingBox();
    const size = page.viewportSize();
    expect(Math.round(box.y + box.height)).toBe(size.height);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });

  test("More opens a sheet with the rest of the site and closes again", async ({ page }) => {
    await page.goto("/index.html", { waitUntil: "domcontentloaded" });
    const more = page.getByRole("button", { name: "More" });
    await more.click();
    const sheet = page.getByRole("dialog", { name: "More" });
    await expect(sheet).toBeVisible();
    for (const name of ["Get started", "Language", "Builtins", "Tutorials", "Contact"]) await expect(sheet.getByRole("link", { name, exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(more).toBeFocused();
  });

  test("the site can be installed and a documentation page keeps its own menu", async ({ page }) => {
    await page.goto("/docs/getting-started/index.html", { waitUntil: "domcontentloaded" });
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", /manifest-site\.json$/);
    const manifest = await (await page.request.get("/manifest-site.json")).json();
    expect(manifest.start_url).toBe("/");
    expect(manifest.display).toBe("standalone");
    await expect(page.getByRole("button", { name: "Show the documentation menu" })).toBeVisible();
  });

  test("the viewer keeps its own app manifest", async ({ page }) => {
    await page.goto("/viewer.html", { waitUntil: "domcontentloaded" });
    await expect(page.locator('link[rel="manifest"]')).toHaveCount(1);
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", "manifest.json");
  });
});

test("wide screens do not get the phone bar", async ({ page }) => {
  await page.goto("/index.html", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("navigation", { name: "Main, small screens" })).toBeHidden();
});

test.describe("offline", () => {
  test.use({ ...phone });

  test("an opened page can be read again offline and an unopened one says so", async ({ page, context }) => {
    // `?offline-test` makes the worker behave on localhost as it does live.
    await page.goto("/index.html?offline-test", { waitUntil: "load" });
    await page.evaluate(() => navigator.serviceWorker.ready);
    await expect.poll(() => page.evaluate(async () => !!(await caches.match("/offline.html")))).toBe(true);
    await page.goto("/docs/getting-started/index.html?offline-test", { waitUntil: "load" });
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await page.reload({ waitUntil: "load" });
    await context.setOffline(true);
    await page.goto("/docs/getting-started/index.html?offline-test", { waitUntil: "load" });
    await expect(page).toHaveTitle(/Installation/);
    await page.goto("/docs/language/index.html?offline-test", { waitUntil: "load" });
    await expect(page.getByRole("heading", { name: "You are offline" })).toBeVisible();
    await context.setOffline(false);
  });
});

test.describe("light and dark on a phone", () => {
  test.use({ ...phone, colorScheme: "dark" });

  test("the switch changes the page and tells the browser which mode it is in", async ({ page }) => {
    await page.goto("/index.html", { waitUntil: "domcontentloaded" });
    const scheme = page.locator('meta[name="color-scheme"]');
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(scheme).toHaveAttribute("content", "dark");
    await page.getByRole("button", { name: "Switch between light and dark" }).tap();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    // `only light` stops a browser that darkens pages by itself from undoing the choice.
    await expect(scheme).toHaveAttribute("content", "only light");
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toMatch(/only/);
    await page.goto("/docs/getting-started/index.html", { waitUntil: "domcontentloaded" });
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await expect(page.locator("#bottom-bar")).toHaveCSS("background-color", "rgb(243, 245, 244)");
  });
});
