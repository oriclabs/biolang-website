#!/usr/bin/env node

// Every API builtin the runtime registers has to be named on a page under
// docs/apis/, and in the overview table on docs/apis/index.html. Thirty of
// them (GEO, cBioPortal, gnomAD, GTEx, Open Targets, ClinVar, three PDB
// functions, the PubMed helpers and bio_icon) once shipped with no
// documentation at all, and nothing noticed.
//
// The names come from the ("name", Arity::...) entries in
// crates/bl-runtime/src/apis.rs of the BioLang source, given with
// --biolang-source (default: ../biolang next to this repository).
//
// This checks that a function is mentioned, not that what the page says about
// it is right.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { NETWORK_CALLS } from "../scripts/network-calls.mjs";

const websiteRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourceFlag = process.argv.indexOf("--biolang-source");
const biolangRoot = sourceFlag >= 0
  ? path.resolve(process.cwd(), process.argv[sourceFlag + 1])
  : path.resolve(websiteRoot, "..", "biolang");

function read(fullPath) {
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Missing required file: ${fullPath}`);
  }
  return fs.readFileSync(fullPath, "utf8");
}

const runtime = read(path.join(biolangRoot, "crates/bl-runtime/src/apis.rs"));
const runtimeNames = [...new Set(
  [...runtime.matchAll(/\("([a-z][a-z0-9_]*)",\s*Arity::/g)].map((match) => match[1]),
)];

// Some calls that ask a service are registered beside the sequence functions
// (cite, liftover, blast_remote), so a listed name may be in any runtime file.
const runtimeDir = path.join(biolangRoot, "crates/bl-runtime/src");
const registered = new Set(fs.readdirSync(runtimeDir, { recursive: true })
  .filter((file) => file.endsWith(".rs"))
  .flatMap((file) => [...read(path.join(runtimeDir, file)).matchAll(/\(\s*"([a-z][a-z0-9_]*)",\s*Arity::/g)])
  .map((match) => match[1]));

const apisDir = path.join(websiteRoot, "docs/apis");
const pages = fs.readdirSync(apisDir)
  .filter((file) => file.endsWith(".html"))
  .map((file) => ({ file, html: read(path.join(apisDir, file)) }));
const index = pages.find(({ file }) => file === "index.html");
const nav = read(path.join(websiteRoot, "src/data/nav.json"));

const errors = [];

if (runtimeNames.length === 0) {
  errors.push("no (\"name\", Arity::...) entries were found in apis.rs; the check needs updating");
}

// A name counts only as a whole word, so `go_term` is not satisfied by a page
// that mentions `go_terms`, nor `ncbi_gene` by `ncbi_genes`.
const mentions = (html, name) => new RegExp(`(^|[^a-z0-9_])${name}([^a-z0-9_]|$)`).test(html);

for (const name of runtimeNames) {
  if (!pages.some(({ html }) => mentions(html, name))) {
    errors.push(`${name} is registered in apis.rs but is not mentioned on any page in docs/apis/`);
  }
}

// The overview table is how a reader finds out a function exists.
if (index) {
  for (const name of runtimeNames) {
    if (!mentions(index.html, name)) {
      errors.push(`${name} is missing from docs/apis/index.html`);
    }
  }
} else {
  errors.push("docs/apis/index.html is missing");
}

// A block that calls a remote service is labelled "CLI only" on the page and
// is compiled, not run, by the checks. Both decisions come from one list in
// js/playground.js, and a function missing from it gets a Run button that
// makes a live request from the reader's browser.
const ANSWERS_WITHOUT_A_REQUEST = new Set(["api_endpoints", "bio_icon"]);
const PLAIN_HTTP = new Set(["fetch", "http_get", "http_post"]);
for (const name of runtimeNames) {
  if (!ANSWERS_WITHOUT_A_REQUEST.has(name) && !NETWORK_CALLS.includes(name)) {
    errors.push(`${name} is registered in apis.rs but is missing from BL_NETWORK_CALLS in js/playground.js`);
  }
}
for (const name of NETWORK_CALLS) {
  if (!PLAIN_HTTP.has(name) && !registered.has(name)) {
    errors.push(`${name} is in BL_NETWORK_CALLS in js/playground.js but the runtime no longer registers it`);
  }
}

for (const { file } of pages) {
  if (!nav.includes(`docs/apis/${file}`)) {
    errors.push(`docs/apis/${file} is missing from the shared navigation`);
  }
  if (index && file !== "index.html" && !index.html.includes(`href="${file}"`)) {
    errors.push(`docs/apis/${file} is not linked from docs/apis/index.html`);
  }
}

if (errors.length > 0) {
  console.error("API documentation coverage failed:\n");
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

console.log(`${runtimeNames.length}/${runtimeNames.length} API builtins documented across ${pages.length} pages in docs/apis/.`);
