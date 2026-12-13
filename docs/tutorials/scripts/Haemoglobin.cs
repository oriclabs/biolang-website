// Proteins: haemoglobin, and the one change behind sickle cell, from C#.
// https://biolang.dev/docs/tutorials/protein-analysis.html
using System.Globalization;
using System.Text.Json.Nodes;
using BioLang;

using var bl = new Session();
string Fixed(JsonNode? x, int digits) => ((double)x!).ToString("F" + digits, CultureInfo.InvariantCulture);

// Step 1: read the proteins
var proteins = bl.ReadFasta("haemoglobin.fasta");
var names = bl.Col(proteins, "id").Select(id => ((string)id!).Split('|')[2]).ToArray(); // sp|P68871|HBB_HUMAN
var seqs = bl.Col(proteins, "seq");
var (alpha, beta, mouse) = (seqs[0], seqs[1], seqs[2]);
for (var i = 0; i < names.Length; i++)
    Console.WriteLine($"{names[i]} {bl.SeqLen(seqs[i])} amino acids");

// Step 2: what is it made of?
var letters = bl.Frequencies(bl.Chars(beta));
Console.WriteLine($"leucine {letters["L"]} histidine {letters["H"]} cysteine {letters["C"]}");

// Step 3: weight and charge
var properties = seqs.Select(seq => bl.ProteinProperties(seq)).ToArray();
for (var i = 0; i < names.Length; i++)
{
    var weight = (double)properties[i]["molecular_weight"]! / 1000;
    Console.WriteLine($"{names[i]} {Fixed(weight, 1)} kDa, isoelectric point {Fixed(properties[i]["isoelectric_point"], 2)}");
}

// Step 4: find a letter
var places = bl.FindMotif(beta, "C"); // counted from 0
Console.WriteLine($"cysteines at {string.Join(", ", places.Select(p => (int)p! + 1))}");

// Step 5: make the sickle cell change
var healthy = (string)beta!["$protein"]!;
var sickle = healthy[..6] + "V" + healthy[7..];
Console.WriteLine($"healthy {healthy[..10]}");
Console.WriteLine($"sickle  {sickle[..10]}");

// Step 6: what does the change do?
var blosum = bl.ScoreMatrix("blosum62");
Console.WriteLine($"score E to V {bl.SubstitutionScore(blosum, "E", "V")}, E to D {bl.SubstitutionScore(blosum, "E", "D")}");
var changed = bl.ProteinProperties(Wire.Protein(sickle));
Console.WriteLine($"charge {Fixed(properties[1]["charge"], 2)} to {Fixed(changed["charge"], 2)}");
Console.WriteLine($"hydropathy {Fixed(properties[1]["gravy"], 3)} to {Fixed(changed["gravy"], 3)}");

// Step 7: align the two chains
var both = bl.Align(alpha, beta, "global", 0, 0, -1, -10, "blosum62");
Console.WriteLine($"alpha and beta score {both["score"]}");

// Step 8: compare with the mouse
var species = bl.Align(beta, mouse, "global", 0, 0, -1, -10, "blosum62");
var pairs = ((string)species["aligned1"]!).Zip((string)species["aligned2"]!).ToArray();
var differences = pairs.Select((p, i) => (p.First, Place: i + 1, p.Second)).Where(p => p.First != p.Second)
    .Select(p => $"{p.First}{p.Place}{p.Second}").ToArray();
Console.WriteLine($"human and mouse score {species["score"]}, same {pairs.Length - differences.Length} of {pairs.Length}");
Console.WriteLine($"first differences {string.Join(" ", differences.Take(5))}");

// Step 9: save a table
var table = Wire.Columns(("name", names), ("weight", properties.Select(p => (double)p["molecular_weight"]!).ToArray()));
bl.WriteCsv(table, "proteins.csv");
Console.WriteLine($"saved {bl.Nrow(bl.ReadCsv("proteins.csv"))} rows");
