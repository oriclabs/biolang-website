import { test, expect } from "@playwright/test";

test("biological plot catalogue previews, filters, and downloads every renderer", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/docs/builtins/bio-plots.html", { waitUntil: "domcontentloaded" });

  const gallery = page.locator("#bio-plot-gallery");
  const cards = gallery.locator(".bio-plot-card");
  await expect(cards).toHaveCount(21);
  await expect(gallery.locator("[data-plot-count]")).toHaveText("21 plots");

  const catalogue = await cards.evaluateAll((items) => items.map((card) => ({
    title: card.querySelector(".bio-plot-card-title")?.textContent,
    imageLoaded: Boolean(card.querySelector("img")?.complete && card.querySelector("img")?.naturalWidth),
  })));
  expect(new Set(catalogue.map((item) => item.title)).size).toBe(21);
  expect(catalogue.every((item) => item.imageLoaded)).toBe(true);

  const columns = await gallery.locator(".bio-plot-grid").evaluate((grid) =>
    getComputedStyle(grid).gridTemplateColumns.split(" ").filter(Boolean).length,
  );
  expect(columns).toBe(3);

  await gallery.locator("[data-plot-search]").fill("survival");
  await expect(gallery.locator("[data-plot-count]")).toHaveText("1 plot");
  await expect(cards.filter({ visible: true })).toHaveCount(1);
  await expect(cards.filter({ visible: true }).locator(".bio-plot-card-title")).toHaveText("kaplan_meier");

  await gallery.locator("[data-plot-search]").fill("");
  await expect(gallery.locator("[data-plot-count]")).toHaveText("21 plots");

  const firstPreview = cards.first().locator(".bio-plot-preview");
  await firstPreview.focus();
  await firstPreview.click();
  const modal = page.locator("#bio-plot-modal");
  await expect(modal).not.toHaveAttribute("hidden", "");
  await expect(modal.locator("[data-modal-title]")).toHaveText("manhattan");
  await expect(modal.locator("[data-modal-code]")).toContainText("manhattan(hits");
  await expect(modal.locator("[data-download-svg]")).toHaveAttribute("href", /manhattan\.svg$/);
  await expect(modal.locator("[data-download-png]")).toHaveAttribute("href", /manhattan@2x\.png$/);
  await expect(modal.locator("[data-docs-link]")).toHaveAttribute("href", "#manhattan");
  expect(await modal.locator("[data-modal-image]").evaluate((img) => img.complete && img.naturalWidth > 0)).toBe(true);
  await modal.locator("[data-copy-code]").click();
  await expect(modal.locator("[data-copy-code]")).toHaveText("Copied");

  await page.keyboard.press("Escape");
  await expect(modal).toHaveAttribute("hidden", "");
  await expect(firstPreview).toBeFocused();

  await page.setViewportSize({ width: 640, height: 900 });
  const mobileColumns = await gallery.locator(".bio-plot-grid").evaluate((grid) =>
    getComputedStyle(grid).gridTemplateColumns.split(" ").filter(Boolean).length,
  );
  expect(mobileColumns).toBe(1);
});
