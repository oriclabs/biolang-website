# RNA-seq: which genes does a steroid switch on or off? From R.
# https://biolang.dev/docs/tutorials/rnaseq-de.html
library(biolang)

# Step 1: read the counts and the samples
counts <- read.delim("airway_counts.tsv")
samples <- read.delim("airway_samples.tsv")
cat(sprintf("genes %d samples %d\n", nrow(counts), nrow(samples)))

# Step 2: leave out genes with hardly any reads
counts <- bl$filter_low_counts(counts, 10L, 4L) # at least 10 reads in at least 4 samples
cat(sprintf("genes left %d\n", nrow(counts)))

# Step 3: how deeply was each sample sequenced?
totals <- colSums(counts[-1]) # without the first column, the gene
factors <- unlist(bl$size_factors(counts))
cat(sprintf("%s %.1f million reads, factor %.3f\n", samples$sample, totals / 1e6, factors), sep = "")

# Step 4: make the samples comparable
logs <- counts
logs[-1] <- Map(function(x, factor) log2(x / (factor * mean(totals)) * 1e6 + 1), counts[-1], factors)
cat(sprintf("%s %.2f %.2f\n", logs$gene[1], logs[1, 2], logs[1, 3]))

# Step 5: describe the experiment
design <- bl$model_matrix(samples, "~ cell + dex", list(rows = "sample", reference = list(dex = "untrt")))

# Step 6: test every gene
fit <- bl$gene_lm_fit(logs, design)
results <- bl$gene_lm_test(fit, "dextrt")$results
changed <- results[results$padj < 0.05, ]
cat(sprintf("tested %d changed %d\n", nrow(results), nrow(changed)))

# Step 7: up or down, and by how much?
cat(sprintf("at least doubled %d\n", sum(changed$log2fc >= 1)))
cat(sprintf("at least halved %d\n", sum(changed$log2fc <= -1)))

# Step 8: look at genes named in the paper
known <- c(DUSP1 = "ENSG00000120129", PER1 = "ENSG00000179094", TSC22D3 = "ENSG00000157514", CRISPLD2 = "ENSG00000103196")
r <- results[match(known, results$gene), ]
cat(sprintf("%s %.1f times, adjusted p %.5f\n", names(known), 2^r$log2fc, r$padj), sep = "")

# Step 9: save the genes that changed
invisible(bl$write_csv(changed, "changed.csv"))
cat(sprintf("saved %d genes\n", nrow(bl$read_csv("changed.csv"))))
