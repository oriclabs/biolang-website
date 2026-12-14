# A big FASTQ file: go through it in batches, without loading it, from R.
# https://biolang.dev/docs/tutorials/streaming.html
suppressPackageStartupMessages(library(biolang))

path <- "many_reads.fastq"

# Step 1: open the file and take a few reads
reads <- bl$fastq(path)             # opens the file, reads nothing yet
few <- bl$stream_take(reads, 3L)    # reads three, as a list of lists
cat(sprintf("first %s\n", paste(sapply(few, function(r) r$id), collapse = ", ")))
cat(sprintf("next %s\n", bl$stream_take(reads, 1L)[[1]]$id))

# Step 2: go through the whole file in batches
reads <- bl$fastq(path)
batches <- count <- bases <- 0
while (length(batch <- bl$stream_take(reads, 2000L)) > 0) {  # empty at the end of the file
  batches <- batches + 1
  count <- count + length(batch)
  bases <- bases + sum(sapply(batch, function(r) r$length))
}
cat(sprintf("batches %d\n", batches))
cat(sprintf("reads %d bases %d\n", count, bases))

# Step 3: does anything change along the file?
reads <- bl$fastq(path)
number <- 0
while (length(batch <- bl$stream_take(reads, 2000L)) > 0) {
  number <- number + 1
  report <- bl$qc_report(batch)
  cat(sprintf("batch %d mean quality %.2f GC %.1f%%\n", number, report$mean_quality, report$gc_mean * 100))
}

# Step 4: stop as soon as you have the answer
reads <- bl$fastq(path)
found <- NULL
while (is.null(found)) {
  for (read in bl$stream_take(reads, 1000L)) {
    if (bl$gc_content(read$seq) >= 0.7) {
      found <- read$id
      break
    }
  }
}
cat(sprintf("first read with 70%% GC %s\n", found))

# Step 5: keep the good reads, from file to file
result <- bl$filter_reads(path, "good.fastq", list(min_len = 60L, min_quality = 25))
cat(sprintf("kept %d of %d\n", result$passed, result$total))
cat(sprintf("too short %d low quality %d\n", result$too_short, result$low_quality))

# Step 6: check the new file
stats <- bl$fastq_stats("good.fastq")
cat(sprintf("reads %d bases %d shortest %d\n", stats$n_reads, stats$total_bases, stats$min_length))
