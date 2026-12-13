// FASTQ quality control: check, trim, filter and save sequencing reads, from C#.
// https://biolang.dev/docs/tutorials/fastq-pipeline.html
using System.Globalization;
using BioLang;

using var bl = new Session();
string Fixed(double x, int digits) => x.ToString("F" + digits, CultureInfo.InvariantCulture);
double MeanQuality(string quality) => (double)bl.MeanPhred(quality)!;

// Step 1: read the file
var table = bl.ReadFastq("reads.fastq");
var ids = table.Column("id").Select(v => (string)v!).ToList();
var seqs = table.Column("seq").Select(v => (string)v!["$dna"]!).ToList();
var qualities = table.Column("quality").Select(v => (string)v!).ToList();
Console.WriteLine($"reads {ids.Count}");
Console.WriteLine($"first {ids[0]} length {seqs[0].Length}");
Console.WriteLine($"starts {seqs[0][..20]}");

// Step 2: the quality letters are scores
var scores = bl.ParseQual(qualities[0])!.AsArray();
Console.WriteLine($"letters {qualities[0][..10]}");
Console.WriteLine($"scores {string.Join(" ", scores.Take(10))}");

// Step 3: what a score means
foreach (var q in new[] { 10, 20, 30 })
    Console.WriteLine($"Q{q} chance of error {Fixed(Math.Pow(10, -q / 10.0), 4)}");

// Step 4: the mean quality of each read
var means = qualities.Select(MeanQuality).ToList();
for (var i = 0; i < 5; i++) Console.WriteLine($"{ids[i]} mean quality {Fixed(means[i], 2)}");

// Step 5: how many reads are good
Console.WriteLine($"below 20: {means.Count(m => m < 20)}");
Console.WriteLine($"20 to 30: {means.Count(m => m >= 20 && m < 30)}");
Console.WriteLine($"30 or more: {means.Count(m => m >= 30)}");

// Step 6: trim the bad end of each read
var trimmed = qualities.Select(q => (string)bl.TrimQuality(q, 20)!).ToList(); // the quality that is left
var cut = qualities.Zip(trimmed, (q, left) => q.Length - left.Length).ToList();
Console.WriteLine($"read005 {qualities[4].Length} bases, {trimmed[4].Length} after trimming");
Console.WriteLine($"reads trimmed {cut.Count(n => n > 0)}");
Console.WriteLine($"bases removed {cut.Sum()}");

// Step 7: keep the reads that are long and good enough
var kept = Enumerable.Range(0, ids.Count)
    .Where(i => trimmed[i].Length >= 50 && MeanQuality(trimmed[i]) >= 25)
    .Select(i => (Id: ids[i], Seq: seqs[i][..trimmed[i].Length], Quality: trimmed[i]))
    .ToList();
Console.WriteLine($"kept {kept.Count} of {ids.Count}");

// Step 8: before and after
void Report(string name, List<string> all)
{
    var bases = all.Sum(q => q.Length);
    var total = all.Sum(q => MeanQuality(q) * q.Length);
    Console.WriteLine($"{name} reads {all.Count} bases {bases} mean quality {Fixed(total / bases, 2)}");
}
Report("before", qualities);
Report("after", kept.Select(r => r.Quality).ToList());
var gc = kept.Average(r => bl.GcContent(new Dna(r.Seq)));
Console.WriteLine($"GC content {Fixed(gc * 100, 2)}%");

// Step 9: save the clean reads
var clean = Wire.Columns(
    ("id", kept.Select(r => r.Id).ToArray()),
    ("seq", kept.Select(r => r.Seq).ToArray()),
    ("quality", kept.Select(r => r.Quality).ToArray()));
bl.WriteFastq(clean, "clean.fastq");
Console.WriteLine($"saved {bl.ReadFastq("clean.fastq").RowCount} reads");
