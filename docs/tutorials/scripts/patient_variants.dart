// Variants: read, count, filter, place in genes and save, from Dart.
// https://biolang.dev/docs/tutorials/variant-analysis.html
import 'package:biolang/biolang.dart';

void main() {
  final bl = BioLang.open().session();
  String fixed(Object? x, int digits) => (x as num).toStringAsFixed(digits);
  // How often each value of a column occurs, as text: "chr1 6, chr2 3".
  String counts(BlTable table, String column) =>
      [for (final n in bl.countBy(table, column) as List) '${n['key']} ${n['count']}'].join(', ');

  // Step 1: read the file
  final variants = bl.toTable(bl.readVcf('patient.vcf')) as BlTable;
  final first = variants.toRecords()[0];
  print('variants ${variants.length}');
  print('first ${first['chrom']}:${first['pos']} ${first['ref']}>${first['alt']}');
  print('quality ${fixed(first['qual'], 0)} genotype ${first['genotype']}');

  // Step 2: what kinds are there?
  final stats = bl.variantStats(variants);
  print('SNPs ${stats['snp']} indels ${stats['indel']}');
  print('places with two new alleles ${stats['multiallelic']}');

  // Step 3: keep the calls you can trust
  final passed = bl.filterPass(variants);
  final good = bl.vcfFilter(passed, 30);
  print('passed ${passed.length}');
  print('quality 30 or more ${good.length}');

  // Step 4: how many reads are behind each one?
  final depth = bl.alleleFreq(good, 'DP'); // the DP number of each variant
  final withDepth = bl.bindCols(good, BlTable.fromRecords([for (final d in depth) {'depth': d}]));
  for (final r in (bl.filterBy(withDepth, 'depth', '<', 10) as BlTable).toRecords()) {
    print('too few reads ${r['chrom']}:${r['pos']} ${fixed(r['depth'], 0)}');
  }
  final kept = bl.filterBy(withDepth, 'depth', '>=', 10) as BlTable;
  print('mean depth ${fixed(bl.mean(depth), 1)}');
  print('kept ${kept.length}');

  // Step 5: transitions and transversions
  final changes = bl.variantStats(kept);
  print('transitions ${changes['transitions']} transversions ${changes['transversions']} '
      'ratio ${fixed(changes['ts_tv_ratio'], 2)}');

  // Step 6: one copy or both?
  print('genotypes ${counts(kept, 'genotype')}');
  print('heterozygous to homozygous ${fixed(bl.hetHomRatio(kept), 2)}');

  // Step 7: count for each chromosome
  print(counts(kept, 'chrom'));

  // Step 8: which genes are they in?
  final genes = BlTable(['gene', 'chrom', 'start', 'end'], [
    ['GENE1', 'chr1', 10000, 10800],
    ['GENE2', 'chr1', 12400, 14200],
    ['GENE3', 'chr2', 23500, 26000],
    ['GENE4', 'chrX', 33500, 35000],
  ]);
  final places = [for (final p in kept.column('pos')) {'start': (p as int) - 1, 'end': p}];
  final placed = bl.bindCols(kept, BlTable.fromRecords(places));
  final hits = bl.bedIntersect(placed, genes, {'keep_b': true});
  print('in a gene ${hits.length} of ${kept.length}');
  print(counts(hits, 'b_gene'));

  // Step 9: save the good ones
  bl.writeVcf(kept, 'kept.vcf');
  print('saved ${bl.readVcf('kept.vcf').length} variants');

  bl.close();
}
