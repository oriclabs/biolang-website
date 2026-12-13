// Hello Genomics: the ten steps of the first BioLang tutorial, from JavaScript.
// https://biolang.dev/docs/tutorials/hello-genomics.html

import { BioLang } from "biolang";

const bl = await BioLang.create();

// Step 1: a DNA sequence
const seq = bl.dna("ATGCGATCGATCGATCG");
console.log(`sequence ${seq}`);
console.log(`length ${bl.len(seq)}`);
console.log(`type ${bl.type(seq)}`);

// Step 2: base composition and GC content
const counts = bl.baseCounts(seq);
console.log(`base_counts A ${counts.A} C ${counts.C} G ${counts.G} T ${counts.T}`);
const gc = bl.gcContent(seq);
console.log(`gc_content ${gc.toFixed(4)}`);
console.log(`at_content ${(1 - gc).toFixed(4)}`);

// Step 3: reverse complement, and back again
const forward = bl.dna("ATGCGATCG");
const revcomp = bl.reverseComplement(forward);
console.log(`reverse_complement ${revcomp}`);
console.log(`round_trip ${String(bl.reverseComplement(revcomp)) === String(forward)}`);

// Step 4: transcription, DNA to RNA
const rna = bl.transcribe(forward);
console.log(`transcription ${rna}`);
console.log(`type ${bl.type(rna)}`);

// Step 5: translation, up to the first stop codon
const short = bl.translate(bl.transcribe(bl.dna("ATGGCTAGCAAATGA")));
console.log(`translation ${short}`);
console.log(`type ${bl.type(short)}`);

// Step 6: slices, counted from 0, the end left out
console.log(`first_five ${bl.slice(seq, 0, 5)}`);
console.log(`rest ${bl.slice(seq, 5, bl.len(seq))}`);
console.log(`first_codon ${bl.slice(seq, 0, 3)}`);

// Step 7: classifying
const gcForward = bl.gcContent(forward);
const gcClass = gcForward > 0.6 ? "high GC" : gcForward > 0.4 ? "medium GC" : "low GC";
console.log(`class ${gcClass}`);
const startsWithAtg = (s) => String(bl.slice(s, 0, 3)) === "ATG";
console.log(`starts_with_ATG ${startsWithAtg(forward)}`);

// Step 8: a small report
const gene = bl.dna("ATGGCTAGCAAATTTCCCGGGATCGATCGATCGATGA");
const protein = bl.translate(bl.transcribe(gene));
const starts = bl.findMotif(gene, bl.dna("ATG"));
console.log(`report length ${bl.len(gene)} bp`);
console.log(`report GC ${(bl.gcContent(gene) * 100).toFixed(2)}%`);
console.log(`report protein ${protein} (${bl.len(protein)} aa)`);
console.log(`report ATG sites [${starts.join(", ")}]`);
const bases = bl.baseCounts(gene);
for (const base of ["A", "T", "G", "C"]) {
  console.log(`${base} ${"#".repeat(Number(bases[base]))} (${bases[base]})`);
}

// Step 9: joining sequences
let result = bl.dna("ATG");
for (const codon of ["GCT", "TAA"]) result = bl.concat(result, bl.dna(codon));
console.log(`joined ${result}`);

// Step 10: a function of your own
function classifyGc(s) {
  const value = bl.gcContent(s);
  return value >= 0.6 ? "high" : value >= 0.4 ? "medium" : "low";
}
for (const letters of ["ATGCCCGGGAAATTT", "GGCGCGCGCGCGCGC", "AAATTTAAATTTAAAT"]) {
  const s = bl.dna(letters);
  console.log(`summary length ${bl.len(s)} GC ${classifyGc(s)} start ${startsWithAtg(s)}`);
}

bl.dispose();
