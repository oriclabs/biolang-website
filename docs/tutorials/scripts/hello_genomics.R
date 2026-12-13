# Hello Genomics: the ten steps of the first BioLang tutorial, from R.
# https://biolang.dev/docs/tutorials/hello-genomics.html
suppressPackageStartupMessages(library(biolang))

# Step 1: a DNA sequence
seq <- bl_dna("ATGCGATCGATCGATCG")
cat(sprintf("sequence %s\n", seq))
cat(sprintf("length %d\n", bl$len(seq)))
cat(sprintf("type %s\n", bl$type(seq)))

# Step 2: base composition and GC content
counts <- bl$base_counts(seq)                 # a named list
cat(sprintf("base_counts A %d C %d G %d T %d\n", counts$A, counts$C, counts$G, counts$T))
gc <- bl$gc_content(seq)
cat(sprintf("gc_content %.4f\n", gc))
cat(sprintf("at_content %.4f\n", 1 - gc))

# Step 3: reverse complement, and back again
forward <- bl_dna("ATGCGATCG")
revcomp <- bl$reverse_complement(forward)
cat(sprintf("reverse_complement %s\n", revcomp))
cat(sprintf("round_trip %s\n", tolower(bl$reverse_complement(revcomp) == forward)))

# Step 4: transcription, DNA to RNA
rna <- bl$transcribe(forward)
cat(sprintf("transcription %s\n", rna))
cat(sprintf("type %s\n", bl$type(rna)))

# Step 5: translation, up to the first stop codon
protein <- bl$translate(bl$transcribe(bl_dna("ATGGCTAGCAAATGA")))
cat(sprintf("translation %s\n", protein))
cat(sprintf("type %s\n", bl$type(protein)))

# Step 6: slices, counted from 0, the end left out
cat(sprintf("first_five %s\n", bl$slice(seq, 0L, 5L)))
cat(sprintf("rest %s\n", bl$slice(seq, 5L, bl$len(seq))))
cat(sprintf("first_codon %s\n", bl$slice(seq, 0L, 3L)))

# Step 7: classifying
gc <- bl$gc_content(forward)
cat(sprintf("class %s\n", if (gc > 0.6) "high GC" else if (gc > 0.4) "medium GC" else "low GC"))
starts_with_atg <- function(s) tolower(bl$slice(s, 0L, 3L) == bl_dna("ATG"))
cat(sprintf("starts_with_ATG %s\n", starts_with_atg(forward)))

# Step 8: a small report
gene <- bl_dna("ATGGCTAGCAAATTTCCCGGGATCGATCGATCGATGA")
protein <- bl$translate(bl$transcribe(gene))
starts <- bl$find_motif(gene, bl_dna("ATG"))
cat(sprintf("report length %d bp\n", bl$len(gene)))
cat(sprintf("report GC %.2f%%\n", bl$gc_content(gene) * 100))
cat(sprintf("report protein %s (%d aa)\n", protein, bl$len(protein)))
cat(sprintf("report ATG sites [%s]\n", paste(starts, collapse = ", ")))
counts <- bl$base_counts(gene)
for (base in c("A", "T", "G", "C")) {
  cat(sprintf("%s %s (%d)\n", base, strrep("#", counts[[base]]), counts[[base]]))
}

# Step 9: joining sequences
result <- bl_dna("ATG")
for (codon in c("GCT", "TAA")) result <- bl$concat(result, bl_dna(codon))
cat(sprintf("joined %s\n", result))

# Step 10: a function of your own
classify_gc <- function(s) {
  gc <- bl$gc_content(s)
  if (gc >= 0.6) "high" else if (gc >= 0.4) "medium" else "low"
}
for (letters in c("ATGCCCGGGAAATTT", "GGCGCGCGCGCGCGC", "AAATTTAAATTTAAAT")) {
  s <- bl_dna(letters)
  cat(sprintf("summary length %d GC %s start %s\n", bl$len(s), classify_gc(s), starts_with_atg(s)))
}
