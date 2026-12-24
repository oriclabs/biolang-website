// Writes docs/seurat/{index,plots,single-cell}.html from scripts/seurat: functions.tsv (every function Seurat exports),
// results.tsv (what was measured against Seurat), calls.json (signatures), plots.json (R calls of the gallery) and
// scenarios.mjs. Run after changing any of them: node scripts/build-seurat-pages.mjs
import fs from "node:fs";
import { scenarios } from "./seurat/scenarios.mjs";
const at = new URL("..", import.meta.url);
const read = (p) => fs.readFileSync(new URL(p, at), "utf8").replace(/\r\n/g, "\n");
const table = (p) => {
  const [head, ...rows] = read(p).trimEnd().split("\n").map((l) => l.split("\t"));
  return rows.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ""])));
};
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const functions = table("scripts/seurat/functions.tsv");
const results = new Map();
for (const r of table("scripts/seurat/results.tsv")) results.set(r.seurat, [...(results.get(r.seurat) ?? []), r]);
const calls = JSON.parse(read("scripts/seurat/calls.json"));
const gallery = JSON.parse(read("scripts/seurat/plots.json"));
const has = (name) => fs.existsSync(new URL(`assets/seurat/${name}.webp`, at));
const size = (name) => { // width and height of a WebP file, so that the page does not jump
  const b = fs.readFileSync(new URL(`assets/seurat/${name}.webp`, at));
  const kind = b.toString("latin1", 12, 16);
  if (kind === "VP8 ") return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  if (kind === "VP8L") { const v = b.readUInt32LE(21); return [(v & 0x3fff) + 1, ((v >> 14) & 0x3fff) + 1]; }
  return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1];
};
const image = (name, alt, small, cls) => {
  const file = small ? `${name}-small` : name;
  const [w, h] = size(file);
  return `<img src="../../assets/seurat/${file}.webp" width="${w}" height="${h}" loading="lazy" decoding="async" alt="${esc(alt)}" class="${cls}">`;
};
const page = (key, title, description, body, script = "") => `<!DOCTYPE html>
<html lang="en" class="dark">
<head>
  <meta charset="utf-8">
  <script>if(localStorage.getItem("theme")==="light")document.documentElement.classList.remove("dark")</script>
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${esc(title)} — BioLang</title>
  <meta name="description" content="${esc(description)}">
  <link rel="icon" href="../../assets/favicon.svg">
  <link rel="stylesheet" href="../../assets/styles.css">
  <link id="hljs-theme" rel="stylesheet" href="../../assets/vendor/highlight/github-dark.min.css">
  <script src="../../assets/vendor/highlight/highlight.min.js"></script>
  <script src="../../js/biolang-highlight.js"></script>
</head>
<body class="bg-slate-950 text-slate-300">
  <div data-component="header" data-base-path="../.."></div>
  <div class="flex max-w-[90rem] mx-auto">
    <div data-component="nav" data-base-path="../.." data-active="seurat/${key}"></div>
    <main class="flex-1 min-w-0 px-6 lg:px-10 py-10">
      <nav class="mb-6 text-sm text-slate-500">
        <a href="../../index.html" class="hover:text-violet-400">Home</a><span class="mx-2">/</span>
${key === "index" ? "" : '        <a href="index.html" class="hover:text-violet-400">Seurat</a><span class="mx-2">/</span>\n'}        <span class="text-slate-300">${esc(key === "index" ? "Seurat" : title)}</span>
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
const needs = `        <p><strong>Needs BioLang 1.10</strong>, which is not released yet. The functions written <code>sc.</code> are in the <code>singlecell</code> package, those written <code>spatial.</code> in the <code>spatial</code> package.</p>`;
// Both languages in sight: the site's code tabs show one at a time, and these pages are there to compare.
const block = (name, lang, code) => `          <div class="min-w-0">
            <p class="mb-1 text-sm text-slate-400">${name}</p>
            <pre><code class="language-${lang}">${esc(code)}</code></pre>
          </div>`;
const tabs = (bl, r) => `        <div class="my-4">
${block("BioLang", "biolang", bl)}
${block("Seurat", "r", r)}
        </div>`;

// Every function
const missing = "Not in BioLang yet", onlyR = "Only needed in R";
const groups = [...new Set(functions.map((f) => f.group))].sort((a, b) => (a === onlyR || a === missing ? 1 : 0) - (b === onlyR || b === missing ? 1 : 0));
const usable = functions.filter((f) => f.group !== onlyR && f.group !== missing);
const kinds = (k) => usable.filter((f) => results.get(f.seurat)?.some((r) => r.kind === k)).length;
const none = usable.filter((f) => !results.has(f.seurat)).length;
const call = (f) => {
  if (!f.biolang) return "";
  const names = f.biolang.split(/,\s*/);
  return names.map((n) => `<code>${esc(calls[n] ?? n)}</code>`).join("<br>");
};
const compared = (f) => {
  const found = results.get(f.seurat);
  if (found) return found.map((r) => `${esc(r.result)}${r.data ? ` <span class="text-slate-500">(${esc(r.data)})</span>` : ""}`).join("<br>");
  return f.group === onlyR || f.group === missing ? "" : '<span class="text-slate-500">Not measured yet</span>';
};
const picture = (f) => has(f.seurat) ? `<a href="plots.html#${slug(f.seurat)}" class="block mt-2">${image(f.seurat, `${f.seurat} drawn by BioLang`, true, "rounded bg-white")}</a>` : "";
const row = (f) => `              <tr class="border-b border-slate-800 align-top" data-find="${esc([f.seurat, f.biolang, f.purpose].join(" ").toLowerCase())}">
                <td class="py-3 pr-4"><code>${esc(f.seurat)}</code>${picture(f)}</td>
                <td class="py-3 pr-4 break-words">${call(f)}</td>
                <td class="py-3 pr-4">${esc(f.purpose)}${f.why ? ` ${esc(f.why)}` : ""}${f.when ? `<br><span class="text-slate-400">When: ${esc(f.when)}</span>` : ""}</td>
                <td class="py-3">${compared(f)}</td>
              </tr>`;
const index = `        <h1>Seurat functions in BioLang</h1>
        <p>Seurat is the R package most people use for single-cell data. Seurat 6.0.1 exports ${functions.length} functions, and this page lists all of them: what each is for, when you need it, how to call it in BioLang, and how close the result was when we ran both on the same data.</p>
${needs}
        <p>New to this kind of data? Start with <a href="single-cell.html">Single-cell analysis the Seurat way</a>. For the plots alone, see the <a href="plots.html">plot gallery</a>.</p>
        <ul>
          <li>${usable.length} functions have a BioLang call.</li>
          <li>${functions.filter((f) => f.group === onlyR).length} are only needed in R, for example to convert between R objects.</li>
          <li>${functions.filter((f) => f.group === missing).length} are not written yet.</li>
        </ul>
        <p>Of the ${usable.length} usable ones, ${kinds("measured")} were compared number by number with Seurat, ${kinds("drawn")} were compared as pictures, and ${kinds("tested")} have a test of their own. ${none} have not been measured yet, and say so.</p>
        <p class="not-prose"><label for="find" class="block mb-1">Find a function</label><input id="find" type="search" autocomplete="off" class="w-full max-w-md rounded border border-slate-700 bg-slate-900 px-3 py-2" placeholder="FindMarkers, umap, doublets"></p>
        <p id="found" role="status" class="text-sm text-slate-400"></p>
        <nav aria-label="Groups" id="groups"><ul>
${groups.map((g) => `          <li><a href="#${slug(g)}">${esc(g)}</a> (${functions.filter((f) => f.group === g).length})</li>`).join("\n")}
        </ul></nav>
${groups.map((g) => `        <section data-group>
          <h2 id="${slug(g)}">${esc(g)}</h2>
          <div class="not-prose overflow-x-auto">
            <table class="w-full text-sm text-left" style="min-width:56rem">
              <thead class="text-violet-400 border-b border-slate-700"><tr><th class="py-2 pr-4" style="width:20%">Seurat</th><th class="py-2 pr-4" style="width:28%">BioLang</th><th class="py-2 pr-4" style="width:30%">What it is for</th><th class="py-2" style="width:22%">Compared with Seurat</th></tr></thead>
              <tbody>
${functions.filter((f) => f.group === g).map(row).join("\n")}
              </tbody>
            </table>
          </div>
        </section>`).join("\n")}`;
const finder = `  <script>
    (() => {
      const box = document.getElementById("find"), said = document.getElementById("found");
      const rows = [...document.querySelectorAll("tr[data-find]")];
      const show = () => {
        const words = box.value.toLowerCase().split(/\\s+/).filter(Boolean);
        let n = 0;
        for (const r of rows) { const ok = words.every((w) => r.dataset.find.includes(w)); r.hidden = !ok; if (ok) n++; }
        for (const s of document.querySelectorAll("[data-group]")) s.hidden = !s.querySelector("tr[data-find]:not([hidden])");
        document.getElementById("groups").hidden = words.length > 0;
        said.textContent = words.length ? (n ? n + (n === 1 ? " function" : " functions") : "No function matches. Try a shorter word.") : "";
      };
      box.addEventListener("input", show);
      show();
    })();
  </script>
`;

// The gallery
for (const g of gallery) for (const p of g.plots) if (!has(p.picture)) throw new Error(`no picture for ${p.picture}`);
const plots = `        <h1>Seurat plots in BioLang</h1>
        <p>Every picture here was drawn by BioLang from open data, laid out as Seurat draws it. Each has the BioLang call and the Seurat call. The text says how far the picture is from Seurat's own, as the share of all its pixels, the background included, in which red, green or blue differs by more than 100 of 255. Most of what remains is the edges of letters and dots.</p>
${needs}
        <h2 id="setup">Before the plots</h2>
        <p>The calls use the names set here. For the tissue, hashtag and knock-out plots, see <a href="single-cell.html">the step-by-step page</a>.</p>
        <pre><code class="language-biolang">${esc(read("scripts/seurat/setup.bl").trimEnd())}</code></pre>
${gallery.map((g) => `        <h2 id="${slug(g.title)}">${esc(g.title)}</h2>
${g.plots.map((p) => `        <section class="mb-12">
          <h3 id="${slug(p.picture)}">${esc(p.title)}</h3>
          <p>${esc(p.text)}</p>
          <figure class="not-prose my-4">${image(p.picture, p.alt, false, "rounded bg-white w-full max-w-2xl h-auto")}<figcaption class="mt-2 text-sm text-slate-400">${esc(p.far ?? "Not compared with a Seurat drawing.")} Data: ${esc(g.data[p.data])}.</figcaption></figure>
${tabs(p.bl, p.r)}
        </section>`).join("\n")}`).join("\n")}`;

// The scenarios
const guide = `        <h1>Single-cell analysis the Seurat way</h1>
        <p>Find your situation below. Each part says when it applies, what the steps are and what to watch for, and gives a whole script in BioLang beside the Seurat code it follows.</p>
${needs}
        <p>We ran every BioLang script here from start to end. Folders such as <code>pbmc3k</code> stand for your own data, as Cell Ranger writes it.</p>
        <ul>
${scenarios.map((s) => `          <li><a href="#${s.id}">${esc(s.title)}</a></li>`).join("\n")}
        </ul>
${scenarios.map((s) => `        <h2 id="${s.id}">${esc(s.title)}</h2>
        <p>${esc(s.when)}</p>
        <ol>
${s.steps.map((t) => `          <li>${esc(t)}</li>`).join("\n")}
        </ol>
${tabs(s.bl, s.r)}
${s.picture ? `        <figure class="not-prose my-4">${image(s.picture, s.alt, false, "rounded bg-white w-full max-w-2xl h-auto")}<figcaption class="mt-2 text-sm text-slate-400">${esc(s.caption)}</figcaption></figure>\n` : ""}        <p><strong>Watch for:</strong> ${esc(s.careful)}</p>`).join("\n")}
        <h2 id="names">Looking for one function?</h2>
        <p>The <a href="index.html">list of all Seurat functions</a> gives the BioLang call for each.</p>`;

fs.mkdirSync(new URL("docs/seurat/", at), { recursive: true });
const write = (f, s) => fs.writeFileSync(new URL(`docs/seurat/${f}`, at), s);
write("index.html", page("index", "Seurat functions in BioLang", "Every function of Seurat 6 with its BioLang call, what it is for, when to use it and how close the results are.", index, finder));
write("plots.html", page("plots", "Seurat plots in BioLang", "Seurat's plots drawn by BioLang, each with the call in both.", plots));
write("single-cell.html", page("single-cell", "Single-cell analysis the Seurat way", "Which steps to take for one sample, several samples, conditions, references, proteins, open chromatin, screens, tissue and very many cells.", guide));
console.log(`${functions.length} functions, ${gallery.flatMap((g) => g.plots).length} plots, ${scenarios.length} scenarios; not measured: ${none}`);
