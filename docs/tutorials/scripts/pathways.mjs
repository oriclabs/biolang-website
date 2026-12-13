// Enrichment: which pathways does a steroid turn down? From JavaScript.
// https://biolang.dev/docs/tutorials/enrichment.html
import { readFileSync, writeFileSync } from "node:fs";
import { BioLang } from "biolang";

const bl = await BioLang.create();

// Step 1: read the results for every gene
const results = bl.readCsv("steroid_results.csv");
console.log(`genes measured ${bl.nrow(results)}`);

// Step 2: take the genes that were turned down
const down = bl.filterBy(bl.filterBy(results, "padj", "<", 0.05), "log2fc", "<=", -1);
console.log(`turned down ${bl.nrow(down)}`);

// Step 3: read the pathways
// The npm package has no reader for this format. Each line is a name, an id and the genes.
const pathways = new Map();
for (const line of readFileSync("reactome.gmt", "utf8").trimEnd().split("\n")) {
  const [name, , ...genes] = line.split("\t");
  pathways.set(name, genes);
}
console.log(`pathways ${pathways.size}`);

// Step 4: keep only what could have been found
const known = new Set([...pathways.values()].flat());
const background = new Set(bl.col(results, "gene").filter((gene) => known.has(gene)));
const hits = new Set(bl.col(down, "gene").filter((gene) => background.has(gene)));
const sets = new Map();
for (const [name, all] of pathways) {
  const genes = all.filter((gene) => background.has(gene));
  if (genes.length >= 10 && genes.length <= 500) sets.set(name, genes);
}
console.log(`genes in a pathway ${background.size}, turned down ${hits.size}`);
console.log(`pathways to test ${sets.size}`);

// Step 5: look at one pathway
const one = sets.get("Interleukin-4 and Interleukin-13 signaling");
const found = one.filter((gene) => hits.has(gene)).length;
console.log(`found ${found} of ${one.length}, by chance ${((one.length * hits.size) / background.size).toFixed(1)}`);

// Step 6: could that be luck?
const luck = (overlap, size) => 1 - bl.phyper(overlap - 1, size, background.size - size, hits.size);
console.log(`p ${luck(found, one.length).toFixed(7)}`);

// Step 7: test every pathway
const enriched = [...sets].map(([term, genes]) => {
  const overlap = genes.filter((gene) => hits.has(gene)).length;
  return { term, size: genes.length, overlap, p: luck(overlap, genes.length) };
});
bl.pAdjust(enriched.map((r) => r.p), "bh").forEach((fdr, i) => (enriched[i].fdr = fdr));
enriched.sort((a, b) => a.p - b.p);
const significant = enriched.filter((r) => r.fdr < 0.05);
console.log(`significant ${significant.length}`);

// Step 8: read the top of the list
for (const r of enriched.slice(0, 5)) {
  console.log(`${r.term}: ${r.overlap} of ${r.size}, adjusted p ${r.fdr.toFixed(6)}`);
}

// Step 9: save the pathways
// BioLang runs as WebAssembly here and cannot write files, so Node does.
const lines = significant.map((r) => `"${r.term}",${r.size},${r.overlap},${r.p},${r.fdr}`);
writeFileSync("pathways.csv", ["term,size,overlap,p_value,fdr", ...lines].join("\n") + "\n");
console.log(`saved ${bl.nrow(bl.readCsv("pathways.csv"))} pathways`);
bl.dispose();
