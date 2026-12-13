// A big FASTQ file: go through it in batches, without loading it, from JavaScript.
// https://biolang.dev/docs/tutorials/streaming.html
import { appendFileSync, writeFileSync } from "node:fs";
import { BioLang } from "biolang";

const bl = await BioLang.create();
const path = "many_reads.fastq";

// Step 1: open the file and take a few reads
const reads = bl.fastq(path);
const few = bl.streamTake(reads, 3); // reads three, as an array of objects
console.log(`first ${few.map((r) => r.id).join(", ")}`);
console.log(`next ${bl.streamTake(reads, 1)[0].id}`);
reads.dispose(); // lets BioLang forget the stream

// Step 2: go through the whole file in batches
// 2000 reads at a time: a batch over 1 MB would stay inside BioLang as a handle.
function* batchesOf(file) {
  const stream = bl.fastq(file);
  try {
    for (;;) {
      const batch = bl.streamTake(stream, 2000);
      if (batch.length === 0) return; // the end of the file
      yield batch;
    }
  } finally {
    stream.dispose(); // also when a loop stops early
  }
}
let batches = 0, count = 0, bases = 0;
for (const batch of batchesOf(path)) {
  batches += 1;
  count += batch.length;
  for (const read of batch) bases += read.length;
}
console.log(`batches ${batches}`);
console.log(`reads ${count} bases ${bases}`);

// Step 3: does anything change along the file?
let number = 0;
for (const batch of batchesOf(path)) {
  number += 1;
  const report = bl.qcReport(batch);
  console.log(`batch ${number} mean quality ${report.mean_quality.toFixed(2)} GC ${(report.gc_mean * 100).toFixed(1)}%`);
}

// Step 4: stop as soon as you have the answer
for (const batch of batchesOf(path)) {
  const rich = batch.find((read) => bl.gcContent(read.seq) >= 0.7);
  if (rich) {
    console.log(`first read with 70% GC ${rich.id}`);
    break;
  }
}

// Step 5: keep the good reads, from file to file
// BioLang runs as WebAssembly here and cannot write files, so Node does.
let passed = 0, short = 0, low = 0;
writeFileSync("good.fastq", "");
for (const batch of batchesOf(path)) {
  const long = batch.filter((r) => r.length >= 60);
  const good = long.filter((r) => bl.meanPhred(r.quality) >= 25);
  short += batch.length - long.length;
  low += long.length - good.length;
  passed += good.length;
  appendFileSync("good.fastq", good.map((r) => `@${r.id}\n${r.seq}\n+\n${r.quality}\n`).join(""));
}
console.log(`kept ${passed} of ${passed + short + low}`);
console.log(`too short ${short} low quality ${low}`);

// Step 6: check the new file
let saved = 0, savedBases = 0, shortest = Infinity;
for (const batch of batchesOf("good.fastq")) {
  for (const read of batch) {
    saved += 1;
    savedBases += read.length;
    shortest = Math.min(shortest, read.length);
  }
}
console.log(`reads ${saved} bases ${savedBases} shortest ${shortest}`);
bl.dispose();
