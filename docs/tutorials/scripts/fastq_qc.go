// FASTQ quality control: check, trim, filter and save sequencing reads, from Go.
// https://biolang.dev/docs/tutorials/fastq-pipeline.html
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

// A read: its name, its bases and their quality.
type read struct {
	id      string
	seq     biolang.DNA
	quality string
}

func main() {
	// BIOLANG_LIBRARY is the path of the C library you downloaded.
	lib := must(biolang.Open(os.Getenv("BIOLANG_LIBRARY")))
	s := must(lib.Session())
	defer s.Close()

	// Step 1: read the file
	var reads []read
	for _, r := range must(s.ReadFastq("reads.fastq")).Records() {
		reads = append(reads, read{r["id"].(string), r["seq"].(biolang.DNA), r["quality"].(string)})
	}
	first := reads[0]
	fmt.Printf("reads %d\n", len(reads))
	fmt.Printf("first %s length %d\n", first.id, len(first.seq))
	fmt.Printf("starts %s\n", first.seq[:20])

	// Step 2: the quality letters are scores
	scores := must(s.ParseQual(first.quality))
	fmt.Printf("letters %s\n", first.quality[:10])
	fmt.Print("scores")
	for _, q := range scores[:10] {
		fmt.Printf(" %v", q)
	}
	fmt.Println()

	// Step 3: what a score means
	for _, q := range []float64{10, 20, 30} {
		fmt.Printf("Q%.0f chance of error %.4f\n", q, math.Pow(10, -q/10))
	}

	// Step 4: the mean quality of each read
	var means []float64
	for _, r := range reads {
		means = append(means, must(s.MeanPhred(r.quality)))
	}
	for i := 0; i < 5; i++ {
		fmt.Printf("%s mean quality %.2f\n", reads[i].id, means[i])
	}

	// Step 5: how many reads are good
	var low, middle, high int
	for _, m := range means {
		switch {
		case m < 20:
			low++
		case m < 30:
			middle++
		default:
			high++
		}
	}
	fmt.Printf("below 20: %d\n", low)
	fmt.Printf("20 to 30: %d\n", middle)
	fmt.Printf("30 or more: %d\n", high)

	// Step 6: trim the bad end of each read
	var trimmed []string // the quality that is left
	var cutReads, cutBases int
	for _, r := range reads {
		left := must(s.TrimQuality(r.quality, 20)).(string)
		trimmed = append(trimmed, left)
		if len(left) < len(r.quality) {
			cutReads++
			cutBases += len(r.quality) - len(left)
		}
	}
	fmt.Printf("read005 %d bases, %d after trimming\n", len(reads[4].quality), len(trimmed[4]))
	fmt.Printf("reads trimmed %d\n", cutReads)
	fmt.Printf("bases removed %d\n", cutBases)

	// Step 7: keep the reads that are long and good enough
	var kept []read
	for i, r := range reads {
		left := trimmed[i]
		if len(left) >= 50 && must(s.MeanPhred(left)) >= 25 {
			kept = append(kept, read{r.id, r.seq[:len(left)], left})
		}
	}
	fmt.Printf("kept %d of %d\n", len(kept), len(reads))

	// Step 8: before and after
	report := func(name string, all []read) {
		var bases, total float64
		for _, r := range all {
			bases += float64(len(r.quality))
			total += must(s.MeanPhred(r.quality)) * float64(len(r.quality))
		}
		fmt.Printf("%s reads %d bases %.0f mean quality %.2f\n", name, len(all), bases, total/bases)
	}
	report("before", reads)
	report("after", kept)
	var gc float64
	for _, r := range kept {
		gc += must(s.GcContent(r.seq))
	}
	fmt.Printf("GC content %.2f%%\n", gc/float64(len(kept))*100)

	// Step 9: save the clean reads
	clean := biolang.Table{Columns: []string{"id", "seq", "quality"}}
	for _, r := range kept {
		clean.Rows = append(clean.Rows, []any{r.id, r.seq, r.quality})
	}
	must(s.WriteFastq(clean, "clean.fastq"))
	fmt.Printf("saved %d reads\n", len(must(s.ReadFastq("clean.fastq")).Rows))
}
