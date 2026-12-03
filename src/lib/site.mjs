// Finds the authored pages and splits each into the parts the layout needs.
//
// A page opts into the shared frame by leaving a marker where a shared part
// belongs: <div data-component="header|nav|footer" ...></div>. Pages without a
// marker (the in-browser tools) are not touched and ship as written.
import fs from "node:fs";
import path from "node:path";

export const ROOT = path.resolve(process.env.SITE_ROOT || ".");

// Built by other repositories or not pages at all.
const SKIP = new Set(["node_modules", "books", "workbench", "components", "tests", "src", "scripts",
  "design", "packs", "wasm", "practice", "compare-report", "test-results", "playwright-report"]);
const SLOT = /<div\s+data-component="(header|nav|footer)"([^>]*)>\s*<\/div>/g;

const attrs = (text) => {
  const out = {};
  for (const m of (text || "").matchAll(/([\w:-]+)(?:\s*=\s*"([^"]*)")?/g)) out[m[1]] = m[2] ?? "";
  return out;
};

// The layout writes these itself, so the authored copies are dropped.
const OWNED = [
  /<meta\s+charset=[^>]*>\s*/i,
  /<meta\s+name="viewport"[^>]*>\s*/i,
  /<script>\s*if\s*\(\s*localStorage\.getItem\(["']theme["']\)[\s\S]*?<\/script>\s*/i,
  /<link[^>]*href="[^"]*assets\/favicon\.svg"[^>]*>\s*/i,
  /<link[^>]*href="[^"]*assets\/styles\.css[^"]*"[^>]*>\s*/i,
];

export function parsePage(file) {
  const html = fs.readFileSync(file, "utf8");
  if (!/<div\s+data-component=/.test(html)) return null;
  const rel = path.relative(ROOT, file).split(path.sep).join("/");
  const head = html.match(/<head[^>]*>([\s\S]*?)<\/head>/i);
  const htmlTag = html.match(/<html([^>]*)>/i);
  const bodyTag = html.match(/<body([^>]*)>/i);
  const bodyEnd = html.lastIndexOf("</body>");
  if (!head || !bodyTag || bodyEnd < 0) throw new Error(`${rel}: no <head> or <body>`);

  let headRest = head[1];
  for (const pattern of OWNED) headRest = headRest.replace(pattern, "");

  const body = html.slice(bodyTag.index + bodyTag[0].length, bodyEnd);
  const segments = [];
  let at = 0, active = "";
  for (const m of body.matchAll(SLOT)) {
    if (m.index > at) segments.push({ html: body.slice(at, m.index) });
    const a = attrs(m[2]);
    if (a["data-active"]) active = a["data-active"];
    segments.push({ part: m[1] });
    at = m.index + m[0].length;
  }
  segments.push({ html: body.slice(at) });

  const depth = rel.split("/").length - 1;
  return {
    route: rel.replace(/\.html$/, ""),
    base: depth === 0 ? "." : Array(depth).fill("..").join("/"),
    htmlAttrs: attrs(htmlTag && htmlTag[1]),
    bodyAttrs: attrs(bodyTag[1]),
    head: headRest.trim(),
    segments,
    active,
    hasSidebar: segments.some((s) => s.part === "nav"),
  };
}

export function findPages() {
  const pages = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith(".") || entry.name.startsWith("_") || SKIP.has(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith(".html")) {
        const page = parsePage(full);
        if (page) pages.push(page);
      }
    }
  };
  walk(ROOT);
  return pages.sort((a, b) => a.route.localeCompare(b.route));
}

// Astro reserves a trailing "/index" in a route, so docs/apis/index.html is
// rendered under the route docs/apis and put back by scripts/build-site.mjs.
export const routeParam = (route) =>
  route === "index" ? undefined : route.endsWith("/index") ? route.slice(0, -"/index".length) : route;
export const renderedFile = (route) => (routeParam(route) ?? "index") + ".html";
