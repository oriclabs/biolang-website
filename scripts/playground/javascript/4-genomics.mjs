// category: Plots: genomes and variants

## Manhattan and Q-Q plots
// 3,000 made-up variants with one real signal on chromosome 4.
bl.setSeed(5);
const variants = bl.runif(3000).map((p, i) => {
  const near = Math.abs(i - 1750);
  return {
    snp: `rs${i + 1}`, chrom: `chr${Math.floor(i / 500) + 1}`, pos: (i % 500) * 300000 + 1,
    pvalue: near < 8 ? 10 ** (near - 11) : p,
  };
});
console.log(bl.manhattan(bl.toTable(variants), { title: "Manhattan plot" }));
console.log(bl.qqPlot(variants.map((v) => v.pvalue), { envelope: true, title: "Q-Q plot" }));

## Mutations along a protein
// Known TP53 hotspots. The counts are made up.
const muts = bl.table({
  position: [175, 220, 245, 248, 273, 282], count: [12, 3, 5, 8, 9, 5],
  label: ["R175H", "Y220C", "G245S", "R248Q", "R273H", "R282W"],
});
console.log(bl.lollipop(muts, { length: 393, title: "TP53" }));

## Oncoprint
// Which patients carry a mutation in which gene?
const muts = bl.table({
  gene: ["TP53", "TP53", "TP53", "KRAS", "KRAS", "EGFR", "PIK3CA"],
  sample: ["S1", "S2", "S4", "S1", "S3", "S2", "S4"],
  type: ["missense", "nonsense", "missense", "missense", "missense", "frameshift", "splice"],
});
console.log(bl.oncoprint(muts));

## Read depth and genes
// Depth along a region, then the genes in it.
const depth = bl.toTable(Array.from({ length: 100 }, (_, i) => ({
  chrom: "chr1", pos: 1000 + i * 110, coverage: 20 + 15 * Math.sin(i / 8) + (i > 55 && i < 70 ? 25 : 0),
})));
const genes = bl.table({
  chrom: ["chr1", "chr1", "chr1", "chr1"], start: [1000, 4000, 4500, 9000], end: [3000, 6000, 8000, 12000],
  name: ["GENE1", "GENE2", "GENE3", "GENE4"], strand: ["+", "-", "+", "-"],
});
console.log(bl.coverageTrack(depth, { chromosome: "chr1", title: "Read depth" }));
console.log(bl.genomeTrack(genes, { title: "Genes" }));

## Copy number
// Gains above 0.2 and losses below -0.2 are coloured.
const segments = bl.table({
  chrom: ["chr1", "chr1", "chr2", "chr2", "chr3", "chr3"],
  start: [1, 120000000, 1, 90000000, 1, 100000000],
  end: [120000000, 248956422, 90000000, 242193529, 100000000, 198295559],
  log2ratio: [0.45, 0.02, -0.6, 0.1, 0.0, 0.8],
});
console.log(bl.cnvPlot(segments, { title: "Copy number" }));

## Circos plot
// Chromosomes in a circle, with two rearrangements as ribbons.
const genome = {
  segments: bl.table({ chrom: ["chr1", "chr2", "chr3"], end: [248956422, 242193529, 198295559] }),
  links: bl.table({
    source_chrom: ["chr1", "chr2"], source_start: [10000000, 50000000], source_end: [15000000, 56000000],
    target_chrom: ["chr3", "chr1"], target_start: [90000000, 150000000], target_end: [96000000, 158000000],
  }),
};
console.log(bl.circos(genome, { title: "Two rearrangements" }));

## Overlaps: Venn and UpSet
// The same gene lists both ways. UpSet stays readable with many lists.
const sets = {
  ChIP: ["g1", "g2", "g3", "g4", "g5", "g6"],
  RNA: ["g2", "g3", "g7", "g8"],
  ATAC: ["g1", "g2", "g3", "g8", "g9"],
};
console.log(bl.venn(sets, { title: "Venn diagram" }));
console.log(bl.upsetPlot(sets, { title: "UpSet plot" }));
