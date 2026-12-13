// RNA-seq: which genes does a steroid switch on or off? From Dart.
// https://biolang.dev/docs/tutorials/rnaseq-de.html
import 'dart:math';

import 'package:biolang/biolang.dart';

void main() {
  final bl = BioLang.open().session();
  String fixed(Object? x, int digits) => (x as num).toStringAsFixed(digits);

  // Step 1: read the counts and the samples
  final all = bl.readTsv('airway_counts.tsv');
  final samples = bl.readTsv('airway_samples.tsv');
  final names = samples.column('sample').cast<String>();
  print('genes ${all.length} samples ${names.length}');

  // Step 2: leave out genes with hardly any reads
  final counts = bl.filterLowCounts(all, 10, 4); // at least 10 reads in at least 4 samples
  print('genes left ${counts.length}');

  // Step 3: how deeply was each sample sequenced?
  final reads = [for (final s in names) counts.column(s).cast<int>()];
  final totals = [for (final sample in reads) sample.reduce((a, b) => a + b)];
  final factors = bl.sizeFactors(counts).cast<double>();
  for (final (i, s) in names.indexed) {
    print('$s ${fixed(totals[i] / 1e6, 1)} million reads, factor ${fixed(factors[i], 3)}');
  }

  // Step 4: make the samples comparable
  final depth = totals.reduce((a, b) => a + b) / totals.length;
  double level(int sample, int gene) =>
      log(reads[sample][gene] / (factors[sample] * depth) * 1e6 + 1) / ln2;
  final genes = counts.column('gene');
  final logs = BlTable(['gene', ...names], [
    for (final (g, gene) in genes.indexed) [gene, for (var i = 0; i < names.length; i++) level(i, g)]
  ]);
  print('${genes[0]} ${fixed(level(0, 0), 2)} ${fixed(level(1, 0), 2)}');

  // Step 5: describe the experiment
  final design = bl.modelMatrix(samples, '~ cell + dex', {
    'rows': 'sample',
    'reference': {'dex': 'untrt'}
  });

  // Step 6: test every gene
  final fit = bl.geneLmFit(logs, design);
  final results = bl.geneLmTest(fit, 'dextrt')['results'] as BlTable;
  final changed = bl.filterBy(results, 'padj', '<', 0.05) as BlTable;
  print('tested ${results.length} changed ${changed.length}');

  // Step 7: up or down, and by how much?
  print('at least doubled ${(bl.filterBy(changed, 'log2fc', '>=', 1) as BlTable).length}');
  print('at least halved ${(bl.filterBy(changed, 'log2fc', '<=', -1) as BlTable).length}');

  // Step 8: look at genes named in the paper
  const known = {
    'DUSP1': 'ENSG00000120129',
    'PER1': 'ENSG00000179094',
    'TSC22D3': 'ENSG00000157514',
    'CRISPLD2': 'ENSG00000103196',
  };
  for (final MapEntry(key: name, value: gene) in known.entries) {
    final r = (bl.filterBy(results, 'gene', '==', gene) as BlTable).toRecords()[0];
    print('$name ${fixed(pow(2, r['log2fc'] as double), 1)} times, adjusted p ${fixed(r['padj'], 5)}');
  }

  // Step 9: save the genes that changed
  bl.writeCsv(changed, 'changed.csv');
  print('saved ${(bl.readCsv('changed.csv') as BlTable).length} genes');

  bl.close();
}
