// Plots: see what a steroid does to 14,981 genes. From JavaScript.
// https://biolang.dev/docs/tutorials/visualization.html
import { writeFileSync } from "node:fs";
import { BioLang } from "biolang";

const bl = await BioLang.create();

// Step 1: read the results for every gene
const results = bl.readCsv("steroid_results.csv");
console.log(`genes ${bl.nrow(results)}`);

// Step 2: draw a histogram of the changes
const changes = bl.col(results, "log2fc");
console.log(`less than doubled or halved ${changes.filter((x) => Math.abs(x) < 1).length}`);
writeFileSync("histogram.svg", bl.histogram(changes, { title: "Most genes hardly change" }));

// Step 3: draw a volcano plot
const certain = bl.filterBy(results, "padj", "<", 0.05);
const up = bl.filterBy(certain, "log2fc", ">=", 1);
const down = bl.filterBy(certain, "log2fc", "<=", -1);
console.log(`up ${bl.nrow(up)}, down ${bl.nrow(down)}`);
// The picture is over 1 MB, which a session keeps for itself unless asked for more.
const volcano = bl.callValue(
  "volcano",
  [results, { p: "padj", title: "With the steroid, against without" }],
  { maximumInlineBytes: 10_000_000 },
);
writeFileSync("volcano.svg", volcano);

// Step 4: draw a heatmap of the top genes
const levels = bl.readCsv("steroid_levels.csv");
const genes = bl.col(levels, "gene");
const samples = bl.columns(levels).slice(1);
const scores = levels.toRows().map((row) => bl.normalize(samples.map((s) => row[s]), "zscore"));
console.log(genes[0], ...scores[0].map((z) => z.toFixed(2)));
const heatmap = bl.heatmap(scores, { row_labels: genes, col_labels: samples, title: "The top 20 genes" });
writeFileSync("heatmap.svg", heatmap);

// Step 5: look at one gene
const [row] = bl.filterBy(levels, "gene", "==", "PER1").toRows();
const one = bl.table({ group: samples.map((s) => s.split("_")[0]), level: samples.map((s) => row[s]) });
for (const group of ["untreated", "treated"]) {
  const values = bl.col(bl.filterBy(one, "group", "==", group), "level");
  console.log(`PER1 ${group}: median ${bl.median(values).toFixed(2)}`);
}
const layers = [{ geom: "boxplot" }, { geom: "point" }];
const boxplot = bl.layeredPlot(one, { x: "group", y: "level", title: "PER1", layers });
writeFileSync("boxplot.svg", boxplot);
bl.dispose();
