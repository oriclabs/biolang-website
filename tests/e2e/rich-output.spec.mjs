import { test, expect } from "@playwright/test";

// These are about the BioLang examples; the pages show JavaScript first.
test.beforeEach(async ({ context, baseURL }) => {
  await context.addCookies([{ name: "biolang_language", value: "biolang", url: baseURL }]);
});

let runMarker = 0;

async function warmRuntime(page, sourceText) {
  // These tests exercise rich-output rendering, not download timing. Load the
  // module first so a slow cold WebAssembly compile cannot mask a UI failure.
  await page.waitForSelector(".bl-run-btn");
  await page.evaluate(async (needle) => {
    const wasm = await import("/wasm/bl_wasm.js");
    await wasm.default();
    wasm.init();
    wasm.reset();
    const block = Array.from(document.querySelectorAll("pre")).find((pre) =>
      pre.textContent.includes(needle),
    );
    const code = block && block.querySelector("code");
    wasm.evaluate(code ? code.textContent : "nil");
  }, sourceText);
}

async function runExample(page, sourceText) {
  // A tutorial may repeat a short example inside a later full workflow.
  // Run the first documented occurrence so the locator remains unambiguous.
  // The page marks blocks before it gives them their buttons.
  await page.waitForSelector(".bl-run-btn", { state: "attached" });
  const block = page.locator("pre[data-runnable]").filter({ hasText: sourceText }).first();
  const marker = `rich-output-${++runMarker}`;
  await block.evaluate((pre, value) => {
    // copy-code.js may wrap the <pre> after playground.js has already created
    // its own wrapper. Find the wrapper that owns this block's Run button.
    let wrapper = pre.parentElement;
    while (wrapper && !Array.from(wrapper.children).some((child) => child.classList.contains("bl-run-btn"))) {
      wrapper = wrapper.parentElement;
    }
    if (!wrapper) throw new Error("runnable block has no playground wrapper");
    wrapper.dataset.richOutputTest = value;
  }, marker);
  const wrapper = page.locator(`[data-rich-output-test="${marker}"]`);
  const run = wrapper.locator(":scope > .bl-run-btn");

  await expect(run).toBeVisible();
  await run.click();
  const button = await run.elementHandle();
  await page.waitForFunction((element) => !element.disabled, button, { timeout: 150_000 });
  return wrapper.locator(":scope > .bl-output");
}

test("SVG-returning bio plots render visually", async ({ page }) => {
  await page.goto("/docs/builtins/bio-plots.html", { waitUntil: "domcontentloaded" });

  const documentedOncoprint = page.locator("#oncoprint > .mt-2 svg");
  await expect(documentedOncoprint.locator("text")).toContainText([
    "TP53",
    "BRCA1",
    "EGFR",
    "OncoPrint",
  ]);
  await expect(documentedOncoprint).not.toContainText("Mutation Landscape");

  const oncoprint = await runExample(page, "oncoprint(muts");
  await expect(oncoprint.locator("svg")).toBeVisible();
  await expect(oncoprint.locator("svg text").filter({ hasText: "OncoPrint" })).toBeVisible();
  await expect(oncoprint).not.toContainText('→ "<svg');

  const sashimi = await runExample(page, "sashimi(junctions");
  await expect(sashimi.locator("svg")).toBeVisible();
  await expect(sashimi).not.toContainText('→ "<svg');
});

test("tutorial figures use a compact responsive publication gallery", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/docs/tutorials/visualization.html", { waitUntil: "domcontentloaded" });
  await warmRuntime(page, "let p = plot(data");

  const output = await runExample(page, "let p = plot(data");
  const figures = output.locator(".bl-svg-output");
  await expect(figures).toHaveCount(3);
  await expect(figures.locator(":scope > svg")).toHaveCount(3);

  const desktop = await output.evaluate((panel) => {
    const frame = panel.querySelector("pre.bl-visual-result-frame");
    const gallery = frame.querySelector(".bl-visual-gallery");
    return {
      themes: Array.from(gallery.querySelectorAll(".bl-svg-output > svg"), (svg) =>
        svg.getAttribute("data-biolang-theme"),
      ),
      frameOverflowY: getComputedStyle(frame).overflowY,
      hasInternalScroll: frame.scrollHeight > frame.clientHeight + 2,
      display: getComputedStyle(gallery).display,
      columns: getComputedStyle(gallery).gridTemplateColumns.split(" ").filter(Boolean).length,
    };
  });
  expect(desktop).toEqual({
    // The third is a layered_plot(), which has themes of its own.
    themes: ["publication", "publication", null],
    frameOverflowY: "visible",
    hasInternalScroll: false,
    display: "grid",
    columns: 3,
  });

  await page.setViewportSize({ width: 640, height: 900 });
  const mobileColumns = await output.locator(".bl-visual-gallery").evaluate((gallery) =>
    getComputedStyle(gallery).gridTemplateColumns.split(" ").filter(Boolean).length,
  );
  expect(mobileColumns).toBe(1);
});
