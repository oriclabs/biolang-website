#!/usr/bin/env node
// Builds conformance.html from conformance-files/nist-<version>.json, which
// conformance-files/nist.py writes. The other results come from public runs of
// the release and are listed here with their links.
//
//   node scripts/generate-conformance.mjs            write the page
//   node scripts/generate-conformance.mjs --check    exit 1 if stale
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const VERSION = "1.9.2";
const report = JSON.parse(readFileSync(join(root, `conformance-files/nist-${VERSION}.json`), "utf8"));
if (report.biolang !== VERSION) throw new Error(`the results are of BioLang ${report.biolang}`);

const RUNS = "https://github.com/oriclabs/biolang/actions/runs/";
const TREE = `https://github.com/oriclabs/biolang/tree/v${VERSION}/`;
const link = (href, text) => `<a href="${href}" class="text-violet-400 hover:text-violet-300 underline">${text}</a>`;
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const shown = (n) => new Date(n + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

const EVIDENCE = [
  ["Statistics", "NIST Statistical Reference Datasets", `${report.datasets_passed} of ${report.datasets_total} datasets`,
    `The released program, ${esc(report.system.split(" ")[0])}, ${shown(report.date)}. ${link("#nist", "Every score")}`],
  ["Documentation examples", "Python and R code for the same task", "200 of 201 with each",
    `Built from the release, Linux, 17 December 2026. ${link(RUNS + "50069917503", "Run")}. ${link("#failure", "The one that failed")}`],
  ["One-line answers", "Biopython and Bioconductor", "94 of 94 and 92 of 92",
    `The same run. Two of the 94 have no R version.`],
  ["Analysis tasks through the SDKs", "Biopython or Bioconductor", "14 of 14 in each of 5 SDKs",
    `The same run: Python, R, .NET, Go and Dart. ${link(TREE + "benchmarks/correctness", "Tasks")}`],
  ["Samples in every language", "Biopython and Bioconductor", "359 of 359 runs",
    `45 samples through bl, six SDKs and C, less the few an SDK cannot do; Windows, 21 December 2026. Two samples have no outside reference, so there the eight are compared with each other. ${link("docs/examples/sdk-validation.html", "Every sample")}`],
];

const worst = (d) => d.checks.filter((c) => c.digits !== null).reduce((a, b) => (b.digits < a.digits ? b : a));
const digits = (n) => n.toFixed(1);
const HOW = {
  "Summary statistics": "<code>mean</code> and <code>stdev</code>. The lag-1 autocorrelation is worked out in BioLang code.",
  "One-way ANOVA": "<code>anova</code>. SmLs07 to SmLs09 have 13 leading digits in common, so the subtraction leaves only three or four for any program that uses ordinary double precision.",
  "Linear regression": "<code>lm</code>. It always fits an intercept, so the two lines through the origin, NoInt1 and NoInt2, are worked out in BioLang code.",
  "Nonlinear regression": "<code>nls</code>, from both of NIST's starting points. NIST gives 11 digits here, so 11 is the most a score can be.",
};
const suites = [...new Set(report.datasets.map((d) => d.suite))];
const th = (t) => `<th scope="col" class="py-2 pr-4 font-semibold text-slate-300">${t}</th>`;
const table = (suite) => {
  const rows = report.datasets.filter((d) => d.suite === suite).map((d) => {
    const w = worst(d);
    const refused = d.checks.some((c) => c.status === "refused");
    return `          <tr class="border-b border-slate-800">
            <th scope="row" class="py-1.5 pr-4 font-normal text-slate-200">${d.dataset}</th>
            <td class="py-1.5 pr-4 text-slate-400">${d.observations.toLocaleString("en-US")}</td>
            <td class="py-1.5 pr-4 text-slate-200">${digits(w.digits)}</td>
            <td class="py-1.5 pr-4 text-slate-400">${w.required}</td>
            <td class="py-1.5 pr-4 text-slate-400">${esc(w.quantity)}</td>
            <td class="py-1.5 text-slate-200">${d.status === "pass" ? "Pass" : "Fail"}${refused ? `, ${link("#refused", "far start refused")}` : ""}</td>
          </tr>`;
  });
  return `      <h3 class="text-lg font-semibold text-white mt-8 mb-1">${suite}</h3>
      <p class="text-sm text-slate-400 mb-3">${HOW[suite]}</p>
      <div class="overflow-x-auto" tabindex="0" role="region" aria-label="${suite} results">
        <table class="w-full text-sm text-left whitespace-nowrap">
          <thead><tr class="border-b border-slate-700">${["Dataset", "Observations", "Lowest score", "Pass mark", "Quantity with the lowest score", "Result"].map(th).join("")}</tr></thead>
          <tbody>
${rows.join("\n")}
          </tbody>
        </table>
      </div>`;
};
const { pass, fail, refused } = report.checks;

const page = `<!DOCTYPE html>
<html lang="en" class="dark">
<head>
  <meta charset="utf-8">
  <script>if(localStorage.getItem("theme")==="light")document.documentElement.classList.remove("dark")</script>
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Conformance of BioLang ${VERSION} — BioLang</title>
  <meta name="description" content="BioLang ${VERSION} against NIST's certified statistics, Biopython and Bioconductor: every score, the failure, what is not tested, and how to run it yourself.">
  <link rel="icon" href="assets/favicon.svg">
  <link rel="stylesheet" href="assets/styles.css">
</head>
<body class="bg-slate-950 text-slate-300">
  <div data-component="header" data-base-path="."></div>
  <!-- Generated by scripts/generate-conformance.mjs. Do not edit by hand. -->
  <main class="max-w-4xl mx-auto px-6 pt-20 pb-16">
    <h1 class="text-3xl md:text-4xl font-bold text-white mb-4">Conformance of BioLang ${VERSION}</h1>
    <p class="text-slate-300 mb-3">
      What BioLang ${VERSION} answers, compared with answers that do not come from BioLang: values
      certified by NIST, and the results of Biopython and Bioconductor.
    </p>
    <p class="text-slate-400 mb-8">
      We ran these tests ourselves. NIST certifies its reference values. It has not reviewed or certified
      BioLang, and neither has anyone else.
    </p>

    <h2 class="text-2xl font-bold text-white mb-3">Results</h2>
    <div class="overflow-x-auto" tabindex="0" role="region" aria-label="Summary of results">
      <table class="w-full text-sm text-left">
        <thead class="hidden sm:table-header-group"><tr class="border-b border-slate-700">${["What", "Compared with", "Agree", "How it was run"].map(th).join("")}</tr></thead>
        <tbody>
${EVIDENCE.map(([a, b, c, d]) => `          <tr class="block sm:table-row py-3 sm:py-0 border-b border-slate-800 align-top">
            <th scope="row" class="block sm:table-cell sm:py-2.5 pr-4 font-semibold sm:font-normal text-slate-200">${a}</th>
            <td class="block sm:table-cell sm:py-2.5 pr-4 text-slate-400">${b}</td>
            <td class="block sm:table-cell sm:py-2.5 pr-4 text-white font-semibold">${c}</td>
            <td class="block sm:table-cell sm:py-2.5 text-slate-400">${d}</td>
          </tr>`).join("\n")}
        </tbody>
      </table>
    </div>

    <h2 id="failure" class="text-2xl font-bold text-white mt-12 mb-3">The one that failed</h2>
    <p class="text-slate-400">
      The language book's example that turns FASTQ into FASTA gave its records a <code>header</code>, but
      <code>write_fasta</code> needs an <code>id</code>. BioLang ${VERSION} stopped with
      &ldquo;record 1 has no id; its fields are header, seq&rdquo; and wrote no FASTA. The mistake was in our
      example, and it is corrected for the next release of the book.
    </p>

    <h2 class="text-2xl font-bold text-white mt-12 mb-3">Not tested yet</h2>
    <ul class="list-disc pl-5 space-y-1 text-slate-400">
      <li>File formats against the test files of htslib and bedtools.</li>
      <li>Variants against Genome in a Bottle.</li>
      <li>The NIST datasets through the SDKs and in the browser.</li>
      <li>The NIST datasets with the released program on Linux and macOS. The release's own tests ran them on Linux and Windows.</li>
    </ul>

    <h2 id="nist" class="text-2xl font-bold text-white mt-12 mb-3">NIST datasets</h2>
    <p class="text-slate-400 mb-3">
      NIST's ${link("https://www.itl.nist.gov/div898/strd/", "Statistical Reference Datasets")} exist to test
      statistics software. A score is the number of digits that agree with the certified value, at most 15.
      The tables show each dataset's lowest score. Pass marks were set in the release's tests, before this run.
    </p>
    <p class="text-slate-400">
      ${pass} results agree, ${fail === 0 ? "none fail" : `${fail} fail`} and ${refused} fits are refused. All of them:
      ${link(`conformance-files/nist-${VERSION}.csv`, "CSV")} or ${link(`conformance-files/nist-${VERSION}.json`, "JSON")},
      with the checksum of each NIST file.
    </p>
${suites.map(table).join("\n")}

    <h3 id="refused" class="text-lg font-semibold text-white mt-8 mb-1">The two refused fits</h3>
    <p class="text-slate-400">
      NIST gives a far and a near starting point for each nonlinear dataset. From the far one, BoxBOD leads
      to a flat region and MGH10 finds no minimum in 1,000 steps. <code>nls</code> stops with an error that
      says so and returns no fit. It solves both from the near one.
    </p>

    <h2 class="text-2xl font-bold text-white mt-12 mb-3">Run it yourself</h2>
    <p class="text-slate-400 mb-3">
      ${link("docs/getting-started/index.html", `Install BioLang ${VERSION}`)}, download
      ${link("conformance-files/nist.py", "nist.py")} and run it with Python 3.9 or later. It downloads the
      datasets, needs no packages and takes under a minute.
    </p>
    <pre class="bg-slate-900 border border-slate-800 rounded-lg p-4 text-sm text-slate-200 overflow-x-auto" tabindex="0"><code>python nist.py</code></pre>
    <p class="text-slate-400 mt-3">
      A result that differs from ours is worth ${link("https://github.com/oriclabs/biolang/issues", "reporting")}.
    </p>
  </main>
  <div data-component="footer" data-base-path="."></div>
  <script src="js/main.js"></script>
</body>
</html>
`;

const target = join(root, "conformance.html");
if (process.argv.includes("--check")) {
  if (readFileSync(target, "utf8").replace(/\r\n/g, "\n") !== page) {
    console.error("conformance.html is stale. Run: node scripts/generate-conformance.mjs");
    process.exit(1);
  }
  console.log("conformance.html matches its results");
} else {
  writeFileSync(target, page);
  console.log("conformance.html written");
}
