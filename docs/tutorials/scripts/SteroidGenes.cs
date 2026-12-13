// RNA-seq: which genes does a steroid switch on or off? From C#.
// https://biolang.dev/docs/tutorials/rnaseq-de.html
using System.Globalization;
using System.Text.Json.Nodes;
using BioLang;

using var bl = new Session();
string Fixed(double x, int digits) => x.ToString("F" + digits, CultureInfo.InvariantCulture);
double[] Numbers(JsonArray list) => list.Select(x => (double)x!).ToArray();

// Step 1: read the counts and the samples
var all = bl.ReadTsv("airway_counts.tsv");
var samples = bl.ReadTsv("airway_samples.tsv");
var names = bl.Col(samples, "sample").Select(s => (string)s!).ToArray();
Console.WriteLine($"genes {bl.Nrow(all)} samples {names.Length}");

// Step 2: leave out genes with hardly any reads
var counts = bl.FilterLowCounts(all, 10, 4); // at least 10 reads in at least 4 samples
Console.WriteLine($"genes left {bl.Nrow(counts)}");

// Step 3: how deeply was each sample sequenced?
var reads = names.Select(s => Numbers(bl.Col(counts, s))).ToArray();
var totals = reads.Select(sample => sample.Sum()).ToArray();
var factors = Numbers(bl.SizeFactors(counts));
for (var i = 0; i < names.Length; i++)
    Console.WriteLine($"{names[i]} {Fixed(totals[i] / 1e6, 1)} million reads, factor {Fixed(factors[i], 3)}");

// Step 4: make the samples comparable
var depth = totals.Average();
var columns = new List<(string, System.Collections.IEnumerable)> { ("gene", bl.Col(counts, "gene")) };
for (var i = 0; i < names.Length; i++)
{
    var size = factors[i] * depth;
    columns.Add((names[i], reads[i].Select(x => Math.Log2(x / size * 1e6 + 1)).ToArray()));
}
var logs = Wire.Columns(columns.ToArray());
double First(string sample) => (double)bl.Col(logs, sample)[0]!;
Console.WriteLine($"{bl.Col(logs, "gene")[0]} {Fixed(First(names[0]), 2)} {Fixed(First(names[1]), 2)}");

// Step 5: describe the experiment
var design = bl.ModelMatrix(samples, "~ cell + dex",
    new JsonObject { ["rows"] = "sample", ["reference"] = new JsonObject { ["dex"] = "untrt" } });

// Step 6: test every gene
var fit = bl.GeneLmFit(logs, design);
var results = bl.GeneLmTest(fit, "dextrt")["results"];
var changed = bl.FilterBy(results, "padj", "<", 0.05);
Console.WriteLine($"tested {bl.Nrow(results)} changed {bl.Nrow(changed)}");

// Step 7: up or down, and by how much?
Console.WriteLine($"at least doubled {bl.Nrow(bl.FilterBy(changed, "log2fc", ">=", 1))}");
Console.WriteLine($"at least halved {bl.Nrow(bl.FilterBy(changed, "log2fc", "<=", -1))}");

// Step 8: look at genes named in the paper
var known = new[]
{
    ("DUSP1", "ENSG00000120129"), ("PER1", "ENSG00000179094"),
    ("TSC22D3", "ENSG00000157514"), ("CRISPLD2", "ENSG00000103196"),
};
foreach (var (name, gene) in known)
{
    var r = bl.FilterBy(results, "gene", "==", gene);
    double Value(string column) => (double)bl.Col(r, column)[0]!;
    Console.WriteLine($"{name} {Fixed(Math.Pow(2, Value("log2fc")), 1)} times, adjusted p {Fixed(Value("padj"), 5)}");
}

// Step 9: save the genes that changed
bl.WriteCsv(changed, "changed.csv");
Console.WriteLine($"saved {bl.Nrow(bl.ReadCsv("changed.csv"))} genes");
