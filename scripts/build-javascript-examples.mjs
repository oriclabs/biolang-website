#!/usr/bin/env node
/**
 * Writes scripts/javascript-examples.json: the JavaScript shown beside each
 * BioLang example of the site.
 *
 *   BIOLANG_NPM=<folder of the published npm package> \
 *     node scripts/build-javascript-examples.mjs          new or changed examples
 *     node scripts/build-javascript-examples.mjs --all    every example again
 *     node scripts/build-javascript-examples.mjs --network  those that ask a
 *                                                         remote service too
 *     node scripts/build-javascript-examples.mjs --check  no engine: fail if an
 *                                                         example is not decided
 *
 * Each example is translated (scripts/biolang-to-javascript.mjs), then both
 * run on the published package. The JavaScript is kept only if it prints what
 * BioLang gives: the same text and the same numbers to nine digits. Column
 * widths and the quotes around a text are not compared, nor is whether a whole
 * number is an Int or a Float, which JavaScript does not tell apart.
 *
 * What the published package cannot do is tried on the engine this site serves
 * (BIOLANG_SITE_NPM, made by scripts/site-engine-package.mjs), which runs the
 * examples on the pages and in the Playground. Such an example is marked
 * "next": its tab says that it needs the package after this one.
 *
 * The work is split over a few processes (BIOLANG_PARTS, 3).
 *
 * scripts/javascript-by-hand.json has JavaScript for examples that cannot be
 * translated, by key; it is checked the same way.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { toJavaScript } from "./biolang-to-javascript.mjs";
import { DATA, examplesOf, pages, plain, readData } from "./javascript-tabs.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const old = readData();

const wanted = new Map();
for (const page of pages()) {
  for (const e of examplesOf(fs.readFileSync(path.join(root, page), "utf8").replace(/\r\n/g, "\n"))) {
    if (!e.has && !wanted.has(e.key)) wanted.set(e.key, { ...e, page });
  }
}

if (args.includes("--check")) {
  const missing = [...wanted].filter(([key]) => !old[key]);
  for (const [, e] of missing.slice(0, 20)) console.error(`${e.page}: no JavaScript decided for: ${e.code.split("\n")[0].slice(0, 80)}`);
  if (missing.length) { console.error(`${missing.length} examples: run scripts/build-javascript-examples.mjs`); process.exit(1); }
  console.log(`${wanted.size} BioLang examples, ${[...wanted.keys()].filter((k) => old[k].js).length} with JavaScript`);
  process.exit(0);
}

const network = args.includes("--network");
const NOT_ASKED = "it asks a remote service, which was not tried";
const NETWORK = new RegExp(`\\b(${fs.readFileSync(path.join(root, "js", "playground.js"), "utf8").match(/var BL_NETWORK_CALLS = \[([\s\S]*?)\];/)[1].match(/"\w+"/g).map((s) => s.slice(1, -1)).join("|")})\\s*\\(|https?://`);
const byHandFile = path.join(root, "scripts", "javascript-by-hand.json");
const byHand = fs.existsSync(byHandFile) ? JSON.parse(fs.readFileSync(byHandFile, "utf8")) : {};
// --network --only=pattern asks the services only for the examples that match it (several: a,b).
const only = args.find((a) => a.startsWith("--only=")) && new RegExp(args.find((a) => a.startsWith("--only=")).slice(7).replaceAll(",", "|"));
const asks = (e) => NETWORK.test(e.before + e.code);
const toRun = [...wanted].filter(([key, e]) => (!old[key] && !only) || (byHand[key] && !asks(e)) || (asks(e) ? network && (!only || only.test(e.code)) : args.includes("--all")));

// The process that was started shares the work out and puts it together.
if (!args.includes("--part")) {
  const count = Math.max(1, Number(process.env.BIOLANG_PARTS) || 3);
  const parts = fs.mkdtempSync(path.join(os.tmpdir(), "bl-javascript-parts-"));
  const codes = await Promise.all(Array.from({ length: count }, (_, i) => new Promise((resolve) => {
    spawn(process.execPath, [fileURLToPath(import.meta.url), ...args, "--part", `${i}/${count}`, path.join(parts, `${i}.json`)], { stdio: ["ignore", "ignore", "inherit"] }).on("exit", resolve);
  })));
  if (codes.some((code) => code !== 0)) throw new Error(`a part ended with ${codes.join(", ")}; nothing was written`);
  const ran = Object.assign({}, ...codes.map((_, i) => JSON.parse(fs.readFileSync(path.join(parts, `${i}.json`), "utf8"))));
  fs.rmSync(parts, { recursive: true, force: true });
  const examples = Object.fromEntries([...wanted.keys()].map((key) => [key, ran[key] ?? old[key]]));
  if (process.env.SHOW) fs.writeFileSync(process.env.SHOW, JSON.stringify([...wanted].map(([key, e]) => ({ key, page: e.page, code: e.code, ...examples[key] })), null, 1));
  for (const e of Object.values(examples)) delete e.differs;
  const sorted = Object.fromEntries(Object.entries(examples).sort(([a], [b]) => (a < b ? -1 : 1)));
  fs.writeFileSync(DATA, `${JSON.stringify({ written: "by scripts/build-javascript-examples.mjs; do not edit", examples: sorted }, null, 1)}\n`);
  console.log(`${wanted.size} BioLang examples, ${toRun.length} run; ${Object.values(examples).filter((e) => e.js).length} have JavaScript`);
  process.exit(0);
}
const [part, partFile] = args.slice(args.indexOf("--part") + 1);
const [partIndex, partCount] = part.split("/").map(Number);

const engines = [];
for (const [folder, next] of [[process.env.BIOLANG_NPM, false], [process.env.BIOLANG_SITE_NPM, true]]) {
  if (!folder) throw new Error("set BIOLANG_NPM to the published npm package and BIOLANG_SITE_NPM to the site's (scripts/site-engine-package.mjs)");
  const { BioLang } = await import(pathToFileURL(path.join(path.resolve(folder), "index.js")).href);
  engines.push({ BioLang, next, builtins: new Set((await BioLang.create()).builtins().map((b) => b.name)) });
}
const { format } = await import("prettier");
// A folder of its own, with the files the examples read: some write files.
const work = fs.mkdtempSync(path.join(os.tmpdir(), "bl-javascript-"));
for (const from of ["books/data", "scripts/reference/files", "data"]) if (fs.existsSync(path.join(root, from))) fs.cpSync(path.join(root, from), work, { recursive: true });
// And one with only what a page can give: the sample files the site serves.
const SERVED = fs.readdirSync(path.join(root, "books/data"));
const served = fs.mkdtempSync(path.join(os.tmpdir(), "bl-javascript-served-"));
for (const to of [served, path.join(served, "data")]) fs.cpSync(path.join(root, "books/data"), to, { recursive: true });
process.chdir(work);

const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;

async function decideOn(e, { BioLang, builtins, next }) {
  process.chdir(work);
  let made;
  let again = null;
  if (byHand[e.key]) made = byHand[e.key];
  else {
    const anyName = !e.standalone;
    try { made = toJavaScript(e.code, { isBuiltin: (n) => builtins.has(n), before: e.before, anyName }); again = (how) => toJavaScript(e.code, { isBuiltin: (n) => builtins.has(n), before: e.before, anyName, ...how }); } catch (error) { return { why: `not translated: ${error.message}` }; }
  }
  let given = "";
  let result;
  try {
    const session = await BioLang.create({ write: true, onOutput() {} });
    result = e.before ? session.run(e.before) : null;
    if (!result || result.ok) result = session.run(e.code);
    session.dispose?.();
  } catch (error) { result = { ok: false, error }; }
  // Its file may be one of the site's own: then both run where those are.
  let dir = work;
  if (!result.ok && NO_FILE.test(words(result.error ?? result.message ?? result.value))) {
    process.chdir(served);
    try {
      const session = await BioLang.create({ write: true, onOutput() {} });
      const again = e.before ? session.run(e.before) : null;
      const there = !again || again.ok ? session.run(e.code) : again;
      session.dispose?.();
      if (there.ok) { result = there; dir = served; }
    } catch { /* it stays as it was */ }
    if (dir === work) process.chdir(work);
  }
  if (!result.ok) return sameStop(e, made, result, BioLang);
  given = result.output + (result.type && result.type !== "Nil" ? `\n${result.value}` : "");
  const run = async (js) => {
    let printed = "";
    const session = await BioLang.create({ write: true, onOutput: (text) => { printed += text; } });
    const show = (...values) => { printed += `${values.map((v) => (typeof v === "string" ? v : String(v))).join(" ")}\n`; };
    await new AsyncFunction("bl", "console", `${js.before ?? ""}\nconsole.log("\\u0001");\n${js.code}`)(session, { log: show });
    session.dispose?.();
    return plain(printed.slice(printed.indexOf("\u0001") + 1));
  };
  let printed;
  try {
    printed = await run(made);
    // BioLang shows nothing for nil, such as what a function that prints gives.
    // A list inside a text needs BioLang's own way of writing it.
    const other = result.type === "Nil" ? [{ show: false }, { asText: true }, { show: false, asText: true }] : [{ asText: true }];
    for (const how of again ? other : []) {
      if (printed === plain(given)) break;
      made = again(how);
      printed = await run(made);
    }
  } catch (error) { return { why: `the JavaScript stops: ${String(error?.message ?? error).split("\n")[0].slice(0, 120)}` }; }
  if (printed !== plain(given)) return { why: "JavaScript gives something else", ...(process.env.SHOW && { differs: [made.code, plain(given).slice(0, 300), printed.slice(0, 300)] }) };
  // A page has only the site's sample files: what needs another, or writes
  // one, has no Run button.
  let files = false;
  let write = false;
  process.chdir(served);
  try { files = (await run(made)) !== printed; } catch { files = true; }
  for (const name of fs.readdirSync(served)) if (name !== "data" && !SERVED.includes(name)) { files = true; write = true; fs.rmSync(path.join(served, name), { recursive: true, force: true }); }
  const uses = files ? [] : [...new Set([...`${made.before ?? ""}\n${made.code}`.matchAll(/"([^"\n]+)"/g)].map((m) => m[1]))].filter((name) => SERVED.includes(name.replace(/^data\//, "")));
  process.chdir(work);
  const tidy = async (code) => (await format(code, { parser: "babel", printWidth: made.width ?? e.width ?? 88 })).trimEnd();
  return { js: await tidy(made.code), ...(next && { next }), ...(files && !asks(e) && { files }), ...(write && { write }), ...(uses.length && { uses }), ...(made.before && { before: await tidy(made.before) }) };
}

// Where BioLang stops at a file or a value the page does not show, the
// JavaScript must stop there too, with the same words.
const words = (error) => String(error?.message ?? error).split("\n")[0].replace(/^\w*Error: /, "").trim();
const NO_FILE = /no such file|not found|has not been provided|cannot open|could not open|os error 2|ENOENT|404|undefined variable|is not defined/i;
async function sameStop(e, made, result, BioLang) {
  const stop = words(result.error ?? result.message ?? result.value);
  if (process.env.SHOW) e.stop = stop;
  if (!NO_FILE.test(stop)) return { why: `it does not run in WebAssembly: ${stop.slice(0, 100)}` };
  try {
    const session = await BioLang.create({ write: true, onOutput() {} });
    await new AsyncFunction("bl", "console", `${made.before ?? ""}\n${made.code}`)(session, { log() {} });
    session.dispose?.();
  } catch (error) {
    // A name the page leaves to the reader (its own table, say): each language says so its own way.
    const free = /undefined variable '(\w+)'/.exec(stop)?.[1];
    if (words(error) === stop || (free && words(error) === `${free.replace(/_([a-z0-9])/g, (all, l) => l.toUpperCase())} is not defined`)) {
      const tidy = async (code) => (await format(code, { parser: "babel", printWidth: 88 })).trimEnd();
      return { js: await tidy(made.code), files: true, unrun: true, ...(free && { free }), ...(made.before && { before: await tidy(made.before) }) };
    }
    return { why: `it stops elsewhere: ${words(error).slice(0, 80)} / ${stop.slice(0, 80)}` };
  }
  return { why: `only BioLang stops: ${stop.slice(0, 100)}` };
}

async function decide(e) {
  if (asks(e) && !network) return { why: NOT_ASKED };
  let made;
  for (const engine of engines) {
    made = await decideOn(e, engine);
    if (made.js) break;
  }
  return made;
}

const decided = {};
for (const [i, [key, e]] of toRun.entries()) {
  if (i % partCount !== partIndex) continue;
  decided[key] = await decide(e);
  // A service may be busy, or have changed its answer between the two.
  if (!decided[key].js && asks(e) && network && /does not run|stops|something else/.test(decided[key].why)) {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    decided[key] = await decide(e);
  }
}
process.chdir(root);
fs.rmSync(work, { recursive: true, force: true });
fs.rmSync(served, { recursive: true, force: true });
fs.writeFileSync(partFile, JSON.stringify(decided));
process.exit(0);
