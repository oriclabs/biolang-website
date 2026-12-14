// Two scores of a tumor, from C#: how many of its repeats changed, and how many mutations it has.
// https://biolang.dev/docs/tutorials/tumor-scores.html
using System.Globalization;
using System.Text.Json.Nodes;
using BioLang;

using var bl = new Session();
string Fixed(JsonNode? x) => ((double)x!).ToString("F1", CultureInfo.InvariantCulture);
void Show(Table burdens)
{
    var mutations = burdens.Column("mutations");
    var burden = burdens.Column("burden");
    for (var i = 0; i < burdens.RowCount; i++)
        Console.WriteLine($"{burdens.Column("sample")[i]} {mutations[i]} {Fixed(burden[i])}");
}

// Step 1: the repeats of the reference
var sites = bl.Microsatellites("tumor_reference.fa");
Console.WriteLine($"{sites.RowCount} repeats");

// Step 2: how long their units are
var units = sites.Column<string>("unit");
for (var n = 1; n <= 4; n++)
    Console.WriteLine($"unit of {n}: {units.Count(unit => unit.Length == n)}");

// Step 3: patient A's tumor beside the same patient's blood
var a = bl.MsiScore("tumor_a.bam", "normal_a.bam", sites);
Console.WriteLine($"patient A: {a["unstable"]} of {a["tested"]} repeats changed, score {Fixed(a["score"])}");

// Step 4: the repeats that became shortest
var chroms = bl.Col(a["sites"], "chrom");
var repeated = bl.Col(a["sites"], "unit");
var before = bl.Col(a["sites"], "normal_length");
var after = bl.Col(a["sites"], "tumor_length");
var shortest = Enumerable.Range(0, chroms.Count).OrderBy(i => (double)after[i]! - (double)before[i]!).Take(3);
foreach (var i in shortest)
    Console.WriteLine($"{chroms[i]} {repeated[i]}: {Fixed(before[i])} to {Fixed(after[i])} bases");

// Step 5: patient B
var b = bl.MsiScore("tumor_b.bam", "normal_b.bam", sites);
Console.WriteLine($"patient B: {b["unstable"]} of {b["tested"]} repeats changed, score {Fixed(b["score"])}");

// Step 6: the mutations found in both tumors
var found = bl.ReadTsv("tumor_mutations.maf");
Console.WriteLine($"{bl.Nrow(found)} mutations");

// Step 7: mutations that change a protein, for each million bases read
var panel = bl.ReadBed("tumor_panel.bed");
Show(bl.MutationBurden(found, panel));

// Step 8: only those with enough reads to be sure
var sure = bl.MutationBurden(found, panel, new JsonObject { ["min_depth"] = 25, ["min_vaf"] = 0.05 });
Show(sure);

// Step 9: the silent ones as well, as some laboratories count
Show(bl.MutationBurden(found, panel, new JsonObject { ["count"] = "coding", ["min_depth"] = 25, ["min_vaf"] = 0.05 }));

// Step 10: both scores together
var perMillion = sure.Column<double>("burden");
foreach (var (name, score, burden) in new[] { ("A", a["score"], perMillion[0]), ("B", b["score"], perMillion[1]) })
    Console.WriteLine($"patient {name}: repeats {((double)score! >= 10 ? "unstable" : "stable")}, mutations {(burden >= 10 ? "many" : "few")}");
