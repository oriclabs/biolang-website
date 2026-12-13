// Variants: read, count, filter, place in genes and save, from JavaScript.
// https://biolang.dev/docs/tutorials/variant-analysis.html
import { writeFileSync } from "node:fs";
import { BioLang } from "biolang";

const bl = await BioLang.create();
// A list of {key, count} as text: "chr1 6, chr2 3".
const counts = (list) => list.map((n) => `${n.key} ${n.count}`).join(", ");
// A variant for each new allele of a table's rows: A>C,G gives A>C and A>G.
const alleles = (table) => table.toRows().flatMap((r) => r.alt.split(",").map((alt) => bl.variant(r.chrom, r.pos, r.ref, alt)));

// Step 1: read the file
const variants = bl.toTable(bl.readVcf("patient.vcf"));
const first = variants.toRows()[0];
console.log(`variants ${bl.nrow(variants)}`);
console.log(`first ${first.chrom}:${first.pos} ${first.ref}>${first.alt}`);
console.log(`quality ${first.qual} genotype ${first.genotype}`);

// Step 2: what kinds are there?
const all = alleles(variants);
console.log(`SNPs ${all.filter((v) => bl.isSnp(v)).length} indels ${all.filter((v) => bl.isIndel(v)).length}`);
console.log(`places with two new alleles ${variants.toRows().filter((r) => r.alt.includes(",")).length}`);

// Step 3: keep the calls you can trust
const passed = bl.filter(variants, (r) => r.filter === "PASS");
let good = bl.vcfFilter(passed, 30);
console.log(`passed ${bl.nrow(passed)}`);
console.log(`quality 30 or more ${bl.nrow(good)}`);

// Step 4: how many reads are behind each one?
const depth = bl.alleleFreq(good, "DP"); // the DP number of each variant
good = bl.bindCols(good, bl.table({ depth }));
for (const r of bl.filter(good, (r) => r.depth < 10).toRows()) {
  console.log(`too few reads ${r.chrom}:${r.pos} ${r.depth}`);
}
const kept = bl.filter(good, (r) => r.depth >= 10);
console.log(`mean depth ${bl.mean(depth).toFixed(1)}`);
console.log(`kept ${bl.nrow(kept)}`);

// Step 5: transitions and transversions
const snps = alleles(kept).filter((v) => bl.isSnp(v));
const transitions = snps.filter((v) => bl.isTransition(v)).length;
const transversions = snps.length - transitions;
console.log(`transitions ${transitions} transversions ${transversions} ratio ${(transitions / transversions).toFixed(2)}`);

// Step 6: one copy or both?
console.log(`genotypes ${counts(bl.countBy(kept, "genotype"))}`);
console.log(`heterozygous to homozygous ${bl.hetHomRatio(kept).toFixed(2)}`);

// Step 7: count for each chromosome
console.log(counts(bl.countBy(kept, "chrom")));

// Step 8: which genes are they in?
const genes = bl.table([
  { gene: "GENE1", chrom: "chr1", start: 10000, end: 10800 },
  { gene: "GENE2", chrom: "chr1", start: 12400, end: 14200 },
  { gene: "GENE3", chrom: "chr2", start: 23500, end: 26000 },
  { gene: "GENE4", chrom: "chrX", start: 33500, end: 35000 },
]);
const placed = bl.mutate(bl.mutate(kept, "start", (r) => r.pos - 1), "end", (r) => r.pos);
const hits = bl.bedIntersect(placed, genes, { keep_b: true });
console.log(`in a gene ${bl.nrow(hits)} of ${bl.nrow(kept)}`);
console.log(counts(bl.countBy(hits, "b_gene")));

// Step 9: save the good ones
// BioLang runs as WebAssembly here and cannot write files, so Node does.
const lines = kept.toRows().map((r) =>
  [r.chrom, r.pos, r.id, r.ref, r.alt, r.qual, r.filter, r.info, "GT", r.genotype].join("\t"));
const header = "##fileformat=VCFv4.2\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tpatient1\n";
writeFileSync("kept.vcf", header + lines.join("\n") + "\n");
console.log(`saved ${bl.readVcf("kept.vcf").length} variants`);
bl.dispose();
