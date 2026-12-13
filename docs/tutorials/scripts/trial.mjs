// Statistics: describe, compare, correlate and correct for many tests, from JavaScript.
// https://biolang.dev/docs/tutorials/statistics.html
import { BioLang } from "biolang";

const bl = await BioLang.create();

// Step 1: read the file
const trial = bl.readCsv("trial.csv");
const inGroup = (name) => bl.filter(trial, (r) => r.group === name);
console.log(`patients ${bl.nrow(trial)}`);
console.log(["placebo", "low", "high"].map((name) => `${name} ${bl.nrow(inGroup(name))}`).join(" "));

// Step 2: describe one column
const after = bl.col(trial, "after");
console.log(`mean ${bl.mean(after).toFixed(2)} median ${bl.median(after).toFixed(2)}`);
console.log(`standard deviation ${bl.stdev(after).toFixed(2)}`);
console.log(`middle half ${bl.quantile(after, 0.25).toFixed(2)} to ${bl.quantile(after, 0.75).toFixed(2)}`);

// Step 3: compare two groups
const placebo = bl.col(inGroup("placebo"), "after");
const high = bl.col(inGroup("high"), "after");
const t = bl.ttest(high, placebo); // Welch's t-test
console.log(`placebo mean ${bl.mean(placebo).toFixed(2)} high mean ${bl.mean(high).toFixed(2)}`);
console.log(`difference ${t.mean_diff.toFixed(2)} p ${t.p_value.toFixed(4)}`);
console.log(`95% interval ${t.confidence_lower.toFixed(2)} to ${t.confidence_upper.toFixed(2)}`);

// Step 4: the same question, by rank
const ranks = bl.wilcoxon(high, placebo);
console.log(`U ${ranks.u_group_a} p ${ranks.p_value.toFixed(4)}`);

// Step 5: before and after, in the same patients
const before = bl.col(inGroup("high"), "before");
const change = bl.ttestPaired(high, before);
console.log(`mean change ${change.mean_diff.toFixed(2)} p ${change.p_value.toFixed(4)}`);

// Step 6: three groups at once
const low = bl.col(inGroup("low"), "after");
const anova = bl.anova([placebo, low, high]);
console.log(`F ${anova.f_statistic.toFixed(2)} p ${anova.p_value.toFixed(4)}`);

// Step 7: do two measurements go together?
const marker = bl.col(trial, "marker");
console.log(`Pearson ${bl.cor(after, marker).toFixed(3)}`);
console.log(`Spearman ${bl.spearman(after, marker).coefficient.toFixed(3)}`);

// Step 8: fit a line
const line = bl.lm(bl.col(trial, "dose"), after);
console.log(`start ${line.intercept.toFixed(2)} per mg ${line.slope.toFixed(3)}`);
console.log(`R squared ${line.r_squared.toFixed(3)}`);
console.log(`at 15 mg ${(line.intercept + 15 * line.slope).toFixed(2)}`);

// Step 9: many tests
const pvalues = [0.001, 0.012, 0.028, 0.045, 0.2]; // one for each of five genes
const adjusted = bl.pAdjust(pvalues, "BH");
const below = (list) => list.filter((p) => p < 0.05).length;
console.log(`adjusted ${adjusted.map((p) => p.toFixed(3)).join(" ")}`);
console.log(`below 0.05: ${below(pvalues)} before, ${below(adjusted)} after`);
bl.dispose();
