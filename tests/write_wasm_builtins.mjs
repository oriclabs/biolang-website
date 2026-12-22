import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const wasmDir = path.join(root, "wasm");
const bytes = fs.readFileSync(path.join(wasmDir, "bl_wasm_bg.wasm"));

globalThis.window = globalThis;
globalThis.__blFiles = {};
globalThis.__blFetch = { sync: () => "ERROR:404 offline catalog generation" };

const wasm = await import("../wasm/bl_wasm.js");
await wasm.default({ module_or_path: bytes });
wasm.init();

const builtins = JSON.parse(wasm.list_builtins())
  .map((entry) => entry.name)
  .filter(Boolean)
  .sort();

// The reserved words, from the interpreter's lexer. The docs runner needs
// them to tell `unless (x)` from a call; a build of the interpreter older
// than list_keywords leaves the key out and the runner uses its own list.
const keywords = typeof wasm.list_keywords === "function"
  ? JSON.parse(wasm.list_keywords()).sort()
  : undefined;

// The sample files the examples read: the site's own, and the Reference pages'.
const { DATA_FILES: dataFiles, REFERENCE_FILES: referenceFiles } = await import("../scripts/sample-files.mjs");

fs.writeFileSync(
  path.join(wasmDir, "builtins.json"),
  `${JSON.stringify({ generated: true, builtins, keywords, dataFiles, referenceFiles }, null, 2)}\n`,
);
console.log(
  `Wrote ${builtins.length} browser builtins, ${keywords ? keywords.length : "no"} keywords and ${dataFiles.length + referenceFiles.length} data files to wasm/builtins.json`,
);
