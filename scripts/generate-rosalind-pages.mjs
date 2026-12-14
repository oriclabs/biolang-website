#!/usr/bin/env node
/**
 * Writes the Rosalind pages from the problem lists in the BioLang repository:
 *
 *   docs/examples/rosalind.html                       what is covered, how it
 *                                                     is checked, why the code
 *                                                     is not here, how to ask
 *   docs/examples/rosalind-<track>.html               every problem of a track
 *
 * Rosalind asks that solutions not be published outside its site, so the
 * BioLang solutions are kept in a private repository and these pages carry no
 * code. They are built from each track's packs/rosalind-<track>/pack.toml
 * alone (id, title, link, status, whether the answer is asserted, notes),
 * which the BioLang repository keeps public. Nothing here reads a solution.
 *
 *   node scripts/generate-rosalind-pages.mjs           write the pages
 *   node scripts/generate-rosalind-pages.mjs --check   exit 1 if a page is stale
 *
 * The BioLang source is BIOLANG_SOURCE, or ../biolang next to this repository.
 * The manifests are parsed with BioLang's own reader
 * (scripts/lib/pack-manifest.mjs), so the counts here are the counts its CI
 * checks.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const biolangRoot = process.env.BIOLANG_SOURCE
  ? path.resolve(process.env.BIOLANG_SOURCE)
  : path.resolve(repo, "..", "biolang");
const checkMode = process.argv.includes("--check");
const OUT_DIR = path.join(repo, "docs", "examples");

// The address the BioLang packages name as their maintainer (Cargo.toml
// authors, the R package's Authors@R), and privacy.html gives for questions.
const CONTACT = "oriclabsau@gmail.com";
const CI_URL = "https://github.com/oriclabs/biolang/actions/workflows/ci.yml";
const CI_BADGE = "https://github.com/oriclabs/biolang/actions/workflows/ci.yml/badge.svg";
const FAQ_SENTENCE = "please do not publish your code outside of the Rosalind website.";

// In the order the home page shows them.
const TRACKS = [
  { id: "rosalind-armory", short: "Armory", name: "Bioinformatics Armory" },
  { id: "rosalind-algorithmic-heights", short: "Algorithmic Heights", name: "Algorithmic Heights" },
  { id: "rosalind-stronghold", short: "Stronghold", name: "Bioinformatics Stronghold" },
  { id: "rosalind-textbook", short: "Textbook Track", name: "Bioinformatics Textbook Track" },
];

const readerPath = path.join(biolangRoot, "scripts", "lib", "pack-manifest.mjs");
if (!fs.existsSync(readerPath)) {
  console.error(`No BioLang source at ${biolangRoot}. Set BIOLANG_SOURCE to a biolang checkout.`);
  process.exit(2);
}
const { parsePackToml } = await import(pathToFileURL(readerPath).href);

const esc = (text) => String(text ?? "")
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Plain text with `code` spans, as HTML. */
function inline(text) {
  return String(text ?? "").split(/(`[^`\n]+`)/)
    .map((part) => (/^`[^`]+`$/.test(part) ? `<code>${esc(part.slice(1, -1))}</code>` : esc(part)))
    .join("");
}

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const link = (href, label, external = false) =>
  `<a href="${esc(href)}"${external ? ' target="_blank" rel="noopener"' : ""} class="text-violet-400 hover:text-violet-300">${label}</a>`;

// ── Data ────────────────────────────────────────────────────────────────────

/** Why a problem asserts nothing. */
function notAssertedReason(problem) {
  if (problem.network) {
    return "Queries NCBI live, and the records it reads change as GenBank is updated, so there is no fixed answer to assert. CI checks that it runs.";
  }
  return "Its answer is not asserted.";
}

/** The pack note, without repeating what the "checked" column already says. */
function noteFor(problem) {
  const parts = [];
  if (problem.status === "partial" && problem.blocked_on) parts.push(`Partial: ${problem.blocked_on}.`);
  if (problem.note) parts.push(problem.note);
  return parts.join(" ");
}

const tracks = TRACKS.map((track) => {
  const file = path.join(biolangRoot, "packs", track.id, "pack.toml");
  const manifest = parsePackToml(fs.readFileSync(file, "utf8"), `packs/${track.id}/pack.toml`);
  const problems = manifest.problem;
  const count = (test) => problems.filter(test).length;
  return {
    ...track,
    manifest,
    problems,
    total: problems.length,
    solved: count((p) => p.status === "solved"),
    partial: count((p) => p.status === "partial"),
    blocked: count((p) => p.status === "blocked"),
    asserted: count((p) => p.asserted),
    notAsserted: count((p) => !p.asserted),
    network: count((p) => p.network),
    sdks: count((p) => p.sdks),
  };
});

const sum = (key) => tracks.reduce((total, track) => total + track[key], 0);
const totals = {
  total: sum("total"),
  solved: sum("solved"),
  partial: sum("partial"),
  blocked: sum("blocked"),
  asserted: sum("asserted"),
  notAsserted: sum("notAsserted"),
};
const all = tracks.flatMap((track) => track.problems.map((problem) => ({ ...problem, track })));
const partials = all.filter((p) => p.status !== "solved");
const unasserted = all.filter((p) => !p.asserted);
const network = all.filter((p) => p.network);
const hermetic = all.filter((p) => p.asserted && !p.network);
const inSdks = all.filter((p) => p.sdks);
const sdkTracks = tracks.filter((t) => t.sdks);
const SDK_NAMES = "Python, R, JavaScript, React Native, C#, Go and Dart";
const statementsLicense = tracks[0].manifest.pack.statements_license;

const idList = (problems) => problems.map((p) => p.id).join(", ").replace(/, ([^,]*)$/, " and $1");

// ── Pages ───────────────────────────────────────────────────────────────────

function frame({ title, description, active, crumbs, body, previous, next }) {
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
</head>
<body class="bg-slate-950 text-slate-300">
  <!-- Generated by scripts/generate-rosalind-pages.mjs from packs/rosalind-*/pack.toml in the BioLang repository; do not edit. -->
  <div data-component="header" data-base-path="../.."></div>
  <div class="flex max-w-[90rem] mx-auto">
    <div data-component="nav" data-base-path="../.." data-active="${active}"></div>
    <main class="flex-1 min-w-0 px-6 lg:px-10 py-10">
      <nav class="mb-6 text-sm text-slate-500">
        <a href="../../index.html" class="hover:text-violet-400">Home</a><span class="mx-2">/</span>
        <a href="index.html" class="hover:text-violet-400">Examples</a><span class="mx-2">/</span>
${crumbs.map((c) => (c.href ? `        <a href="${c.href}" class="hover:text-violet-400">${esc(c.label)}</a><span class="mx-2">/</span>` : `        <span class="text-slate-300">${esc(c.label)}</span>`)).join("\n")}
      </nav>
      <article class="prose prose-invert max-w-none">
${body}
      </article>
      <nav class="mt-12 flex justify-between border-t border-slate-800 pt-6">
        ${previous ? link(previous.href, `&larr; ${esc(previous.label)}`) : "<span></span>"}
        ${next ? link(next.href, `${esc(next.label)} &rarr;`) : "<span></span>"}
      </nav>
    </main>
  </div>
  <div data-component="footer" data-base-path="../.."></div>
  <script src="../../js/main.js"></script>
</body>
</html>
`;
}

const TH = 'class="py-2 pr-4 font-semibold text-white"';
const TD = 'class="py-1.5 pr-4"';

function table(headings, rows) {
  return `<div class="not-prose overflow-x-auto"><table class="w-full text-sm border-collapse">
<thead><tr class="border-b border-slate-800 text-left">${headings.map((h) => `<th ${TH}>${h}</th>`).join("")}</tr></thead>
<tbody class="align-top">
${rows.map((cells) => `<tr class="border-b border-slate-900">${cells.map((c) => `<td ${TD}>${c}</td>`).join("")}</tr>`).join("\n")}
</tbody>
</table></div>`;
}

function contextPage() {
  const trackRows = tracks.map((t) => [
    link(`${t.id}.html`, esc(t.short)),
    String(t.total),
    String(t.solved),
    String(t.partial),
    String(t.asserted),
    String(t.notAsserted),
  ]);
  trackRows.push([
    "<strong>All four</strong>",
    `<strong>${totals.total}</strong>`,
    `<strong>${totals.solved}</strong>`,
    `<strong>${totals.partial}</strong>`,
    `<strong>${totals.asserted}</strong>`,
    `<strong>${totals.notAsserted}</strong>`,
  ]);

  const partialItems = partials.map((p) =>
    `<li><strong>${link(p.url, esc(p.id), true)}</strong> (${esc(p.title)}, ${esc(p.track.short)}): ${inline(p.blocked_on)}. Its assertion checks that result, not the one Rosalind publishes.</li>`).join("\n");
  const unassertedItems = unasserted.map((p) =>
    `<li><strong>${link(p.url, esc(p.id), true)}</strong> (${esc(p.title)}, ${esc(p.track.short)}): ${inline(p.note ?? notAssertedReason(p))}${p.note && p.network ? " CI checks that it runs." : ""}</li>`).join("\n");

  const body = `        <h1>Rosalind</h1>
        <p>${link("https://rosalind.info", "Rosalind", true)} is a set of bioinformatics problems used for teaching:
        each problem states its input and output, and publishes a small sample dataset with its answer.
        BioLang has a solution to every problem in four of its tracks, kept as an outside test of the
        language: the problems are not ours to choose, and the answers are not ours to mark.</p>

        <h2>Coverage</h2>
${table(["Track", "Problems", "Solved", "Partial", "Asserted", "Not assertable"], trackRows)}
        <p>&ldquo;Solved&rdquo; means the solution reproduces Rosalind's answer. &ldquo;Asserted&rdquo; means
        the solution carries a test of its answer: Rosalind's published answer, except for the partial problem
        below, whose test checks its own result. Each track's page lists every problem, with a link to it on
        rosalind.info.</p>

        <h3>Partial</h3>
        <ul>
${partialItems}
        </ul>

        <h3>Not assertable</h3>
        <ul>
${unassertedItems}
        </ul>

        <h2>How the answers are checked</h2>
        <p>Each solution runs on Rosalind's published sample dataset and carries <code>test_*</code> functions
        that assert Rosalind's published sample answer; <code>bl test</code> runs them. Where Rosalind accepts
        more than one correct answer, the test checks the property every correct answer has instead of one
        particular string.</p>
        <p>CI in the BioLang repository runs all ${totals.total} on every commit, with the <code>bl</code> built from
        that commit. ${hermetic.length} run with no network. The ${network.length} problems that call NCBI or UniProt
        (${idList(network)}) run against responses recorded from those services, so an outage cannot fail the
        build, and against the live services in a separate job that does not block it.</p>
        <p>The job is &ldquo;Rosalind (private solutions)&rdquo; in
        ${link(CI_URL, "the BioLang CI workflow", true)}. Its log is public and lists each problem with pass or
        fail; it never prints the code. The badge below is the status of that whole workflow on its default branch.</p>
        <p class="not-prose">${link(CI_URL, `<img src="${CI_BADGE}" alt="BioLang CI workflow status" loading="lazy">`, true)}</p>

        <h2 id="sdks">The same problems through the SDKs</h2>
        <p>${inSdks.length} of the ${totals.total} problems are also solved in ${SDK_NAMES}, each with the methods of that
        ${link("../tools/sdks.html", "SDK")} and no BioLang code:
        ${sdkTracks.map((t) => `${t.sdks} in ${link(`${t.id}.html`, `the ${esc(t.short)}`)}`).join(", ").replace(/, ([^,]*)$/, " and $1")}.
        They are the ones where BioLang's biology functions do the work, and each track's page marks them.</p>
        <p>CI builds each SDK from the commit, runs all ${inSdks.length} in it and compares ${inSdks.filter((p) => p.asserted).length}
        answers with Rosalind's, on the score alone where several alignments or paths are equally good.
        ${idList(inSdks.filter((p) => !p.asserted))} read NCBI records that change, so they run against recorded
        responses and have no lasting answer to compare. The React Native solutions run in Node over the same C library, not on a phone.
        They need BioLang 1.10.</p>

        <h2>Why the code is not here</h2>
        <p>Rosalind's FAQ, under &ldquo;Can I post my solutions somewhere?&rdquo;, says:</p>
        <blockquote><p>&ldquo;${esc(FAQ_SENTENCE.charAt(0).toUpperCase() + FAQ_SENTENCE.slice(1))}&rdquo;</p></blockquote>
        <p>So the solutions are kept in a private repository. They still run in public CI, so the results can be
        seen without the code being published. The problem list, each problem's status and notes stay public in
        the BioLang repository, under <code>packs/rosalind-*/pack.toml</code>, and these pages are generated
        from them.</p>

        <h2>Asking for a solution</h2>
        <p>If you teach with Rosalind or want to check your own answer, email us at
        <a href="mailto:${CONTACT}" class="text-violet-400 hover:text-violet-300">${CONTACT}</a> with the problem's ID.
        We will send the BioLang file for that problem, for personal or teaching use, and ask that you do not
        repost it.</p>

        <h2>Problem statements</h2>
        <p>${esc(statementsLicense)}</p>`;

  return frame({
    title: "Rosalind",
    description: `BioLang and the Rosalind problems: ${totals.total} problems in four tracks, ${totals.solved} solved and ${totals.partial} partial, ${totals.asserted} answers asserted and checked in CI on every commit. The solutions are kept private at Rosalind's request.`,
    active: "examples/rosalind",
    crumbs: [{ label: "Rosalind" }],
    body,
    previous: { href: "index.html", label: "All examples" },
    next: { href: `${tracks[0].id}.html`, label: tracks[0].short },
  });
}

function checkedCell(problem) {
  if (!problem.asserted) return `no &mdash; ${problem.network ? "queries NCBI live; see notes" : "not asserted"}`;
  if (problem.status !== "solved") return "its own result; see notes";
  if (problem.network) return "yes, against recorded responses";
  return "yes";
}

function trackPage(track, index) {
  const statusLine = [
    plural(track.total, "problem"),
    `${track.solved} solved`,
    ...(track.partial ? [`${track.partial} partial`] : []),
    ...(track.blocked ? [`${track.blocked} without a solution`] : []),
  ].join(", ");
  const ownResult = track.problems.filter((p) => p.asserted && p.status !== "solved").map((p) => p.id);
  const assertedLine = (track.notAsserted
    ? `${track.asserted} assert their answer; ${track.notAsserted} cannot, as their notes say.`
    : "Every one asserts Rosalind's published answer.")
    + (ownResult.length ? ` ${ownResult.join(" and ")} ${ownResult.length === 1 ? "is partial, and its test checks its" : "are partial, and their tests check their"} own result rather than Rosalind's.` : "");

  const rows = track.problems.map((p) => {
    const note = noteFor(p);
    const unassertedNote = p.asserted ? "" : (p.note ? "" : notAssertedReason(p));
    return [
      `<span id="${esc(p.id.toLowerCase())}" class="font-mono">${esc(p.id)}</span>`,
      link(p.url, esc(p.title), true),
      p.status === "solved" ? '<span class="text-emerald-300">solved</span>' : `<span class="text-amber-300">${esc(p.status)}</span>`,
      checkedCell(p),
      ...(track.sdks ? [p.sdks ? "all seven" : ""] : []),
      `<span class="text-slate-400">${inline([note, unassertedNote].filter(Boolean).join(" "))}</span>`,
    ];
  });

  const body = `        <h1>Rosalind: ${esc(track.name)}</h1>
        <p>The ${link(track.manifest.pack.list_url ?? "https://rosalind.info", esc(track.name), true)} track:
        ${esc(statusLine)}. ${esc(assertedLine)} CI runs every solution on each commit.${track.sdks ? ` ${track.sdks} are also solved in ${SDK_NAMES}, with the methods of each ${link("rosalind.html#sdks", "SDK")}.` : ""}</p>
        <p>The solutions are not published: Rosalind asks that they not be posted outside its site.
        ${link("rosalind.html", "The Rosalind page")} explains how they are checked and how to ask for one.</p>

${table(["ID", "Problem", "Status", "Checked against the answer", ...(track.sdks ? [link("rosalind.html#sdks", "SDKs")] : []), "Notes"], rows)}

        <p class="text-sm text-slate-500">${esc(statementsLicense)}</p>`;

  const previous = index === 0 ? { href: "rosalind.html", label: "Rosalind" } : { href: `${tracks[index - 1].id}.html`, label: tracks[index - 1].short };
  const next = index < tracks.length - 1 ? { href: `${tracks[index + 1].id}.html`, label: tracks[index + 1].short } : null;
  return frame({
    title: `Rosalind ${track.short}`,
    description: `Rosalind's ${track.name} in BioLang: ${statusLine}. ${assertedLine}`,
    active: `examples/${track.id}`,
    crumbs: [{ label: "Rosalind", href: "rosalind.html" }, { label: track.short }],
    body,
    previous,
    next,
  });
}

// ── Write or check ──────────────────────────────────────────────────────────

const pages = new Map([["rosalind.html", contextPage()]]);
tracks.forEach((track, index) => pages.set(`${track.id}.html`, trackPage(track, index)));

let stale = 0;
for (const [name, html] of pages) {
  const target = path.join(OUT_DIR, name);
  const current = fs.existsSync(target) ? fs.readFileSync(target, "utf8").replace(/\r\n/g, "\n") : null;
  if (current === html) continue;
  if (checkMode) {
    console.error(`docs/examples/${name} is ${current === null ? "missing" : "stale"}`);
    stale++;
  } else {
    fs.writeFileSync(target, html);
    console.log(`wrote docs/examples/${name}`);
  }
}
if (checkMode && stale) {
  console.error("Run: node scripts/generate-rosalind-pages.mjs");
  process.exit(1);
}
console.log(
  `${totals.total} problems: ${totals.solved} solved, ${totals.partial} partial, `
    + `${totals.asserted} asserted, ${totals.notAsserted} not assertable`
    + (checkMode ? "; pages are current" : ""),
);
