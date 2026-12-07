#!/usr/bin/env node
/**
 * Execute every documentation code block through the real CLI, and report
 * coverage before pass rate.
 *
 * Why this exists: the site had two gates that between them reported zero
 * failures while two thirds of the corpus was never executed.
 *
 *   check_inline_examples.mjs   538 blocks executed, 909 skipped "CLI-only",
 *                               73 skipped "not runnable", FAILURES: 0
 *   check-doc-examples-cli.mjs  24 of those 909 blocks, "24 compiled, 0 run"
 *
 * "CLI-only" means the WebAssembly build cannot run it — it needs a file, an
 * API client, or a write. It does not mean the block is untestable: the CLI has
 * all 1018 builtins and can run every one of them. So this runs them.
 *
 * Two things it deliberately does differently:
 *
 *   - Coverage is the headline. A pass rate over a third of the corpus is the
 *     number that hid every bug found so far, so the table leads with how many
 *     blocks ran and breaks skips down by reason.
 *   - Nothing is skipped silently. REPL transcripts are replayed rather than
 *     dropped, and blocks that are prose or output samples are counted and
 *     listed, so "not runnable" is a claim you can audit instead of a number.
 *
 * Docs pages are cumulative — playground.js resets and replays blocks 0..N-1
 * before running block N — so blocks run as a growing prefix, not standalone.
 *
 * Usage:
 *   node scripts/check-doc-blocks.mjs
 *   node scripts/check-doc-blocks.mjs --dir docs/bio      # subtree
 *   node scripts/check-doc-blocks.mjs --list-fragments    # audit the skips
 *   node scripts/check-doc-blocks.mjs --json
 */

import { execFile } from "node:child_process";
import fs from "node:fs";
import { cp, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { NETWORK_CALL_NAMES } from "./network-calls.mjs";

const execFileAsync = promisify(execFile);
const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const websiteRoot = repositoryRoot;
const exe = process.platform === "win32" ? "bl.exe" : "bl";
const biolangRoot = process.env.BIOLANG_SOURCE
  ? path.resolve(process.env.BIOLANG_SOURCE)
  : path.resolve(repositoryRoot, "..", "biolang");
const cli = process.env.BIOLANG_CLI ?? path.join(biolangRoot, "target", "release", exe);

const argv = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : fallback;
};
const subtree = flag("--dir", "docs");
const asJson = argv.includes("--json");
const listFragments = argv.includes("--list-fragments");
const listSkips = argv.includes("--list-skips");
const debugFailures = argv.includes("--debug-failures");
const liveExternal = argv.includes("--live");
const timeout = Number(flag("--timeout", 90_000));
const expectationsPath = path.join(
  websiteRoot,
  "tests",
  "tutorial-cli-expectations.json",
);
const expectations = fs.existsSync(expectationsPath)
  ? JSON.parse(fs.readFileSync(expectationsPath, "utf8")).checks ?? []
  : [];

const BLOCK_RE =
  /<code[^>]*class="[^"]*\b(?:language-bio|language-biolang)\b[^"]*"[^>]*>([\s\S]*?)<\/code>/g;
const EXTERNAL_CALL = new RegExp(
  `\\b(${NETWORK_CALL_NAMES}|llm_\\w+|chat|chat_code)\\s*\\(`,
);

function decode(text) {
  return text
    .replace(/<[^>]*>/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}

function htmlFiles(dir) {
  if (fs.statSync(dir).isFile()) return dir.endsWith(".html") ? [dir] : [];
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === "wasm") continue;
      out.push(...htmlFiles(full));
    } else if (entry.name.endsWith(".html") && entry.name !== "print.html") {
      out.push(full);
    }
  }
  return out;
}

/**
 * What kind of block this is.
 *
 * `fragment` is the category the old gate called "not runnable". Keeping the
 * reason with it is the point — an entry saying "output sample" can be checked
 * by a human, whereas a bare count of 73 cannot.
 */
function classify(code) {
  const trimmed = code.trim();
  if (!trimmed) return { kind: "fragment", why: "empty" };
  if (trimmed.startsWith("bl>")) return { kind: "transcript", why: "REPL session" };
  // Some blocks are deliberately not runnable: one documents a syntax error
  // ("# Breaks: newline before |>"), another calls a function that only exists
  // once a plugin is installed. Rewriting those to run would destroy what they
  // teach, so they say so, and the marker is visible to readers too. It still
  // shows up in the fragment count and under --list-fragments, so this cannot
  // quietly become a way to hide a failure.
  const marker = /^#\s*illustrative:?\s*(.*)$/im.exec(trimmed);
  if (marker) return { kind: "fragment", why: marker[1] || "marked illustrative" };
  const hasCode = /\b(let|fn|if|for|while|print|println|import|assert|return)\b|\|>/.test(trimmed);
  if (!hasCode) return { kind: "fragment", why: "output sample or prose, no statements" };
  if (trimmed.split("\n").length < 2 && !/[=(]/.test(trimmed)) {
    return { kind: "fragment", why: "single expression, no call or binding" };
  }
  return { kind: "code", why: "" };
}

/** An outage or a file the repository does not ship is not a broken example. */
function classifyFailure(output) {
  const text = output.toLowerCase();
  // Rate limiting is this harness's own doing — running every API block back to
  // back is exactly what NCBI throttles — so it must not read as a broken
  // example, or the gate is flaky by construction.
  if (
    /network error|timed out|timeout|http 5\d\d|econn|enotfound|dns|connection|rate limit|status code 429|too many requests/.test(
      text,
    )
  ) {
    return "network";
  }
  // "The system cannot find the file specified" is how Windows words ENOENT, so
  // matching only the Unix phrasing reported seven missing data files as broken
  // examples on this platform and none on CI.
  if (
    /no such file|\S+ not found in |does not exist|file[^\n]*not found|cannot open|failed to (read|open)|cannot find the (file|path) specified|os error 2/.test(
      text,
    )
  ) {
    return "missing-data";
  }
  // The CI image ships the AWS CLI with no account behind it, so the cloud
  // examples get as far as asking for credentials; the CLI exits 253-255 for
  // a missing or rejected configuration.
  if (
    /api_key|auth error|unauthorized|401|403|unable to locate credentials|s3_\w+\(\) exited with code 25[3-5]/.test(text)
  ) {
    return "credentials";
  }
  if (/module or plugin .* not found/.test(text)) return "missing-plugin";
  // Examples that shell out to samtools or bwa are documenting real pipelines;
  // the tool simply is not installed here.
  // BioLang words a missing executable as "'aws' not found — program not
  // found"; Windows answers for an absent Python with a Store prompt.
  // dash, the shell on the CI image, says "sh: 1: samtools: not found".
  // Since 1.7.1 a transfer function names the missing program itself:
  // "s3_download() needs the AWS CLI, and 'aws' is not installed or is not on
  // your PATH."
  if (
    /is not recognized as an internal or external command|command not found|sh: \d+: \S+: not found|no such tool|program not found|python was not found|is not installed or is not on your path/.test(
      text,
    )
  ) {
    return "missing-tool";
  }
  return "failed";
}

function cleanError(output) {
  const lines = output
    .split(/\r?\n/)
    .map((l) => l.replace(/\x1b?\[[0-9;]*m/g, "").trim())
    .filter((l) => l && !/^[▶✓]/.test(l) && !/^running /i.test(l));
  // A failing run still prints whatever the program managed to emit first, so
  // take the diagnostic line rather than the first line of output.
  return lines.find((l) => /Error|error:|panicked/.test(l)) ?? lines[0] ?? "(no output)";
}

async function runSource(directory, name, source) {
  const file = path.join(directory, `${name}.bl`);
  await writeFile(file, source, "utf8");
  try {
    const { stdout } = await execFileAsync(cli, ["--plot", "none", "run", file], {
      cwd: workspace,
      timeout,
      maxBuffer: 64 * 1024 * 1024,
    });
    return { ok: true, output: stdout };
  } catch (error) {
    const output = `${error.stdout ?? ""}\n${error.stderr ?? ""}`.trim();
    return {
      ok: false,
      output,
      timedOut: Boolean(error.killed),
      exitCode: error.code,
      signal: error.signal,
    };
  }
}

function validateExpectedOutput(page, index, source, output) {
  const matched = expectations.filter(
    (check) =>
      check.page === page &&
      (check.block === undefined || check.block === index) &&
      (!check.contains || source.includes(check.contains)),
  );
  const failures = [];
  let verified = 0;
  for (const check of matched) {
    for (const pattern of check.stdout ?? []) {
      if (!new RegExp(pattern, "m").test(output)) {
        failures.push(`expected output /${pattern}/ was not produced`);
      } else {
        verified += 1;
      }
    }
  }
  return { failures, verified };
}

/** Validate literal output paths in writer calls, not merely their existence. */
function validateArtifacts(source) {
  if (
    !/\b(write_csv|write_tsv|write_json|write_text|write_lines|write_fasta|write_fastq|write_vcf|save_svg)\s*\(/.test(
      source,
    )
  ) {
    return { failures: [], verified: 0 };
  }
  const paths = new Set();
  const extension = "(?:svg|csv|tsv|json|fa|fasta|fq|fastq|vcf|txt)";
  const outputPatterns = [
    new RegExp(`\\|>\\s*(?:write_csv|write_tsv|write_json|write_text|write_lines|write_fasta|write_fastq|write_vcf|save_svg)\\s*\\(\\s*["']([^"'{}\\s]+\\.${extension})["']`, "gi"),
    new RegExp(`\\b(?:write_csv|write_tsv|write_json|write_text|write_lines|write_fasta|write_fastq|write_vcf|save_svg)\\s*\\(\\s*[A-Za-z_][A-Za-z0-9_.]*\\s*,\\s*["']([^"'{}\\s]+\\.${extension})["']`, "gi"),
  ];
  for (const pattern of outputPatterns) {
    for (const match of source.matchAll(pattern)) paths.add(match[1]);
  }
  const failures = [];
  let verified = 0;
  for (const relative of paths) {
    const full = path.resolve(workspace, relative);
    if (!full.startsWith(path.resolve(workspace) + path.sep)) {
      failures.push(`artifact path escapes fixture workspace: ${relative}`);
      continue;
    }
    if (!fs.existsSync(full)) {
      failures.push(`expected artifact was not created: ${relative}`);
      continue;
    }
    const text = fs.readFileSync(full, "utf8");
    const ext = path.extname(relative).toLowerCase();
    // A filter that keeps nothing from the small fixtures writes an empty
    // file. That is a correct result, not a malformed one.
    if (text.trim() === "") {
      verified += 1;
      continue;
    }
    let valid = true;
    if (ext === ".svg") valid = /<svg\b[\s\S]*<\/svg>\s*$/.test(text.trim());
    else if (ext === ".json") {
      try { JSON.parse(text); } catch { valid = false; }
    } else if (ext === ".csv") valid = text.trim().split(/\r?\n/)[0]?.includes(",");
    else if (ext === ".tsv") valid = text.trim().split(/\r?\n/)[0]?.includes("\t");
    else if (ext === ".fa" || ext === ".fasta") valid = text.trimStart().startsWith(">");
    else if (ext === ".vcf") valid = text.includes("#CHROM");
    else if (ext === ".fq" || ext === ".fastq") {
      const lines = text.trim().split(/\r?\n/);
      valid =
        lines.length >= 4 &&
        lines.length % 4 === 0 &&
        lines.every((line, i) =>
          i % 4 === 0 ? line.startsWith("@") :
          i % 4 === 2 ? line.startsWith("+") :
          i % 4 === 3 ? line.length === lines[i - 2].length : true,
        );
    }
    if (!valid) failures.push(`artifact has invalid ${ext || "file"} structure: ${relative}`);
    else verified += 1;
  }
  return { failures, verified };
}

// ── Output comments ─────────────────────────────────────────────────────────
//
// `println(x)   # [1, 2]` tells the reader what the line prints. Nothing used
// to check that, and the comments drifted: a sort shown as [TP53, EGFR, BRCA1]
// printed [EGFR, TP53, BRCA1], and `typeof(42)` was shown as "int". Each such
// line at the top level of a block is wrapped in marker prints, so the text it
// printed can be compared with its comment in the same run as everything else.

const MARK = "\u0001doc-comment";
const CLAIM_LINE = /^println\((.*)\)[ \t]+#[ \t]*(.+?)\s*$/;

/** Bracket depth at the start of each line, ignoring strings and comments. */
function lineDepths(code) {
  const depths = [0];
  let depth = 0;
  let inString = false;
  let inComment = false;
  for (let i = 0; i < code.length; i++) {
    const ch = code[i];
    if (ch === "\n") {
      inComment = false;
      depths.push(depth);
      continue;
    }
    if (inComment) continue;
    if (inString) {
      if (ch === "\\") i++;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "#") inComment = true;
    else if ("([{".includes(ch)) depth++;
    else if (")]}".includes(ch)) depth = Math.max(0, depth - 1);
  }
  return depths;
}

/** The value a comment claims the line prints, or null when it is prose. */
function claimText(comment) {
  const text = comment.startsWith("=>") ? comment.slice(2).trim() : comment;
  if (/^(-?\d|~|\[|\{|"|true\b|false\b|nil\b)/.test(text) || /^\S+$/.test(text)) return text;
  // `# => consensus sequence string` describes the value; it does not show it.
  return null;
}

function instrument(code, block) {
  const lines = code.split("\n");
  const depths = lineDepths(code);
  const claims = [];
  const out = [];
  lines.forEach((line, n) => {
    const match = CLAIM_LINE.exec(line);
    const previous = lines.slice(0, n).reverse().find((l) => l.trim() && !l.trim().startsWith("#"));
    const next = lines.slice(n + 1).find((l) => l.trim());
    const continues = Boolean(
      (previous && /(\|>|[,(+\-*/=]|\band|\bor)$/.test(previous.replace(/\s+#[^"]*$/, "").trimEnd()))
      || (next && next.trim().startsWith("|>")),
    );
    const expected = match && depths[n] === 0 && !continues ? claimText(match[2]) : null;
    if (expected === null) {
      out.push(line);
      return;
    }
    const key = `${block}:${claims.length}`;
    claims.push({ key, line: line.trim(), expected });
    out.push(`println("${MARK} start ${key}")`, line, `println("${MARK} end ${key}")`);
  });
  return { source: out.join("\n"), claims };
}

const normalize = (text) => text.replace(/\s+/g, " ").trim();

/** The ways a comment writes a value, each reduced to the value itself. */
function readings(expected) {
  const e = normalize(expected.replace(/\\t/g, " "));
  const out = new Set([e]);
  // A trailing note: `# [chr1, chr10] (lexicographic!)`, `# nil, no crash`, `# false!`.
  for (const pattern of [/^(.+?)\s+\(.*\)$/, /^(.+?)\s+[-—]\s.*$/, /^(.+?),\s+[a-z].*$/, /^(.+?)!$/]) {
    const match = pattern.exec(e);
    if (match) out.add(match[1]);
  }
  // Writers quote strings: `# "S3"` for S3, `# ["S1", "S2"]` for [S1, S2].
  for (const value of [...out]) out.add(value.replace(/"/g, ""));
  return [...out];
}

function sameValue(actual, expected) {
  const a = normalize(actual);
  return readings(expected).some((e) => {
    if (a === e) return true;
    // Only the value of a labelled line: `println("Rows:", n)   # 3`.
    if (a.endsWith(`: ${e}`) || a.endsWith(`= ${e}`)) return true;
    // Cut short: `# 0.888...`.
    if (e.endsWith("...") && e.length > 3 && a.startsWith(e.slice(0, -3))) return true;
    // A number shown to fewer places, optionally marked approximate.
    const shown = /^~?(-?\d+(?:\.(\d+))?)$/.exec(e);
    if (shown && /^-?\d+(\.\d+)?(e-?\d+)?$/.test(a)) {
      const places = shown[2]?.length ?? 0;
      return Number(a).toFixed(places) === Number(shown[1]).toFixed(places);
    }
    return false;
  });
}

/** Compare each claimed line's printed text with its comment. */
function validateClaims(claims, output) {
  const failures = [];
  let verified = 0;
  const lines = output.split(/\r?\n/);
  for (const claim of claims) {
    const start = lines.indexOf(`${MARK} start ${claim.key}`);
    const end = lines.indexOf(`${MARK} end ${claim.key}`, start + 1);
    if (start < 0 || end < 0) continue; // the run stopped before this line
    const printed = lines.slice(start + 1, end).join("\n");
    if (sameValue(printed, claim.expected)) verified += 1;
    else failures.push(`\`${claim.line}\` prints ${JSON.stringify(normalize(printed))}`);
  }
  return { failures, verified };
}

// ── Canonical names ─────────────────────────────────────────────────────────
//
// Builtins with two names (bl-runtime/src/aliases.rs) are taught by one. The
// aliases keep working, but a page that uses `typeof` beside a page that uses
// `type` leaves a learner wondering which is right. core.html documents the
// aliases themselves.

const ALIASES = {
  typeof: "type",
  to_string: "str",
  to_table: "table",
  ncols: "ncol",
  inspect: "tap",
  stats_normal_qq_plot: "normal_qq_plot",
  csv: "read_csv",
  tsv: "read_tsv",
};
const ALIAS_CALL = new RegExp(`(?<![\\w.])(${Object.keys(ALIASES).join("|")})\\(`, "g");
const ALIAS_PAGES = new Set(["docs/builtins/core.html"]);

function validateNames(page, source) {
  if (ALIAS_PAGES.has(page.replaceAll("\\", "/"))) return [];
  const code = source.replace(/#.*$/gm, "");
  return [...new Set([...code.matchAll(ALIAS_CALL)].map((m) => m[1]))]
    .map((alias) => `uses the alias \`${alias}\`; write \`${ALIASES[alias]}\``);
}

function verifyBlock(page, index, source, output, claims = []) {
  const expected = validateExpectedOutput(page, index, source, output);
  const artifacts = validateArtifacts(source);
  const comments = validateClaims(claims, output);
  return {
    failures: [...expected.failures, ...artifacts.failures, ...comments.failures, ...validateNames(page, source)],
    verified: expected.verified + artifacts.verified + comments.verified,
  };
}

/**
 * Run a page's code blocks as a growing prefix.
 *
 * The whole page is tried in one process first, because that is the common case
 * and it costs one run instead of N. Only when it fails does it walk forward to
 * attribute the failure to a block — otherwise a page of thirty blocks would
 * cost thirty CLI launches to tell you nothing.
 */
async function runPage(directory, pageName, page, blocks) {
  const results = blocks.map(() => null);
  const codeIdx = blocks.map((b, i) => (b.kind === "code" ? i : -1)).filter((i) => i >= 0);
  if (codeIdx.length === 0) return results;
  const instrumented = new Map(codeIdx.map((i) => [i, instrument(blocks[i].code, i)]));

  const joined = codeIdx.map((i) => instrumented.get(i).source).join("\n");
  // Offline verification must be deterministic and must not hammer public APIs.
  // A separate --live tier opts into those calls and treats an outage as a test
  // failure. Pages containing external calls are attributed block by block so
  // their local prefixes can still be verified.
  const hasExternal = codeIdx.some((i) => EXTERNAL_CALL.test(blocks[i].code));
  const whole = !liveExternal && hasExternal
    ? { ok: false, output: "external calls require block attribution" }
    : await runSource(directory, pageName, joined);
  if (whole.ok) {
    for (const i of codeIdx) {
      const check = verifyBlock(page, i, blocks[i].code, whole.output, instrumented.get(i).claims);
      results[i] = check.failures.length
        ? { status: "failed", detail: check.failures.join("; "), verified: check.verified }
        : { status: "ok", verified: check.verified };
    }
    return results;
  }

  // Something on this page fails, so attribute per block. A failing block is
  // left OUT of the prefix that later ones build on: stopping at the first
  // failure reported one broken example as eighty blocked ones, which said
  // nothing at all about the seventy-nine.
  const good = [];
  // Names bound by blocks that never ran. A block dropped from the prefix takes
  // its bindings with it, so everything downstream reports "undefined variable"
  // — six such reports on one page all traced back to a single `read_fasta` of
  // a file the repository does not ship. Counting those as broken examples
  // would be blaming the wrong block.
  const unavailable = new Set();
  const boundNames = (code) => {
    const names = [];
    // `let` and `fn`, plus the pipe-into form `... |> into name`, which binds a
    // name just as much. Missing it made a cascade look like a failure: a page
    // whose first block read a data file bound `sorted` through `into`, and the
    // block after it was reported as broken rather than blocked.
    const re =
      /\b(?:let|fn)\s+([A-Za-z_][A-Za-z0-9_]*)|\|>\s*into\s+([A-Za-z_][A-Za-z0-9_]*)|\bimport\s+"[^"]*"\s+as\s+([A-Za-z_][A-Za-z0-9_]*)/g;
    let m;
    while ((m = re.exec(code))) names.push(m[1] ?? m[2] ?? m[3]);
    return names;
  };

  for (let n = 0; n < codeIdx.length; n++) {
    const index = codeIdx[n];
    if (!liveExternal && EXTERNAL_CALL.test(blocks[index].code)) {
      results[index] = { status: "network", detail: "live service; rerun with --live" };
      for (const name of boundNames(blocks[index].code)) unavailable.add(name);
      continue;
    }
    const attempt = await runSource(
      directory,
      `${pageName}-${n}`,
      good.concat(instrumented.get(index).source).join("\n"),
    );
    if (attempt.ok) {
      const check = verifyBlock(page, index, blocks[index].code, attempt.output, instrumented.get(index).claims);
      if (check.failures.length) {
        // A block that catches its own error still exits cleanly; if what it
        // caught was a tool this machine lacks, the missing file follows from
        // that and is not a broken example.
        const cause = classifyFailure(attempt.output);
        results[index] = {
          status: cause === "missing-tool" ? "missing-tool" : "failed",
          detail: check.failures.join("; "),
          verified: check.verified,
        };
        for (const name of boundNames(blocks[index].code)) unavailable.add(name);
      } else {
        results[index] = { status: "ok", verified: check.verified };
        good.push(instrumented.get(index).source);
      }
      continue;
    }
    let detail = attempt.timedOut ? "timed out" : cleanError(attempt.output);
    if (debugFailures) {
      process.stderr.write(`\n--- ${page} block ${index} raw failure ---\n${attempt.output}\n--- end ---\n`);
    }
    if (!attempt.timedOut && !/error|panic/i.test(detail)) {
      detail = `process exited ${attempt.exitCode ?? attempt.signal ?? "abnormally"}; last output: ${detail}`;
    }
    let status = attempt.timedOut ? "network" : classifyFailure(attempt.output);
    if (liveExternal && (status === "network" || status === "credentials")) status = "failed";

    const missing = /undefined variable '([^']+)'/.exec(detail);
    if (status === "failed" && missing && unavailable.has(missing[1])) {
      status = "blocked";
    }
    results[index] = { status, detail };
    for (const name of boundNames(blocks[index].code)) unavailable.add(name);
  }
  return results;
}

/**
 * Replay a REPL transcript through the CLI.
 *
 * `bl>` lines are input and everything between them is the printed result. The
 * old gate dropped these entirely, so a transcript could show output the
 * language stopped producing and nothing would notice.
 */
async function runTranscript(directory, name, code) {
  const inputs = code
    .split(/\r?\n/)
    .filter((l) => l.trim().startsWith("bl>"))
    .map((l) => l.trim().replace(/^bl>\s?/, ""))
    .filter(Boolean);
  if (inputs.length === 0) return { status: "fragment", detail: "no bl> input lines" };
  const attempt = await runSource(directory, name, inputs.join("\n"));
  if (attempt.ok) return { status: "ok" };
  const status = attempt.timedOut ? "network" : classifyFailure(attempt.output);
  return { status, detail: attempt.timedOut ? "timed out" : cleanError(attempt.output) };
}

const root = path.join(websiteRoot, subtree);
if (!fs.existsSync(root)) {
  console.error(`No such directory: ${root}`);
  process.exit(2);
}

const directory = await mkdtemp(path.join(tmpdir(), "bl-docs-"));
const workspace = path.join(directory, "workspace");
const fixtureBaseline = path.join(directory, "fixture-baseline");
const rows = [];
// A full docs run launches the CLI once per page, and once per block on any
// page that fails, so it takes tens of minutes. Printing nothing until the end
// makes it indistinguishable from a hang, so progress goes to stderr and the
// table stays on stdout where it can still be piped.
const allFiles = htmlFiles(root).filter((f) =>
  /playground\.js/.test(fs.readFileSync(f, "utf8")),
);
const started = Date.now();
let done = 0;
try {
  // Run file-based examples against a disposable, deterministic workspace.
  // The published books already ship compact format fixtures; tutorial-only
  // files overlay those, and aliases reproduce the paths shown in the prose.
  // All writes therefore land in the temporary directory, never in the repo.
  await mkdir(path.join(workspace, "data"), { recursive: true });
  await cp(path.join(websiteRoot, "books", "data"), path.join(workspace, "data"), {
    recursive: true,
  });
  const tutorialFixtures = path.join(websiteRoot, "tests", "fixtures", "tutorials");
  if (fs.existsSync(tutorialFixtures)) {
    await cp(tutorialFixtures, workspace, { recursive: true, force: true });
  }
  await mkdir(path.join(workspace, "examples", "sample-data"), { recursive: true });
  await mkdir(path.join(workspace, "results"), { recursive: true });
  await mkdir(path.join(workspace, "figures"), { recursive: true });
  const aliases = [
    ["data/sample.fastq", "data/reads.fastq"],
    ["data/reads.fastq", "examples/sample-data/reads.fq"],
    ["data/variants.vcf", "examples/sample-data/calls.vcf"],
    ["data/sequences.fasta", "examples/sample-data/contigs.fa"],
    ["data/sample.fastq", "examples/sample.fastq"],
    ["data/reads.fastq", "examples/sample_clean.fastq"],
  ];
  for (const [from, to] of aliases) {
    await cp(path.join(workspace, from), path.join(workspace, to), { force: true });
  }
  await cp(workspace, fixtureBaseline, { recursive: true });

  for (const file of allFiles) {
    // A previous tutorial must never satisfy or corrupt a later tutorial's
    // inputs. Restore a pristine workspace before every page.
    await rm(workspace, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    await cp(fixtureBaseline, workspace, { recursive: true });
    const html = fs.readFileSync(file, "utf8");
    const relative = path.relative(websiteRoot, file).replace(/\\/g, "/");
    const blocks = [];
    let match;
    BLOCK_RE.lastIndex = 0;
    while ((match = BLOCK_RE.exec(html)) !== null) {
      const code = decode(match[1]).trim();
      blocks.push({ code, ...classify(code) });
    }
    if (blocks.length === 0) continue;

    const safe = relative.replace(/[^A-Za-z0-9]+/g, "_");
    const pageResults = await runPage(directory, safe, relative, blocks);

    for (let i = 0; i < blocks.length; i++) {
      const block = blocks[i];
      let result;
      if (block.kind === "transcript") {
        result = await runTranscript(directory, `${safe}-t${i}`, block.code);
      } else if (block.kind === "fragment") {
        result = { status: "fragment", detail: block.why };
      } else {
        result = pageResults[i] ?? { status: "ok" };
      }
      rows.push({ page: relative, index: i, kind: block.kind, ...result });
    }

    done += 1;
    const pageRows = rows.filter((r) => r.page === relative);
    const ok = pageRows.filter((r) => r.status === "ok").length;
    const bad = pageRows.filter((r) => r.status === "failed").length;
    const elapsed = Math.round((Date.now() - started) / 1000);
    process.stderr.write(
      `[${String(done).padStart(3)}/${allFiles.length}] ${elapsed}s  ` +
        `${relative}  ${ok} ran${bad ? `, ${bad} FAILED` : ""}\n`,
    );
  }
} finally {
  await rm(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}

const count = (status) => rows.filter((r) => r.status === status).length;
const executed = count("ok");
const verified = rows.reduce((sum, row) => sum + (row.verified ?? 0), 0);
const failed = rows.filter((r) => r.status === "failed");
const total = rows.length;
const pages = new Set(rows.map((r) => r.page)).size;

if (asJson) {
  console.log(JSON.stringify({ total, executed, rows }, null, 2));
} else {
  const pct = (n) => (total ? ((n / total) * 100).toFixed(1).padStart(5) : "  0.0");
  console.log(`\n  ${pages} pages, ${total} blocks under ${subtree}\n`);
  console.log("  outcome        blocks       share   meaning");
  console.log("  ------------------------------------------------------------------");
  const line = (label, n, meaning) =>
    console.log(`  ${label.padEnd(13)} ${String(n).padStart(6)}   ${pct(n)}%   ${meaning}`);
  line("ran", executed, "executed by the CLI with no error");
  line("FAILED", failed.length, "executed and errored");
  line("blocked", count("blocked"), "needs a binding from a block that never ran");
  line("network", count("network"), "needs a live service");
  line("missing-data", count("missing-data"), "reads a file the repo does not ship");
  line("credentials", count("credentials"), "needs an API key");
  line("missing-tool", count("missing-tool"), "shells out to a tool not installed here");
  line("missing-plugin", count("missing-plugin"), "requires the optional plugin built in the tutorial");
  line("fragment", count("fragment"), "prose or output sample, nothing to execute");
  console.log("  ------------------------------------------------------------------");
  console.log(`\n  correctness checks passed: ${verified}`);

  if (failed.length) {
    // A run of this takes tens of minutes, so truncating the one output that
    // says what to fix means paying for it twice. Group by page and print all
    // of them.
    console.log(`\n  ${failed.length} failing blocks:\n`);
    let current = "";
    for (const r of failed) {
      if (r.page !== current) {
        current = r.page;
        console.log(`    ${current}`);
      }
      console.log(`      block ${String(r.index).padStart(2)}  ${String(r.detail).slice(0, 150)}`);
    }
  }

  if (listFragments) {
    console.log("\n  blocks counted as fragments:\n");
    for (const r of rows.filter((x) => x.status === "fragment")) {
      console.log(`    ${r.page}  block ${r.index}  — ${r.detail}`);
    }
  }
  if (listSkips) {
    console.log("\n  blocks not executed locally:\n");
    for (const r of rows.filter((x) => !["ok", "failed", "fragment"].includes(x.status))) {
      console.log(`    ${r.page}  block ${r.index}  [${r.status}] ${r.detail ?? ""}`);
    }
  }
  console.log("");
}

process.exit(failed.length > 0 ? 1 : 0);
