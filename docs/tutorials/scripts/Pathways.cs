// Enrichment: which pathways does a steroid turn down? From C#.
// https://biolang.dev/docs/tutorials/enrichment.html
using System.Globalization;
using System.Text.Json.Nodes;
using BioLang;

using var bl = new Session();
string Fixed(double x, int digits) => x.ToString("F" + digits, CultureInfo.InvariantCulture);
string[] Texts(JsonNode? list) => list!.AsArray().Select(x => (string)x!).ToArray();

// Step 1: read the results for every gene
var results = bl.ReadCsv("steroid_results.csv");
Console.WriteLine($"genes measured {bl.Nrow(results)}");

// Step 2: take the genes that were turned down
var down = bl.FilterBy(bl.FilterBy(results, "padj", "<", 0.05), "log2fc", "<=", -1);
Console.WriteLine($"turned down {bl.Nrow(down)}");

// Step 3: read the pathways
var pathways = bl.ReadGmt("reactome.gmt")!["$map"]!.AsObject() // name -> its genes
    .ToDictionary(p => p.Key, p => Texts(p.Value));
Console.WriteLine($"pathways {pathways.Count}");

// Step 4: keep only what could have been found
var known = pathways.Values.SelectMany(genes => genes).ToHashSet();
var background = Texts(bl.Col(results, "gene")).Where(known.Contains).ToHashSet();
var hits = Texts(bl.Col(down, "gene")).Where(background.Contains).ToHashSet();
var sets = pathways
    .Select(p => (Name: p.Key, Genes: p.Value.Where(background.Contains).ToArray()))
    .Where(s => s.Genes.Length is >= 10 and <= 500)
    .ToDictionary(s => s.Name, s => s.Genes);
Console.WriteLine($"genes in a pathway {background.Count}, turned down {hits.Count}");
Console.WriteLine($"pathways to test {sets.Count}");

// Step 5: look at one pathway
var one = sets["Interleukin-4 and Interleukin-13 signaling"];
var found = one.Count(hits.Contains);
var chance = (double)one.Length * hits.Count / background.Count;
Console.WriteLine($"found {found} of {one.Length}, by chance {Fixed(chance, 1)}");

// Step 6: could that be luck?
var p = 1 - bl.Phyper(found - 1, one.Length, background.Count - one.Length, hits.Count);
Console.WriteLine($"p {Fixed(p, 7)}");

// Step 7: test every pathway
var enriched = bl.Enrich(Wire.From(hits), Wire.From(sets), background.Count);
var significant = bl.FilterBy(enriched, "fdr", "<", 0.05);
Console.WriteLine($"significant {bl.Nrow(significant)}");

// Step 8: read the top of the list
var terms = Texts(bl.Col(enriched, "term"));
var overlaps = bl.Col(enriched, "overlap");
var adjusted = bl.Col(enriched, "fdr");
for (var i = 0; i < 5; i++)
    Console.WriteLine($"{terms[i]}: {overlaps[i]} of {sets[terms[i]].Length}, adjusted p {Fixed((double)adjusted[i]!, 6)}");

// Step 9: save the pathways
bl.WriteCsv(significant, "pathways.csv");
Console.WriteLine($"saved {bl.Nrow(bl.ReadCsv("pathways.csv"))} pathways");
