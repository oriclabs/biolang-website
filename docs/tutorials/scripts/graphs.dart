// Knowledge graphs: the proteins around p53, as a network, from Dart.
// https://biolang.dev/docs/tutorials/knowledge-graphs.html
import 'package:biolang/biolang.dart';

void main() {
  final bl = BioLang.open().session();

  Object? build(Iterable<Map<String, Object?>> rows) => rows.fold(
      bl.graph(),
      (g, row) => bl.addEdge(g, row['protein_a'], row['protein_b'], {'score': row['score']}));

  void show(Object? g) {
    final parts = bl.connectedComponents(g) as List;
    final lines = [for (final part in parts) ([...part as List]..sort()).join(' ')]..sort();
    lines.forEach(print);
  }

  // Step 1: which proteins touch each other
  final interactions = (bl.readTsv('p53_interactions.tsv') as BlTable).toRecords();
  print('${interactions.length} interactions');

  // Step 2: a graph of the surest ones
  final g = build(interactions.where((row) => (row['score'] as num) >= 0.95));
  print('${bl.nodeCount(g)} proteins, ${bl.edgeCount(g)} interactions');

  // Step 3: the neighbours of p53
  print('TP53 touches ${bl.neighbors(g, 'TP53').join(', ')}');
  print('and BAX: ${bl.hasEdge(g, 'TP53', 'BAX') ? 'yes' : 'no'}');

  // Step 4: the best connected
  final degrees = {for (final name in bl.nodes(g)) '$name': bl.degree(g, name)};
  final names = degrees.keys.toList()
    ..sort((a, b) => degrees[a] != degrees[b] ? degrees[b]! - degrees[a]! : a.compareTo(b));
  for (final name in names.take(3)) {
    print('$name ${degrees[name]}');
  }

  // Step 5: a way through the network
  print((bl.shortestPath(g, 'RB1', 'BAX') as List).join(' - '));

  // Step 6: the parts it is made of
  show(g);

  // Step 7: the same with the less sure ones
  show(build(interactions));

  // Step 8: without p53
  show(bl.removeNode(g, 'TP53'));

  // Step 9: one part by itself
  final repair = bl.subgraph(g, ['BRCA1', 'BRCA2', 'PALB2', 'RAD51']);
  print('${bl.nodeCount(repair)} proteins, ${bl.edgeCount(repair)} interactions');

  // Step 10: who controls whom
  final controls = [
    ('TP53', 'MDM2'), ('MDM2', 'TP53'), ('TP53', 'CDKN1A'), ('CDKN1A', 'CDK2'),
    ('CDK2', 'RB1'), ('RB1', 'E2F1'), ('E2F1', 'CCNE1'), ('CCNE1', 'CDK2'),
  ].fold(bl.graph(true), (d, pair) => bl.addEdge(d, pair.$1, pair.$2)); // true: with a direction
  print((bl.shortestPath(controls, 'TP53', 'CCNE1') as List).join(' > '));
  final back = bl.shortestPath(controls, 'CCNE1', 'TP53') as List?;
  print('back: ${back?.join(' > ') ?? 'no way'}');

  bl.close();
}
