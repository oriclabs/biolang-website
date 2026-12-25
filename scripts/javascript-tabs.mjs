/**
 * The BioLang examples of the pages, and the JavaScript beside each.
 *
 * scripts/javascript-examples.json holds the JavaScript, or why there is none,
 * by the example's code and the earlier code it uses.
 * scripts/build-javascript-examples.mjs writes it; the site build calls
 * addTabs() on every page, so the pages in this repository hold BioLang only.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "parse5";
import { namesOf } from "./biolang-to-javascript.mjs";
import { SERVED } from "./sample-files.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const DATA = path.join(root, "scripts", "javascript-examples.json");
export const START = 'import { BioLang } from "biolang";\nconst bl = await BioLang.create();\n';

const attr = (node, name) => node.attrs?.find((a) => a.name === name)?.value;
const classes = (node) => (attr(node, "class") ?? "").split(/\s+/);
const textOf = (node) => (node.nodeName === "#text" ? node.value : (node.childNodes ?? []).map(textOf).join(""));

/**
 * The BioLang examples of a page, in order:
 * { code, before, key, start, end, tabs, has }
 *   before      the code of earlier examples whose names it uses
 *   start, end  where its <pre> is in the text
 *   tabs        where the outermost block of tabs around it ends, or null
 *   has         whether there is JavaScript beside it already
 */
export function examplesOf(html) {
  const found = [];
  (function walk(node, tabs) {
    if (node.nodeName === "div" && classes(node).includes("code-tabs") && !tabs) tabs = node;
    if (node.nodeName === "pre") {
      const code = node.childNodes.find((c) => c.nodeName === "code");
      if (code && classes(code).some((c) => c === "language-biolang" || c === "language-bio")) {
        const panes = (tabs?.childNodes ?? []).filter((c) => classes(c).includes("code-tab-pane"));
        found.push({
          code: textOf(code).trim(),
          standalone: attr(node, "data-standalone") !== undefined,
          // The longest line for the JavaScript, where its place is narrow.
          width: Number(attr(node, "data-width")) || undefined,
          classes: [attr(node, "class") ?? "", classes(code).filter((c) => c !== "language-biolang" && c !== "language-bio").join(" ")],
          editable: attr(code, "contenteditable"),
          runnable: attr(node, "data-runnable") !== undefined,
          start: node.sourceCodeLocation.startOffset, end: node.sourceCodeLocation.endOffset,
          tabs: tabs ? tabs.sourceCodeLocation.endTag.startOffset : null,
          has: panes.some((p) => attr(p, "data-lang") === "JavaScript"),
        });
      }
    }
    for (const child of node.childNodes ?? []) walk(child, tabs);
  })(parse(html, { sourceCodeLocationInfo: true }), null);

  const names = found.map((e) => namesOf(e.code));
  found.forEach((e, i) => {
    const needed = new Set();
    const add = (k) => {
      for (const name of names[k].used) {
        if (names[k].defined.has(name) && !names[k].own.has(name)) continue;
        for (let j = k - 1; j >= 0; j--) if (names[j].defined.has(name)) { if (!needed.has(j)) { needed.add(j); add(j); } break; }
      }
    };
    if (!e.standalone) add(i);
    e.before = [...needed].sort((a, b) => a - b).map((j) => found[j].code).join("\n\n");
    e.key = crypto.createHash("sha256").update(`${e.before}\0${e.code}`).digest("hex").slice(0, 16);
  });
  return found;
}

// This site's engine has more than the one in the npm package: in Node these
// examples stop, and a few give another result. The note says what works with
// the current release, not what a later one may bring.
const NEXT = '<p class="code-tab-next">This runs in the browser, here or in the Playground. The npm package does not give this result in Node: there, use the BioLang code with the bl command.</p>';
// One that also reads or writes a file, or asks a service that refuses web
// pages (the list js/playground.js has), runs nowhere as JavaScript.
const REFUSES = new RegExp(`\\.(${fs.readFileSync(new URL("../js/playground.js", import.meta.url), "utf8").match(/var BL_NOT_IN_BROWSER = \[([\s\S]*?)\];/)[1].match(/"\w+"/g).map((name) => name.slice(1, -1).replace(/_([a-z0-9])/g, (_, letter) => letter.toUpperCase())).join("|")})\\(`);
// The sample files it reads, when the site serves every one of them.
function given(made) {
  const whole = `${made.before ?? ""}\n${made.js}`;
  const names = [...new Set([...whole.matchAll(/"([^"\s]+\.[A-Za-z]\w{0,9})"/g)].map((m) => m[1]))].filter((name) => !/^https?:/.test(name));
  // What it saves is left out of the run (js/playground.js), if it is not read again.
  const saved = new Set([...whole.matchAll(/\.(?:write|save)[A-Z]\w*\((?:[^;]*?,\s*)?"([^"\s]+\.\w+)"/g)].map((m) => m[1]));
  const writes = (name) => [...whole.matchAll(/\.(?:write|save)[A-Z]\w*\((?:[^;]*?,\s*)?"([^"\s]+\.\w+)"/g)].filter((m) => m[1] === name).length;
  // Read again, it would be missing, or be the sample file of that name.
  if ([...saved].some((name) => whole.split(`"${name}"`).length - 1 > writes(name))) return null;
  const read = names.filter((name) => !saved.has(name));
  return (read.length || made.write || !names.length && !/\.(?:read|open)\w*\(/.test(whole)) && read.every((name) => SERVED.has(name.replace(/^data\//, ""))) ? read : null;
}
function nowhere(made) {
  if (!made.next) return null;
  const whole = `${made.before ?? ""}\n${made.js}`;
  if ((made.files || made.write) && !given(made) || /\.(append[A-Z]\w*|writeFile|writeF64Matrix|indexFile|loadMaxquant|readF64Matrix)\(/.test(whole)) return "files";
  return REFUSES.test(whole) ? "service" : null;
}

const FILES = '<p class="code-tab-next">It uses a file, which this page does not have: run it with Node.</p>';

const UNRUN = '<p class="code-tab-next">Written from the BioLang code. It was not run to its end, as the files it reads are yours: run it with Node.</p>';
const FREE = '<p class="code-tab-next">Written from the BioLang code. It was not run, as the values it starts from are yours.</p>';

/** The packages that run on the computer itself and have what the bl program has. */
const NATIVE = "Python, R, Go, Dart or .NET";
const NATIVE_ALL = "Python, R, Go, Dart and .NET";

/** Why an example has no JavaScript, for its reader. */
function reason(why) {
  let m;
  if (why === "files") return `It works with files on your computer, which the JavaScript package cannot run. Use the bl program, or the ${NATIVE} package.`;
  if (why === "service") return `It asks a service that refuses web pages, so the JavaScript package cannot run it. Use the bl program, or the ${NATIVE} package.`;
  if ((m = /the function (\w+), which nothing/.exec(why))) return `${m[1]}() is not in the JavaScript package, which runs in WebAssembly. The bl program and the ${NATIVE_ALL} packages have it.`;
  if ((m = /not translated: an? (\w+) statement/.exec(why))) return `BioLang's ${m[1]} has no counterpart in the JavaScript package.`;
  if (/"match" where|a pattern after|lib\/qc/.test(why)) return "This shows BioLang's own syntax, which JavaScript writes in other ways.";
  if (/remote service|network error|auth error|timed out/.test(why)) return "It asks a live database, and its JavaScript was not checked.";
  if (/something else|only BioLang stops|stops elsewhere/.test(why)) return "The JavaScript package gives another result here, so there is no equal version.";
  if (/^it does not run in WebAssembly|^the code before/.test(why)) return `The JavaScript package runs in WebAssembly, which cannot do this. Use the bl program, or the ${NATIVE} package.`;
  if (/^the JavaScript stops/.test(why)) return "The JavaScript package cannot take one of these values.";
  return "It uses BioLang syntax that has no direct counterpart in JavaScript.";
}

const escape = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const bareOf = (js) => js.replace(/"(?:[^"\\\n]|\\.)*"|\/\/[^\n]*/g, (all) => " ".repeat(all.length));
const wordOf = (name) => new RegExp(`(?<![\\w$.])${name.replace(/\$/g, "\\$")}(?![\\w$])`);

/**
 * An example that gives a new value to a name of an earlier one declares it
 * here, so that it runs when copied (the page's runner takes that back), and
 * leaves out the earlier code when it uses no other name of it.
 */
function ownNames(made) {
  if (!made.js || !made.before) return made;
  const bare = bareOf(made.js); // of the same length, without quotes and comments
  const js = made.js.replace(/^([A-Za-z_$][\w$]*) = /gm, (all, name, at) => {
    const end = bare.indexOf(";", at);
    const statement = bare.slice(at + all.length, end < 0 ? undefined : end);
    return new RegExp(`^let ${name.replace(/\$/g, "\\$")} = `, "m").test(made.before) && bare.search(wordOf(name)) === at && !wordOf(name).test(statement) ? `let ${all}` : all;
  });
  const now = bareOf(js);
  const names = (text) => [...text.matchAll(/^(?:let|const|(?:async )?function\*?|class) (?:([A-Za-z_$][\w$]*)|[[{]([^\]}]*)[\]}])/gm)]
    .flatMap((m) => m[1] ? [m[1]] : m[2].split(",").map((part) => part.split(":").pop().split("=")[0].replace("...", "").trim())).filter(Boolean);
  const own = new Set(names(now));
  // What an arrow function is given is its own too.
  for (const m of now.matchAll(/(?:\(([\w$, ]*)\)|\b([\w$]+)) =>/g)) (m[1] ?? m[2]).split(",").forEach((name) => own.add(name.trim()));
  const needed = names(bareOf(made.before)).some((name) => wordOf(name).test(now) && !own.has(name));
  return { ...made, js, before: needed ? made.before : undefined };
}

/** The page with a JavaScript tab beside each BioLang example that has one. */
export function addTabs(html, data) {
  const edits = [];
  const done = new Set();
  for (const e of examplesOf(html)) {
    const made = data[e.key] && ownNames(data[e.key]);
    if (e.has || !made || done.has(e.tabs)) continue;
    if (!made.js || nowhere(made)) {
      const none = `<div class="code-tab-pane" data-lang="JavaScript" data-none><p class="code-tab-none">${escape(reason(nowhere(made) || made.why))}</p></div>`;
      if (e.tabs === null) edits.push([e.start, '<div class="code-tabs"><div class="code-tab-pane" data-lang="BioLang">'], [e.end, `</div>${none}</div>`]);
      else { done.add(e.tabs); edits.push([e.tabs, none]); }
      continue;
    }
    const before = made.before ? ` data-before="${escape(made.before)}"` : "";
    const [pre, code] = e.classes;
    const edit = e.editable === undefined ? "" : ` contenteditable="${escape(e.editable)}" spellcheck="false" role="textbox" aria-multiline="true" aria-label="Editable JavaScript example"`;
    const uses = made.uses ?? (made.files ? given(made) : null);
    const needs = made.files && !uses;
    const pane = `<div class="code-tab-pane" data-lang="JavaScript"><pre${pre && ` class="${escape(pre)}"`}${before}${made.free ? " data-needs-value" : needs ? " data-needs-file" : ""}${uses ? ` data-files="${escape(uses.join(" "))}"` : ""}><code class="language-javascript${code && ` ${escape(code)}`}"${edit}>${escape((made.write ? START.replace("create()", "create({ write: true })") : START) + "\n" + made.js)}</code></pre>${made.free ? FREE : made.unrun && !uses ? UNRUN : needs ? FILES : ""}${made.next ? NEXT : ""}</div>`;
    // It ran, so it has a Run button, however short it is (js/playground.js).
    if (!e.runnable && !needs && !made.free) edits.push([e.start + "<pre".length, " data-runnable"]);
    if (e.tabs === null) {
      edits.push([e.start, '<div class="code-tabs"><div class="code-tab-pane" data-lang="BioLang">'], [e.end, `</div>${pane}</div>`]);
    } else {
      done.add(e.tabs);
      edits.push([e.tabs, pane]);
    }
  }
  if (!edits.length) return html;
  let out = "";
  let at = 0;
  for (const [where, text] of edits.sort((a, b) => a[0] - b[0])) { out += html.slice(at, where) + text; at = where; }
  out += html.slice(at);
  // The script that shows the tabs, where the page has none yet: before the
  // one that adds the Run buttons or, on a page without them, before main.js.
  if (!/<script[^>]+js\/code-tabs\.js/.test(out)) {
    const place = ["playground", "main"].map((name) => new RegExp(`<script src="([^"]*)js/${name}\\.js[^"]*"></script>`)).find((tag) => tag.test(out));
    if (!place) throw new Error("no place on the page for js/code-tabs.js");
    out = out.replace(place, (tag, base) => `<script src="${base}js/code-tabs.js"></script>\n  ${tag}`);
  }
  return out;
}

export const readData = () => (fs.existsSync(DATA) ? JSON.parse(fs.readFileSync(DATA, "utf8")).examples : {});

/** What a run gave, as it is compared (scripts/build-javascript-examples.mjs says how). */
export const plain = (text) => text
  .replace(/\r/g, "")
  .replace(/<(?:int|dbl)>/g, "<num>")
  .replace(/-?\d+(?:\.\d+)?(?:e[-+]?\d+)?/g, (x) => (x.length > 17 && !/[.e]/.test(x) ? x : String(Number(Number(x).toPrecision(9)))))
  .replace(/\b(?:DNA|RNA|Protein|Gene|Variant|AlignedRead|Interval|Kmer|Quality)\(([^()]*(?:\([^()]*\)[^()]*)*)\)/g, "$1")
  .replace(/"/g, "")
  .replace(/-+(?:\+-+)+|-{3,}/g, "---")
  .replace(/[ \t]+/g, " ")
  .replace(/ *\n\s*/g, "\n")
  .trim();

/** The pages whose examples get JavaScript, as paths from the repository. */
export function pages() {
  const list = ["index.html"];
  (function walk(folder) {
    for (const entry of fs.readdirSync(path.join(root, folder), { withFileTypes: true })) {
      // docs/seurat compares with R, and its packages need the bl program.
      if (entry.isDirectory()) { if (`${folder}/${entry.name}` !== "docs/seurat") walk(`${folder}/${entry.name}`); }
      else if (entry.name.endsWith(".html")) list.push(`${folder}/${entry.name}`);
    }
  })("docs");
  return list.sort();
}
