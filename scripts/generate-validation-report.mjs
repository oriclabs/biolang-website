#!/usr/bin/env node
// Builds docs/examples/sdk-validation.html, and the matching tile on the home
// page, from the results file the biolang-samples run writes
// (results/results.json). Nothing on the page is written by hand: rerun this
// after a samples run.
//
//   node scripts/generate-validation-report.mjs            write the page
//   node scripts/generate-validation-report.mjs --check    exit 1 if stale
//
// The samples checkout is BIOLANG_SAMPLES, else ../biolang-samples. The
// results file can also be given directly with BIOLANG_SAMPLES_RESULTS.

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const check = process.argv.includes("--check");
const samplesDir = resolve(process.env.BIOLANG_SAMPLES || join(root, "..", "biolang-samples"));
const resultsPath = resolve(process.env.BIOLANG_SAMPLES_RESULTS || join(samplesDir, "results", "results.json"));
const REPO = "https://github.com/oriclabs/biolang-samples";

if (!existsSync(resultsPath)) {
  console.error(`No results file at ${resultsPath}. Run run-all in biolang-samples, or set BIOLANG_SAMPLES.`);
  process.exit(2);
}
const data = JSON.parse(readFileSync(resultsPath, "utf8"));

// The eight ways of running BioLang, in the order the table shows them.
const IMPLS = [
  ["bl", "bl"],
  ["python", "Python"],
  ["r", "R"],
  ["javascript", "JavaScript"],
  ["dotnet", ".NET"],
  ["go", "Go"],
  ["dart", "Dart"],
  ["c", "C"],
];
const AREA_NAMES = {
  sequences: "Sequences",
  formats: "File formats",
  tables: "Tables",
  stats: "Statistics",
  statistics: "Statistics",
  workflows: "Workflows",
  visualization: "Plots",
  singlecell: "Single cell",
  core: "Core language",
};

const esc = (s) =>
  String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const num = (n) => Number(n).toLocaleString("en-US");

const samples = [...(data.samples || [])].sort(
  (a, b) => String(a.area).localeCompare(String(b.area)) || String(a.name).localeCompare(String(b.name)),
);

// Totals over every (sample, implementation) cell.
const totals = { match: 0, tolerance: 0, mismatch: 0, na: 0, error: 0, notrun: 0 };
function kind(status) {
  switch (status) {
    case "match": return "match";
    case "match-within-tolerance": return "tolerance";
    case "mismatch": return "mismatch";
    case "not-applicable": return "na";
    case "error": return "error";
    default: return "notrun";
  }
}
for (const s of samples) for (const [k] of IMPLS) totals[kind(s.results?.[k]?.status)]++;
const checked = totals.match + totals.tolerance + totals.mismatch + totals.error;
const passed = totals.match + totals.tolerance;
const refAgree = samples.filter((s) => s.references_agree === true).length;
const withRef = samples.filter((s) => s.reference && s.reference !== "none").length;

const REF_LABEL = { biopython: "Biopython", bioconductor: "Bioconductor", both: "Biopython and Bioconductor", none: "None" };

function cell(r) {
  const k = kind(r?.status);
  const base = "py-1.5 pr-3";
  if (k === "match") return `<td class="${base} text-emerald-400">match</td>`;
  if (k === "tolerance") {
    const d = r.max_diff != null ? ` (largest difference ${esc(r.max_diff)})` : "";
    return `<td class="${base} text-emerald-400" title="Equal within rounding${d}">match&#8776;</td>`;
  }
  if (k === "mismatch") {
    const label = r.finding
      ? `<a href="${esc(r.finding)}" class="underline">mismatch</a>`
      : "mismatch";
    return `<td class="${base} text-rose-400 font-semibold">${label}</td>`;
  }
  if (k === "error") return `<td class="${base} text-rose-400 font-semibold" title="${esc(r.reason)}">error</td>`;
  if (k === "na") return `<td class="${base} text-slate-500" title="${esc(r.reason)}">n/a</td>`;
  return `<td class="${base} text-slate-500">not run</td>`;
}

const areas = [];
for (const s of samples) {
  let a = areas.find((x) => x.key === s.area);
  if (!a) areas.push((a = { key: s.area, rows: [] }));
  a.rows.push(s);
}

const head = `<thead><tr class="border-b border-slate-800 text-left"><th class="py-2 pr-3 font-semibold text-white">Sample</th><th class="py-2 pr-3 font-semibold text-white">Reference</th>${IMPLS.map(
  ([, l]) => `<th class="py-2 pr-3 font-semibold text-white">${l}</th>`,
).join("")}</tr></thead>`;

function refCell(s) {
  const r = REF_LABEL[s.reference] || esc(s.reference || "None");
  if (s.reference === "both")
    return s.references_agree === false
      ? `${r}: <span class="text-rose-400">disagree</span>`
      : `${r}: agree`;
  return r;
}

const sections = areas
  .map(
    (a) => `        <h2 id="${esc(a.key)}" class="text-2xl font-bold text-white mt-10 mb-3">${esc(AREA_NAMES[a.key] || a.key)}</h2>
        <div class="not-prose overflow-x-auto"><table class="w-full text-sm border-collapse">
${head}
<tbody>
${a.rows
  .map(
    (s) =>
      `<tr class="border-b border-slate-900"><td class="py-1.5 pr-3">${
        s.path ? `<a href="${REPO}/tree/main/${esc(s.path)}" class="text-violet-400 hover:text-violet-300">${esc(s.name)}</a>` : esc(s.name)
      }${s.note ? `<div class="text-xs text-slate-500">${esc(s.note)}</div>` : ""}</td><td class="py-1.5 pr-3">${refCell(s)}</td>${IMPLS.map(([k]) => cell(s.results?.[k])).join("")}</tr>`,
  )
  .join("\n")}
</tbody></table></div>`,
  )
  .join("\n");

const v = data.versions || {};
const versionRows = [
  ["BioLang (bl)", v.bl || data.bl_version],
  ...Object.entries(v.sdks || data.sdk_versions || {}).map(([k, x]) => [`SDK: ${(IMPLS.find((i) => i[0] === k) || [k, k])[1]}`, x]),
  ...Object.entries(v.references || data.reference_versions || {}).map(([k, x]) => [k, x]),
  ["Operating system", v.os || data.os],
]
  .filter(([, x]) => x)
  .map(([k, x]) => `<tr class="border-b border-slate-900"><td class="py-1.5 pr-4">${esc(k)}</td><td class="py-1.5"><code>${esc(x)}</code></td></tr>`)
  .join("\n");

const coverage = (data.coverage || [])
  .map(
    (c) =>
      `<tr class="border-b border-slate-900"><td class="py-1.5 pr-4">${esc(c.category)}</td><td class="py-1.5">${(c.samples || []).length ? (c.samples || []).map(esc).join(", ") : '<span class="text-slate-500">none yet</span>'}</td></tr>`,
  )
  .join("\n");
const uncovered = (data.coverage || []).filter((c) => !(c.samples || []).length).length;

const runDate = esc(data.run_date || data.date || "");
const page = `<!DOCTYPE html>
<html lang="en" class="dark">
<head>
  <meta charset="utf-8">
  <script>if(localStorage.getItem("theme")==="light")document.documentElement.classList.remove("dark")</script>
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Checked against Biopython and Bioconductor &mdash; BioLang</title>
  <meta name="description" content="${samples.length} samples run through bl and every BioLang SDK, each checked against Biopython and Bioconductor.">
  <link rel="icon" href="../../assets/favicon.svg">
  <link rel="stylesheet" href="../../assets/styles.css">
  <link id="hljs-theme" rel="stylesheet" href="../../assets/vendor/highlight/github-dark.min.css">
  <script src="../../assets/vendor/highlight/highlight.min.js"></script>
  <script src="../../js/biolang-highlight.js"></script>
</head>
<body class="bg-slate-950 text-slate-300">
  <!-- Generated by scripts/generate-validation-report.mjs from biolang-samples
       results/results.json. Do not edit by hand. -->
  <div data-component="header" data-base-path="../.."></div>
  <div class="flex max-w-[90rem] mx-auto">
    <div data-component="nav" data-base-path="../.." data-active="examples/sdk-validation"></div>
    <main class="flex-1 min-w-0 px-6 py-10 max-w-5xl">
      <h1 class="text-4xl font-bold text-white mb-3">Checked against Biopython and Bioconductor</h1>
      <p class="text-lg text-slate-400 mb-4">
        Each sample in <a href="${REPO}" class="text-violet-400 hover:text-violet-300">biolang-samples</a>
        does one task, such as a GC content, a VCF filter, a t-test or the counts behind a histogram, in
        ten ways: as a <code>bl</code> script, through each of the seven SDKs, and with Biopython and
        Bioconductor. The Biopython and Bioconductor output is the expected answer; BioLang's own output
        is never used as one. Numbers count as equal when they differ only by rounding, and text must
        match exactly.
      </p>
      <div class="not-prose grid grid-cols-2 sm:grid-cols-4 gap-3 my-6">
        <div class="border border-slate-800 rounded-lg p-4"><div class="text-2xl font-bold text-white">${num(samples.length)}</div><div class="text-sm text-slate-400">samples</div></div>
        <div class="border border-slate-800 rounded-lg p-4"><div class="text-2xl font-bold text-white">${num(passed)} of ${num(checked)}</div><div class="text-sm text-slate-400">BioLang runs match</div></div>
        <div class="border border-slate-800 rounded-lg p-4"><div class="text-2xl font-bold text-white">${num(totals.mismatch + totals.error)}</div><div class="text-sm text-slate-400">mismatches and errors</div></div>
        <div class="border border-slate-800 rounded-lg p-4"><div class="text-2xl font-bold text-white">${num(refAgree)} of ${num(samples.filter((s) => s.reference === "both").length)}</div><div class="text-sm text-slate-400">where Biopython and Bioconductor agree</div></div>
      </div>
      <p class="text-slate-400 mb-4">
        Run ${runDate}. ${num(withRef)} samples have an outside reference; ${samples.length - withRef === 1
          ? "the other one covers something neither library does"
          : `the other ${num(samples.length - withRef)} cover things neither library does`}, and there the eight BioLang
        runs are checked against each other. <em>match&#8776;</em> means equal within rounding (hover for
        the largest difference). <em>n/a</em> means that way of running BioLang can't do the task, for
        example the JavaScript SDK has no file writing; hover for the reason. A mismatch links to its bug
        report and stays on this page until it is fixed.
      </p>
      <p class="text-slate-400 mb-4">
        React Native runs only on phones, so it has no column here: <a href="https://github.com/oriclabs/biolang-samples/tree/main/mobile" class="text-violet-400 hover:text-violet-300">its app</a>
        runs 34 of the samples on iPhone and Android, and so do the Flutter and .NET MAUI apps.
      </p>
      <p class="text-slate-400 mb-4">
        Where the two libraries define something differently, such as whether N bases count in GC
        content, which quantile method to use, or Welch's against Student's t-test, the sample picks one
        definition, every version uses it, and the sample's README says which.
      </p>
      <p class="text-slate-400 mb-4">
        For a list of jobs and whether each library and SDK can do them, see
        <a href="feature-comparison.html" class="text-violet-400 hover:text-violet-300">the feature comparison</a>.
      </p>

${sections}

        <h2 id="plots" class="text-2xl font-bold text-white mt-10 mb-3">Plots</h2>
        <p class="text-slate-400 mb-4">
          Pictures from different libraries can't be compared byte for byte, so the plot samples check
          the numbers behind each plot: bin edges and counts, box-plot statistics, the heatmap's values.
          The pictures themselves are side by side in the
          <a href="${REPO}/tree/main/docs/gallery" class="text-violet-400 hover:text-violet-300">gallery</a>.
        </p>

        <h2 id="coverage" class="text-2xl font-bold text-white mt-10 mb-3">Builtin categories covered</h2>
        <p class="text-slate-400 mb-4">${num((data.coverage || []).length - uncovered)} of ${num((data.coverage || []).length)} builtin categories have at least one sample.</p>
        <div class="not-prose overflow-x-auto"><table class="w-full text-sm border-collapse">
<thead><tr class="border-b border-slate-800 text-left"><th class="py-2 pr-4 font-semibold text-white">Category</th><th class="py-2 font-semibold text-white">Samples</th></tr></thead>
<tbody>
${coverage}
</tbody></table></div>

        <h2 id="versions" class="text-2xl font-bold text-white mt-10 mb-3">Versions in this run</h2>
        <div class="not-prose overflow-x-auto"><table class="w-full text-sm border-collapse">
<tbody>
${versionRows}
</tbody></table></div>

        <h2 id="reproduce" class="text-2xl font-bold text-white mt-10 mb-3">Run it yourself</h2>
        <pre><code class="language-bash">git clone ${REPO}
cd biolang-samples
./run-all.sh        # or .\\run-all.ps1 on Windows</code></pre>
        <p class="text-slate-400">The repository's README lists what each language needs installed.</p>
    </main>
  </div>
  <div data-component="footer" data-base-path="../.."></div>
  <script src="../../js/main.js"></script>
  <script src="../../js/copy-code.js"></script>
</body>
</html>
`;

// The home page tile, between markers in index.html.
const tile = `<!-- validation:start (generated by scripts/generate-validation-report.mjs) -->
        <a href="/docs/examples/sdk-validation.html" class="bg-slate-800/60 rounded-lg p-5 text-center hover:bg-slate-800 transition-colors">
          <div class="text-2xl font-bold text-green-400">${num(samples.length)}</div>
          <div class="text-sm text-slate-300 mt-1">Samples, bl and every SDK</div>
          <div class="text-xs text-slate-500">${num(passed)} of ${num(checked)} runs match</div>
        </a>
        <!-- validation:end -->`;

const pagePath = join(root, "docs", "examples", "sdk-validation.html");
const indexPath = join(root, "index.html");
const index = readFileSync(indexPath, "utf8");
const re = /<!-- validation:start[\s\S]*?<!-- validation:end -->/;
if (!re.test(index)) {
  console.error("index.html has no <!-- validation:start --> ... <!-- validation:end --> markers.");
  process.exit(2);
}
const newIndex = index.replace(re, tile);

if (check) {
  const stale = [];
  if (!existsSync(pagePath) || readFileSync(pagePath, "utf8") !== page) stale.push("docs/examples/sdk-validation.html");
  if (newIndex !== index) stale.push("index.html (validation tile)");
  if (stale.length) {
    console.error(`Stale: ${stale.join(", ")}. Run: node scripts/generate-validation-report.mjs`);
    process.exit(1);
  }
  console.log("validation report is current");
} else {
  writeFileSync(pagePath, page);
  writeFileSync(indexPath, newIndex);
  console.log(`wrote docs/examples/sdk-validation.html: ${samples.length} samples, ${passed}/${checked} runs match`);
}
