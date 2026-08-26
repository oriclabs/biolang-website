import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

globalThis.window = {
  __blFetch: {
    sync(requested) {
      return `ERROR:No test fixture named '${requested}'`;
    },
  },
};

const wasm = await import("../wasm/bl_wasm.js");
const bytes = readFileSync(fileURLToPath(new URL("../wasm/bl_wasm_bg.wasm", import.meta.url)));
wasm.initSync({ module: bytes });
wasm.init();

const setup = JSON.parse(wasm.evaluate("let measurements = [4, 5, 5, 6, 7, 8, 8, 8, 11]\nsummary(measurements)"));
assert.equal(setup.ok, true, setup.error);

const followup = JSON.parse(wasm.evaluate("let centre = {mean: mean(measurements), median: median(measurements)}\nprintln(centre)\nhistogram(measurements, {bins: 8, title: \"Measurements\"})"));
assert.equal(followup.ok, true, followup.error);
assert.ok(followup.results.some(result => result.kind === "plot" && result.format === "svg"));

wasm.reset();
const afterReset = JSON.parse(wasm.evaluate("mean(measurements)"));
assert.equal(afterReset.ok, false, "reset must clear notebook variables");

console.log("notebook WASM smoke test passed");
