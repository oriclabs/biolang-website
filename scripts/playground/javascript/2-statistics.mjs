// category: Plots: statistics

## Box plots of two groups
// Three genes in two conditions, drawn side by side.
bl.setSeed(42);
const rows = Array.from({ length: 36 }, (_, i) => i);
const gene = rows.map((i) => ["TP53", "MYC", "EGFR"][i % 3]);
const condition = rows.map((i) => (i < 18 ? "control" : "treated"));
const level = rows.map((i) => 5 + (i % 3) + (i < 18 ? 0 : 1.5) + bl.rnorm(1)[0]);
console.log(bl.groupedBoxplotPlot(level, gene, condition, {
  title: "Expression by gene", x_label: "Gene", y_label: "log2 expression",
  legend_title: "Condition", palette: "okabe_ito",
}));

## Violins with every point
// A plot built from layers: violins first, then the points on top.
bl.setSeed(7);
const doses = ["control", "low dose", "high dose"];
const rows = Array.from({ length: 90 }, (_, i) => ({ group: doses[i % 3], score: 12 + 1.5 * (i % 3) + bl.rnorm(1)[0] }));
console.log(bl.layeredPlot(bl.toTable(rows), {
  x: "group", y: "score", fill_by: "group", x_levels: doses,
  layers: [{ geom: "violin" }, { geom: "jitter", alpha: 0.6 }], title: "Score by dose",
}));

## Is it normal? Before and after logs
// Most values are small and a few are large. Taking logs evens them out.
bl.setSeed(4);
const logs = bl.rnorm(400, 3, 0.8);
const values = logs.map((v) => 2 ** v);
console.log(`Shapiro-Wilk p: ${bl.shapiroWilk(values).p_value.toExponential(2)} as measured, ${bl.shapiroWilk(logs).p_value.toFixed(2)} after log2`);
console.log(bl.histogram(values, { bins: 30, title: "As measured", xlabel: "Expression", ylabel: "Genes" }));
console.log(bl.histogram(logs, { bins: 30, title: "After log2", xlabel: "log2 expression", ylabel: "Genes" }));

## Four measurements at once
// Every pair as a scatter plot, with each one's own shape on the diagonal.
bl.setSeed(42);
const length = bl.rnorm(60, 10, 2);
const width = length.map((v) => v * 0.5 + bl.rnorm(1, 0, 0.6)[0]);
const mass = length.map((v) => v * v * 0.2 + bl.rnorm(1, 0, 3)[0]);
const gc = bl.rnorm(60, 45, 4);
console.log(bl.scatterplotMatrix(bl.table({ length, width, mass, gc })));

## Survival curve
// The share of patients still alive over time. A tick marks a patient who left the study.
const patients = bl.table({
  months: [8.4, 27.7, 9.9, 2.9, 13.9, 1.4, 1.3, 11.6, 46.7, 14.9, 2.4, 10.5, 3.0, 19.0, 18.0, 15.9, 47.8, 36.9, 9.8, 25.2],
  died: [1, 0, 1, 1, 1, 1, 1, 0, 0, 1, 1, 1, 1, 1, 1, 1, 0, 0, 1, 0],
});
console.log(bl.kaplanMeier(patients, { time: "months", event: "died", title: "Overall survival" }));

## Forest plot
// Odds ratios of four studies. An interval that crosses 1 shows no clear effect.
const studies = bl.table({
  study: ["Study A", "Study B", "Study C", "Study D"],
  or: [1.4, 0.9, 1.8, 1.2], lo: [1.05, 0.6, 1.2, 0.95], hi: [1.9, 1.3, 2.6, 1.5],
  n: [400, 150, 90, 820],
});
console.log(bl.forestPlot(studies, {
  label: "study", estimate: "or", lower: "lo", upper: "hi", weight: "n",
  scale: "log", title: "Odds ratios, sized by number of patients",
}));

## Mosaic plot
// A table of counts as areas, coloured where a count is far from expected.
const counts = bl.table({ genotype: ["AA", "Aa", "aa"], mild: [40, 25, 5], moderate: [20, 30, 15], severe: [5, 15, 25] });
console.log(bl.mosaicPlot(counts, { shade: true, title: "Genotype and severity" }));
