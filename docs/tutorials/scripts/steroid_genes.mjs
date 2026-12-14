// RNA-seq: which genes does a steroid switch on or off? From JavaScript.
// https://biolang.dev/docs/tutorials/rnaseq-de.html
import { BioLang } from "biolang";

const bl = await BioLang.create({ write: true });
const sum = (numbers) => numbers.reduce((a, b) => a + b, 0);

// Step 1: read the counts and the samples
let counts = bl.readTsv("airway_counts.tsv");
const samples = bl.readTsv("airway_samples.tsv");
const names = bl.col(samples, "sample");
console.log(`genes ${bl.nrow(counts)} samples ${names.length}`);

// Step 2: leave out genes with hardly any reads
counts = bl.filterLowCounts(counts, 10, 4); // at least 10 reads in at least 4 samples
console.log(`genes left ${bl.nrow(counts)}`);

// Step 3: how deeply was each sample sequenced?
const totals = names.map((s) => sum(bl.col(counts, s)));
const factors = bl.sizeFactors(counts);
names.forEach((s, i) => {
  console.log(`${s} ${(totals[i] / 1e6).toFixed(1)} million reads, factor ${factors[i].toFixed(3)}`);
});

// Step 4: make the samples comparable
const depth = sum(totals) / totals.length;
const columns = { gene: bl.col(counts, "gene") };
names.forEach((s, i) => {
  columns[s] = bl.col(counts, s).map((x) => Math.log2((x / (factors[i] * depth)) * 1e6 + 1));
});
const logs = bl.table(columns);
console.log(`${columns.gene[0]} ${columns[names[0]][0].toFixed(2)} ${columns[names[1]][0].toFixed(2)}`);

// Step 5: describe the experiment
const design = bl.modelMatrix(samples, "~ cell + dex", { rows: "sample", reference: { dex: "untrt" } });

// Step 6: test every gene
const fit = bl.geneLmFit(logs, design);
const results = bl.geneLmTest(fit, "dextrt").results;
const changed = bl.filterBy(results, "padj", "<", 0.05);
console.log(`tested ${bl.nrow(results)} changed ${bl.nrow(changed)}`);

// Step 7: up or down, and by how much?
console.log(`at least doubled ${bl.nrow(bl.filterBy(changed, "log2fc", ">=", 1))}`);
console.log(`at least halved ${bl.nrow(bl.filterBy(changed, "log2fc", "<=", -1))}`);

// Step 8: look at genes named in the paper
const known = { DUSP1: "ENSG00000120129", PER1: "ENSG00000179094", TSC22D3: "ENSG00000157514", CRISPLD2: "ENSG00000103196" };
for (const [name, gene] of Object.entries(known)) {
  const [r] = bl.filterBy(results, "gene", "==", gene).toRows();
  console.log(`${name} ${(2 ** r.log2fc).toFixed(1)} times, adjusted p ${r.padj.toFixed(5)}`);
}

// Step 9: save the genes that changed
bl.writeCsv(changed, "changed.csv");
console.log(`saved ${bl.nrow(bl.readCsv("changed.csv"))} genes`);
bl.dispose();
