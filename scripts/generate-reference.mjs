#!/usr/bin/env node
/**
 * Writes the builtin reference: every BioLang builtin, by category, with its
 * signature, description, options, the call in each SDK, and examples with
 * the results that BioLang gave for them.
 *
 *   docs/reference/index.html          every builtin A to Z, with a filter
 *   docs/reference/<category>.html     one page per category; bio and stats
 *                                      have one page per group of
 *                                      scripts/reference/groups.json
 *   docs/reference/figures/*.svg       the figures the examples draw
 *
 *   node scripts/generate-reference.mjs             write the pages
 *   node scripts/generate-reference.mjs --run       run new or changed examples first
 *   node scripts/generate-reference.mjs --run=all   run every example again
 *   node scripts/generate-reference.mjs --check     exit 1 if a page or result is stale
 *   node scripts/generate-reference.mjs --try=x.bl  run the examples of one file and print
 *                                                   what each gives; writes nothing
 *
 * Sources: the builtin metadata and the SDKs' own builtin methods, read by
 * generate-sdk-api.mjs from BIOLANG_SOURCE (a checkout of the released
 * version); the examples in scripts/reference/examples/*.bl; the files they
 * read in scripts/reference/files/. Examples run with BIOLANG_CLI, or `bl`,
 * which must be the released version the metadata is from. Their results are
 * kept in scripts/reference/results.json, so building the pages needs no bl.
 *
 * An example file is a list of examples, each headed by "## <builtin>":
 *
 *   ## mean
 *   # The average of a few numbers.
 *   mean([2, 4, 9])
 *
 * The "#" lines straight after the heading are its caption. The value of the
 * last statement is the result shown; what the example prints comes first.
 * "## <builtin> norun" shows an example without running it (one that needs the
 * network or a program the build machine lacks); its caption must say why.
 */

import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  BUILTINS, BY_NAME, VERSION, CATEGORY_LABEL, CATEGORY_ORDER, REFERENCE, SDK_ORDER, EXTRACT,
  esc, inline, firstSentence, splitTop, nf, categoryOf,
} from "./generate-sdk-api.mjs";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const HERE = path.join(repo, "scripts", "reference");
const OUT = path.join(repo, "docs", "reference");
const FIG = path.join(OUT, "figures");
const RESULTS = path.join(HERE, "results.json");
const FILES = path.join(HERE, "files");
const args = process.argv.slice(2);
const checkMode = args.includes("--check");
const runArg = args.find((a) => a.startsWith("--run"));
const runAll = runArg === "--run=all";
const tryArg = args.find((a) => a.startsWith("--try="));
const read = (file) => fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n");

// ── Groups ──────────────────────────────────────────────────────────────────

const GROUPS = JSON.parse(read(path.join(HERE, "groups.json")));
for (const [cat, groups] of Object.entries(GROUPS)) {
  const have = new Set(BUILTINS.filter((b) => categoryOf(b) === cat).map((b) => b.name));
  const seen = new Map();
  for (const g of groups) {
    for (const n of g.names) {
      if (seen.has(n)) throw new Error(`groups.json: ${n} is in ${seen.get(n)} and ${g.id}`);
      if (!have.has(n)) throw new Error(`groups.json: ${cat}/${g.id} names ${n}, which is not a ${cat} builtin of ${VERSION}`);
      seen.set(n, g.id);
    }
  }
  const missing = [...have].filter((n) => !seen.has(n));
  if (missing.length) throw new Error(`groups.json: these ${cat} builtins are in no group: ${missing.join(", ")}`);
}

/** Every page: { file, cat, group?, title, names }. */
const PAGES = [];
for (const cat of CATEGORY_ORDER) {
  const names = BUILTINS.filter((b) => categoryOf(b) === cat).map((b) => b.name);
  if (!names.length) continue;
  if (GROUPS[cat]) {
    for (const g of GROUPS[cat]) {
      PAGES.push({ file: `${cat}-${g.id}.html`, cat, group: g.id, title: g.title, names: [...g.names].sort() });
    }
  } else {
    PAGES.push({ file: `${cat}.html`, cat, title: CATEGORY_LABEL[cat], names });
  }
}
const PAGE_OF = new Map();
for (const p of PAGES) for (const n of p.names) PAGE_OF.set(n, p);

// ── SDK calls ───────────────────────────────────────────────────────────────

// Read when the pages are written, not for --try.
let SDKS = null;
const loadSdks = () => SDK_ORDER.map((key) => {
  const s = EXTRACT[key]();
  return { key, title: s.short || s.title, lang: s.lang, calls: new Map(s.builtins.map((r) => [r.name, r])) };
});

// ── Examples ────────────────────────────────────────────────────────────────

function parseExamples() {
  const dir = path.join(HERE, "examples");
  const all = [];
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".bl")).sort()) {
    const lines = read(path.join(dir, file)).split("\n");
    let cur = null;
    const done = () => {
      if (!cur) return;
      while (cur.code.length && !cur.code[cur.code.length - 1].trim()) cur.code.pop();
      if (!cur.code.length) throw new Error(`${file}:${cur.line}: the example of ${cur.name} has no code`);
      cur.code = cur.code.join("\n");
      all.push(cur);
    };
    lines.forEach((line, i) => {
      const head = line.match(/^## +([a-z_][a-z0-9_]*)(?: +(norun))? *$/);
      if (head) {
        done();
        if (!BY_NAME.has(head[1])) throw new Error(`${file}:${i + 1}: ${head[1]} is not a builtin of ${VERSION}`);
        cur = { name: head[1], norun: !!head[2], caption: [], code: [], file, line: i + 1 };
        return;
      }
      if (!cur) {
        if (line.trim() && !line.startsWith("#")) throw new Error(`${file}:${i + 1}: code before the first "## <builtin>"`);
        return;
      }
      if (!cur.code.length && /^# ?/.test(line)) cur.caption.push(line.replace(/^# ?/, ""));
      else if (cur.code.length || line.trim()) cur.code.push(line);
    });
    done();
  }
  const count = new Map();
  for (const ex of all) {
    const n = (count.get(ex.name) || 0) + 1;
    count.set(ex.name, n);
    ex.id = `${ex.name}-${n}`;
    ex.caption = ex.caption.join(" ").trim();
    if (ex.norun && !ex.caption) throw new Error(`${ex.file}:${ex.line}: a norun example must say why in its caption`);
  }
  return all;
}

const EXAMPLES = parseExamples();
const EXAMPLES_OF = new Map();
for (const ex of EXAMPLES) {
  if (!EXAMPLES_OF.has(ex.name)) EXAMPLES_OF.set(ex.name, []);
  EXAMPLES_OF.get(ex.name).push(ex);
}

// ── Running ─────────────────────────────────────────────────────────────────

const MARK = "\u001eBLREF ";
const filesHash = (() => {
  const h = crypto.createHash("sha256");
  if (fs.existsSync(FILES)) for (const f of fs.readdirSync(FILES).sort()) h.update(f).update(fs.readFileSync(path.join(FILES, f)));
  return h.digest("hex").slice(0, 16);
})();
const hashOf = (ex) => crypto.createHash("sha256").update(`${VERSION}\n${filesHash}\n${ex.code}`).digest("hex").slice(0, 16);

/** The line where the example's last statement starts, or -1 when it gives no value to show. */
function lastStatement(lines) {
  for (let i = lines.length - 1; i >= 0; i--) {
    const l = lines[i];
    if (!l.trim() || /^\s/.test(l) || /^(\|>|[}\])]|#|\.)/.test(l)) continue;
    if (/^(let|const|fn|for|while|if|import|return|print|println)\b/.test(l)) return -1;
    return i;
  }
  return -1;
}

function wrapped(code) {
  const lines = code.split("\n");
  const at = lastStatement(lines);
  const tail = [
    `let __t = type(__v)`,
    `println("\\u{1e}BLREF " + __t)`,
    // Floats go through JSON as marked text, so 2.0 keeps its ".0" and each
    // number reads as BioLang writes it.
    `fn __mark(v) {`,
    `  let t = type(v)`,
    `  if t == "Float" { return "\\u{1f}F" + str(v) }`,
    `  if t == "List" { return v |> map(|x| __mark(x)) }`,
    `  if t == "Record" || t == "Map" {`,
    `    let out = {}`,
    `    for k in keys(v) { out[k] = __mark(v[k]) }`,
    `    return out`,
    `  }`,
    `  v`,
    `}`,
    `if __t == "Record" || __t == "List" || __t == "Map" { println(json_stringify(__mark(__v))) } else { println(__v) }`,
  ];
  if (at < 0) return `${code}\nprintln("\\u{1e}BLREF -")\n`;
  return [...lines.slice(0, at), `let __v = ${lines[at]}`, ...lines.slice(at + 1), ...tail].join("\n") + "\n";
}

const CLI = process.env.BIOLANG_CLI || "bl";

function runExample(ex, { keepFigure = true } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "blref-"));
  try {
    if (fs.existsSync(FILES)) for (const f of fs.readdirSync(FILES)) fs.copyFileSync(path.join(FILES, f), path.join(dir, f));
    fs.writeFileSync(path.join(dir, "example.bl"), wrapped(ex.code));
    let out;
    try {
      out = execFileSync(CLI, ["run", "example.bl"], {
        cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 120000,
        env: { ...process.env, NO_COLOR: "1", BIOLANG_NO_UPDATE_CHECK: "1", DO_NOT_TRACK: "1" },
      });
    } catch (error) {
      const why = String(error.stderr || error.message).split("\n").filter((l) => !/^(▶|✓|  compute backend)/.test(l)).join("\n").trim();
      return { error: why || `exit ${error.status}` };
    }
    out = out.replace(/\r\n/g, "\n");
    const at = out.lastIndexOf(MARK);
    if (at < 0) return { error: "the example ended without its result" };
    const printed = out.slice(0, at).replace(/\n$/, "");
    const rest = out.slice(at + MARK.length);
    const nl = rest.indexOf("\n");
    const type = rest.slice(0, nl < 0 ? undefined : nl).trim();
    let value = nl < 0 ? "" : rest.slice(nl + 1).replace(/\n$/, "");
    const result = { printed: printed || undefined };
    if (type === "-") return result;
    result.type = type;
    if (type === "Str" && /^\s*(<\?xml[^>]*>\s*)?<svg[\s>]/.test(value)) {
      const file = `${ex.id}.svg`;
      if (keepFigure) {
        fs.mkdirSync(FIG, { recursive: true });
        fs.writeFileSync(path.join(FIG, file), value.trim() + "\n");
      }
      result.figure = file;
      result.svgBytes = keepFigure ? undefined : value.length;
      result.figureHash = crypto.createHash("sha256").update(value.trim()).digest("hex").slice(0, 16);
    } else if (type === "Record" || type === "List" || type === "Map") {
      result.json = JSON.parse(value);
    } else {
      result.text = value;
    }
    return result;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

if (tryArg) {
  const file = path.basename(tryArg.slice("--try=".length));
  const mine = EXAMPLES.filter((e) => e.file === file);
  if (!mine.length) throw new Error(`no examples in scripts/reference/examples/${file}`);
  let failed = 0;
  for (const ex of mine) {
    if (ex.norun) { console.log(`── ${ex.id} (not run)`); continue; }
    const r = runExample(ex, { keepFigure: false });
    if (r.error) { failed++; console.log(`── ${ex.id} FAILED (${ex.file}:${ex.line})\n${r.error}`); continue; }
    console.log(`── ${ex.id}${r.type ? ` → ${r.type}` : ""}`);
    if (r.printed) console.log(`printed:\n${r.printed}`);
    if (r.figure) console.log(`figure: ${r.svgBytes} bytes of SVG`);
    else if (r.json !== undefined) console.log(literal(r.json));
    else if (r.text !== undefined) console.log(r.text);
  }
  console.log(`${mine.length} example(s), ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

const results = fs.existsSync(RESULTS) ? JSON.parse(read(RESULTS)) : {};
if (runArg) {
  const version = execFileSync(CLI, ["--version"], { encoding: "utf8" }).trim();
  if (!version.endsWith(VERSION)) throw new Error(`${CLI} is ${version}, but the metadata is of ${VERSION}: set BIOLANG_CLI to bl ${VERSION}`);
  let ran = 0;
  const failed = [];
  for (const ex of EXAMPLES) {
    if (ex.norun) { delete results[ex.id]; continue; }
    const hash = hashOf(ex);
    if (!runAll && results[ex.id]?.hash === hash && !results[ex.id].error) continue;
    const r = runExample(ex);
    results[ex.id] = { hash, ...r };
    ran++;
    if (r.error) failed.push(`${ex.file}:${ex.line} ${ex.id}\n    ${r.error.split("\n").join("\n    ")}`);
  }
  const ids = new Set(EXAMPLES.map((e) => e.id));
  for (const id of Object.keys(results)) {
    if (!ids.has(id)) {
      delete results[id];
      const fig = path.join(FIG, `${id}.svg`);
      if (fs.existsSync(fig)) fs.rmSync(fig);
    }
  }
  const sorted = Object.fromEntries(Object.keys(results).sort().map((k) => [k, results[k]]));
  fs.writeFileSync(RESULTS, JSON.stringify(sorted, null, 1) + "\n");
  console.log(`ran ${ran} example(s) with ${version}`);
  if (failed.length) {
    console.error(`${failed.length} example(s) failed:\n  ${failed.join("\n  ")}`);
    process.exitCode = 1;
  }
}

const stale = [];
for (const ex of EXAMPLES) {
  if (ex.norun) continue;
  const r = results[ex.id];
  if (!r || r.hash !== hashOf(ex)) stale.push(`${ex.id} has no result for its code: run with --run`);
  else if (r.error) stale.push(`${ex.id} failed: ${r.error.split("\n")[0]}`);
  else if (r.figure && !fs.existsSync(path.join(FIG, r.figure))) stale.push(`${ex.id}: figures/${r.figure} is missing`);
}

// ── Values as BioLang writes them ───────────────────────────────────────────


function literal(v, indent = "") {
  const LIST_MAX = 12;
  const inner = indent + "  ";
  if (v === null) return "nil";
  if (typeof v === "string") return v.startsWith("\u001fF") ? v.slice(2) : JSON.stringify(v);
  if (typeof v !== "object") return String(v);
  if (Array.isArray(v)) {
    const shown = v.slice(0, LIST_MAX).map((x) => literal(x, inner));
    const more = v.length > LIST_MAX ? [`… ${nf(v.length - LIST_MAX)} more`] : [];
    const flat = `[${[...shown, ...more].join(", ")}]`;
    if (flat.length + indent.length <= 88 && !flat.includes("\n")) return flat;
    return `[\n${[...shown, ...more].map((x) => inner + x).join(",\n")}\n${indent}]`;
  }
  const keys = Object.keys(v);
  const parts = keys.map((k) => `${/^[A-Za-z_][A-Za-z0-9_]*$/.test(k) ? k : JSON.stringify(k)}: ${literal(v[k], inner)}`);
  const flat = `{${parts.join(", ")}}`;
  if (flat.length + indent.length <= 88 && !flat.includes("\n")) return flat;
  return `{\n${parts.map((x) => inner + x).join(",\n")}\n${indent}}`;
}

// ── Pages ───────────────────────────────────────────────────────────────────

function frame({ title, description, body, active }) {
  return `<!DOCTYPE html>
<html lang="en" class="dark">
<head>
  <meta charset="utf-8">
  <script>if(localStorage.getItem("theme")==="light")document.documentElement.classList.remove("dark")</script>
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${esc(title)} &mdash; BioLang</title>
  <meta name="description" content="${esc(description)}">
  <link rel="icon" href="../../assets/favicon.svg">
  <link rel="stylesheet" href="../../assets/styles.css">
  <link id="hljs-theme" rel="stylesheet" href="../../assets/vendor/highlight/github-dark.min.css">
  <script src="../../assets/vendor/highlight/highlight.min.js"></script>
  <script src="../../js/biolang-highlight.js"></script>
  <style>
    .ref-entry { border-top: 1px solid rgb(var(--bl-border-rgb, 51 65 85) / 0.6); padding-top: 1.5rem; margin-top: 2rem; }
    .ref-entry h2 { margin-top: 0; }
    .ref-calls { width: 100%; font-size: 0.85rem; border-collapse: collapse; margin: 0.75rem 0; }
    .ref-calls th { text-align: left; font-weight: 600; padding: 0.25rem 1rem 0.25rem 0; white-space: nowrap; vertical-align: top; }
    .ref-calls td { padding: 0.25rem 0; vertical-align: top; }
    .ref-calls td code { white-space: pre-wrap; word-break: break-word; }
    html[data-ref-lang] .ref-calls tr[data-lang] { display: none; }
    ${SDKS.map((s) => `html[data-ref-lang="${s.key}"] .ref-calls tr[data-lang="${s.key}"]`).join(",\n    ")} { display: table-row; }
    .ref-langs button { padding: 0.15rem 0.6rem; border-radius: 0.375rem; border: 1px solid rgb(var(--bl-border-rgb, 51 65 85)); margin: 0 0.25rem 0.35rem 0; font-size: 0.85rem; }
    .ref-langs button[aria-pressed="true"] { font-weight: 600; outline: 2px solid currentColor; outline-offset: -1px; }
    .ref-example figure { margin: 0.5rem 0 1rem; }
    .ref-example figure img { max-width: 100%; height: auto; background: #fff; border-radius: 0.25rem; }
    .ref-gallery { display: grid; grid-template-columns: repeat(auto-fill, minmax(17rem, 1fr)); gap: 1rem; }
    .ref-gallery figure { margin: 0; }
    .ref-gallery figcaption, .ref-example figcaption { font-size: 0.85rem; margin-top: 0.35rem; }
    .ref-result { font-size: 0.8rem; max-height: 28rem; overflow: auto; }
    .ref-toc { columns: 14rem; font-size: 0.9rem; }
  </style>
</head>
<body class="bg-slate-950 text-slate-300">
  <!-- Generated by scripts/generate-reference.mjs; do not edit. -->
  <div data-component="header" data-base-path="../.."></div>
  <div class="flex max-w-[90rem] mx-auto">
    <div data-component="nav" data-base-path="../.." data-active="${active}"></div>
    <main class="flex-1 min-w-0 px-6 lg:px-10 py-10">
      <nav class="mb-6 text-sm text-slate-500">
        <a href="../../index.html" class="hover:text-violet-400">Home</a><span class="mx-2">/</span>
        ${active === "reference/index" ? `<span class="text-slate-300">Reference</span>` : `<a href="index.html" class="hover:text-violet-400">Reference</a><span class="mx-2">/</span>
        <span class="text-slate-300">${esc(title)}</span>`}
      </nav>
      <article class="prose prose-invert max-w-none">
${body}
      </article>
    </main>
  </div>
  <div data-component="footer" data-base-path="../.."></div>
  <script src="../../js/main.js"></script>
  <script src="../../js/copy-code.js"></script>
  <script src="../../js/playground.js"></script>
  <script>${LANG_SCRIPT}</script>
</body>
</html>
`;
}

// The language the calls are shown in, kept between pages.
const LANG_SCRIPT = `
(function () {
  var root = document.documentElement;
  // The language chosen anywhere on biolang.dev or learn.biolang.dev (a cookie,
  // as js/code-tabs.js keeps it) wins when it is one of the SDKs here; "All
  // languages" is this page's own choice.
  var saved = null;
  try { saved = localStorage.getItem("reference-language"); } catch (e) {}
  // A cookie is outside this page's control: compare it with the buttons
  // rather than put it in a selector, and ignore one that will not decode.
  var shared = null;
  try { shared = decodeURIComponent((document.cookie.match(/(?:^|; )biolang_language=([^;]*)/) || [])[1] || ""); } catch (e) {}
  // BioLang, saved when a reader goes back to it anywhere, means no SDK: all
  // languages here, whatever this page kept before.
  if (shared === "biolang") saved = "all";
  else if (shared && Array.prototype.some.call(document.querySelectorAll(".ref-langs button"), function (b) { return b.dataset.lang === shared; })) saved = shared;
  function share(lang) {
    var text = "biolang_language=" + encodeURIComponent(lang === "all" ? "biolang" : lang) + "; Path=/; SameSite=Lax; Max-Age=31536000";
    if (location.protocol === "https:") text += "; Secure";
    if (/(^|\\.)biolang\\.dev$/.test(location.hostname)) text += "; Domain=.biolang.dev";
    document.cookie = text;
  }
  function show(lang) {
    if (lang && lang !== "all") root.setAttribute("data-ref-lang", lang); else root.removeAttribute("data-ref-lang");
    document.querySelectorAll(".ref-langs button").forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.dataset.lang === (lang || "all")));
    });
  }
  document.querySelectorAll(".ref-langs").forEach(function (bar) {
    bar.hidden = false;
    bar.addEventListener("click", function (e) {
      var b = e.target.closest("button");
      if (!b) return;
      try { localStorage.setItem("reference-language", b.dataset.lang); } catch (err) {}
      share(b.dataset.lang);
      show(b.dataset.lang);
    });
  });
  show(saved);
  var filter = document.getElementById("ref-filter");
  if (filter) {
    var form = document.getElementById("ref-filter-form");
    form.hidden = false;
    var rows = Array.prototype.slice.call(document.querySelectorAll("[data-ref-row]"));
    var count = document.getElementById("ref-count");
    var run = function () {
      var words = filter.value.toLowerCase().split(/\\s+/).filter(Boolean);
      var n = 0;
      rows.forEach(function (r) {
        var t = r.textContent.toLowerCase();
        var hit = words.every(function (w) { return t.indexOf(w) >= 0; });
        r.hidden = !hit;
        if (hit) n++;
      });
      document.querySelectorAll("[data-ref-letter]").forEach(function (s) {
        s.hidden = !s.querySelector("[data-ref-row]:not([hidden])");
      });
      count.textContent = words.length ? n + " of " + rows.length + " builtins" : "";
    };
    filter.addEventListener("input", run);
  }
})();
`;

const langBar = () => `<div class="ref-langs not-prose my-4" hidden>
  <span class="text-sm text-slate-400 mr-2">Show the call in:</span>
  <button type="button" data-lang="all">All languages</button>${SDKS.map((s) => `<button type="button" data-lang="${s.key}">${esc(s.title)}</button>`).join("")}
</div>`;

/** Option names from a signature's trailing `{a, b, c}?` record. */
function optionsOf(b) {
  const m = b.signature.match(/\{([^{}]*)\}\??\s*\)/);
  if (!m) return [];
  return splitTop(m[1]).map((o) => o.replace(/[:?].*$/, "").trim()).filter((o) => /^[a-z_][a-z0-9_]*$/.test(o));
}

/** The summary as paragraphs: a sentence that starts "Options:" or "Returns" begins a new one. */
function summaryHtml(text) {
  if (!text || /^(BioLang \w+ builtin\.|Registered BioLang builtin accepting \d+ argument\(s\)\.)$/.test(text.trim())) {
    return `<p class="text-slate-500"><em>No description yet.</em></p>`;
  }
  const paras = text.split(/\n\s*\n|(?<=[.!?])\s+(?=(?:Options|Returns|Fields|Example|Note):)/);
  return paras.map((p) => `<p>${linkNames(inline(p.trim()))}</p>`).join("\n");
}

/** `name()` code spans that name a builtin link to its entry. */
function linkNames(html) {
  return html.replace(/<code>([a-z_][a-z0-9_]*)(\(\))?<\/code>/g, (all, name, paren) => {
    const page = PAGE_OF.get(name);
    return page ? `<a href="${page.file}#${name}"><code>${name}${paren || ""}</code></a>` : all;
  });
}

function callsTable(b) {
  const rows = SDKS.map((s) => {
    const row = s.calls.get(b.name);
    const cell = row
      ? `<code>${esc(row.call)}</code>${row.returns ? ` <span class="text-slate-500">→ <code>${esc(row.returns)}</code></span>` : ""}${row.note ? `<br><span class="text-slate-500">${esc(row.note)}</span>` : ""}`
      : `<span class="text-slate-500">Not in this package${s.key === "javascript" ? " (the WebAssembly build has no file, program or web access)" : ""}.</span>`;
    return `<tr data-lang="${s.key}"><th scope="row">${esc(s.title)}</th><td>${cell}</td></tr>`;
  });
  return `<table class="ref-calls not-prose">\n${rows.join("\n")}\n</table>`;
}

function exampleHtml(ex) {
  const r = results[ex.id] || {};
  const parts = [];
  if (ex.caption) parts.push(`<p class="mb-1">${linkNames(inline(ex.caption))}</p>`);
  parts.push(`<pre data-standalone><code class="language-biolang">${esc(ex.code)}</code></pre>`);
  if (ex.norun) return `<div class="ref-example">\n${parts.join("\n")}\n</div>`;
  if (r.printed) parts.push(`<p class="text-sm text-slate-400 mb-1">Prints:</p>\n<pre class="ref-result"><code>${esc(r.printed)}</code></pre>`);
  if (r.figure) {
    parts.push(`<figure><img src="figures/${r.figure}?v=${r.figureHash}" alt="${esc(ex.caption || `The figure ${ex.name} draws`)}" loading="lazy"></figure>`);
  } else if (r.json !== undefined || r.text !== undefined) {
    const shown = r.json !== undefined ? literal(r.json) : r.text;
    parts.push(`<p class="text-sm text-slate-400 mb-1">Gives <code>${esc(r.type)}</code>:</p>\n<pre class="ref-result"><code>${esc(shown)}</code></pre>`);
  }
  return `<div class="ref-example">\n${parts.join("\n")}\n</div>`;
}

function examplesHtml(b) {
  const list = EXAMPLES_OF.get(b.name) || [];
  if (!list.length) return "";
  const figures = list.filter((ex) => results[ex.id]?.figure && !ex.norun);
  const out = [`<h3 class="text-lg">Example${list.length > 1 ? "s" : ""}</h3>`];
  if (figures.length >= 3) {
    // A gallery: the settings side by side, each with its code beneath.
    for (const ex of list.filter((e) => !figures.includes(e))) out.push(exampleHtml(ex));
    out.push(`<div class="ref-gallery not-prose">\n${figures.map((ex) => {
      const r = results[ex.id];
      return `<figure><img src="figures/${r.figure}?v=${r.figureHash}" alt="${esc(ex.caption || ex.name)}" loading="lazy">
<figcaption>${linkNames(inline(ex.caption || ""))}<details><summary>Code</summary><pre data-standalone><code class="language-biolang">${esc(ex.code)}</code></pre></details></figcaption></figure>`;
    }).join("\n")}\n</div>`);
  } else {
    for (const ex of list) out.push(exampleHtml(ex));
  }
  return out.join("\n");
}

function entryHtml(b) {
  const parts = [`<section class="ref-entry" id="${b.name}">`];
  parts.push(`<h2 class="text-2xl font-bold text-white"><a href="#${b.name}" class="no-underline"><code>${esc(b.name)}</code></a></h2>`);
  parts.push(`<pre><code class="language-text">${esc(b.signature)}</code></pre>`);
  parts.push(summaryHtml(b.summary));
  const opts = optionsOf(b);
  if (opts.length) parts.push(`<p><strong>Options</strong>: ${opts.map((o) => `<code>${esc(o)}</code>`).join(", ")}.</p>`);
  if (b.returnType) parts.push(`<p><strong>Returns</strong>: <code>${esc(b.returnType)}</code>.</p>`);
  const guide = REFERENCE.lookup(b);
  if (guide && guide.how !== "category") parts.push(`<p class="text-sm">Guide: <a href="${guide.href}">${esc(REFERENCE.titles.get(guide.href.split("#")[0]) || "where it is explained")}</a>.</p>`);
  parts.push(callsTable(b));
  parts.push(examplesHtml(b));
  parts.push(`</section>`);
  return parts.filter(Boolean).join("\n");
}

function categoryPage(p) {
  const list = p.names.map((n) => BY_NAME.get(n));
  const withEx = list.filter((b) => EXAMPLES_OF.has(b.name)).length;
  const siblings = p.group ? PAGES.filter((x) => x.cat === p.cat) : [];
  const body = [];
  body.push(`<h1 class="text-4xl font-bold text-white mb-4">${esc(p.title)}</h1>`);
  if (p.group) body.push(`<p>Part of <strong>${esc(CATEGORY_LABEL[p.cat])}</strong>: ${siblings.map((x) => (x === p ? `<strong>${esc(x.title)}</strong>` : `<a href="${x.file}">${esc(x.title)}</a>`)).join(", ")}.</p>`);
  body.push(`<p>${nf(list.length)} builtin${list.length === 1 ? "" : "s"} of BioLang ${esc(VERSION)}, ${nf(withEx)} with examples. Each entry gives the call in BioLang and in each SDK; the results under the examples are what BioLang ${esc(VERSION)} gave.</p>`);
  body.push(langBar());
  body.push(`<nav class="ref-toc not-prose my-6" aria-label="Builtins on this page">${list.map((b) => `<div><a href="#${b.name}" class="text-violet-400 hover:text-violet-300"><code>${esc(b.name)}</code></a></div>`).join("")}</nav>`);
  for (const b of list) body.push(entryHtml(b));
  return frame({
    title: `${p.title} reference`,
    description: `Every BioLang ${p.group ? CATEGORY_LABEL[p.cat].toLowerCase() + " builtin about " + p.title.toLowerCase() : p.title.toLowerCase() + " builtin"}: signature, options, the call in each SDK, and examples with results.`,
    body: body.join("\n"),
    active: `reference/${p.file.replace(/\.html$/, "")}`,
  });
}

function indexPage() {
  const withEx = BUILTINS.filter((b) => EXAMPLES_OF.has(b.name)).length;
  const figures = EXAMPLES.filter((e) => results[e.id]?.figure).length;
  const body = [];
  body.push(`<h1 class="text-4xl font-bold text-white mb-4">Reference</h1>`);
  body.push(`<p>Every builtin of BioLang ${esc(VERSION)}: ${nf(BUILTINS.length)} of them, ${nf(withEx)} with examples so far (${nf(EXAMPLES.length)} examples, ${nf(figures)} figures). Each entry gives the signature, what it does, its options, the call in BioLang and in each SDK (${SDKS.map((s) => esc(s.title)).join(", ")}), and examples with the result BioLang gave. The pages are made from the builtin metadata and the SDKs' own source; the examples are run when the pages are made.</p>`);
  body.push(`<h2 id="categories">By category</h2>`);
  body.push(`<div class="not-prose my-4" style="columns: 16rem; column-gap: 2rem">`);
  for (const cat of CATEGORY_ORDER) {
    const pages = PAGES.filter((p) => p.cat === cat);
    if (!pages.length) continue;
    const n = pages.reduce((a, p) => a + p.names.length, 0);
    if (pages.length === 1) {
      body.push(`<div style="break-inside: avoid; margin-bottom: 0.6rem"><a href="${pages[0].file}" class="text-violet-400 hover:text-violet-300 font-semibold">${esc(CATEGORY_LABEL[cat])}</a> <span class="text-slate-500">${n}</span></div>`);
    } else {
      body.push(`<div style="break-inside: avoid; margin-bottom: 0.6rem"><span class="font-semibold text-white">${esc(CATEGORY_LABEL[cat])}</span> <span class="text-slate-500">${n}</span><ul class="text-sm mt-1 space-y-0.5">${pages.map((p) => `<li><a href="${p.file}" class="text-violet-400 hover:text-violet-300">${esc(p.title)}</a> <span class="text-slate-500">${p.names.length}</span></li>`).join("")}</ul></div>`);
    }
  }
  body.push(`</div>`);
  body.push(`<h2 id="all">A to Z</h2>`);
  body.push(`<form id="ref-filter-form" class="not-prose my-4" role="search" hidden onsubmit="return false">
  <label for="ref-filter" class="block text-sm text-slate-400 mb-1">Filter by name or description</label>
  <input id="ref-filter" type="search" autocomplete="off" spellcheck="false" class="w-full max-w-md px-3 py-2 rounded border border-slate-700 bg-slate-900 text-slate-200 text-sm">
  <p id="ref-count" class="text-sm text-slate-500 mt-1" aria-live="polite"></p>
</form>`);
  const letters = new Map();
  for (const b of BUILTINS) {
    const l = b.name[0].toUpperCase();
    if (!letters.has(l)) letters.set(l, []);
    letters.get(l).push(b);
  }
  for (const [l, list] of letters) {
    body.push(`<section data-ref-letter><h3 id="letter-${l.toLowerCase()}">${l}</h3>\n<ul class="not-prose text-sm space-y-1">`);
    for (const b of list) {
      const p = PAGE_OF.get(b.name);
      body.push(`<li data-ref-row><a href="${p.file}#${b.name}" class="text-violet-400 hover:text-violet-300"><code>${esc(b.name)}</code></a> <span class="text-slate-500">${esc(p.title)}</span> ${inline(firstSentence(b.summary))}</li>`);
    }
    body.push(`</ul></section>`);
  }
  return frame({
    title: "Reference",
    description: `All ${nf(BUILTINS.length)} BioLang builtins by category, with the call in each SDK and examples with results.`,
    body: body.join("\n"),
    active: "reference/index",
  });
}

// ── Write ───────────────────────────────────────────────────────────────────

SDKS = loadSdks();
const pages = new Map([["index.html", indexPage()]]);
for (const p of PAGES) pages.set(p.file, categoryPage(p));

let changed = 0;
fs.mkdirSync(OUT, { recursive: true });
for (const [file, html] of pages) {
  const target = path.join(OUT, file);
  const current = fs.existsSync(target) ? read(target) : null;
  if (current === html) continue;
  changed++;
  if (checkMode) stale.push(`docs/reference/${file} is ${current === null ? "missing" : "out of date"}`);
  else fs.writeFileSync(target, html);
}
const known = new Set(pages.keys());
for (const f of fs.readdirSync(OUT).filter((f) => f.endsWith(".html"))) {
  if (known.has(f)) continue;
  if (checkMode) stale.push(`docs/reference/${f} is not a page of the reference any more`);
  else fs.rmSync(path.join(OUT, f));
}
const usedFigures = new Set(Object.values(results).map((r) => r.figure).filter(Boolean));
if (fs.existsSync(FIG)) {
  for (const f of fs.readdirSync(FIG)) {
    if (usedFigures.has(f)) continue;
    if (checkMode) stale.push(`docs/reference/figures/${f} belongs to no example`);
    else fs.rmSync(path.join(FIG, f));
  }
}

const withEx = BUILTINS.filter((b) => EXAMPLES_OF.has(b.name)).length;
console.log(`${checkMode ? "checked" : "wrote"} ${pages.size} pages (${changed} changed): ${nf(BUILTINS.length)} builtins, ${nf(withEx)} with examples, ${nf(EXAMPLES.length)} examples`);
if (stale.length) {
  console.error(stale.join("\n"));
  process.exit(1);
}
