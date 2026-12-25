import { createRequire } from "node:module";
import { expect, test } from "@playwright/test";

const format = createRequire(import.meta.url)("../../js/result-format.js");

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

test("a topic narrows the examples, and a search looks in all of them", async ({ page }) => {
  await page.goto("/playground.html");
  await page.locator("#pg-examples-toggle").click();
  const visible = page.locator("#pg-examples-list [data-ex]:visible");
  const all = await visible.count();
  const topic = page.locator("#pg-examples-topics button", { hasText: "Databases" });
  await topic.click();
  await expect(topic).toHaveAttribute("aria-pressed", "true");
  await expect(topic).toContainText(String(await visible.count()));
  expect(await visible.count()).toBeLessThan(all);
  await page.locator("#pg-examples-search").fill("histogram");
  await expect(visible.first()).toContainText("Histogram");
  // The panel fits the window.
  const box = await page.locator("#pg-examples-menu").boundingBox();
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize().width);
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

test("the open example is named, and Next example opens the one after it", async ({ page }) => {
  await ready(page);
  await page.locator("#pg-output [data-open-topic]", { hasText: "Plots: charts" }).click();
  const shown = page.locator("#pg-examples-list [data-ex]:visible");
  await expect(shown.first()).toContainText("Bar chart");
  await shown.first().click();
  await expect(page.locator("#pg-title")).toHaveText("Bar chart");
  await expect(page.locator("#pg-output svg")).toHaveCount(1);
  await page.locator("#pg-next").click();
  await expect(page.locator("#pg-title")).toHaveText("Line chart with two groups");
  await page.locator("#pg-editor").press("End");
  await page.locator("#pg-editor").pressSequentially("#");
  await expect(page.locator("#pg-title")).toHaveText(/\(edited\)$/);
});

test("the divider moves with the keyboard and stays where it was put", async ({ page }) => {
  await ready(page);
  const width = async () => (await page.locator("#pg-editor-panel").boundingBox()).width;
  const before = await width();
  await page.locator("#pg-split").focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  const wider = await width();
  expect(wider).toBeGreaterThan(before + 50);
  await page.reload();
  expect(Math.abs(await width() - wider)).toBeLessThan(2);
});

test("on a phone, a run shows the output and Code goes back", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/playground.html");
  await expect(page.locator("#pg-status-dot")).not.toHaveClass(/loading/, { timeout: 60_000 });
  await expect(page.locator("#pg-output")).toBeHidden();
  await page.locator("#pg-run").click();
  await expect(page.locator("#pg-output")).toBeVisible();
  await expect(page.locator("#pg-output")).toContainText("Rev-comp");
  await page.locator(".pg-tab", { hasText: "Code" }).click();
  await expect(page.locator("#pg-editor")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test("the code is coloured, and lines up with what is typed", async ({ page }) => {
  await ready(page);
  const colours = page.locator("#pg-colours pre");
  await expect(colours.locator(".hljs-comment").first()).toHaveText(/BioLang Playground/);
  const editor = page.locator("#pg-editor");
  const long = Array.from({ length: 80 }, (_, i) => `let value_${i} = "${"x".repeat(150)}" # <b>${i}</b>`).join("\n");
  await editor.fill(long);
  // textContent: nothing in the code became markup.
  expect((await colours.textContent()).trimEnd()).toBe(long);
  const same = await page.evaluate(() => {
    const e = document.getElementById("pg-editor"), p = document.querySelector("#pg-colours pre");
    e.scrollTop = 500; e.scrollLeft = 300; e.dispatchEvent(new Event("scroll"));
    const a = getComputedStyle(e), b = getComputedStyle(p);
    return { fonts: ["fontFamily", "fontSize", "lineHeight", "paddingLeft", "paddingTop", "letterSpacing", "tabSize"].filter((k) => a[k] !== b[k]),
      width: Math.abs(p.scrollWidth - e.scrollWidth), moved: p.style.transform };
  });
  expect(same.fonts).toEqual([]);
  // A text box leaves its right padding (16px) out of its own width.
  expect(same.width).toBeLessThanOrEqual(16);
  expect(same.moved).toBe("translate(-300px, -500px)");
});

test("a plot saves as SVG and PNG, the printed text as a file", async ({ page }) => {
  await ready(page);
  await page.locator("#pg-output [data-starter]", { hasText: "Volcano" }).click();
  await expect(page.locator(".pg-figure")).toHaveCount(2);
  const saved = async (button) => {
    const [file] = await Promise.all([page.waitForEvent("download"), button.click()]);
    const parts = [];
    for await (const part of await file.createReadStream()) parts.push(part);
    return { name: file.suggestedFilename(), bytes: Buffer.concat(parts) };
  };
  const figure = page.locator(".pg-figure").first();
  const svg = await saved(figure.getByRole("button", { name: "Save SVG" }));
  expect(svg.name).toBe("volcano-and-ma-plots.svg");
  expect(svg.bytes.toString()).toMatch(/^<svg[\s\S]*<\/svg>$/);
  const png = await saved(figure.getByRole("button", { name: "Save PNG" }));
  expect(png.name).toBe("volcano-and-ma-plots.png");
  expect(png.bytes.subarray(1, 4).toString()).toBe("PNG");
  expect(png.bytes.length).toBeGreaterThan(5000);
  const text = await saved(page.locator("#pg-save"));
  expect(text.bytes.toString()).toContain("genes pass both cut-offs");
  expect(text.bytes.toString()).not.toContain("Save SVG");
});

test("long records and JSON are laid out, other text is left alone", () => {
  const { layOut, blocks } = format;
  // Short, or not data: untouched.
  for (const text of ["{a: 1, b: [1, 2]}", "[1, 2, 3]", "plain, text: with {braces", "", "{" + "x ".repeat(60)]) expect(layOut(text)).toBe(text);
  const names = "a rather long title, with a comma";
  expect(layOut(`{title: ${names}, counts: {A: 1, C: 2}, note: something else that is long enough}`)).toBe(
    `{\n  title: ${names},\n  counts: {A: 1, C: 2},\n  note: something else that is long enough\n}`);
  const json = JSON.stringify({ gene: "TP53", ids: [7157, 11998], about: "a \"quoted\" thing, long enough to need more than a line" });
  expect(layOut(json)).toBe(JSON.stringify(JSON.parse(json), null, 2));
  const big = `{"id": 12345678901234567890, "about": "${"long ".repeat(20)}"}`;
  expect(layOut(big)).toContain("12345678901234567890");
  // Nothing is lost or added but spaces, line ends and nothing else.
  const list = `[${Array.from({ length: 90 }, (_, i) => i * 1.5).join(", ")}]`;
  expect(layOut(list).replace(/\s/g, "")).toBe(list.replace(/\s/g, ""));
  expect(blocks("one\n\nTable: 1 rows x 1 cols\n g    \n a    \ntwo\n").map((b) => b.kind)).toEqual(["text", "text", "table", "text"]);
});

test("a record with a table in it is readable, and keeps its columns", async ({ page }) => {
  await ready(page);
  await page.locator("#pg-editor").fill("let fit = linear_fit_data([1, 2, 3], [2, 4, 7])\nprintln(fit)\nfit");
  await page.locator("#pg-run").click();
  const block = page.locator(".pg-output-line.pg-block");
  await expect(block).toHaveCount(2);
  await expect(block.first().locator(".pg-key").filter({ hasText: /^slope$/ })).toHaveCount(1);
  await expect(block.first()).toHaveCSS("white-space", "pre");
  expect(await page.evaluate(() => document.getElementById("pg-output").scrollWidth <= document.getElementById("pg-output").clientWidth)).toBe(true);
});

test("a table is copied with its columns and whole values, a plot as an image", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await ready(page);
  const long = "a value much longer than the forty characters a printed cell is given";
  await page.locator("#pg-editor").fill(`let t = table({gene: ["TP53", nil], note: ["${long}", "p | q"]})\nprintln(t)\nprintln(table({n: range(0, 600)}))\nhistogram([1, 2, 2, 3])`);
  await page.locator("#pg-run").click();
  const copy = page.getByRole("button", { name: "Copy table" });
  await expect(copy).toHaveCount(2);
  await copy.first().click();
  await expect(page.locator(".pg-figure-actions").first()).toContainText("Copied");
  expect((await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, "\n")).toBe(`gene\tnote\nTP53\t${long}\n\tp | q`);
  await page.locator(".pg-figure-actions button").nth(1).click();
  await expect(page.locator(".pg-figure-actions").nth(1)).toContainText("first 500 of 600 rows");
  await page.getByRole("button", { name: "Copy image" }).click();
  await expect(page.locator(".pg-figure .pg-figure-actions")).toContainText("Copied");
  expect(await page.evaluate(async () => (await navigator.clipboard.read())[0].types)).toContain("image/png");
});

test("numbers keep every digit when results are laid out, parsed or copied", async ({ page, context }) => {
  const { layOut, parseExact } = format;
  const pad = "long enough to need more than one line ".repeat(2);
  for (const number of ["1e-400", "1e400", "0.12345678901234567890", "9007199254740993", "1.0", "-0.0", "1.5E+3"]) {
    const text = `{"value": ${number}, "note": "${pad}"}`;
    expect(layOut(text)).toBe(`{\n  "value": ${number},\n  "note": "${pad}"\n}`);
  }
  // Only what JavaScript cannot hold becomes text; strings are never touched.
  expect(parseExact('[9007199254740993, 9007199254740992, 1e-400, 0.1, 1.0, 1e21, -0.0, "x \\" 9007199254740993"]'))
    .toEqual(["9007199254740993", 9007199254740992, "1e-400", 0.1, 1, 1e21, -0, 'x " 9007199254740993']);

  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await ready(page);
  await page.locator("#pg-editor").fill("println(table({id: [9007199254740993, -9223372036854775807]}))");
  await page.locator("#pg-run").click();
  await page.getByRole("button", { name: "Copy table" }).click();
  await expect(page.locator(".pg-figure-actions")).toContainText("Copied");
  expect((await page.evaluate(() => navigator.clipboard.readText())).split(/\r?\n/)).toEqual(["id", "9007199254740993", "-9223372036854775807"]);
});

test("replaced code can still be restored after a look at another language", async ({ page }) => {
  await ready(page);
  await page.locator("#pg-editor").fill("let mine = 42");
  await page.locator("#pg-examples-toggle").click();
  await page.locator("#pg-examples-list button:visible").first().click();
  const bar = page.locator("#pg-restore-bar");
  await expect(bar).toBeVisible();
  await page.locator("#pg-language").selectOption("python");
  await expect(bar).toBeHidden();
  await page.locator("#pg-language").selectOption("biolang");
  await expect(bar).toBeVisible();
  await page.locator("#pg-restore").click();
  await expect(page.locator("#pg-editor")).toHaveValue("let mine = 42");
});

test("the Playground opens and runs offline after a visit to another page", async ({ page, context }) => {
  await page.goto("/index.html?offline-test", { waitUntil: "load" });
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(async () => (await Promise.all(["/js/playground-examples.js", "/js/result-format.js", "/playground.html"].map((f) => caches.match(f)))).every(Boolean))).toBe(true);
  await page.reload({ waitUntil: "load" });
  // The engine is kept when a page asks for it, not on every visit.
  await page.evaluate(() => navigator.serviceWorker.controller.postMessage({ type: "cache-tools" }));
  await expect.poll(() => page.evaluate(async () => !!(await caches.match("/wasm/bl_wasm_bg.wasm"))), { timeout: 60_000 }).toBe(true);
  await page.evaluate(async () => {
    // The saved page as it is published: with the versions in its links.
    for (const name of await caches.keys()) {
      const cache = await caches.open(name);
      const saved = await cache.match("/playground.html");
      if (saved) await cache.put("/playground.html", new Response((await saved.text()).replace(/(src="[^"]+\.js)(\?v=\w+)?"/g, '$1?v=0123456789"'), { headers: { "Content-Type": "text/html" } }));
    }
  });
  await context.setOffline(true);
  await page.goto("/playground.html?offline-test", { waitUntil: "load" });
  await expect(page.locator("#pg-status-text")).toHaveText("Ready");
  await page.locator("#pg-editor").fill("println(6 * 7)");
  await page.locator("#pg-run").click();
  await expect(page.locator("#pg-output")).toContainText("42");
  await context.setOffline(false);
});

// A layered plot holds an SVG in its SVG. Cut at the first </svg>, it was shown as text.
test("a plot that holds another is drawn whole, in the Playground and beside an example", async ({ page, context }) => {
  await page.goto("/playground.html");
  await expect(page.locator("#pg-status-text")).toHaveText("Ready", { timeout: 60_000 });
  await page.locator("#pg-editor").fill('println("before")\nprintln(layered_plot(table({g: ["a", "a", "a", "b", "b", "b"], v: [1, 2, 3, 4, 5, 7]}), {x: "g", y: "v", layers: [{geom: "boxplot"}]}))\nprintln("after")');
  await page.locator("#pg-run").click();
  await expect(page.locator("#pg-output .pg-figure svg svg").first()).toBeAttached({ timeout: 30_000 });
  await expect(page.locator("#pg-output")).toContainText("after");
  await expect(page.locator("#pg-output")).not.toContainText("<rect");

  await context.route("https://raw.githubusercontent.com/**", (route) => route.fulfill({
    headers: { "access-control-allow-origin": "*" }, contentType: "text/plain",
    body: "patient,group,before,after\nP1,placebo,9,9.1\nP2,placebo,9,9.4\nP3,low,9,10\nP4,low,9,10.4\nP5,high,9,12\nP6,high,9,11.2\n",
  }));
  await page.goto("/index.html");
  await page.locator('[data-example="box"]').click();
  const example = page.locator('[data-example-body="box"]');
  await example.getByRole("tab", { name: "BioLang", exact: true }).click();
  await example.getByRole("button", { name: /Run/ }).filter({ visible: true }).click();
  await expect(example.locator("figcaption")).toContainText("Drawn in your browser", { timeout: 60_000 });
});
