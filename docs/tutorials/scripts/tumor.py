# Two scores of a tumor, from Python: how many of its repeats changed, and how many mutations it has.
# https://biolang.dev/docs/tutorials/tumor-scores.html
import biolang as bl


def show(burdens):
    for r in burdens.to_dicts():
        print(f"{r['sample']} {r['mutations']} {r['burden']:.1f}")


# Step 1: the repeats of the reference
sites = bl.microsatellites("tumor_reference.fa")
print(f"{bl.nrow(sites)} repeats")

# Step 2: how long their units are
units = [len(row["unit"]) for row in sites.to_dicts()]
for n in range(1, 5):
    print(f"unit of {n}: {units.count(n)}")

# Step 3: patient A's tumor beside the same patient's blood
a = bl.msi_score("tumor_a.bam", "normal_a.bam", sites)
print(f"patient A: {a['unstable']} of {a['tested']} repeats changed, score {a['score']:.1f}")

# Step 4: the repeats that became shortest
rows = a["sites"].to_dicts()
rows.sort(key=lambda s: s["tumor_length"] - s["normal_length"])
for s in rows[:3]:
    print(f"{s['chrom']} {s['unit']}: {s['normal_length']:.1f} to {s['tumor_length']:.1f} bases")

# Step 5: patient B
b = bl.msi_score("tumor_b.bam", "normal_b.bam", sites)
print(f"patient B: {b['unstable']} of {b['tested']} repeats changed, score {b['score']:.1f}")

# Step 6: the mutations found in both tumors
mutations = bl.read_tsv("tumor_mutations.maf")
print(f"{bl.nrow(mutations)} mutations")

# Step 7: mutations that change a protein, for each million bases read
panel = bl.read_bed("tumor_panel.bed")
show(bl.mutation_burden(mutations, panel))

# Step 8: only those with enough reads to be sure
sure = bl.mutation_burden(mutations, panel, {"min_depth": 25, "min_vaf": 0.05})
show(sure)

# Step 9: the silent ones as well, as some laboratories count
show(bl.mutation_burden(mutations, panel, {"count": "coding", "min_depth": 25, "min_vaf": 0.05}))

# Step 10: both scores together
for name, msi, tmb in zip("AB", (a, b), sure.to_dicts()):
    repeats = "unstable" if msi["score"] >= 10 else "stable"
    print(f"patient {name}: repeats {repeats}, mutations {'many' if tmb['burden'] >= 10 else 'few'}")
