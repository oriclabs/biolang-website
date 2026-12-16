/**
 * Writes js/playground-sdk-examples.json, the examples the Playground shows
 * when another language than BioLang is chosen. They are the scripts of
 * oriclabs/biolang-samples, whose CI runs each one in every SDK and checks
 * its output against expected/: the Playground shows that code, unchanged,
 * and that expected output.
 *
 *   BIOLANG_SAMPLES=../biolang-samples node scripts/build-playground-sdk.mjs [--check]
 *
 * Only samples that read no files and call no web service are taken, so the
 * JavaScript ones can run in the page. Commit the file it writes.
 *
 * The file records the samples commit it was built from; --check against a
 * checkout at another commit says so, rather than listing every example
 * that differs. Build from biolang-samples main.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const samples = path.resolve(process.env.BIOLANG_SAMPLES ?? path.join(repo, "..", "biolang-samples"));
const check = process.argv.includes("--check");
const target = path.join(repo, "js", "playground-sdk-examples.json");
const read = (...parts) => fs.readFileSync(path.join(samples, ...parts), "utf8").replace(/\r\n/g, "\n");
const pascal = (name) => name.replace(/(?:^|_)(\w)/g, (_, c) => c.toUpperCase());

// In the order the menu lists them, with the name it shows.
const SAMPLES = [
  ["sequences/basics", "Sequence basics"],
  ["sequences/translation", "Translation"],
  ["sequences/kmers_motifs", "K-mers and motifs"],
  ["sequences/protein", "Protein sequences"],
  ["sequences/alignment", "Pairwise alignment"],
  ["tables/verbs", "Table verbs"],
  ["tables/joins_pivot_missing", "Joins, pivots and missing values"],
  ["stats/descriptive", "Descriptive statistics"],
  ["stats/tests", "Hypothesis tests"],
  ["stats/correlation_regression", "Correlation and regression"],
  ["stats/multivariate", "Matrices, PCA and k-means"],
  ["core/utilities", "Small utilities"],
];

const GROUPS = { sequences: "Sequences", tables: "Tables", stats: "Statistics", core: "Core" };

// `file` is where the script is in the samples repository.
const LANGUAGES = [
  { key: "javascript", name: "JavaScript", file: (a, f) => `javascript/${a}/${f}.mjs` },
  { key: "python", name: "Python", file: (a, f) => `python/${a}/${f}.py` },
  { key: "r", name: "R", file: (a, f) => `r/${a}/${f}.R` },
  { key: "csharp", name: "C#", file: (a, f) => `dotnet/${pascal(a)}/${pascal(f)}.cs` },
  { key: "go", name: "Go", file: (a, f) => `go/${a}/${f}/main.go` },
  { key: "dart", name: "Dart", file: (a, f) => `dart/bin/${a}/${f}.dart` },
  { key: "c", name: "C", file: (a, f) => `c/${a}/${f}.c` },
];

// Run-all's names for the languages, for the command that runs one sample.
const RUN_ALL = { javascript: "javascript", python: "python", r: "r", csharp: "dotnet", go: "go", dart: "dart", c: "c" };

// The first sentence of the comment at the top of the BioLang version.
function summarize(source) {
  const lines = [];
  for (const line of source.split("\n")) {
    if (!line.startsWith("#")) break;
    lines.push(line.replace(/^#\s?/, ""));
  }
  // A list after a colon ("tests, with the variant of each stated: - t tests")
  // is detail; the words before it are the summary.
  const text = lines.join(" ").replace(/\s+/g, " ").trim().replace(/:\s+-\s.*$/, ".");
  const end = text.search(/\.(\s|$)/);
  if (!text || end < 0) throw new Error("no sentence at the top of the BioLang sample");
  return text.slice(0, end + 1);
}

const unsafe = /root\.mjs|data\/|node:|fetch\(|https?:/;
const examples = SAMPLES.map(([id, title]) => {
  const [area, file] = id.split("/");
  const summary = summarize(read("bl", area, `${file}.bl`));
  const code = {};
  const sources = {};
  for (const language of LANGUAGES) {
    const where = language.file(area, file);
    code[language.key] = read(where);
    sources[language.key] = where;
  }
  if (unsafe.test(code.javascript)) throw new Error(`${id}: the JavaScript version reads files or the web, so it cannot run in the page`);
  return {
    id,
    group: GROUPS[area],
    title,
    summary,
    expected: read("expected", area, `${file}.txt`),
    code,
    sources,
    run: Object.fromEntries(LANGUAGES.map((language) =>
      [language.key, `./run-all.sh --impl ${RUN_ALL[language.key]} --sample ${id}`])),
  };
});

// Modules the JavaScript samples import beside "biolang", by the name they use.
const modules = { "../lib/format.mjs": read("javascript", "lib", "format.mjs") };
for (const example of examples) {
  for (const [, name] of example.code.javascript.matchAll(/from\s+"([^"]+)"/g)) {
    if (name !== "biolang" && !(name in modules)) throw new Error(`${example.id} imports ${name}, which the Playground does not provide`);
  }
}

const commit = execFileSync("git", ["-C", samples, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
const data = {
  repository: "https://github.com/oriclabs/biolang-samples",
  commit,
  languages: LANGUAGES.map(({ key, name }) => ({ key, name })),
  modules,
  examples,
};
// Fetched only when someone picks a language other than BioLang.
const text = `${JSON.stringify({ written: "by scripts/build-playground-sdk.mjs from oriclabs/biolang-samples; do not edit", ...data })}\n`;

if (check) {
  const current = fs.existsSync(target) ? fs.readFileSync(target, "utf8").replace(/\r\n/g, "\n") : "";
  const built = current ? JSON.parse(current).commit : undefined;
  if (built && built !== commit) {
    console.error(`js/playground-sdk-examples.json was built from biolang-samples ${built.slice(0, 7)}; ${samples} is at ${commit.slice(0, 7)}. Check out ${built.slice(0, 7)} to check it, or rebuild from main.`);
    process.exit(1);
  }
  if (current !== text) {
    console.error("js/playground-sdk-examples.json is not what the samples give; run scripts/build-playground-sdk.mjs");
    process.exit(1);
  }
  console.log(`js/playground-sdk-examples.json is current (${examples.length} examples)`);
} else {
  fs.writeFileSync(target, text);
  console.log(`wrote js/playground-sdk-examples.json (${examples.length} examples, ${LANGUAGES.length} languages)`);
}
