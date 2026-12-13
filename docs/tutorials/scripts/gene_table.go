// Working with tables: choose, filter, sort, group, join and save, from Go.
// https://biolang.dev/docs/tutorials/tables.html
package main

import (
	"fmt"
	"log"
	"os"
	"strings"

	biolang "github.com/oriclabs/biolang/sdk/go"
)

// must gives back the value, or stops the program on an error.
func must[T any](value T, err error) T {
	if err != nil {
		log.Fatal(err)
	}
	return value
}

// rows gives the rows of a table, each a map from column to value.
func rows(table any) []map[string]any { return table.(biolang.Table).Records() }

func main() {
	// BIOLANG_LIBRARY is the path of the C library you downloaded.
	lib := must(biolang.Open(os.Getenv("BIOLANG_LIBRARY")))
	s := must(lib.Session())
	defer s.Close()

	// The names in the gene column, with commas.
	geneNames := func(table any) string {
		var names []string
		for _, r := range rows(table) {
			names = append(names, r["gene"].(string))
		}
		return strings.Join(names, ", ")
	}

	// Step 1: read the file
	genes := must(s.ReadCsv("expression.csv")).(biolang.Table)
	first := rows(genes)[0]
	fmt.Printf("rows %d columns %d\n", len(genes.Rows), len(genes.Columns))
	fmt.Printf("columns %s\n", strings.Join(genes.Columns, ", "))
	fmt.Printf("first %s %.1f %s\n", first["gene"], first["sample1"], first["condition"])

	// Step 2: choose columns
	small := must(s.Select(genes, "gene", "sample1", "condition"))
	fmt.Printf("selected %s\n", strings.Join(small.Columns, ", "))
	named := must(s.Rename(small, "sample1", "expression"))
	fmt.Printf("renamed %s\n", strings.Join(named.Columns, ", "))

	// Step 3: filter rows
	control := must(s.FilterBy(genes, "condition", "==", "control"))
	fmt.Printf("control %s\n", geneNames(control))
	high := must(s.FilterBy(genes, "sample1", ">", 10))
	fmt.Printf("above 10 %s\n", geneNames(high))

	// Step 4: sort
	top := must(s.Head(must(s.Arrange(genes, "-sample1")), 3)) // - means largest first
	for _, r := range rows(top) {
		fmt.Printf("%s %.1f\n", r["gene"], r["sample1"])
	}

	// Step 5: add a column
	means := biolang.Table{Columns: []string{"mean"}}
	for _, r := range rows(genes) {
		mean := must(s.Mean([]any{r["sample1"], r["sample2"], r["sample3"]}))
		means.Rows = append(means.Rows, []any{mean})
	}
	withMean := must(s.BindCols(genes, means))
	for _, r := range rows(must(s.Head(withMean, 3))) {
		fmt.Printf("%s mean %.2f\n", r["gene"], r["mean"])
	}

	// Step 6: group and summarize
	groups := must(s.GroupBy(withMean, "condition")).(map[string]any) // a table for each condition
	for _, name := range []string{"control", "treatment"} {
		values := must(s.Col(groups[name], "mean"))
		fmt.Printf("%s genes %d mean %.2f highest %.2f\n", name, len(values), must(s.Mean(values)), must(s.Max(values)))
	}

	// Step 7: join two tables
	places := biolang.Table{
		Columns: []string{"gene", "chromosome"},
		Rows:    [][]any{{"BRCA1", "chr17"}, {"TP53", "chr17"}, {"EGFR", "chr7"}},
	}
	for _, r := range rows(must(s.InnerJoin(genes, places, "gene"))) {
		fmt.Printf("%s %s %.1f\n", r["gene"], r["chromosome"], r["sample1"])
	}
	fmt.Printf("no chromosome %d\n", len(must(s.AntiJoin(genes, places, "gene")).Rows))

	// Step 8: one row for each measurement, and back
	samples := []string{"sample1", "sample2", "sample3"}
	long := must(s.PivotLonger(genes, samples, "sample", "expression"))
	fmt.Printf("long rows %d\n", len(long.Rows))
	for _, r := range rows(must(s.Head(long, 3))) {
		fmt.Printf("%s %s %.1f\n", r["gene"], r["sample"], r["expression"])
	}
	fmt.Printf("wide rows %d\n", len(must(s.PivotWider(long, "sample", "expression")).Rows))

	// Step 9: put it together and save
	treated := must(s.FilterBy(withMean, "condition", "==", "treatment"))
	result := must(s.Select(must(s.Arrange(treated, "-mean")), "gene", "mean", "pvalue"))
	must(s.WriteCsv(result, "treated.csv"))
	saved := rows(must(s.ReadCsv("treated.csv")))
	fmt.Printf("saved %d rows, highest %s\n", len(saved), saved[0]["gene"])
}
