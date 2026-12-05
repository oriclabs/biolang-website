// Stylesheet and script links must change when the file they name changes.
// The zone lets browsers keep .css and .js for four hours while HTML is
// always fresh, so an unversioned link pairs new pages with old styles.
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";

const root = mkdtempSync(join(tmpdir(), "stamp-"));
try {
  mkdirSync(join(root, "assets"));
  mkdirSync(join(root, "js"));
  mkdirSync(join(root, "docs"));
  writeFileSync(join(root, "assets/styles.css"), "body{color:red}");
  writeFileSync(join(root, "js/main.js"), "console.log(1)");
  writeFileSync(join(root, "index.html"),
    '<link rel="stylesheet" href="assets/styles.css">\n<script src="/js/main.js"></script>\n' +
    '<script src="https://cdn.example/x.js"></script>\n<script src="js/missing.js"></script>\n<a href="assets/styles.css#top">x</a>');
  writeFileSync(join(root, "docs/page.html"), '<link rel="stylesheet" href="../assets/styles.css">');
  const run = () => execFileSync(process.execPath, ["scripts/stamp-assets.mjs", root], { encoding: "utf8" });

  run();
  const index = readFileSync(join(root, "index.html"), "utf8");
  const css = /href="assets\/styles\.css\?v=([0-9a-f]{10})"/.exec(index);
  assert.ok(css, "relative stylesheet link is stamped");
  assert.match(index, /src="\/js\/main\.js\?v=[0-9a-f]{10}"/, "root-relative script is stamped");
  assert.match(index, /src="https:\/\/cdn\.example\/x\.js"/, "another site's file is left alone");
  assert.match(index, /src="js\/missing\.js"/, "a link to a file that is not there is left alone");
  assert.ok(readFileSync(join(root, "docs/page.html"), "utf8").includes(`href="../assets/styles.css?v=${css[1]}"`), "a page in a folder gets the same stamp");

  run();
  assert.equal(readFileSync(join(root, "index.html"), "utf8"), index, "stamping twice changes nothing");

  writeFileSync(join(root, "assets/styles.css"), "body{color:blue}");
  run();
  const again = /href="assets\/styles\.css\?v=([0-9a-f]{10})"/.exec(readFileSync(join(root, "index.html"), "utf8"));
  assert.ok(again && again[1] !== css[1], "a changed file gets a new stamp");
  // The interpreter is two files, a script and the module it loads. Kept for
  // four hours each, a deploy left visitors with one old and one new, and
  // the pair would not link: "function import requires a callable".
  mkdirSync(join(root, "wasm"));
  const glue = "module_or_path = new URL('bl_wasm_bg.wasm', import.meta.url);";
  writeFileSync(join(root, "wasm/bl_wasm.js"), glue);
  writeFileSync(join(root, "wasm/bl_wasm_bg.wasm"), "first build");
  run();
  const stamped = readFileSync(join(root, "wasm/bl_wasm.js"), "utf8");
  const first = /new URL\('bl_wasm_bg\.wasm\?v=([0-9a-f]{10})', import\.meta\.url\)/.exec(stamped);
  assert.ok(first, "the script names the module by its contents: " + stamped);
  run();
  assert.equal(readFileSync(join(root, "wasm/bl_wasm.js"), "utf8"), stamped, "stamping the module link twice changes nothing");
  writeFileSync(join(root, "wasm/bl_wasm_bg.wasm"), "second build");
  run();
  const second = /bl_wasm_bg\.wasm\?v=([0-9a-f]{10})/.exec(readFileSync(join(root, "wasm/bl_wasm.js"), "utf8"));
  assert.ok(second && second[1] !== first[1], "a rebuilt module gets a new address");
  console.log("stamp-assets: ok");
} finally {
  rmSync(root, { recursive: true, force: true });
}
