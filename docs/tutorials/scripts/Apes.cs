// Comparing species: which ape is our closest relative? From C#.
// https://biolang.dev/docs/tutorials/multispecies.html
using System.Globalization;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using BioLang;

using var bl = new Session();
string Fixed(double x, int digits) => x.ToString("F" + digits, CultureInfo.InvariantCulture);

// Step 1: read the same gene of six species
var genes = bl.ReadFasta("primate_cytb.fa");
var names = bl.Col(genes, "id");
var seqs = bl.Col(genes, "seq");
var bases = bl.SeqLen(seqs[0]);
Console.WriteLine($"species {names.Count}, bases {bases}");

// Step 2: compare each gene with the human one
for (var i = 1; i < names.Count; i++)
{
    var differences = bl.HammingDistance(seqs[0], seqs[i]);
    var same = 100 * (1 - (double)differences / bases);
    Console.WriteLine($"{names[i]} {differences} differences, {Fixed(same, 1)}% the same");
}

// Step 3: translate the genes
var proteins = seqs.Select(seq => bl.Translate(seq, new JsonObject { ["table"] = 2 })).ToArray();
Console.WriteLine($"mitochondrial code {bl.SeqLen(proteins[0])} letters, standard code {bl.SeqLen(bl.Translate(seqs[0]))}");

// Step 4: compare the proteins
var counts = Enumerable.Range(1, names.Count - 1).Select(i => $"{names[i]} {bl.HammingDistance(proteins[0], proteins[i])}");
Console.WriteLine(string.Join(", ", counts));

// Step 5: measure every pair
var distances = bl.DistanceMatrix(bl.ReadAlignment("primate_cytb.fa"));
Console.WriteLine($"chimpanzee to gorilla {Fixed((double)bl.MatrixAt(distances, 1, 2)!, 4)}");

// Step 6: build the tree
var joined = bl.TreeReroot(bl.NeighborJoining(distances), "macaque");
var tree = bl.ToNewick(bl.TreeLadderize(joined));
Console.WriteLine(Regex.Replace(tree, ":[0-9.]+", ""));

// Step 7: draw the tree
var picture = bl.PhyloTree(tree, new JsonObject { ["title"] = "Cytochrome b of six primates" });
bl.SaveSvg(picture, "tree.svg");
