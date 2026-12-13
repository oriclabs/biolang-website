# Statistics: describe, compare, correlate and correct for many tests, from Python.
# https://biolang.dev/docs/tutorials/statistics.html
import biolang as bl

# Step 1: read the file
trial = bl.read_csv("trial.csv")
groups = {name: bl.filter_by(trial, "group", "==", name) for name in ["placebo", "low", "high"]}
print(f"patients {bl.nrow(trial)}")
print(" ".join(f"{name} {bl.nrow(rows)}" for name, rows in groups.items()))

# Step 2: describe one column
after = bl.col(trial, "after")
print(f"mean {bl.mean(after):.2f} median {bl.median(after):.2f}")
print(f"standard deviation {bl.stdev(after):.2f}")
print(f"middle half {bl.quantile(after, 0.25):.2f} to {bl.quantile(after, 0.75):.2f}")

# Step 3: compare two groups
placebo = bl.col(groups["placebo"], "after")
high = bl.col(groups["high"], "after")
t = bl.ttest(high, placebo)  # Welch's t-test
print(f"placebo mean {bl.mean(placebo):.2f} high mean {bl.mean(high):.2f}")
print(f"difference {t['mean_diff']:.2f} p {t['p_value']:.4f}")
print(f"95% interval {t['confidence_lower']:.2f} to {t['confidence_upper']:.2f}")

# Step 4: the same question, by rank
ranks = bl.wilcoxon(high, placebo)
print(f"U {ranks['u_group_a']:.0f} p {ranks['p_value']:.4f}")

# Step 5: before and after, in the same patients
before = bl.col(groups["high"], "before")
change = bl.ttest_paired(high, before)
print(f"mean change {change['mean_diff']:.2f} p {change['p_value']:.4f}")

# Step 6: three groups at once
low = bl.col(groups["low"], "after")
anova = bl.anova([placebo, low, high])
print(f"F {anova['f_statistic']:.2f} p {anova['p_value']:.4f}")

# Step 7: do two measurements go together?
marker = bl.col(trial, "marker")
print(f"Pearson {bl.cor(after, marker):.3f}")
print(f"Spearman {bl.spearman(after, marker)['coefficient']:.3f}")

# Step 8: fit a line
line = bl.lm(bl.col(trial, "dose"), after)
print(f"start {line['intercept']:.2f} per mg {line['slope']:.3f}")
print(f"R squared {line['r_squared']:.3f}")
print(f"at 15 mg {line['intercept'] + 15 * line['slope']:.2f}")

# Step 9: many tests
pvalues = [0.001, 0.012, 0.028, 0.045, 0.2]  # one for each of five genes
adjusted = bl.p_adjust(pvalues, "BH")
print(f"adjusted {' '.join(f'{p:.3f}' for p in adjusted)}")
print(f"below 0.05: {sum(p < 0.05 for p in pvalues)} before, {sum(p < 0.05 for p in adjusted)} after")
