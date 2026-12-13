# Comparing species: which ape is our closest relative? From Python.
# https://biolang.dev/docs/tutorials/multispecies.html
import re

import biolang as bl

# Step 1: read the same gene of six species
genes = bl.read_fasta("primate_cytb.fa").to_dicts()
human = genes[0]["seq"]
print(f"species {len(genes)}, bases {len(human)}")

# Step 2: compare each gene with the human one
for gene in genes[1:]:
    differences = bl.hamming_distance(human, gene["seq"])
    same = 100 * (1 - differences / len(human))
    print(f"{gene['id']} {differences} differences, {same:.1f}% the same")

# Step 3: translate the genes
proteins = [bl.translate(gene["seq"], {"table": 2}) for gene in genes]
print(f"mitochondrial code {len(proteins[0])} letters, standard code {len(bl.translate(human))}")

# Step 4: compare the proteins
print(", ".join(f"{gene['id']} {bl.hamming_distance(proteins[0], protein)}" for gene, protein in zip(genes[1:], proteins[1:])))

# Step 5: measure every pair
distances = bl.distance_matrix(bl.read_alignment("primate_cytb.fa"))
print(f"chimpanzee to gorilla {bl.matrix_at(distances, 1, 2):.4f}")

# Step 6: build the tree
tree = bl.to_newick(bl.tree_ladderize(bl.tree_reroot(bl.neighbor_joining(distances), "macaque")))
print(re.sub(":[0-9.]+", "", tree))

# Step 7: draw the tree
bl.save_svg(bl.phylo_tree(tree, {"title": "Cytochrome b of six primates"}), "tree.svg")
