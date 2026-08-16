#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const websiteRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourceFlag = process.argv.indexOf("--biolang-source");
const biolangRoot = sourceFlag >= 0
  ? path.resolve(process.cwd(), process.argv[sourceFlag + 1])
  : path.resolve(websiteRoot, "..", "biolang");

function read(relativePath, root = websiteRoot) {
  const fullPath = path.join(root, relativePath);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Missing required file: ${fullPath}`);
  }
  return fs.readFileSync(fullPath, "utf8");
}

const runtime = read("crates/bl-runtime/src/stats.rs", biolangRoot);
const wrappers = read("packages/statistics/src/explore.bl", biolangRoot);
const guided = read("docs/builtins/guided-statistics.html");
const coreStats = read("docs/builtins/math-stats.html");
const nav = read("components/nav.html");
const index = read("docs/builtins/index.html");

const runtimeNames = [...runtime.matchAll(/\("(stats_[a-z0-9_]+)",\s*Arity::/g)]
  .map((match) => match[1]);
const mappings = [...wrappers.matchAll(/^fn\s+([a-z_][a-z0-9_]*)[^\r\n]*\{\r?\n\s*(stats_[a-z0-9_]+)\s*\(/gm)]
  .map((match) => ({ publicName: match[1], runtimeName: match[2] }));

const errors = [];
const runtimeSet = new Set(runtimeNames);
const mappedSet = new Set(mappings.map(({ runtimeName }) => runtimeName));

for (const runtimeName of runtimeNames) {
  if (!mappedSet.has(runtimeName)) {
    errors.push(`${runtimeName} is registered by the runtime but has no statistics package wrapper`);
  }
  if (!guided.includes(runtimeName)) {
    errors.push(`${runtimeName} is missing from guided-statistics.html`);
  }
}

for (const { publicName, runtimeName } of mappings) {
  if (!runtimeSet.has(runtimeName)) {
    errors.push(`stat.${publicName} calls ${runtimeName}, which is not registered in stats.rs`);
  }
  if (!guided.includes(`stat.${publicName}`)) {
    errors.push(`stat.${publicName} is missing from guided-statistics.html`);
  }
}

for (const name of ["ttest_one", "fisher_exact", "glm", "power_t_test"]) {
  if (!coreStats.includes(`id="${name}"`) || !coreStats.includes(`${name}(`)) {
    errors.push(`${name} needs a dedicated entry in math-stats.html`);
  }
}

if (coreStats.includes("27 functions")) {
  errors.push("math-stats.html still contains the stale fixed count '27 functions'");
}
if (!nav.includes("docs/builtins/guided-statistics.html")) {
  errors.push("Guided Statistics is missing from the shared navigation");
}
if (!index.includes("guided-statistics.html")) {
  errors.push("Guided Statistics is missing from the builtins index");
}

if (errors.length > 0) {
  console.error("Statistics documentation coverage failed:\n");
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

console.log(`${runtimeNames.length}/${runtimeNames.length} guided statistics builtins documented; 4 previously missing core entries covered.`);
