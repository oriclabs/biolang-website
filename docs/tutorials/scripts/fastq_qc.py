# FASTQ quality control: check, trim, filter and save sequencing reads, from Python.
# https://biolang.dev/docs/tutorials/fastq-pipeline.html
import biolang as bl

# Step 1: read the file
reads = bl.read_fastq("reads.fastq").to_dicts()  # one dict per read
first = reads[0]
print(f"reads {len(reads)}")
print(f"first {first['id']} length {first['length']}")
print(f"starts {str(first['seq'])[:20]}")

# Step 2: the quality letters are scores
scores = bl.parse_qual(first["quality"])  # a list of ints
print(f"letters {first['quality'][:10]}")
print(f"scores {' '.join(str(q) for q in scores[:10])}")

# Step 3: what a score means
for q in [10, 20, 30]:
    print(f"Q{q} chance of error {10 ** (-q / 10):.4f}")

# Step 4: the mean quality of each read
means = [bl.mean_phred(r["quality"]) for r in reads]
for r, m in list(zip(reads, means))[:5]:
    print(f"{r['id']} mean quality {m:.2f}")

# Step 5: how many reads are good
print(f"below 20: {sum(m < 20 for m in means)}")
print(f"20 to 30: {sum(20 <= m < 30 for m in means)}")
print(f"30 or more: {sum(m >= 30 for m in means)}")

# Step 6: trim the bad end of each read
trimmed = [bl.trim_quality(r["quality"], 20) for r in reads]  # the quality that is left
print(f"read005 {reads[4]['length']} bases, {len(trimmed[4])} after trimming")
print(f"reads trimmed {sum(len(q) < r['length'] for r, q in zip(reads, trimmed))}")
print(f"bases removed {sum(r['length'] - len(q) for r, q in zip(reads, trimmed))}")

# Step 7: keep the reads that are long and good enough
kept = [
    {"id": r["id"], "seq": str(r["seq"])[:len(q)], "quality": q}
    for r, q in zip(reads, trimmed)
    if len(q) >= 50 and bl.mean_phred(q) >= 25
]
print(f"kept {len(kept)} of {len(reads)}")

# Step 8: before and after
def report(name, qualities):
    bases = sum(len(q) for q in qualities)
    total = sum(bl.mean_phred(q) * len(q) for q in qualities)
    print(f"{name} reads {len(qualities)} bases {bases} mean quality {total / bases:.2f}")

report("before", [r["quality"] for r in reads])
report("after", [r["quality"] for r in kept])
gc = bl.mean([bl.gc_content(bl.DNA(r["seq"])) for r in kept])
print(f"GC content {gc * 100:.2f}%")

# Step 9: save the clean reads
bl.write_fastq(kept, "clean.fastq")
print(f"saved {len(bl.read_fastq('clean.fastq').to_dicts())} reads")
