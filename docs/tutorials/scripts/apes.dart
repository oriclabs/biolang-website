// Comparing species: which ape is our closest relative? From Dart.
// https://biolang.dev/docs/tutorials/multispecies.html
import 'package:biolang/biolang.dart';

void main() {
  final bl = BioLang.open().session();
  String fixed(Object? x, int digits) => (x as num).toStringAsFixed(digits);

  // Step 1: read the same gene of six species
  final genes = bl.readFasta('primate_cytb.fa');
  final names = genes.column('id');
  final seqs = genes.column('seq');
  final bases = bl.seqLen(seqs[0]);
  print('species ${genes.length}, bases $bases');

  // Step 2: compare each gene with the human one
  for (var i = 1; i < genes.length; i++) {
    final differences = bl.hammingDistance(seqs[0], seqs[i]);
    final same = 100 * (1 - differences / bases);
    print('${names[i]} $differences differences, ${fixed(same, 1)}% the same');
  }

  // Step 3: translate the genes
  final proteins = [
    for (final seq in seqs) bl.translate(seq, {'table': 2}),
  ];
  final standard = bl.translate(seqs[0]);
  print('mitochondrial code ${bl.seqLen(proteins[0])} letters, standard code ${bl.seqLen(standard)}');

  // Step 4: compare the proteins
  print([
    for (var i = 1; i < genes.length; i++) '${names[i]} ${bl.hammingDistance(proteins[0], proteins[i])}',
  ].join(', '));

  // Step 5: measure every pair
  final distances = bl.distanceMatrix(bl.readAlignment('primate_cytb.fa'));
  print('chimpanzee to gorilla ${fixed(bl.matrixAt(distances, 1, 2), 4)}');

  // Step 6: build the tree
  final joined = bl.treeReroot(bl.neighborJoining(distances), 'macaque');
  final tree = bl.toNewick(bl.treeLadderize(joined));
  print(tree.replaceAll(RegExp(':[0-9.]+'), ''));

  // Step 7: draw the tree
  final picture = bl.phyloTree(tree, {'title': 'Cytochrome b of six primates'});
  bl.saveSvg(picture, 'tree.svg');

  bl.close();
}
