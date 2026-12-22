// Turns scripts/playground/*.bl into js/playground-examples.js, the plot and
// database examples in the Playground's menu.
//   node scripts/build-playground-examples.mjs          write the file
//   node scripts/build-playground-examples.mjs --check  fail if it is out of date
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const folder = path.join(root, "scripts", "playground");
const target = path.join(root, "js", "playground-examples.js");

export function examples() {
  const menu = [];
  for (const name of fs.readdirSync(folder).filter((f) => f.endsWith(".bl")).sort()) {
    const [head, ...blocks] = fs.readFileSync(path.join(folder, name), "utf8").replace(/\r\n/g, "\n").split(/^## /m);
    const category = head.match(/^# category: (.+)$/m);
    if (!category) throw new Error(`${name} does not start with "# category: ..."`);
    menu.push({ cat: category[1].trim() });
    for (const block of blocks) {
      const end = block.indexOf("\n");
      const example = { name: block.slice(0, end).trim(), code: block.slice(end + 1).trim() + "\n" };
      if (/^# network$/m.test(head)) example.network = true;
      if (menu.some((other) => other.name === example.name)) throw new Error(`two examples are called "${example.name}"`);
      menu.push(example);
    }
  }
  return menu;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const text = "// Written by scripts/build-playground-examples.mjs from scripts/playground/*.bl.\n"
    + `window.PlaygroundExamples = ${JSON.stringify(examples(), null, 1)};\n`;
  if (process.argv.includes("--check")) {
    if (fs.readFileSync(target, "utf8").replace(/\r\n/g, "\n") !== text) {
      console.error("js/playground-examples.js is out of date: run node scripts/build-playground-examples.mjs");
      process.exit(1);
    }
  } else {
    fs.writeFileSync(target, text);
  }
}
