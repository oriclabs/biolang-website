// Proteins: haemoglobin, and the one change behind sickle cell, from Dart.
// https://biolang.dev/docs/tutorials/protein-analysis.html
import 'package:biolang/biolang.dart';

void main() {
  final bl = BioLang.open().session();
  String fixed(Object? x, int digits) => (x as num).toStringAsFixed(digits);

  // Step 1: read the proteins
  final proteins = bl.readFasta('haemoglobin.fasta');
  final names = [for (final id in proteins.column('id')) (id as String).split('|')[2]]; // sp|P68871|HBB_HUMAN
  final seqs = proteins.column('seq').cast<Protein>();
  final [alpha, beta, mouse] = seqs;
  for (final (i, name) in names.indexed) {
    print('$name ${bl.seqLen(seqs[i])} amino acids');
  }

  // Step 2: what is it made of?
  final letters = bl.frequencies(bl.chars(beta));
  print('leucine ${letters['L']} histidine ${letters['H']} cysteine ${letters['C']}');

  // Step 3: weight and charge
  final properties = [for (final seq in seqs) bl.proteinProperties(seq)];
  for (final (i, p) in properties.indexed) {
    final weight = (p['molecular_weight'] as double) / 1000;
    print('${names[i]} ${fixed(weight, 1)} kDa, isoelectric point ${fixed(p['isoelectric_point'], 2)}');
  }

  // Step 4: find a letter
  final places = bl.findMotif(beta, 'C').cast<int>(); // counted from 0
  print('cysteines at ${places.map((p) => p + 1).join(', ')}');

  // Step 5: make the sickle cell change
  final healthy = beta.toString();
  final sickle = healthy.replaceRange(6, 7, 'V');
  print('healthy ${healthy.substring(0, 10)}');
  print('sickle  ${sickle.substring(0, 10)}');

  // Step 6: what does the change do?
  final blosum = bl.scoreMatrix('blosum62');
  print('score E to V ${fixed(bl.substitutionScore(blosum, 'E', 'V'), 0)}, '
      'E to D ${fixed(bl.substitutionScore(blosum, 'E', 'D'), 0)}');
  final changed = bl.proteinProperties(Protein(sickle));
  print('charge ${fixed(properties[1]['charge'], 2)} to ${fixed(changed['charge'], 2)}');
  print('hydropathy ${fixed(properties[1]['gravy'], 3)} to ${fixed(changed['gravy'], 3)}');

  // Step 7: align the two chains
  final both = bl.align(alpha, beta, 'global', 0, 0, -1, -10, 'blosum62');
  print('alpha and beta score ${both['score']}');

  // Step 8: compare with the mouse
  final species = bl.align(beta, mouse, 'global', 0, 0, -1, -10, 'blosum62');
  final a = species['aligned1'] as String, b = species['aligned2'] as String;
  final differences = [
    for (var i = 0; i < a.length; i++)
      if (a[i] != b[i]) '${a[i]}${i + 1}${b[i]}'
  ];
  print('human and mouse score ${species['score']}, same ${a.length - differences.length} of ${a.length}');
  print('first differences ${differences.take(5).join(' ')}');

  // Step 9: save a table
  final table = BlTable(['name', 'weight'], [
    for (final (i, name) in names.indexed) [name, properties[i]['molecular_weight']]
  ]);
  bl.writeCsv(table, 'proteins.csv');
  print('saved ${(bl.readCsv('proteins.csv') as BlTable).length} rows');

  bl.close();
}
