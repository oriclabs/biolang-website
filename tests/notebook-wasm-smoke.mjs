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
wasm.register_module("optional_probe", "fn answer() { 42 }");

const setup = JSON.parse(wasm.evaluate("let measurements = [4, 5, 5, 6, 7, 8, 8, 8, 11]\nsummary(measurements)"));
assert.equal(setup.ok, true, setup.error);

const followup = JSON.parse(wasm.evaluate("let centre = {mean: mean(measurements), median: median(measurements)}\nprintln(centre)\nhistogram(measurements, {bins: 8, title: \"Measurements\"})"));
assert.equal(followup.ok, true, followup.error);
assert.ok(followup.results.some(result => result.kind === "plot" && result.format === "svg"));

const guided = JSON.parse(wasm.evaluate('import "statistics" as stat\nlet guided_report = stat.explore(measurements)\nstat.show(guided_report, {format: "raw"}).kind'));
assert.equal(guided.ok, true, guided.error);
assert.equal(guided.type, "Str");
assert.equal(guided.value, '"numeric"');
const guidedVisual = JSON.parse(wasm.evaluate('stat.show(guided_report, {detail: "quick", format: "auto"})'));
assert.equal(guidedVisual.ok, true, guidedVisual.error);
assert.match(guidedVisual.output, /usable observation/);
assert.ok(guidedVisual.results.some(result => result.kind === "plot" && result.format === "svg"));

const taskFirst = JSON.parse(wasm.evaluate('let comparison = stat.compare_groups([1, 2, 3, 4], [3, 4, 5, 7], {method: "welch"})\ncomparison.method.id'));
assert.equal(taskFirst.ok, true, taskFirst.error);
assert.equal(taskFirst.value, '"welch"');

const optionalModule = JSON.parse(wasm.evaluate('import "optional_probe" as probe\nprobe.answer()'));
assert.equal(optionalModule.ok, true, optionalModule.error);
assert.equal(optionalModule.value, "42");

wasm.reset();
const afterReset = JSON.parse(wasm.evaluate("mean(measurements)"));
assert.equal(afterReset.ok, false, "reset must clear notebook variables");
const packageAfterReset = JSON.parse(wasm.evaluate('import "optional_probe" as probe\nprobe.answer()'));
assert.equal(packageAfterReset.ok, true, packageAfterReset.error);
assert.equal(packageAfterReset.value, "42", "reset must preserve optional package registrations");

console.log("notebook WASM smoke test passed");
