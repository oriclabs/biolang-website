import { expect, test } from "@playwright/test";

test("home hero is editable and runs in the browser", async ({ page }) => {
  await page.goto("/index.html", { waitUntil: "domcontentloaded" });
  const editor = page.getByLabel("Editable BioLang example");
  // JavaScript shows first.
  await page.getByRole("tab", { name: "BioLang", exact: true }).first().click();
  await expect(editor).toContainText('let sequence = dna"ATCGATCGATCG"');
  const wrapper = editor.locator("xpath=ancestor::div[1]");
  const run = wrapper.locator(".bl-run-btn");
  await expect(run).toBeEnabled();
  await run.click();
  await expect(wrapper.locator(".bl-result")).toContainText("0.5", { timeout: 30_000 });
  await editor.fill('let sequence = dna"GCGC"\ngc_content(sequence)');
  await run.click();
  await expect(wrapper.locator(".bl-result")).toContainText("1", { timeout: 30_000 });
});

test("a function of an imported package runs in the browser", async ({ page }) => {
  await page.goto("/index.html", { waitUntil: "domcontentloaded" });
  const editor = page.getByLabel("Editable BioLang example");
  // JavaScript shows first.
  await page.getByRole("tab", { name: "BioLang", exact: true }).first().click();
  const wrapper = editor.locator("xpath=ancestor::div[1]");
  const run = wrapper.locator(".bl-run-btn");
  await expect(run).toBeEnabled();
  await editor.fill('import "statistics" as stat\nround(stat.bayes_proportion(7, 20).mean, 4)');
  await run.click();
  await expect(wrapper.locator(".bl-result")).toContainText("0.3636", { timeout: 60_000 });
});

test("the hero's link takes the edited code to the Playground", async ({ page, context }) => {
  await page.goto("/index.html", { waitUntil: "domcontentloaded" });
  const editor = page.getByLabel("Editable BioLang example");
  // JavaScript shows first.
  await page.getByRole("tab", { name: "BioLang", exact: true }).first().click();
  const edited = 'let sequence = dna"GCGC"\ngc_content(sequence)';
  await editor.fill(edited);
  const link = page.getByRole("link", { name: "Open in Playground" });
  const [tab] = await Promise.all([context.waitForEvent("page"), link.click()]);
  await tab.waitForLoadState("domcontentloaded");
  await expect(tab.locator("#pg-editor")).toHaveValue(edited);
});

test("the JavaScript beside it is editable, runs, and goes to the Playground as edited", async ({ page, context }) => {
  await page.goto("/index.html");
  const editor = page.getByLabel("Editable JavaScript example");
  await expect(editor).toBeVisible();
  const shown = page.locator('.code-tab-pane[data-lang="JavaScript"]').first();
  const run = shown.locator(".bl-js-btn");
  await run.click();
  await expect(shown.locator(".bl-result")).toContainText("0.5", { timeout: 60_000 });
  await editor.fill('import { BioLang } from "biolang";\nconst bl = await BioLang.create();\nbl.println(bl.gcContent(bl.dna("GCGA")));');
  await run.click();
  await expect(shown.locator(".bl-result")).toContainText("0.75", { timeout: 30_000 });
  const opening = context.waitForEvent("page");
  await page.locator("#hero-playground-link").click();
  const playground = await opening;
  await expect(playground.locator("#pg-language")).toHaveValue("javascript");
  await expect(playground.locator("#pg-editor")).toHaveValue(/GCGA/);
});

test('the first answers agree with the sections they lead to, and one example shows at a time', async ({ page }) => {
  await page.goto('/index.html');
  // The generated tile holds the current number of matching runs.
  const runs = (await page.locator('a[href="/docs/examples/sdk-validation.html"]').last().textContent()).match(/\d+ of \d+ runs/)[0].replace(' runs', '');
  await expect(page.locator('.home-glance')).toContainText(runs);
  await expect(page.locator('#checked')).toContainText(`${runs} sample runs match`);
  for (const link of await page.locator('.home-glance a').all()) {
    await expect(page.locator(await link.getAttribute('href'))).toHaveCount(1);
  }
  await expect(page.locator('#languages details[open]')).toHaveCount(2);
  await page.getByRole('button', { name: 'Statistics', exact: true }).click();
  await expect(page.locator('[data-example-body]').filter({ visible: true })).toHaveCount(1);
  await expect(page.locator('[data-example-body="2"]')).toBeVisible();
});

test('a first answer opens the part it names, clear of the header', async ({ page }) => {
  await page.goto('/index.html');
  for (const [name, id] of [['Is it fast?', 'speed'], ['Is it right?', 'correctness'], ['Who it is for', 'who']]) {
    await page.evaluate(() => scrollTo(0, 0));
    await page.locator('.home-glance a', { hasText: name }).click();
    await expect(page.locator(`#${id}`)).toHaveAttribute('open', '');
    await expect.poll(async () => Math.round((await page.locator(`#${id} > summary`).boundingBox()).y)).toBeGreaterThan(55);
    await expect(page.locator(`#${id} > summary`)).toBeInViewport();
  }
  await page.goto('/index.html#containers');
  await page.reload();
  await expect(page.locator('#containers')).toHaveAttribute('open', '');
});

test('the page fits every width, and Run never covers the first example', async ({ page }) => {
  for (const width of [320, 360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 850 });
    await page.goto('/index.html');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${width}`).toBeLessThanOrEqual(0);
    if (width < 768) {
      await page.getByRole('link', { name: 'Run an example on this page' }).click();
      await expect(page.locator('#try .bl-js-btn').filter({ visible: true }).first()).toBeInViewport();
      continue;
    }
    await expect(page.locator('.hero-gradient .bl-js-btn').filter({ visible: true })).toHaveCount(1);
    const covered = await page.evaluate(() => {
      const shown = (all) => [...document.querySelectorAll(`.hero-gradient ${all}`)].find((el) => el.offsetParent);
      const text = document.createRange(), code = shown('pre code'), run = shown('.bl-js-btn').getBoundingClientRect();
      text.selectNodeContents(code);
      return [...text.getClientRects()].some((r) => r.right > run.left && r.left < run.right && r.bottom > run.top && r.top < run.bottom);
    });
    expect(covered, `${width}`).toBe(false);
  }
});

test('Learn in the phone menu leads to the Learn site', async ({ page }) => {
  await page.goto('/index.html');
  await expect(page.locator('#more-sheet a', { hasText: /^Learn$/ })).toHaveAttribute('href', 'https://learn.biolang.dev/');
});
