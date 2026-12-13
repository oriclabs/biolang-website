// Enrichment: which pathways does a steroid turn down? From Go.
// https://biolang.dev/docs/tutorials/enrichment.html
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

// among gives the genes of a list that are in a set.
func among(genes []any, set map[any]bool) []any {
	var kept []any
	for _, gene := range genes {
		if set[gene] {
			kept = append(kept, gene)
		}
	}
	return kept
}

// setOf makes a set of a list.
func setOf(genes []any) map[any]bool {
	set := map[any]bool{}
	for _, gene := range genes {
		set[gene] = true
	}
	return set
}

func main() {
	// BIOLANG_LIBRARY is the path of the C library you downloaded.
	lib := must(biolang.Open(os.Getenv("BIOLANG_LIBRARY")))
	s := must(lib.Session())
	defer s.Close()

	// Step 1: read the results for every gene
	results := must(s.ReadCsv("steroid_results.csv"))
	fmt.Printf("genes measured %d\n", must(s.Nrow(results)))

	// Step 2: take the genes that were turned down
	down := must(s.FilterBy(must(s.FilterBy(results, "padj", "<", 0.05)), "log2fc", "<=", -1))
	fmt.Printf("turned down %d\n", must(s.Nrow(down)))

	// Step 3: read the pathways
	pathways := must(s.ReadGmt("reactome.gmt")).(map[string]any) // name -> its genes
	fmt.Printf("pathways %d\n", len(pathways))

	// Step 4: keep only what could have been found
	known := map[any]bool{}
	for _, genes := range pathways {
		for _, gene := range genes.([]any) {
			known[gene] = true
		}
	}
	background := setOf(among(must(s.Col(results, "gene")), known))
	hits := among(must(s.Col(down, "gene")), background)
	sets := map[string]any{}
	for name, all := range pathways {
		if genes := among(all.([]any), background); len(genes) >= 10 && len(genes) <= 500 {
			sets[name] = genes
		}
	}
	fmt.Printf("genes in a pathway %d, turned down %d\n", len(background), len(hits))
	fmt.Printf("pathways to test %d\n", len(sets))

	// Step 5: look at one pathway
	one := sets["Interleukin-4 and Interleukin-13 signaling"].([]any)
	found := len(among(one, setOf(hits)))
	chance := float64(len(one)*len(hits)) / float64(len(background))
	fmt.Printf("found %d of %d, by chance %.1f\n", found, len(one), chance)

	// Step 6: could that be luck?
	p := 1 - must(s.Phyper(found-1, len(one), len(background)-len(one), len(hits)))
	fmt.Printf("p %.7f\n", p)

	// Step 7: test every pathway
	enriched := must(s.Enrich(hits, sets, len(background)))
	significant := must(s.FilterBy(enriched, "fdr", "<", 0.05))
	fmt.Printf("significant %d\n", must(s.Nrow(significant)))

	// Step 8: read the top of the list
	for _, r := range enriched.Records()[:5] {
		size := len(sets[r["term"].(string)].([]any))
		fmt.Printf("%s: %d of %d, adjusted p %.6f\n", r["term"], r["overlap"], size, r["fdr"])
	}

	// Step 9: save the pathways
	must(s.WriteCsv(significant, "pathways.csv"))
	fmt.Printf("saved %d pathways\n", must(s.Nrow(must(s.ReadCsv("pathways.csv")))))
}
