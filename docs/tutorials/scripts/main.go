// Hello Genomics: the ten steps of the first BioLang tutorial, from Go.
// https://biolang.dev/docs/tutorials/hello-genomics.html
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

func main() {
	// BIOLANG_LIBRARY is the path of the C library you downloaded.
	lib := must(biolang.Open(os.Getenv("BIOLANG_LIBRARY")))
	s := must(lib.Session())
	defer s.Close()

	// Step 1: a DNA sequence
	seq := biolang.DNA("ATGCGATCGATCGATCG")
	fmt.Printf("sequence %s\n", seq)
	fmt.Printf("length %d\n", must(s.Len(seq)))
	fmt.Printf("type %s\n", must(s.Type(seq)))

	// Step 2: base composition and GC content
	counts := must(s.BaseCounts(seq))
	fmt.Printf("base_counts A %v C %v G %v T %v\n", counts["A"], counts["C"], counts["G"], counts["T"])
	gc := must(s.GcContent(seq))
	fmt.Printf("gc_content %.4f\n", gc)
	fmt.Printf("at_content %.4f\n", 1-gc)

	// Step 3: reverse complement, and back again
	forward := biolang.DNA("ATGCGATCG")
	revcomp := must(s.ReverseComplement(forward))
	fmt.Printf("reverse_complement %v\n", revcomp)
	fmt.Printf("round_trip %v\n", must(s.ReverseComplement(revcomp)) == any(forward))

	// Step 4: transcription, DNA to RNA
	rna := must(s.Transcribe(forward))
	fmt.Printf("transcription %s\n", rna)
	fmt.Printf("type %s\n", must(s.Type(rna)))

	// Step 5: translation, up to the first stop codon
	short := must(s.Translate(must(s.Transcribe(biolang.DNA("ATGGCTAGCAAATGA")))))
	fmt.Printf("translation %s\n", short)
	fmt.Printf("type %s\n", must(s.Type(short)))

	// Step 6: slices, counted from 0, the end left out
	fmt.Printf("first_five %v\n", must(s.Slice(seq, 0, 5)))
	fmt.Printf("rest %v\n", must(s.Slice(seq, 5, len(seq))))
	fmt.Printf("first_codon %v\n", must(s.Slice(seq, 0, 3)))

	// Step 7: classifying
	gc = must(s.GcContent(forward))
	class := "low GC"
	if gc > 0.6 {
		class = "high GC"
	} else if gc > 0.4 {
		class = "medium GC"
	}
	fmt.Printf("class %s\n", class)
	startsWithATG := func(d biolang.DNA) bool {
		return must(s.Slice(d, 0, 3)) == any(biolang.DNA("ATG"))
	}
	fmt.Printf("starts_with_ATG %v\n", startsWithATG(forward))

	// Step 8: a small report
	gene := biolang.DNA("ATGGCTAGCAAATTTCCCGGGATCGATCGATCGATGA")
	protein := must(s.Translate(must(s.Transcribe(gene))))
	starts := must(s.FindMotif(gene, biolang.DNA("ATG")))
	fmt.Printf("report length %d bp\n", must(s.Len(gene)))
	fmt.Printf("report GC %.2f%%\n", must(s.GcContent(gene))*100)
	fmt.Printf("report protein %s (%d aa)\n", protein, must(s.Len(protein)))
	fmt.Printf("report ATG sites %s\n", strings.ReplaceAll(fmt.Sprint(starts), " ", ", "))
	counts = must(s.BaseCounts(gene))
	for _, base := range []string{"A", "T", "G", "C"} {
		n := counts[base].(int64)
		fmt.Printf("%s %s (%d)\n", base, strings.Repeat("#", int(n)), n)
	}

	// Step 9: joining sequences
	var result any = biolang.DNA("ATG")
	for _, codon := range []biolang.DNA{"GCT", "TAA"} {
		result = must(s.Concat(result, codon))
	}
	fmt.Printf("joined %v\n", result)

	// Step 10: a function of your own
	classifyGC := func(d biolang.DNA) string {
		switch gc := must(s.GcContent(d)); {
		case gc >= 0.6:
			return "high"
		case gc >= 0.4:
			return "medium"
		default:
			return "low"
		}
	}
	for _, d := range []biolang.DNA{"ATGCCCGGGAAATTT", "GGCGCGCGCGCGCGC", "AAATTTAAATTTAAAT"} {
		fmt.Printf("summary length %d GC %s start %v\n", must(s.Len(d)), classifyGC(d), startsWithATG(d))
	}
}
