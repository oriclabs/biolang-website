import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUTPUT = path.join(ROOT, "assets", "bio-plot-gallery");

globalThis.window = { __blFetch: { sync: () => "ERROR:gallery previews use embedded data" } };
const wasm = await import("../wasm/bl_wasm.js");
wasm.initSync({ module: await fs.readFile(path.join(ROOT, "wasm", "bl_wasm_bg.wasm")) });
wasm.init();

const plots = [
  {
    id: "manhattan", category: "Genomics",
    description: "Genome-wide association signals across chromosomes.",
    code: `let hits = table([
  {chrom: "chr1", pos: 100, pvalue: 0.4},
  {chrom: "chr1", pos: 300, pvalue: 1e-9},
  {chrom: "chr2", pos: 90, pvalue: 0.03},
  {chrom: "chr2", pos: 260, pvalue: 1e-6},
  {chrom: "chr3", pos: 180, pvalue: 0.2}
])
manhattan(hits, {theme: "publication", title: "Association scan"})`,
  },
  {
    id: "qq_plot", category: "Genomics",
    description: "Observed genetic p-values compared with their null expectation.",
    code: `qq_plot([0.7, 0.4, 0.2, 0.08, 0.01, 1e-4, 1e-8], {
  theme: "publication", title: "P-value calibration"
})`,
  },
  {
    id: "ideogram", category: "Genomics",
    description: "Chromosome bands, stains, and highlighted regions.",
    code: `let bands = table([
  {chrom: "chr1", start: 0, end: 80, band: "p11", stain: "gneg"},
  {chrom: "chr1", start: 80, end: 120, band: "cen", stain: "acen"},
  {chrom: "chr1", start: 120, end: 220, band: "q11", stain: "gpos50"},
  {chrom: "chr2", start: 0, end: 90, band: "p11", stain: "gneg"},
  {chrom: "chr2", start: 90, end: 180, band: "q11", stain: "gpos75"}
])
ideogram(bands, {theme: "publication", title: "Chromosome structure"})`,
  },
  {
    id: "circos", category: "Genomics",
    description: "Circular chromosomes with quantitative tracks and structural links.",
    code: `let segments = table([
  {chrom: "chr1", end: 10000}, {chrom: "chr2", end: 8000},
  {chrom: "chr3", end: 12000}, {chrom: "chr5", end: 9000}
])
let links = table([
  {source_chr: "chr1", source_start: 800, source_end: 1200,
   target_chr: "chr3", target_start: 4800, target_end: 5300, count: 24},
  {source_chr: "chr2", source_start: 3000, source_end: 3000,
   target_chr: "chr5", target_start: 7000, target_end: 7000, count: 8}
])
let depth = table([
  {chrom: "chr1", pos: 1000, depth: 4}, {chrom: "chr1", pos: 6000, depth: 15},
  {chrom: "chr2", pos: 3000, depth: 8}, {chrom: "chr3", pos: 7000, depth: 12}
])
circos({segments: segments, links: links,
  tracks: [{name: "coverage", type: "line", data: depth}]},
  {theme: "publication", title: "Structural variants"})`,
  },
  {
    id: "hic_map", category: "Genomics",
    description: "Chromatin contact intensity across genomic bins.",
    code: `let contacts = matrix([
  [18, 12, 5, 2, 1], [12, 20, 10, 4, 2], [5, 10, 17, 11, 5],
  [2, 4, 11, 19, 13], [1, 2, 5, 13, 21]
])
hic_map(contacts, {theme: "publication", title: "Hi-C contact map"})`,
  },
  {
    id: "oncoprint", category: "Cancer Genomics",
    description: "Alteration patterns across genes and patient samples.",
    code: `let mutations = table({
  gene: ["TP53", "TP53", "BRCA1", "EGFR", "KRAS", "KRAS"],
  sample: ["S01", "S02", "S01", "S03", "S02", "S04"],
  type: ["missense", "nonsense", "frameshift", "amplification", "missense", "deletion"]
})
oncoprint(mutations, {theme: "publication", title: "Tumour alterations"})`,
  },
  {
    id: "rainfall", category: "Variant & Mutation",
    description: "Inter-mutation distances that reveal localized hypermutation.",
    code: `let variants = table([
  {chrom: "chr1", pos: 10}, {chrom: "chr1", pos: 30},
  {chrom: "chr1", pos: 500}, {chrom: "chr2", pos: 100},
  {chrom: "chr2", pos: 105}, {chrom: "chr2", pos: 900}
])
rainfall(variants, {theme: "publication", title: "Mutation spacing"})`,
  },
  {
    id: "cnv_plot", category: "Variant & Mutation",
    description: "Copy-number gains and losses across the genome.",
    code: `let segments = table([
  {chrom: "chr1", start: 0, end: 80, log2ratio: -0.5},
  {chrom: "chr1", start: 80, end: 180, log2ratio: 0.08},
  {chrom: "chr2", start: 0, end: 100, log2ratio: 0.65},
  {chrom: "chr2", start: 100, end: 210, log2ratio: -0.1}
])
cnv_plot(segments, {theme: "publication", title: "Copy-number profile"})`,
  },
  {
    id: "lollipop", category: "Variant & Mutation",
    description: "Mutation positions and frequencies along a protein.",
    code: `let mutations = table([
  {position: 75, label: "R75Q", height: 12},
  {position: 175, label: "R175H", height: 48},
  {position: 248, label: "R248Q", height: 35},
  {position: 273, label: "R273H", height: 42}
])
lollipop(mutations, {theme: "publication", title: "TP53 mutations", length: 393})`,
  },
  {
    id: "violin", category: "Statistical",
    description: "Distribution shape and concentration for several groups.",
    code: `let groups = table([
  {group: "Control", value: 4.8}, {group: "Control", value: 5.0},
  {group: "Control", value: 5.2}, {group: "Control", value: 5.5},
  {group: "Treated", value: 6.4}, {group: "Treated", value: 7.1},
  {group: "Treated", value: 7.9}, {group: "Treated", value: 8.8}
])
violin(groups, {theme: "publication", title: "Expression by group"})`,
  },
  {
    id: "density", category: "Statistical",
    description: "A smooth view of the distribution of continuous measurements.",
    code: `density([1.0, 1.1, 1.3, 1.5, 1.8, 2.0, 2.1, 2.4, 3.0, 3.2, 3.5, 4.4], {
  theme: "publication", title: "Quality distribution"
})`,
  },
  {
    id: "kaplan_meier", category: "Statistical",
    description: "Survival and time-to-event probability, censoring, and group differences.",
    code: `let survival = table([
  {time: 1, event: 1, arm: "Control"}, {time: 2, event: 0, arm: "Control"},
  {time: 3, event: 1, arm: "Control"}, {time: 1, event: 0, arm: "Treatment"},
  {time: 4, event: 1, arm: "Treatment"}, {time: 5, event: 0, arm: "Treatment"}
])
kaplan_meier(survival, {group: "arm", theme: "publication", title: "Time to recovery"})`,
  },
  {
    id: "forest_plot", category: "Statistical",
    description: "Study estimates, uncertainty intervals, and a neutral reference.",
    code: `let trials = table([
  {study: "Trial A", ratio: 0.72, lower: 0.51, upper: 1.01, precision: 4.0},
  {study: "Trial B", ratio: 1.18, lower: 0.94, upper: 1.49, precision: 9.0},
  {study: "Trial C", ratio: 0.84, lower: 0.67, upper: 1.06, precision: 7.0}
])
forest_plot(trials, {label: "study", estimate: "ratio", weight: "precision",
  scale: "log", theme: "publication", title: "Treatment effect"})`,
  },
  {
    id: "roc_curve", category: "Statistical",
    description: "Classifier sensitivity and false-positive trade-offs.",
    code: `let classifier = table([
  {score: 0.95, label: 1}, {score: 0.82, label: 1},
  {score: 0.67, label: 0}, {score: 0.55, label: 1},
  {score: 0.31, label: 0}, {score: 0.08, label: 0}
])
roc_curve(classifier, {theme: "publication", title: "Classifier performance"})`,
  },
  {
    id: "pca_plot", category: "Statistical",
    description: "Sample separation along the leading principal components.",
    code: `let points = table([
  {pc1: -2.1, pc2: 0.4, group: "Control"}, {pc1: -1.6, pc2: -0.2, group: "Control"},
  {pc1: -1.9, pc2: 0.8, group: "Control"}, {pc1: 1.5, pc2: 1.2, group: "Treated"},
  {pc1: 1.9, pc2: 0.7, group: "Treated"}, {pc1: 2.3, pc2: 1.4, group: "Treated"}
])
pca_plot(points, {group_col: "group", theme: "publication", title: "PCA of samples"})`,
  },
  {
    id: "sashimi", category: "RNA & Splicing",
    description: "Read coverage and splice-junction support across a locus.",
    code: `let coverage = table([
  {pos: 100, depth: 2}, {pos: 180, depth: 12},
  {pos: 260, depth: 5}, {pos: 400, depth: 9}, {pos: 480, depth: 3}
])
let junctions = table([
  {chrom: "chr1", start: 100, end: 300, count: 80, strand: "+"},
  {chrom: "chr1", start: 180, end: 400, count: 25, strand: "+"},
  {chrom: "chr1", start: 400, end: 480, count: 8, strand: "+"}
])
sashimi({coverage: coverage, junctions: junctions}, {
  theme: "publication", title: "Example splice junctions"
})`,
  },
  {
    id: "clustered_heatmap", category: "RNA & Splicing",
    description: "Expression patterns reordered by hierarchical similarity.",
    code: `let expression = matrix([
  [5.0, 2.0, 8.0, 7.0], [6.0, 1.0, 9.0, 8.0],
  [2.0, 7.0, 3.0, 2.0], [1.0, 8.0, 2.0, 3.0]
])
clustered_heatmap(expression, {theme: "publication", title: "Gene expression"})`,
  },
  {
    id: "sequence_logo", section: "sequence-viz", category: "Sequence & Structure",
    description: "Base conservation and information content across an aligned motif.",
    code: `sequence_logo([
  "ATGCATGC", "ATGGATGC", "ATGCATGA", "ATGCATGC", "ATGCATGC"
], {theme: "publication", title: "Binding motif"})`,
  },
  {
    id: "phylo_tree", section: "sequence-viz", category: "Sequence & Structure",
    description: "Evolutionary relationships and branch lengths from Newick data.",
    code: `phylo_tree("((Human:0.1,Chimp:0.12):0.2,(Mouse:0.35,Rat:0.32):0.15);", {
  theme: "publication", title: "Phylogeny"
})`,
  },
  {
    id: "venn", category: "Set Comparison",
    description: "Shared and unique members across two to four sets.",
    code: `venn({
  RNA: ["TP53", "MYC", "EGFR", "VEGFA"],
  ATAC: ["MYC", "EGFR", "SOX2", "GATA3"],
  ChIP: ["EGFR", "SOX2", "RUNX1"]
}, {theme: "publication", title: "Gene-set overlap"})`,
  },
  {
    id: "upset", category: "Set Comparison",
    description: "Intersection sizes when several sets become difficult to compare as circles.",
    code: `upset({
  RNA: ["TP53", "MYC", "EGFR", "VEGFA"],
  ATAC: ["MYC", "EGFR", "SOX2", "GATA3"],
  ChIP: ["EGFR", "SOX2", "RUNX1"]
}, {theme: "publication", title: "Multi-omics intersections"})`,
  },
];

await fs.mkdir(OUTPUT, { recursive: true });
const manifest = [];

for (const plot of plots) {
  wasm.reset();
  const result = JSON.parse(wasm.evaluate(plot.code));
  if (!result.ok) throw new Error(`${plot.id}: ${result.error}`);
  const rendered = result.results?.find((item) => item.kind === "plot" && item.format === "svg");
  const svg = rendered?.data;
  if (!svg?.startsWith("<svg") || /<script\b/i.test(svg)) {
    throw new Error(`${plot.id}: evaluator did not return a safe SVG plot`);
  }

  const svgName = `${plot.id}.svg`;
  const pngName = `${plot.id}@2x.png`;
  await fs.writeFile(path.join(OUTPUT, svgName), `${svg}\n`, "utf8");
  await sharp(Buffer.from(svg)).resize({ width: 1600, withoutEnlargement: false }).png({ compressionLevel: 9 }).toFile(path.join(OUTPUT, pngName));

  const viewBox = svg.match(/\bviewBox="([^"]+)"/)?.[1]?.split(/\s+/).map(Number);
  const theme = svg.match(/\bdata-biolang-theme="([^"]+)"/)?.[1] || "renderer-default";
  manifest.push({
    id: plot.id,
    section: plot.section || plot.id,
    category: plot.category,
    description: plot.description,
    code: plot.code,
    theme,
    svg: `../../assets/bio-plot-gallery/${svgName}`,
    png: `../../assets/bio-plot-gallery/${pngName}`,
    aspectRatio: viewBox?.length === 4 && viewBox[3] > 0 ? Number((viewBox[2] / viewBox[3]).toFixed(4)) : 1.3333,
  });
  process.stdout.write(`generated ${plot.id} (${theme})\n`);
}

await fs.writeFile(path.join(OUTPUT, "manifest.json"), `${JSON.stringify({ schema: 1, plots: manifest }, null, 2)}\n`, "utf8");
console.log(`generated ${manifest.length} BioLang plot previews in ${path.relative(ROOT, OUTPUT)}`);
