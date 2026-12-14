// Databases: one mutation, the one behind sickle cell, in six of them, from Dart.
// https://biolang.dev/docs/tutorials/databases.html
import 'package:biolang/biolang.dart';

void main() {
  final bl = BioLang.open().session();

  // Step 1: the gene at NCBI
  final found = bl.ncbiSearch('gene', 'HBB[sym] AND human[orgn]', 5); // ids
  for (final gene in bl.ncbiSummary(found, 'gene').cast<Map>()) {
    print('${gene['uid']} ${gene['name']} ${gene['maplocation']} ${gene['description']}');
  }

  // Step 2: its place in the genome, from Ensembl
  final gene = bl.ensemblSymbol('human', 'HBB');
  final strand = gene['strand'] == 1 ? 'forward' : 'reverse';
  print('${gene['id']} chromosome ${gene['chromosome']}, $strand strand');
  print('main transcript ${gene['canonical_transcript']}');

  // Step 3: the bases that code for the protein
  final cds = bl.ensemblSequence(gene['canonical_transcript'], 'cds')['seq'] as String;
  print('${cds.length} bases ${cds.substring(0, 21)} ... ${cds.substring(cds.length - 3)}');

  // Step 4: translate them, and compare with the protein in UniProt
  final protein = '${bl.translate(Dna(cds))}'.replaceAll('*', '');
  final fasta = bl.uniprotFasta('P68871').split('\n');
  final same = protein == fasta.skip(1).join(); // without the header line
  print('${protein.length} amino acids ${protein.substring(0, 10)} same as UniProt: ${same ? 'yes' : 'no'}');

  // Step 5: what the protein does
  final entry = bl.uniprotEntry('P68871');
  print('${entry['name']}, ${entry['organism']}');
  print(entry['function']);

  // Step 6: change one base, A to T, and translate again
  final changed = cds.replaceRange(19, 20, 'T');
  final sickle = '${bl.translate(Dna(changed))}';
  print('codon 7 ${cds.substring(18, 21)} to ${changed.substring(18, 21)}');
  print('amino acid 7 ${protein[6]} to ${sickle[6]}');

  // Step 7: what Ensembl predicts for the same change in the genome
  final variant = bl.ensemblVep('11:g.5227002T>A').first as Map;
  for (final effect in variant['transcript_consequences'] as List) {
    if (effect['transcript_id'] == gene['canonical_transcript']) {
      print('${variant['allele_string']} ${(effect['consequences'] as List).join(', ')} ${effect['impact']}');
    }
  }

  // Step 8: what UniProt knows about that place
  for (final feature in bl.uniprotFeatures('P68871').cast<Map>()) {
    if (feature['type'] == 'Natural variant' && feature['location'] == '7..7') print(feature['description']);
  }

  // Step 9: the KEGG pathways the gene is in
  for (final link in bl.keggLink('pathway', 'hsa:3043').cast<Map>()) {
    final pathway = (link['target'] as String).replaceFirst('path:', '');
    final name = bl.keggGet(pathway).split('\n')[1]; // the second line of the entry
    print('$pathway ${name.replaceFirst('NAME', '').trim()}');
  }

  // Step 10: the structure of the changed protein, and the paper that found the difference
  final structure = bl.pdbEntry('2HBS');
  print('${structure['title']}, ${structure['resolution']} angstrom');
  final paper = bl.ncbiSummary('13369537', 'pubmed').first as Map;
  print('${paper['source']} ${(paper['pubdate'] as String).substring(0, 4)}: ${paper['title']}');

  bl.close();
}
