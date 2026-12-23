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
  await page.getByRole('button', { name: 'DNA operations' }).click();
  await expect(page.locator('[data-example-body]').filter({ visible: true })).toHaveCount(1);
  await expect(page.locator('[data-example-body="dna"]')).toBeVisible();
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

test('Run draws the plot in place of the picture, in both languages, and it can be saved', async ({ page, context }) => {
  await context.route('https://raw.githubusercontent.com/**', (route) => route.fulfill({
    headers: { 'access-control-allow-origin': '*' }, contentType: 'text/plain',
    body: 'gene,log2fc,padj\nA,2.5,0.0001\nB,-2.1,0.0003\nC,0.1,0.9\n',
  }));
  for (const language of ['JavaScript', 'BioLang']) {
    await page.goto('/index.html');
    const plot = page.locator('[data-example-body="volcano"]');
    await expect(plot.getByRole('tab', { name: 'JavaScript' })).toHaveAttribute('aria-selected', language === 'JavaScript' ? 'true' : /./);
    await expect(plot.getByRole('img')).toBeVisible();
    await plot.getByRole('tab', { name: language, exact: true }).click();
    await plot.getByRole('button', { name: /Run/ }).filter({ visible: true }).click();
    await expect(plot.locator('figcaption')).toContainText('Drawn in your browser', { timeout: 60_000 });
    await expect(plot.locator('.home-plot-picture svg')).toContainText('With the steroid, against without');
    await expect(plot.locator('.bl-output').filter({ visible: true })).toHaveCount(0);
    const saved = page.waitForEvent('download');
    await plot.getByRole('button', { name: 'Save SVG' }).click();
    expect((await saved).suggestedFilename()).toBe('volcano.svg');
  }
});

test('on a phone Run is big enough for a finger and covers no code', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  for (const url of ['/index.html', '/docs/bio/formats.html']) {
    await page.goto(url);
    for (const language of ['JavaScript', 'BioLang']) {
      await page.getByRole('tab', { name: language, exact: true }).filter({ visible: true }).first().click();
      const run = page.locator('.bl-js-btn, .bl-run-btn').filter({ visible: true }).first();
      const box = await run.boundingBox();
      expect(box.height, url).toBeGreaterThanOrEqual(44);
      const code = await run.evaluate((el) => {
        const text = document.createRange();
        text.selectNodeContents(el.parentNode.querySelector('pre code'));
        return Math.min(...[...text.getClientRects()].map((r) => r.top)) - el.getBoundingClientRect().bottom;
      });
      expect(code, `${url} ${language}`).toBeGreaterThanOrEqual(0);
    }
  }
});

test('the app pictures keep a size worth looking at on a phone', async ({ page }) => {
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/index.html');
    const pictures = page.locator('.home-apps img');
    await expect(pictures).toHaveCount(5);
    for (const [i, picture] of (await pictures.all()).entries()) {
      await picture.scrollIntoViewIfNeeded();
      await expect.poll(async () => Math.round((await picture.boundingBox()).height), { message: `${width}, picture ${i}` }).toBeGreaterThan(170);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  }
});

test('the names of the languages have room on a phone', async ({ page }) => {
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/index.html');
    const tabs = page.locator('#languages .code-tab');
    await expect(tabs.first()).toBeVisible();
    // The names themselves: a tab too narrow for its name lets it run over the next one.
    const names = await tabs.evaluateAll((all) => all.map((tab) => {
      const text = document.createRange();
      text.selectNodeContents(tab);
      const { left, right, top, bottom } = text.getBoundingClientRect();
      return { name: tab.textContent, left, right, top, bottom };
    }));
    expect(names.length).toBeGreaterThan(5);
    for (const [i, a] of names.entries()) {
      expect(a.right, `${width}, ${a.name}`).toBeLessThanOrEqual(width);
      for (const b of names.slice(i + 1)) {
        const apart = a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;
        expect(apart, `${width}, ${a.name} and ${b.name}`).toBe(true);
      }
    }
  }
});

test('every example that needs no service gives the result shown beside it', async ({ page }) => {
  for (const language of ['JavaScript', 'BioLang']) {
    await page.goto('/index.html');
    for (const id of ['dna', 'translation', 'align', 'cut', 'fasta', 'variants', 'regions']) {
      await page.locator(`[data-example="${id}"]`).click();
      const example = page.locator(`[data-example-body="${id}"]`);
      const result = example.locator('.home-printed');
      // BioLang names a sequence's type, and either may write 99 or 99.0.
      const plain = async () => (await result.textContent()).replace(/\b(?:DNA|RNA|Protein)\((\w+)\)/g, '$1')
        .replace(/(\d)\.0\b/g, '$1').replace(/<dbl>/g, '<int>').replace(/[-+]{3,}/g, '').replace(/\s+/g, ' ').trim();
      const saved = await plain();
      await example.getByRole('tab', { name: language, exact: true }).click();
      await example.getByRole('button', { name: /Run/ }).filter({ visible: true }).click();
      await expect(example.locator('figcaption')).toContainText('Run in your browser in', { timeout: 60_000 });
      expect(await plain(), `${id} in ${language}`).toBe(saved);
    }
  }
});

test('a database example asks on the page, and keeps its saved answer when the service fails', async ({ page, context }) => {
  await context.route(/ncbi\.nlm\.nih\.gov/, (route) => route.fulfill({ status: 503, headers: { 'access-control-allow-origin': '*' }, body: 'busy' }));
  for (const language of ['JavaScript', 'BioLang']) {
    await page.goto('/index.html');
    await page.getByRole('button', { name: 'Gene (NCBI)' }).click();
    const example = page.locator('[data-example-body="gene"]');
    await example.getByRole('tab', { name: language, exact: true }).click();
    await example.getByRole('button', { name: /Run/ }).filter({ visible: true }).click();
    await expect(example.locator('.bl-output').filter({ visible: true })).toContainText('\u2716', { timeout: 60_000 });
    await expect(example.locator('.home-printed')).toContainText('BRCA1 DNA repair associated');
    await expect(example.locator('figcaption')).toContainText('A saved answer');
  }
});

test('Run clears the saved result and says when its own is there, also when it is the same', async ({ page }) => {
  await page.goto('/index.html');
  await page.locator('[data-example="dna"]').click();
  const example = page.locator('[data-example-body="dna"]'), plot = example.locator('.home-plot'), status = example.getByRole('status');
  await expect(status).toHaveText('Saved example. Press Run to run it here.');
  const saved = await example.locator('.home-printed').innerText();
  for (const again of [false, true]) {
    await example.getByRole('button', { name: /Run/ }).filter({ visible: true }).click();
    await expect(plot, String(again)).toHaveAttribute('data-state', 'running');
    await expect(status).toHaveText(/^✓ Run in your browser in .*, just now\.$/, { timeout: 60_000 });
    expect(await example.locator('.home-printed').innerText()).toBe(saved);
  }
});
