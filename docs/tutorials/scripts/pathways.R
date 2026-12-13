# Enrichment: which pathways does a steroid turn down? From R.
# https://biolang.dev/docs/tutorials/enrichment.html
library(biolang)

# Step 1: read the results for every gene
results <- bl$read_csv("steroid_results.csv")
cat(sprintf("genes measured %d\n", nrow(results)))

# Step 2: take the genes that were turned down
down <- results[results$padj < 0.05 & results$log2fc <= -1, ]
cat(sprintf("turned down %d\n", nrow(down)))

# Step 3: read the pathways
pathways <- bl$read_gmt("reactome.gmt") # a named list: name -> its genes
cat(sprintf("pathways %d\n", length(pathways)))

# Step 4: keep only what could have been found
background <- intersect(results$gene, unlist(pathways))
hits <- intersect(down$gene, background)
sets <- lapply(pathways, intersect, background)
sets <- sets[lengths(sets) >= 10 & lengths(sets) <= 500]
cat(sprintf("genes in a pathway %d, turned down %d\n", length(background), length(hits)))
cat(sprintf("pathways to test %d\n", length(sets)))

# Step 5: look at one pathway
one <- sets[["Interleukin-4 and Interleukin-13 signaling"]]
found <- length(intersect(one, hits))
cat(sprintf("found %d of %d, by chance %.1f\n", found, length(one), length(one) * length(hits) / length(background)))

# Step 6: could that be luck?
p <- 1 - bl$phyper(found - 1L, length(one), length(background) - length(one), length(hits))
cat(sprintf("p %.7f\n", p))

# Step 7: test every pathway
enriched <- bl$enrich(hits, sets, length(background))
significant <- enriched[enriched$fdr < 0.05, ]
cat(sprintf("significant %d\n", nrow(significant)))

# Step 8: read the top of the list
top <- head(enriched, 5)
cat(sprintf("%s: %d of %d, adjusted p %.6f\n", top$term, top$overlap, lengths(sets[top$term]), top$fdr), sep = "")

# Step 9: save the pathways
invisible(bl$write_csv(significant, "pathways.csv"))
cat(sprintf("saved %d pathways\n", nrow(bl$read_csv("pathways.csv"))))
