// Hello Genomics: the ten steps of the first BioLang tutorial, from Dart.
// https://biolang.dev/docs/tutorials/hello-genomics.html

import 'package:biolang/biolang.dart';

void main() {
  final bl = BioLang.open().session();

  // Step 1: a DNA sequence
  const seq = Dna('ATGCGATCGATCGATCG');
  print('sequence $seq');
  print('length ${bl.len(seq)}');
  print('type ${bl.type(seq)}');

  // Step 2: base composition and GC content
  final counts = bl.baseCounts(seq);
  print('base_counts A ${counts['A']} C ${counts['C']} G ${counts['G']} T ${counts['T']}');
  final gc = bl.gcContent(seq);
  print('gc_content ${gc.toStringAsFixed(4)}');
  print('at_content ${(1 - gc).toStringAsFixed(4)}');

  // Step 3: reverse complement, and back again
  const forward = Dna('ATGCGATCG');
  final revcomp = bl.reverseComplement(forward);
  print('reverse_complement $revcomp');
  print('round_trip ${bl.reverseComplement(revcomp) == forward}');

  // Step 4: transcription, DNA to RNA
  final rna = bl.transcribe(forward);
  print('transcription $rna');
  print('type ${bl.type(rna)}');

  // Step 5: translation, up to the first stop codon
  final short = bl.translate(bl.transcribe(const Dna('ATGGCTAGCAAATGA')));
  print('translation $short');
  print('type ${bl.type(short)}');

  // Step 6: slices, counted from 0, the end left out
  print('first_five ${bl.slice(seq, 0, 5)}');
  print('rest ${bl.slice(seq, 5, bl.len(seq))}');
  print('first_codon ${bl.slice(seq, 0, 3)}');

  // Step 7: classifying
  final gcForward = bl.gcContent(forward);
  final gcClass = gcForward > 0.6
      ? 'high GC'
      : gcForward > 0.4
      ? 'medium GC'
      : 'low GC';
  print('class $gcClass');
  bool startsWithAtg(Dna s) => bl.slice(s, 0, 3) == const Dna('ATG');
  print('starts_with_ATG ${startsWithAtg(forward)}');

  // Step 8: a small report
  const gene = Dna('ATGGCTAGCAAATTTCCCGGGATCGATCGATCGATGA');
  final protein = bl.translate(bl.transcribe(gene));
  final starts = bl.findMotif(gene, const Dna('ATG'));
  print('report length ${bl.len(gene)} bp');
  print('report GC ${(bl.gcContent(gene) * 100).toStringAsFixed(2)}%');
  print('report protein $protein (${bl.len(protein)} aa)');
  print('report ATG sites $starts');
  final bases = bl.baseCounts(gene);
  for (final base in ['A', 'T', 'G', 'C']) {
    print('$base ${'#' * (bases[base] as int)} (${bases[base]})');
  }

  // Step 9: joining sequences
  Object? result = const Dna('ATG');
  for (final codon in ['GCT', 'TAA']) {
    result = bl.concat(result, Dna(codon));
  }
  print('joined $result');

  // Step 10: a function of your own
  String classifyGc(Dna s) {
    final gc = bl.gcContent(s);
    if (gc >= 0.6) return 'high';
    return gc >= 0.4 ? 'medium' : 'low';
  }

  for (final s in const [Dna('ATGCCCGGGAAATTT'), Dna('GGCGCGCGCGCGCGC'), Dna('AAATTTAAATTTAAAT')]) {
    print('summary length ${bl.len(s)} GC ${classifyGc(s)} start ${startsWithAtg(s)}');
  }

  bl.close();
}
