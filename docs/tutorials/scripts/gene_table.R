# Working with tables: choose, filter, sort, group, join and save, from R.
# https://biolang.dev/docs/tutorials/tables.html
library(biolang)

# Step 1: read the file
genes <- bl$read_csv("expression.csv") # an ordinary data frame
cat(sprintf("rows %d columns %d\n", bl$nrow(genes), bl$ncol(genes)))
cat(sprintf("columns %s\n", toString(names(genes))))
cat(sprintf("first %s %.1f %s\n", genes$gene[1], genes$sample1[1], genes$condition[1]))

# Step 2: choose columns
small <- bl$select(genes, "gene", "sample1", "condition")
cat(sprintf("selected %s\n", toString(names(small))))
named <- bl$rename(small, "sample1", "expression")
cat(sprintf("renamed %s\n", toString(names(named))))

# Step 3: filter rows
control <- bl$filter_by(genes, "condition", "==", "control")
cat(sprintf("control %s\n", toString(control$gene)))
high <- bl$filter_by(genes, "sample1", ">", 10)
cat(sprintf("above 10 %s\n", toString(high$gene)))

# Step 4: sort
top <- bl$head(bl$arrange(genes, "-sample1"), 3L) # - means largest first
cat(sprintf("%s %.1f\n", top$gene, top$sample1), sep = "")

# Step 5: add a column
with_mean <- genes
with_mean$mean <- bl$row_means(as.matrix(genes[c("sample1", "sample2", "sample3")]))
first <- bl$head(with_mean, 3L)
cat(sprintf("%s mean %.2f\n", first$gene, first$mean), sep = "")

# Step 6: group and summarize
groups <- bl$group_by(with_mean, "condition") # a named list of data frames
for (name in c("control", "treatment")) {
  values <- groups[[name]]$mean
  cat(sprintf("%s genes %d mean %.2f highest %.2f\n", name, length(values), bl$mean(values), bl$max(values)))
}

# Step 7: join two tables
places <- data.frame(gene = c("BRCA1", "TP53", "EGFR"), chromosome = c("chr17", "chr17", "chr7"))
joined <- bl$inner_join(genes, places, "gene")
cat(sprintf("%s %s %.1f\n", joined$gene, joined$chromosome, joined$sample1), sep = "")
cat(sprintf("no chromosome %d\n", bl$nrow(bl$anti_join(genes, places, "gene"))))

# Step 8: one row for each measurement, and back
long <- bl$pivot_longer(genes, c("sample1", "sample2", "sample3"), "sample", "expression")
cat(sprintf("long rows %d\n", bl$nrow(long)))
first <- bl$head(long, 3L)
cat(sprintf("%s %s %.1f\n", first$gene, first$sample, first$expression), sep = "")
cat(sprintf("wide rows %d\n", bl$nrow(bl$pivot_wider(long, "sample", "expression"))))

# Step 9: put it together and save
treated <- bl$filter_by(with_mean, "condition", "==", "treatment")
result <- bl$select(bl$arrange(treated, "-mean"), "gene", "mean", "pvalue")
invisible(bl$write_csv(result, "treated.csv"))
saved <- bl$read_csv("treated.csv")
cat(sprintf("saved %d rows, highest %s\n", bl$nrow(saved), saved$gene[1]))
