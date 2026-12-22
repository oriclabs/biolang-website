// category: Basics

## Hello DNA
// DNA sequence basics
const seq = bl.dna("ATCGATCGATCG");
console.log(`Sequence: ${seq}`);
console.log(`Length:   ${bl.seqLen(seq)} bp`);
console.log(`GC:      ${(bl.gcContent(seq) * 100).toFixed(1)}%`);

// A sequence knows whether it is DNA, RNA or protein.
const protein = bl.protein("MKAF");
console.log(`Protein: ${protein}`);
console.log(`Protein length: ${protein.length} aa`);

## Variables & Types
// Plain JavaScript values go straight into BioLang's methods.
const name = "BRCA1";
const count = 42;
const ratio = 0.95;
const genes = ["TP53", "EGFR", "BRCA1"];

console.log(`Gene: ${name}`);
console.log(`Count: ${count}`);
console.log(`Genes: ${genes.join(", ")}`);
console.log(`Length: ${genes.length}`);
// What each one is called in BioLang.
for (const value of [name, count, ratio, genes, bl.dna("ACGT")]) console.log(bl.type(value));

## Pipes & Transforms
// JavaScript chains array methods where BioLang uses |>.
const nums = [3, 1, 4, 1, 5, 9, 2, 6];
const result = nums
  .filter((n) => n > 3)
  .sort((a, b) => a - b)
  .map((n) => n * 10);

console.log(`Original: ${nums.join(", ")}`);
console.log(`Filtered, sorted, scaled: ${result.join(", ")}`);
console.log(`Sum: ${bl.sum(result)}`);

// category: Bioinformatics

## DNA Operations
// Complement, transcribe and translate.
const seq = bl.dna("ATCGATCGATCG");
console.log(`Sequence:    ${seq}`);
console.log(`Complement:  ${bl.complement(seq)}`);
console.log(`Rev-comp:    ${bl.reverseComplement(seq)}`);
console.log(`Transcribed: ${bl.transcribe(seq)}`);

// Translate a coding sequence
const coding = bl.dna("ATGAAAGCTTTTGACTGA");
console.log(`DNA:     ${coding}`);
console.log(`Protein: ${bl.translate(coding)}`);

## GC Content Analysis
// GC content of four sequences
const sequences = ["ATCGATCGATCGATCG", "GCGCGCGCATATATAT", "AAATTTAAATTTAAAT", "GCGCGCGCGCGCGCGC"];
const gc = sequences.map((s) => bl.gcContent(bl.dna(s)) * 100);

console.log(`GC% values: ${gc.map((v) => v.toFixed(1)).join(", ")}`);
console.log(`Mean GC%:   ${bl.mean(gc).toFixed(1)}`);
console.log(`Min GC%:    ${bl.min(gc).toFixed(1)}`);
console.log(`Max GC%:    ${bl.max(gc).toFixed(1)}`);

## K-mer Counting
// Count k-mers in a DNA sequence. The answer is a table.
const seq = bl.dna("ATCGATCGATCGATCG");
console.log("3-mer counts:");
bl.println(bl.kmerCount(seq, 3));

console.log("2-mer counts:");
for (const { kmer, count } of bl.kmerCount(seq, 2)) console.log(`${kmer} ${count}`);

## Sequence Literals
// DNA, RNA and protein each have their own kind of value.
const dna = bl.dna("ATGAAAGCGTTCGAA");
const rna = bl.rna("AUGAAAGCGUUCGAA");
const protein = bl.protein("MKAFEPG");

console.log(`DNA:     ${dna} (${bl.seqLen(dna)} bp)`);
console.log(`RNA:     ${rna} (${bl.seqLen(rna)} bases)`);
console.log(`Protein: ${protein} (${protein.length} aa)`);

console.log(`DNA type:     ${bl.type(dna)}`);
console.log(`RNA type:     ${bl.type(rna)}`);
console.log(`Protein type: ${bl.type(protein)}`);

## ORF Finding
// Find open reading frames in a sequence
const seq = bl.dna("AATGATGAAAGCTTTTGACTGAATCGATG");
// At least 15 bases long, stop codon included
const orfs = bl.findOrfs(seq, 15);
console.log(`Sequence: ${seq}`);
console.log(`Found ${orfs.length} ORFs:`);
for (const orf of orfs) console.log(`  ${orf.start}-${orf.end}, frame ${orf.frame}: ${orf.protein}`);

// Codon usage analysis
const usage = bl.codonUsage(bl.dna("ATGAAAGCTTTTGACTGA"));
console.log("Codon usage:");
for (const codon of Object.keys(usage).sort()) console.log(`${codon} ${usage[codon]}`);

// category: Statistics

## Descriptive Stats
// Sum up a list of measurements
const data = [2.5, 3.1, 4.7, 5.2, 3.8, 6.1, 4.3, 5.5];
console.log(`Mean:   ${bl.mean(data).toFixed(2)}`);
console.log(`Median: ${bl.median(data)}`);
console.log(`Stdev:  ${bl.stdev(data).toFixed(2)}`);
console.log(`Min:    ${bl.min(data)}`);
console.log(`Max:    ${bl.max(data)}`);
console.log(`Sum:    ${bl.sum(data).toFixed(1)}`);
console.log(`Sorted: ${bl.sort(data).join(", ")}`);

## Hypothesis Testing
// T-test: are tumor and normal different?
const normal = [5.2, 4.8, 5.1, 4.9, 5.3];
const tumor = [8.1, 7.9, 8.5, 7.6, 8.3];
const result = bl.ttest(normal, tumor);
console.log(`t-statistic: ${result.statistic.toFixed(3)}`);
console.log(`p-value:     ${result.p_value.toExponential(3)}`);
console.log(`Significant: ${result.p_value < 0.05}`);

// Correlation
const x = [1, 2, 3, 4, 5];
const y = [2.1, 4.0, 5.8, 8.1, 9.9];
console.log(`Correlation: ${bl.cor(x, y).toFixed(4)}`);

## Linear Regression
// Fit a straight line
const x = [1, 2, 3, 4, 5, 6];
const y = [2.1, 3.9, 6.2, 7.8, 10.1, 12.3];
const model = bl.lm(x, y);
console.log(`Slope:     ${model.slope.toFixed(3)}`);
console.log(`Intercept: ${model.intercept.toFixed(3)}`);
console.log(`R-squared: ${model.r_squared.toFixed(3)}`);
console.log(`p-value:   ${model.p_value.toExponential(3)}`);

// category: Data & Functions

## Records
// A BioLang record is a plain JavaScript object, both ways.
const gene = { name: "BRCA1", chrom: "chr17", start: 43044295, end: 43125483 };
console.log(`Gene: ${gene.name}`);
console.log(`Location: ${gene.chrom}:${gene.start}-${gene.end}`);
console.log(`Length: ${gene.end - gene.start} bp`);
// Several of them make a table.
bl.println(bl.toTable([gene, { name: "TP53", chrom: "chr17", start: 7668421, end: 7687490 }]));

## Functions & Closures
// Your own functions can use BioLang's methods.
function classifyGc(seq) {
  const gc = bl.gcContent(seq) * 100;
  return gc > 60 ? "GC-rich" : gc < 40 ? "AT-rich" : "balanced";
}

for (const letters of ["GCGCGCGCGC", "ATATATATAT", "ATCGATCGAT"]) {
  const seq = bl.dna(letters);
  console.log(`${seq}: GC=${(bl.gcContent(seq) * 100).toFixed(1)}% -> ${classifyGc(seq)}`);
}
