// Comparing species: which ape is our closest relative? From JavaScript.
// https://biolang.dev/docs/tutorials/multispecies.html
import { BioLang } from "biolang";

const bl = await BioLang.create({ write: true });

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
const distances = bl.distanceMatrix(bl.readAlignment("primate_cytb.fa"));
console.log(`chimpanzee to gorilla ${distances.at(1, 2).toFixed(4)}`);

// Step 6: build the tree
const tree = bl.toNewick(bl.treeLadderize(bl.treeReroot(bl.neighborJoining(distances), "macaque")));
console.log(tree.replace(/:[0-9.]+/g, ""));

// Step 7: draw the tree
bl.saveSvg(bl.phyloTree(tree, { title: "Cytochrome b of six primates" }), "tree.svg");
bl.dispose();
