// Plots: see what a steroid does to 14,981 genes. From Go.
// https://biolang.dev/docs/tutorials/visualization.html
package main

import (
	"fmt"
	"log"
	"math"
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

type options = map[string]any

func main() {
	// BIOLANG_LIBRARY is the path of the C library you downloaded.
	lib := must(biolang.Open(os.Getenv("BIOLANG_LIBRARY")))
	s := must(lib.Session())
	defer s.Close()

	// Step 1: read the results for every gene
	results := must(s.ReadCsv("steroid_results.csv"))
	fmt.Printf("genes %d\n", must(s.Nrow(results)))

	// Step 2: draw a histogram of the changes
	changes := must(s.Col(results, "log2fc"))
	small := 0
	for _, change := range changes {
		if math.Abs(change.(float64)) < 1 {
			small++
		}
	}
	fmt.Printf("less than doubled or halved %d\n", small)
	histogram := must(s.Histogram(changes, options{"title": "Most genes hardly change"}))
	must(s.SaveSvg(histogram, "histogram.svg"))

	// Step 3: draw a volcano plot
	certain := must(s.FilterBy(results, "padj", "<", 0.05))
	up := must(s.FilterBy(certain, "log2fc", ">=", 1))
	down := must(s.FilterBy(certain, "log2fc", "<=", -1))
	fmt.Printf("up %d, down %d\n", must(s.Nrow(up)), must(s.Nrow(down)))
	volcano := must(s.Volcano(results, options{"p": "padj", "title": "With the steroid, against without"}))
	must(s.SaveSvg(volcano, "volcano.svg"))

	// Step 4: draw a heatmap of the top genes
	levels := must(s.ReadCsv("steroid_levels.csv")).(biolang.Table)
	samples := levels.Columns[1:]
	var genes []any
	var scores [][]any
	for _, row := range levels.Rows {
		genes = append(genes, row[0])
		scores = append(scores, must(s.Normalize(row[1:], "zscore")))
	}
	fmt.Print(genes[0])
	for _, z := range scores[0] {
		fmt.Printf(" %.2f", z)
	}
	fmt.Println()
	heatmap := must(s.Heatmap(scores, options{"row_labels": genes, "col_labels": samples, "title": "The top 20 genes"}))
	must(s.SaveSvg(heatmap, "heatmap.svg"))

	// Step 5: look at one gene
	one := biolang.Table{Columns: []string{"group", "level"}}
	for _, row := range levels.Rows {
		for i, sample := range samples {
			if row[0] == "PER1" {
				group, _, _ := strings.Cut(sample, "_")
				one.Rows = append(one.Rows, []any{group, row[i+1]})
			}
		}
	}
	for _, group := range []string{"untreated", "treated"} {
		values := must(s.Col(must(s.FilterBy(one, "group", "==", group)), "level"))
		fmt.Printf("PER1 %s: median %.2f\n", group, must(s.Median(values)))
	}
	boxplot := must(s.LayeredPlot(one, options{
		"x": "group", "y": "level", "title": "PER1",
		"layers": []options{{"geom": "boxplot"}, {"geom": "point"}},
	}))
	must(s.SaveSvg(boxplot, "boxplot.svg"))
}
