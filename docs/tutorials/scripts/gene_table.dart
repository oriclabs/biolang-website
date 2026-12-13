// Working with tables: choose, filter, sort, group, join and save, from Dart.
// https://biolang.dev/docs/tutorials/tables.html
import 'package:biolang/biolang.dart';

void main() {
  final bl = BioLang.open().session();
  String fixed(Object? x, int digits) => (x as num).toStringAsFixed(digits);

  // Step 1: read the file
  final genes = bl.readCsv('expression.csv') as BlTable;
  final first = genes.toRecords()[0]; // a row is an ordinary map
  print('rows ${bl.nrow(genes)} columns ${bl.ncol(genes)}');
  print('columns ${genes.columns.join(', ')}');
  print('first ${first['gene']} ${fixed(first['sample1'], 1)} ${first['condition']}');

  // Step 2: choose columns
  final small = bl.select(genes, 'gene', ['sample1', 'condition']);
  print('selected ${small.columns.join(', ')}');
  final named = bl.rename(small, 'sample1', 'expression');
  print('renamed ${named.columns.join(', ')}');

  // Step 3: filter rows
  final control = bl.filterBy(genes, 'condition', '==', 'control') as BlTable;
  print('control ${control.column('gene').join(', ')}');
  final high = bl.filterBy(genes, 'sample1', '>', 10) as BlTable;
  print('above 10 ${high.column('gene').join(', ')}');

  // Step 4: sort
  final top = bl.head(bl.arrange(genes, '-sample1'), 3) as BlTable; // - means largest first
  for (final r in top.toRecords()) {
    print('${r['gene']} ${fixed(r['sample1'], 1)}');
  }

  // Step 5: add a column
  final means = [
    for (final r in genes.toRecords())
      {'mean': bl.mean([r['sample1'], r['sample2'], r['sample3']])}
  ];
  final withMean = bl.bindCols(genes, BlTable.fromRecords(means));
  for (final r in withMean.toRecords().take(3)) {
    print('${r['gene']} mean ${fixed(r['mean'], 2)}');
  }

  // Step 6: group and summarize
  final groups = bl.groupBy(withMean, 'condition') as Map; // a table for each condition
  for (final name in ['control', 'treatment']) {
    final values = (groups[name] as BlTable).column('mean');
    print('$name genes ${values.length} mean ${fixed(bl.mean(values), 2)} highest ${fixed(bl.max(values), 2)}');
  }

  // Step 7: join two tables
  final places = BlTable(['gene', 'chromosome'], [
    ['BRCA1', 'chr17'],
    ['TP53', 'chr17'],
    ['EGFR', 'chr7'],
  ]);
  for (final r in bl.innerJoin(genes, places, 'gene').toRecords()) {
    print('${r['gene']} ${r['chromosome']} ${fixed(r['sample1'], 1)}');
  }
  print('no chromosome ${bl.antiJoin(genes, places, 'gene').length}');

  // Step 8: one row for each measurement, and back
  final long = bl.pivotLonger(genes, ['sample1', 'sample2', 'sample3'], 'sample', 'expression');
  print('long rows ${long.length}');
  for (final r in long.toRecords().take(3)) {
    print('${r['gene']} ${r['sample']} ${fixed(r['expression'], 1)}');
  }
  print('wide rows ${bl.pivotWider(long, 'sample', 'expression').length}');

  // Step 9: put it together and save
  final treated = bl.filterBy(withMean, 'condition', '==', 'treatment');
  final result = bl.select(bl.arrange(treated, '-mean'), 'gene', ['mean', 'pvalue']);
  bl.writeCsv(result, 'treated.csv');
  final saved = bl.readCsv('treated.csv') as BlTable;
  print('saved ${saved.length} rows, highest ${saved.column('gene')[0]}');

  bl.close();
}
