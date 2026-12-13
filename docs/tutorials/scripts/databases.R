# Databases: one mutation, the one behind sickle cell, in six of them, from R.
# https://biolang.dev/docs/tutorials/databases.html
library(biolang)

# Step 1: the gene at NCBI
found <- bl$ncbi_search("gene", "HBB[sym] AND human[orgn]", 5L) # ids
for (gene in bl$ncbi_summary(found, "gene")) {
  cat(sprintf("%s %s %s %s\n", gene$uid, gene$name, gene$maplocation, gene$description))
}

# Step 2: its place in the genome, from Ensembl
gene <- bl$ensembl_symbol("human", "HBB")
strand <- if (gene$strand == 1) "forward" else "reverse"
cat(sprintf("%s chromosome %s, %s strand\n", gene$id, gene$chromosome, strand))
cat(sprintf("main transcript %s\n", gene$canonical_transcript))

# Step 3: the bases that code for the protein
cds <- bl$ensembl_sequence(gene$canonical_transcript, "cds")$seq
cat(sprintf("%d bases %s ... %s\n", nchar(cds), substr(cds, 1, 21), substring(cds, nchar(cds) - 2)))

# Step 4: translate them, and compare with the protein in UniProt
protein <- sub("*", "", as.character(bl$translate(bl_dna(cds))), fixed = TRUE)
fasta <- strsplit(bl$uniprot_fasta("P68871"), "\n")[[1]]
same <- protein == paste(fasta[-1], collapse = "") # without the header line
cat(sprintf("%d amino acids %s same as UniProt: %s\n", nchar(protein), substr(protein, 1, 10), if (same) "yes" else "no"))

# Step 5: what the protein does
entry <- bl$uniprot_entry("P68871")
cat(sprintf("%s, %s\n", entry$name, entry$organism))
cat(sprintf("%s\n", entry[["function"]]))

# Step 6: change one base, A to T, and translate again
changed <- cds
substr(changed, 20, 20) <- "T"
sickle <- as.character(bl$translate(bl_dna(changed)))
cat(sprintf("codon 7 %s to %s\n", substr(cds, 19, 21), substr(changed, 19, 21)))
cat(sprintf("amino acid 7 %s to %s\n", substr(protein, 7, 7), substr(sickle, 7, 7)))

# Step 7: what Ensembl predicts for the same change in the genome
variant <- bl$ensembl_vep("11:g.5227002T>A")[[1]]
for (effect in variant$transcript_consequences) {
  if (effect$transcript_id == gene$canonical_transcript) {
    cat(sprintf("%s %s %s\n", variant$allele_string, paste(effect$consequences, collapse = ", "), effect$impact))
  }
}

# Step 8: what UniProt knows about that place
for (feature in bl$uniprot_features("P68871")) {
  if (feature$type == "Natural variant" && feature$location == "7..7") cat(sprintf("%s\n", feature$description))
}

# Step 9: the KEGG pathways the gene is in
for (link in bl$kegg_link("pathway", "hsa:3043")) {
  pathway <- sub("path:", "", link$target)
  name <- strsplit(bl$kegg_get(pathway), "\n")[[1]][2] # the second line of the entry
  cat(sprintf("%s %s\n", pathway, trimws(sub("NAME", "", name))))
}

# Step 10: the structure of the changed protein, and the paper that found the difference
structure <- bl$pdb_entry("2HBS")
cat(sprintf("%s, %s angstrom\n", structure$title, structure$resolution))
paper <- bl$ncbi_summary("13369537", "pubmed")[[1]]
cat(sprintf("%s %s: %s\n", paper$source, substr(paper$pubdate, 1, 4), paper$title))
