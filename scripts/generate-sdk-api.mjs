#!/usr/bin/env node
/**
 * Writes the API reference of each BioLang SDK from the SDK's own source, so
 * the pages say what the code says:
 *
 *   docs/tools/<sdk>-api.html       every public type, function and method
 *                                   other than the generated builtin methods
 *   docs/tools/<sdk>-builtins.html  every builtin in that SDK's call form
 *
 * for python, r, javascript, react-native, dotnet, go, dart and c. Descriptions are the
 * source's doc comments; a public name without one is listed with its
 * signature and "(no description in the source)".
 *
 *   node scripts/generate-sdk-api.mjs           write the pages
 *   node scripts/generate-sdk-api.mjs --check   exit 1 if a page is stale
 *   node scripts/generate-sdk-api.mjs --gaps    also list the undocumented names
 *
 * The BioLang source is BIOLANG_SOURCE, or ../biolang next to this
 * repository. What is read, per SDK:
 *
 *   Python  crates/bl-py/python/biolang/*.py and __init__.pyi (Python's ast,
 *           through scripts/sdk-api/pyapi.py; mcp.py is biolang.mcp), and
 *           the pyo3 classes in crates/bl-py/src/lib.rs
 *   R       crates/bl-r/R/*.R (roxygen comments) and NAMESPACE
 *   JS/TS   npm/*.d.ts (JSDoc; mcp.d.ts is biolang/mcp), npm/package.json,
 *           npm/wasm-builtins.json
 *   RN      sdk/react-native/src/*.ts (JSDoc) and package.json
 *   .NET    sdk/dotnet/BioLang/*.cs (/// XML documentation comments)
 *   Go      sdk/go (go/doc, through scripts/sdk-api/godoc.go; needs Go)
 *   Dart    sdk/dart/lib (/// comments)
 *   C       crates/bl-ffi/include/biolang.h
 *   all     desktop/src/generated/builtin-metadata.json, for categories,
 *           summaries and BioLang return types (the .NET, Go and Dart
 *           builtin methods also show the type they are declared to return)
 *
 * Each builtin links to the page under docs/ that documents it: a section
 * whose id is its name, else a reference page that shows it being called,
 * else the page for its category.
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const biolangRoot = process.env.BIOLANG_SOURCE
  ? path.resolve(process.env.BIOLANG_SOURCE)
  : path.resolve(repo, "..", "biolang");
const args = process.argv.slice(2);
const checkMode = args.includes("--check");
const showGaps = args.includes("--gaps");
const OUT_DIR = path.join(repo, "docs", "tools");

const src = (...parts) => path.join(biolangRoot, ...parts);
const read = (file) => fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n");
const readJson = (file) => JSON.parse(read(file));

if (!fs.existsSync(src("desktop", "src", "generated", "builtin-metadata.json"))) {
  console.error(`No BioLang source at ${biolangRoot}. Set BIOLANG_SOURCE to a biolang checkout.`);
  process.exit(2);
}

// ── Text ────────────────────────────────────────────────────────────────────

const esc = (text) => String(text)
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Plain text with `code` spans, as HTML. */
function inline(text) {
  const parts = String(text).split(/(`[^`\n]+`)/);
  return parts.map((part) => (/^`[^`]+`$/.test(part) ? `<code>${esc(part.slice(1, -1))}</code>` : esc(part))).join("");
}

/** Splits a parameter list at commas outside (), [], {} and <>. */
function splitTop(text, sep = ",") {
  const out = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if ("([{<".includes(ch)) depth++;
    else if (")]}".includes(ch) || (ch === ">" && text[i - 1] !== "=" && text[i - 1] !== "-")) depth--;
    else if (ch === sep && depth === 0) { out.push(text.slice(start, i).trim()); start = i + 1; }
  }
  out.push(text.slice(start).trim());
  return out.filter((p) => p !== "");
}

const nf = (n) => n.toLocaleString("en-US");
const OPERATOR_WORDS = [["[]=", " index-assign"], ["[]", " index"], ["==", " equals"], ["+", " plus"], ["-", " minus"]];
const slug = (text) => (/\boperator\b/.test(text) ? OPERATOR_WORDS.reduce((t, [op, word]) => t.split(op).join(word), String(text)) : String(text)).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/**
 * Splits a doc comment into blocks: paragraphs (joined lines), lists (lines
 * starting "- " or "* ", continued by indented lines) and code (indented, or
 * fenced with ```). `codeIndent` says what marks a code line.
 */
function blocks(text, { codeIndent = /^(\t| {4})/, fence = true, lang = "" } = {}) {
  const out = [];
  if (!text) return out;
  const lines = String(text).replace(/\s+$/, "").split("\n");
  let para = [];
  let code = null;
  const flush = () => {
    if (para.length) out.push({ type: "p", text: para.join(" ").replace(/\s+/g, " ").trim() });
    para = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (fence && /^\s*```/.test(line)) {
      flush();
      const codeLang = line.trim().slice(3).trim() || lang;
      const body = [];
      for (i++; i < lines.length && !/^\s*```/.test(lines[i]); i++) body.push(lines[i]);
      out.push({ type: "code", lang: codeLang, text: dedent(body).join("\n") });
      continue;
    }
    if (codeIndent.test(line) && line.trim() && (para.length === 0 || code)) {
      flush();
      code = code || [];
      code.push(line);
      continue;
    }
    if (!code && /^ {0,3}[-*] \S/.test(line)) {
      // A list: its items, each continued by the indented lines under it.
      flush();
      const items = [];
      for (; i < lines.length; i++) {
        const l = lines[i];
        if (/^ {0,3}[-*] \S/.test(l)) items.push(l.replace(/^ {0,3}[-*] /, "").trim());
        else if (l.trim() && /^\s/.test(l)) items[items.length - 1] += " " + l.trim();
        else break;
      }
      i--;
      out.push({ type: "ul", items });
      continue;
    }
    if (code) {
      if (!line.trim()) {
        // A blank line inside a code block, when more code follows.
        const next = lines.slice(i + 1).find((l) => l.trim());
        if (next && codeIndent.test(next)) { code.push(""); continue; }
      }
      out.push({ type: "code", lang, text: dedent(code).join("\n").replace(/\n+$/, "") });
      code = null;
    }
    if (!line.trim()) { flush(); continue; }
    para.push(line.trim());
  }
  flush();
  if (code) out.push({ type: "code", lang, text: dedent(code).join("\n").replace(/\n+$/, "") });
  return out;
}

function dedent(lines) {
  const indents = lines.filter((l) => l.trim()).map((l) => l.replace(/\t/g, "    ").match(/^ */)[0].length);
  const cut = indents.length ? Math.min(...indents) : 0;
  return lines.map((l) => l.replace(/\t/g, "    ").slice(cut));
}

function renderBlocks(list, inlineFn = inline) {
  return list.map((b) => (b.type === "code"
    ? `<pre><code${b.lang ? ` class="language-${b.lang}"` : ""}>${esc(b.text)}</code></pre>`
    : b.type === "ul" ? `<ul>\n${b.items.map((x) => `<li>${inlineFn(x)}</li>`).join("\n")}\n</ul>`
      : `<p>${inlineFn(b.text)}</p>`)).join("\n");
}

// ── Builtins and where each is documented ───────────────────────────────────

const metadata = readJson(src("desktop", "src", "generated", "builtin-metadata.json"));
const BUILTINS = [...metadata.builtins].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
const BY_NAME = new Map(BUILTINS.map((b) => [b.name, b]));
const VERSION = metadata.languageVersion;

const CATEGORY_LABEL = {
  core: "Core", type: "Types and conversion", math: "Math", stats: "Statistics", list: "Lists",
  map: "Maps and records", hof: "Higher-order functions", string: "Strings", text: "Text",
  table: "Tables", matrix: "Matrices", sparse: "Sparse matrices", bio: "Sequences and bio",
  kmer: "K-mers", coord: "Coordinates", singlecell: "Single-cell", clinical: "Clinical",
  enrich: "Enrichment", plot: "Plotting", fs: "Files", data: "Data files", stream: "Streams",
  datetime: "Dates and times", hash: "Hashing", api: "Bio APIs", transfer: "Transfer",
  container: "Containers", llm: "LLM", provenance: "Provenance", runtime: "Other builtins",
};
const CATEGORY_ORDER = Object.keys(CATEGORY_LABEL);
// The page for a category, from docs/tools/, when a builtin has no section
// or call of its own anywhere in the reference.
const CATEGORY_PAGE = {
  core: "../builtins/core.html", type: "../builtins/core.html", math: "../builtins/math-stats.html",
  stats: "../builtins/math-stats.html", list: "../builtins/collections.html",
  map: "../builtins/collections.html", hof: "../builtins/collections.html",
  string: "../builtins/string.html", text: "../builtins/text-ops.html", table: "../builtins/tables.html",
  matrix: "../builtins/matrix.html", sparse: "../builtins/sparse.html", bio: "../bio/index.html",
  kmer: "../bio/kmers.html", coord: "../bio/intervals.html", enrich: "../builtins/pdb-enrichment.html",
  plot: "../builtins/plotting.html", fs: "../builtins/filesystem.html", data: "../builtins/data-files.html",
  stream: "../language/streams.html", datetime: "../builtins/datetime.html", hash: "../builtins/hash.html",
  api: "../apis/index.html", transfer: "../builtins/transfer.html", container: "../builtins/containers.html",
  llm: "../builtins/llm.html", provenance: "../builtins/advanced.html",
};
const categoryOf = (b) => (CATEGORY_LABEL[b.category] ? b.category : "runtime");

/** The text of an HTML fragment. */
const text = (html) => html.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&mdash;/g, "\u2014").replace(/\s+/g, " ").trim();

/** Builtin name -> { href, how } from the reference pages on this site. */
function referenceIndex() {
  const dirs = ["builtins", "bio", "apis"];
  const anchors = new Map();
  const calls = new Map();
  const titles = new Map();
  for (const dir of dirs) {
    const full = path.join(repo, "docs", dir);
    for (const file of fs.readdirSync(full).filter((f) => f.endsWith(".html")).sort()) {
      const html = read(path.join(full, file));
      const href = `../${dir}/${file}`;
      const title = (html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/) || [])[1];
      titles.set(href, title ? text(title) : file);
      if (file === "index.html") continue;
      for (const m of html.matchAll(/\sid="([a-z][a-z0-9_.]*)"/g)) {
        if (!anchors.has(m[1])) anchors.set(m[1], `${href}#${m[1]}`);
      }
      for (const m of html.matchAll(/<code[^>]*>(?:[^<]*?\|>\s*)?([a-z][a-z0-9_]*)\(/g)) {
        if (!calls.has(m[1])) calls.set(m[1], href);
      }
    }
  }
  for (const page of new Set(Object.values(CATEGORY_PAGE))) {
    if (!titles.has(page)) {
      const html = read(path.join(OUT_DIR, page));
      titles.set(page, text((html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/) || [, page])[1]));
    }
  }
  const lookup = (b) => {
    if (anchors.has(b.name)) return { href: anchors.get(b.name), how: "section" };
    if (calls.has(b.name)) return { href: calls.get(b.name), how: "page" };
    if (CATEGORY_PAGE[categoryOf(b)]) return { href: CATEGORY_PAGE[categoryOf(b)], how: "category" };
    return null;
  };
  return { lookup, titles };
}
const REFERENCE = referenceIndex();

// A summary the metadata fills in for builtins nobody has described yet.
const PLACEHOLDER = /^(BioLang \w+ builtin\.|Registered BioLang builtin accepting \d+ argument\(s\)\.)$/;
function firstSentence(text) {
  if (!text || PLACEHOLDER.test(text.trim())) return "";
  // "e.g." and the like end no sentence: hide their dots while splitting.
  const hidden = text.replace(/\b(e\.g|i\.e|etc|vs|cf)\./g, (a) => a.replace(/\./g, "\u0000"));
  const m = hidden.match(/^([\s\S]*?[.!?])(\s+[A-Z(`{]|$)/);
  return (m ? m[1] : hidden).replace(/\u0000/g, ".").trim();
}

/** Parameter names of a builtin, cleaned, as the SDK generators clean them. */
function builtinParams(b) {
  const { kind, minimum } = b.arity;
  const maximum = kind === "atLeast" ? minimum : b.arity.maximum;
  const names = [];
  for (let i = 0; i < maximum; i++) {
    const raw = b.parameters[i] ?? "";
    let name = raw.split("=")[0].replace(/\?/g, "").trim();
    if (/^\{.*\}$/.test(name)) name = "options";
    if (!/^[A-Za-z_][A-Za-z0-9_.]*$/.test(name) || names.includes(name)) name = `arg${i + 1}`;
    names.push(name);
  }
  return { names, minimum, maximum, variadic: kind === "atLeast" };
}

// ── Collected per SDK ───────────────────────────────────────────────────────

const gaps = {};
function gap(sdk, name) {
  (gaps[sdk] ||= []).push(name);
}

/**
 * An API item: { name, id, signature, lang, doc (blocks), params, returns,
 * throws, members, note }. `doc` empty means the source has no description.
 */
function item(sdk, fields) {
  const it = { params: [], throws: [], members: [], doc: [], ...fields };
  if (!it.doc.length && !it.noGap) gap(sdk, it.qualified || it.name);
  return it;
}

// ── Python ──────────────────────────────────────────────────────────────────

function runPython(files) {
  const script = path.join(repo, "scripts", "sdk-api", "pyapi.py");
  for (const exe of [process.env.PYTHON, "python3", "python"].filter(Boolean)) {
    try {
      return JSON.parse(execFileSync(exe, ["-I", script, ...files], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }));
    } catch (error) {
      if (error.code !== "ENOENT" && !/not found|was not found/i.test(String(error.stderr || ""))) throw new Error(`${exe} ${script} failed:\n${error.stderr}`);
    }
  }
  throw new Error("Python 3 is needed to read the Python SDK (set PYTHON to it)");
}

function pyBlocks(text) {
  if (!text) return [];
  // reST: a paragraph ending in "::" introduces an indented literal block.
  return blocks(text.replace(/::\n/g, ":\n"), { codeIndent: /^ {4}/, fence: false, lang: "python" });
}
const pyInline = (text) => inline(text.replace(/``([^`]+)``/g, "`$1`"));

/** pyo3 classes and functions from the extension's Rust source. */
function pyo3(sdk, rust) {
  const lines = rust.split("\n");
  const docAbove = (i) => {
    const doc = [];
    let j = i - 1;
    while (j >= 0 && /^\s*#\[/.test(lines[j])) j--;
    while (j >= 0 && /^\s*\/\/\//.test(lines[j])) doc.unshift(lines[j--].replace(/^\s*\/\/\/ ?/, ""));
    return doc.join("\n");
  };
  const attrsAbove = (i) => {
    const attrs = [];
    for (let j = i - 1; j >= 0 && /^\s*(#\[|\/\/\/)/.test(lines[j]); j--) if (/^\s*#\[/.test(lines[j])) attrs.push(lines[j].trim());
    return attrs;
  };
  const classes = new Map();
  const rustToClass = new Map();
  lines.forEach((line, i) => {
    const m = line.match(/^#\[pyclass\(.*name = "(\w+)".*\)\]/);
    if (!m) return;
    const struct = lines.slice(i + 1).find((l) => /^struct /.test(l)).match(/^struct (\w+)/)[1];
    let j = i;
    const doc = [];
    while (j - 1 >= 0 && /^\/\/\//.test(lines[j - 1])) doc.unshift(lines[--j].replace(/^\/\/\/ ?/, ""));
    classes.set(m[1], { name: m[1], doc: doc.join("\n"), members: [] });
    rustToClass.set(struct, m[1]);
  });
  const pyType = (t) => {
    t = t.trim();
    if (/^String$|^&(?:'\w+ )?str$/.test(t)) return "str";
    if (/^bool$/.test(t)) return "bool";
    if (/PyTuple/.test(t)) return "Any";
    if (/PyAny|PyObject/.test(t)) return "Any";
    if (/^\(\)$/.test(t)) return "None";
    if (/Vec<String>/.test(t)) return "list[str]";
    return t;
  };
  let current = null;
  const functions = [];
  lines.forEach((line, i) => {
    const impl = line.match(/^impl (\w+) \{/);
    if (impl) current = lines[i - 1].trim() === "#[pymethods]" ? rustToClass.get(impl[1]) : null;
    if (/^\}/.test(line)) current = current && null;
    const fn = line.match(/^(\s*)fn (\w+)\(([^)]*)\)?(?:\s*->\s*(.+?))?\s*\{?$/);
    if (!fn) return;
    const top = fn[1] === "";
    const attrs = attrsAbove(i);
    if (top && !attrs.includes("#[pyfunction]")) return;
    if (!top && !current) return;
    // The parameter list may run over several lines.
    let text = line;
    for (let j = i + 1; !/\)\s*(->.*)?\{\s*$/.test(text) && j < lines.length; j++) text += " " + lines[j].trim();
    const sig = text.match(/fn (\w+)\(([\s\S]*?)\)\s*(?:->\s*([^{]+))?\{/);
    const rustName = sig[1];
    const params = splitTop(sig[2]).filter(Boolean)
      .filter((p) => !/^&?self$|^py:|^slf:/.test(p));
    const sigAttr = attrs.find((a) => a.startsWith("#[pyo3(signature"));
    let pyParams;
    if (sigAttr) pyParams = sigAttr.match(/signature = \((.*)\)\)\]/)[1].split(",").map((s) => s.trim()).filter(Boolean);
    else pyParams = params.map((p) => { const [n, t] = p.split(/:\s*/); return `${n}: ${pyType(t)}`; });
    pyParams = pyParams.filter((p) => !p.startsWith("*_"));
    let returns = sig[3] ? pyType(sig[3].trim().replace(/^PyResult<(.*)>$/, "$1")) : "None";
    const getter = attrs.find((a) => a.startsWith("#[getter"));
    const name = getter && /getter\((?:r#)?(\w+)\)/.test(getter) ? getter.match(/getter\((?:r#)?(\w+)\)/)[1] : rustName;
    const doc = docAbove(i);
    if (top) { functions.push({ name, params: pyParams, returns, doc }); return; }
    if (["__str__", "__repr__"].includes(name)) return;
    const cls = classes.get(current);
    const kind = attrs.includes("#[new]") ? "constructor" : getter ? "property" : "method";
    if (kind === "constructor") returns = cls.name;
    cls.members.push({ name, kind, params: pyParams, returns, doc });
  });
  return { classes, functions };
}

function python() {
  const sdk = "python";
  const pkg = src("crates", "bl-py", "python", "biolang");
  const files = ["__init__.py", "_values.py", "__init__.pyi", "mcp.py"].map((f) => path.join(pkg, f));
  const parsed = runPython(files);
  const init = parsed[files[0]];
  const values = parsed[files[1]];
  const stub = parsed[files[2]];
  const mcp = parsed[files[3]];
  const native = pyo3(sdk, read(src("crates", "bl-py", "src", "lib.rs")));
  const pyproject = read(src("crates", "bl-py", "pyproject.toml"));
  const pkgName = pyproject.match(/^name\s*=\s*"([^"]+)"/m)[1];
  const exported = new Set(init.all);

  const fnSig = (prefix, f) => `${prefix}${f.name}(${f.args})${f.returns ? ` -> ${f.returns}` : ""}`;
  const sections = [];

  // Module functions: those in __init__.py, and version() from the extension.
  const moduleItems = [];
  for (const f of init.items.filter((i) => i.kind === "function" && exported.has(i.name))) {
    moduleItems.push(item(sdk, { name: `${f.name}()`, qualified: `biolang.${f.name}`, id: `bl-${f.name}`, lang: "python",
      signature: fnSig("bl.", f), doc: pyBlocks(f.doc) }));
  }
  for (const f of native.functions.filter((f) => exported.has(f.name))) {
    moduleItems.push(item(sdk, { name: `${f.name}()`, qualified: `biolang.${f.name}`, id: `bl-${f.name}`, lang: "python",
      signature: `bl.${f.name}(${f.params.join(", ")}) -> ${f.returns}`, doc: pyBlocks(f.doc) }));
  }
  const stubVersion = stub.attributes.find((a) => a.name === "__version__");
  if (stubVersion) {
    const initVersion = init.attributes.find((a) => a.name === "__version__");
    moduleItems.push(item(sdk, { name: "__version__", qualified: "biolang.__version__", id: "bl-version-attr", lang: "python",
      signature: `bl.__version__${stubVersion.annotation ? `: ${stubVersion.annotation}` : ""}`,
      doc: pyBlocks(stubVersion.doc || (initVersion && initVersion.doc)) }));
  }
  const getattr = stub.items.find((i) => i.name === "__getattr__");
  if (getattr) {
    const comment = read(files[2]).match(/((?:^#.*\n)+)def __getattr__/m);
    moduleItems.push(item(sdk, { name: "Any builtin", qualified: "biolang.__getattr__", id: "bl-getattr", lang: "python",
      signature: "bl.<builtin>(*args) -> Any",
      doc: comment ? [{ type: "p", text: "From the stub, on its `__getattr__`: " + comment[1].replace(/^# ?/gm, "").replace(/\n/g, " ").trim() }] : [],
      noGap: true }));
  }
  sections.push({ title: "Module functions", id: "module", items: moduleItems });

  // Classes from the extension (Session, Value) and from _values.py.
  // `mod` is where a name comes from: the package (written bl.Name, as
  // `import biolang as bl` has it) or biolang.mcp (written as imported
  // from it); its ids start with mod.id.
  const BL = { prefix: "bl.", qualified: "biolang", id: "" };
  const classItem = (name, doc, members, extra = {}, mod = BL) => item(sdk, { name, qualified: `${mod.qualified}.${name}`, id: slug(`${mod.id}${name}`), lang: "python",
    signature: extra.signature || `class ${mod.prefix}${name}`, doc: pyBlocks(doc), members, ...extra });
  const nativeMember = (cls, m) => {
    let signature;
    if (m.kind === "constructor") signature = `bl.${cls}(${m.params.join(", ")})`;
    else if (m.kind === "property") signature = `${cls}.${m.name}: ${m.returns}`;
    else if (m.name === "__getitem__") signature = `${cls.toLowerCase()}[name] -> ${m.returns}`;
    else if (m.name === "__setitem__") signature = `${cls.toLowerCase()}[name] = value`;
    else if (m.name === "__enter__") signature = `with bl.${cls}() as ${cls.toLowerCase()}: ...`;
    else if (m.name === "__exit__") signature = `${cls}.__exit__(*exc) -> ${m.returns}`;
    else signature = `${cls}.${m.name}(${m.params.join(", ")}) -> ${m.returns}`;
    const name = m.kind === "constructor" ? `${cls}()` : m.name;
    return item(sdk, { name, qualified: `biolang.${cls}${m.kind === "constructor" ? "()" : `.${m.name}`}`, id: slug(`${cls}-${m.kind === "constructor" ? "new" : m.name}`), lang: "python", signature, doc: pyBlocks(m.doc) });
  };
  const nativeClass = (name) => {
    const cls = native.classes.get(name);
    return classItem(name, cls.doc, cls.members.map((m) => nativeMember(name, m)));
  };
  const pyMember = (cls, m, mod = BL) => {
    const decorators = m.decorators;
    let signature;
    const args = m.args.replace(/^self(, )?|^cls(, )?/, "");
    if (decorators.includes("property")) signature = `${cls}.${m.name}${m.returns ? `: ${m.returns}` : ""}`;
    else if (decorators.includes("classmethod")) signature = `${mod.prefix}${cls}.${m.name}(${args})${m.returns ? ` -> ${m.returns.replace(/^'|'$|^"|"$/g, "")}` : ""}`;
    else if (m.name === "__init__") signature = `${mod.prefix}${cls}(${args})`;
    else if (m.name === "__len__") signature = `len(${cls.toLowerCase()}) -> int`;
    else if (m.name === "__iter__") signature = `iter(${cls.toLowerCase()})${m.returns ? ` -> ${m.returns}` : ""}`;
    else if (m.name === "__getitem__") signature = `${cls.toLowerCase()}[${args}]`;
    else signature = `${cls}.${m.name}(${args})${m.returns ? ` -> ${m.returns}` : ""}`;
    return item(sdk, { name: m.name === "__init__" ? `${cls}()` : m.name, qualified: `${mod.qualified}.${cls}.${m.name}`, id: slug(`${mod.id}${cls}-${m.name}`),
      lang: "python", signature, doc: pyBlocks(m.doc) });
  };
  // Dunder methods that are protocol plumbing, not API: equality, hashing,
  // display, and attribute lookup (documented on the class).
  const SKIP_DUNDER = new Set(["__eq__", "__hash__", "__repr__", "__str__", "__getattr__", "_repr_html_"]);
  const valueClass = (name, source = values, mod = BL) => {
    const cls = source.items.find((i) => i.name === name);
    const members = [];
    // Attributes: __slots__, in order, then any other the class body declares
    // or __init__ sets; each with the docstring under it, if any.
    const attributes = new Map(cls.attributes.map((a) => [a.name, a]));
    const names = [...cls.slots, ...cls.attributes.map((a) => a.name).filter((a) => !cls.slots.includes(a))];
    for (const attr of names.filter((a) => !a.startsWith("_"))) {
      const a = attributes.get(attr) || {};
      members.push(item(sdk, { name: attr, qualified: `${mod.qualified}.${name}.${attr}`, id: slug(`${mod.id}${name}-${attr}`), lang: "python",
        signature: `${name}.${attr}${a.annotation ? `: ${a.annotation}` : ""}`, doc: pyBlocks(a.doc) }));
    }
    for (const m of cls.members) {
      if (SKIP_DUNDER.has(m.name) || (m.name.startsWith("_") && !m.name.startsWith("__"))) continue;
      members.push(pyMember(name, m, mod));
    }
    const bases = cls.bases.filter((b) => !b.startsWith("_"));
    // A dataclass is made from its fields: show them as its parameters.
    const dataclass = cls.decorators.find((d) => /^(dataclasses\.)?dataclass\b/.test(d));
    let signature = `class ${mod.prefix}${name}${bases.length ? `(${bases.join(", ")})` : ""}`;
    if (dataclass) {
      const fields = cls.attributes.filter((a) => a.annotation).map((a) => {
        const dflt = a.default && (a.default.match(/^field\(default=(.*)\)$/) || [, a.default])[1];
        return `${a.name}: ${a.annotation}${dflt ? ` = ${dflt}` : ""}`;
      });
      signature = `@${dataclass}\nclass ${mod.prefix}${name}(${fields.join(", ")})`;
    }
    return classItem(name, cls.doc, members, { signature }, mod);
  };

  sections.push({ title: "Sessions", id: "sessions", items: [nativeClass("Session")] });
  // The sequence classes share a private base class; its public parts are
  // shown once, under that base's own docstring.
  const base = values.items.find((i) => i.name === "_Sequence");
  const seqItems = ["DNA", "RNA", "Protein"].map((n) => {
    const cls = values.items.find((i) => i.name === n);
    return classItem(n, cls.doc, [], { signature: `class bl.${n}(seq)` });
  });
  const shared = [];
  for (const slot of base.slots) {
    const a = base.attributes.find((x) => x.name === slot) || {};
    shared.push(item(sdk, { name: slot, qualified: `biolang.DNA.${slot}`, id: `sequence-${slot}`, lang: "python", signature: `DNA.${slot}: ${a.annotation || "str"}`, doc: pyBlocks(a.doc) }));
  }
  for (const m of base.members) {
    if (SKIP_DUNDER.has(m.name) || (m.name.startsWith("_") && !m.name.startsWith("__"))) continue;
    if (m.name === "__init__") continue;
    shared.push(pyMember("DNA", m));
  }
  seqItems.push(item(sdk, { name: "What DNA, RNA and Protein share", qualified: "biolang._Sequence", id: "sequence", lang: "python",
    signature: "class _Sequence  # private base of DNA, RNA and Protein", doc: pyBlocks(base.doc), members: shared }));
  sections.push({ title: "Sequences", id: "sequences", items: seqItems });
  sections.push({ title: "Tables and matrices", id: "tables", items: [valueClass("Table"), valueClass("Matrix")] });
  sections.push({ title: "Values with no Python type", id: "values", items: [nativeClass("Value")] });
  sections.push({ title: "Errors and warnings", id: "errors", items: [valueClass("BioLangError"), valueClass("BioLangWarning")] });
  // Anything else __all__ exports, so a new name is never left out.
  const placed = new Set([...moduleItems.map((i) => i.name.replace(/\(\)$/, "")), "Session", "Value", "DNA", "RNA", "Protein", "Table", "Matrix", "BioLangError", "BioLangWarning"]);
  const others = [];
  for (const name of init.all.filter((n) => !placed.has(n))) {
    if (values.items.some((i) => i.name === name && i.kind === "class")) others.push(valueClass(name));
    else if (native.classes.has(name)) others.push(nativeClass(name));
    else others.push(item(sdk, { name, qualified: `biolang.${name}`, id: slug(`bl-${name}`), lang: "python", signature: `bl.${name}`, doc: [] }));
  }
  if (others.length) sections.push({ title: "Other", id: "other", items: others });

  // biolang.mcp: what its __all__ exports, in that order.
  const MCP = { prefix: "", qualified: "biolang.mcp", id: "mcp-" };
  const mcpItems = mcp.all.map((name) => {
    const found = mcp.items.find((i) => i.name === name);
    if (found && found.kind === "class") return valueClass(name, mcp, MCP);
    if (found) return item(sdk, { name: `${name}()`, qualified: `biolang.mcp.${name}`, id: slug(`mcp-fn-${name}`), lang: "python", signature: fnSig("", found), doc: pyBlocks(found.doc) });
    const attr = mcp.attributes.find((a) => a.name === name);
    if (!attr) throw new Error(`python: biolang.mcp exports ${name}, which mcp.py does not define`);
    return item(sdk, { name, qualified: `biolang.mcp.${name}`, id: slug(`mcp-${name}`), lang: "python",
      signature: `${name}${attr.annotation ? `: ${attr.annotation}` : ""}`, doc: pyBlocks(attr.doc) });
  });
  sections.push({ title: "MCP tools", id: "mcp", module: "biolang.mcp", items: mcpItems,
    intro: "Import its names from it: <code>from biolang.mcp import tools, serve</code>. The module's docstring:",
    blocks: pyBlocks(mcp.doc) });

  // Builtins: one per stub function; the rest by name through bl.call.
  const MODULE = new Set(["session", "eval", "call", "__getattr__"]);
  const rows = [];
  const inStub = new Set();
  for (const f of stub.items.filter((i) => i.kind === "function" && !MODULE.has(i.name))) {
    inStub.add(f.name);
    const params = f.args.replace(/,?\s*\/\s*$/, "").replace(/, \/,/, ",").replace(/: Any/g, "").replace(/ = \.\.\./g, "=...");
    rows.push({ name: f.name, call: `bl.${f.name}(${params})` });
  }
  for (const b of BUILTINS.filter((b) => !inStub.has(b.name))) {
    const p = builtinParams(b);
    const rest = [`"${b.name}"`, ...p.names.slice(0, p.minimum)];
    if (p.maximum > p.minimum || p.variadic) rest.push("...");
    rows.push({ name: b.name, call: `bl.call(${rest.join(", ")})`, note: "Reached with bl.call: the module uses the name itself, or Python reserves it." });
  }
  return {
    sdk, title: "Python", guide: "python.html", lang: "python",
    sources: ["crates/bl-py/python/biolang/__init__.py", "crates/bl-py/python/biolang/_values.py",
      "crates/bl-py/python/biolang/__init__.pyi", "crates/bl-py/python/biolang/mcp.py", "crates/bl-py/src/lib.rs"],
    install: { lang: "bash", code: `pip install ${pkgName}` },
    packageDoc: { title: "The module's docstring", blocks: pyBlocks(init.doc), inline: pyInline },
    inline: pyInline,
    sections,
    builtins: rows,
    builtinsIntro: [
      "Every builtin is a function of the module: <code>import biolang as bl</code>, then <code>bl.gc_content(seq)</code>. These share one session, <code>bl.session()</code>; the same call on your own session is <code>s.call(\"gc_content\", seq)</code>.",
      "The calls are as the type stub <code>__init__.pyi</code> declares them. All parameters are positional-only; <code>=...</code> marks an optional one, and <code>*rest</code> takes any number more.",
    ],
  };
}

// ── R ───────────────────────────────────────────────────────────────────────

function r() {
  const sdk = "r";
  const dir = src("crates", "bl-r");
  const description = read(path.join(dir, "DESCRIPTION"));
  const pkgName = description.match(/^Package:\s*(\S+)/m)[1];
  const namespace = read(path.join(dir, "NAMESPACE"));
  const exportsList = [...namespace.matchAll(/^export\(([^)]*)\)/gm)].flatMap((m) => m[1].split(",").map((s) => s.trim()));
  const s3 = [...namespace.matchAll(/^S3method\(([^,]+),\s*([^)]+)\)/gm)].map((m) => ({ generic: m[1].replace(/"/g, ""), cls: m[2].trim() }));
  const defs = new Map();
  for (const file of fs.readdirSync(path.join(dir, "R")).filter((f) => f.endsWith(".R")).sort()) {
    const lines = read(path.join(dir, "R", file)).split("\n");
    lines.forEach((line, i) => {
      const m = line.match(/^(`[^`]+`|[\w.$]+)\s*<-\s*(.*)$/);
      if (!m) return;
      const name = m[1].replace(/`/g, "");
      const rox = [];
      for (let j = i - 1; j >= 0 && /^#'/.test(lines[j]); j--) rox.unshift(lines[j].replace(/^#' ?/, ""));
      let def = m[2];
      for (let j = i + 1; !/\)\s*(\{|[^,]*$)/.test(def) && j < lines.length && /^function/.test(def); j++) def += " " + lines[j].trim();
      const fn = def.match(/^function\s*\(([^)]*)\)/);
      defs.set(name, { name, rox, args: fn ? fn[1].replace(/\s+/g, " ").trim() : null, value: fn ? null : def.trim(), file });
    });
  }
  const roxygen = (rox) => {
    const tags = { params: [], other: [] };
    const text = [];
    let current = null;
    for (const line of rox) {
      const tag = line.match(/^@(\w+)\s*(.*)$/);
      if (tag) {
        if (tag[1] === "param") { const [, n, d] = tag[2].match(/^(\S+)\s*(.*)$/); current = { name: n, text: d }; tags.params.push(current); }
        else if (["return", "returns"].includes(tag[1])) { current = { text: tag[2] }; tags.returns = current; }
        else if (tag[1] === "examples") { current = { text: "", code: true }; tags.examples = current; }
        else { current = null; tags.other.push(tag[1]); }
        continue;
      }
      if (current) current.text += (current.code ? "\n" : " ") + line;
      else text.push(line);
    }
    // The first paragraph is the title; the rest is the description.
    const joined = text.join("\n").trim();
    return { blocks: blocks(joined, { codeIndent: /^ {4}/, fence: false, lang: "r" }), ...tags };
  };
  const items = [];
  for (const name of exportsList) {
    const def = defs.get(name);
    const rx = roxygen(def.rox);
    const signature = def.args !== null ? `${name}(${def.args})` : `${name}  # ${def.value.replace(/\s+/g, " ")}`;
    items.push(item(sdk, { name, qualified: name, id: slug(name), lang: "r", signature, doc: rx.blocks,
      params: rx.params.map((p) => ({ name: p.name, text: p.text.trim() })),
      returns: rx.returns ? rx.returns.text.trim() : "",
      example: rx.examples ? { lang: "r", code: rx.examples.text.trim() } : null, file: def.file }));
  }
  const byName = new Map(items.map((i) => [i.name, i]));
  const pick = (...names) => names.filter((n) => byName.has(n)).map((n) => byName.get(n));
  const s3Items = s3.map(({ generic, cls }) => {
    const name = `${generic}.${cls}`;
    const def = defs.get(name);
    const rx = roxygen(def ? def.rox : []);
    const call = generic === "$" ? `x$name` : generic === ".DollarNames" ? `.DollarNames(x, pattern = "")` : `${generic}(x, ...)`;
    return item(sdk, { name: `${generic} for ${cls}`, qualified: `${generic}.${cls} (S3 method)`, id: slug(`s3-${generic}-${cls}`), lang: "r",
      signature: `${call}  # x: a ${cls}${def && def.args !== null ? `; defined as ${name}(${def.args})` : ""}`, doc: rx.blocks });
  });
  const used = new Set();
  const group = (title, id, list) => { list.forEach((i) => used.add(i.name)); return { title, id, items: list }; };
  const sections = [
    group("Sessions", "sessions", pick("bl_session", "bl_close", "bl_default_session")),
    group("Running code and calling builtins", "calls", pick("bl_eval", "bl_call", "bl", "bl_get", "bl_assign")),
    group("Values", "values", pick("bl_dna", "bl_rna", "bl_protein", "bl_as_set", "bl_tuple")),
    group("Version and builtin names", "version", pick("bl_version", "bl_builtins")),
  ];
  const rest = items.filter((i) => !used.has(i.name));
  if (rest.length) sections.push({ title: "Other exports", id: "other", items: rest });
  sections.push({ title: "S3 methods", id: "s3", items: s3Items,
    intro: "Methods the package registers for its classes, which R calls for you: printing, formatting and <code>bl$name</code>." });
  // Errors: the condition class is made in .bl_result.
  const resultDef = read(path.join(dir, "R", "biolang.R"));
  const condition = resultDef.match(/^(\s*)condition <- (structure\([\s\S]*?\n\1\))/m);
  if (condition) {
    const header = resultDef.match(/^((?:#[^'\n].*\n)+)\n/);
    sections.push({ title: "Errors", id: "errors", intro: "A failed call signals this condition (made in <code>.bl_result()</code>); catch it by its class.",
      items: [item(sdk, { name: "biolang_error", qualified: "biolang_error condition", id: "biolang-error", lang: "r",
        signature: dedent(condition[2].split("\n")).join("\n"),
        doc: header ? blocks(header[1].replace(/^# ?/gm, "")) : [] })] });
  }

  const rows = BUILTINS.map((b) => {
    const p = builtinParams(b);
    const shown = p.names.slice(0, p.minimum);
    if (p.maximum > p.minimum || p.variadic) shown.push("...");
    return { name: b.name, call: `bl$${b.name}(${shown.join(", ")})` };
  });
  return {
    sdk, title: "R", guide: "r.html", lang: "r",
    sources: ["crates/bl-r/R/biolang.R", "crates/bl-r/NAMESPACE", "crates/bl-r/DESCRIPTION"],
    install: { lang: "r", code: `install.packages("${pkgName}", repos = c("https://oriclabs.r-universe.dev", "https://cloud.r-project.org"))` },
    registry: "The package's page on R-universe: <a href=\"https://oriclabs.r-universe.dev/biolang\">oriclabs.r-universe.dev/biolang</a>.",
    sections,
    builtins: rows,
    builtinsIntro: [
      "Every builtin is a function of <code>bl</code>: <code>bl$gc_content(seq)</code> is <code>bl_call(\"gc_content\", seq)</code> in the shared session; give <code>bl_call</code> a <code>session =</code> for your own.",
      "Arguments are positional. The names shown are those in the builtin's BioLang signature; <code>...</code> stands for its optional arguments.",
    ],
  };
}

// ── TypeScript declarations ─────────────────────────────────────────────────

/** Splits declaration text into statements, each with the JSDoc above it. */
function tsStatements(text) {
  const out = [];
  let i = 0;
  let doc = null;
  const n = text.length;
  while (i < n) {
    const c = text[i];
    if (/\s/.test(c)) { i++; continue; }
    if (text.startsWith("/**", i)) {
      const end = text.indexOf("*/", i);
      doc = text.slice(i + 3, end);
      i = end + 2;
      continue;
    }
    if (text.startsWith("//", i)) { i = text.indexOf("\n", i); if (i < 0) i = n; continue; }
    if (text.startsWith("/*", i)) { i = text.indexOf("*/", i) + 2; continue; }
    // A statement: to a ; at depth 0, or to the } that closes a body opened
    // at depth 0 by class/interface/enum.
    let depth = 0;
    let j = i;
    let quote = null;
    const head = text.slice(i, i + 200);
    const isBody = /^(export\s+)?(declare\s+)?(abstract\s+)?(class|interface|enum|namespace)\b/.test(head);
    for (; j < n; j++) {
      const ch = text[j];
      if (quote) { if (ch === "\\") j++; else if (ch === quote) quote = null; continue; }
      // A comment inside the statement (a member's JSDoc): its quotes and
      // brackets are prose, not code.
      if (ch === "/" && text[j + 1] === "*") { const end = text.indexOf("*/", j + 2); j = end < 0 ? n : end + 1; continue; }
      if (ch === "/" && text[j + 1] === "/") { const end = text.indexOf("\n", j); j = end < 0 ? n : end - 1; continue; }
      if (ch === '"' || ch === "'" || ch === "`") { quote = ch; continue; }
      if ("([{".includes(ch)) depth++;
      else if (")]}".includes(ch)) {
        depth--;
        if (depth === 0 && ch === "}" && isBody) { j++; break; }
      } else if (ch === ";" && depth === 0) { j++; break; }
      else if (ch === "\n" && depth === 0 && isBody === false && /^\s*(export|import|declare|function|const|type|interface|class)\b/.test(text.slice(j + 1, j + 40))
        && !/[,|&(=:]\s*$/.test(text.slice(i, j))) { break; }
    }
    out.push({ text: text.slice(i, j).trim(), doc });
    doc = null;
    i = j;
  }
  return out;
}

function jsDoc(raw) {
  if (!raw) return { blocks: [], params: [], tags: {} };
  const lines = raw.split("\n").map((l) => l.replace(/^\s*\* ?/, "")).join("\n").trim().split("\n");
  const text = [];
  const params = [];
  const tags = {};
  let current = null;
  for (const line of lines) {
    const tag = line.match(/^@(\w+)\s*(.*)$/);
    if (tag) {
      if (tag[1] === "param") {
        const [, name, rest] = tag[2].match(/^(?:\{[^}]*\}\s*)?(\[?[\w.]+\]?)\s*-?\s*(.*)$/);
        current = { name, text: rest };
        params.push(current);
      } else { current = { text: tag[2] }; tags[tag[1]] = current; }
      continue;
    }
    if (current) current.text += "\n" + line;
    else text.push(line);
  }
  return { blocks: blocks(text.join("\n"), { codeIndent: /^ {4}/, lang: "typescript" }), params, tags };
}

/** Members of a class or interface body. */
function tsMembers(body) {
  const inner = body.slice(body.indexOf("{") + 1, body.lastIndexOf("}"));
  return tsStatements(inner.replace(/,\s*$/, "")).filter((s) => s.text);
}

function memberName(text) {
  const t = text.replace(/^(readonly|static|declare|public|abstract)\s+/g, "").replace(/^(readonly|static)\s+/, "");
  if (/^constructor\s*\(/.test(t)) return "constructor";
  const m = t.match(/^("[^"]+"|'[^']+'|\[[^\]]+\]|[\w$]+)/);
  return m ? m[1].replace(/^["']|["']$/g, "") : t.slice(0, 20);
}

function javascript() {
  const sdk = "javascript";
  const dir = src("npm");
  const pkg = readJson(path.join(dir, "package.json"));
  const sections = [];
  const FILES = [
    { file: "index.d.ts", title: "Loading the engine (Node)", id: "node", module: "biolang", intro: "From <code>import { BioLang } from \"biolang\"</code> in Node." },
    { file: "browser.d.ts", title: "Loading the engine (browsers)", id: "browser", module: "biolang", intro: "The same entry point in a browser or bundler; its options differ." },
    { file: "session.d.ts", title: "Sessions", id: "sessions", module: "biolang",
      intro: "<code>BioLangSession</code> also has one method per WebAssembly builtin, from <code>generated-session-builtins.d.ts</code>: see <a href=\"javascript-builtins.html\">JavaScript builtins</a>." },
    { file: "values.d.ts", title: "Values", id: "values", module: "biolang/values", intro: "Also exported from <code>biolang</code>." },
    // SOMER runs BioLang on a remote service through the @somer/client package, which is not published: the names are
    // listed because the package exports them, with a note that they cannot be used yet.
    { file: "somer.d.ts", title: "SOMER", id: "somer", module: "biolang/somer",
      intro: "<strong>Not usable yet.</strong> These connect a session to a SOMER service, which runs BioLang remotely, through the <code>@somer/client</code> package. That package is not published, so <code>connectSomer()</code> and the names below cannot be used. Also exported from <code>biolang</code>." },
    { file: "dsl.d.ts", title: "Building BioLang source", id: "dsl", module: "biolang/dsl", intro: "Also exported from <code>biolang/expressions</code>." },
    { file: "objects.d.ts", title: "Lazy objects", id: "objects", module: "biolang/objects", intro: "Also exported from <code>biolang/expressions</code>." },
    { file: "expressions.d.ts", title: "biolang/expressions", id: "expressions", module: "biolang/expressions" },
    { file: "mcp.d.ts", title: "MCP tools", id: "mcp", module: "biolang/mcp",
      intro: "The tools of <code>bl mcp</code> over a session your program already has. Not exported from <code>biolang</code>: import it from <code>biolang/mcp</code>." },
  ];
  const seen = new Set();
  for (const f of FILES) {
    const statements = tsStatements(read(path.join(dir, f.file)));
    const items = [];
    for (const st of statements) {
      const t = st.text;
      if (/^import\b/.test(t) || /^export\s+\*\s+from/.test(t)) continue;
      if (/^export\s+\{/.test(t)) {
        const d = jsDoc(st.doc);
        items.push(item(sdk, { name: t.match(/\{([^}]*)\}/)[1].trim(), qualified: `${f.module}: ${t}`, id: slug(`${f.id}-reexport-${items.length}`), lang: "typescript",
          signature: t, doc: d.blocks }));
        continue;
      }
      const m = t.match(/^(?:export\s+)?(?:declare\s+)?(class|interface|function|const|type|enum)\s+([\w$]+)/);
      if (!m) continue;
      const [, kind, name] = m;
      const d = jsDoc(st.doc);
      // An interface that only merges in the generated builtin methods.
      if (kind === "interface" && /extends BioLangSessionBuiltinMethods \{\}/.test(t)) continue;
      const label = seen.has(name) ? `${name} (${f.title.match(/\((\w+)\)/)?.[1] ?? f.module})` : name;
      seen.add(name);
      const members = [];
      let signature = t.replace(/;$/, "");
      if (kind === "class" || kind === "interface") {
        signature = t.slice(0, t.indexOf("{")).trim();
        const memberDocs = new Map();
        for (const ms of tsMembers(t)) {
          const mname = memberName(ms.text);
          const md = jsDoc(ms.doc);
          const prev = memberDocs.get(mname);
          if (prev) { prev.signature += "\n" + ms.text.replace(/;$/, "").replace(/\s*\n\s*/g, " "); if (!prev.doc.length && md.blocks.length) prev.doc = md.blocks; continue; }
          const mi = { name: mname, qualified: `${name}.${mname}`, id: slug(`${label}-${mname}`), lang: "typescript",
            signature: ms.text.replace(/;$/, "").replace(/\s*\n\s*/g, " ").replace(/\(\s+/g, "(").replace(/,\s*\)/g, ")"),
            doc: md.blocks, params: md.params.map((p) => ({ name: p.name, text: p.text.trim() })), returns: md.tags.returns?.text.trim() };
          memberDocs.set(mname, mi);
          members.push(mi);
        }
      }
      const it = item(sdk, { name: label, qualified: `${f.module}: ${name}`, id: slug(`${f.id}-${name}`), lang: "typescript", signature,
        doc: d.blocks, params: d.params.map((p) => ({ name: p.name, text: p.text.trim() })), returns: d.tags.returns?.text.trim(), kind });
      it.members = members.map((mi) => item(sdk, mi));
      items.push(it);
    }
    sections.push({ title: f.title, id: f.id, items, intro: f.intro, module: f.module });
  }
  // The generated expression builders are one per WebAssembly builtin.
  const builders = [...read(path.join(dir, "generated-builtins.d.ts")).matchAll(/^declare const (\w+): BioBuiltin;/gm)].length;
  const exp = sections.find((s) => s.id === "expressions");
  exp.intro = `Re-exports <code>biolang/dsl</code> and <code>biolang/objects</code>, and adds one source builder per WebAssembly builtin, ${nf(builders)} in all, named as in BioLang: <code>gc_content(seq)</code> builds the expression <code>gc_content(seq)</code>. Each is a <code>BioBuiltin</code>, <code>(...args: BioArgument[]) =&gt; BioExpression</code> (from <code>generated-builtins.d.ts</code>).`;

  // Builtins: the session methods generated for the WebAssembly build.
  const gen = read(path.join(dir, "generated-session-builtins.d.ts"));
  const catalog = readJson(path.join(dir, "wasm-builtins.json"));
  const rows = [];
  const camel = (n) => n.replace(/_([a-z0-9])/g, (_, ch) => ch.toUpperCase());
  const fromCamel = new Map(catalog.builtins.map((b) => [camel(b.name), b.name]));
  for (const [, method, list] of gen.matchAll(/^  "(\w+)"\(([^)]*)\):/gm)) {
    const name = fromCamel.get(method);
    if (!name) throw new Error(`javascript: no builtin in wasm-builtins.json for the method ${method}`);
    const params = splitTop(list).map((p) => p.replace(/^\.\.\.(\w+)\??:.*$/, "...$1").replace(/^(\w+)(\?)?:.*$/, "$1$2"));
    rows.push({ name, call: `bl.${method}(${params.join(", ")})`, method });
  }
  for (const row of rows) {
    if (row.method !== camel(row.name)) row.note = `Named ${row.method} rather than ${camel(row.name)}.`;
  }
  const exportsTable = Object.entries(pkg.exports).map(([key, value]) => ({
    key: key === "." ? pkg.name : `${pkg.name}${key.slice(1)}`,
    types: typeof value === "string" ? value : value.types || "",
    note: key === "./somer" ? "Not usable yet: see SOMER" : "",
  }));
  return {
    sdk, title: "JavaScript and TypeScript", short: "JavaScript", guide: "javascript.html", lang: "typescript",
    sources: ["npm/index.d.ts", "npm/browser.d.ts", "npm/session.d.ts", "npm/values.d.ts", "npm/somer.d.ts", "npm/dsl.d.ts",
      "npm/objects.d.ts", "npm/expressions.d.ts", "npm/mcp.d.ts", "npm/generated-session-builtins.d.ts", "npm/package.json"],
    install: { lang: "bash", code: `npm install ${pkg.name}` },
    entryPoints: exportsTable,
    sections,
    builtins: rows,
    builtinCount: catalog.count,
    builtinsIntro: [
      `The JavaScript package runs the WebAssembly build of the engine, which has ${nf(catalog.count)} of BioLang's ${nf(BUILTINS.length)} builtins: not those that write files, start programs or call the bio APIs. Each is a method of a session in camelCase: <code>const bl = await BioLang.create()</code>, then <code>bl.gcContent(seq)</code>, which is <code>bl.callValue("gc_content", [seq])</code>.`,
      "The calls are as <code>generated-session-builtins.d.ts</code> declares them; <code>?</code> marks an optional parameter.",
    ],
  };
}

// ── React Native ────────────────────────────────────────────────────────────

/**
 * Splits TypeScript source (not declarations) into its statements, or a class
 * body into its members: each one's declaration with any body or value left
 * off, the JSDoc above it, and the body.
 */
function tsSource(text) {
  const out = [];
  let doc = null;
  let i = 0;
  const past = (from) => { // past the string or comment at `from`, or null
    const two = text.slice(from, from + 2);
    if (two === "//") { const end = text.indexOf("\n", from); return end < 0 ? text.length : end; }
    if (two === "/*") return text.indexOf("*/", from) + 2;
    if (!"'\"`".includes(text[from])) return null;
    let j = from + 1;
    while (text[j] !== text[from]) j += text[j] === "\\" ? 2 : 1;
    return j + 1;
  };
  while (i < text.length) {
    if (/\s/.test(text[i])) { i++; continue; }
    if (text.startsWith("/**", i)) { const end = text.indexOf("*/", i); doc = text.slice(i + 3, end); i = end + 2; continue; }
    if (text.startsWith("//", i) || text.startsWith("/*", i)) { i = past(i); continue; }
    const start = i;
    let depth = 0;
    let head = -1; // where the declaration ends
    let body = "";
    const isType = /^(export\s+)?type\b/.test(text.slice(i, i + 20)) || /^(import|export\s+(type\s+)?[{*])/.test(text.slice(i, i + 20));
    for (; i < text.length; i++) {
      const skip = past(i);
      if (skip !== null) { i = skip - 1; continue; }
      const c = text[i];
      if (c === "{" && depth === 0 && head < 0 && !isType && !/[:|]$/.test(text.slice(start, i).trimEnd())) {
        // The body of a function, class or interface, not an object type.
        head = i;
        const open = i;
        for (let d = 0; i < text.length; i++) {
          const s = past(i);
          if (s !== null) { i = s - 1; continue; }
          if (text[i] === "{") d++;
          else if (text[i] === "}" && --d === 0) break;
        }
        body = text.slice(open + 1, i);
        i++;
        break;
      }
      if ("([{".includes(c)) depth++;
      else if (")]}".includes(c)) depth--;
      else if (c === "=" && depth === 0 && head < 0 && !isType && text[i + 1] !== ">") head = i;
      else if (c === ";" && depth === 0) { if (head < 0) head = i; i++; break; }
    }
    out.push({ text: text.slice(start, head < 0 ? i : head).trim().replace(/\s*\n\s*/g, " ").replace(/\(\s+/g, "(").replace(/,\s*\)/g, ")"),
      full: text.slice(start, i).trim(), doc, body });
    doc = null;
  }
  return out;
}

function reactNative() {
  const sdk = "react-native";
  const dir = src("sdk", "react-native");
  const pkg = readJson(path.join(dir, "package.json"));
  const file = (name) => tsSource(read(path.join(dir, "src", name)));
  const KIND = /^(?:export\s+)?(class|interface|function|const|type)\s+([\w$]+)/;
  const make = (st, extra = []) => {
    const [, kind, name] = st.text.match(KIND);
    const d = jsDoc(st.doc);
    let signature = st.text;
    if (kind === "type") signature = st.full.replace(/;$/, "");
    if (kind === "const") {
      // const dna = (data: string): BioSequenceValue => ...
      const fn = st.full.match(/=\s*(\([^]*?\):\s*[\w<>[\]]+)\s*=>/);
      signature = fn ? `export function ${name}${fn[1]}` : st.full.replace(/;$/, "");
    }
    const members = [];
    if (kind === "class" || kind === "interface") {
      for (const m of [...extra, ...tsSource(st.body)]) {
        if (/^private\b/.test(m.text)) continue;
        const mname = m.text.replace(/^((static|async|readonly|get|set)\s+)+/, "").match(/^[\w$]+/)[0];
        const md = jsDoc(m.doc);
        members.push(item(sdk, { name: mname, qualified: `${name}.${mname}`, id: slug(`${name}-${mname}`), lang: "typescript",
          signature: m.text.replace(/\basync\s+/, ""), doc: md.blocks, params: md.params.map((p) => ({ name: p.name, text: p.text.trim() })) }));
      }
    }
    return item(sdk, { name, qualified: name, id: slug(`rn-${name}`), lang: "typescript", signature, doc: d.blocks, members });
  };
  const named = (list, name) => {
    const st = list.find((x) => x.text.match(KIND)?.[2] === name);
    if (!st) throw new Error(`react-native: no ${name} in the source`);
    return st;
  };
  const index = file("index.ts");
  const session = file("session.ts");
  const values = file("values.ts");
  const wire = file("wire.ts");
  // What apps import as BioLang is index.ts's class: create(), and all that
  // session.ts's class has. Its constructor is for tests.
  const base = named(session, "BioLang");
  const own = tsSource(named(index, "BioLang").body);
  const bioLang = make({ ...base, text: "export class BioLang", body: base.body.replace(/\/\*\*(?:(?!\*\/)[^])*\*\/\s*constructor\(/, "private constructor(") }, own);
  const exported = [...read(path.join(dir, "src", "index.ts")).matchAll(/export\s+(?:type\s+)?\{([^}]*)\}\s+from\s+'\.\/(session|wire)'/g)]
    .flatMap((m) => m[1].split(",").map((n) => ({ name: n.trim().replace(/^type\s+/, ""), from: m[2] }))).filter((n) => n.name);
  const LOW_LEVEL = ["INTERFACE_VERSION", "BioLangNative"];
  const from = (which) => exported.filter((n) => n.from === which && !LOW_LEVEL.includes(n.name)).map((n) => make(named(which === "wire" ? wire : session, n.name)));
  const sections = [
    { title: "Sessions", id: "sessions", intro: "Open a session with <code>await BioLang.create()</code>. It also has one method per builtin: see <a href=\"react-native-builtins.html\">React Native builtins</a>.",
      items: [bioLang, ...from("session")] },
    { title: "Functions of the package", id: "functions", items: index.filter((x) => /^export function/.test(x.text) || /^export async function/.test(x.text)).map((x) => make({ ...x, text: x.text.replace("async ", "") })) },
    { title: "Values", id: "values", items: values.filter((x) => KIND.test(x.text) && /^export/.test(x.text)).map((x) => make(x)) },
    { title: "The wire format", id: "wire", intro: "What the package itself uses to talk to the engine. Apps rarely need these.",
      items: [...LOW_LEVEL.map((n) => make(named(session, n))), ...from("wire")] },
  ];
  const gen = read(path.join(dir, "src", "builtins.g.ts"));
  const real = new Map([...gen.matchAll(/^  \["(\w+)", "(\w+)", \d+, -?\d+\],$/gm)].map((m) => [m[1], m[2]]));
  const rows = [];
  const camel = (n) => n.replace(/_([a-z0-9])/g, (_, ch) => ch.toUpperCase());
  for (const [, method, list] of gen.matchAll(/^  (\w+)\((.*)\): BioJsValue;$/gm)) {
    const name = real.get(method);
    if (!name) throw new Error(`react-native: ${method} is not in BUILTIN_METHODS`);
    const params = splitTop(list).map((p) => p.replace(/^\.\.\.(\w+)\??:.*$/, "...$1").replace(/^(\w+)(\?)?:.*$/, "$1$2"));
    rows.push({ name, call: `bl.${method}(${params.join(", ")})`, note: method === camel(name) ? undefined : `Named ${method} rather than ${camel(name)}.` });
  }
  if (rows.length !== real.size) throw new Error(`react-native: ${rows.length} methods declared, ${real.size} in BUILTIN_METHODS`);
  return {
    sdk, title: "React Native", guide: "react-native.html", lang: "typescript",
    sources: ["index.ts", "session.ts", "values.ts", "wire.ts", "builtins.g.ts"].map((n) => `sdk/react-native/src/${n}`),
    install: { lang: "bash", code: `npm install ${pkg.name}` },
    sections,
    builtins: rows,
    builtinsIntro: [
      "Each builtin is a method of a session in camelCase: <code>const bl = await BioLang.create()</code>, then <code>bl.gcContent(dna(\"ATGC\"))</code>, which is <code>bl.callValue(\"gc_content\", [dna(\"ATGC\")])</code>. A failed call throws a <code>BioLangError</code>.",
      "The methods run on the JavaScript thread. For long work use <code>callValueAsync</code>, which <code>interrupt()</code> can stop. <code>?</code> marks an optional parameter.",
    ],
  };
}

// ── C# ──────────────────────────────────────────────────────────────────────

/** Strips strings and comments from a line of C#, Dart or C, for counting braces. */
function code(line) {
  // Same length as the line, so positions in it are positions in the line.
  const blank = (m) => m[0] + " ".repeat(Math.max(0, m.length - 2)) + m[m.length - 1];
  return line
    .replace(/@?\$?"(?:\\.|[^"\\])*"/g, blank)
    .replace(/r?'(?:\\.|[^'\\])*'/g, blank)
    .replace(/\/\/.*$/, (m) => " ".repeat(m.length));
}

/** A constructor's head without its initializer list (") : a = b, ..."). */
function withoutInitializers(head) {
  const h = head.trim();
  let depth = 0;
  for (let i = 0; i < h.length; i++) {
    const ch = h[i];
    if ("([{".includes(ch)) depth++;
    else if (")]}".includes(ch)) depth--;
    else if (ch === ":" && depth === 0 && /\)\s*$/.test(h.slice(0, i)) && h[i + 1] !== ":") return h.slice(0, i).trim();
  }
  return h;
}

/** Net bracket depth of a line: ( [ { count up, ) ] } down. */
function depthOf(text) {
  return (text.match(/[([{]/g) || []).length - (text.match(/[)\]}]/g) || []).length;
}

/**
 * The name a Dart or C# member declares: the last identifier of a field or
 * getter, or the one before the parameter list of a method or constructor.
 */
function declaredName(head) {
  const operator = head.match(/\boperator\s*([^\s(]+)\s*\(/);
  if (operator) return `operator ${operator[1]}`;
  let h = withoutInitializers(head).replace(/\s+(async\*?|sync\*)$/, "");
  // Drop an initializer (= ... at the top level, not == or =>).
  let depth = 0;
  for (let i = 0; i < h.length; i++) {
    const ch = h[i];
    if ("([{<".includes(ch)) depth++;
    else if (")]}>".includes(ch)) depth--;
    else if (ch === "=" && depth === 0 && h[i + 1] !== "=" && h[i - 1] !== "=" && h[i + 1] !== ">" && !"!<>".includes(h[i - 1])) { h = h.slice(0, i).trim(); break; }
  }
  if (h.endsWith(")")) {
    let d = 0;
    for (let i = h.length - 1; i >= 0; i--) {
      if (h[i] === ")") d++;
      else if (h[i] === "(" && --d === 0) {
        const before = h.slice(0, i).trim();
        const op = before.match(/operator\s*(\S+)$/);
        if (op) return `operator ${op[1]}`;
        const m = before.match(/([\w$]+(?:\.[\w$]+)?)$/);
        return m ? m[1] : before;
      }
    }
  }
  const m = h.match(/([\w$]+)\s*$/);
  return m ? m[1] : h;
}

/**
 * Declarations with the comment block above each, from brace-structured
 * source (C#, Dart): { depth, text (to the body or end), doc, attrs }.
 * `docPrefix` is the doc comment marker.
 */
function braceDeclarations(source, docPrefix = "///") {
  const lines = source.split("\n");
  const out = [];
  let depth = 0;
  let doc = [];
  let attrs = [];
  let pending = null;
  let inExpression = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const t = line.trim();
    if (inExpression) {
      // The rest of an expression body (=> ...;) that ran onto more lines.
      if (/;\s*$/.test(code(line)) && depthOf(code(line)) <= 0) inExpression = false;
      depth += (code(line).match(/\{/g) || []).length - (code(line).match(/\}/g) || []).length;
      continue;
    }
    if (pending) {
      pending.text += " " + t;
    } else if (t.startsWith(docPrefix)) {
      doc.push(t.slice(docPrefix.length).replace(/^ /, ""));
      continue;
    } else if (/^\/\/|^\/\*|^\*/.test(t)) {
      continue;
    } else if (/^\[.*\]$|^@\w+/.test(t) && !/^@\w+\s+\w/.test(t.replace(/^@override\s*$/, ""))) {
      attrs.push(t);
      depth += (code(line).match(/[{(]/g) || []).length - (code(line).match(/[})]/g) || []).length;
      continue;
    } else if (t && depth <= 1 && !/^[})\];,]/.test(t) && !/^(using|import|export|part|library|namespace)\b/.test(t) && !/^#/.test(t)) {
      pending = { depth, text: t, doc: doc.join("\n"), attrs, line: i + 1 };
    }
    if (!t) { doc = []; attrs = []; }
    const c = code(line);
    // A declaration ends where its body opens, at its expression body, or at ;.
    if (pending) {
      const stripped = code(pending.text);
      let paren = 0;
      let end = -1;
      for (let k = 0; k < stripped.length; k++) {
        const ch = stripped[k];
        if (ch === "(" || ch === "[") paren++;
        else if (ch === ")" || ch === "]") paren--;
        else if (paren <= 0 && (ch === "{" || ch === ";" || (ch === "=" && stripped[k + 1] === ">"))) { end = k; break; }
      }
      if (end >= 0) {
        pending.head = pending.text.slice(0, end).trim();
        // A property's accessors ({ get; }), or an expression-bodied one (=> ...).
        const accessors = pending.text.slice(end).match(/^\{\s*((?:(?:get|set|init);\s*)+)\}/);
        if (accessors) pending.head += ` { ${accessors[1].trim().replace(/\s+/g, " ")} }`;
        else if (stripped[end] === "=" && !/\)\s*$/.test(pending.head) && /^(public|internal|protected|private)\b/.test(pending.head)) pending.head += " { get; }";
        if (stripped[end] === "=" && !/;\s*$/.test(stripped)) inExpression = true;
        out.push(pending);
        pending = null;
        doc = [];
        attrs = [];
      }
    }
    depth += (c.match(/\{/g) || []).length - (c.match(/\}/g) || []).length;
  }
  return out;
}

function csDoc(xml) {
  const tag = (name) => {
    const m = xml.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`));
    return m ? m[1] : "";
  };
  const text = (s) => s
    .replace(/<see cref="(?:[A-Z]:)?([^"]+)"\s*\/>/g, "`$1`")
    .replace(/<paramref name="([^"]+)"\s*\/>/g, "`$1`")
    .replace(/<c>([\s\S]*?)<\/c>/g, "`$1`")
    .replace(/<para>|<\/para>/g, "\n\n")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  const params = [...xml.matchAll(/<param name="([^"]+)">([\s\S]*?)<\/param>/g)].map((m) => ({ name: m[1], text: text(m[2]).trim() }));
  const throws = [...xml.matchAll(/<exception cref="(?:T:)?([^"]+)">([\s\S]*?)<\/exception>/g)].map((m) => ({ type: m[1], text: text(m[2]).trim() }));
  const codeBlocks = (s) => {
    const parts = s.split(/<code>([\s\S]*?)<\/code>/);
    const out = [];
    parts.forEach((p, i) => {
      if (i % 2) out.push({ type: "code", lang: "csharp", text: dedent(p.replace(/^\n|\n\s*$/g, "").split("\n")).join("\n") });
      else out.push(...blocks(text(p), { codeIndent: /^\0/, fence: false }));
    });
    return out;
  };
  return {
    blocks: [...codeBlocks(tag("summary")), ...codeBlocks(tag("remarks")), ...codeBlocks(tag("example"))],
    params, throws, returns: text(tag("returns")).trim(),
  };
}

/** "class A(x) : Base(x.y)" as "class A(x) : Base": the base's arguments are not API. */
function baseWithoutArguments(head) {
  const colon = head.search(/\)\s*:\s*\w/);
  if (colon < 0) return head;
  const after = head.slice(colon + 1);
  const base = after.match(/^\s*:\s*([\w.<>]+)\s*\(/);
  return base ? head.slice(0, colon + 1) + ` : ${base[1]}` : head;
}

function dotnet() {
  const sdk = "dotnet";
  const dir = src("sdk", "dotnet", "BioLang");
  const csproj = read(path.join(dir, "BioLang.csproj"));
  const packageId = csproj.match(/<PackageId>([^<]+)<\/PackageId>/)[1];
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".cs") && !f.endsWith(".g.cs")).sort();
  const types = new Map();
  const order = [];
  for (const file of files) {
    const decls = braceDeclarations(read(path.join(dir, file)));
    const stack = [];
    for (const d of decls) {
      const typeMatch = d.head.match(/^((?:public|internal|private|protected|static|sealed|abstract|partial|readonly|record|file)\s+)*(class|record|struct|interface|enum)\s+(\w+)/);
      while (stack.length && stack[stack.length - 1].depth >= d.depth) stack.pop();
      if (typeMatch) {
        const isPublic = /^public\b/.test(d.head) && stack.every((s) => s.public);
        const entry = { depth: d.depth, name: typeMatch[3], public: isPublic };
        stack.push(entry);
        if (!isPublic) continue;
        let t = types.get(entry.name);
        if (!t) {
          t = { name: entry.name, decl: baseWithoutArguments(d.head), doc: d.doc, members: [], file };
          types.set(entry.name, t);
          order.push(entry.name);
        } else if (!t.doc && d.doc) { t.doc = d.doc; t.decl = d.head; }
        continue;
      }
      // Something else at the top level (a function): what is inside it is not API.
      if (d.depth === 0) { stack.push({ depth: 0, name: null, public: false }); continue; }
      const owner = stack[stack.length - 1];
      if (!owner || !owner.public || owner.depth !== d.depth - 1) continue;
      if (!/^public\b/.test(d.head)) continue;
      if (/\boverride\b/.test(d.head)) continue;
      types.get(owner.name).members.push({ head: d.head, doc: d.doc });
    }
  }
  const csItem = (qualified, id, signature, docXml, extra = {}) => {
    const d = csDoc(docXml || "");
    return item(sdk, { name: extra.name || qualified, qualified, id, lang: "csharp", signature, doc: d.blocks, params: d.params,
      returns: d.returns, throws: d.throws, ...extra });
  };
  const memberName = declaredName;
  const items = order.map((name) => {
    const t = types.get(name);
    const it = csItem(`BioLang.${name}`, slug(name), t.decl, t.doc, { name });
    // A positional record's parameters are its properties.
    const positional = t.decl.match(/^public\s+(?:sealed\s+)?record\s+\w+\((.*)\)/);
    if (positional) {
      for (const p of positional[1].split(",").map((s) => s.trim())) {
        const [type, prop] = [p.slice(0, p.lastIndexOf(" ")), p.slice(p.lastIndexOf(" ") + 1)];
        const d = csDoc(t.doc).params.find((x) => x.name === prop);
        it.members.push(item(sdk, { name: prop, qualified: `BioLang.${name}.${prop}`, id: slug(`${name}-${prop}`), lang: "csharp",
          signature: `public ${type} ${prop} { get; }`, doc: d ? [{ type: "p", text: d.text }] : [] }));
      }
    }
    const counts = new Map();
    for (const m of t.members) {
      const mname = memberName(m.head);
      const n = (counts.get(mname) || 0) + 1;
      counts.set(mname, n);
      // "async" is how a method is written, not part of what it offers.
      const signature = m.head.replace(/\s+/g, " ").replace(/\basync\s+/, "");
      it.members.push(csItem(`BioLang.${name}.${mname}`, slug(`${name}-${mname}${n > 1 ? `-${n}` : ""}`), signature, m.doc,
        { name: mname === name ? `${name}()` : mname }));
    }
    return it;
  });
  const byName = new Map(items.map((i) => [i.name, i]));
  const sections = [
    { title: "Sessions", id: "sessions", items: ["Session"].filter((n) => byName.has(n)).map((n) => byName.get(n)) },
    { title: "Results and errors", id: "results", items: ["Result", "BioLangException"].filter((n) => byName.has(n)).map((n) => byName.get(n)) },
    { title: "Values", id: "values", intro: "What the builtin methods typed to return a sequence or a table give back.",
      items: ["Dna", "Rna", "Protein", "Table"].filter((n) => byName.has(n)).map((n) => byName.get(n)) },
    { title: "Wire values", id: "wire-values", items: ["Wire"].filter((n) => byName.has(n)).map((n) => byName.get(n)) },
  ];
  const placed = new Set(sections.flatMap((s) => s.items.map((i) => i.name)));
  const others = items.filter((i) => !placed.has(i.name));
  if (others.length) sections.push({ title: "Other types", id: "other", items: others });

  const gen = read(path.join(dir, "Builtins.g.cs"));
  const header = gen.match(/^\/\/ <auto-generated>\n([\s\S]*?)\/\/ <\/auto-generated>/m)[1].replace(/^\/\/ ?/gm, "");
  const rows = [];
  // A method returns JsonNode? (the value as Call gives it) or, where the
  // builtin has one type, that type through ReturnType.
  for (const m of gen.matchAll(/^ {4}public (\S+(?: \S+)*?) (\w+)\(([^)]*)\) =>\s*(?:ReturnType\.\w+\(\s*"[^"]+",\s*)?Invoke(?:Builtin|Variadic)\("([^"]+)"/gm)) {
    const params = m[3].split(",").map((p) => p.trim()).filter(Boolean).map((p) => {
      const pm = p.match(/^(params\s+)?\S+\s+(\w+)(\s*=\s*null)?$/);
      return pm[1] ? `params ${pm[2]}` : pm[3] ? `${pm[2]} = null` : pm[2];
    });
    rows.push({ name: m[4], call: `session.${m[2]}(${params.join(", ")})`, method: m[2], returns: m[1], typed: m[1] !== "JsonNode?" });
  }
  for (const row of rows) {
    const plain = row.name.split("_").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join("");
    if (row.method !== plain) row.note = `Named ${row.method} rather than ${plain}; see how the names are made.`;
  }
  return {
    sdk, title: ".NET", guide: "dotnet.html", lang: "csharp",
    sources: [...files.map((f) => `sdk/dotnet/BioLang/${f}`), "sdk/dotnet/BioLang/Builtins.g.cs", "sdk/dotnet/BioLang/BioLang.csproj"],
    install: { lang: "bash", code: `dotnet add package ${packageId}` },
    sections,
    builtins: rows,
    builtinsIntro: [
      `Every builtin is a method of <code>Session</code>, from <code>Builtins.g.cs</code>. Where the builtin's metadata and signature agree on one type, ${nf(rows.filter((r) => r.typed).length)} of the ${nf(rows.length)}, the method returns that type (<code>double</code>, <code>long</code>, <code>bool</code>, <code>string</code>, <code>Dna</code>, <code>Table</code>...) and throws <code>BioLangException</code> of kind <code>ReturnTypeError</code> for a value of another type; the rest return the value as a <code>JsonNode?</code> in the wire format. A failed call throws <code>BioLangException</code>. Every parameter is a <code>JsonNode?</code>; <code>= null</code> marks an optional one.`,
    ],
    namingRules: header.trim(),
  };
}

// ── Go ──────────────────────────────────────────────────────────────────────

/** [Name] doc links as `Name`, outside code spans and code lines. */
function docLinks(text, pattern) {
  return text.split("\n").map((line) => (/^(\t| {4})/.test(line) ? line
    : line.split(/(`[^`]*`)/).map((part, i) => (i % 2 ? part : part.replace(pattern, (m, pre, name) => `${pre}\`${name}\``))).join(""))).join("\n");
}

function goDoc(text) {
  return blocks(docLinks(text, /(^|[^\w])\[([A-Za-z_][\w.]*)\](?!\()/g), { codeIndent: /^(\t| {2,})/, fence: false, lang: "go" });
}

function go() {
  const sdk = "go";
  const dir = src("sdk", "go");
  const mod = read(path.join(dir, "go.mod")).match(/^module\s+(\S+)/m)[1];
  let json;
  try {
    json = JSON.parse(execFileSync("go", ["run", path.join(repo, "scripts", "sdk-api", "godoc.go"), dir],
      { encoding: "utf8", cwd: path.join(repo, "scripts", "sdk-api"), stdio: ["ignore", "pipe", "pipe"]}));
  } catch (error) {
    throw new Error(`Go is needed to read the Go SDK (go run scripts/sdk-api/godoc.go): ${error.stderr || error.message}`);
  }
  const GEN = "builtins_gen.go";
  const fn = (f, owner) => item(sdk, { name: f.name, qualified: owner ? `${owner}.${f.name}` : f.name, id: slug(owner ? `${owner}-${f.name}` : f.name),
    lang: "go", signature: f.decl, doc: goDoc(f.doc) });
  const typeItem = (t) => {
    const members = [...(t.funcs || []).map((f) => fn(f, null)), ...(t.methods || []).filter((m) => m.file !== GEN).map((m) => fn(m, t.name))];
    // Exported struct fields: documented by a comment in the struct.
    return item(sdk, { name: t.name, qualified: t.name, id: slug(t.name), lang: "go", signature: t.decl, doc: goDoc(t.doc), members });
  };
  const types = new Map(json.types.map((t) => [t.name, t]));
  const take = (...names) => names.filter((n) => types.has(n)).map((n) => { const t = types.get(n); types.delete(n); return typeItem(t); });
  const sections = [
    { title: "Loading the library", id: "loading", items: [...json.consts.map((c) => item(sdk, { name: c.name, qualified: c.name, id: slug(c.name), lang: "go", signature: c.decl, doc: goDoc(c.doc) })), ...take("Library")] },
    { title: "Sessions", id: "sessions", items: take("Session") },
    { title: "Values", id: "values", items: take("DNA", "RNA", "Protein", "Set", "Tuple", "Table", "Matrix", "Opaque") },
    { title: "Errors", id: "errors", items: take("Error") },
  ];
  const rest = [...types.values()].map(typeItem);
  if (rest.length || json.funcs.length || json.vars.length) {
    sections.push({ title: "Other", id: "other", items: [...json.funcs.map((f) => fn(f, null)), ...json.vars.map((v) => item(sdk, { name: v.name, qualified: v.name, id: slug(v.name), lang: "go", signature: v.decl, doc: goDoc(v.doc) })), ...rest] });
  }
  const gen = read(path.join(dir, GEN));
  const header = gen.match(/^\/\/ Regenerate with:[^\n]*\n((?:\/\/.*\n)+)/m);
  const rows = [];
  // A method returns (any, error), the value as Call gives it, or, where the
  // builtin has one type, (that type, error) through a converter (asStr...).
  for (const m of gen.matchAll(/^func \(s \*Session\) (\w+)\(([^)]*)\) \(([^()]+), error\) \{\s*return (?:\w+\("[^"]+"\)\()?s\.Call\("([^"]+)"/gm)) {
    const params = m[2].split(",").map((p) => p.trim()).filter(Boolean).map((p) => {
      const [name, type] = p.split(/\s+/);
      return type && type.startsWith("...") ? `${name}...` : name;
    });
    rows.push({ name: m[4], call: `s.${m[1]}(${params.join(", ")})`, method: m[1], returns: `(${m[3]}, error)`, typed: m[3] !== "any" });
  }
  for (const row of rows) {
    const plain = row.name.split("_").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join("");
    if (row.method !== plain) row.note = `Named ${row.method} rather than ${plain}; see how the names are made.`;
  }
  return {
    sdk, title: "Go", guide: "go.html", lang: "go",
    sources: ["sdk/go/biolang.go", "sdk/go/values.go", "sdk/go/native.go", "sdk/go/returns.go", "sdk/go/builtins_gen.go", "sdk/go/go.mod"].filter((f) => fs.existsSync(src(...f.split("/")))),
    install: { lang: "bash", code: `go get ${mod}` },
    registry: `The same documentation is on <a href="https://pkg.go.dev/${esc(mod)}">pkg.go.dev</a>.`,
    packageDoc: { title: "The package comment", blocks: goDoc(json.doc) },
    sections,
    builtins: rows,
    builtinsIntro: [
      `Every builtin is a method of <code>*Session</code>, from <code>builtins_gen.go</code>. Where the builtin's metadata and signature agree on one type, ${nf(rows.filter((r) => r.typed).length)} of the ${nf(rows.length)}, the method returns that type (<code>float64</code>, <code>int64</code>, <code>bool</code>, <code>string</code>, <code>DNA</code>, <code>Table</code>...), and a value of another type is an <code>*Error</code> of kind <code>ReturnTypeError</code>; the rest return <code>(any, error)</code>, the value as a Go value. A failed call is an <code>*Error</code>. Optional parameters, and the rest of a builtin that takes any number, are a final <code>...any</code>.`,
    ],
    namingRules: header ? header[1].replace(/^\/\/ ?/gm, "").trim() : "",
  };
}

// ── Dart ────────────────────────────────────────────────────────────────────

function dartDoc(text) {
  // Fenced examples keep their brackets: only prose outside ``` is linked.
  const parts = text.split(/(```[\s\S]*?```)/);
  const linked = parts.map((part, i) => (i % 2 ? part : docLinks(part, /(^|[^\w])\[([A-Za-z_][\w.]*)\](?!\()/g))).join("");
  return blocks(linked, { codeIndent: /^ {4}/, fence: true, lang: "dart" });
}

function dart() {
  const sdk = "dart";
  const dir = src("sdk", "dart");
  const pubspec = read(path.join(dir, "pubspec.yaml"));
  const pkgName = pubspec.match(/^name:\s*(\S+)/m)[1];
  const lib = read(path.join(dir, "lib", "biolang.dart"));
  const libDoc = lib.split("\n").filter((l) => l.startsWith("///")).map((l) => l.replace(/^\/\/\/ ?/, "")).join("\n");
  // What the library exports: `show` lists, or everything public in a file.
  const exportsOf = [...lib.matchAll(/^export '([^']+)'(?: show ([^;]+))?;/gm)].map((m) => ({ file: m[1], show: m[2] ? m[2].split(",").map((s) => s.trim()) : null }));
  const types = new Map();
  for (const ex of exportsOf) {
    const source = read(path.join(dir, "lib", ex.file));
    const decls = braceDeclarations(source);
    const stack = [];
    for (const d of decls) {
      while (stack.length && stack[stack.length - 1].depth >= d.depth) stack.pop();
      const tm = d.head.match(/^(?:(?:abstract|final|base|sealed|interface|mixin)\s+)*(class|extension|mixin|enum)\s+(\w+)/);
      if (tm) {
        stack.push({ depth: d.depth, name: tm[2] });
        if (tm[2].startsWith("_")) continue;
        if (ex.show && !ex.show.includes(tm[2])) continue;
        types.set(tm[2], { name: tm[2], decl: d.head, doc: d.doc, members: [], file: ex.file, kind: tm[1] });
        continue;
      }
      if (d.depth === 0) { stack.push({ depth: 0, name: null }); continue; }
      const owner = stack[stack.length - 1];
      if (!owner || !owner.name || owner.depth !== d.depth - 1) continue;
      const t = types.get(owner.name);
      if (!t || t.kind === "extension") continue;
      if (d.attrs.some((a) => a.startsWith("@override"))) continue;
      const head = d.head.replace(/^@override\s+/, "");
      // The member's name: a constructor (Name or Name.named), an operator,
      // a getter, or the identifier before ( or before ; / =.
      const name = declaredName(head);
      const bare = name.replace(/^.*\./, "");
      if (bare.startsWith("_") || name.startsWith("_")) continue;
      t.members.push({ name: name === owner.name ? `${name}()` : name, head: withoutInitializers(head).replace(/\s+(async\*?|sync\*)$/, "").replace(/\s+/g, " ").replace(/\(\s+/g, "(").replace(/,\s*\)/g, ")"), doc: d.doc });
    }
  }
  const typeItem = (t) => item(sdk, { name: t.name, qualified: t.name, id: slug(t.name), lang: "dart", signature: t.decl,
    doc: dartDoc(t.doc), members: t.members.map((m) => item(sdk, { name: m.name, qualified: `${t.name}.${m.name}`, id: slug(`${t.name}-${m.name}`),
      lang: "dart", signature: m.head, doc: dartDoc(m.doc) })) });
  const take = (...names) => names.filter((n) => types.has(n)).map((n) => { const t = types.get(n); types.delete(n); return typeItem(t); });
  // Dna, Rna and Protein extend a private class; its public members are theirs.
  const values = read(path.join(dir, "lib", "src", "values.dart"));
  const baseDecls = braceDeclarations(values);
  const baseStart = baseDecls.findIndex((d) => /class _Sequence\b/.test(d.head));
  const baseMembers = [];
  if (baseStart >= 0) {
    for (const d of baseDecls.slice(baseStart + 1)) {
      if (d.depth === 0) break;
      if (d.depth !== 1 || d.attrs.some((a) => a.startsWith("@override"))) continue;
      const head = d.head.replace(/\s+/g, " ");
      const nm = declaredName(head);
      if (!nm || nm.startsWith("_")) continue;
      baseMembers.push({ name: nm, head, doc: d.doc });
    }
  }
  const seq = take("Dna", "Rna", "Protein");
  if (baseMembers.length) {
    seq.push(item(sdk, { name: "What Dna, Rna and Protein share", qualified: "_Sequence", id: "sequence", lang: "dart",
      signature: "abstract class _Sequence  // private base of Dna, Rna and Protein", doc: [], noGap: true,
      members: baseMembers.map((m) => item(sdk, { name: m.name, qualified: `Dna.${m.name}`, id: slug(`sequence-${m.name}`), lang: "dart", signature: m.head, doc: dartDoc(m.doc) })) }));
  }
  const extension = types.get("SessionBuiltins");
  const sections = [
    { title: "Loading the library", id: "loading", items: take("BioLang") },
    { title: "Sessions", id: "sessions", items: take("Session") },
  ];
  if (extension) {
    types.delete("SessionBuiltins");
    sections[1].items.push(item(sdk, { name: "SessionBuiltins", qualified: "SessionBuiltins", id: "sessionbuiltins", lang: "dart",
      signature: extension.decl, doc: dartDoc(extension.doc),
      members: [] }));
  }
  sections.push({ title: "Values", id: "values", items: [...seq, ...take("BlTuple", "BlTable", "Matrix", "Opaque")] });
  sections.push({ title: "The wire format", id: "wire-format", items: take("Wire") });
  sections.push({ title: "Errors", id: "errors", items: take("BioLangException") });
  if (types.size) sections.push({ title: "Other", id: "other", items: [...types.values()].map(typeItem) });

  const gen = read(path.join(dir, "lib", "src", "builtins.g.dart"));
  const header = gen.match(/^\/\/ Regenerate with:[^\n]*\n((?:\/\/.*\n)+)/m);
  const rows = [];
  // A method returns Object?, the value as call gives it, or, where the
  // builtin has one type, that type through a converter (_str, _float...).
  for (const m of gen.matchAll(/^ {2}([A-Za-z][\w<>?, ]*?) (\w+)\(([^)]*)\)\s*=>\s*_\w+\(\s*this,\s*'([^']+)'/gm)) {
    // Required parameters, then optional positional ones in [ ]; a long
    // list is formatted over several lines, with trailing commas.
    const names = (list) => splitTop(list.replace(/\s+/g, " ")).map((p) => p.replace(/\s*=.*$/, "").trim().split(/\s+/).pop()).filter(Boolean);
    const open = m[3].indexOf("[");
    const params = names(open < 0 ? m[3] : m[3].slice(0, open));
    const optional = open < 0 ? [] : names(m[3].slice(open + 1, m[3].lastIndexOf("]")));
    const shown = [...params];
    if (optional.length) shown.push(`[${optional.join(", ")}]`);
    rows.push({ name: m[4], call: `session.${m[2]}(${shown.join(", ")})`, method: m[2], returns: m[1], typed: m[1] !== "Object?" });
  }
  for (const row of rows) {
    const plain = row.name.replace(/_([a-z0-9])/g, (_, c) => c.toUpperCase());
    if (row.method !== plain) row.note = `Named ${row.method} rather than ${plain}; see how the names are made.`;
  }
  return {
    sdk, title: "Dart and Flutter", short: "Dart", guide: "dart.html", lang: "dart",
    sources: ["sdk/dart/lib/biolang.dart", "sdk/dart/lib/src/session.dart", "sdk/dart/lib/src/values.dart", "sdk/dart/lib/src/builtins.g.dart", "sdk/dart/pubspec.yaml"],
    install: { lang: "bash", code: `dart pub add ${pkgName}` },
    registry: "pub.dev has the <a href=\"https://pub.dev/documentation/biolang/latest/\">API documentation</a> <code>dart doc</code> makes from the same comments.",
    packageDoc: { title: "The library comment", blocks: dartDoc(libDoc) },
    sections,
    builtins: rows,
    builtinsIntro: [
      `Every builtin is a method of <code>Session</code>, through the <code>SessionBuiltins</code> extension in <code>builtins.g.dart</code>. Where the builtin's metadata and signature agree on one type, ${nf(rows.filter((r) => r.typed).length)} of the ${nf(rows.length)}, the method returns that type (<code>double</code>, <code>int</code>, <code>bool</code>, <code>String</code>, <code>Dna</code>, <code>BlTable</code>...) and throws a <code>BioLangException</code> of kind <code>ReturnTypeError</code> for a value of another type; the rest return the value as a Dart value (<code>Object?</code>). A failed call throws <code>BioLangException</code>. Optional parameters are optional positional ones, in <code>[ ]</code>.`,
    ],
    namingRules: header ? header[1].replace(/^\/\/ ?/gm, "").trim() : "",
  };
}

// ── C ───────────────────────────────────────────────────────────────────────

function c() {
  const sdk = "c";
  const header = read(src("crates", "bl-ffi", "include", "biolang.h"));
  const lead = header.match(/^\/\*\n([\s\S]*?)\*\//)[1].split("\n").map((l) => l.replace(/^ \* ?| \*$/, "")).join("\n");
  const items = [];
  const re = /\/\*((?:(?!\*\/)[\s\S])*)\*\/\s*\n((?:typedef\s+)?[a-z_][\w\s*]*?\(?\*?\s*\w+\)?\s*\([^;]*\);)/g;
  for (const m of header.matchAll(re)) {
    const doc = m[1].split("\n").map((l) => l.replace(/^\s*\* ?/, "")).join("\n").trim();
    const decl = m[2].replace(/\s+/g, " ");
    const name = (decl.match(/\(\*\s*(\w+)\)/) || decl.match(/(\w+)\s*\(/))[1];
    items.push(item(sdk, { name, qualified: name, id: slug(name), lang: "c", signature: decl,
      doc: blocks(doc, { codeIndent: /^ {2,}/, fence: false, lang: "json" }) }));
  }
  const pick = (...names) => names.map((n) => items.find((i) => i.name === n)).filter(Boolean);
  const sections = [
    { title: "Version", id: "version", items: pick("bl_version", "bl_interface_version") },
    { title: "Sessions", id: "sessions", items: pick("bl_session_open", "bl_session_close", "bl_output_fn", "bl_session_set_output", "bl_session_interrupt") },
    { title: "Running code, calls and variables", id: "calls", items: pick("bl_eval", "bl_call", "bl_get", "bl_set") },
    { title: "Memory", id: "memory", items: pick("bl_string_free") },
  ];
  const placed = new Set(sections.flatMap((s) => s.items.map((i) => i.name)));
  const rest = items.filter((i) => !placed.has(i.name));
  if (rest.length) sections.push({ title: "Other", id: "other", items: rest });
  const rows = BUILTINS.map((b) => ({ name: b.name, call: `bl_call(session, "${b.name}", args_json)` }));
  return {
    sdk, title: "C", guide: "c.html", lang: "c", heading: "C interface",
    sources: ["crates/bl-ffi/include/biolang.h"],
    install: { lang: "text", code: "biolang-c-<platform>.tar.gz (.zip for Windows) from the GitHub release: include/biolang.h and lib/" },
    installNote: "The library and header come with each GitHub release; the <a href=\"c.html\">C interface guide</a> says which file is for which platform.",
    packageDoc: { title: "The header's opening comment", blocks: blocks(lead, { codeIndent: /^ {2,}/, fence: false, lang: "json" }) },
    sections,
    builtins: rows,
    builtinsIntro: [
      "The C interface has no function per builtin: <code>bl_call</code> calls any of them by name, with its arguments as a JSON array of wire values in <code>args_json</code>, and returns a result string to free with <code>bl_string_free</code>. The Go, .NET and Dart SDKs are built on it and add a method per builtin.",
    ],
  };
}

// ── Pages ───────────────────────────────────────────────────────────────────

const SDK_ORDER = ["python", "r", "javascript", "react-native", "dotnet", "go", "dart", "c"];

function frame({ title, description, active, crumbs, body, script = "" }) {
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
</head>
<body class="bg-slate-950 text-slate-300">
  <!-- Generated by scripts/generate-sdk-api.mjs from the BioLang source; do not edit. -->
  <div data-component="header" data-base-path="../.."></div>
  <div class="flex max-w-[90rem] mx-auto">
    <div data-component="nav" data-base-path="../.." data-active="${active}"></div>
    <main class="flex-1 min-w-0 px-6 lg:px-10 py-10">
      <nav class="mb-6 text-sm text-slate-500">
        <a href="../../index.html" class="hover:text-violet-400">Home</a><span class="mx-2">/</span>
        <a href="index.html" class="hover:text-violet-400">Tools</a><span class="mx-2">/</span>
        <a href="sdks.html" class="hover:text-violet-400">Other languages</a><span class="mx-2">/</span>
${crumbs.map((c) => (c.href ? `        <a href="${c.href}" class="hover:text-violet-400">${esc(c.label)}</a><span class="mx-2">/</span>` : `        <span class="text-slate-300">${esc(c.label)}</span>`)).join("\n")}
      </nav>
      <article class="prose prose-invert max-w-none">
${body}
      </article>
    </main>
  </div>
  <div data-component="footer" data-base-path="../.."></div>
  <script src="../../js/main.js"></script>
  <script src="../../js/copy-code.js"></script>
${script}</body>
</html>
`;
}

const guideName = (s) => (s.sdk === "c" ? "C interface" : `${s.short || s.title} SDK`);
const sourceLink = (file) => `<a href="https://github.com/oriclabs/biolang/blob/main/${file}"><code>${esc(file)}</code></a>`;

function renderItem(s, it, level) {
  const inl = s.inline || inline;
  const h = level === 3 ? "h3" : "h4";
  const parts = [`<section id="${it.id}">`, `<${h}><code>${esc(it.name)}</code></${h}>`];
  parts.push(`<pre><code class="language-${it.lang}">${esc(it.signature)}</code></pre>`);
  if (it.doc.length) parts.push(renderBlocks(it.doc, inl));
  else parts.push(`<p class="text-slate-500"><em>(no description in the source)</em></p>`);
  if (it.params.length) {
    parts.push(`<p><strong>Parameters</strong></p>\n<ul>\n${it.params.map((p) => `<li><code>${esc(p.name)}</code>${p.text ? `: ${inl(p.text)}` : ""}</li>`).join("\n")}\n</ul>`);
  }
  if (it.returns) parts.push(`<p><strong>Returns</strong>: ${inl(it.returns)}</p>`);
  if (it.throws.length) parts.push(`<p><strong>Throws</strong></p>\n<ul>\n${it.throws.map((t) => `<li><code>${esc(t.type)}</code>: ${inl(t.text)}</li>`).join("\n")}\n</ul>`);
  if (it.example) parts.push(`<p><strong>Example</strong></p>\n<pre><code class="language-${it.example.lang}">${esc(it.example.code)}</code></pre>`);
  for (const m of it.members) parts.push(renderItem(s, m, 4));
  parts.push("</section>");
  return parts.join("\n");
}

function countItems(s) {
  let n = 0;
  const walk = (it) => { if (!it.noGap) n++; it.members.forEach(walk); };
  s.sections.forEach((sec) => sec.items.forEach(walk));
  return n;
}

function apiPage(s) {
  const name = guideName(s);
  const ids = new Set(["install", "entry-points", "overview", "contents", ...s.sections.map((x) => x.id)]);
  const walkIds = (it) => {
    if (ids.has(it.id)) throw new Error(`${s.sdk}: two sections would have the id ${it.id}`);
    ids.add(it.id);
    it.members.forEach(walkIds);
  };
  s.sections.forEach((sec) => sec.items.forEach(walkIds));
  const total = countItems(s);
  const body = [];
  body.push(`<h1>${esc(s.short || s.title)} API reference</h1>`);
  body.push(`<p>
  ${s.sdk === "c" ? "Every function and type in <code>biolang.h</code>" : `Every public name of the ${esc(name)} other than its builtins`}, with the description its source gives it.
  This page is generated from the BioLang ${esc(VERSION)} source (${s.sources.map(sourceLink).join(", ")}),
  so it changes when the code does. A name the source leaves undescribed says so.
</p>
<p>
  The builtins are on their own page: <a href="${s.sdk}-builtins.html">${esc(s.short || s.title)} builtins</a>.
  For how to use the ${s.sdk === "c" ? "interface" : "SDK"}, with examples, see the <a href="${s.guide}">${esc(name)}</a> guide.
</p>`);
  body.push(`<h2 id="install">Installing</h2>`);
  body.push(`<pre><code class="language-${s.install.lang}">${esc(s.install.code)}</code></pre>`);
  if (s.installNote) body.push(`<p>${s.installNote}</p>`);
  if (s.registry) body.push(`<p>${s.registry}</p>`);
  if (s.entryPoints) {
    body.push(`<h2 id="entry-points">Entry points</h2>\n<p>From <code>package.json</code>'s <code>exports</code>:</p>`);
    body.push(`<div class="not-prose overflow-x-auto"><table class="w-full text-sm border-collapse">
<thead><tr class="border-b border-slate-800 text-left"><th class="py-2 pr-4 font-semibold text-white">Import</th><th class="py-2 font-semibold text-white">Types from</th></tr></thead>
<tbody class="align-top">
${s.entryPoints.map((e) => `<tr class="border-b border-slate-900"><td class="py-2 pr-4"><code>${esc(e.key)}</code></td><td class="py-2"><code>${esc(e.types)}</code>${e.note ? ` <a href="#somer">${esc(e.note)}</a>` : ""}</td></tr>`).join("\n")}
</tbody></table></div>`);
  }
  if (s.packageDoc && s.packageDoc.blocks.length) {
    body.push(`<h2 id="overview">Overview</h2>\n<p class="text-slate-500">${esc(s.packageDoc.title)}:</p>`);
    body.push(renderBlocks(s.packageDoc.blocks, s.packageDoc.inline || s.inline || inline));
  }
  body.push(`<h2 id="contents">Contents</h2>\n<ul>`);
  for (const sec of s.sections) {
    if (!sec.items.length) continue;
    body.push(`<li><a href="#${sec.id}">${esc(sec.title)}</a>: ${sec.items.map((i) => `<a href="#${i.id}"><code>${esc(i.name)}</code></a>`).join(", ")}</li>`);
  }
  body.push(`</ul>\n<p>${nf(total)} names in all.</p>`);
  for (const sec of s.sections) {
    if (!sec.items.length) continue;
    body.push(`<h2 id="${sec.id}">${esc(sec.title)}</h2>`);
    if (sec.module && sec.module !== "biolang") body.push(`<p>From <code>${esc(sec.module)}</code>.${sec.intro ? " " + sec.intro : ""}</p>`);
    else if (sec.intro) body.push(`<p>${sec.intro}</p>`);
    if (sec.blocks && sec.blocks.length) body.push(`<blockquote>\n${renderBlocks(sec.blocks, s.inline || inline)}\n</blockquote>`);
    for (const it of sec.items) body.push(renderItem(s, it, 3));
  }
  return frame({
    title: `${s.short || s.title} API reference`,
    description: `Every public type, function and method of BioLang's ${name}, generated from its source.`,
    active: `tools/${s.sdk}-api`,
    crumbs: [{ label: name, href: s.guide }, { label: "API reference" }],
    body: body.join("\n"),
  });
}

const FILTER_SCRIPT = `  <script>
    // Narrows the builtin tables to rows that contain the text typed.
    (function () {
      var box = document.getElementById("builtin-filter");
      var count = document.getElementById("builtin-count");
      var rows = Array.prototype.slice.call(document.querySelectorAll("tr[data-builtin]"));
      var groups = Array.prototype.slice.call(document.querySelectorAll("section[data-category]"));
      var total = rows.length;
      document.getElementById("builtin-filter-form").hidden = false;
      box.addEventListener("input", function () {
        var q = box.value.trim().toLowerCase();
        var shown = 0;
        rows.forEach(function (row) {
          var hit = !q || row.textContent.toLowerCase().indexOf(q) >= 0;
          row.hidden = !hit;
          if (hit) shown++;
        });
        groups.forEach(function (group) {
          group.hidden = !group.querySelector("tr[data-builtin]:not([hidden])");
        });
        count.textContent = q ? shown + " of " + total + " builtins" : "";
      });
    })();
  </script>
`;

function builtinsPage(s) {
  const name = guideName(s);
  // A builtin the metadata does not have (one only the WebAssembly build
  // registers) is listed with what is known: its name and call.
  const rows = s.builtins.map((row) => ({ ...row, b: BY_NAME.get(row.name) || { name: row.name, category: "runtime", summary: "", returnType: null } }));
  const groups = new Map();
  for (const row of rows) {
    const cat = categoryOf(row.b);
    if (!groups.has(cat)) groups.set(cat, []);
    groups.get(cat).push(row);
  }
  const cats = CATEGORY_ORDER.filter((c) => groups.has(c));
  const renamed = rows.filter((r) => r.note);
  // SDKs whose builtin methods declare a return type show it; the type
  // BioLang's metadata gives follows it.
  const methodTypes = rows.some((r) => r.returns);
  const body = [];
  body.push(`<h1>${esc(s.short || s.title)} builtins</h1>`);
  body.push(...s.builtinsIntro.map((p) => `<p>${p}</p>`));
  body.push(`<p>
  ${nf(rows.length)} builtins, in ${cats.length} groups. Each row gives the call, ${methodTypes ? "the type the method returns (with the type BioLang's metadata gives, where it gives one)" : "the type BioLang returns"}, the first
  sentence of the builtin's description where it has one, and where the site documents it. Generated from the BioLang
  ${esc(VERSION)} source (${[...s.sources.filter((f) => /gen|\.g\.|pyi|session-builtins/.test(f)), "desktop/src/generated/builtin-metadata.json"].map(sourceLink).join(", ")}).
  The <a href="${s.sdk}-api.html">${esc(s.short || s.title)} API reference</a> has everything else.
</p>`);
  if (s.namingRules) {
    body.push(`<details>\n<summary>How the method names are made (from the generated file's header)</summary>\n${renderBlocks(blocks(s.namingRules))}\n</details>`);
  }
  if (renamed.length) {
    body.push(`<h2 id="renamed">Builtins under another name</h2>\n<ul>\n${renamed.map((r) => `<li><code>${esc(r.name)}</code>: <code>${esc(r.call)}</code>. ${esc(r.note)}</li>`).join("\n")}\n</ul>`);
  }
  body.push(`<h2 id="groups">Groups</h2>\n<p>${cats.map((c) => `<a href="#${c}">${esc(CATEGORY_LABEL[c])}</a>&nbsp;(${groups.get(c).length})`).join(", ")}</p>`);
  body.push(`<form id="builtin-filter-form" class="not-prose my-6" role="search" hidden onsubmit="return false">
  <label for="builtin-filter" class="block text-sm text-slate-400 mb-1">Filter by name, call, type or description</label>
  <input id="builtin-filter" type="search" autocomplete="off" spellcheck="false" class="w-full max-w-md px-3 py-2 rounded border border-slate-700 bg-slate-900 text-slate-200 text-sm">
  <p id="builtin-count" class="text-sm text-slate-500 mt-1" aria-live="polite"></p>
</form>`);
  for (const cat of cats) {
    const list = groups.get(cat);
    body.push(`<section data-category="${cat}">\n<h2 id="${cat}">${esc(CATEGORY_LABEL[cat])}</h2>`);
    body.push(`<div class="not-prose overflow-x-auto"><table class="w-full text-sm border-collapse">
<thead><tr class="border-b border-slate-800 text-left"><th class="py-2 pr-4 font-semibold text-white">Call</th><th class="py-2 pr-4 font-semibold text-white">Returns</th><th class="py-2 pr-4 font-semibold text-white">Description</th><th class="py-2 font-semibold text-white">Reference</th></tr></thead>
<tbody class="align-top">`);
    for (const row of list) {
      const ref = REFERENCE.lookup(row.b);
      const refCell = ref
        ? `<a href="${ref.href}" class="text-violet-400 hover:text-violet-300"><code>${esc(row.name)}</code></a>${ref.how === "category" ? ` <span class="text-slate-500">(${esc(REFERENCE.titles.get(ref.href) || "group")} page)</span>` : ""}`
        : `<code>${esc(row.name)}</code>`;
      const summary = firstSentence(row.b.summary);
      const returns = row.returns
        ? `<code>${esc(row.returns)}</code>${row.b.returnType ? `<br><span class="text-slate-500">BioLang <code>${esc(row.b.returnType)}</code></span>` : ""}`
        : row.b.returnType ? `<code>${esc(row.b.returnType)}</code>` : "";
      body.push(`<tr data-builtin class="border-b border-slate-900"><td class="py-1.5 pr-4"><code>${esc(row.call)}</code>${row.note ? `<br><span class="text-slate-500">${esc(row.note)}</span>` : ""}</td><td class="py-1.5 pr-4">${returns}</td><td class="py-1.5 pr-4">${inline(summary)}</td><td class="py-1.5">${refCell}</td></tr>`);
    }
    body.push(`</tbody></table></div>\n</section>`);
  }
  return frame({
    title: `${s.short || s.title} builtins`,
    description: `All ${nf(rows.length)} BioLang builtins as the ${name} calls them, by group, with links to their reference.`,
    active: `tools/${s.sdk}-builtins`,
    crumbs: [{ label: name, href: s.guide }, { label: "Builtins" }],
    body: body.join("\n"),
    script: FILTER_SCRIPT,
  });
}

// ── Main ────────────────────────────────────────────────────────────────────

export { BUILTINS, BY_NAME, VERSION, CATEGORY_LABEL, CATEGORY_ORDER, REFERENCE, SDK_ORDER, esc, inline, firstSentence, splitTop, nf, categoryOf, biolangRoot };
export const EXTRACT = { python, r, javascript, "react-native": reactNative, dotnet, go, dart, c };

if (path.resolve(process.argv[1] || "") === fileURLToPath(import.meta.url)) main();

function main() {

  const pages = new Map();
  const summary = [];
  for (const key of SDK_ORDER) {
    const s = EXTRACT[key]();
    pages.set(`${key}-api.html`, apiPage(s));
    pages.set(`${key}-builtins.html`, builtinsPage(s));
    summary.push({ sdk: key, items: countItems(s), builtins: s.builtins.length, renamed: s.builtins.filter((r) => r.note).length, undocumented: (gaps[key] || []).length });
  }

  let stale = 0;
  for (const [file, html] of pages) {
    const target = path.join(OUT_DIR, file);
    const current = fs.existsSync(target) ? read(target) : null;
    if (current === html) continue;
    if (checkMode) {
      console.error(`docs/tools/${file} is ${current === null ? "missing" : "out of date"}`);
      stale++;
    } else {
      fs.writeFileSync(target, html);
      console.log(`wrote docs/tools/${file}`);
    }
  }
  if (!checkMode || showGaps) {
    for (const row of summary) {
      console.log(`${row.sdk.padEnd(11)} ${String(row.items).padStart(4)} API names (${row.undocumented} undescribed), ${row.builtins} builtins${row.renamed ? `, ${row.renamed} renamed` : ""}`);
    }
  }
  if (showGaps) {
    for (const key of SDK_ORDER) if (gaps[key]) console.log(`\n${key}: no description in the source\n  ${gaps[key].join("\n  ")}`);
  }
  if (checkMode) {
    if (stale) {
      console.error(`${stale} page(s) differ from what the BioLang source at ${biolangRoot} gives. Run: node scripts/generate-sdk-api.mjs`);
      process.exit(1);
    }
    console.log(`SDK API pages are up to date with ${biolangRoot}`);
  }
}
