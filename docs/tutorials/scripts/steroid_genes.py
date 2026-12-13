# RNA-seq: which genes does a steroid switch on or off? From Python.
# https://biolang.dev/docs/tutorials/rnaseq-de.html
import math

import biolang as bl

# Step 1: read the counts and the samples
counts = bl.read_tsv("airway_counts.tsv")
samples = bl.read_tsv("airway_samples.tsv")
names = bl.col(samples, "sample")
print(f"genes {bl.nrow(counts)} samples {len(names)}")

# Step 2: leave out genes with hardly any reads
counts = bl.filter_low_counts(counts, 10, 4)  # at least 10 reads in at least 4 samples
print(f"genes left {bl.nrow(counts)}")

# Step 3: how deeply was each sample sequenced?
totals = [sum(bl.col(counts, s)) for s in names]
factors = bl.size_factors(counts)
for s, total, factor in zip(names, totals, factors):
    print(f"{s} {total / 1e6:.1f} million reads, factor {factor:.3f}")

# Step 4: make the samples comparable
depth = sum(totals) / len(totals)
logs = {"gene": bl.col(counts, "gene")}
for s, factor in zip(names, factors):
    logs[s] = [math.log2(x / (factor * depth) * 1e6 + 1) for x in bl.col(counts, s)]
logs = bl.table(logs)
print(f"{logs.to_dicts()[0]['gene']} {bl.col(logs, names[0])[0]:.2f} {bl.col(logs, names[1])[0]:.2f}")

# Step 5: describe the experiment
design = bl.model_matrix(samples, "~ cell + dex", {"rows": "sample", "reference": {"dex": "untrt"}})

# Step 6: test every gene
fit = bl.gene_lm_fit(logs, design)
results = bl.gene_lm_test(fit, "dextrt")["results"]
changed = bl.filter_by(results, "padj", "<", 0.05)
print(f"tested {bl.nrow(results)} changed {bl.nrow(changed)}")

# Step 7: up or down, and by how much?
up = bl.filter_by(changed, "log2fc", ">=", 1)
down = bl.filter_by(changed, "log2fc", "<=", -1)
print(f"at least doubled {bl.nrow(up)}")
print(f"at least halved {bl.nrow(down)}")

# Step 8: look at genes named in the paper
known = {"DUSP1": "ENSG00000120129", "PER1": "ENSG00000179094", "TSC22D3": "ENSG00000157514", "CRISPLD2": "ENSG00000103196"}
for name, gene in known.items():
    r = bl.filter_by(results, "gene", "==", gene).to_dicts()[0]
    print(f"{name} {2 ** r['log2fc']:.1f} times, adjusted p {r['padj']:.5f}")

# Step 9: save the genes that changed
bl.write_csv(changed, "changed.csv")
print(f"saved {bl.nrow(bl.read_csv('changed.csv'))} genes")
