// Runs every BioLang block of the scenarios guide: node scripts/seurat/run-scenarios.mjs <bl> <folder with the data> [id]
// The folder holds the folders and tables the blocks name; BIOLANG_PATH must point to the packages.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { scenarios } from "./scenarios.mjs";
const [bl, folder, only] = process.argv.slice(2);
const todo = scenarios.filter((s) => !s.unrun && (!only || s.id === only));
let failed = 0;
const run = (s) => new Promise((done) => {
  const file = path.join(folder, `run-${s.id}.bl`);
  fs.writeFileSync(file, s.bl + "\n");
  let out = "";
  const p = spawn(bl, ["run", `run-${s.id}.bl`], { cwd: folder, timeout: 120000 });
  p.stdout.on("data", (d) => (out += d));
  p.stderr.on("data", (d) => (out += d));
  p.on("close", (code) => { if (code) failed++; console.log(`== ${s.id}: ${code ? "FAILED" : "ran"}\n${out.split("\n").slice(2).join("\n").slice(0, 900)}`); done(); });
});
const queue = [...todo];
await Promise.all([0, 1, 2].map(async () => { while (queue.length) await run(queue.shift()); }));
process.exit(failed ? 1 : 0);
