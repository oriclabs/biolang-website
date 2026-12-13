# FASTQ quality control: check, trim, filter and save sequencing reads, from R.
# https://biolang.dev/docs/tutorials/fastq-pipeline.html
suppressPackageStartupMessages(library(biolang))

# Step 1: read the file
reads <- bl$read_fastq("reads.fastq")    # a data frame, one row per read
cat(sprintf("reads %d\n", nrow(reads)))
cat(sprintf("first %s length %d\n", reads$id[1], reads$length[1]))
cat(sprintf("starts %s\n", substr(reads$seq[1], 1, 20)))

# Step 2: the quality letters are scores
scores <- bl$parse_qual(reads$quality[1])     # an integer vector
cat(sprintf("letters %s\n", substr(reads$quality[1], 1, 10)))
cat(sprintf("scores %s\n", paste(scores[1:10], collapse = " ")))

# Step 3: what a score means
for (q in c(10, 20, 30)) cat(sprintf("Q%d chance of error %.4f\n", q, 10^(-q / 10)))

# Step 4: the mean quality of each read
mean_quality <- function(qualities) vapply(qualities, bl$mean_phred, numeric(1), USE.NAMES = FALSE)
means <- mean_quality(reads$quality)
cat(sprintf("%s mean quality %.2f\n", reads$id[1:5], means[1:5]), sep = "")

# Step 5: how many reads are good
cat(sprintf("below 20: %d\n", sum(means < 20)))
cat(sprintf("20 to 30: %d\n", sum(means >= 20 & means < 30)))
cat(sprintf("30 or more: %d\n", sum(means >= 30)))

# Step 6: trim the bad end of each read
trimmed <- vapply(reads$quality, bl$trim_quality, "", 20L, USE.NAMES = FALSE)  # the quality that is left
left <- nchar(trimmed)
cat(sprintf("read005 %d bases, %d after trimming\n", reads$length[5], left[5]))
cat(sprintf("reads trimmed %d\n", sum(left < reads$length)))
cat(sprintf("bases removed %d\n", sum(reads$length - left)))

# Step 7: keep the reads that are long and good enough
kept <- data.frame(id = reads$id, seq = substr(reads$seq, 1, left), quality = trimmed)
kept <- kept[left >= 50, ]
kept <- kept[mean_quality(kept$quality) >= 25, ]
cat(sprintf("kept %d of %d\n", nrow(kept), nrow(reads)))

# Step 8: before and after
report <- function(name, qualities) {
  bases <- sum(nchar(qualities))
  total <- sum(mean_quality(qualities) * nchar(qualities))
  cat(sprintf("%s reads %d bases %d mean quality %.2f\n", name, length(qualities), bases, total / bases))
}
report("before", reads$quality)
report("after", kept$quality)
gc <- mean(vapply(kept$seq, function(s) bl$gc_content(bl_dna(s)), numeric(1)))
cat(sprintf("GC content %.2f%%\n", gc * 100))

# Step 9: save the clean reads
invisible(bl$write_fastq(kept, "clean.fastq"))
cat(sprintf("saved %d reads\n", nrow(bl$read_fastq("clean.fastq"))))
