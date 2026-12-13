# Hello Genomics: the ten steps of the first BioLang tutorial, from Python.
# https://biolang.dev/docs/tutorials/hello-genomics.html
import biolang as bl

# Step 1: a DNA sequence
seq = bl.DNA("ATGCGATCGATCGATCG")
print(f"sequence {seq}")
print(f"length {len(seq)}")
print(f"type {bl.type(seq)}")

# Step 2: base composition and GC content
counts = bl.base_counts(seq)  # a dict
print(f"base_counts A {counts['A']} C {counts['C']} G {counts['G']} T {counts['T']}")
gc = bl.gc_content(seq)
print(f"gc_content {gc:.4f}")
print(f"at_content {1.0 - gc:.4f}")

# Step 3: reverse complement, and back again
forward = bl.DNA("ATGCGATCG")
revcomp = bl.reverse_complement(forward)
print(f"reverse_complement {revcomp}")
print(f"round_trip {str(bl.reverse_complement(revcomp) == forward).lower()}")

# Step 4: transcription, DNA to RNA
rna = bl.transcribe(forward)
print(f"transcription {rna}")
print(f"type {bl.type(rna)}")

# Step 5: translation, up to the first stop codon
protein = bl.translate(bl.transcribe(bl.DNA("ATGGCTAGCAAATGA")))
print(f"translation {protein}")
print(f"type {bl.type(protein)}")

# Step 6: slices, counted from 0, the end left out
print(f"first_five {bl.slice(seq, 0, 5)}")
print(f"rest {bl.slice(seq, 5, len(seq))}")
print(f"first_codon {bl.slice(seq, 0, 3)}")

# Step 7: classifying
gc = bl.gc_content(forward)
gc_class = "high GC" if gc > 0.6 else "medium GC" if gc > 0.4 else "low GC"
print(f"class {gc_class}")
print(f"starts_with_ATG {str(bl.slice(forward, 0, 3) == bl.DNA('ATG')).lower()}")

# Step 8: a small report
gene = bl.DNA("ATGGCTAGCAAATTTCCCGGGATCGATCGATCGATGA")
protein = bl.translate(bl.transcribe(gene))
starts = bl.find_motif(gene, bl.DNA("ATG"))
print(f"report length {len(gene)} bp")
print(f"report GC {bl.gc_content(gene) * 100:.2f}%")
print(f"report protein {protein} ({len(protein)} aa)")
print(f"report ATG sites {starts}")
counts = bl.base_counts(gene)
for base in "ATGC":
    print(f"{base} {'#' * counts[base]} ({counts[base]})")

# Step 9: joining sequences
result = bl.DNA("ATG")
for codon in ["GCT", "TAA"]:
    result = bl.concat(result, bl.DNA(codon))
print(f"joined {result}")


# Step 10: a function of your own
def classify_gc(s):
    gc = bl.gc_content(s)
    return "high" if gc >= 0.6 else "medium" if gc >= 0.4 else "low"


for s in [bl.DNA("ATGCCCGGGAAATTT"), bl.DNA("GGCGCGCGCGCGCGC"), bl.DNA("AAATTTAAATTTAAAT")]:
    has_start = str(bl.slice(s, 0, 3) == bl.DNA("ATG")).lower()
    print(f"summary length {len(s)} GC {classify_gc(s)} start {has_start}")
