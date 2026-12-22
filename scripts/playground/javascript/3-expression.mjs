// category: Plots: expression and cells

## Volcano and MA plots
// 2,000 made-up genes, 100 of them changed on purpose.
bl.setSeed(11);
const noise = bl.rnorm(2000);
const spread = bl.runif(2000);
const genes = noise.map((z, i) => {
  const shift = i < 60 ? 2.2 : i < 100 ? -2.2 : 0;
  const error = 0.35 + spread[i] * 0.35; // some genes are noisier
  const log2fc = shift + z * error;
  return {
    gene: `gene${i + 1}`, baseMean: 2 ** (4 + ((i * 37) % 100) / 10), log2fc,
    pvalue: 2 * (1 - bl.pnorm(Math.abs(log2fc) / error)),
  };
});
const hits = genes.filter((g) => g.pvalue < 0.001 && Math.abs(g.log2fc) > 1);
console.log(`${hits.length} genes pass both cut-offs`);
const de = bl.toTable(genes);
console.log(bl.volcano(de, { title: "Volcano plot" }));
console.log(bl.maPlot(de, { title: "MA plot" }));

## Clustered heatmap
// Genes and samples put in order of likeness, with the trees drawn.
const expr = bl.table({
  gene: ["TP53", "MYC", "EGFR", "BRCA1", "KRAS", "CDK1", "CCNB1", "MKI67"],
  ctrl_1: [8.00, 6.52, 9.48, 5.06, 3.82, 9.80, 5.42, 9.43],
  ctrl_2: [8.34, 7.35, 8.94, 4.66, 4.05, 9.65, 5.12, 9.58],
  ctrl_3: [8.16, 6.20, 9.06, 4.89, 4.07, 9.37, 5.15, 9.28],
  treat_1: [10.67, 5.05, 8.28, 6.91, 2.55, 8.93, 7.55, 7.27],
  treat_2: [11.11, 5.09, 9.43, 6.89, 2.95, 9.67, 8.00, 7.17],
  treat_3: [10.26, 4.56, 8.72, 7.05, 2.51, 8.67, 7.78, 7.25],
});
console.log(bl.clusteredHeatmap(expr, { order: "hierarchical", theme: "publication", title: "Control and treated" }));

## PCA of samples
// Do samples of one group sit together?
const samples = bl.table({
  sample: ["control_1", "control_2", "control_3", "drug_a_1", "drug_a_2", "drug_a_3", "drug_b_1", "drug_b_2", "drug_b_3"],
  group: ["control", "control", "control", "drug_a", "drug_a", "drug_a", "drug_b", "drug_b", "drug_b"],
  g1: [5.84, 4.95, 5.79, 7.37, 6.07, 6.96, 9.04, 9.56, 9.65],
  g2: [5.53, 5.29, 6.24, 6.85, 7.77, 7.19, 8.40, 8.75, 8.60],
  g3: [4.96, 4.53, 4.75, 7.98, 8.21, 6.55, 9.54, 8.75, 9.30],
  g4: [5.56, 5.53, 4.44, 3.57, 4.13, 2.78, 1.46, 1.78, 2.55],
  g5: [4.32, 5.43, 4.91, 3.50, 3.54, 4.45, 2.07, 2.47, 1.91],
});
console.log(bl.pcaPlot(samples, { color: "group", labels: true, title: "PCA of nine samples" }));

## Cell map (UMAP) and markers
// Cells by type, then coloured by how strongly they express a B cell marker.
bl.setSeed(3);
const types = ["T cell", "B cell", "Monocyte"];
const centre = [[1.7, 6.0], [7.2, 6.5], [4.7, 1.5]];
const cells = bl.toTable(Array.from({ length: 240 }, (_, i) => {
  const k = i % 3;
  return {
    cell: `cell${i}`, cluster: types[k],
    UMAP1: centre[k][0] + bl.rnorm(1, 0, 0.6)[0], UMAP2: centre[k][1] + bl.rnorm(1, 0, 0.7)[0],
    MS4A1: Math.max(0, (k === 1 ? 3 : 0.3) + bl.rnorm(1, 0, 0.6)[0]),
  };
}));
console.log(bl.umapPlot(cells, { color: "cluster", palette: "okabe_ito", title: "Cell types" }));
console.log(bl.umapPlot(cells, { feature: "MS4A1", title: "MS4A1" }));

## Marker dot plot
// Dot size: the share of cells with the gene. Colour: how much of it.
const m = bl.matrix([[3, 0, 0, 1], [2, 0, 1, 0], [4, 1, 0, 0], [0, 3, 0, 1], [0, 4, 1, 0], [1, 2, 0, 0], [0, 0, 3, 2], [0, 1, 4, 3], [0, 0, 2, 4]]);
const clusters = ["T", "T", "T", "B", "B", "B", "Mono", "Mono", "Mono"];
console.log(bl.dotPlot(m, clusters, { genes: ["CD3E", "MS4A1", "LYZ", "CD14"], height: 270, title: "Markers" }));

## Gene set enrichment (GSEA) plot
// Do the genes of a set gather at one end of a ranked list?
const ranked = bl.table({
  gene: ["g01", "g02", "g03", "g04", "g05", "g06", "g07", "g08", "g09", "g10", "g11", "g12", "g13", "g14", "g15", "g16"],
  score: [3.1, 2.8, 2.4, 2.0, 1.6, 1.1, 0.7, 0.3, -0.2, -0.5, -0.9, -1.3, -1.8, -2.2, -2.7, -3.2],
});
console.log(bl.gseaPlot(ranked, ["g01", "g02", "g04", "g07", "g12"], { title: "A set near the top" }));
