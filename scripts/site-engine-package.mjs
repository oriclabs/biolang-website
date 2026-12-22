#!/usr/bin/env node
/**
 * Makes a folder that is used as the npm package in Node, with the engine this
 * site serves in place of the package's own. The site's engine is built from
 * BioLang's main branch and can have functions the published package does not.
 *
 *   node scripts/site-engine-package.mjs <biolang>/npm <wasm folder> <out>
 *
 * For scripts/build-javascript-examples.mjs (BIOLANG_SITE_NPM).
 */
import fs from "node:fs";
import path from "node:path";

const [npm, wasm, out] = process.argv.slice(2);
if (!out) throw new Error("usage: site-engine-package.mjs <biolang>/npm <wasm folder> <out>");
for (const folder of ["pkg-node", "wasm"]) fs.mkdirSync(path.join(out, folder), { recursive: true });
for (const file of fs.readdirSync(npm)) if (/\.js(on)?$/.test(file)) fs.copyFileSync(path.join(npm, file), path.join(out, file));
fs.copyFileSync(path.join(wasm, "bl_wasm_bg.wasm"), path.join(out, "wasm", "bl_wasm_bg.wasm"));

// The browser's module, as the one Node requires.
const names = [];
const source = fs.readFileSync(path.join(wasm, "bl_wasm.js"), "utf8")
  .replace(/^export (function|class) (\w+)/gm, (_, kind, name) => { names.push(name); return `${kind} ${name}`; })
  .replace(/^export \{.*\};?$/gm, "")
  .replace(/import\.meta\.url/g, '"file:///"');
fs.writeFileSync(path.join(out, "pkg-node", "package.json"), '{ "type": "commonjs" }\n');
fs.writeFileSync(path.join(out, "pkg-node", "bl_wasm.js"),
  `${source}\ninitSync({ module: require("fs").readFileSync(\`\${__dirname}/../wasm/bl_wasm_bg.wasm\`) });\nmodule.exports = { ${names.join(", ")} };\n`);
