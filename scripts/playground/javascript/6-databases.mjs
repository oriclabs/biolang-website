// category: Databases: live answers
// network

## A gene in NCBI and Ensembl
// Asks the databases now, from your browser. No key is needed.
const gene = bl.ncbiGene("BRCA1");
console.log(`${gene.symbol}: ${gene.description}`);
console.log(gene.summary);

const place = bl.ensemblSymbol("homo_sapiens", "BRCA1");
console.log(`chr${place.chromosome}:${place.start}-${place.end} (${place.id})`);

## A protein in UniProt
// TP53's entry, and where the protein's domains lie.
const p = bl.uniprotEntry("P04637");
console.log(`${p.name}, ${p.sequence_length} amino acids`);
console.log(p.function);

const features = [...bl.uniprotFeatures("P04637")]
  .filter((f) => f.type === "Region" || f.type === "DNA binding")
  .map(({ type, location, description }) => ({ type, location, description }));
bl.println(bl.toTable(features));

## Where is a gene active? (GTEx)
// The six tissues with the most albumin RNA.
const top = [...bl.gtexTopTissues("ALB", 6)];
for (const t of top) console.log(`${t.tissue_id} ${t.median}`);
const bars = bl.table({
  tissue: top.map((t) => t.tissue_id.replaceAll("_", " ")),
  tpm: top.map((t) => Math.log10(t.median + 1)),
});
console.log(bl.plot(bars, { type: "bar", x: "tissue", y: "tpm", title: "ALB, log10(TPM + 1)", width: 900 }));

## Who works with TP53? (STRING)
// Partners of TP53, with a score from 0 to 1 for each link.
const proteins = ["TP53", "MDM2", "CDKN1A", "BAX", "ATM", "CHEK2"];
bl.println(bl.arrange(bl.toTable(bl.stringNetwork(proteins, 9606)), "-score"));

console.log("What they have in common:");
const terms = [...bl.stringEnrichment(proteins, 9606)]
  .filter((t) => t.category === "KEGG")
  .sort((a, b) => a.fdr - b.fdr)
  .slice(0, 8)
  .map(({ description, gene_count, fdr }) => ({ description, gene_count, fdr }));
bl.println(bl.toTable(terms));

## Rare variants in a gene (gnomAD)
// Every known PCSK9 variant, by how common it is.
const variants = [...bl.gnomadGene("PCSK9").variants];
const seen = variants.filter((v) => v.af > 0);
console.log(`${variants.length} variants, ${seen.length} with a frequency`);
console.log(`${seen.filter((v) => v.af < 0.001).length} are rarer than 1 in 1,000`);
console.log(bl.histogram(seen.map((v) => Math.log10(v.af)), {
  bins: 30, title: "PCSK9 variants in gnomAD", xlabel: "log10 allele frequency", ylabel: "Variants",
}));

## What does a variant do? (Ensembl VEP)
// The effect of one TP53 change on the protein, and its place in the older genome build.
const effect = bl.ensemblVep("ENST00000269305.9:c.817C>T")[0];
console.log(`Most severe: ${effect.most_severe_consequence}`);
bl.println(bl.head(bl.toTable(effect.transcript_consequences), 5));

const old = bl.liftover("17", 7673803, 7673803, "GRCh38", "GRCh37");
console.log(`GRCh38 17:${old.input_start} is GRCh37 ${old.mapped_chrom}:${old.mapped_start}`);

## Disease variants (ClinVar)
// Up to ten pathogenic variants in the LDL receptor gene.
const found = bl.toTable(bl.clinvarPathogenic("LDLR", 10));
bl.println(bl.select(found, "variation_name", "clinical_significance", "review_status"));

## Mutations in a cancer study (cBioPortal)
// TP53 mutations in the TCGA breast cancer study, drawn along the protein.
const muts = [...bl.cbioMutations("brca_tcga_pan_can_atlas_2018", "TP53")];
console.log(`${muts.length} mutations`);
const missense = bl.toTable(muts.filter((m) => m.mutation_type === "Missense_Mutation"));
const spots = [...bl.countBy(missense, "protein_change")].map(({ key, count }) => ({
  position: Number(key.match(/\d+/)[0]), count,
  label: count >= 6 ? key.replace("p.", "") : "",
}));
console.log(bl.lollipop(bl.toTable(spots), { length: 393, max_labels: 200, title: "TP53 in breast cancer" }));

## A protein structure (PDB)
// Hemoglobin: the entry and its chains.
const entry = bl.pdbEntry("4HHB");
console.log(entry.title);
console.log(`${entry.method}, ${entry.resolution} angstroms`);
bl.println(bl.select(bl.toTable(bl.pdbChains("4HHB")), "description", "chains", "polymer_type"));

## Drugs and diseases for a target (Open Targets)
// EGFR's strongest disease links, and how many drugs act on it.
const egfr = "ENSG00000146648";
const drugs = [...bl.otDrugs(egfr)];
console.log(`${new Set(drugs.map((d) => d.name)).size} drugs in ${drugs.length} drug and disease pairs`);
const links = [...bl.otAssociations(egfr, 8)];
const score = links.map((l) => l.score);
console.log(bl.forestPlot(
  bl.table({ label: links.map((l) => l.disease_name), estimate: score, lower: score, upper: score }),
  { title: "EGFR: association score", reference: 0 },
));

## Papers and citations (PubMed)
// Find papers, read an abstract, make a reference.
const found = bl.pubmedSearch("BRCA1 PARP inhibitor", 5);
console.log(`${found.count} papers. The first five: ${found.ids.join(", ")}`);
console.log(bl.pubmedAbstract(found.ids[0]));
console.log(bl.cite("10.1038/nature12373", "vancouver"));

## Fetch a sequence and analyse it
// TP53's messenger RNA from NCBI: its bases, and a plot of GC along it.
const [title, ...lines] = bl.ncbiFetch("NM_000546", "nucleotide").split("\n");
console.log(title);
const seq = lines.join("");
console.log(`${seq.length} bases, GC ${(bl.gcContent(bl.dna(seq)) * 100).toFixed(1)}%`);
const windows = [];
for (let start = 0; start + 200 < seq.length - 49; start += 50) {
  windows.push({ start, gc: bl.gcContent(bl.dna(seq.slice(start, start + 200))) * 100 });
}
console.log(bl.plot(bl.toTable(windows), { type: "line", x: "start", y: "gc", title: "GC% along TP53's mRNA, 200 bases at a time" }));
