// The downloads that a page offers for write_csv() and the like are made by
// js/save-text.bl. This writes the same values with bl itself, and with
// those functions, and compares the files byte by byte.
//   BIOLANG_CLI=<bl> node tests/check_save_text.mjs
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const data = path.join(root, "books", "data").replaceAll("\\", "/");
const odd = `table({name: ["a,b", "say \\"hi\\"", "two\\nlines", "é ü", nil], n: [1, 2, 3, nil, 5], x: [1.0, 0.1, 1e21, 1.5e-7, -2.0], ok: [true, false, true, nil, true]})`;
const cases = [
  ["write_csv", odd], ["write_csv", odd, `{sep: ";"}`], ["write_csv", odd, `{header: false}`], ["write_tsv", odd],
  ["write_csv", `read_csv("${data}/counts.csv")`], ["write_tsv", `table({seq: [dna"ACGT", dna"GG"], tags: [["x", "y"], []]})`],
  ["write_csv", `table({a: [1, 2]}) |> filter(|r| r.a > 5)`],
  ["write_text", `"one\\ntwo é"`], ["write_text", `""`], ["write_lines", `["a", 2, 3.5, 1.0, nil, ""]`], ["write_lines", `[]`],
  ["write_json", `{a: 1.0, b: [1, nil, "x\\"y", "é"], c: {}, d: [], e: 1e21, f: dna"ACGT"}`], ["write_json", odd],
  ["write_fasta", `[{id: "s1", description: "a long one", seq: dna"${"ACGTTGCA".repeat(25)}"}, {id: "s2", seq: "MKV"}, {id: "s3", seq: dna"${"A".repeat(80)}"}]`],
  ["write_fasta", `read_fasta("${data}/family.fa")`],
  ["write_fastq", `read_fastq("${data}/S001_R1.fastq")`], ["write_fastq", `[{id: "r", seq: dna"ACGT", quality: "IIII"}, {id: "n", seq: "GG"}]`],
  ["write_bed", `read_bed("${data}/exons.bed")`], ["write_bed", `[{chrom: "chr1", start: 5, end: 9}, {chrom: "chr1", start: 7, end: 20, strand: "-"}, {chrom: "c", start: 1, end: 9, item_rgb: "1,2,3"}]`],
  ["write_bed", `table({chrom: ["a", "b"], start: [1, 2], end: [3, 4], name: ["x", nil], score: [1.5, 2.0]})`],
  ["write_csv", `table({s: [dna"${"ACGT".repeat(60)}"], r: [rna"ACGU"], p: [protein"MKV"]})`], ["write_lines", `[dna"ACGT", [dna"AC"], {a: 1}]`],
  ["save_svg", `histogram([1, 2, 2, 3, 5, 8], {title: "h"})`], ["save_plot", `scatter([1, 2, 3], [3, 4, 9])`],
];
const folder = fs.mkdtempSync(path.join(os.tmpdir(), "bl-save-"));
const ext = (fn) => (fn.startsWith("save_") ? ".svg" : "");
const at = (name) => path.join(folder, name).replaceAll("\\", "/");
let source = fs.readFileSync(path.join(root, "js", "save-text.bl"), "utf8");
cases.forEach(([fn, value, options], i) => {
  const call = (name, file) => (/_(text|lines)$/.test(fn) ? `${name}("${at(file)}", ${value})` : `${name}(${value}, "${at(file)}"${options ? `, ${options}` : ""})`);
  source += `let native${i} = ${call(fn, `${i}.native${ext(fn)}`)}\nlet page${i} = ${call(`__bl_text_${fn}`, `${i}.native${ext(fn)}`)}\nwrite_text("${at(`${i}.page`)}", page${i}.text)\nif str(native${i}) != str(page${i}.gives) { println("GIVES ${i}", native${i}, page${i}.gives) }\n`;
});
fs.writeFileSync(at("all.bl"), source);
const printed = execFileSync(process.env.BIOLANG_CLI ?? "bl", ["run", at("all.bl")], { encoding: "utf8", env: { ...process.env, BIOLANG_NO_UPDATE_CHECK: "1" } });
const wrong = printed.split("\n").filter((line) => line.startsWith("GIVES"));
cases.forEach(([fn, value], i) => {
  const [native, page] = ["native", "page"].map((kind) => fs.readFileSync(at(`${i}.${kind}${kind === "native" ? ext(fn) : ""}`)));
  if (!native.equals(page)) wrong.push(`${i} ${fn}(${value.slice(0, 60)}): bl wrote ${JSON.stringify(native.toString().slice(0, 300))}, the page gives ${JSON.stringify(page.toString().slice(0, 300))}`);
});
fs.rmSync(folder, { recursive: true });
if (wrong.length) { console.error(wrong.join("\n")); process.exit(1); }
console.log(`${cases.length} files are what bl writes`);
