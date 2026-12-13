# Enrichment: which pathways does a steroid turn down? From Python.
# https://biolang.dev/docs/tutorials/enrichment.html
import biolang as bl

# Step 1: read the results for every gene
results = bl.read_csv("steroid_results.csv")
print(f"genes measured {bl.nrow(results)}")

# Step 2: take the genes that were turned down
down = bl.filter_by(bl.filter_by(results, "padj", "<", 0.05), "log2fc", "<=", -1)
print(f"turned down {bl.nrow(down)}")

# Step 3: read the pathways
pathways = bl.read_gmt("reactome.gmt")  # name -> its genes
print(f"pathways {len(pathways)}")

# Step 4: keep only what could have been found
known = {gene for genes in pathways.values() for gene in genes}
background = set(bl.col(results, "gene")) & known
hits = [gene for gene in bl.col(down, "gene") if gene in background]
sets = {name: [g for g in genes if g in background] for name, genes in pathways.items()}
sets = {name: genes for name, genes in sets.items() if 10 <= len(genes) <= 500}
print(f"genes in a pathway {len(background)}, turned down {len(hits)}")
print(f"pathways to test {len(sets)}")

# Step 5: look at one pathway
one = sets["Interleukin-4 and Interleukin-13 signaling"]
found = len(set(one) & set(hits))
print(f"found {found} of {len(one)}, by chance {len(one) * len(hits) / len(background):.1f}")

# Step 6: could that be luck?
p = 1 - bl.phyper(found - 1, len(one), len(background) - len(one), len(hits))
print(f"p {p:.7f}")

# Step 7: test every pathway
enriched = bl.enrich(hits, sets, len(background))
significant = bl.filter_by(enriched, "fdr", "<", 0.05)
print(f"significant {bl.nrow(significant)}")

# Step 8: read the top of the list
for r in bl.head(enriched, 5).to_dicts():
    print(f"{r['term']}: {r['overlap']} of {len(sets[r['term']])}, adjusted p {r['fdr']:.6f}")

# Step 9: save the pathways
bl.write_csv(significant, "pathways.csv")
print(f"saved {bl.nrow(bl.read_csv('pathways.csv'))} pathways")
