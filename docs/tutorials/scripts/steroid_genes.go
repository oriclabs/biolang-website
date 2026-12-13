// RNA-seq: which genes does a steroid switch on or off? From Go.
// https://biolang.dev/docs/tutorials/rnaseq-de.html
package main

import (
	"fmt"
	"log"
	"math"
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

// rows gives the rows of a table, each a list of its values.
func rows(table any) [][]any { return table.(biolang.Table).Rows }

func main() {
	// BIOLANG_LIBRARY is the path of the C library you downloaded.
	lib := must(biolang.Open(os.Getenv("BIOLANG_LIBRARY")))
	s := must(lib.Session())
	defer s.Close()

	// Step 1: read the counts and the samples
	counts := must(s.ReadTsv("airway_counts.tsv"))
	samples := must(s.ReadTsv("airway_samples.tsv"))
	names := counts.Columns[1:] // the first column is the gene
	fmt.Printf("genes %d samples %d\n", len(counts.Rows), len(samples.Rows))

	// Step 2: leave out genes with hardly any reads
	counts = must(s.FilterLowCounts(counts, 10, 4)) // at least 10 reads in at least 4 samples
	fmt.Printf("genes left %d\n", len(counts.Rows))

	// Step 3: how deeply was each sample sequenced?
	totals := make([]float64, len(names))
	for _, gene := range counts.Rows {
		for i := range names {
			totals[i] += float64(gene[i+1].(int64))
		}
	}
	factors := must(s.SizeFactors(counts))
	for i, name := range names {
		fmt.Printf("%s %.1f million reads, factor %.3f\n", name, totals[i]/1e6, factors[i])
	}

	// Step 4: make the samples comparable
	var depth float64
	for _, total := range totals {
		depth += total / float64(len(totals))
	}
	logs := biolang.Table{Columns: counts.Columns}
	for _, gene := range counts.Rows {
		row := []any{gene[0]}
		for i := range names {
			size := factors[i].(float64) * depth
			row = append(row, math.Log2(float64(gene[i+1].(int64))/size*1e6+1))
		}
		logs.Rows = append(logs.Rows, row)
	}
	fmt.Printf("%v %.2f %.2f\n", logs.Rows[0][0], logs.Rows[0][1], logs.Rows[0][2])

	// Step 5: describe the experiment
	design := must(s.ModelMatrix(samples, "~ cell + dex",
		map[string]any{"rows": "sample", "reference": map[string]any{"dex": "untrt"}}))

	// Step 6: test every gene
	fit := must(s.GeneLmFit(logs, design))
	results := must(s.GeneLmTest(fit, "dextrt"))["results"]
	changed := must(s.FilterBy(results, "padj", "<", 0.05))
	fmt.Printf("tested %d changed %d\n", len(rows(results)), len(rows(changed)))

	// Step 7: up or down, and by how much?
	fmt.Printf("at least doubled %d\n", len(rows(must(s.FilterBy(changed, "log2fc", ">=", 1)))))
	fmt.Printf("at least halved %d\n", len(rows(must(s.FilterBy(changed, "log2fc", "<=", -1)))))

	// Step 8: look at genes named in the paper
	known := [][2]string{{"DUSP1", "ENSG00000120129"}, {"PER1", "ENSG00000179094"},
		{"TSC22D3", "ENSG00000157514"}, {"CRISPLD2", "ENSG00000103196"}}
	for _, k := range known {
		r := must(s.FilterBy(results, "gene", "==", k[1])).(biolang.Table).Records()[0]
		fmt.Printf("%s %.1f times, adjusted p %.5f\n", k[0], math.Pow(2, r["log2fc"].(float64)), r["padj"])
	}

	// Step 9: save the genes that changed
	must(s.WriteCsv(changed, "changed.csv"))
	fmt.Printf("saved %d genes\n", len(rows(must(s.ReadCsv("changed.csv")))))
}
