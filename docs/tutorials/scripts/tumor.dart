// Two scores of a tumor, from Dart: how many of its repeats changed, and how many mutations it has.
// https://biolang.dev/docs/tutorials/tumor-scores.html
import 'package:biolang/biolang.dart';

void main() {
  final bl = BioLang.open().session();
  String fixed(Object? x) => (x as num).toStringAsFixed(1);
  void show(BlTable burdens) {
    for (final r in burdens.toRecords()) {
      print('${r['sample']} ${r['mutations']} ${fixed(r['burden'])}');
    }
  }

  // Step 1: the repeats of the reference
  final sites = bl.microsatellites('tumor_reference.fa');
  print('${sites.length} repeats');

  // Step 2: how long their units are
  for (var n = 1; n <= 4; n++) {
    print('unit of $n: ${sites.column('unit').where((unit) => (unit as String).length == n).length}');
  }

  // Step 3: patient A's tumor beside the same patient's blood
  final a = bl.msiScore('tumor_a.bam', 'normal_a.bam', sites);
  print('patient A: ${a['unstable']} of ${a['tested']} repeats changed, score ${fixed(a['score'])}');

  // Step 4: the repeats that became shortest
  double change(Map<String, Object?> s) => (s['tumor_length'] as double) - (s['normal_length'] as double);
  final rows = (a['sites'] as BlTable).toRecords()..sort((x, y) => change(x).compareTo(change(y)));
  for (final s in rows.take(3)) {
    print('${s['chrom']} ${s['unit']}: ${fixed(s['normal_length'])} to ${fixed(s['tumor_length'])} bases');
  }

  // Step 5: patient B
  final b = bl.msiScore('tumor_b.bam', 'normal_b.bam', sites);
  print('patient B: ${b['unstable']} of ${b['tested']} repeats changed, score ${fixed(b['score'])}');

  // Step 6: the mutations found in both tumors
  final mutations = bl.readTsv('tumor_mutations.maf');
  print('${bl.nrow(mutations)} mutations');

  // Step 7: mutations that change a protein, for each million bases read
  final panel = bl.readBed('tumor_panel.bed');
  show(bl.mutationBurden(mutations, panel));

  // Step 8: only those with enough reads to be sure
  final sure = bl.mutationBurden(mutations, panel, {'min_depth': 25, 'min_vaf': 0.05});
  show(sure);

  // Step 9: the silent ones as well, as some laboratories count
  show(bl.mutationBurden(mutations, panel, {'count': 'coding', 'min_depth': 25, 'min_vaf': 0.05}));

  // Step 10: both scores together
  final burden = sure.column('burden');
  for (final (name, score, perMillion) in [('A', a['score'], burden[0]), ('B', b['score'], burden[1])]) {
    final repeats = (score as num) >= 10 ? 'unstable' : 'stable';
    print('patient $name: repeats $repeats, mutations ${(perMillion as num) >= 10 ? 'many' : 'few'}');
  }

  bl.close();
}
