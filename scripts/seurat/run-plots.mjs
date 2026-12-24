// Runs the calls of the plot gallery after setup.bl: node scripts/seurat/run-plots.mjs <bl> <folder with the data>
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
const [bl, folder] = process.argv.slice(2);
const read = (f) => fs.readFileSync(new URL(f, import.meta.url), "utf8");
let script = read("setup.bl");
let n = 0;
for (const p of JSON.parse(read("plots.json")).flatMap((g) => g.plots)) {
  if (p.data !== "pbmc") continue;
  const lines = p.bl.split(/\n(?! )/);
  const last = lines.pop();
  script += `${lines.join("\n")}\nassert starts_with(${last}, "<svg"), "${p.picture}"\n`;
  n++;
}
fs.writeFileSync(path.join(folder, "run-plots.bl"), script);
const r = spawnSync(bl, ["run", "run-plots.bl"], { cwd: folder, encoding: "utf8", timeout: 110000 });
console.log(r.status === 0 ? `${n} plots drawn` : (r.stdout + r.stderr).slice(0, 900));
process.exit(r.status ?? 1);
