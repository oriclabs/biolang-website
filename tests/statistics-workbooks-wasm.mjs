// Execute every Statistics, Plainly workshop against the same WASM kernel used
// by /notebook. This catches package, dataset and language drift without a GUI.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { cellDirectives, executableSource, parseNotebook } from "../js/notebook-format.js";

const websiteRoot = fileURLToPath(new URL("..", import.meta.url));
const statisticsRoot = path.resolve(
  process.env.BIOLANG_STATISTICS_SOURCE || path.join(websiteRoot, "..", "biolang-statistics"),
);
const workbookRoot = path.join(statisticsRoot, "workbooks");
const statdata = JSON.parse(readFileSync(path.join(statisticsRoot, "browser", "statdata.json")));

globalThis.window = {
  __blFetch: {
    sync(requested) {
      return statdata.files[requested] ?? `ERROR:No workbook fixture named '${requested}'`;
    },
  },
};

const wasm = await import("../wasm/bl_wasm.js");
const bytes = readFileSync(new URL("../wasm/bl_wasm_bg.wasm", import.meta.url));
wasm.initSync({ module: bytes });
wasm.init();
wasm.register_module(statdata.module.path, statdata.module.source);

const workbooks = readdirSync(workbookRoot)
  .filter(name => /^w\d.*\.bln$/.test(name))
  .sort((left, right) => left.localeCompare(right, undefined, { numeric: true }));
assert.ok(workbooks.length >= 16, `expected at least 16 statistics workbooks, found ${workbooks.length}`);

let executed = 0;
let skipped = 0;
const failures = [];
for (const name of workbooks) {
  wasm.reset();
  const cells = parseNotebook(readFileSync(path.join(workbookRoot, name), "utf8"));
  for (let index = 0; index < cells.length; index += 1) {
    const cell = cells[index];
    if (cell.type !== "code") continue;
    const directives = cellDirectives(cell.source);
    const source = executableSource(cell.source);
    if (directives.skip || !source) {
      skipped += 1;
      continue;
    }
    const result = JSON.parse(wasm.evaluate(source));
    if (!result.ok) {
      failures.push(`${name}, code cell ${index + 1}: ${result.error}`);
      break;
    }
    executed += 1;
  }
}

assert.deepEqual(failures, [], failures.join("\n"));
console.log(`${workbooks.length} statistics workbooks passed in WASM (${executed} code cells, ${skipped} intentional skips)`);
