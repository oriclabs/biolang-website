// Variants: read, count, filter, place in genes and save, from Go.
// https://biolang.dev/docs/tutorials/variant-analysis.html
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

	// How often each value of a column occurs, as text: "chr1 6, chr2 3".
	counts := func(table any, column string) string {
		var parts []string
		for _, n := range must(s.CountBy(table, column)).([]any) {
			record := n.(map[string]any)
			parts = append(parts, fmt.Sprintf("%v %v", record["key"], record["count"]))
		}
		return strings.Join(parts, ", ")
	}

	// Step 1: read the file
	variants := must(s.ToTable(must(s.ReadVcf("patient.vcf"))))
	first := rows(variants)[0]
	fmt.Printf("variants %d\n", len(rows(variants)))
	fmt.Printf("first %v:%v %v>%v\n", first["chrom"], first["pos"], first["ref"], first["alt"])
	fmt.Printf("quality %.0f genotype %v\n", first["qual"], first["genotype"])

	// Step 2: what kinds are there?
	stats := must(s.VariantStats(variants))
	fmt.Printf("SNPs %v indels %v\n", stats["snp"], stats["indel"])
	fmt.Printf("places with two new alleles %v\n", stats["multiallelic"])

	// Step 3: keep the calls you can trust
	passed := must(s.FilterPass(variants))
	good := must(s.VcfFilter(passed, 30))
	fmt.Printf("passed %d\n", len(passed.Rows))
	fmt.Printf("quality 30 or more %d\n", len(good.Rows))

	// Step 4: how many reads are behind each one?
	depth := biolang.Table{Columns: []string{"depth"}}
	var total float64
	for _, d := range must(s.AlleleFreq(good, "DP")) { // the DP number of each variant
		depth.Rows = append(depth.Rows, []any{d})
		total += d.(float64)
	}
	withDepth := must(s.BindCols(good, depth))
	for _, r := range rows(must(s.FilterBy(withDepth, "depth", "<", 10))) {
		fmt.Printf("too few reads %v:%v %.0f\n", r["chrom"], r["pos"], r["depth"])
	}
	kept := must(s.FilterBy(withDepth, "depth", ">=", 10))
	fmt.Printf("mean depth %.1f\n", total/float64(len(depth.Rows)))
	fmt.Printf("kept %d\n", len(rows(kept)))

	// Step 5: transitions and transversions
	changes := must(s.VariantStats(kept))
	fmt.Printf("transitions %v transversions %v ratio %.2f\n",
		changes["transitions"], changes["transversions"], changes["ts_tv_ratio"])

	// Step 6: one copy or both?
	fmt.Printf("genotypes %s\n", counts(kept, "genotype"))
	fmt.Printf("heterozygous to homozygous %.2f\n", must(s.HetHomRatio(kept)))

	// Step 7: count for each chromosome
	fmt.Println(counts(kept, "chrom"))

	// Step 8: which genes are they in?
	genes := biolang.Table{
		Columns: []string{"gene", "chrom", "start", "end"},
		Rows: [][]any{
			{"GENE1", "chr1", 10000, 10800},
			{"GENE2", "chr1", 12400, 14200},
			{"GENE3", "chr2", 23500, 26000},
			{"GENE4", "chrX", 33500, 35000},
		},
	}
	places := biolang.Table{Columns: []string{"start", "end"}}
	for _, r := range rows(kept) {
		pos := r["pos"].(int64)
		places.Rows = append(places.Rows, []any{pos - 1, pos})
	}
	placed := must(s.BindCols(kept, places))
	hits := must(s.BedIntersect(placed, genes, map[string]any{"keep_b": true}))
	fmt.Printf("in a gene %d of %d\n", len(hits.Rows), len(rows(kept)))
	fmt.Println(counts(hits, "b_gene"))

	// Step 9: save the good ones
	must(s.WriteVcf(kept, "kept.vcf"))
	fmt.Printf("saved %d variants\n", len(must(s.ReadVcf("kept.vcf"))))
}
