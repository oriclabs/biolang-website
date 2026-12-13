// Statistics: describe, compare, correlate and correct for many tests, from Go.
// https://biolang.dev/docs/tutorials/statistics.html
package main

import (
	"fmt"
	"log"
	"os"

	biolang "github.com/oriclabs/biolang/sdk/go"
)

// must gives back the value, or stops the program on an error.
func must[T any](value T, err error) T {
	if err != nil {
		log.Fatal(err)
	}
	return value
}

func main() {
	// BIOLANG_LIBRARY is the path of the C library you downloaded.
	lib := must(biolang.Open(os.Getenv("BIOLANG_LIBRARY")))
	s := must(lib.Session())
	defer s.Close()

	// Step 1: read the file
	trial := must(s.ReadCsv("trial.csv")).(biolang.Table)
	inGroup := func(name string) any { return must(s.FilterBy(trial, "group", "==", name)) }
	fmt.Printf("patients %d\n", len(trial.Rows))
	fmt.Printf("placebo %v low %v high %v\n",
		must(s.Nrow(inGroup("placebo"))), must(s.Nrow(inGroup("low"))), must(s.Nrow(inGroup("high"))))

	// Step 2: describe one column
	after := must(s.Col(trial, "after"))
	fmt.Printf("mean %.2f median %.2f\n", must(s.Mean(after)), must(s.Median(after)))
	fmt.Printf("standard deviation %.2f\n", must(s.Stdev(after)))
	fmt.Printf("middle half %.2f to %.2f\n", must(s.Quantile(after, 0.25)), must(s.Quantile(after, 0.75)))

	// Step 3: compare two groups
	placebo := must(s.Col(inGroup("placebo"), "after"))
	high := must(s.Col(inGroup("high"), "after"))
	t := must(s.Ttest(high, placebo)) // Welch's t-test
	fmt.Printf("placebo mean %.2f high mean %.2f\n", must(s.Mean(placebo)), must(s.Mean(high)))
	fmt.Printf("difference %.2f p %.4f\n", t["mean_diff"], t["p_value"])
	fmt.Printf("95%% interval %.2f to %.2f\n", t["confidence_lower"], t["confidence_upper"])

	// Step 4: the same question, by rank
	ranks := must(s.Wilcoxon(high, placebo))
	fmt.Printf("U %.0f p %.4f\n", ranks["u_group_a"], ranks["p_value"])

	// Step 5: before and after, in the same patients
	before := must(s.Col(inGroup("high"), "before"))
	change := must(s.TtestPaired(high, before))
	fmt.Printf("mean change %.2f p %.4f\n", change["mean_diff"], change["p_value"])

	// Step 6: three groups at once
	low := must(s.Col(inGroup("low"), "after"))
	anova := must(s.Anova([]any{placebo, low, high}))
	fmt.Printf("F %.2f p %.4f\n", anova["f_statistic"], anova["p_value"])

	// Step 7: do two measurements go together?
	marker := must(s.Col(trial, "marker"))
	fmt.Printf("Pearson %.3f\n", must(s.Cor(after, marker)))
	fmt.Printf("Spearman %.3f\n", must(s.Spearman(after, marker))["coefficient"])

	// Step 8: fit a line
	line := must(s.Lm(must(s.Col(trial, "dose")), after))
	start, slope := line["intercept"].(float64), line["slope"].(float64)
	fmt.Printf("start %.2f per mg %.3f\n", start, slope)
	fmt.Printf("R squared %.3f\n", line["r_squared"])
	fmt.Printf("at 15 mg %.2f\n", start+15*slope)

	// Step 9: many tests
	pvalues := []float64{0.001, 0.012, 0.028, 0.045, 0.2} // one for each of five genes
	fmt.Print("adjusted")
	raw, kept := 0, 0
	for i, p := range must(s.PAdjust(pvalues, "BH")) {
		fmt.Printf(" %.3f", p)
		if pvalues[i] < 0.05 {
			raw++
		}
		if p.(float64) < 0.05 {
			kept++
		}
	}
	fmt.Printf("\nbelow 0.05: %d before, %d after\n", raw, kept)
}
