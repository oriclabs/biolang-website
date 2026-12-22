#!/usr/bin/env node
/**
 * Builds the site: the stylesheet, then the shared page frame (Astro) around
 * every authored page, laid over the authored tree so no address changes.
 *
 *   node scripts/build-site.mjs              build a copy into dist/
 *   node scripts/build-site.mjs --out <dir>  build a copy somewhere else
 *   node scripts/build-site.mjs --in-place   render over this tree (publish job)
 *
 * The publish job stages the tree, lets the other repositories add their
 * generated pages, and then runs this in place, so generated pages get the
 * same frame as authored ones.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const inPlace = args.includes("--in-place");
const out = inPlace ? repo : path.resolve(args.includes("--out") ? args[args.indexOf("--out") + 1] : path.join(repo, "dist"));
const run = (command, argv) => execFileSync(command, argv, { cwd: repo, stdio: ["ignore", "inherit", "inherit"], shell: process.platform === "win32", env: { ...process.env, SITE_ROOT: repo } });

run("npx", ["tailwindcss", "-i", "src/input.css", "-o", "assets/styles.css", "--minify"]);
run("npx", ["astro", "build", "--silent"]);

const { findPages, renderedFile } = await import("../src/lib/site.mjs");
const rendered = path.join(repo, ".site-pages");
const pages = findPages();
const targets = new Set(pages.map((page) => page.route + ".html"));
for (const page of pages) {
  const file = renderedFile(page.route);
  if (file !== page.route + ".html" && targets.has(file)) throw new Error(`${file} and ${page.route}.html would be rendered to the same file`);
  if (!fs.existsSync(path.join(rendered, file))) throw new Error(`Astro did not render ${page.route}.html`);
}

if (!inPlace) {
  // Not published, or rebuilt here.
  const skip = new Set([".git", ".github", "node_modules", ".site-pages", ".astro", "dist", "tests", "test-results",
    "playwright-report", "compare-report", "_core", "_workflows", "_statistics"]);
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  for (const entry of fs.readdirSync(repo)) {
    if (skip.has(entry) || path.join(repo, entry) === out) continue;
    fs.cpSync(path.join(repo, entry), path.join(out, entry), { recursive: true });
  }
}

let left = 0;
for (const page of pages) {
  const html = fs.readFileSync(path.join(rendered, renderedFile(page.route)), "utf8");
  if (/<div\s+data-component=/.test(html)) { console.error(`${page.route}.html still has an unfilled shared part`); left++; }
  const target = path.join(out, page.route + ".html");
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, html);
}
fs.rmSync(rendered, { recursive: true, force: true });
if (left) process.exit(1);
// What the search box looks in: every page, section and builtin just written.
(await import("node:child_process")).execFileSync(process.execPath, [path.join(repo, "scripts", "build-search-index.mjs"), out], { stdio: "inherit" });
// JavaScript beside the BioLang examples (scripts/javascript-tabs.mjs). After
// the search index, which would otherwise find every example twice.
const { addTabs, readData } = await import("./javascript-tabs.mjs");
const examples = readData();
for (const page of pages) {
  if (!["index", "home-preview"].includes(page.route) && !page.route.startsWith("docs/")) continue;
  const target = path.join(out, page.route + ".html");
  const html = fs.readFileSync(target, "utf8");
  const made = addTabs(html, examples);
  if (made !== html) fs.writeFileSync(target, made);
}
console.log(`Rendered ${pages.length} pages into ${path.relative(process.cwd(), out) || "."}`);
