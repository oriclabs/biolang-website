// Plots: see what a steroid does to 14,981 genes. From Dart.
// https://biolang.dev/docs/tutorials/visualization.html
import 'package:biolang/biolang.dart';

void main() {
  final bl = BioLang.open().session();
  String fixed(Object? x) => (x as num).toStringAsFixed(2);

  // Step 1: read the results for every gene
  final results = bl.readCsv('steroid_results.csv') as BlTable;
  print('genes ${results.length}');

  // Step 2: draw a histogram of the changes
  final changes = results.column('log2fc').cast<double>();
  print('less than doubled or halved ${changes.where((x) => x.abs() < 1).length}');
  final histogram = bl.histogram(changes, {'title': 'Most genes hardly change'});
  bl.saveSvg(histogram, 'histogram.svg');

  // Step 3: draw a volcano plot
  final certain = bl.filterBy(results, 'padj', '<', 0.05);
  final up = bl.filterBy(certain, 'log2fc', '>=', 1) as BlTable;
  final down = bl.filterBy(certain, 'log2fc', '<=', -1) as BlTable;
  print('up ${up.length}, down ${down.length}');
  final volcano = bl.volcano(results, {'p': 'padj', 'title': 'With the steroid, against without'});
  bl.saveSvg(volcano, 'volcano.svg');

  // Step 4: draw a heatmap of the top genes
  final levels = bl.readCsv('steroid_levels.csv') as BlTable;
  final genes = levels.column('gene');
  final samples = levels.columns.skip(1).toList();
  final scores = [
    for (final row in levels.rows) bl.normalize(row.skip(1).toList(), 'zscore') as List,
  ];
  print('${genes[0]} ${scores[0].map(fixed).join(' ')}');
  final heatmap =
      bl.heatmap(scores, {'row_labels': genes, 'col_labels': samples, 'title': 'The top 20 genes'});
  bl.saveSvg(heatmap, 'heatmap.svg');

  // Step 5: look at one gene
  final row = levels.rows[genes.indexOf('PER1')];
  final one = BlTable(['group', 'level'], [
    for (final (i, sample) in samples.indexed) [sample.split('_')[0], row[i + 1]],
  ]);
  for (final group in ['untreated', 'treated']) {
    final values = (bl.filterBy(one, 'group', '==', group) as BlTable).column('level');
    print('PER1 $group: median ${fixed(bl.median(values))}');
  }
  final boxplot = bl.layeredPlot(one, {
    'x': 'group',
    'y': 'level',
    'title': 'PER1',
    'layers': [
      {'geom': 'boxplot'},
      {'geom': 'point'},
    ],
  });
  bl.saveSvg(boxplot, 'boxplot.svg');

  bl.close();
}
