// Plots in printed text: a plot can hold others, and ends where its own <svg> closes.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { splitSvg, withoutSvg } = createRequire(import.meta.url)("../js/result-format.js");
const nested = '<svg width="9"><g/><svg x="1"><path/></svg><svg/><text>a</text></svg>';
assert.deepEqual(splitSvg(`one\n${nested}\ntwo\n<svg></svg>`), ["one\n", nested, "\ntwo\n", "<svg></svg>", ""]);
assert.equal(withoutSvg(`one\n${nested}\ntwo\n`), "one\ntwo\n");
assert.equal(withoutSvg(nested), "");
assert.deepEqual(splitSvg("no plot"), ["no plot"]);
assert.deepEqual(splitSvg("<svg> never closed"), ["<svg> never closed"]);
assert.deepEqual(splitSvg("</svg> <svgx>"), ["</svg> <svgx>"]);
console.log("printed plots: ok");
