// Variants: read, count, filter, place in genes and save, from C#.
// https://biolang.dev/docs/tutorials/variant-analysis.html
using System.Globalization;
using System.Text.Json.Nodes;
using BioLang;

using var bl = new Session();
string Fixed(JsonNode? x, int digits) => ((double)x!).ToString("F" + digits, CultureInfo.InvariantCulture);
// How often each value of a column occurs, as text: "chr1 6, chr2 3".
string Counts(JsonNode? table, string column) =>
    string.Join(", ", bl.CountBy(table, column)!.AsArray().Select(n => $"{n!["key"]} {n["count"]}"));

// Step 1: read the file
var variants = bl.ToTable(bl.ReadVcf("patient.vcf"));
string First(string column) => bl.Col(variants, column)[0]!.ToString();
Console.WriteLine($"variants {bl.Nrow(variants)}");
Console.WriteLine($"first {First("chrom")}:{First("pos")} {First("ref")}>{First("alt")}");
Console.WriteLine($"quality {Fixed(bl.Col(variants, "qual")[0], 0)} genotype {First("genotype")}");

// Step 2: what kinds are there?
var stats = bl.VariantStats(variants);
Console.WriteLine($"SNPs {stats["snp"]} indels {stats["indel"]}");
Console.WriteLine($"places with two new alleles {stats["multiallelic"]}");

// Step 3: keep the calls you can trust
var passed = bl.FilterPass(variants);
var good = bl.VcfFilter(passed, 30);
Console.WriteLine($"passed {bl.Nrow(passed)}");
Console.WriteLine($"quality 30 or more {bl.Nrow(good)}");

// Step 4: how many reads are behind each one?
var depth = bl.AlleleFreq(good, "DP").Select(d => (double)d!).ToArray(); // the DP number of each variant
var withDepth = bl.BindCols(good, Wire.Columns(("depth", depth)));
var few = bl.FilterBy(withDepth, "depth", "<", 10);
for (var i = 0; i < (int)bl.Nrow(few)!; i++)
    Console.WriteLine($"too few reads {bl.Col(few, "chrom")[i]}:{bl.Col(few, "pos")[i]} {Fixed(bl.Col(few, "depth")[i], 0)}");
var kept = bl.FilterBy(withDepth, "depth", ">=", 10);
Console.WriteLine($"mean depth {Fixed(depth.Average(), 1)}");
Console.WriteLine($"kept {bl.Nrow(kept)}");

// Step 5: transitions and transversions
var changes = bl.VariantStats(kept);
Console.WriteLine($"transitions {changes["transitions"]} transversions {changes["transversions"]} ratio {Fixed(changes["ts_tv_ratio"], 2)}");

// Step 6: one copy or both?
Console.WriteLine($"genotypes {Counts(kept, "genotype")}");
Console.WriteLine($"heterozygous to homozygous {Fixed(bl.HetHomRatio(kept), 2)}");

// Step 7: count for each chromosome
Console.WriteLine(Counts(kept, "chrom"));

// Step 8: which genes are they in?
var genes = Wire.Columns(
    ("gene", new[] { "GENE1", "GENE2", "GENE3", "GENE4" }),
    ("chrom", new[] { "chr1", "chr1", "chr2", "chrX" }),
    ("start", new[] { 10000, 12400, 23500, 33500 }),
    ("end", new[] { 10800, 14200, 26000, 35000 }));
var end = bl.Col(kept, "pos").Select(p => (int)p!).ToArray();
var placed = bl.BindCols(kept, Wire.Columns(("start", end.Select(p => p - 1).ToArray()), ("end", end)));
var hits = bl.BedIntersect(placed, genes, new JsonObject { ["keep_b"] = true });
Console.WriteLine($"in a gene {bl.Nrow(hits)} of {bl.Nrow(kept)}");
Console.WriteLine(Counts(hits, "b_gene"));

// Step 9: save the good ones
bl.WriteVcf(kept, "kept.vcf");
Console.WriteLine($"saved {bl.Len(bl.ReadVcf("kept.vcf"))} variants");
