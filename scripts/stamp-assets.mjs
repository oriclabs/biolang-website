#!/usr/bin/env node
/**
 * Adds ?v=<hash of the file> to every local stylesheet and script link in the
 * HTML under a directory.
 *
 * Browsers always fetch the pages fresh but may keep .css and .js for four
 * hours (the zone's browser cache lifetime). Without a version in the link, a
 * deploy that changes both shows new pages with the old styles until that
 * runs out. With one, a changed file has a new address and is fetched at once.
 *
 * Runs on the staged copy at publish time, never on the source pages.
 *
 *   node scripts/stamp-assets.mjs <directory>
 */
import { readdirSync, readFileSync, writeFileSync, existsSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join, resolve } from "node:path";

const root = resolve(process.argv[2] || "");
if (!process.argv[2] || !existsSync(root)) {
  console.error("usage: node scripts/stamp-assets.mjs <directory>");
  process.exit(2);
}

const pages = [];
const walk = (dir) => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.name.endsWith(".html")) pages.push(full);
  }
};
walk(root);

const stamps = new Map();
const stampOf = (file) => {
  if (!stamps.has(file)) {
    const known = existsSync(file) && statSync(file).isFile();
    stamps.set(file, known ? createHash("sha256").update(readFileSync(file)).digest("hex").slice(0, 10) : null);
  }
  return stamps.get(file);
};

// href or src naming a .css or .js on this site, with or without an old stamp.
const LINK = /\b(href|src)="([^"?#:]+\.(?:css|js))(?:\?v=[0-9a-f]+)?"/g;
let changed = 0, links = 0;
for (const page of pages) {
  const html = readFileSync(page, "utf8");
  const next = html.replace(LINK, (whole, attribute, path) => {
    if (path.startsWith("//")) return whole;
    const file = path.startsWith("/") ? join(root, path) : join(dirname(page), path);
    const stamp = stampOf(file);
    if (!stamp) return whole;
    links++;
    return `${attribute}="${path}?v=${stamp}"`;
  });
  if (next !== html) {
    writeFileSync(page, next);
    changed++;
  }
}
console.log(`Stamped ${links} stylesheet and script links in ${changed} of ${pages.length} pages.`);

// A script that loads a WebAssembly module names it the same way: by what is
// in it. wasm-bindgen writes `new URL('x_bg.wasm', import.meta.url)`. The
// script and the module are kept by browsers separately, so after a deploy a
// visitor could hold one old and one new, and the two do not link ("function
// import requires a callable"). With the module's hash in the script, a new
// script can only ever load the module it was built with.
const MODULE = /new URL\('([^'?#:]+\.wasm)(?:\?v=[0-9a-f]+)?', import\.meta\.url\)/g;
let modules = 0;
const scripts = [];
const walkScripts = (dir) => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walkScripts(full);
    else if (entry.name.endsWith(".js") && existsSync(full.replace(/\.js$/, "_bg.wasm"))) scripts.push(full);
  }
};
walkScripts(root);
for (const script of scripts) {
  const source = readFileSync(script, "utf8");
  const next = source.replace(MODULE, (whole, path) => {
    const stamp = stampOf(join(dirname(script), path));
    if (!stamp) return whole;
    modules++;
    return `new URL('${path}?v=${stamp}', import.meta.url)`;
  });
  if (next !== source) writeFileSync(script, next);
}
if (modules) console.log(`Stamped ${modules} WebAssembly module link${modules === 1 ? "" : "s"}.`);
