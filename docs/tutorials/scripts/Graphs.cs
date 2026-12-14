// Knowledge graphs: the proteins around p53, as a network, from C#.
// https://biolang.dev/docs/tutorials/knowledge-graphs.html
using System.Text.Json.Nodes;
using BioLang;

using var bl = new Session();
string[] Texts(JsonNode? list) => list!.AsArray().Select(x => (string)x!).ToArray();

JsonObject Build(JsonNode? rows)
{
    var (a, b, scores) = (Texts(bl.Col(rows, "protein_a")), Texts(bl.Col(rows, "protein_b")), bl.Col(rows, "score"));
    var graph = bl.Graph();
    for (var i = 0; i < a.Length; i++)
        graph = bl.AddEdge(graph, a[i], b[i], new JsonObject { ["score"] = (double)scores[i]! });
    return graph;
}

void Show(JsonNode? graph)
{
    var parts = bl.ConnectedComponents(graph)!.AsArray()
        .Select(part => string.Join(" ", Texts(part).Order(StringComparer.Ordinal)));
    foreach (var line in parts.Order(StringComparer.Ordinal)) Console.WriteLine(line);
}

// Step 1: which proteins touch each other
var interactions = bl.ReadTsv("p53_interactions.tsv");
Console.WriteLine($"{bl.Nrow(interactions)} interactions");

// Step 2: a graph of the surest ones
var g = Build(bl.FilterBy(interactions, "score", ">=", 0.95));
Console.WriteLine($"{bl.NodeCount(g)} proteins, {bl.EdgeCount(g)} interactions");

// Step 3: the neighbours of p53
Console.WriteLine($"TP53 touches {string.Join(", ", Texts(bl.Neighbors(g, "TP53")))}");
Console.WriteLine($"and BAX: {(bl.HasEdge(g, "TP53", "BAX") ? "yes" : "no")}");

// Step 4: the best connected
var degrees = Texts(bl.Nodes(g)).Order(StringComparer.Ordinal).Select(name => (Name: name, Degree: bl.Degree(g, name)));
foreach (var (name, degree) in degrees.OrderByDescending(d => d.Degree).Take(3)) Console.WriteLine($"{name} {degree}");

// Step 5: a way through the network
Console.WriteLine(string.Join(" - ", Texts(bl.ShortestPath(g, "RB1", "BAX"))));

// Step 6: the parts it is made of
Show(g);

// Step 7: the same with the less sure ones
Show(Build(interactions));

// Step 8: without p53
Show(bl.RemoveNode(g, "TP53"));

// Step 9: one part by itself
var repair = bl.Subgraph(g, new JsonArray("BRCA1", "BRCA2", "PALB2", "RAD51"));
Console.WriteLine($"{bl.NodeCount(repair)} proteins, {bl.EdgeCount(repair)} interactions");

// Step 10: who controls whom
var controls = bl.Graph(true); // with a direction
foreach (var (a, b) in new[] { ("TP53", "MDM2"), ("MDM2", "TP53"), ("TP53", "CDKN1A"), ("CDKN1A", "CDK2"),
                               ("CDK2", "RB1"), ("RB1", "E2F1"), ("E2F1", "CCNE1"), ("CCNE1", "CDK2") })
    controls = bl.AddEdge(controls, a, b);
Console.WriteLine(string.Join(" > ", Texts(bl.ShortestPath(controls, "TP53", "CCNE1"))));
var back = bl.ShortestPath(controls, "CCNE1", "TP53");
Console.WriteLine($"back: {(back is null ? "no way" : string.Join(" > ", Texts(back)))}");
