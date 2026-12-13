# Proteins: haemoglobin, and the one change behind sickle cell, from Python.
# https://biolang.dev/docs/tutorials/protein-analysis.html
import biolang as bl

# Step 1: read the proteins
proteins = bl.read_fasta("haemoglobin.fasta")
names = [name.split("|")[2] for name in bl.col(proteins, "id")]  # sp|P68871|HBB_HUMAN
alpha, beta, mouse = bl.col(proteins, "seq")
for name, seq in zip(names, [alpha, beta, mouse]):
    print(f"{name} {bl.seq_len(seq)} amino acids")

# Step 2: what is it made of?
letters = bl.frequencies(bl.chars(beta))
print(f"leucine {letters['L']} histidine {letters['H']} cysteine {letters['C']}")

# Step 3: weight and charge
properties = [bl.protein_properties(seq) for seq in (alpha, beta, mouse)]
for name, p in zip(names, properties):
    print(f"{name} {p['molecular_weight'] / 1000:.1f} kDa, isoelectric point {p['isoelectric_point']:.2f}")

# Step 4: find a letter
places = bl.find_motif(beta, "C")  # counted from 0
print("cysteines at " + ", ".join(str(p + 1) for p in places))

# Step 5: make the sickle cell change
healthy = str(beta)
sickle = bl.Protein(healthy[:6] + "V" + healthy[7:])
print(f"healthy {healthy[:10]}")
print(f"sickle  {str(sickle)[:10]}")

# Step 6: what does the change do?
blosum = bl.score_matrix("blosum62")
print(f"score E to V {bl.substitution_score(blosum, 'E', 'V'):.0f}, E to D {bl.substitution_score(blosum, 'E', 'D'):.0f}")
changed = bl.protein_properties(sickle)
print(f"charge {properties[1]['charge']:.2f} to {changed['charge']:.2f}")
print(f"hydropathy {properties[1]['gravy']:.3f} to {changed['gravy']:.3f}")

# Step 7: align the two chains
both = bl.align(alpha, beta, "global", 0, 0, -1, -10, "blosum62")
print(f"alpha and beta score {both['score']:.0f}")

# Step 8: compare with the mouse
species = bl.align(beta, mouse, "global", 0, 0, -1, -10, "blosum62")
pairs = list(zip(species["aligned1"], species["aligned2"]))
differences = [f"{a}{i}{b}" for i, (a, b) in enumerate(pairs, 1) if a != b]
print(f"human and mouse score {species['score']:.0f}, same {len(pairs) - len(differences)} of {len(pairs)}")
print("first differences " + " ".join(differences[:5]))

# Step 9: save a table
table = bl.table({"name": names, "weight": [p["molecular_weight"] for p in properties]})
bl.write_csv(table, "proteins.csv")
print(f"saved {bl.nrow(bl.read_csv('proteins.csv'))} rows")
