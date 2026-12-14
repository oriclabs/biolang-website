# Knowledge graphs: the proteins around p53, as a network, from R.
# https://biolang.dev/docs/tutorials/knowledge-graphs.html
library(biolang)

build <- function(rows) {
  g <- bl$graph()
  for (i in seq_len(nrow(rows))) {
    g <- bl$add_edge(g, rows$protein_a[i], rows$protein_b[i], list(score = rows$score[i]))
  }
  g
}

show_parts <- function(g) {
  lines <- vapply(bl$connected_components(g), \(part) paste(sort(unlist(part)), collapse = " "), "")
  writeLines(sort(lines))
}

# Step 1: which proteins touch each other
interactions <- bl$read_tsv("p53_interactions.tsv")
cat(nrow(interactions), "interactions\n")

# Step 2: a graph of the surest ones
g <- build(interactions[interactions$score >= 0.95, ])
cat(sprintf("%d proteins, %d interactions\n", bl$node_count(g), bl$edge_count(g)))

# Step 3: the neighbours of p53
cat("TP53 touches ", paste(bl$neighbors(g, "TP53"), collapse = ", "), "\n", sep = "")
cat("and BAX:", if (bl$has_edge(g, "TP53", "BAX")) "yes\n" else "no\n")

# Step 4: the best connected
degrees <- sapply(sort(unlist(bl$nodes(g))), \(name) bl$degree(g, name))
best <- head(sort(degrees, decreasing = TRUE), 3)
cat(paste(names(best), best), sep = "\n")

# Step 5: a way through the network
cat(paste(bl$shortest_path(g, "RB1", "BAX"), collapse = " - "), "\n", sep = "")

# Step 6: the parts it is made of
show_parts(g)

# Step 7: the same with the less sure ones
show_parts(build(interactions))

# Step 8: without p53
show_parts(bl$remove_node(g, "TP53"))

# Step 9: one part by itself
repair <- bl$subgraph(g, c("BRCA1", "BRCA2", "PALB2", "RAD51"))
cat(sprintf("%d proteins, %d interactions\n", bl$node_count(repair), bl$edge_count(repair)))

# Step 10: who controls whom
from <- c("TP53", "MDM2", "TP53", "CDKN1A", "CDK2", "RB1", "E2F1", "CCNE1")
to <- c("MDM2", "TP53", "CDKN1A", "CDK2", "RB1", "E2F1", "CCNE1", "CDK2")
controls <- bl$graph(TRUE) # with a direction
for (i in seq_along(from)) controls <- bl$add_edge(controls, from[i], to[i])
cat(paste(bl$shortest_path(controls, "TP53", "CCNE1"), collapse = " > "), "\n", sep = "")
way <- bl$shortest_path(controls, "CCNE1", "TP53")
cat("back: ", if (is.null(way)) "no way" else paste(way, collapse = " > "), "\n", sep = "")
