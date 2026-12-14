// A big FASTQ file: go through it in batches, without loading it, from C#.
// https://biolang.dev/docs/tutorials/streaming.html
using System.Globalization;
using System.Text.Json.Nodes;
using BioLang;

using var bl = new Session();
const string path = "many_reads.fastq";
string Fixed(JsonNode? x, int digits) => ((double)x!).ToString("F" + digits, CultureInfo.InvariantCulture);

// The file's reads, so many at a time.
IEnumerable<JsonArray> BatchesOf(int size)
{
    var stream = bl.Fastq(path);
    while (bl.StreamTake(stream, size) is { Count: > 0 } batch) yield return batch; // empty at the end
}

// Step 1: open the file and take a few reads
var reads = bl.Fastq(path);          // opens the file, reads nothing yet
var few = bl.StreamTake(reads, 3);   // reads three
Console.WriteLine($"first {string.Join(", ", few.Select(r => r!["id"]))}");
Console.WriteLine($"next {bl.StreamTake(reads, 1)[0]!["id"]}");

// Step 2: go through the whole file in batches
long batches = 0, count = 0, bases = 0;
foreach (var batch in BatchesOf(2000))
{
    batches++;
    count += batch.Count;
    bases += batch.Sum(r => (long)r!["length"]!);
}
Console.WriteLine($"batches {batches}");
Console.WriteLine($"reads {count} bases {bases}");

// Step 3: does anything change along the file?
var number = 0;
foreach (var batch in BatchesOf(2000))
{
    var report = bl.QcReport(batch);
    var gc = (double)report["gc_mean"]! * 100;
    Console.WriteLine($"batch {++number} mean quality {Fixed(report["mean_quality"], 2)} GC {Fixed(gc, 1)}%");
}

// Step 4: stop as soon as you have the answer
var rich = BatchesOf(1000).SelectMany(batch => batch).First(r => bl.GcContent(r!["seq"]) >= 0.7);
Console.WriteLine($"first read with 70% GC {rich!["id"]}");

// Step 5: keep the good reads, from file to file
var limits = new JsonObject { ["min_len"] = 60, ["min_quality"] = 25 };
var result = bl.FilterReads(path, "good.fastq", limits);
Console.WriteLine($"kept {result["passed"]} of {result["total"]}");
Console.WriteLine($"too short {result["too_short"]} low quality {result["low_quality"]}");

// Step 6: check the new file
var stats = bl.FastqStats("good.fastq");
Console.WriteLine($"reads {stats["n_reads"]} bases {stats["total_bases"]} shortest {stats["min_length"]}");
