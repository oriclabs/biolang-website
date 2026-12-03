#!/usr/bin/env node
/**
 * Compare two builds of the site page by page, in light and dark mode.
 *
 * A redesign or a move to another generator must not lose a page, drop text
 * or shift a layout without someone seeing it. This loads every page from a
 * baseline and from a candidate and reports, for each:
 *
 *   - a different status (a page that went missing, or a new one),
 *   - different visible text,
 *   - a different rendering, with both screenshots and a difference image.
 *
 * It writes an HTML report sorted worst first, so the review is looking at
 * pictures rather than reading a log.
 *
 * Usage:
 *   node scripts/compare-sites.cjs --base https://biolang.dev --candidate http://127.0.0.1:8080
 *        [--out compare-report] [--only docs/bio] [--limit 20] [--ext .html]
 *
 * --ext is appended to page paths on the candidate, for a plain file server
 * that does not serve extensionless addresses.
 */
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const { chromium } = require("playwright");

const root = path.resolve(__dirname, "..");
const arg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : fallback;
};
const base = (arg("--base", "https://biolang.dev") || "").replace(/\/$/, "");
const candidate = (arg("--candidate", "") || "").replace(/\/$/, "");
const out = path.resolve(arg("--out", "compare-report"));
const only = arg("--only", "");
const limit = Number(arg("--limit", "0"));
const baseExt = arg("--base-ext", "");
const candidateExt = arg("--ext", "");
if (!candidate) {
  console.error("usage: node scripts/compare-sites.cjs --candidate <url> [--base <url>]");
  process.exit(2);
}

// Page paths, extensionless, as the published site serves them.
let pages = execFileSync("git", ["ls-files", "*.html"], { cwd: root, encoding: "utf8" })
  .split(/\r?\n/)
  .filter((file) => file && !/^(tests|components|extension)\//.test(file) && file !== "test.html" && file !== "404.html")
  .filter((file) => file.startsWith(only))
  .map((file) => file.replace(/(^|\/)index\.html$/, "$1").replace(/\.html$/, ""));
if (limit) pages = pages.slice(0, limit);

const address = (origin, page, ext) => {
  if (!ext) return `${origin}/${page}`;
  if (page === "" || page.endsWith("/")) return `${origin}/${page}index${ext}`;
  return `${origin}/${page}${ext}`;
};

const visibleText = () => {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const parts = [];
  let node;
  while ((node = walker.nextNode())) {
    const el = node.parentElement;
    if (!el || el.closest("script,style,noscript,template")) continue;
    const style = getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden") continue;
    const text = node.nodeValue.replace(/\s+/g, " ").trim();
    if (text) parts.push(text);
  }
  return parts;
};

// Runs in a blank page: decodes both screenshots and counts differing pixels.
const pixelDiff = async ([a, b]) => {
  const load = (src) => new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = "data:image/png;base64," + src;
  });
  const [x, y] = await Promise.all([load(a), load(b)]);
  const width = Math.max(x.width, y.width), height = Math.max(x.height, y.height);
  const draw = (image) => {
    const canvas = document.createElement("canvas");
    canvas.width = width; canvas.height = height;
    const context = canvas.getContext("2d");
    context.drawImage(image, 0, 0);
    return context.getImageData(0, 0, width, height);
  };
  const p = draw(x), q = draw(y);
  const canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  const context = canvas.getContext("2d");
  const result = context.createImageData(width, height);
  let different = 0;
  for (let i = 0; i < p.data.length; i += 4) {
    const delta = Math.abs(p.data[i] - q.data[i]) + Math.abs(p.data[i + 1] - q.data[i + 1]) + Math.abs(p.data[i + 2] - q.data[i + 2]);
    const changed = delta > 48;
    if (changed) different++;
    const grey = (p.data[i] + p.data[i + 1] + p.data[i + 2]) / 3;
    result.data[i] = changed ? 230 : 200 + grey / 5;
    result.data[i + 1] = changed ? 30 : 200 + grey / 5;
    result.data[i + 2] = changed ? 60 : 200 + grey / 5;
    result.data[i + 3] = 255;
  }
  context.putImageData(result, 0, 0);
  return { ratio: different / (width * height), sameSize: x.width === y.width && x.height === y.height, image: canvas.toDataURL("image/png").split(",")[1] };
};

const slug = (page) => (page || "home").replace(/[^a-z0-9]+/gi, "-").replace(/-$/, "");

(async () => {
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(path.join(out, "img"), { recursive: true });
  const browser = await chromium.launch();
  const rows = [];
  for (const mode of ["light", "dark"]) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: mode, reducedMotion: "reduce" });
    await context.addInitScript((theme) => { try { localStorage.setItem("theme", theme); } catch (error) {} }, mode);
    const page = await context.newPage();
    const tool = await context.newPage();
    await tool.goto("about:blank");
    const capture = async (url) => {
      try {
        const response = await page.goto(url, { waitUntil: "load", timeout: 45000 });
        await page.waitForTimeout(900);
        return {
          status: response ? response.status() : 0,
          title: await page.title(),
          text: await page.evaluate(visibleText),
          shot: (await page.screenshot({ fullPage: true })).toString("base64"),
        };
      } catch (error) {
        return { status: 0, title: "", text: [], shot: "", error: String(error).slice(0, 160) };
      }
    };
    for (const p of pages) {
      const a = await capture(address(base, p, baseExt));
      const b = await capture(address(candidate, p, candidateExt));
      const row = { page: p || "(home)", mode, statusA: a.status, statusB: b.status, titleSame: a.title === b.title };
      const setA = new Set(a.text), setB = new Set(b.text);
      row.removed = a.text.filter((t) => !setB.has(t)).slice(0, 12);
      row.added = b.text.filter((t) => !setA.has(t)).slice(0, 12);
      row.removedCount = a.text.filter((t) => !setB.has(t)).length;
      row.addedCount = b.text.filter((t) => !setA.has(t)).length;
      row.ratio = 1;
      if (a.shot && b.shot) {
        const diff = await tool.evaluate(pixelDiff, [a.shot, b.shot]);
        row.ratio = diff.ratio;
        row.sameSize = diff.sameSize;
        const name = `${slug(p)}-${mode}`;
        if (diff.ratio > 0.0005 || !diff.sameSize) {
          fs.writeFileSync(path.join(out, "img", `${name}-a.png`), Buffer.from(a.shot, "base64"));
          fs.writeFileSync(path.join(out, "img", `${name}-b.png`), Buffer.from(b.shot, "base64"));
          fs.writeFileSync(path.join(out, "img", `${name}-d.png`), Buffer.from(diff.image, "base64"));
          row.images = name;
        }
      }
      rows.push(row);
      process.stderr.write(`${mode} ${(row.ratio * 100).toFixed(2).padStart(6)}%  text -${row.removedCount} +${row.addedCount}  ${a.status}/${b.status}  ${row.page}\n`);
    }
    await context.close();
  }
  await browser.close();

  rows.sort((x, y) => (y.statusA !== y.statusB) - (x.statusA !== x.statusB) || y.ratio - x.ratio);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const differing = rows.filter((r) => r.images || r.statusA !== r.statusB || r.removedCount || r.addedCount);
  const html = `<!doctype html><meta charset="utf-8"><title>Site comparison</title>
<style>
body{font:14px/1.5 system-ui,sans-serif;margin:24px;color:#1e293b;background:#f8fafc}
h1{font-size:20px}table{border-collapse:collapse;margin:12px 0}td,th{border:1px solid #cbd5e1;padding:4px 10px;text-align:left}
section{background:#fff;border:1px solid #cbd5e1;border-radius:8px;padding:16px;margin:18px 0}
.shots{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}.shots img{width:100%;border:1px solid #cbd5e1}
.shots figcaption{font-size:12px;color:#475569}figure{margin:0}.bad{color:#b91c1c;font-weight:600}
ul{margin:4px 0 8px 18px;padding:0}li{font-size:12px}
</style>
<h1>Site comparison</h1>
<p>Baseline <code>${esc(base)}</code> against candidate <code>${esc(candidate)}</code>. ${pages.length} pages, light and dark. ${differing.length} of ${rows.length} page views differ.</p>
<table><tr><th>Page</th><th>Mode</th><th>Status</th><th>Pixels changed</th><th>Text removed</th><th>Text added</th></tr>
${rows.map((r) => `<tr><td><a href="#${slug(r.page)}-${r.mode}">${esc(r.page)}</a></td><td>${r.mode}</td><td class="${r.statusA !== r.statusB ? "bad" : ""}">${r.statusA} / ${r.statusB}</td><td>${(r.ratio * 100).toFixed(2)}%</td><td>${r.removedCount}</td><td>${r.addedCount}</td></tr>`).join("\n")}
</table>
${differing.map((r) => `<section id="${slug(r.page)}-${r.mode}"><h2>${esc(r.page)} · ${r.mode} · ${(r.ratio * 100).toFixed(2)}% of pixels</h2>
${r.statusA !== r.statusB ? `<p class="bad">Status ${r.statusA} on the baseline, ${r.statusB} on the candidate.</p>` : ""}
${r.removedCount ? `<p>Text only on the baseline (${r.removedCount}):</p><ul>${r.removed.map((t) => `<li>${esc(t.slice(0, 160))}</li>`).join("")}</ul>` : ""}
${r.addedCount ? `<p>Text only on the candidate (${r.addedCount}):</p><ul>${r.added.map((t) => `<li>${esc(t.slice(0, 160))}</li>`).join("")}</ul>` : ""}
${r.images ? `<div class="shots"><figure><img loading="lazy" src="img/${r.images}-a.png"><figcaption>Baseline</figcaption></figure><figure><img loading="lazy" src="img/${r.images}-b.png"><figcaption>Candidate</figcaption></figure><figure><img loading="lazy" src="img/${r.images}-d.png"><figcaption>Changed pixels in red</figcaption></figure></div>` : ""}
</section>`).join("\n")}`;
  fs.writeFileSync(path.join(out, "index.html"), html);
  fs.writeFileSync(path.join(out, "summary.json"), JSON.stringify(rows.map(({ removed, added, ...r }) => r), null, 1));
  console.log(`${pages.length} pages compared in two modes; ${differing.length} of ${rows.length} page views differ.`);
  console.log(`Report: ${path.join(out, "index.html")}`);
})();
