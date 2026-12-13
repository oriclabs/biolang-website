# Working with tables: choose, filter, sort, group, join and save, from Python.
# https://biolang.dev/docs/tutorials/tables.html
import biolang as bl

# Step 1: read the file
genes = bl.read_csv("expression.csv")
first = genes.to_dicts()[0]  # a row is an ordinary dict
print(f"rows {bl.nrow(genes)} columns {bl.ncol(genes)}")
print(f"columns {', '.join(genes.columns)}")
print(f"first {first['gene']} {first['sample1']:.1f} {first['condition']}")

# Step 2: choose columns
small = bl.select(genes, "gene", "sample1", "condition")
print(f"selected {', '.join(small.columns)}")
named = bl.rename(small, "sample1", "expression")
print(f"renamed {', '.join(named.columns)}")

# Step 3: filter rows
control = bl.filter_by(genes, "condition", "==", "control")
print(f"control {', '.join(bl.col(control, 'gene'))}")
high = bl.filter_by(genes, "sample1", ">", 10)
print(f"above 10 {', '.join(bl.col(high, 'gene'))}")

# Step 4: sort
top = bl.head(bl.arrange(genes, "-sample1"), 3)  # - means largest first
for r in top.to_dicts():
    print(f"{r['gene']} {r['sample1']:.1f}")

# Step 5: add a column
means = [bl.mean([r["sample1"], r["sample2"], r["sample3"]]) for r in genes.to_dicts()]
with_mean = bl.bind_cols(genes, bl.table({"mean": means}))
for r in bl.head(with_mean, 3).to_dicts():
    print(f"{r['gene']} mean {r['mean']:.2f}")

# Step 6: group and summarize
groups = bl.group_by(with_mean, "condition")  # a dict of tables
for name in ["control", "treatment"]:
    values = bl.col(groups[name], "mean")
    print(f"{name} genes {len(values)} mean {bl.mean(values):.2f} highest {bl.max(values):.2f}")

# Step 7: join two tables
places = bl.table({"gene": ["BRCA1", "TP53", "EGFR"], "chromosome": ["chr17", "chr17", "chr7"]})
for r in bl.inner_join(genes, places, "gene").to_dicts():
    print(f"{r['gene']} {r['chromosome']} {r['sample1']:.1f}")
print(f"no chromosome {bl.nrow(bl.anti_join(genes, places, 'gene'))}")

# Step 8: one row for each measurement, and back
long = bl.pivot_longer(genes, ["sample1", "sample2", "sample3"], "sample", "expression")
print(f"long rows {bl.nrow(long)}")
for r in bl.head(long, 3).to_dicts():
    print(f"{r['gene']} {r['sample']} {r['expression']:.1f}")
print(f"wide rows {bl.nrow(bl.pivot_wider(long, 'sample', 'expression'))}")

# Step 9: put it together and save
treated = bl.filter_by(with_mean, "condition", "==", "treatment")
result = bl.select(bl.arrange(treated, "-mean"), "gene", "mean", "pvalue")
bl.write_csv(result, "treated.csv")
saved = bl.read_csv("treated.csv")
print(f"saved {bl.nrow(saved)} rows, highest {bl.col(saved, 'gene')[0]}")
