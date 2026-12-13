# Variants: read, count, filter, place in genes and save, from Python.
# https://biolang.dev/docs/tutorials/variant-analysis.html
import biolang as bl

# Step 1: read the file
variants = bl.to_table(bl.read_vcf("patient.vcf"))
first = variants.to_dicts()[0]
print(f"variants {bl.nrow(variants)}")
print(f"first {first['chrom']}:{first['pos']} {first['ref']}>{first['alt']}")
print(f"quality {first['qual']:.0f} genotype {first['genotype']}")

# Step 2: what kinds are there?
stats = bl.variant_stats(variants)
print(f"SNPs {stats['snp']} indels {stats['indel']}")
print(f"places with two new alleles {stats['multiallelic']}")

# Step 3: keep the calls you can trust
passed = bl.filter_pass(variants)
good = bl.vcf_filter(passed, 30)
print(f"passed {bl.nrow(passed)}")
print(f"quality 30 or more {bl.nrow(good)}")

# Step 4: how many reads are behind each one?
depth = bl.allele_freq(good, "DP")  # the DP number of each variant
good = bl.bind_cols(good, bl.table({"depth": depth}))
for r in bl.filter_by(good, "depth", "<", 10).to_dicts():
    print(f"too few reads {r['chrom']}:{r['pos']} {r['depth']:.0f}")
kept = bl.filter_by(good, "depth", ">=", 10)
print(f"mean depth {bl.mean(depth):.1f}")
print(f"kept {bl.nrow(kept)}")

# Step 5: transitions and transversions
stats = bl.variant_stats(kept)
print(f"transitions {stats['transitions']} transversions {stats['transversions']} ratio {stats['ts_tv_ratio']:.2f}")

# Step 6: one copy or both?
print("genotypes " + ", ".join(f"{g['key']} {g['count']}" for g in bl.count_by(kept, "genotype")))
print(f"heterozygous to homozygous {bl.het_hom_ratio(kept):.2f}")

# Step 7: count for each chromosome
print(", ".join(f"{c['key']} {c['count']}" for c in bl.count_by(kept, "chrom")))

# Step 8: which genes are they in?
genes = bl.table({
    "gene": ["GENE1", "GENE2", "GENE3", "GENE4"],
    "chrom": ["chr1", "chr1", "chr2", "chrX"],
    "start": [10000, 12400, 23500, 33500],
    "end": [10800, 14200, 26000, 35000],
})
end = bl.col(kept, "pos")
placed = bl.bind_cols(kept, bl.table({"start": [p - 1 for p in end], "end": end}))
hits = bl.bed_intersect(placed, genes, {"keep_b": True})
print(f"in a gene {bl.nrow(hits)} of {bl.nrow(kept)}")
print(", ".join(f"{g['key']} {g['count']}" for g in bl.count_by(hits, "b_gene")))

# Step 9: save the good ones
bl.write_vcf(kept, "kept.vcf")
print(f"saved {len(bl.read_vcf('kept.vcf'))} variants")
