// Databases: one mutation, the one behind sickle cell, in six of them, from JavaScript.
// https://biolang.dev/docs/tutorials/databases.html
import { BioLang } from "biolang";

const bl = await BioLang.create();

// The npm package has no functions for databases, so fetch asks their web
// addresses, and BioLang works with the sequences.
async function ask(address) {
  const answer = await fetch(address, { headers: { Accept: "application/json" } });
  if (!answer.ok) throw new Error(`${answer.status} from ${address}`);
  return answer;
}
const json = async (address) => (await ask(address)).json();
const lines = async (address) => (await (await ask(address)).text()).trim().split("\n");
const ncbi = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils";
const ensembl = "https://rest.ensembl.org";

// Step 1: the gene at NCBI
const term = encodeURIComponent("HBB[sym] AND human[orgn]");
const search = await json(`${ncbi}/esearch.fcgi?db=gene&term=${term}&retmax=5&retmode=json`);
const found = search.esearchresult.idlist;
const genes = (await json(`${ncbi}/esummary.fcgi?db=gene&id=${found}&retmode=json`)).result;
for (const id of found) {
  console.log(`${id} ${genes[id].name} ${genes[id].maplocation} ${genes[id].description}`);
}

// Step 2: its place in the genome, from Ensembl
const gene = await json(`${ensembl}/lookup/symbol/human/HBB`);
const transcript = gene.canonical_transcript.split(".")[0]; // without its version
console.log(`${gene.id} chromosome ${gene.seq_region_name}, ${gene.strand === 1 ? "forward" : "reverse"} strand`);
console.log(`main transcript ${transcript}`);

// Step 3: the bases that code for the protein
const cds = (await json(`${ensembl}/sequence/id/${transcript}?type=cds`)).seq;
console.log(`${cds.length} bases ${cds.slice(0, 21)} ... ${cds.slice(-3)}`);

// Step 4: translate them, and compare with the protein in UniProt
const protein = String(bl.translate(bl.dna(cds))).replace("*", "");
const entry = await json("https://rest.uniprot.org/uniprotkb/P68871.json");
const same = protein === entry.sequence.value;
console.log(`${protein.length} amino acids ${protein.slice(0, 10)} same as UniProt: ${same ? "yes" : "no"}`);

// Step 5: what the protein does
console.log(`${entry.proteinDescription.recommendedName.fullName.value}, ${entry.organism.scientificName}`);
console.log(entry.comments.find((comment) => comment.commentType === "FUNCTION").texts[0].value);

// Step 6: change one base, A to T, and translate again
const changed = `${cds.slice(0, 19)}T${cds.slice(20)}`;
const sickle = String(bl.translate(bl.dna(changed)));
console.log(`codon 7 ${cds.slice(18, 21)} to ${changed.slice(18, 21)}`);
console.log(`amino acid 7 ${protein[6]} to ${sickle[6]}`);

// Step 7: what Ensembl predicts for the same change in the genome
const [variant] = await json(`${ensembl}/vep/human/hgvs/${encodeURIComponent("11:g.5227002T>A")}`);
for (const effect of variant.transcript_consequences) {
  if (effect.transcript_id === transcript) {
    console.log(`${variant.allele_string} ${effect.consequence_terms.join(", ")} ${effect.impact}`);
  }
}

// Step 8: what UniProt knows about that place
for (const { type, location, description } of entry.features) {
  if (type === "Natural variant" && location.start.value === 7 && location.end.value === 7) console.log(description);
}

// Step 9: the KEGG pathways the gene is in
for (const line of await lines("https://rest.kegg.jp/link/pathway/hsa:3043")) {
  const pathway = line.split("\t")[1].replace("path:", "");
  const name = (await lines(`https://rest.kegg.jp/get/${pathway}`))[1]; // the second line of the entry
  console.log(`${pathway} ${name.replace("NAME", "").trim()}`);
}

// Step 10: the structure of the changed protein, and the paper that found the difference
const structure = await json("https://data.rcsb.org/rest/v1/core/entry/2HBS");
console.log(`${structure.struct.title}, ${structure.rcsb_entry_info.resolution_combined[0]} angstrom`);
const paper = (await json(`${ncbi}/esummary.fcgi?db=pubmed&id=13369537&retmode=json`)).result["13369537"];
console.log(`${paper.source} ${paper.pubdate.slice(0, 4)}: ${paper.title}`);
bl.dispose();
