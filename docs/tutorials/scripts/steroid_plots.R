# Plots: see what a steroid does to 14,981 genes. From R.
# https://biolang.dev/docs/tutorials/visualization.html
library(biolang)

# Step 1: read the results for every gene
results <- bl$read_csv("steroid_results.csv")
cat(sprintf("genes %d\n", nrow(results)))

# Step 2: draw a histogram of the changes
cat(sprintf("less than doubled or halved %d\n", sum(abs(results$log2fc) < 1)))
picture <- bl$histogram(results$log2fc, list(title = "Most genes hardly change"))
invisible(bl$save_svg(picture, "histogram.svg"))

# Step 3: draw a volcano plot
certain <- results[results$padj < 0.05, ]
cat(sprintf("up %d, down %d\n", sum(certain$log2fc >= 1), sum(certain$log2fc <= -1)))
picture <- bl$volcano(results, list(p = "padj", title = "With the steroid, against without"))
invisible(bl$save_svg(picture, "volcano.svg"))

# Step 4: draw a heatmap of the top genes
levels <- bl$read_csv("steroid_levels.csv")
samples <- names(levels)[-1]
scores <- t(apply(levels[samples], 1, function(row) unlist(bl$normalize(unname(row), "zscore"))))
cat(levels$gene[1], sprintf("%.2f", scores[1, ]))
cat("\n")
picture <- bl$heatmap(scores, list(row_labels = levels$gene, col_labels = samples, title = "The top 20 genes"))
invisible(bl$save_svg(picture, "heatmap.svg"))

# Step 5: look at one gene
one <- data.frame(group = sub("_.*", "", samples), level = unlist(levels[levels$gene == "PER1", samples]))
for (group in c("untreated", "treated")) {
  cat(sprintf("PER1 %s: median %.2f\n", group, bl$median(one$level[one$group == group])))
}
layers <- list(list(geom = "boxplot"), list(geom = "point"))
picture <- bl$layered_plot(one, list(x = "group", y = "level", title = "PER1", layers = layers))
invisible(bl$save_svg(picture, "boxplot.svg"))
