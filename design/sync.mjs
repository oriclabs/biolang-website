#!/usr/bin/env node
/**
 * Copies the shared design into another site.
 *
 *   node design/sync.mjs <target directory>     copy, and record what was copied
 *   node <target directory>/check.mjs           in that site: is the copy intact?
 *
 * Each site carries its own copy so that it builds and deploys with no
 * dependency on this repository. The copy is not to be edited there: the
 * recorded hashes make an edit, or a half-finished sync, a failing check.
 */
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
// A book built by mdBook takes one stand-alone stylesheet (--book).
const book = process.argv.includes("--book");
const FILES = book ? ["book.css"] : [
  "tokens.css",
  "base.css",
  "theme.js",
  "read.js",
  "icons.svg",
  "fonts/atkinson-hyperlegible-next.woff2",
  "fonts/atkinson-hyperlegible-mono.woff2",
  "fonts/LICENSE.txt",
];

// Text is hashed with its line endings normalised: a checkout that converts
// them must not read as an edit. check.mjs does the same.
const hash = (file) => {
  let data = readFileSync(file);
  if (!file.endsWith(".woff2")) data = Buffer.from(data.toString("utf8").split("\r\n").join("\n"));
  return createHash("sha256").update(data).digest("hex");
};

const where = process.argv.slice(2).find((a) => !a.startsWith("--"));
const target = where ? resolve(where) : null;
if (!target) {
  console.error("usage: node design/sync.mjs <target directory> [--book]");
  process.exit(2);
}

const files = {};
for (const name of FILES) {
  const from = join(here, name);
  if (!existsSync(from)) throw new Error(`design/${name} is missing; run npm run design`);
  const to = join(target, name);
  mkdirSync(dirname(to), { recursive: true });
  copyFileSync(from, to);
  files[name] = hash(to);
}
const lock = {
  comment: "Copied from biolang-website/design by its sync.mjs. Do not edit these files here.",
  files,
};
writeFileSync(join(target, "design.lock.json"), JSON.stringify(lock, null, 2) + "\n");
copyFileSync(join(here, "check.mjs"), join(target, "check.mjs"));
console.log(`Synced ${FILES.length} files to ${target}`);
