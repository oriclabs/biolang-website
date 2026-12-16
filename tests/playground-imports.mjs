// The playground's import scanner: real imports are found, and code that only looks like one is left alone.
//   node tests/playground-imports.mjs
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { find } = createRequire(import.meta.url)("../js/playground-imports.js");
const names = (code) => find(code).names.map((n) => n.name);
const dynamic = (code) => find(code).dynamic !== null;

const cases = [
  ["a static import", () => assert.deepEqual(names('import { BioLang } from "biolang";'), ["biolang"])],
  ["a side-effect import", () => assert.deepEqual(names('import "x";'), ["x"])],
  ["import() of a quoted name", () => assert.deepEqual(names('const m = await import("biolang");'), ["biolang"])],
  ["import() of anything else is dynamic", () => assert.equal(dynamic("const n = 'x'; import(n);"), true)],
  ["text in strings and comments", () => { assert.deepEqual(names(`console.log('import "x"'); // from "file.txt"`), []); assert.equal(dynamic("/* import(x) */ 1"), false); }],
  ["obj.import(3) is a property call", () => assert.equal(dynamic("const reader = { import(x) { return x; } };\nconsole.log(reader.import(3));"), false)],
  ["a method named import in an object", () => assert.equal(dynamic("const o = { import(x, y) { return x + y; } };"), false)],
  ["a method named import in a class", () => assert.equal(dynamic("class R { static import(x) { return x; } async import(y) { return y; } }"), false)],
  ["a regex after if (...)", () => { assert.deepEqual(names('if (ok) /import "x"/.test(s);'), []); assert.equal(dynamic("if (a) /import(x)/.test(s);"), false); }],
  ["a regex after while (...) and for (...)", () => { assert.equal(dynamic("while (a) /import(b)/g.exec(s);"), false); assert.equal(dynamic("for (;;) /import(c)/.test(s);"), false); }],
  ["division after a call is still division", () => assert.equal(dynamic("const r = f(a) / import(x);"), true)],
  ["identifiers beyond ASCII", () => assert.deepEqual(names('const café = 1; import "é";'), ["é"])],
];
let failed = 0;
for (const [name, run] of cases) {
  try { run(); console.log(`ok    ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message.split("\n")[0]}`); }
}
console.log(`${cases.length - failed} of ${cases.length} pass`);
process.exit(failed ? 1 : 0);
