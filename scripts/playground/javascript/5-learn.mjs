// category: Plots: from Learn lessons

## What does a steroid do to 14,981 genes?
// Real data, read from GitHub: airway cells with and without a steroid.
// The lesson explains each step: https://learn.biolang.dev/tutorials/visualization/
const data = "https://raw.githubusercontent.com/oriclabs/biolang-samples/8854498818fe6c798ff0ca5b6f582634db53b953/data/";
const results = bl.readCsv(data + "steroid_results.csv");
const certain = bl.filter(results, (r) => r.padj < 0.05);
console.log(`${bl.nrow(results)} genes, ${bl.nrow(certain)} changed`);
console.log(bl.histogram(bl.col(results, "log2fc"), { bins: 20, bin_rule: "span", title: "Most genes hardly change" }));
console.log(bl.volcano(results, { p: "padj", title: "With the steroid, against without" }));

## The top 20 genes as a heatmap
// Real data. Each row is one gene, scaled to its own mean.
// The lesson explains each step: https://learn.biolang.dev/tutorials/visualization/
const data = "https://raw.githubusercontent.com/oriclabs/biolang-samples/8854498818fe6c798ff0ca5b6f582634db53b953/data/";
const levels = bl.readCsv(data + "steroid_levels.csv");
const samples = levels.columns.filter((c) => c !== "gene");
const scores = levels.toRows().map((r) => bl.normalize(samples.map((s) => r[s]), "zscore"));
console.log(bl.heatmap(scores, { row_labels: levels.column("gene"), col_labels: samples, title: "The top 20 genes" }));

// One gene up close
const per1 = levels.toRows().find((r) => r.gene === "PER1");
const one = bl.table({ group: samples.map((s) => s.split("_")[0]), level: samples.map((s) => per1[s]) });
console.log(bl.layeredPlot(one, {
  x: "group", y: "level", x_levels: ["untreated", "treated"], title: "PER1",
  layers: [{ geom: "boxplot" }, { geom: "point" }],
}));

## From read counts to changed genes
// Real data: 8 samples from 4 donors. This takes some seconds.
// The lesson explains each step: https://learn.biolang.dev/tutorials/rnaseq-de/
const data = "https://raw.githubusercontent.com/oriclabs/biolang-samples/8854498818fe6c798ff0ca5b6f582634db53b953/data/";
const samples = bl.readTsv(data + "airway_samples.tsv");
const names = samples.column("sample");
const counts = bl.filterLowCounts(bl.readTsv(data + "airway_counts.tsv"), 10, 4);
const factors = bl.sizeFactors(counts);
const depth = bl.mean(names.map((s) => bl.sum(bl.col(counts, s))));
// log2 counts per million, sample by sample
const columns = { gene: bl.col(counts, "gene") };
names.forEach((name, i) => {
  const total = factors[i] * depth;
  columns[name] = Array.from(bl.col(counts, name), (n) => Math.log2(n / total * 1000000 + 1));
});

// The donor matters as well as the steroid, so both are in the model
const design = bl.modelMatrix(samples, "~ cell + dex", { rows: "sample", reference: { dex: "untrt" } });
const { results } = bl.geneLmTest(bl.geneLmFit(bl.table(columns), design), "dextrt");
const changed = bl.filter(results, (r) => r.padj < 0.05);
console.log(`tested ${bl.nrow(results)} genes, ${bl.nrow(changed)} changed`);
console.log(bl.volcano(results, { p: "padj", title: "With the steroid, against without" }));
