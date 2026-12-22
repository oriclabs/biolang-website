// Turns scripts/playground/javascript/*.mjs into js/playground-javascript.json:
// the BioLang examples of the Playground's menu, each written for the npm
// package, under the same names and in the same groups.
//   node scripts/build-playground-javascript.mjs          write the file
//   node scripts/build-playground-javascript.mjs --check  fail if it is out of date
//
// Every BioLang example must have a JavaScript one, and the other way round.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { examples as plotExamples } from "./build-playground-examples.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const folder = path.join(root, "scripts", "playground", "javascript");
const target = path.join(root, "js", "playground-javascript.json");
const START = 'import { BioLang } from "biolang";\n\nconst bl = await BioLang.create();\n';

/** The BioLang menu: the examples in js/wasm-playground.js, then the generated ones. */
export function biolangMenu() {
  const page = fs.readFileSync(path.join(root, "js", "wasm-playground.js"), "utf8").replace(/\r\n/g, "\n");
  const list = page.match(/\n  var EXAMPLES = (\[\n[\s\S]*?\n  \]);\n/);
  if (!list) throw new Error("js/wasm-playground.js: the list of examples was not found");
  return [...new Function(`return ${list[1]}`)(), ...plotExamples()];
}

export function examples() {
  const made = [];
  for (const name of fs.readdirSync(folder).filter((f) => f.endsWith(".mjs")).sort()) {
    const text = fs.readFileSync(path.join(folder, name), "utf8").replace(/\r\n/g, "\n");
    const network = /^\/\/ network$/m.test(text);
    let group = null;
    for (const part of text.split(/^(?=\/\/ category: |## )/m)) {
      const category = part.match(/^\/\/ category: (.+)$/m);
      if (category) { group = category[1].trim(); continue; }
      if (!part.startsWith("## ")) continue;
      const end = part.indexOf("\n");
      const title = part.slice(3, end).trim();
      const body = part.slice(end + 1).trim();
      // The opening comment says what the example is about; the package comes after it.
      const about = body.match(/^(?:\/\/.*\n)+/)?.[0];
      if (!about) throw new Error(`${name}: "${title}" does not start with a comment`);
      made.push({
        id: `playground/${title}`, group, title, summary: about.split("\n")[0].replace(/^\/\/ /, ""),
        code: { javascript: `${about}${START}\n${body.slice(about.length)}\n` }, ...(network && { network }),
      });
    }
  }
  const wanted = [];
  let group;
  for (const item of biolangMenu()) item.cat ? group = item.cat : wanted.push(`${group}: ${item.name}`);
  const have = made.map((e) => `${e.group}: ${e.title}`);
  const missing = wanted.filter((w) => !have.includes(w));
  const extra = have.filter((h) => !wanted.includes(h));
  if (missing.length) throw new Error(`no JavaScript version of: ${missing.join("; ")}`);
  if (extra.length || have.length !== wanted.length) throw new Error(`no BioLang example of this name: ${extra.join("; ") || "one is there twice"}`);
  return made.sort((a, b) => wanted.indexOf(`${a.group}: ${a.title}`) - wanted.indexOf(`${b.group}: ${b.title}`));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const text = `${JSON.stringify({ written: "by scripts/build-playground-javascript.mjs from scripts/playground/javascript; do not edit", examples: examples() }, null, 1)}\n`;
  if (process.argv.includes("--check")) {
    if (!fs.existsSync(target) || fs.readFileSync(target, "utf8").replace(/\r\n/g, "\n") !== text) {
      console.error("js/playground-javascript.json is out of date: run node scripts/build-playground-javascript.mjs");
      process.exit(1);
    }
  } else fs.writeFileSync(target, text);
  console.log(`${examples().length} JavaScript examples`);
}
