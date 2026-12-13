// Working with tables: choose, filter, sort, group, join and save, from C#.
// https://biolang.dev/docs/tutorials/tables.html
using System.Globalization;
using System.Text.Json.Nodes;
using BioLang;

using var bl = new Session();
string Fixed(JsonNode? x, int digits) => ((double)x!).ToString("F" + digits, CultureInfo.InvariantCulture);
string Names(JsonNode? table) => string.Join(", ", bl.Colnames(table)!.AsArray());
string Genes(JsonNode? table) => string.Join(", ", bl.Col(table, "gene"));
// Prints a line for each row, from the columns you name.
void Print(JsonNode? table, string[] columns, Func<JsonNode?[], string> line)
{
    var values = columns.Select(c => bl.Col(table, c)).ToArray();
    for (var i = 0; i < values[0].Count; i++) Console.WriteLine(line(values.Select(v => v[i]).ToArray()));
}

// Step 1: read the file
var genes = bl.ReadCsv("expression.csv");
Console.WriteLine($"rows {bl.Nrow(genes)} columns {bl.Ncol(genes)}");
Console.WriteLine($"columns {Names(genes)}");
Print(bl.Head(genes, 1), ["gene", "sample1", "condition"], r => $"first {r[0]} {Fixed(r[1], 1)} {r[2]}");

// Step 2: choose columns
var small = bl.Select(genes, "gene", "sample1", "condition");
Console.WriteLine($"selected {Names(small)}");
var named = bl.Rename(small, "sample1", "expression");
Console.WriteLine($"renamed {Names(named)}");

// Step 3: filter rows
var control = bl.FilterBy(genes, "condition", "==", "control");
Console.WriteLine($"control {Genes(control)}");
var high = bl.FilterBy(genes, "sample1", ">", 10);
Console.WriteLine($"above 10 {Genes(high)}");

// Step 4: sort
var top = bl.Head(bl.Arrange(genes, "-sample1"), 3); // - means largest first
Print(top, ["gene", "sample1"], r => $"{r[0]} {Fixed(r[1], 1)}");

// Step 5: add a column
var samples = new[] { "sample1", "sample2", "sample3" }.Select(c => bl.Col(genes, c)).ToArray();
var means = samples[0].Select((_, i) => samples.Average(s => (double)s[i]!)).ToArray();
var withMean = bl.BindCols(genes, Wire.Columns(("mean", means)));
Print(bl.Head(withMean, 3), ["gene", "mean"], r => $"{r[0]} mean {Fixed(r[1], 2)}");

// Step 6: group and summarize
var groups = bl.GroupBy(withMean, "condition")!["$map"]!; // a table for each condition
foreach (var name in new[] { "control", "treatment" })
{
    var values = bl.Col(groups[name], "mean");
    Console.WriteLine($"{name} genes {values.Count} mean {Fixed(bl.Mean(values), 2)} highest {Fixed(bl.Max(values), 2)}");
}

// Step 7: join two tables
var places = Wire.Columns(
    ("gene", new[] { "BRCA1", "TP53", "EGFR" }),
    ("chromosome", new[] { "chr17", "chr17", "chr7" }));
Print(bl.InnerJoin(genes, places, "gene"), ["gene", "chromosome", "sample1"], r => $"{r[0]} {r[1]} {Fixed(r[2], 1)}");
Console.WriteLine($"no chromosome {bl.Nrow(bl.AntiJoin(genes, places, "gene"))}");

// Step 8: one row for each measurement, and back
var longTable = bl.PivotLonger(genes, new JsonArray("sample1", "sample2", "sample3"), "sample", "expression");
Console.WriteLine($"long rows {bl.Nrow(longTable)}");
Print(bl.Head(longTable, 3), ["gene", "sample", "expression"], r => $"{r[0]} {r[1]} {Fixed(r[2], 1)}");
Console.WriteLine($"wide rows {bl.Nrow(bl.PivotWider(longTable, "sample", "expression"))}");

// Step 9: put it together and save
var treated = bl.FilterBy(withMean, "condition", "==", "treatment");
var result = bl.Select(bl.Arrange(treated, "-mean"), "gene", "mean", "pvalue");
bl.WriteCsv(result, "treated.csv");
var saved = bl.ReadCsv("treated.csv");
Console.WriteLine($"saved {bl.Nrow(saved)} rows, highest {bl.Col(saved, "gene")[0]}");
