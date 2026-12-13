# Proteins: haemoglobin, and the one change behind sickle cell, from R.
# https://biolang.dev/docs/tutorials/protein-analysis.html
library(biolang)

# Step 1: read the proteins
proteins <- bl$read_fasta("haemoglobin.fasta") # a data frame
names <- sapply(strsplit(proteins$id, "|", fixed = TRUE), `[`, 3) # sp|P68871|HBB_HUMAN
alpha <- bl_protein(proteins$seq[[1]])
beta <- bl_protein(proteins$seq[[2]])
mouse <- bl_protein(proteins$seq[[3]])
cat(sprintf("%s %d amino acids\n", names, proteins$length), sep = "")

# Step 2: what is it made of?
letters <- bl$frequencies(bl$chars(beta))
cat(sprintf("leucine %d histidine %d cysteine %d\n", letters$L, letters$H, letters$C))

# Step 3: weight and charge
properties <- lapply(list(alpha, beta, mouse), function(seq) bl$protein_properties(seq))
weights <- sapply(properties, function(p) p$molecular_weight)
points <- sapply(properties, function(p) p$isoelectric_point)
cat(sprintf("%s %.1f kDa, isoelectric point %.2f\n", names, weights / 1000, points), sep = "")

# Step 4: find a letter
places <- unlist(bl$find_motif(beta, "C")) # counted from 0
cat(sprintf("cysteines at %s\n", paste(places + 1, collapse = ", ")))

# Step 5: make the sickle cell change
healthy <- as.character(beta)
sickle <- healthy
substr(sickle, 7, 7) <- "V"
cat(sprintf("healthy %s\n", substr(healthy, 1, 10)))
cat(sprintf("sickle  %s\n", substr(sickle, 1, 10)))

# Step 6: what does the change do?
blosum <- bl$score_matrix("blosum62")
to_v <- bl$substitution_score(blosum, "E", "V")
to_d <- bl$substitution_score(blosum, "E", "D")
cat(sprintf("score E to V %.0f, E to D %.0f\n", to_v, to_d))
changed <- bl$protein_properties(bl_protein(sickle))
cat(sprintf("charge %.2f to %.2f\n", properties[[2]]$charge, changed$charge))
cat(sprintf("hydropathy %.3f to %.3f\n", properties[[2]]$gravy, changed$gravy))

# Step 7: align the two chains
both <- bl$align(alpha, beta, "global", 0L, 0L, -1L, -10L, "blosum62")
cat(sprintf("alpha and beta score %.0f\n", both$score))

# Step 8: compare with the mouse
species <- bl$align(beta, mouse, "global", 0L, 0L, -1L, -10L, "blosum62")
a <- strsplit(species$aligned1, "")[[1]]
b <- strsplit(species$aligned2, "")[[1]]
differ <- which(a != b)
cat(sprintf("human and mouse score %.0f, same %d of %d\n", species$score, sum(a == b), length(a)))
cat(sprintf("first differences %s\n", paste(paste0(a[differ], differ, b[differ])[1:5], collapse = " ")))

# Step 9: save a table
invisible(bl$write_csv(data.frame(name = names, weight = weights), "proteins.csv"))
cat(sprintf("saved %d rows\n", nrow(bl$read_csv("proteins.csv"))))
