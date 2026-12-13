// FASTQ quality control: check, trim, filter and save sequencing reads, from Dart.
// https://biolang.dev/docs/tutorials/fastq-pipeline.html
import 'dart:math';

import 'package:biolang/biolang.dart';

void main() {
  final bl = BioLang.open().session();
  double meanQuality(Object? quality) => (bl.meanPhred(quality) as num).toDouble();

  // Step 1: read the file
  final reads = bl.readFastq('reads.fastq').toRecords(); // one map per read
  final first = reads[0];
  print('reads ${reads.length}');
  print('first ${first['id']} length ${first['length']}');
  print('starts ${'${first['seq']}'.substring(0, 20)}');

  // Step 2: the quality letters are scores
  final scores = bl.parseQual(first['quality']) as List;
  print('letters ${(first['quality'] as String).substring(0, 10)}');
  print('scores ${scores.take(10).join(' ')}');

  // Step 3: what a score means
  for (final q in [10, 20, 30]) {
    print('Q$q chance of error ${pow(10, -q / 10).toStringAsFixed(4)}');
  }

  // Step 4: the mean quality of each read
  final means = [for (final r in reads) meanQuality(r['quality'])];
  for (var i = 0; i < 5; i++) {
    print('${reads[i]['id']} mean quality ${means[i].toStringAsFixed(2)}');
  }

  // Step 5: how many reads are good
  print('below 20: ${means.where((m) => m < 20).length}');
  print('20 to 30: ${means.where((m) => m >= 20 && m < 30).length}');
  print('30 or more: ${means.where((m) => m >= 30).length}');

  // Step 6: trim the bad end of each read
  final qualities = [for (final r in reads) r['quality'] as String];
  final trimmed = [for (final q in qualities) bl.trimQuality(q, 20) as String]; // the quality that is left
  final cut = [for (var i = 0; i < reads.length; i++) qualities[i].length - trimmed[i].length];
  print('read005 ${qualities[4].length} bases, ${trimmed[4].length} after trimming');
  print('reads trimmed ${cut.where((n) => n > 0).length}');
  print('bases removed ${cut.reduce((a, b) => a + b)}');

  // Step 7: keep the reads that are long and good enough
  final kept = [
    for (var i = 0; i < reads.length; i++)
      if (trimmed[i].length >= 50 && meanQuality(trimmed[i]) >= 25)
        [reads[i]['id'], '${reads[i]['seq']}'.substring(0, trimmed[i].length), trimmed[i]]
  ];
  print('kept ${kept.length} of ${reads.length}');

  // Step 8: before and after
  void report(String name, List<String> all) {
    var bases = 0;
    var total = 0.0;
    for (final q in all) {
      bases += q.length;
      total += meanQuality(q) * q.length;
    }
    print('$name reads ${all.length} bases $bases mean quality ${(total / bases).toStringAsFixed(2)}');
  }

  report('before', qualities);
  report('after', [for (final r in kept) r[2] as String]);
  final gc = [for (final r in kept) bl.gcContent(Dna(r[1] as String))];
  print('GC content ${((bl.mean(gc) as num) * 100).toStringAsFixed(2)}%');

  // Step 9: save the clean reads
  bl.writeFastq(BlTable(['id', 'seq', 'quality'], kept), 'clean.fastq');
  print('saved ${bl.readFastq('clean.fastq').length} reads');

  bl.close();
}
