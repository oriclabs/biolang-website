// Plots: see what a steroid does to 14,981 genes. From C#.
// https://biolang.dev/docs/tutorials/visualization.html
using System.Globalization;
using System.Text.Json.Nodes;
using BioLang;

using var bl = new Session();
string Fixed(double x) => x.ToString("F2", CultureInfo.InvariantCulture);
string[] Texts(JsonArray list) => list.Select(x => (string)x!).ToArray();

// Step 1: read the results for every gene
var results = bl.ReadCsv("steroid_results.csv");
Console.WriteLine($"genes {bl.Nrow(results)}");

// Step 2: draw a histogram of the changes
var changes = bl.Col(results, "log2fc");
Console.WriteLine($"less than doubled or halved {changes.Count(x => Math.Abs((double)x!) < 1)}");
var histogram = bl.Histogram(changes, new JsonObject { ["title"] = "Most genes hardly change" });
bl.SaveSvg(histogram, "histogram.svg");

// Step 3: draw a volcano plot
var certain = bl.FilterBy(results, "padj", "<", 0.05);
var up = bl.FilterBy(certain, "log2fc", ">=", 1);
var down = bl.FilterBy(certain, "log2fc", "<=", -1);
Console.WriteLine($"up {bl.Nrow(up)}, down {bl.Nrow(down)}");
var volcano = bl.Volcano(results,
    new JsonObject { ["p"] = "padj", ["title"] = "With the steroid, against without" });
bl.SaveSvg(volcano, "volcano.svg");

// Step 4: draw a heatmap of the top genes
var levels = bl.ReadCsv("steroid_levels.csv");
var genes = Texts(bl.Col(levels, "gene"));
var samples = Texts(bl.Columns(levels)).Skip(1).ToArray();
var columns = samples.Select(s => bl.Col(levels, s)).ToArray();
var scores = genes.Select((_, i) =>
    bl.Normalize(Wire.From(columns.Select(c => (double)c[i]!)), "zscore").Select(z => (double)z!).ToArray()).ToArray();
Console.WriteLine($"{genes[0]} {string.Join(" ", scores[0].Select(Fixed))}");
var heatmap = bl.Heatmap(Wire.From(scores), new JsonObject
{
    ["row_labels"] = Wire.From(genes), ["col_labels"] = Wire.From(samples), ["title"] = "The top 20 genes",
});
bl.SaveSvg(heatmap, "heatmap.svg");

// Step 5: look at one gene
var row = Array.IndexOf(genes, "PER1");
var one = Wire.Columns(
    ("group", samples.Select(s => s.Split('_')[0]).ToArray()),
    ("level", columns.Select(c => (double)c[row]!).ToArray()));
foreach (var group in new[] { "untreated", "treated" })
{
    var values = bl.Col(bl.FilterBy(one, "group", "==", group), "level");
    Console.WriteLine($"PER1 {group}: median {Fixed(bl.Median(values))}");
}
var boxplot = bl.LayeredPlot(one, new JsonObject
{
    ["x"] = "group", ["y"] = "level", ["title"] = "PER1",
    ["layers"] = new JsonArray(new JsonObject { ["geom"] = "boxplot" }, new JsonObject { ["geom"] = "point" }),
});
bl.SaveSvg(boxplot, "boxplot.svg");
