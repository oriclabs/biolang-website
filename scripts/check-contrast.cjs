#!/usr/bin/env node
/**
 * Measure the contrast of every piece of visible text on every page, in light
 * and in dark mode, against WCAG AA: 4.5:1, or 3:1 for large text.
 *
 * Why this exists: light mode was a list of overrides for dark-theme classes,
 * and any class the list missed kept its dark value on a white page. A fifth
 * of the text on the site was under the floor and nothing reported it. The
 * colours are theme-aware now (tailwind.config.js); this keeps them honest.
 *
 * It renders the pages, so it sees what a reader sees: classes, page styles,
 * inline styles and anything a script adds. Text on a gradient or an image is
 * reported separately as unmeasured, since there is no single background.
 *
 * Usage:
 *   node scripts/check-contrast.cjs              # every page
 *   node scripts/check-contrast.cjs docs/bio     # pages under a path
 *
 * SITE_DIR names a built site other than dist/. MIN_RATIO=7 also lists text
 * that meets AA but not that ratio.
 */
const fs = require("fs");
const http = require("http");
const path = require("path");
const { execFileSync } = require("child_process");
const { chromium } = require("playwright");

const repo = path.resolve(__dirname, "..");
// The built site: the shared header, sidebar and footer exist only there.
const root = path.resolve(repo, process.env.SITE_DIR || "dist");
if (!require("fs").existsSync(path.join(root, "index.html"))) {
  console.error("No built site in dist/. Run `npm run build` first.");
  process.exit(2);
}
const only = process.argv[2] || "";
const TYPES = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".json": "application/json",
  ".svg": "image/svg+xml", ".png": "image/png", ".wasm": "application/wasm", ".ico": "image/x-icon" };

const measure = (floor) => {
  const parse = (c) => {
    const m = c.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const p = m[1].split(/[\s,\/]+/).filter(Boolean).map(Number);
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  };
  const over = (top, under) => ({
    r: top.r * top.a + under.r * (1 - top.a),
    g: top.g * top.a + under.g * (1 - top.a),
    b: top.b * top.a + under.b * (1 - top.a),
    a: 1,
  });
  const lum = (c) => {
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
  };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const hex = (c) => "#" + [c.r, c.g, c.b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
  const out = [];
  const seen = new Set();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())) {
    const text = node.nodeValue.trim();
    if (text.length < 2 || !/[\p{L}\p{N}]/u.test(text)) continue;
    const el = node.parentElement;
    if (!el || seen.has(el)) continue;
    if (el.closest("script,style,noscript,svg,template,option")) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === "hidden" || cs.display === "none") continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    const rect = range.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) continue;
    if (el.closest("[hidden],.hidden,.sr-only")) continue;
    seen.add(el);
    // Composite backgrounds from the root down; note anything we cannot read.
    const chain = [];
    let opacity = 1, uncertain = false, clipText = false;
    for (let e = el; e; e = e.parentElement) {
      const s = getComputedStyle(e);
      chain.push(s);
      opacity *= parseFloat(s.opacity || "1");
      if (s.backgroundImage && s.backgroundImage !== "none") uncertain = true;
      if (e === el && (s.webkitBackgroundClip === "text" || s.backgroundClip === "text")) clipText = true;
    }
    if (opacity < 0.05) continue;
    let bg = { r: 255, g: 255, b: 255, a: 1 };
    for (let i = chain.length - 1; i >= 0; i--) {
      const c = parse(chain[i].backgroundColor);
      if (c && c.a > 0) bg = over(c, bg);
    }
    const fgRaw = parse(cs.color);
    if (!fgRaw || clipText) continue;
    const fg = over({ ...fgRaw, a: fgRaw.a * opacity }, bg);
    const size = parseFloat(cs.fontSize);
    const weight = parseInt(cs.fontWeight, 10) || 400;
    const large = size >= 24 || (size >= 18.66 && weight >= 700);
    const need = large ? Math.max(3, floor * 4.5 / 7) : Math.max(4.5, floor);
    const r = ratio(fg, bg);
    if (r < need) {
      const disabled = !!el.closest("[disabled],[aria-disabled='true']");
      out.push({
        ratio: Math.round(r * 100) / 100, need, fg: hex(fg), bg: hex(bg), size, uncertain, disabled,
        cls: (el.className && el.className.baseVal === undefined ? String(el.className) : "").slice(0, 140),
        tag: el.tagName.toLowerCase(), text: text.slice(0, 60),
        within: (el.closest("header,footer,nav,aside,pre,table,main") || { tagName: "body" }).tagName.toLowerCase(),
      });
    }
  }
  return { failures: out, checked: seen.size, darkClass: document.documentElement.classList.contains("dark") };
};

const serve = () => new Promise((resolve) => {
  const server = http.createServer((request, response) => {
    let file = path.join(root, decodeURIComponent(request.url.split("?")[0]));
    if (!file.startsWith(root)) { response.writeHead(403).end(); return; }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, "index.html");
    fs.readFile(file, (error, body) => {
      if (error) { response.writeHead(404).end(); return; }
      response.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream" }).end(body);
    });
  });
  server.listen(0, "127.0.0.1", () => resolve(server));
});

(async () => {
  const pages = execFileSync("git", ["ls-files", "*.html"], { cwd: repo, encoding: "utf8" })
    .split(/\r?\n/)
    .filter((file) => file && !/^(tests|components|extension)\//.test(file))
    .filter((file) => file.startsWith(only));
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch();
  const failing = [];
  let checked = 0, unmeasured = 0;
  for (const mode of ["light", "dark"]) {
    const context = await browser.newContext({ viewport: { width: 1366, height: 900 }, colorScheme: mode });
    await context.addInitScript((theme) => { try { localStorage.setItem("theme", theme); } catch (error) {} }, mode);
    const queue = [...pages];
    const measurePages = async () => {
    const page = await context.newPage();
    const read = async (file) => {
      await page.goto(base + file, { waitUntil: "load", timeout: 45000 });
      await page.waitForTimeout(700);
      return page.evaluate(measure, Number(process.env.MIN_RATIO) || 0);
    };
    for (let file; (file = queue.shift());) {
      let result = await read(file);
      // A page measured while it is still applying its theme reports colours
      // from both; anything that fails is read a second time before it counts.
      if (result.failures.some((f) => !f.uncertain && !f.disabled)) result = await read(file);
      checked += result.checked;
      for (const f of result.failures) {
        if (f.disabled) continue;
        if (f.uncertain) { unmeasured++; continue; }
        failing.push({ file, mode, ...f });
      }
    }
    };
    // Four pages at a time: the wait after loading is most of the work.
    await Promise.all([1, 2, 3, 4].map(measurePages));
    await context.close();
  }
  await browser.close();
  server.close();

  console.log(`${pages.length} pages, light and dark: ${checked} text elements measured, ${unmeasured} on a gradient or image left unmeasured.`);
  if (failing.length === 0) {
    console.log("Every measured element meets WCAG AA contrast.");
    return;
  }
  const groups = new Map();
  for (const f of failing) {
    const key = `${f.mode} ${f.fg} on ${f.bg}`;
    if (!groups.has(key)) groups.set(key, { ...f, count: 0, files: new Set() });
    const group = groups.get(key);
    group.count++;
    group.files.add(f.file);
  }
  console.log(`${failing.length} below the floor:`);
  for (const [key, g] of [...groups].sort((x, y) => y[1].count - x[1].count)) {
    console.log(`  ${key}  ${g.ratio}:1, needs ${g.need}:1  x${g.count}  <${g.tag} class="${g.cls.slice(0, 50)}"> "${g.text.slice(0, 30)}"  ${[...g.files].slice(0, 3).join(", ")}`);
  }
  process.exit(1);
})();
