// Enrichment: which pathways does a steroid turn down? From Dart.
// https://biolang.dev/docs/tutorials/enrichment.html
import 'package:biolang/biolang.dart';

void main() {
  final bl = BioLang.open().session();
  String fixed(Object? x, int digits) => (x as num).toStringAsFixed(digits);

  // Step 1: read the results for every gene
  final results = bl.readCsv('steroid_results.csv') as BlTable;
  print('genes measured ${results.length}');

  // Step 2: take the genes that were turned down
  final down = bl.filterBy(bl.filterBy(results, 'padj', '<', 0.05), 'log2fc', '<=', -1) as BlTable;
  print('turned down ${down.length}');

  // Step 3: read the pathways
  final pathways = (bl.readGmt('reactome.gmt') as Map<String, Object?>) // name -> its genes
      .map((name, genes) => MapEntry(name, (genes as List).toSet()));
  print('pathways ${pathways.length}');

  // Step 4: keep only what could have been found
  final known = {for (final genes in pathways.values) ...genes};
  final background = results.column('gene').toSet().intersection(known);
  final hits = down.column('gene').toSet().intersection(background);
  final sets = pathways.map((name, genes) => MapEntry(name, genes.intersection(background)))
    ..removeWhere((name, genes) => genes.length < 10 || genes.length > 500);
  print('genes in a pathway ${background.length}, turned down ${hits.length}');
  print('pathways to test ${sets.length}');

  // Step 5: look at one pathway
  final one = sets['Interleukin-4 and Interleukin-13 signaling']!;
  final found = one.intersection(hits).length;
  final chance = one.length * hits.length / background.length;
  print('found $found of ${one.length}, by chance ${fixed(chance, 1)}');

  // Step 6: could that be luck?
  final p = 1 - bl.phyper(found - 1, one.length, background.length - one.length, hits.length);
  print('p ${fixed(p, 7)}');

  // Step 7: test every pathway
  final lists = sets.map((name, genes) => MapEntry(name, genes.toList()));
  final enriched = bl.enrich(hits.toList(), lists, background.length);
  final significant = bl.filterBy(enriched, 'fdr', '<', 0.05) as BlTable;
  print('significant ${significant.length}');

  // Step 8: read the top of the list
  for (final r in enriched.toRecords().take(5)) {
    print('${r['term']}: ${r['overlap']} of ${sets[r['term']]!.length}, adjusted p ${fixed(r['fdr'], 6)}');
  }

  // Step 9: save the pathways
  bl.writeCsv(significant, 'pathways.csv');
  print('saved ${(bl.readCsv('pathways.csv') as BlTable).length} pathways');

  bl.close();
}
