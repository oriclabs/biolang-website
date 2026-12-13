// Proteins: haemoglobin, and the one change behind sickle cell, from Go.
// https://biolang.dev/docs/tutorials/protein-analysis.html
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

	// Step 1: read the proteins
	proteins := must(s.ReadFasta("haemoglobin.fasta"))
	var names []string
	var seqs []biolang.Protein
	for _, p := range proteins.Records() {
		name := strings.Split(p["id"].(string), "|")[2] // sp|P68871|HBB_HUMAN
		names = append(names, name)
		seqs = append(seqs, p["seq"].(biolang.Protein))
		fmt.Printf("%s %v amino acids\n", name, p["length"])
	}
	alpha, beta, mouse := seqs[0], seqs[1], seqs[2]

	// Step 2: what is it made of?
	letters := must(s.Frequencies(must(s.Chars(beta))))
	fmt.Printf("leucine %v histidine %v cysteine %v\n", letters["L"], letters["H"], letters["C"])

	// Step 3: weight and charge
	var properties []map[string]any
	for i, seq := range seqs {
		p := must(s.ProteinProperties(seq))
		properties = append(properties, p)
		fmt.Printf("%s %.1f kDa, isoelectric point %.2f\n", names[i], p["molecular_weight"].(float64)/1000, p["isoelectric_point"])
	}

	// Step 4: find a letter
	var places []string
	for _, p := range must(s.FindMotif(beta, "C")) { // counted from 0
		places = append(places, fmt.Sprint(p.(int64)+1))
	}
	fmt.Printf("cysteines at %s\n", strings.Join(places, ", "))

	// Step 5: make the sickle cell change
	sickle := beta[:6] + "V" + beta[7:]
	fmt.Printf("healthy %s\n", beta[:10])
	fmt.Printf("sickle  %s\n", sickle[:10])

	// Step 6: what does the change do?
	blosum := must(s.ScoreMatrix("blosum62"))
	fmt.Printf("score E to V %.0f, E to D %.0f\n",
		must(s.SubstitutionScore(blosum, "E", "V")), must(s.SubstitutionScore(blosum, "E", "D")))
	changed := must(s.ProteinProperties(sickle))
	fmt.Printf("charge %.2f to %.2f\n", properties[1]["charge"], changed["charge"])
	fmt.Printf("hydropathy %.3f to %.3f\n", properties[1]["gravy"], changed["gravy"])

	// Step 7: align the two chains
	both := must(s.Align(alpha, beta, "global", 0, 0, -1, -10, "blosum62"))
	fmt.Printf("alpha and beta score %v\n", both["score"])

	// Step 8: compare with the mouse
	species := must(s.Align(beta, mouse, "global", 0, 0, -1, -10, "blosum62"))
	a, b := species["aligned1"].(string), species["aligned2"].(string)
	var differences []string
	for i := range a {
		if a[i] != b[i] {
			differences = append(differences, fmt.Sprintf("%c%d%c", a[i], i+1, b[i]))
		}
	}
	fmt.Printf("human and mouse score %v, same %d of %d\n", species["score"], len(a)-len(differences), len(a))
	fmt.Printf("first differences %s\n", strings.Join(differences[:5], " "))

	// Step 9: save a table
	table := biolang.Table{Columns: []string{"name", "weight"}}
	for i, name := range names {
		table.Rows = append(table.Rows, []any{name, properties[i]["molecular_weight"]})
	}
	must(s.WriteCsv(table, "proteins.csv"))
	fmt.Printf("saved %d rows\n", len(must(s.ReadCsv("proteins.csv")).(biolang.Table).Rows))
}
