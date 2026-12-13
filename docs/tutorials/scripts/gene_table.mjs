// Working with tables: choose, filter, sort, group, join and save, from JavaScript.
// https://biolang.dev/docs/tutorials/tables.html
import { readFileSync, writeFileSync } from "node:fs";
import { BioLang } from "biolang";

const bl = await BioLang.create();

// Step 1: read the file
const genes = bl.readCsv("expression.csv");
const first = genes.toRows()[0]; // a row is an ordinary object
console.log(`rows ${bl.nrow(genes)} columns ${bl.ncol(genes)}`);
console.log(`columns ${bl.colnames(genes).join(", ")}`);
console.log(`first ${first.gene} ${first.sample1.toFixed(1)} ${first.condition}`);

// Step 2: choose columns
const small = bl.select(genes, "gene", "sample1", "condition");
console.log(`selected ${bl.colnames(small).join(", ")}`);
const named = bl.rename(small, "sample1", "expression");
console.log(`renamed ${bl.colnames(named).join(", ")}`);

// Step 3: filter rows
const control = bl.filter(genes, (r) => r.condition === "control");
console.log(`control ${bl.col(control, "gene").join(", ")}`);
const high = bl.filter(genes, (r) => r.sample1 > 10);
console.log(`above 10 ${bl.col(high, "gene").join(", ")}`);

// Step 4: sort
const top = bl.head(bl.arrange(genes, "-sample1"), 3); // - means largest first
for (const r of top.toRows()) console.log(`${r.gene} ${r.sample1.toFixed(1)}`);

// Step 5: add a column
const withMean = bl.mutate(genes, "mean", (r) => bl.mean([r.sample1, r.sample2, r.sample3]));
for (const r of bl.head(withMean, 3).toRows()) console.log(`${r.gene} mean ${r.mean.toFixed(2)}`);

// Step 6: group and summarize
const groups = bl.groupBy(withMean, "condition"); // a Map: a table for each condition
for (const name of ["control", "treatment"]) {
  const values = bl.col(groups.get(name), "mean");
  console.log(`${name} genes ${values.length} mean ${bl.mean(values).toFixed(2)} highest ${bl.max(values).toFixed(2)}`);
}

// Step 7: join two tables
const places = bl.table([
  { gene: "BRCA1", chromosome: "chr17" },
  { gene: "TP53", chromosome: "chr17" },
  { gene: "EGFR", chromosome: "chr7" },
]);
for (const r of bl.innerJoin(genes, places, "gene").toRows()) {
  console.log(`${r.gene} ${r.chromosome} ${r.sample1.toFixed(1)}`);
}
console.log(`no chromosome ${bl.nrow(bl.antiJoin(genes, places, "gene"))}`);

// Step 8: one row for each measurement, and back
const long = bl.pivotLonger(genes, ["sample1", "sample2", "sample3"], "sample", "expression");
console.log(`long rows ${bl.nrow(long)}`);
for (const r of bl.head(long, 3).toRows()) console.log(`${r.gene} ${r.sample} ${r.expression.toFixed(1)}`);
console.log(`wide rows ${bl.nrow(bl.pivotWider(long, "sample", "expression"))}`);

// Step 9: put it together and save
const treated = bl.filter(withMean, (r) => r.condition === "treatment");
const result = bl.select(bl.arrange(treated, "-mean"), "gene", "mean", "pvalue");
// BioLang runs as WebAssembly here and cannot write files, so Node does.
const lines = result.toRows().map((r) => `${r.gene},${r.mean},${r.pvalue}`);
writeFileSync("treated.csv", ["gene,mean,pvalue", ...lines].join("\n") + "\n");
const saved = readFileSync("treated.csv", "utf8").trimEnd().split("\n").slice(1);
console.log(`saved ${saved.length} rows, highest ${saved[0].split(",")[0]}`);
bl.dispose();
