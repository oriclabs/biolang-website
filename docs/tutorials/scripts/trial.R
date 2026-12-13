# Statistics: describe, compare, correlate and correct for many tests, from R.
# https://biolang.dev/docs/tutorials/statistics.html
library(biolang)

# Step 1: read the file
trial <- bl$read_csv("trial.csv") # an ordinary data frame
groups <- split(trial, trial$group)[c("placebo", "low", "high")]
cat(sprintf("patients %d\n", nrow(trial)))
cat(paste(names(groups), sapply(groups, nrow)), fill = TRUE)

# Step 2: describe one column
after <- trial$after
cat(sprintf("mean %.2f median %.2f\n", bl$mean(after), bl$median(after)))
cat(sprintf("standard deviation %.2f\n", bl$stdev(after)))
cat(sprintf("middle half %.2f to %.2f\n", bl$quantile(after, 0.25), bl$quantile(after, 0.75)))

# Step 3: compare two groups
placebo <- groups$placebo$after
high <- groups$high$after
t <- bl$ttest(high, placebo) # Welch's t-test
cat(sprintf("placebo mean %.2f high mean %.2f\n", bl$mean(placebo), bl$mean(high)))
cat(sprintf("difference %.2f p %.4f\n", t$mean_diff, t$p_value))
cat(sprintf("95%% interval %.2f to %.2f\n", t$confidence_lower, t$confidence_upper))

# Step 4: the same question, by rank
ranks <- bl$wilcoxon(high, placebo)
cat(sprintf("U %.0f p %.4f\n", ranks$u_group_a, ranks$p_value))

# Step 5: before and after, in the same patients
before <- groups$high$before
change <- bl$ttest_paired(high, before)
cat(sprintf("mean change %.2f p %.4f\n", change$mean_diff, change$p_value))

# Step 6: three groups at once
low <- groups$low$after
anova <- bl$anova(list(placebo, low, high))
cat(sprintf("F %.2f p %.4f\n", anova$f_statistic, anova$p_value))

# Step 7: do two measurements go together?
cat(sprintf("Pearson %.3f\n", bl$cor(after, trial$marker)))
cat(sprintf("Spearman %.3f\n", bl$spearman(after, trial$marker)$coefficient))

# Step 8: fit a line
line <- bl$lm(trial$dose, after)
cat(sprintf("start %.2f per mg %.3f\n", line$intercept, line$slope))
cat(sprintf("R squared %.3f\n", line$r_squared))
cat(sprintf("at 15 mg %.2f\n", line$intercept + 15 * line$slope))

# Step 9: many tests
pvalues <- c(0.001, 0.012, 0.028, 0.045, 0.2) # one for each of five genes
adjusted <- bl$p_adjust(pvalues, "BH")
cat(sprintf("adjusted %s\n", paste(sprintf("%.3f", adjusted), collapse = " ")))
cat(sprintf("below 0.05: %d before, %d after\n", sum(pvalues < 0.05), sum(adjusted < 0.05)))
