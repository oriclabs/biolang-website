# Two scores of a tumor, from R: how many of its repeats changed, and how many mutations it has.
# https://biolang.dev/docs/tutorials/tumor-scores.html
library(biolang)

show <- function(burdens) cat(sprintf("%s %d %.1f\n", burdens$sample, burdens$mutations, burdens$burden), sep = "")

# Step 1: the repeats of the reference
sites <- bl$microsatellites("tumor_reference.fa") # a data frame
cat(sprintf("%d repeats\n", nrow(sites)))

# Step 2: how long their units are
cat(sprintf("unit of %d: %d\n", 1:4, tabulate(nchar(sites$unit), 4)), sep = "")

# Step 3: patient A's tumor beside the same patient's blood
a <- bl$msi_score("tumor_a.bam", "normal_a.bam", sites)
cat(sprintf("patient A: %d of %d repeats changed, score %.1f\n", a$unstable, a$tested, a$score))

# Step 4: the repeats that became shortest
shortest <- head(a$sites[order(a$sites$tumor_length - a$sites$normal_length), ], 3)
cat(sprintf("%s %s: %.1f to %.1f bases\n", shortest$chrom, shortest$unit,
            shortest$normal_length, shortest$tumor_length), sep = "")

# Step 5: patient B
b <- bl$msi_score("tumor_b.bam", "normal_b.bam", sites)
cat(sprintf("patient B: %d of %d repeats changed, score %.1f\n", b$unstable, b$tested, b$score))

# Step 6: the mutations found in both tumors
mutations <- bl$read_tsv("tumor_mutations.maf")
cat(sprintf("%d mutations\n", nrow(mutations)))

# Step 7: mutations that change a protein, for each million bases read
panel <- bl$read_bed("tumor_panel.bed")
show(bl$mutation_burden(mutations, panel))

# Step 8: only those with enough reads to be sure
sure <- bl$mutation_burden(mutations, panel, list(min_depth = 25, min_vaf = 0.05))
show(sure)

# Step 9: the silent ones as well, as some laboratories count
show(bl$mutation_burden(mutations, panel, list(count = "coding", min_depth = 25, min_vaf = 0.05)))

# Step 10: both scores together
cat(sprintf("patient %s: repeats %s, mutations %s\n", c("A", "B"),
            ifelse(c(a$score, b$score) >= 10, "unstable", "stable"),
            ifelse(sure$burden >= 10, "many", "few")), sep = "")
