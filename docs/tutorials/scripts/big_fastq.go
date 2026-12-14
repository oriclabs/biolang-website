// A big FASTQ file: go through it in batches, without loading it, from Go.
// https://biolang.dev/docs/tutorials/streaming.html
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

const path = "many_reads.fastq"

// inBatches gives do the file's reads, size at a time, until it returns false.
func inBatches(s *biolang.Session, size int, do func(batch []any) bool) {
	reads := must(s.Fastq(path))
	for {
		batch := must(s.StreamTake(reads, size))
		if len(batch) == 0 || !do(batch) { // empty at the end of the file
			return
		}
	}
}

func main() {
	// BIOLANG_LIBRARY is the path of the C library you downloaded.
	lib := must(biolang.Open(os.Getenv("BIOLANG_LIBRARY")))
	s := must(lib.Session())
	defer s.Close()

	// Step 1: open the file and take a few reads
	reads := must(s.Fastq(path))                     // opens the file, reads nothing yet
	for i, r := range must(s.StreamTake(reads, 3)) { // reads three
		fmt.Print([]string{"first ", ", ", ", "}[i], r.(map[string]any)["id"])
	}
	fmt.Println()
	fmt.Println("next", must(s.StreamTake(reads, 1))[0].(map[string]any)["id"])

	// Step 2: go through the whole file in batches
	var batches, count int
	var bases int64
	inBatches(s, 2000, func(batch []any) bool {
		batches++
		count += len(batch)
		for _, r := range batch {
			bases += r.(map[string]any)["length"].(int64)
		}
		return true
	})
	fmt.Printf("batches %d\n", batches)
	fmt.Printf("reads %d bases %d\n", count, bases)

	// Step 3: does anything change along the file?
	number := 0
	inBatches(s, 2000, func(batch []any) bool {
		number++
		report := must(s.QcReport(batch))
		fmt.Printf("batch %d mean quality %.2f GC %.1f%%\n", number, report["mean_quality"], report["gc_mean"].(float64)*100)
		return true
	})

	// Step 4: stop as soon as you have the answer
	inBatches(s, 1000, func(batch []any) bool {
		for _, r := range batch {
			read := r.(map[string]any)
			if must(s.GcContent(read["seq"])) >= 0.7 {
				fmt.Printf("first read with 70%% GC %s\n", read["id"])
				return false
			}
		}
		return true
	})

	// Step 5: keep the good reads, from file to file
	limits := map[string]any{"min_len": 60, "min_quality": 25}
	result := must(s.FilterReads(path, "good.fastq", limits))
	fmt.Printf("kept %d of %d\n", result["passed"], result["total"])
	fmt.Printf("too short %d low quality %d\n", result["too_short"], result["low_quality"])

	// Step 6: check the new file
	stats := must(s.FastqStats("good.fastq"))
	fmt.Printf("reads %d bases %d shortest %d\n", stats["n_reads"], stats["total_bases"], stats["min_length"])
}
