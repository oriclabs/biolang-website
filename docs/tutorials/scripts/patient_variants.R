# Variants: read, count, filter, place in genes and save, from R.
# https://biolang.dev/docs/tutorials/variant-analysis.html
library(biolang)

# A list of {key, count} as text: "chr1 6, chr2 3".
counts <- function(x) toString(sapply(x, function(n) paste(n$key, n$count)))

# Step 1: read the file
variants <- bl$to_table(bl$read_vcf("patient.vcf")) # a data frame
cat(sprintf("variants %d\n", nrow(variants)))
cat(sprintf("first %s:%d %s>%s\n", variants$chrom[1], variants$pos[1], variants$ref[1], variants$alt[1]))
cat(sprintf("quality %.0f genotype %s\n", variants$qual[1], variants$genotype[1]))

# Step 2: what kinds are there?
stats <- bl$variant_stats(variants)
cat(sprintf("SNPs %d indels %d\n", stats$snp, stats$indel))
cat(sprintf("places with two new alleles %d\n", stats$multiallelic))

# Step 3: keep the calls you can trust
passed <- bl$filter_pass(variants)
good <- bl$vcf_filter(passed, 30)
cat(sprintf("passed %d\n", nrow(passed)))
cat(sprintf("quality 30 or more %d\n", nrow(good)))

# Step 4: how many reads are behind each one?
good$depth <- bl$allele_freq(good, "DP") # the DP number of each variant
few <- good[good$depth < 10, ]
cat(sprintf("too few reads %s:%d %.0f\n", few$chrom, few$pos, few$depth), sep = "")
kept <- good[good$depth >= 10, ]
cat(sprintf("mean depth %.1f\n", bl$mean(good$depth)))
cat(sprintf("kept %d\n", nrow(kept)))

# Step 5: transitions and transversions
stats <- bl$variant_stats(kept)
cat(sprintf("transitions %d transversions %d ratio %.2f\n", stats$transitions, stats$transversions, stats$ts_tv_ratio))

# Step 6: one copy or both?
cat(sprintf("genotypes %s\n", counts(bl$count_by(kept, "genotype"))))
cat(sprintf("heterozygous to homozygous %.2f\n", bl$het_hom_ratio(kept)))

# Step 7: count for each chromosome
cat(sprintf("%s\n", counts(bl$count_by(kept, "chrom"))))

# Step 8: which genes are they in?
genes <- data.frame(
  gene = c("GENE1", "GENE2", "GENE3", "GENE4"),
  chrom = c("chr1", "chr1", "chr2", "chrX"),
  start = c(10000L, 12400L, 23500L, 33500L),
  end = c(10800L, 14200L, 26000L, 35000L)
)
placed <- cbind(kept, start = kept$pos - 1L, end = kept$pos)
hits <- bl$bed_intersect(placed, genes, list(keep_b = TRUE))
cat(sprintf("in a gene %d of %d\n", nrow(hits), nrow(kept)))
cat(sprintf("%s\n", counts(bl$count_by(hits, "b_gene"))))

# Step 9: save the good ones
invisible(bl$write_vcf(kept, "kept.vcf"))
cat(sprintf("saved %d variants\n", length(bl$read_vcf("kept.vcf"))))
