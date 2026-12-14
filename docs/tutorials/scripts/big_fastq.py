# A big FASTQ file: go through it in batches, without loading it, from Python.
# https://biolang.dev/docs/tutorials/streaming.html
import biolang as bl

path = "many_reads.fastq"

# Step 1: open the file and take a few reads
reads = bl.fastq(path)            # opens the file, reads nothing yet
few = bl.stream_take(reads, 3)    # reads three, as a list of dicts
print(f"first {', '.join(r['id'] for r in few)}")
print(f"next {bl.stream_take(reads, 1)[0]['id']}")

# Step 2: go through the whole file in batches
reads = bl.fastq(path)
batches = count = bases = 0
while batch := bl.stream_take(reads, 2000):  # an empty list at the end of the file
    batches += 1
    count += len(batch)
    bases += sum(r["length"] for r in batch)
print(f"batches {batches}")
print(f"reads {count} bases {bases}")

# Step 3: does anything change along the file?
reads = bl.fastq(path)
number = 0
while batch := bl.stream_take(reads, 2000):
    number += 1
    report = bl.qc_report(batch)
    print(f"batch {number} mean quality {report['mean_quality']:.2f} GC {report['gc_mean'] * 100:.1f}%")

# Step 4: stop as soon as you have the answer
for read in bl.fastq(path):
    if bl.gc_content(read["seq"]) >= 0.7:
        print(f"first read with 70% GC {read['id']}")
        break

# Step 5: keep the good reads, from file to file
result = bl.filter_reads(path, "good.fastq", {"min_len": 60, "min_quality": 25})
print(f"kept {result['passed']} of {result['total']}")
print(f"too short {result['too_short']} low quality {result['low_quality']}")

# Step 6: check the new file
stats = bl.fastq_stats("good.fastq")
print(f"reads {stats['n_reads']} bases {stats['total_bases']} shortest {stats['min_length']}")
