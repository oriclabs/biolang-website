// A big FASTQ file: go through it in batches, without loading it, from Dart.
// https://biolang.dev/docs/tutorials/streaming.html
import 'package:biolang/biolang.dart';

const path = 'many_reads.fastq';

void main() {
  final bl = BioLang.open().session();

  // The file's reads, [size] at a time.
  Iterable<List<Map>> batchesOf(int size) sync* {
    final reads = bl.fastq(path);
    while (true) {
      final batch = bl.streamTake(reads, size).cast<Map>();
      if (batch.isEmpty) return; // the end of the file
      yield batch;
    }
  }

  // Step 1: open the file and take a few reads
  final reads = bl.fastq(path); // opens the file, reads nothing yet
  final few = bl.streamTake(reads, 3).cast<Map>(); // reads three, as maps
  print('first ${few.map((r) => r['id']).join(', ')}');
  print('next ${(bl.streamTake(reads, 1).first as Map)['id']}');

  // Step 2: go through the whole file in batches
  var batches = 0, count = 0, bases = 0;
  for (final batch in batchesOf(2000)) {
    batches++;
    count += batch.length;
    for (final read in batch) {
      bases += read['length'] as int;
    }
  }
  print('batches $batches');
  print('reads $count bases $bases');

  // Step 3: does anything change along the file?
  var number = 0;
  for (final batch in batchesOf(2000)) {
    number++;
    final report = bl.qcReport(batch);
    final quality = (report['mean_quality'] as num).toStringAsFixed(2);
    final gc = ((report['gc_mean'] as num) * 100).toStringAsFixed(1);
    print('batch $number mean quality $quality GC $gc%');
  }

  // Step 4: stop as soon as you have the answer
  for (final batch in batchesOf(1000)) {
    final rich = batch.where((read) => bl.gcContent(read['seq']) >= 0.7);
    if (rich.isNotEmpty) {
      print('first read with 70% GC ${rich.first['id']}');
      break;
    }
  }

  // Step 5: keep the good reads, from file to file
  final result = bl.filterReads(path, 'good.fastq', {'min_len': 60, 'min_quality': 25});
  print('kept ${result['passed']} of ${result['total']}');
  print('too short ${result['too_short']} low quality ${result['low_quality']}');

  // Step 6: check the new file
  final stats = bl.fastqStats('good.fastq');
  print('reads ${stats['n_reads']} bases ${stats['total_bases']} shortest ${stats['min_length']}');

  bl.close();
}
