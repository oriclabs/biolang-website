// Proteins: haemoglobin, and the one change behind sickle cell, from JavaScript.
// https://biolang.dev/docs/tutorials/protein-analysis.html
import { writeFileSync } from "node:fs";
import { BioLang } from "biolang";

const bl = await BioLang.create();

// Step 1: read the proteins
const proteins = bl.readFasta("haemoglobin.fasta");
const names = proteins.column("id").map((id) => id.split("|")[2]); // sp|P68871|HBB_HUMAN
const [alpha, beta, mouse] = proteins.column("seq");
for (const p of proteins) console.log(`${p.id.split("|")[2]} ${p.length} amino acids`);

// Step 2: what is it made of?
const letters = bl.frequencies(bl.chars(beta));
console.log(`leucine ${letters.L} histidine ${letters.H} cysteine ${letters.C}`);

// Step 3: weight and charge
const properties = [alpha, beta, mouse].map((seq) => bl.proteinProperties(seq));
properties.forEach((p, i) => {
  console.log(`${names[i]} ${(p.molecular_weight / 1000).toFixed(1)} kDa, isoelectric point ${p.isoelectric_point.toFixed(2)}`);
});

// Step 4: find a letter
const places = bl.findMotif(beta, "C"); // counted from 0
console.log(`cysteines at ${places.map((p) => p + 1).join(", ")}`);

// Step 5: make the sickle cell change
const healthy = String(beta);
const sickle = bl.protein(`${healthy.slice(0, 6)}V${healthy.slice(7)}`);
console.log(`healthy ${healthy.slice(0, 10)}`);
console.log(`sickle  ${String(sickle).slice(0, 10)}`);

// Step 6: what does the change do?
const blosum = bl.scoreMatrix("blosum62");
console.log(`score E to V ${bl.substitutionScore(blosum, "E", "V")}, E to D ${bl.substitutionScore(blosum, "E", "D")}`);
const changed = bl.proteinProperties(sickle);
console.log(`charge ${properties[1].charge.toFixed(2)} to ${changed.charge.toFixed(2)}`);
console.log(`hydropathy ${properties[1].gravy.toFixed(3)} to ${changed.gravy.toFixed(3)}`);

// Step 7: align the two chains
const both = bl.align(alpha, beta, "global", 0, 0, -1, -10, "blosum62");
console.log(`alpha and beta score ${both.score}`);

// Step 8: compare with the mouse
const species = bl.align(beta, mouse, "global", 0, 0, -1, -10, "blosum62");
const human = [...species.aligned1];
const differences = human.flatMap((a, i) => (a === species.aligned2[i] ? [] : [`${a}${i + 1}${species.aligned2[i]}`]));
console.log(`human and mouse score ${species.score}, same ${human.length - differences.length} of ${human.length}`);
console.log(`first differences ${differences.slice(0, 5).join(" ")}`);

// Step 9: save a table
// BioLang runs as WebAssembly here and cannot write files, so Node does.
const lines = names.map((name, i) => `${name},${properties[i].molecular_weight}`);
writeFileSync("proteins.csv", ["name,weight", ...lines].join("\n") + "\n");
console.log(`saved ${bl.nrow(bl.readCsv("proteins.csv"))} rows`);
bl.dispose();
