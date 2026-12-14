# Comparing species: which ape is our closest relative? From R.
# https://biolang.dev/docs/tutorials/multispecies.html
library(biolang)

# Step 1: read the same gene of six species
genes <- bl$read_fasta("primate_cytb.fa")
human <- genes$seq[[1]]
bases <- genes$length[1]
cat(sprintf("species %d, bases %d\n", nrow(genes), bases))

# Step 2: compare each gene with the human one
for (i in 2:6) {
  differences <- bl$hamming_distance(human, genes$seq[[i]])
  same <- 100 * (1 - differences / bases)
  cat(sprintf("%s %d differences, %.1f%% the same\n", genes$id[i], differences, same))
}

# Step 3: translate the genes
proteins <- lapply(genes$seq, function(seq) bl$translate(seq, list(table = 2L)))
letters <- bl$len(proteins[[1]])
cat(sprintf("mitochondrial code %d letters, standard code %d\n", letters, bl$len(bl$translate(human))))

# Step 4: compare the proteins
counts <- sapply(proteins[-1], function(protein) bl$hamming_distance(proteins[[1]], protein))
cat(paste(genes$id[-1], counts, collapse = ", "))
cat("\n")

# Step 5: measure every pair
distances <- bl$distance_matrix(bl$read_alignment("primate_cytb.fa"))
cat(sprintf("chimpanzee to gorilla %.4f\n", distances[2, 3]))

# Step 6: build the tree
joined <- bl$tree_reroot(bl$neighbor_joining(distances), "macaque")
tree <- bl$to_newick(bl$tree_ladderize(joined))
cat(gsub(":[0-9.]+", "", tree))
cat("\n")

# Step 7: draw the tree
picture <- bl$phylo_tree(tree, list(title = "Cytochrome b of six primates"))
invisible(bl$save_svg(picture, "tree.svg"))
