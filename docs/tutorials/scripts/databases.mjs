// Databases: one mutation, the one behind sickle cell, in six of them, from JavaScript.
// https://biolang.dev/docs/tutorials/databases.html
import { BioLang } from "biolang";

const bl = await BioLang.create();

// Step 1: the gene at NCBI
const found = bl.ncbiSearch("gene", "HBB[sym] AND human[orgn]", 5); // an array of ids
for (const gene of bl.ncbiSummary(found, "gene")) {
  console.log(`${gene.uid} ${gene.name} ${gene.maplocation} ${gene.description}`);
}

// Step 2: its place in the genome, from Ensembl
const gene = bl.ensemblSymbol("human", "HBB");
const transcript = gene.canonical_transcript;
console.log(`${gene.id} chromosome ${gene.chromosome}, ${gene.strand === 1 ? "forward" : "reverse"} strand`);
console.log(`main transcript ${transcript}`);

// Step 3: the bases that code for the protein
const cds = String(bl.ensemblSequence(transcript, "cds").seq);
console.log(`${cds.length} bases ${cds.slice(0, 21)} ... ${cds.slice(-3)}`);

// Step 4: translate them, and compare with the protein in UniProt
const protein = String(bl.translate(bl.dna(cds))).replace("*", "");
const fasta = bl.uniprotFasta("P68871");
const same = protein === fasta.split("\n").slice(1).join(""); // without the header line
console.log(`${protein.length} amino acids ${protein.slice(0, 10)} same as UniProt: ${same ? "yes" : "no"}`);

// Step 5: what the protein does
const entry = bl.uniprotEntry("P68871");
console.log(`${entry.name}, ${entry.organism}`);
console.log(entry.function);

// Step 6: change one base, A to T, and translate again
const changed = `${cds.slice(0, 19)}T${cds.slice(20)}`;
const sickle = String(bl.translate(bl.dna(changed)));
console.log(`codon 7 ${cds.slice(18, 21)} to ${changed.slice(18, 21)}`);
console.log(`amino acid 7 ${protein[6]} to ${sickle[6]}`);

// Step 7: what Ensembl predicts for the same change in the genome
const [variant] = bl.ensemblVep("11:g.5227002T>A");
for (const effect of variant.transcript_consequences) {
  if (effect.transcript_id === transcript) {
    console.log(`${variant.allele_string} ${effect.consequences.join(", ")} ${effect.impact}`);
  }
}

// Step 8: what UniProt knows about that place
for (const { type, location, description } of bl.uniprotFeatures("P68871")) {
  if (type === "Natural variant" && location === "7..7") console.log(description);
}

// Step 9: the KEGG pathways the gene is in
for (const link of bl.keggLink("pathway", "hsa:3043")) {
  const pathway = link.target.replace("path:", "");
  const name = bl.keggGet(pathway).split("\n")[1]; // the second line of the entry
  console.log(`${pathway} ${name.replace("NAME", "").trim()}`);
}

// Step 10: the structure of the changed protein, and the paper that found the difference
const structure = bl.pdbEntry("2HBS");
console.log(`${structure.title}, ${structure.resolution} angstrom`);
const [paper] = bl.ncbiSummary("13369537", "pubmed");
console.log(`${paper.source} ${paper.pubdate.slice(0, 4)}: ${paper.title}`);
bl.dispose();
