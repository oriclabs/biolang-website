// Written by scripts/build-playground-examples.mjs from scripts/playground/*.bl.
window.PlaygroundExamples = [
 {
  "cat": "Plots: charts"
 },
 {
  "name": "Bar chart",
  "code": "# How many of each base? A bar chart always starts at zero.\nlet seq = dna\"ATGGAGGAGCCGCAGTCAGATCCTAGCGTCGAGCCCCCTCTGAGTCAGGAAACATTTTCAGACCTATGGAAACTACTTCCTGAA\"\nlet n = base_counts(seq)\nlet counts = table({base: [\"A\", \"C\", \"G\", \"T\"], count: [n.A, n.C, n.G, n.T]})\nplot(counts, {type: \"bar\", x: \"base\", y: \"count\", title: \"Bases in the start of TP53\"})\n"
 },
 {
  "name": "Line chart with two groups",
  "code": "# One line for each column named in `y`.\nlet growth = table({\n  day: [1, 2, 3, 4, 5, 6],\n  control: [1.0, 1.3, 1.6, 1.8, 2.1, 2.3],\n  treated: [1.0, 1.7, 2.6, 3.4, 4.5, 5.2]\n})\nplot(growth, {type: \"line\", theme: \"publication\", x: \"day\", y: [\"control\", \"treated\"], title: \"Cell growth\"})\n"
 },
 {
  "name": "Histogram",
  "code": "# 500 read lengths around 150, in 25 bins.\nset_seed(1)\nlet lengths = rnorm(500, 150, 12)\nprintln(f\"mean {mean(lengths):.1f}, median {median(lengths):.1f}\")\nhistogram(lengths, {bins: 25, title: \"Read lengths\", xlabel: \"Bases\", ylabel: \"Reads\"})\n"
 },
 {
  "name": "Scatter plot and its fitted line",
  "code": "# Two genes measured in the same samples, then the line through them.\nlet genes = table({\n  a: [1.2, 2.3, 3.1, 4.8, 5.0, 6.7, 7.1, 8.4],\n  b: [2.0, 2.9, 3.8, 5.1, 4.7, 7.2, 6.9, 9.1]\n})\nprintln(plot(genes, {type: \"scatter\", theme: \"publication\", x: \"a\", y: \"b\", title: \"Two genes that rise together\"}))\nlet fit = linear_fit_data(col(genes, \"a\"), col(genes, \"b\"))\nprintln(f\"slope {fit.slope:.2f}, intercept {fit.intercept:.2f}\")\nplot(fit.data, {\n  type: \"confidence\", theme: \"publication\", x: \"x\", y: \"fitted\",\n  ymin: \"confidence_lower\", ymax: \"confidence_upper\",\n  title: \"The line, and where it lies with 95% confidence\", xlabel: \"a\", ylabel: \"b\"\n})\n"
 },
 {
  "name": "One plot, four themes",
  "code": "# The same histogram four ways. Nearly every plot takes a `theme` like this.\nlet quality = [28, 31, 35, 36, 36, 37, 38, 38, 39, 40, 33, 34, 36, 37, 30, 38, 39, 35, 36, 37]\n# ggplot: as in R, and what histogram() uses by itself. classic: axes only.\n# publication: a pale grid. dark: for slides and dark pages.\n[\"ggplot\", \"classic\", \"publication\", \"dark\"] |> each(|theme| {\n  println(histogram(quality, {bins: 6, theme: theme, title: f\"Theme: {theme}\", xlabel: \"Phred score\", ylabel: \"Reads\"}))\n})\n"
 },
 {
  "cat": "Plots: statistics"
 },
 {
  "name": "Box plots of two groups",
  "code": "# Three genes in two conditions, drawn side by side.\nset_seed(42)\nlet names = [\"TP53\", \"MYC\", \"EGFR\"]\nlet gene = range(0, 36) |> map(|i| names[i % 3])\nlet condition = range(0, 36) |> map(|i| if i < 18 { \"control\" } else { \"treated\" })\nlet level = range(0, 36) |> map(|i| 5 + (i % 3) + (if i < 18 { 0 } else { 1.5 }) + rnorm(1)[0])\ngrouped_boxplot_plot(level, gene, condition, {\n  title: \"Expression by gene\", x_label: \"Gene\", y_label: \"log2 expression\",\n  legend_title: \"Condition\", palette: \"okabe_ito\"\n})\n"
 },
 {
  "name": "Violins with every point",
  "code": "# A plot built from layers: violins first, then the points on top.\nset_seed(7)\nlet t = table({\n  group: range(0, 90) |> map(|i| [\"control\", \"low dose\", \"high dose\"][i % 3]),\n  score: range(0, 90) |> map(|i| 12 + 1.5 * (i % 3) + rnorm(1)[0])\n})\nlayered_plot(t, {\n  x: \"group\", y: \"score\", fill_by: \"group\", x_levels: [\"control\", \"low dose\", \"high dose\"],\n  layers: [{geom: \"violin\"}, {geom: \"jitter\", alpha: 0.6}], title: \"Score by dose\"\n})\n"
 },
 {
  "name": "Is it normal? Before and after logs",
  "code": "# Most values are small and a few are large. Taking logs evens them out.\nset_seed(4)\nlet logs = rnorm(400, 3, 0.8)\nlet values = logs |> map(|v| pow(2.0, v))\nprintln(f\"Shapiro-Wilk p: {shapiro_wilk(values).p_value:.2e} as measured, {shapiro_wilk(logs).p_value:.2f} after log2\")\nprintln(histogram(values, {bins: 30, title: \"As measured\", xlabel: \"Expression\", ylabel: \"Genes\"}))\nhistogram(logs, {bins: 30, title: \"After log2\", xlabel: \"log2 expression\", ylabel: \"Genes\"})\n"
 },
 {
  "name": "Four measurements at once",
  "code": "# Every pair as a scatter plot, with each one's own shape on the diagonal.\nset_seed(42)\nlet a = rnorm(60, 10, 2)\nlet seeds = table({\n  length: a,\n  width: a |> map(|v| v * 0.5 + rnorm(1, 0, 0.6)[0]),\n  mass: a |> map(|v| v * v * 0.2 + rnorm(1, 0, 3)[0]),\n  gc: rnorm(60, 45, 4)\n})\nscatterplot_matrix(seeds)\n"
 },
 {
  "name": "Survival curve",
  "code": "# The share of patients still alive over time. A tick marks a patient who left the study.\nlet patients = table({\n  months: [8.4, 27.7, 9.9, 2.9, 13.9, 1.4, 1.3, 11.6, 46.7, 14.9, 2.4, 10.5, 3.0, 19.0, 18.0, 15.9, 47.8, 36.9, 9.8, 25.2],\n  died: [1, 0, 1, 1, 1, 1, 1, 0, 0, 1, 1, 1, 1, 1, 1, 1, 0, 0, 1, 0]\n})\nkaplan_meier(patients, {time: \"months\", event: \"died\", title: \"Overall survival\"})\n"
 },
 {
  "name": "Forest plot",
  "code": "# Odds ratios of four studies. An interval that crosses 1 shows no clear effect.\nlet studies = table({\n  study: [\"Study A\", \"Study B\", \"Study C\", \"Study D\"],\n  or: [1.4, 0.9, 1.8, 1.2], lo: [1.05, 0.6, 1.2, 0.95], hi: [1.9, 1.3, 2.6, 1.5],\n  n: [400, 150, 90, 820]\n})\nforest_plot(studies, {\n  label: \"study\", estimate: \"or\", lower: \"lo\", upper: \"hi\", weight: \"n\",\n  scale: \"log\", title: \"Odds ratios, sized by number of patients\"\n})\n"
 },
 {
  "name": "Mosaic plot",
  "code": "# A table of counts as areas, coloured where a count is far from expected.\nlet counts = table({genotype: [\"AA\", \"Aa\", \"aa\"], mild: [40, 25, 5], moderate: [20, 30, 15], severe: [5, 15, 25]})\nmosaic_plot(counts, {shade: true, title: \"Genotype and severity\"})\n"
 },
 {
  "cat": "Plots: expression and cells"
 },
 {
  "name": "Volcano and MA plots",
  "code": "# 2,000 made-up genes, 100 of them changed on purpose.\nset_seed(11)\nlet noise = rnorm(2000)\nlet spread = runif(2000)\nlet de = range(0, 2000) |> map(|i| {\n  let shift = if i < 60 { 2.2 } else if i < 100 { -2.2 } else { 0.0 }\n  let error = 0.35 + spread[i] * 0.35  # some genes are noisier\n  let change = shift + noise[i] * error\n  {gene: f\"gene{i + 1}\", baseMean: pow(2.0, 4 + (i * 37 % 100) / 10.0), log2fc: change,\n   pvalue: 2 * (1 - pnorm(abs(change) / error))}\n}) |> to_table()\nlet hits = de |> filter(|r| r.pvalue < 0.001 and abs(r.log2fc) > 1)\nprintln(f\"{nrow(hits)} genes pass both cut-offs\")\nprintln(volcano(de, {title: \"Volcano plot\"}))\nma_plot(de, {title: \"MA plot\"})\n"
 },
 {
  "name": "Clustered heatmap",
  "code": "# Genes and samples put in order of likeness, with the trees drawn.\nlet expr = table({\n  gene: [\"TP53\", \"MYC\", \"EGFR\", \"BRCA1\", \"KRAS\", \"CDK1\", \"CCNB1\", \"MKI67\"],\n  ctrl_1: [8.00, 6.52, 9.48, 5.06, 3.82, 9.80, 5.42, 9.43],\n  ctrl_2: [8.34, 7.35, 8.94, 4.66, 4.05, 9.65, 5.12, 9.58],\n  ctrl_3: [8.16, 6.20, 9.06, 4.89, 4.07, 9.37, 5.15, 9.28],\n  treat_1: [10.67, 5.05, 8.28, 6.91, 2.55, 8.93, 7.55, 7.27],\n  treat_2: [11.11, 5.09, 9.43, 6.89, 2.95, 9.67, 8.00, 7.17],\n  treat_3: [10.26, 4.56, 8.72, 7.05, 2.51, 8.67, 7.78, 7.25]\n})\nclustered_heatmap(expr, {order: \"hierarchical\", theme: \"publication\", title: \"Control and treated\"})\n"
 },
 {
  "name": "PCA of samples",
  "code": "# Do samples of one group sit together?\nlet samples = table({\n  sample: [\"control_1\", \"control_2\", \"control_3\", \"drug_a_1\", \"drug_a_2\", \"drug_a_3\", \"drug_b_1\", \"drug_b_2\", \"drug_b_3\"],\n  group: [\"control\", \"control\", \"control\", \"drug_a\", \"drug_a\", \"drug_a\", \"drug_b\", \"drug_b\", \"drug_b\"],\n  g1: [5.84, 4.95, 5.79, 7.37, 6.07, 6.96, 9.04, 9.56, 9.65],\n  g2: [5.53, 5.29, 6.24, 6.85, 7.77, 7.19, 8.40, 8.75, 8.60],\n  g3: [4.96, 4.53, 4.75, 7.98, 8.21, 6.55, 9.54, 8.75, 9.30],\n  g4: [5.56, 5.53, 4.44, 3.57, 4.13, 2.78, 1.46, 1.78, 2.55],\n  g5: [4.32, 5.43, 4.91, 3.50, 3.54, 4.45, 2.07, 2.47, 1.91]\n})\npca_plot(samples, {color: \"group\", labels: true, title: \"PCA of nine samples\"})\n"
 },
 {
  "name": "Cell map (UMAP) and markers",
  "code": "# Cells by type, then coloured by how strongly they express a B cell marker.\nset_seed(3)\nlet types = [\"T cell\", \"B cell\", \"Monocyte\"]\nlet centre = [[1.7, 6.0], [7.2, 6.5], [4.7, 1.5]]\nlet cells = range(0, 240) |> map(|i| {\n  let k = i % 3\n  {cell: f\"cell{i}\", cluster: types[k],\n   UMAP1: centre[k][0] + rnorm(1, 0, 0.6)[0], UMAP2: centre[k][1] + rnorm(1, 0, 0.7)[0],\n   MS4A1: max([0.0, (if k == 1 { 3.0 } else { 0.3 }) + rnorm(1, 0, 0.6)[0]])}\n}) |> to_table()\nprintln(umap_plot(cells, {color: \"cluster\", palette: \"okabe_ito\", title: \"Cell types\"}))\numap_plot(cells, {feature: \"MS4A1\", title: \"MS4A1\"})\n"
 },
 {
  "name": "Marker dot plot",
  "code": "# Dot size: the share of cells with the gene. Colour: how much of it.\nlet m = matrix([[3, 0, 0, 1], [2, 0, 1, 0], [4, 1, 0, 0], [0, 3, 0, 1], [0, 4, 1, 0], [1, 2, 0, 0], [0, 0, 3, 2], [0, 1, 4, 3], [0, 0, 2, 4]])\nlet clusters = [\"T\", \"T\", \"T\", \"B\", \"B\", \"B\", \"Mono\", \"Mono\", \"Mono\"]\ndot_plot(m, clusters, {genes: [\"CD3E\", \"MS4A1\", \"LYZ\", \"CD14\"], height: 270, title: \"Markers\"})\n"
 },
 {
  "name": "Gene set enrichment (GSEA) plot",
  "code": "# Do the genes of a set gather at one end of a ranked list?\nlet ranked = table({\n  gene: [\"g01\", \"g02\", \"g03\", \"g04\", \"g05\", \"g06\", \"g07\", \"g08\", \"g09\", \"g10\", \"g11\", \"g12\", \"g13\", \"g14\", \"g15\", \"g16\"],\n  score: [3.1, 2.8, 2.4, 2.0, 1.6, 1.1, 0.7, 0.3, -0.2, -0.5, -0.9, -1.3, -1.8, -2.2, -2.7, -3.2]\n})\ngsea_plot(ranked, [\"g01\", \"g02\", \"g04\", \"g07\", \"g12\"], {title: \"A set near the top\"})\n"
 },
 {
  "cat": "Plots: genomes and variants"
 },
 {
  "name": "Manhattan and Q-Q plots",
  "code": "# 3,000 made-up variants with one real signal on chromosome 4.\nset_seed(5)\nlet p = runif(3000)\nlet gwas = range(0, 3000) |> map(|i| {\n  let chrom = i / 500 + 1\n  let near = abs(i - 1750)\n  {snp: f\"rs{i + 1}\", chrom: f\"chr{int(chrom)}\", pos: (i % 500) * 300000 + 1,\n   pvalue: if near < 8 { pow(10.0, near - 11) } else { p[i] }}\n}) |> to_table()\nprintln(manhattan(gwas, {title: \"Manhattan plot\"}))\nqq_plot(col(gwas, \"pvalue\"), {envelope: true, title: \"Q-Q plot\"})\n"
 },
 {
  "name": "Mutations along a protein",
  "code": "# Known TP53 hotspots. The counts are made up.\nlet muts = table({\n  position: [175, 220, 245, 248, 273, 282], count: [12, 3, 5, 8, 9, 5],\n  label: [\"R175H\", \"Y220C\", \"G245S\", \"R248Q\", \"R273H\", \"R282W\"]\n})\nlollipop(muts, {length: 393, title: \"TP53\"})\n"
 },
 {
  "name": "Oncoprint",
  "code": "# Which patients carry a mutation in which gene?\nlet muts = table({\n  gene: [\"TP53\", \"TP53\", \"TP53\", \"KRAS\", \"KRAS\", \"EGFR\", \"PIK3CA\"],\n  sample: [\"S1\", \"S2\", \"S4\", \"S1\", \"S3\", \"S2\", \"S4\"],\n  type: [\"missense\", \"nonsense\", \"missense\", \"missense\", \"missense\", \"frameshift\", \"splice\"]\n})\noncoprint(muts)\n"
 },
 {
  "name": "Read depth and genes",
  "code": "# Depth along a region, then the genes in it.\nlet depth = table({\n  chrom: range(0, 100) |> map(|i| \"chr1\"),\n  pos: range(0, 100) |> map(|i| 1000 + i * 110),\n  coverage: range(0, 100) |> map(|i| 20 + 15 * sin(i / 8.0) + (if i > 55 and i < 70 { 25 } else { 0 }))\n})\nlet genes = table({\n  chrom: [\"chr1\", \"chr1\", \"chr1\", \"chr1\"], start: [1000, 4000, 4500, 9000], end: [3000, 6000, 8000, 12000],\n  name: [\"GENE1\", \"GENE2\", \"GENE3\", \"GENE4\"], strand: [\"+\", \"-\", \"+\", \"-\"]\n})\nprintln(coverage_track(depth, {chromosome: \"chr1\", title: \"Read depth\"}))\ngenome_track(genes, {title: \"Genes\"})\n"
 },
 {
  "name": "Copy number",
  "code": "# Gains above 0.2 and losses below -0.2 are coloured.\nlet segments = table({\n  chrom: [\"chr1\", \"chr1\", \"chr2\", \"chr2\", \"chr3\", \"chr3\"],\n  start: [1, 120000000, 1, 90000000, 1, 100000000],\n  end: [120000000, 248956422, 90000000, 242193529, 100000000, 198295559],\n  log2ratio: [0.45, 0.02, -0.6, 0.1, 0.0, 0.8]\n})\ncnv_plot(segments, {title: \"Copy number\"})\n"
 },
 {
  "name": "Circos plot",
  "code": "# Chromosomes in a circle, with two rearrangements as ribbons.\nlet genome = {\n  segments: table({chrom: [\"chr1\", \"chr2\", \"chr3\"], end: [248956422, 242193529, 198295559]}),\n  links: table({\n    source_chrom: [\"chr1\", \"chr2\"], source_start: [10000000, 50000000], source_end: [15000000, 56000000],\n    target_chrom: [\"chr3\", \"chr1\"], target_start: [90000000, 150000000], target_end: [96000000, 158000000]\n  })\n}\ncircos(genome, {title: \"Two rearrangements\"})\n"
 },
 {
  "name": "Overlaps: Venn and UpSet",
  "code": "# The same gene lists both ways. UpSet stays readable with many lists.\nlet sets = {\n  ChIP: [\"g1\", \"g2\", \"g3\", \"g4\", \"g5\", \"g6\"],\n  RNA: [\"g2\", \"g3\", \"g7\", \"g8\"],\n  ATAC: [\"g1\", \"g2\", \"g3\", \"g8\", \"g9\"]\n}\nprintln(venn(sets, {title: \"Venn diagram\"}))\nupset_plot(sets, {title: \"UpSet plot\"})\n"
 },
 {
  "cat": "Plots: from Learn lessons"
 },
 {
  "name": "What does a steroid do to 14,981 genes?",
  "code": "# Real data, read from GitHub: airway cells with and without a steroid.\n# The lesson explains each step: https://learn.biolang.dev/tutorials/visualization/\nlet data = \"https://raw.githubusercontent.com/oriclabs/biolang-samples/8854498818fe6c798ff0ca5b6f582634db53b953/data/\"\nlet results = read_csv(data + \"steroid_results.csv\")\nlet certain = results |> filter(|r| r.padj < 0.05)\nprintln(f\"{nrow(results)} genes, {nrow(certain)} changed\")\nprintln(histogram(col(results, \"log2fc\"), {bins: 20, bin_rule: \"span\", title: \"Most genes hardly change\"}))\nvolcano(results, {p: \"padj\", title: \"With the steroid, against without\"})\n"
 },
 {
  "name": "The top 20 genes as a heatmap",
  "code": "# Real data. Each row is one gene, scaled to its own mean.\n# The lesson explains each step: https://learn.biolang.dev/tutorials/visualization/\nlet data = \"https://raw.githubusercontent.com/oriclabs/biolang-samples/8854498818fe6c798ff0ca5b6f582634db53b953/data/\"\nlet levels = read_csv(data + \"steroid_levels.csv\")\nlet samples = columns(levels) |> filter(|c| c != \"gene\")\nlet scores = levels |> map(|r| normalize(samples |> map(|s| r[s]), \"zscore\"))\nprintln(heatmap(scores, {row_labels: col(levels, \"gene\"), col_labels: samples, title: \"The top 20 genes\"}))\n\n# One gene up close\nlet row = (levels |> filter(|r| r.gene == \"PER1\"))[0]\nlet one = table({group: samples |> map(|s| split(s, \"_\")[0]), level: samples |> map(|s| row[s])})\nlayered_plot(one, {\n  x: \"group\", y: \"level\", x_levels: [\"untreated\", \"treated\"], title: \"PER1\",\n  layers: [{geom: \"boxplot\"}, {geom: \"point\"}]\n})\n"
 },
 {
  "name": "From read counts to changed genes",
  "code": "# Real data: 8 samples from 4 donors. This takes some seconds.\n# The lesson explains each step: https://learn.biolang.dev/tutorials/rnaseq-de/\nlet data = \"https://raw.githubusercontent.com/oriclabs/biolang-samples/8854498818fe6c798ff0ca5b6f582634db53b953/data/\"\nlet samples = read_tsv(data + \"airway_samples.tsv\")\nlet names = col(samples, \"sample\")\nlet counts = filter_low_counts(read_tsv(data + \"airway_counts.tsv\"), 10, 4)\nlet factors = size_factors(counts)\nlet depth = mean(names |> map(|s| sum(col(counts, s))))\nlet logs = range(0, len(names)) |> reduce(counts, |t, i| {\n  let total = factors[i] * depth\n  t |> mutate(names[i], |r| log2(r[names[i]] / total * 1000000.0 + 1.0))\n})\n\n# The donor matters as well as the steroid, so both are in the model\nlet design = model_matrix(samples, \"~ cell + dex\", {rows: \"sample\", reference: {dex: \"untrt\"}})\nlet results = gene_lm_test(gene_lm_fit(logs, design), \"dextrt\").results\nlet changed = results |> filter(|r| r.padj < 0.05)\nprintln(f\"tested {nrow(results)} genes, {nrow(changed)} changed\")\nvolcano(results, {p: \"padj\", title: \"With the steroid, against without\"})\n"
 },
 {
  "cat": "Databases: live answers"
 },
 {
  "name": "A gene in NCBI and Ensembl",
  "code": "# Asks the databases now, from your browser. No key is needed.\nlet gene = ncbi_gene(\"BRCA1\")\nprintln(f\"{gene.symbol}: {gene.description}\")\nprintln(gene.summary)\n\nlet place = ensembl_symbol(\"homo_sapiens\", \"BRCA1\")\nprintln(f\"\\nchr{place.chromosome}:{place.start}-{place.end} ({place.id})\")\n",
  "network": true
 },
 {
  "name": "A protein in UniProt",
  "code": "# TP53's entry, and where the protein's domains lie.\nlet p = uniprot_entry(\"P04637\")\nprintln(f\"{p.name}, {p.sequence_length} amino acids\")\nprintln(p.function)\n\nuniprot_features(\"P04637\")\n  |> to_table()\n  |> filter(|f| f.type == \"Region\" or f.type == \"DNA binding\")\n  |> select(\"type\", \"location\", \"description\")\n",
  "network": true
 },
 {
  "name": "Where is a gene active? (GTEx)",
  "code": "# The six tissues with the most albumin RNA.\nlet top = gtex_top_tissues(\"ALB\", 6) |> to_table()\nlet bars = table({\n  tissue: col(top, \"tissue_id\") |> map(|t| replace(t, \"_\", \" \")),\n  tpm: col(top, \"median\") |> map(|m| log10(m + 1))\n})\nprintln(top |> select(\"tissue_id\", \"median\"))\nplot(bars, {type: \"bar\", x: \"tissue\", y: \"tpm\", title: \"ALB, log10(TPM + 1)\", width: 900})\n",
  "network": true
 },
 {
  "name": "Who works with TP53? (STRING)",
  "code": "# Partners of TP53, with a score from 0 to 1 for each link.\nlet links = string_network([\"TP53\", \"MDM2\", \"CDKN1A\", \"BAX\", \"ATM\", \"CHEK2\"], 9606) |> to_table()\nprintln(links |> arrange(\"-score\"))\n\nlet terms = string_enrichment([\"TP53\", \"MDM2\", \"CDKN1A\", \"BAX\", \"ATM\", \"CHEK2\"], 9606)\nprintln(\"\\nWhat they have in common:\")\nterms |> to_table() |> filter(|t| t.category == \"KEGG\") |> arrange(\"fdr\") |> select(\"description\", \"gene_count\", \"fdr\") |> head(8)\n",
  "network": true
 },
 {
  "name": "Rare variants in a gene (gnomAD)",
  "code": "# Every known PCSK9 variant, by how common it is.\nlet gene = gnomad_gene(\"PCSK9\")\nlet variants = to_table(gene.variants)\nlet seen = variants |> filter(|v| v.af != nil and v.af > 0)\nprintln(f\"{nrow(variants)} variants, {nrow(seen)} with a frequency\")\nprintln(f\"{nrow(seen |> filter(|v| v.af < 0.001))} are rarer than 1 in 1,000\")\nhistogram(col(seen, \"af\") |> map(|f| log10(f)), {bins: 30, title: \"PCSK9 variants in gnomAD\", xlabel: \"log10 allele frequency\", ylabel: \"Variants\"})\n",
  "network": true
 },
 {
  "name": "What does a variant do? (Ensembl VEP)",
  "code": "# The effect of one TP53 change on the protein, and its place in the older genome build.\nlet effect = ensembl_vep(\"ENST00000269305.9:c.817C>T\")[0]\nprintln(f\"Most severe: {effect.most_severe_consequence}\")\nprintln(effect.transcript_consequences |> to_table() |> head(5))\n\nlet old = liftover(\"17\", 7673803, 7673803, \"GRCh38\", \"GRCh37\")\nprintln(f\"GRCh38 17:{old.input_start} is GRCh37 {old.mapped_chrom}:{old.mapped_start}\")\n",
  "network": true
 },
 {
  "name": "Disease variants (ClinVar)",
  "code": "# Up to ten pathogenic variants in the LDL receptor gene.\nclinvar_pathogenic(\"LDLR\", 10) |> to_table() |> select(\"variation_name\", \"clinical_significance\", \"review_status\")\n",
  "network": true
 },
 {
  "name": "Mutations in a cancer study (cBioPortal)",
  "code": "# TP53 mutations in the TCGA breast cancer study, drawn along the protein.\nlet muts = cbio_mutations(\"brca_tcga_pan_can_atlas_2018\", \"TP53\") |> to_table()\nprintln(f\"{nrow(muts)} mutations\")\nlet missense = muts |> filter(|m| m.mutation_type == \"Missense_Mutation\")\nlet counted = missense |> count_by(\"protein_change\")\nlet spots = counted |> map(|r| {\n  position: int(regex_find(r.key, \"[0-9]+\")[0]), count: r.count,\n  label: if r.count >= 6 { replace(r.key, \"p.\", \"\") } else { \"\" }\n}) |> to_table()\nlollipop(spots, {length: 393, max_labels: 200, title: \"TP53 in breast cancer\"})\n",
  "network": true
 },
 {
  "name": "A protein structure (PDB)",
  "code": "# Hemoglobin: the entry and its chains.\nlet entry = pdb_entry(\"4HHB\")\nprintln(entry.title)\nprintln(f\"{entry.method}, {entry.resolution} angstroms\")\npdb_chains(\"4HHB\") |> to_table() |> select(\"description\", \"chains\", \"polymer_type\")\n",
  "network": true
 },
 {
  "name": "Drugs and diseases for a target (Open Targets)",
  "code": "# EGFR's strongest disease links, and how many drugs act on it.\nlet egfr = \"ENSG00000146648\"\nlet drugs = ot_drugs(egfr) |> to_table()\nprintln(f\"{len(unique(col(drugs, \"name\")))} drugs in {nrow(drugs)} drug and disease pairs\")\nlet links = ot_associations(egfr, 8) |> to_table()\nforest_plot(table({\n  label: col(links, \"disease_name\"), estimate: col(links, \"score\"),\n  lower: col(links, \"score\"), upper: col(links, \"score\")\n}), {title: \"EGFR: association score\", reference: 0})\n",
  "network": true
 },
 {
  "name": "Papers and citations (PubMed)",
  "code": "# Find papers, read an abstract, make a reference.\nlet found = pubmed_search(\"BRCA1 PARP inhibitor\", 5)\nprintln(f\"{found.count} papers. The first five: {found.ids}\")\nprintln(pubmed_abstract(found.ids[0]))\nprintln(cite(\"10.1038/nature12373\", \"vancouver\"))\n",
  "network": true
 },
 {
  "name": "Fetch a sequence and analyse it",
  "code": "# TP53's messenger RNA from NCBI: its bases, and a plot of GC along it.\nlet record = ncbi_fetch(\"NM_000546\", \"nucleotide\")\nlet lines = split(record, \"\\n\")\nprintln(lines[0])\nlet seq = lines |> filter(|l| !starts_with(l, \">\")) |> join(\"\")\nprintln(f\"{len(seq)} bases, GC {gc_content(dna(seq)) * 100:.1f}%\")\nlet step = 50\nlet windows = range(0, idiv(len(seq) - 200, step)) |> map(|i| {\n  start: i * step, gc: gc_content(dna(substr(seq, i * step, 200))) * 100\n}) |> to_table()\nplot(windows, {type: \"line\", x: \"start\", y: \"gc\", title: \"GC% along TP53's mRNA, 200 bases at a time\"})\n",
  "network": true
 }
];
