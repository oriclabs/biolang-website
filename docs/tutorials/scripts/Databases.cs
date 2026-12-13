// Databases: one mutation, the one behind sickle cell, in six of them, from C#.
// https://biolang.dev/docs/tutorials/databases.html
using BioLang;

using var bl = new Session();

// Step 1: the gene at NCBI
var found = bl.NcbiSearch("gene", "HBB[sym] AND human[orgn]", 5); // ids
foreach (var item in bl.NcbiSummary(found, "gene"))
    Console.WriteLine($"{item!["uid"]} {item["name"]} {item["maplocation"]} {item["description"]}");

// Step 2: its place in the genome, from Ensembl
var gene = bl.EnsemblSymbol("human", "HBB");
var transcript = (string)gene["canonical_transcript"]!;
var strand = (int)gene["strand"]! == 1 ? "forward" : "reverse";
Console.WriteLine($"{gene["id"]} chromosome {gene["chromosome"]}, {strand} strand");
Console.WriteLine($"main transcript {transcript}");

// Step 3: the bases that code for the protein
var cds = (string)bl.EnsemblSequence(transcript, "cds")["seq"]!;
Console.WriteLine($"{cds.Length} bases {cds[..21]} ... {cds[^3..]}");

// Step 4: translate them, and compare with the protein in UniProt
string Translate(string bases) => bl.Str(bl.Translate(bl.Dna(bases)));
var protein = Translate(cds).TrimEnd('*');
var fasta = bl.UniprotFasta("P68871").Split('\n');
var same = protein == string.Concat(fasta.Skip(1)) ? "yes" : "no"; // without the header line
Console.WriteLine($"{protein.Length} amino acids {protein[..10]} same as UniProt: {same}");

// Step 5: what the protein does
var entry = bl.UniprotEntry("P68871");
Console.WriteLine($"{entry["name"]}, {entry["organism"]}");
Console.WriteLine(entry["function"]);

// Step 6: change one base, A to T, and translate again
var changed = cds[..19] + "T" + cds[20..];
var sickle = Translate(changed);
Console.WriteLine($"codon 7 {cds[18..21]} to {changed[18..21]}");
Console.WriteLine($"amino acid 7 {protein[6]} to {sickle[6]}");

// Step 7: what Ensembl predicts for the same change in the genome
var variant = bl.EnsemblVep("11:g.5227002T>A")[0]!;
foreach (var effect in variant["transcript_consequences"]!.AsArray())
    if ((string)effect!["transcript_id"]! == transcript)
        Console.WriteLine($"{variant["allele_string"]} {string.Join(", ", effect["consequences"]!.AsArray())} {effect["impact"]}");

// Step 8: what UniProt knows about that place
foreach (var feature in bl.UniprotFeatures("P68871"))
    if ((string)feature!["type"]! == "Natural variant" && (string)feature["location"]! == "7..7")
        Console.WriteLine(feature["description"]);

// Step 9: the KEGG pathways the gene is in
foreach (var link in bl.KeggLink("pathway", "hsa:3043"))
{
    var pathway = ((string)link!["target"]!).Replace("path:", "");
    var name = bl.KeggGet(pathway).Split('\n')[1]; // the second line of the entry
    Console.WriteLine($"{pathway} {name.Replace("NAME", "").Trim()}");
}

// Step 10: the structure of the changed protein, and the paper that found the difference
var structure = bl.PdbEntry("2HBS");
Console.WriteLine($"{structure["title"]}, {structure["resolution"]} angstrom");
var paper = bl.NcbiSummary("13369537", "pubmed")[0]!;
Console.WriteLine($"{paper["source"]} {((string)paper["pubdate"]!)[..4]}: {paper["title"]}");
