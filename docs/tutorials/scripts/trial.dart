// Statistics: describe, compare, correlate and correct for many tests, from Dart.
// https://biolang.dev/docs/tutorials/statistics.html
import 'package:biolang/biolang.dart';

void main() {
  final bl = BioLang.open().session();
  String fixed(Object? x, int digits) => (x as num).toStringAsFixed(digits);

  // Step 1: read the file
  final trial = bl.readCsv('trial.csv') as BlTable;
  BlTable inGroup(String name) => bl.filterBy(trial, 'group', '==', name) as BlTable;
  print('patients ${trial.length}');
  print([for (final name in ['placebo', 'low', 'high']) '$name ${inGroup(name).length}'].join(' '));

  // Step 2: describe one column
  final after = trial.column('after');
  print('mean ${fixed(bl.mean(after), 2)} median ${fixed(bl.median(after), 2)}');
  print('standard deviation ${fixed(bl.stdev(after), 2)}');
  print('middle half ${fixed(bl.quantile(after, 0.25), 2)} to ${fixed(bl.quantile(after, 0.75), 2)}');

  // Step 3: compare two groups
  final placebo = inGroup('placebo').column('after');
  final high = inGroup('high').column('after');
  final t = bl.ttest(high, placebo); // Welch's t-test
  print('placebo mean ${fixed(bl.mean(placebo), 2)} high mean ${fixed(bl.mean(high), 2)}');
  print('difference ${fixed(t['mean_diff'], 2)} p ${fixed(t['p_value'], 4)}');
  print('95% interval ${fixed(t['confidence_lower'], 2)} to ${fixed(t['confidence_upper'], 2)}');

  // Step 4: the same question, by rank
  final ranks = bl.wilcoxon(high, placebo);
  print('U ${fixed(ranks['u_group_a'], 0)} p ${fixed(ranks['p_value'], 4)}');

  // Step 5: before and after, in the same patients
  final before = inGroup('high').column('before');
  final change = bl.ttestPaired(high, before);
  print('mean change ${fixed(change['mean_diff'], 2)} p ${fixed(change['p_value'], 4)}');

  // Step 6: three groups at once
  final low = inGroup('low').column('after');
  final anova = bl.anova([placebo, low, high]);
  print('F ${fixed(anova['f_statistic'], 2)} p ${fixed(anova['p_value'], 4)}');

  // Step 7: do two measurements go together?
  final marker = trial.column('marker');
  print('Pearson ${fixed(bl.cor(after, marker), 3)}');
  print('Spearman ${fixed(bl.spearman(after, marker)['coefficient'], 3)}');

  // Step 8: fit a line
  final line = bl.lm(trial.column('dose'), after);
  final start = line['intercept'] as num, slope = line['slope'] as num;
  print('start ${fixed(start, 2)} per mg ${fixed(slope, 3)}');
  print('R squared ${fixed(line['r_squared'], 3)}');
  print('at 15 mg ${fixed(start + 15 * slope, 2)}');

  // Step 9: many tests
  final pvalues = [0.001, 0.012, 0.028, 0.045, 0.2]; // one for each of five genes
  final adjusted = bl.pAdjust(pvalues, 'BH').cast<num>();
  int below(List<num> list) => list.where((p) => p < 0.05).length;
  print('adjusted ${adjusted.map((p) => fixed(p, 3)).join(' ')}');
  print('below 0.05: ${below(pvalues)} before, ${below(adjusted)} after');

  bl.close();
}
