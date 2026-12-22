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
function nowhere(made) {
  if (!made.next) return null;
  const whole = `${made.before ?? ""}\n${made.js}`;
  if (made.files || made.write || /\.(write|save)[A-Z]\w*\(/.test(whole)) return "files";
  return REFUSES.test(whole) ? "service" : null;
}

const FILES = '<p class="code-tab-next">It uses a file, which this page does not have: run it with Node.</p>';

const UNRUN = '<p class="code-tab-next">Written from the BioLang code. It was not run to its end, as the files it reads are yours: run it with Node.</p>';
const FREE = '<p class="code-tab-next">Written from the BioLang code. It was not run, as the values it starts from are yours.</p>';

/** Why an example has no JavaScript, for its reader. */
function reason(why) {
  let m;
  if (why === "files") return "It works with files on your computer, which needs the bl program: the npm package cannot run it.";
  if (why === "service") return "It asks a service that refuses web pages, which needs the bl program: the npm package cannot run it.";
  if ((m = /the function (\w+), which nothing/.exec(why))) return `${m[1]}() is part of the bl program, and not of the JavaScript package.`;
  if ((m = /not translated: an? (\w+) statement/.exec(why))) return `BioLang's ${m[1]} has no counterpart in the JavaScript package.`;
  if (/"match" where|a pattern after|lib\/qc/.test(why)) return "This shows BioLang's own syntax, which JavaScript writes in other ways.";
  if (/remote service|network error|auth error|timed out/.test(why)) return "It asks a live database, and its JavaScript was not checked.";
  if (/something else|only BioLang stops|stops elsewhere/.test(why)) return "The JavaScript package gives another result here, so there is no equal version.";
  if (/^it does not run in WebAssembly|^the code before/.test(why)) return "It needs the bl program: the JavaScript package runs in WebAssembly, which cannot do this.";
  if (/^the JavaScript stops/.test(why)) return "The JavaScript package cannot take one of these values.";
  return "It uses BioLang syntax that has no direct counterpart in JavaScript.";
}

const escape = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The page with a JavaScript tab beside each BioLang example that has one. */
export function addTabs(html, data) {
  const edits = [];
  const done = new Set();
  for (const e of examplesOf(html)) {
    const made = data[e.key];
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
    const pane = `<div class="code-tab-pane" data-lang="JavaScript"><pre${pre && ` class="${escape(pre)}"`}${before}${made.free ? " data-needs-value" : made.files ? " data-needs-file" : ""}${made.uses ? ` data-files="${escape(made.uses.join(" "))}"` : ""}><code class="language-javascript${code && ` ${escape(code)}`}"${edit}>${escape((made.write ? START.replace("create()", "create({ write: true })") : START) + "\n" + made.js)}</code></pre>${made.free ? FREE : made.unrun ? UNRUN : made.files ? FILES : ""}${made.next ? NEXT : ""}</div>`;
    // It ran, so it has a Run button, however short it is (js/playground.js).
    if (!e.runnable && !made.files) edits.push([e.start + "<pre".length, " data-runnable"]);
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
      if (entry.isDirectory()) walk(`${folder}/${entry.name}`);
      else if (entry.name.endsWith(".html")) list.push(`${folder}/${entry.name}`);
    }
  })("docs");
  return list.sort();
}
