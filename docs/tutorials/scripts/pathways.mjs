// Enrichment: which pathways does a steroid turn down? From JavaScript.
// https://biolang.dev/docs/tutorials/enrichment.html
import { BioLang } from "biolang";

const bl = await BioLang.create({ write: true });

// Step 1: read the results for every gene
const results = bl.readCsv("steroid_results.csv");
console.log(`genes measured ${bl.nrow(results)}`);

// Step 2: take the genes that were turned down
const down = bl.filterBy(bl.filterBy(results, "padj", "<", 0.05), "log2fc", "<=", -1);
console.log(`turned down ${bl.nrow(down)}`);

// Step 3: read the pathways
// The file is large, so its genes stay in BioLang until a name asks for them.
const file = bl.readGmt("reactome.gmt");
const pathways = new Map(bl.keys(file).map((name) => [name, file.field(name)]));
console.log(`pathways ${pathways.size}`);

// Step 4: keep only what could have been found
const known = new Set([...pathways.values()].flat());
const background = new Set(bl.col(results, "gene").filter((gene) => known.has(gene)));
const hits = new Set(bl.col(down, "gene").filter((gene) => background.has(gene)));
const sets = {};
for (const [name, all] of pathways) {
  const genes = all.filter((gene) => background.has(gene));
  if (genes.length >= 10 && genes.length <= 500) sets[name] = genes;
}
console.log(`genes in a pathway ${background.size}, turned down ${hits.size}`);
console.log(`pathways to test ${Object.keys(sets).length}`);

// Step 5: look at one pathway
const one = sets["Interleukin-4 and Interleukin-13 signaling"];
const found = one.filter((gene) => hits.has(gene)).length;
console.log(`found ${found} of ${one.length}, by chance ${((one.length * hits.size) / background.size).toFixed(1)}`);

// Step 6: could that be luck?
const p = 1 - bl.phyper(found - 1, one.length, background.size - one.length, hits.size);
console.log(`p ${p.toFixed(7)}`);

// Step 7: test every pathway
const enriched = bl.enrich([...hits], sets, background.size);
const significant = bl.filterBy(enriched, "fdr", "<", 0.05);
console.log(`significant ${bl.nrow(significant)}`);

// Step 8: read the top of the list
for (const r of bl.head(enriched, 5).toRows()) {
  console.log(`${r.term}: ${r.overlap} of ${sets[r.term].length}, adjusted p ${r.fdr.toFixed(6)}`);
}

// Step 9: save the pathways
bl.writeCsv(significant, "pathways.csv");
console.log(`saved ${bl.nrow(bl.readCsv("pathways.csv"))} pathways`);
bl.dispose();
