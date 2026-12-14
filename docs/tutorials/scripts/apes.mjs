// Comparing species: which ape is our closest relative? From JavaScript.
// https://biolang.dev/docs/tutorials/multispecies.html
import { writeFileSync } from "node:fs";
import { BioLang, BioMatrixValue } from "biolang";

const bl = await BioLang.create();

// Step 1: read the same gene of six species
const genes = bl.readFasta("primate_cytb.fa").toRows();
const [human, ...others] = genes;
console.log(`species ${genes.length}, bases ${human.seq.length}`);

// Step 2: compare each gene with the human one
for (const gene of others) {
  const differences = bl.hammingDistance(human.seq, gene.seq);
  const same = 100 * (1 - differences / human.seq.length);
  console.log(`${gene.id} ${differences} differences, ${same.toFixed(1)}% the same`);
}

// Step 3: translate the genes
const proteins = genes.map((gene) => bl.translate(gene.seq, { table: 2 }));
console.log(`mitochondrial code ${proteins[0].length} letters, standard code ${bl.translate(human.seq).length}`);

// Step 4: compare the proteins
console.log(others.map((gene, i) => `${gene.id} ${bl.hammingDistance(proteins[0], proteins[i + 1])}`).join(", "));

// Step 5: measure every pair
const names = genes.map((gene) => gene.id);
const shares = genes.flatMap((a) => genes.map((b) => bl.hammingDistance(a.seq, b.seq) / a.seq.length));
const distances = new BioMatrixValue({
  nrow: 6, ncol: 6, data: Float64Array.from(shares), rowNames: names, columnNames: names,
});
console.log(`chimpanzee to gorilla ${distances.at(1, 2).toFixed(4)}`);

// Step 6: build the tree
const tree = bl.toNewick(bl.treeLadderize(bl.treeReroot(bl.neighborJoining(distances), "macaque")));
console.log(tree.replace(/:[0-9.]+/g, ""));

// Step 7: draw the tree
writeFileSync("tree.svg", bl.phyloTree(tree, { title: "Cytochrome b of six primates" }));
bl.dispose();
