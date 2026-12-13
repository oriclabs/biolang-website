# Plots: see what a steroid does to 14,981 genes. From Python.
# https://biolang.dev/docs/tutorials/visualization.html
import biolang as bl

# Step 1: read the results for every gene
results = bl.read_csv("steroid_results.csv")
print(f"genes {bl.nrow(results)}")

# Step 2: draw a histogram of the changes
changes = bl.col(results, "log2fc")
small = bl.filter_by(bl.filter_by(results, "log2fc", ">", -1), "log2fc", "<", 1)
print(f"less than doubled or halved {bl.nrow(small)}")
bl.save_svg(bl.histogram(changes, {"title": "Most genes hardly change"}), "histogram.svg")

# Step 3: draw a volcano plot
certain = bl.filter_by(results, "padj", "<", 0.05)
up = bl.filter_by(certain, "log2fc", ">=", 1)
down = bl.filter_by(certain, "log2fc", "<=", -1)
print(f"up {bl.nrow(up)}, down {bl.nrow(down)}")
picture = bl.volcano(results, {"p": "padj", "title": "With the steroid, against without"})
bl.save_svg(picture, "volcano.svg")

# Step 4: draw a heatmap of the top genes
levels = bl.read_csv("steroid_levels.csv")
genes = bl.col(levels, "gene")
samples = bl.columns(levels)[1:]
scores = [bl.normalize([row[s] for s in samples], "zscore") for row in levels.to_dicts()]
print(genes[0], *(f"{z:.2f}" for z in scores[0]))
picture = bl.heatmap(scores, {"row_labels": genes, "col_labels": samples, "title": "The top 20 genes"})
bl.save_svg(picture, "heatmap.svg")

# Step 5: look at one gene
[row] = bl.filter_by(levels, "gene", "==", "PER1").to_dicts()
table = bl.table({"group": [s.split("_")[0] for s in samples], "level": [row[s] for s in samples]})
for group in ["untreated", "treated"]:
    values = bl.col(bl.filter_by(table, "group", "==", group), "level")
    print(f"PER1 {group}: median {bl.median(values):.2f}")
picture = bl.layered_plot(table, {"x": "group", "y": "level", "title": "PER1", "layers": [{"geom": "boxplot"}, {"geom": "point"}]})
bl.save_svg(picture, "boxplot.svg")
