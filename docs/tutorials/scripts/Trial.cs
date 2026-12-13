// Statistics: describe, compare, correlate and correct for many tests, from C#.
// https://biolang.dev/docs/tutorials/statistics.html
using System.Globalization;
using System.Text.Json.Nodes;
using BioLang;

using var bl = new Session();
string Fixed(JsonNode? x, int digits) => ((double)x!).ToString("F" + digits, CultureInfo.InvariantCulture);

// Step 1: read the file
var trial = bl.ReadCsv("trial.csv");
JsonNode? InGroup(string name) => bl.FilterBy(trial, "group", "==", name);
Console.WriteLine($"patients {bl.Nrow(trial)}");
Console.WriteLine(string.Join(" ", new[] { "placebo", "low", "high" }.Select(name => $"{name} {bl.Nrow(InGroup(name))}")));

// Step 2: describe one column
var after = bl.Col(trial, "after");
Console.WriteLine($"mean {Fixed(bl.Mean(after), 2)} median {Fixed(bl.Median(after), 2)}");
Console.WriteLine($"standard deviation {Fixed(bl.Stdev(after), 2)}");
Console.WriteLine($"middle half {Fixed(bl.Quantile(after, 0.25), 2)} to {Fixed(bl.Quantile(after, 0.75), 2)}");

// Step 3: compare two groups
var placebo = bl.Col(InGroup("placebo"), "after");
var high = bl.Col(InGroup("high"), "after");
var t = bl.Ttest(high, placebo); // Welch's t-test
Console.WriteLine($"placebo mean {Fixed(bl.Mean(placebo), 2)} high mean {Fixed(bl.Mean(high), 2)}");
Console.WriteLine($"difference {Fixed(t["mean_diff"], 2)} p {Fixed(t["p_value"], 4)}");
Console.WriteLine($"95% interval {Fixed(t["confidence_lower"], 2)} to {Fixed(t["confidence_upper"], 2)}");

// Step 4: the same question, by rank
var ranks = bl.Wilcoxon(high, placebo);
Console.WriteLine($"U {Fixed(ranks["u_group_a"], 0)} p {Fixed(ranks["p_value"], 4)}");

// Step 5: before and after, in the same patients
var before = bl.Col(InGroup("high"), "before");
var change = bl.TtestPaired(high, before);
Console.WriteLine($"mean change {Fixed(change["mean_diff"], 2)} p {Fixed(change["p_value"], 4)}");

// Step 6: three groups at once
var low = bl.Col(InGroup("low"), "after");
var anova = bl.Anova(new JsonArray(placebo, low, high));
Console.WriteLine($"F {Fixed(anova["f_statistic"], 2)} p {Fixed(anova["p_value"], 4)}");

// Step 7: do two measurements go together?
var marker = bl.Col(trial, "marker");
Console.WriteLine($"Pearson {Fixed(bl.Cor(after, marker), 3)}");
Console.WriteLine($"Spearman {Fixed(bl.Spearman(after, marker)["coefficient"], 3)}");

// Step 8: fit a line
var line = bl.Lm(bl.Col(trial, "dose"), after);
double start = (double)line["intercept"]!, slope = (double)line["slope"]!;
Console.WriteLine($"start {Fixed(start, 2)} per mg {Fixed(slope, 3)}");
Console.WriteLine($"R squared {Fixed(line["r_squared"], 3)}");
Console.WriteLine($"at 15 mg {Fixed(start + 15 * slope, 2)}");

// Step 9: many tests
var pvalues = new[] { 0.001, 0.012, 0.028, 0.045, 0.2 }; // one for each of five genes
var adjusted = bl.PAdjust(new JsonArray(pvalues.Select(p => (JsonNode)p).ToArray()), "BH").Select(p => (double)p!).ToList();
Console.WriteLine($"adjusted {string.Join(" ", adjusted.Select(p => Fixed(p, 3)))}");
Console.WriteLine($"below 0.05: {pvalues.Count(p => p < 0.05)} before, {adjusted.Count(p => p < 0.05)} after");
