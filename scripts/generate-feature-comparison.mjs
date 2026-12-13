#!/usr/bin/env node
// Builds docs/examples/feature-comparison.html from
//   src/data/feature-comparison.json   the features, and what Biopython and Bioconductor have (by hand)
//   src/data/phone-samples.json        the samples that pass in the React Native app
//   the biolang-samples checkout       which functions each sample uses, and the results file
// "tested" is never written by hand: every function of the row must be in a sample that has an
// outside reference, and that sample must match in that SDK.
//
//   node scripts/generate-feature-comparison.mjs            write the page
//   node scripts/generate-feature-comparison.mjs --check    exit 1 if stale
//
// BIOLANG_SAMPLES and BIOLANG_SAMPLES_RESULTS are as for generate-validation-report.mjs.
// BIOLANG_PHONE_RESULTS: folders with a phone run's results.json (iPhone and Android, separated
// by commas), to refresh phone-samples.json.

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const samplesDir = resolve(process.env.BIOLANG_SAMPLES || join(root, "..", "biolang-samples"));
const json = (...p) => JSON.parse(readFileSync(join(...p), "utf8"));
const results = json(resolve(process.env.BIOLANG_SAMPLES_RESULTS || join(samplesDir, "results", "results.json")));
const features = json(root, "src", "data", "feature-comparison.json");
const phonePath = join(root, "src", "data", "phone-samples.json");
const REPO = "https://github.com/oriclabs/biolang-samples";

if (process.env.BIOLANG_PHONE_RESULTS) {
  const runs = process.env.BIOLANG_PHONE_RESULTS.split(",").map((d) => json(d, "results.json"));
  const passed = runs.map((r) => r.samples.filter((s) => /^match/.test(s.results["react-native"]?.status ?? "")).map((s) => `${s.area}/${s.name}`));
  const both = passed[0].filter((n) => passed.every((p) => p.includes(n))).sort();
  if (!both.length) throw new Error("no sample passes in the phone results");
  writeFileSync(phonePath, JSON.stringify({ run: runs[0].run, date: runs[0].run_date, systems: runs.map((r) => r.system), react_native: both }, null, 2) + "\n");
}
const phone = json(phonePath);

const SDKS = [["python", "Python"], ["r", "R"], ["javascript", "JavaScript"], ["react-native", "React Native"], ["dotnet", ".NET"], ["go", "Go"], ["dart", "Dart"], ["c", "C"]];
const all = new Set(json(samplesDir, "stress", "builtins", "metadata.json").builtins.map((b) => b.name));
// The WebAssembly package has fewer functions; the others have all of them.
const wasmList = json(samplesDir, "javascript", "node_modules", "biolang", "wasm-builtins.json").builtins;
const wasm = new Set(wasmList.map((b) => (typeof b === "string" ? b : b.name)));

const norm = (name) => name.replace(/-/g, "_");
const samples = results.samples
  .filter((s) => s.reference && s.reference !== "none")
  .map((s) => {
    const name = s.path.replace(/^catalogue\//, "").replace(/\.json$/, "");
    return { name, uses: new Set(json(samplesDir, s.path).builtins), results: s.results };
  });
const phonePassed = new Set(phone.react_native.map(norm));
const matches = (s, sdk) => (sdk === "react-native" ? phonePassed.has(norm(s.name)) : /^match/.test(s.results[sdk]?.status ?? ""));

const count = { tested: 0, yes: 0, rows: 0, testedRows: 0 };
function row(r) {
  const names = r.builtins.split(" ");
  for (const n of names) if (!all.has(n)) throw new Error(`${r.feature}: no function ${n}`);
  const cells = SDKS.map(([sdk]) => {
    if (sdk === "javascript" && names.some((n) => !wasm.has(n))) return "no";
    return names.every((n) => samples.some((s) => s.uses.has(n) && matches(s, sdk))) ? "tested" : "yes";
  });
  // The sample to show: the one that uses the most of the row's functions, and the smallest of those.
  const [sample] = samples
    .map((s) => [s, names.filter((n) => s.uses.has(n)).length])
    .filter(([, n]) => n)
    .sort((a, b) => b[1] - a[1] || a[0].uses.size - b[0].uses.size)[0] ?? [];
  count.rows++;
  if (cells.includes("tested")) count.testedRows++;
  return { cells, names, sample: cells.includes("tested") ? sample.name : null };
}

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const LINK = 'class="text-violet-400 hover:text-violet-300"';
const no = (instead) => `<span class="text-slate-500">no${instead ? `; ${esc(instead)}` : ""}</span>`;
function biopython(r) {
  if (!r.biopython) return no(r.other);
  const parts = r.biopython.split(".");
  // Bio.SeqIO.parse is documented on the page of the module, Bio.SeqIO.
  const page = r.biopython.startsWith("Bio.Restriction") ? "Bio.Restriction" : parts.slice(0, r.module ?? parts.length - 1).join(".");
  return `<a href="https://biopython.org/docs/latest/api/${page}.html" ${LINK}>${esc(parts.at(-1)).replace(/_|(?<=[a-z])(?=[A-Z])/g, "$&<wbr>")}</a>`;
}
function bioconductor(r) {
  if (r.bioc) return `<a href="https://bioconductor.org/packages/${r.bioc.split("::")[0]}" ${LINK}>${esc(r.bioc.split("::")[0])}</a>`;
  if (!r.r) return no();
  const [pkg] = r.r.split("::");
  return no(pkg === "stats" ? "base R" : `${pkg} on CRAN`);
}
const CELL = {
  tested: '<td class="py-1.5 pr-3 text-emerald-400 font-semibold">tested</td>',
  yes: '<td class="py-1.5 pr-3">yes</td>',
  no: '<td class="py-1.5 pr-3 text-slate-500">no</td>',
};
const th = (t) => `<th scope="col" class="py-2 pr-3 font-semibold text-white">${t}</th>`;
// The same widths in every table, so the columns line up down the page.
const COLUMNS = `<colgroup><col style="width:20%"><col style="width:14%"><col style="width:12%">${SDKS.map(([k]) => `<col${k === "javascript" ? ' style="width:8.5%"' : k === "react-native" ? ' style="width:7%"' : ""}>`).join("")}</colgroup>\n`;
const table = (heads, rows) => `        <div class="not-prose overflow-x-auto"><table class="w-full text-sm border-collapse"${heads.length > 3 ? ' style="table-layout:fixed;min-width:60rem"' : ""}>
${heads.length > 3 ? COLUMNS : ""}<thead><tr class="border-b border-slate-800 text-left align-bottom">${heads.map(th).join("")}</tr></thead>
<tbody>
${rows.join("\n")}
</tbody></table></div>`;
const id = (t) => t.toLowerCase().replace(/[^a-z]+/g, "-").replace(/-$/, "");

const body = features.sections.map((s) => {
  const h = `        <h2 id="${id(s.title)}" class="text-2xl font-bold text-white mt-10 mb-3">${esc(s.title)}</h2>\n`;
  if (s.gap)
    return h + `        <p class="text-slate-400 mb-4">Use one of these for the job, and BioLang beside it if you like: the Python and R packages work in the same program as Biopython and Bioconductor. This list is not complete. Bioconductor alone has more than 2,000 packages.</p>\n` +
      table(["Feature", "Biopython", "Bioconductor"], s.rows.map((r) => `<tr class="border-b border-slate-900"><td class="py-1.5 pr-3">${esc(r.feature)}</td><td class="py-1.5 pr-3">${biopython(r)}</td><td class="py-1.5 pr-3">${bioconductor(r)}</td></tr>`));
  return h + table(["Feature", "Biopython", "Bioconductor", ...SDKS.map(([, n]) => n)], s.rows.map((r) => {
    const x = row(r);
    const under = `<code>${x.names.join("</code>, <code>")}</code>${x.sample ? ` (<a href="${REPO}/blob/main/catalogue/${x.sample}.json" ${LINK}>sample</a>)` : ""}`;
    return `<tr class="border-b border-slate-900 align-top"><td class="py-1.5 pr-3">${esc(r.feature)}<div class="text-xs text-slate-500">${under}</div>${r.note ? `<div class="text-xs text-amber-400 mt-1">${esc(r.note)}</div>` : ""}</td><td class="py-1.5 pr-3 break-words">${biopython(r)}</td><td class="py-1.5 pr-3 break-words">${bioconductor(r)}</td>${x.cells.map((c) => CELL[c]).join("")}</tr>`;
  }));
}).join("\n\n");

const num = (n) => n.toLocaleString("en-US");
const page = `<!DOCTYPE html>
<html lang="en" class="dark">
<head>
  <meta charset="utf-8">
  <script>if(localStorage.getItem("theme")==="light")document.documentElement.classList.remove("dark")</script>
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>BioLang, Biopython and Bioconductor compared &mdash; BioLang</title>
  <meta name="description" content="Feature by feature: what Biopython, Bioconductor and each BioLang SDK can do, which answers have been compared, and what BioLang can't do yet.">
  <link rel="icon" href="../../assets/favicon.svg">
  <link rel="stylesheet" href="../../assets/styles.css">
</head>
<body class="bg-slate-950 text-slate-300">
  <!-- Generated by scripts/generate-feature-comparison.mjs. Do not edit by hand. -->
  <div data-component="header" data-base-path="../.."></div>
  <div class="flex max-w-[90rem] mx-auto">
    <div data-component="nav" data-base-path="../.." data-active="examples/feature-comparison"></div>
    <main class="flex-1 min-w-0 px-6 py-10">
      <div class="max-w-3xl">
      <h1 class="text-4xl font-bold text-white mb-3">BioLang, Biopython and Bioconductor compared</h1>
      <p class="text-lg text-slate-400 mb-4">
        ${count.rows} common jobs: whether Biopython and Bioconductor do them, and whether you can do them from each
        BioLang SDK.
      </p>
      <ul class="text-slate-400 mb-4 space-y-1 list-disc pl-5">
        <li><strong class="text-emerald-400">tested</strong>: a sample does this in that language, and its answer is the same as that of Biopython, Bioconductor, or the Python and R functions people use with them. ${count.testedRows} of the ${count.rows} jobs are tested this way.</li>
        <li><strong class="text-slate-300">yes</strong>: the SDK has it, but no sample compares it yet.</li>
        <li><strong class="text-slate-300">no</strong>: not there. For Biopython and Bioconductor, the name after it is what people often use instead.</li>
      </ul>
      <p class="text-slate-400 mb-4">
        Every SDK has all ${num(all.size)} BioLang functions, except JavaScript, which has ${num(wasm.size)}: it runs in web
        pages too, so it can't write files or start programs, and of the online databases it has NCBI and a few
        others. <em>Tested</em> comes
        from <a href="sdk-validation.html" ${LINK}>the test results</a> of ${esc(results.run_date)}, on Windows, macOS and Linux;
        React Native was tested on an iPhone simulator and an Android emulator. The Biopython and Bioconductor columns were
        checked by hand on ${features.checked}, against Biopython 1.87 and Bioconductor 3.22. If something there is wrong or
        missing, please <a href="https://github.com/oriclabs/biolang-website/issues" ${LINK}>tell us</a>.
        <a href="#${id(features.sections.at(-1).title)}" ${LINK}>What BioLang can't do</a> is at the end.
      </p>
      </div>

${body}

    </main>
  </div>
  <div data-component="footer" data-base-path="../.."></div>
  <script src="../../js/main.js"></script>
</body>
</html>
`;

const out = join(root, "docs", "examples", "feature-comparison.html");
if (process.argv.includes("--check")) {
  if (!existsSync(out) || readFileSync(out, "utf8").replace(/\r\n/g, "\n") !== page) {
    console.error("Stale: docs/examples/feature-comparison.html. Run: node scripts/generate-feature-comparison.mjs");
    process.exit(1);
  }
  console.log("the feature comparison is current");
} else {
  writeFileSync(out, page);
  console.log(`wrote docs/examples/feature-comparison.html: ${count.rows} features, ${count.testedRows} tested`);
}
