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
  console.log("stamp-assets: ok");
} finally {
  rmSync(root, { recursive: true, force: true });
}
