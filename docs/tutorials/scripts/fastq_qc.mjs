// FASTQ quality control: check, trim, filter and save sequencing reads, from JavaScript.
// https://biolang.dev/docs/tutorials/fastq-pipeline.html
import { readFileSync, writeFileSync } from "node:fs";
import { BioLang } from "biolang";

const bl = await BioLang.create();
const sum = (numbers) => numbers.reduce((a, b) => a + b, 0);

// Step 1: read the file
const reads = bl.readFastq("reads.fastq").toRows(); // one object per read
const first = reads[0];
console.log(`reads ${reads.length}`);
console.log(`first ${first.id} length ${first.length}`);
console.log(`starts ${String(first.seq).slice(0, 20)}`);

// Step 2: the quality letters are scores
const scores = Array.from(first.quality, (letter) => letter.charCodeAt(0) - 33);
console.log(`letters ${first.quality.slice(0, 10)}`);
console.log(`scores ${scores.slice(0, 10).join(" ")}`);

// Step 3: what a score means
for (const q of [10, 20, 30]) {
  console.log(`Q${q} chance of error ${(10 ** (-q / 10)).toFixed(4)}`);
}

// Step 4: the mean quality of each read
const means = reads.map((r) => bl.meanPhred(r.quality));
for (let i = 0; i < 5; i++) console.log(`${reads[i].id} mean quality ${means[i].toFixed(2)}`);

// Step 5: how many reads are good
console.log(`below 20: ${means.filter((m) => m < 20).length}`);
console.log(`20 to 30: ${means.filter((m) => m >= 20 && m < 30).length}`);
console.log(`30 or more: ${means.filter((m) => m >= 30).length}`);

// Step 6: trim the bad end of each read
const trimmed = reads.map((r) => bl.trimQuality(r.quality, 20)); // the quality that is left
const cut = reads.map((r, i) => r.length - trimmed[i].length);
console.log(`read005 ${reads[4].length} bases, ${trimmed[4].length} after trimming`);
console.log(`reads trimmed ${cut.filter((n) => n > 0).length}`);
console.log(`bases removed ${sum(cut)}`);

// Step 7: keep the reads that are long and good enough
const kept = reads
  .map((r, i) => ({ id: r.id, seq: String(r.seq).slice(0, trimmed[i].length), quality: trimmed[i] }))
  .filter((r) => r.quality.length >= 50 && bl.meanPhred(r.quality) >= 25);
console.log(`kept ${kept.length} of ${reads.length}`);

// Step 8: before and after
function report(name, qualities) {
  const bases = sum(qualities.map((q) => q.length));
  const total = sum(qualities.map((q) => bl.meanPhred(q) * q.length));
  console.log(`${name} reads ${qualities.length} bases ${bases} mean quality ${(total / bases).toFixed(2)}`);
}
report("before", reads.map((r) => r.quality));
report("after", kept.map((r) => r.quality));
const gc = bl.mean(kept.map((r) => bl.gcContent(bl.dna(r.seq))));
console.log(`GC content ${(gc * 100).toFixed(2)}%`);

// Step 9: save the clean reads
// BioLang runs as WebAssembly here and cannot write files, so Node does.
const text = kept.map((r) => `@${r.id}\n${r.seq}\n+\n${r.quality}\n`).join("");
writeFileSync("clean.fastq", text);
const saved = readFileSync("clean.fastq", "utf8");
console.log(`saved ${bl.fastqStats(saved).n_reads} reads`);
bl.dispose();
