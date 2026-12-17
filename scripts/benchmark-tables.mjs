#!/usr/bin/env node
/**
 * The benchmark tables on benchmarks.html, rendered from the result summaries
 * the benchmark harness writes in the biolang repo
 * (benchmarks/results/summary_<platform>_<timestamp>.md).
 *
 * The tables used to be edited by hand, and the Linux tab kept a BioLang 0.3.0
 * run for months after the Windows tab and the home page had moved on. Now the
 * newest summary for each platform is the one source:
 *
 *   node scripts/benchmark-tables.mjs           check, exit 1 if a table is stale
 *   node scripts/benchmark-tables.mjs --write   rewrite the tables from the summaries
 *
 * The summaries are read from $BIOLANG_DIR, else _core (the deploy checkout),
 * else ../biolang (a sibling clone).
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const page = path.join(root, "benchmarks.html");

function biolangDir() {
  const candidates = [process.env.BIOLANG_DIR, path.join(root, "_core"), path.join(root, "..", "biolang")];
  const found = candidates.find((dir) => dir && existsSync(path.join(dir, "benchmarks", "results")));
  if (!found) throw new Error("benchmark results not found: set BIOLANG_DIR to a biolang checkout");
  return found;
}

/** The newest summary for a platform; timestamps sort as text. */
function latestSummary(dir, platform) {
  // The results sit in results/latest/<platform>; older releases had them in results.
  const base = path.join(dir, "benchmarks", "results");
  const latest = path.join(base, "latest", platform);
  const results = existsSync(latest) ? latest : base;
  const names = readdirSync(results)
    .filter((name) => name.startsWith(`summary_${platform}_`) && name.endsWith(".md"))
    .sort();
  if (!names.length) throw new Error(`no ${platform} summary in ${results}`);
  return path.join(results, names.at(-1));
}

function parseSummary(file) {
  const platform = {};
  const sections = [];
  let section = null;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const heading = line.match(/^## (.+)/);
    if (heading) {
      section = heading[1].trim() === "Platform" || heading[1].trim() === "Methodology"
        ? null
        : { title: heading[1].trim(), rows: [] };
      if (section) sections.push(section);
      continue;
    }
    const cells = line.split("|").slice(1, -1).map((cell) => cell.trim());
    if (cells.length === 2 && !section) platform[cells[0]] = cells[1];
    if (section && cells.length >= 4 && /^[\d.]+s$/.test(cells[1])) {
      const seconds = (cell) => (/^[\d.]+s$/.test(cell) ? Number(cell.slice(0, -1)) : null);
      section.rows.push({ task: cells[0], biolang: seconds(cells[1]), python: seconds(cells[2]), r: seconds(cells[3]) });
    }
  }
  return { platform, sections: sections.filter((s) => s.rows.length) };
}

/** Three decimals under a second, two above. */
function time(seconds) {
  return `${seconds.toFixed(seconds < 1 ? 3 : 2)}s`;
}

const cell = "py-2.5 px-4";

function speedup(row) {
  const ratio = row.python / row.biolang;
  // Within 15% either way is a tie at these run-to-run timings.
  if (ratio > 1 / 1.15 && ratio < 1.15) return `<td class="${cell}">~1.0x</td>`;
  if (ratio >= 1.1) return `<td class="${cell} text-green-400 font-semibold">${ratio.toFixed(1)}x</td>`;
  return `<td class="${cell} text-amber-400">Py ${(1 / ratio).toFixed(1)}x</td>`;
}

function renderRows(sections, indent) {
  const lines = [];
  sections.forEach((section, index) => {
    if (index > 0) lines.push("");
    lines.push(`<!-- ${section.title} -->`);
    lines.push(`<tr class="border-b border-slate-800/50 bg-slate-900/30"><td class="${cell} text-slate-400 font-semibold" colspan="5">${section.title}</td></tr>`);
    for (const row of section.rows) {
      const r = row.r == null
        ? `<td class="${cell} text-slate-600">&mdash;</td>`
        : `<td class="${cell} font-mono">${time(row.r)}</td>`;
      lines.push(`<tr class="border-b border-slate-800/50"><td class="${cell}">${row.task}</td>`
        + `<td class="${cell} text-violet-400 font-mono">${time(row.biolang)}</td>`
        + `<td class="${cell} font-mono">${time(row.python)}</td>${r}${speedup(row)}</tr>`);
    }
  });
  return lines.map((line) => (line ? indent + line : line)).join("\n");
}

function caption(platform, kind) {
  // The runner row ("GitHub Actions windows-2025 (image ...)") names the machine
  // better than the OS row: Windows Server 2025 and Windows 11 24H2 are both
  // build 26100, and "Linux 7.0.0-1020-azure" does not say Ubuntu.
  const runner = (platform.Runner ?? "").match(/GitHub Actions (\S+)/)?.[1];
  const build = Number((platform.OS.match(/10\.0\.(\d+)/) ?? [])[1]);
  let os;
  if (kind === "windows") {
    const server = runner?.match(/^windows-(\d{4})$/)?.[1];
    os = server ? `Windows Server ${server} (build ${build})` : build >= 22000 ? "Windows 11" : "Windows 10";
  } else {
    const ubuntu = runner?.match(/^ubuntu-([\d.]+)$/)?.[1];
    os = ubuntu ? `Ubuntu ${ubuntu}` : /WSL/.test(platform.OS) ? "Linux (WSL2)" : "Linux";
  }
  const where = runner ? ` on a GitHub-hosted runner (${runner})` : "";
  // "12th Gen Intel(R) Core(TM) i9-12900K" -> "Intel i9-12900K"; an AMD name
  // such as "AMD EPYC 7763 64-Core Processor" is left as it is.
  const cpu = platform.CPU.replace(/^\d+\w+ Gen /, "").replace(/\((R|TM)\)/g, "").replace(/\bCore\s+(?=i\d)/, "").replace(/\s+/g, " ").trim();
  // A runner is a VM: say how many virtual CPUs it had ("4", "2 cores / 4 threads").
  const threads = (platform.Cores ?? "").match(/(\d+) threads/)?.[1] ?? (platform.Cores ?? "").match(/^(\d+)$/)?.[1];
  const vcpu = runner && threads ? `, ${threads} vCPU` : "";
  const ram = `${Math.round(parseFloat(platform.RAM))} GB RAM`;
  const biolang = platform.BioLang.replace(/^bl\s+/, "");
  const month = new Date(platform.Date.replace(" ", "T")).toLocaleString("en-US", { month: "long", year: "numeric" });
  return `${os}${where} &mdash; ${cpu}${vcpu}, ${ram} &mdash; BioLang ${biolang}, Python ${platform.Python}, R ${platform.R} &mdash; measured ${month}`;
}

/** Replace the caption and tbody inside <div id="bench-<kind>">. */
function updateTab(html, kind, summary) {
  const start = html.indexOf(`<div id="bench-${kind}"`);
  if (start < 0) throw new Error(`benchmarks.html has no bench-${kind} tab`);
  const captionOpen = html.indexOf(">", html.indexOf("<p ", start)) + 1;
  const captionClose = html.indexOf("</p>", captionOpen);
  const bodyOpen = html.indexOf(">", html.indexOf("<tbody", start)) + 1;
  const bodyClose = html.indexOf("</tbody>", bodyOpen);
  const indent = (html.slice(bodyOpen).match(/\n([ \t]*)</) ?? [, "              "])[1];
  const bodyIndent = html.slice(html.lastIndexOf("\n", bodyClose) + 1, bodyClose);
  return html.slice(0, captionOpen) + caption(summary.platform, kind) + html.slice(captionClose, bodyOpen)
    + "\n" + renderRows(summary.sections, indent) + "\n" + bodyIndent + html.slice(bodyClose);
}

const dir = biolangDir();
const before = readFileSync(page, "utf8");
const newline = before.includes("\r\n") ? "\r\n" : "\n";
let after = before.replace(/\r\n/g, "\n");
const sources = [];
for (const kind of ["linux", "windows"]) {
  const file = latestSummary(dir, kind);
  sources.push(path.relative(dir, file).replaceAll("\\", "/"));
  after = updateTab(after, kind, parseSummary(file));
}
after = after.replace(/\n/g, newline);

// Prose that counts the tasks must agree with the tables.
const taskCount = parseSummary(latestSummary(dir, "linux")).sections
  .reduce((total, section) => total + section.rows.length, 0);
const countErrors = [];
for (const file of ["benchmarks.html", "index.html"]) {
  const text = readFileSync(path.join(root, file), "utf8");
  // "32 bioinformatics tasks", "All 32 tasks", "(32 tasks": the benchmark
  // table. The correctness suite ("cross-validate 9 tasks") is a separate set.
  for (const match of text.matchAll(/\b(\d+) bioinformatics tasks\b|\bAll (\d+) tasks\b|\((\d+) tasks\b|\b(\d+) Benchmarks\b/g)) {
    const count = Number(match[1] ?? match[2] ?? match[3] ?? match[4]);
    if (count !== taskCount) countErrors.push(`${file}: "${match[0]}", but the results hold ${taskCount} tasks`);
  }
}

// The highlight cards quote Linux rows; they must say what the table says.
const linuxRows = parseSummary(latestSummary(dir, "linux")).sections.flatMap((section) => section.rows);
const label = (text) => text.toLowerCase().replace(/\bpeak\b/g, "").replace(/\s+/g, " ").trim();
for (const file of ["benchmarks.html", "index.html"]) {
  const text = readFileSync(path.join(root, file), "utf8");
  const cards = /text-green-400[^"]*">(\d+(?:\.\d+)?)x<\/div>\s*<div[^>]*>([^<]+)<\/div>(?:\s*<div[^>]*>([\d.]+)s vs ([\d.]+)s \(Py\)<\/div>)?/g;
  for (const [, value, name, biolang, python] of text.matchAll(cards)) {
    const row = linuxRows.find((r) => label(r.task) === label(name));
    if (!row) {
      countErrors.push(`${file}: the card "${name}" names no task in the Linux results`);
      continue;
    }
    const expected = (row.python / row.biolang).toFixed(1);
    if (value !== expected) countErrors.push(`${file}: the card "${name}" says ${value}x, the results give ${expected}x`);
    if (biolang && (`${biolang}s` !== time(row.biolang) || `${python}s` !== time(row.python))) {
      countErrors.push(`${file}: the card "${name}" says ${biolang}s vs ${python}s, the results give ${time(row.biolang)} vs ${time(row.python)}`);
    }
  }
}
if (countErrors.length) {
  console.error(countErrors.join("\n"));
  process.exitCode = 1;
}

if (process.argv.includes("--write")) {
  if (after !== before) writeFileSync(page, after);
  console.log(`benchmarks.html ${after === before ? "already matches" : "rewritten from"} ${sources.join(" and ")}`);
} else if (after !== before) {
  console.error(`benchmarks.html does not match ${sources.join(" and ")}.\nRun: node scripts/benchmark-tables.mjs --write`);
  process.exitCode = 1;
} else {
  console.log(`benchmarks.html matches ${sources.join(" and ")}`);
}
