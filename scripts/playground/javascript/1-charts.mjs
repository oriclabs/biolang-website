// category: Plots: charts

## Bar chart
// How many of each base? A bar chart always starts at zero.
// A plot is SVG text: printed here, it is drawn.
const seq = bl.dna("ATGGAGGAGCCGCAGTCAGATCCTAGCGTCGAGCCCCCTCTGAGTCAGGAAACATTTTCAGACCTATGGAAACTACTTCCTGAA");
const n = bl.baseCounts(seq);
const counts = bl.table({ base: ["A", "C", "G", "T"], count: [n.A, n.C, n.G, n.T] });
console.log(bl.plot(counts, { type: "bar", x: "base", y: "count", title: "Bases in the start of TP53" }));

## Line chart with two groups
// One line for each column named in `y`.
const growth = bl.table({
  day: [1, 2, 3, 4, 5, 6],
  control: [1.0, 1.3, 1.6, 1.8, 2.1, 2.3],
  treated: [1.0, 1.7, 2.6, 3.4, 4.5, 5.2],
});
console.log(bl.plot(growth, { type: "line", theme: "publication", x: "day", y: ["control", "treated"], title: "Cell growth" }));

## Histogram
// 500 read lengths around 150, in 25 bins.
bl.setSeed(1);
const lengths = bl.rnorm(500, 150, 12);
console.log(`mean ${bl.mean(lengths).toFixed(1)}, median ${bl.median(lengths).toFixed(1)}`);
console.log(bl.histogram(lengths, { bins: 25, title: "Read lengths", xlabel: "Bases", ylabel: "Reads" }));

## Scatter plot and its fitted line
// Two genes measured in the same samples, then the line through them.
const a = [1.2, 2.3, 3.1, 4.8, 5.0, 6.7, 7.1, 8.4];
const b = [2.0, 2.9, 3.8, 5.1, 4.7, 7.2, 6.9, 9.1];
console.log(bl.plot(bl.table({ a, b }), { type: "scatter", theme: "publication", x: "a", y: "b", title: "Two genes that rise together" }));
const fit = bl.linearFitData(a, b);
console.log(`slope ${fit.slope.toFixed(2)}, intercept ${fit.intercept.toFixed(2)}`);
console.log(bl.plot(fit.data, {
  type: "confidence", theme: "publication", x: "x", y: "fitted",
  ymin: "confidence_lower", ymax: "confidence_upper",
  title: "The line, and where it lies with 95% confidence", xlabel: "a", ylabel: "b",
}));

## One plot, four themes
// The same histogram four ways. Nearly every plot takes a `theme` like this.
const quality = [28, 31, 35, 36, 36, 37, 38, 38, 39, 40, 33, 34, 36, 37, 30, 38, 39, 35, 36, 37];
// ggplot: as in R, and what histogram() uses by itself. classic: axes only.
// publication: a pale grid. dark: for slides and dark pages.
for (const theme of ["ggplot", "classic", "publication", "dark"]) {
  console.log(bl.histogram(quality, { bins: 6, theme, title: `Theme: ${theme}`, xlabel: "Phred score", ylabel: "Reads" }));
}
