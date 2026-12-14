// Two scores of a tumor, from JavaScript: how many of its repeats changed, and how many mutations it has.
// https://biolang.dev/docs/tutorials/tumor-scores.html
import { BioLang } from "biolang";

const bl = await BioLang.create();
const show = (burdens) => {
  for (const r of burdens.toRows()) console.log(`${r.sample} ${r.mutations} ${r.burden.toFixed(1)}`);
};

// Step 1: the repeats of the reference
const sites = bl.microsatellites("tumor_reference.fa");
console.log(`${bl.nrow(sites)} repeats`);

// Step 2: how long their units are
for (const n of [1, 2, 3, 4]) {
  console.log(`unit of ${n}: ${bl.col(sites, "unit").filter((unit) => unit.length === n).length}`);
}

// Step 3: patient A's tumor beside the same patient's blood
const a = bl.msiScore("tumor_a.bam", "normal_a.bam", sites);
console.log(`patient A: ${a.unstable} of ${a.tested} repeats changed, score ${a.score.toFixed(1)}`);

// Step 4: the repeats that became shortest
const change = (s) => s.tumor_length - s.normal_length;
for (const s of a.sites.toRows().sort((x, y) => change(x) - change(y)).slice(0, 3)) {
  console.log(`${s.chrom} ${s.unit}: ${s.normal_length.toFixed(1)} to ${s.tumor_length.toFixed(1)} bases`);
}

// Step 5: patient B
const b = bl.msiScore("tumor_b.bam", "normal_b.bam", sites);
console.log(`patient B: ${b.unstable} of ${b.tested} repeats changed, score ${b.score.toFixed(1)}`);

// Step 6: the mutations found in both tumors
const mutations = bl.readTsv("tumor_mutations.maf");
console.log(`${bl.nrow(mutations)} mutations`);

// Step 7: mutations that change a protein, for each million bases read
const panel = bl.readBed("tumor_panel.bed");
show(bl.mutationBurden(mutations, panel));

// Step 8: only those with enough reads to be sure
const sure = bl.mutationBurden(mutations, panel, { min_depth: 25, min_vaf: 0.05 });
show(sure);

// Step 9: the silent ones as well, as some laboratories count
show(bl.mutationBurden(mutations, panel, { count: "coding", min_depth: 25, min_vaf: 0.05 }));

// Step 10: both scores together
const burden = bl.col(sure, "burden");
for (const [name, score, perMillion] of [["A", a.score, burden[0]], ["B", b.score, burden[1]]]) {
  console.log(`patient ${name}: repeats ${score >= 10 ? "unstable" : "stable"}, mutations ${perMillion >= 10 ? "many" : "few"}`);
}
bl.dispose();
