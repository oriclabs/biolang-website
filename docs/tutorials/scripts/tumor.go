// Two scores of a tumor, from Go: how many of its repeats changed, and how many mutations it has.
// https://biolang.dev/docs/tutorials/tumor-scores.html
package main

import (
	"fmt"
	"log"
	"os"
	"sort"

	biolang "github.com/oriclabs/biolang/sdk/go"
)

// must gives back the value, or stops the program on an error.
func must[T any](value T, err error) T {
	if err != nil {
		log.Fatal(err)
	}
	return value
}

func show(burdens biolang.Table) {
	for _, r := range burdens.Records() {
		fmt.Printf("%s %d %.1f\n", r["sample"], r["mutations"], r["burden"])
	}
}

// either gives one word for a score of 10 or more, and another for less.
func either(score any, high, low string) string {
	if score.(float64) >= 10 {
		return high
	}
	return low
}

func main() {
	// BIOLANG_LIBRARY is the path of the C library you downloaded.
	lib := must(biolang.Open(os.Getenv("BIOLANG_LIBRARY")))
	s := must(lib.Session())
	defer s.Close()

	// Step 1: the repeats of the reference
	sites := must(s.Microsatellites("tumor_reference.fa"))
	fmt.Printf("%d repeats\n", must(s.Nrow(sites)))

	// Step 2: how long their units are
	units := map[int]int{}
	for _, unit := range must(s.Col(sites, "unit")) {
		units[len(unit.(string))]++
	}
	for n := 1; n <= 4; n++ {
		fmt.Printf("unit of %d: %d\n", n, units[n])
	}

	// Step 3: patient A's tumor beside the same patient's blood
	a := must(s.MsiScore("tumor_a.bam", "normal_a.bam", sites))
	fmt.Printf("patient A: %d of %d repeats changed, score %.1f\n", a["unstable"], a["tested"], a["score"])

	// Step 4: the repeats that became shortest
	rows := a["sites"].(biolang.Table).Records()
	change := func(i int) float64 { return rows[i]["tumor_length"].(float64) - rows[i]["normal_length"].(float64) }
	sort.Slice(rows, func(i, j int) bool { return change(i) < change(j) })
	for _, r := range rows[:3] {
		fmt.Printf("%s %s: %.1f to %.1f bases\n", r["chrom"], r["unit"], r["normal_length"], r["tumor_length"])
	}

	// Step 5: patient B
	b := must(s.MsiScore("tumor_b.bam", "normal_b.bam", sites))
	fmt.Printf("patient B: %d of %d repeats changed, score %.1f\n", b["unstable"], b["tested"], b["score"])

	// Step 6: the mutations found in both tumors
	mutations := must(s.ReadTsv("tumor_mutations.maf"))
	fmt.Printf("%d mutations\n", must(s.Nrow(mutations)))

	// Step 7: mutations that change a protein, for each million bases read
	panel := must(s.ReadBed("tumor_panel.bed"))
	show(must(s.MutationBurden(mutations, panel)))

	// Step 8: only those with enough reads to be sure
	sure := must(s.MutationBurden(mutations, panel, map[string]any{"min_depth": 25, "min_vaf": 0.05}))
	show(sure)

	// Step 9: the silent ones as well, as some laboratories count
	show(must(s.MutationBurden(mutations, panel, map[string]any{"count": "coding", "min_depth": 25, "min_vaf": 0.05})))

	// Step 10: both scores together
	burden := must(s.Col(sure, "burden"))
	for i, score := range []any{a["score"], b["score"]} {
		fmt.Printf("patient %c: repeats %s, mutations %s\n", "AB"[i],
			either(score, "unstable", "stable"), either(burden[i], "many", "few"))
	}
}
