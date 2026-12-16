#!/usr/bin/env node
/**
 * Writes search-index.json, what the search box in the header looks in: every
 * page (its title), the sections of each page that have an anchor, and every
 * builtin of the reference with its one-line summary.
 *
 *   node scripts/build-search-index.mjs <built site folder>
 *
 * build-site.mjs runs it after rendering. Each entry is
 *   { t: title, u: address from the site's root, k: "builtin" | "page" | "section", p?: page, s?: summary }
 */

import fs from "node:fs";
import path from "node:path";

const site = path.resolve(process.argv[2] ?? "dist");
// Folders that are apps, copies or assets, not pages to find.
const skip = new Set(["assets", "js", "node_modules", "design", "functions", "moved", "notebook", "extension", "biokhoj", "src", "scripts", "tests"]);

const decode = (text) => text
  .replace(/<[^>]+>/g, "")
  .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
  .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&")
  .replace(/\s+/g, " ").trim();
const short = (text, n = 110) => (text.length > n ? `${text.slice(0, n - 1).trimEnd()}…` : text);

function pages(dir, rel = "") {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || entry.name.startsWith("_")) continue;
    const r = rel ? `${rel}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      if (!rel && skip.has(entry.name)) continue;
      out.push(...pages(path.join(dir, entry.name), r));
    } else if (entry.name.endsWith(".html") && !/^(404|offline)\.html$/.test(r)) out.push(r);
  }
  return out;
}

const entries = [];
const builtins = new Set();
for (const rel of pages(site)) {
  const html = fs.readFileSync(path.join(site, rel), "utf8");
  // A page that only sends the reader elsewhere is not one to find.
  if (/http-equiv=["']refresh/i.test(html)) continue;
  const title = decode((/<title>([\s\S]*?)<\/title>/i.exec(html) ?? [])[1] ?? "").replace(/\s*[|–—-]\s*BioLang.*$/i, "");
  const h1 = decode((/<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html) ?? [])[1] ?? "");
  const name = h1 || title;
  if (!name) continue;
  const description = decode((/<meta\s+name="description"\s+content="([^"]*)"/i.exec(html) ?? [])[1] ?? "");
  entries.push({ t: name, u: rel, k: "page", ...(description ? { s: short(description) } : {}) });

  // Builtins: <section class="ref-entry" id="name"> ... <p>summary</p>.
  for (const m of html.matchAll(/<section class="ref-entry" id="([^"]+)">([\s\S]*?)<\/section>/g)) {
    const summary = decode((/<p>([\s\S]*?)<\/p>/.exec(m[2]) ?? [])[1] ?? "");
    if (builtins.has(m[1])) continue;
    builtins.add(m[1]);
    entries.push({ t: m[1], u: `${rel}#${m[1]}`, k: "builtin", p: name, ...(summary ? { s: short(summary) } : {}) });
  }
  // Sections with an anchor of their own (not the builtins, already listed).
  for (const m of html.matchAll(/<h([23])[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/h\1>/g)) {
    const heading = decode(m[3]);
    if (!heading || builtins.has(m[2]) || m[2] === "more-title") continue;
    entries.push({ t: heading, u: `${rel}#${m[2]}`, k: "section", p: name });
  }
  // A section whose anchor is on the section and whose heading is inside it.
  for (const m of html.matchAll(/<section[^>]*\bid="([^"]+)"[^>]*>\s*<h([23])[^>]*>([\s\S]*?)<\/h\2>/g)) {
    if (/class="ref-entry"/.test(m[0]) || builtins.has(m[1])) continue;
    const heading = decode(m[3]);
    if (heading) entries.push({ t: heading, u: `${rel}#${m[1]}`, k: "section", p: name });
  }
}

fs.writeFileSync(path.join(site, "search-index.json"), JSON.stringify(entries));
const count = (k) => entries.filter((e) => e.k === k).length;
console.log(`search-index.json: ${count("page")} pages, ${count("section")} sections, ${count("builtin")} builtins`);
