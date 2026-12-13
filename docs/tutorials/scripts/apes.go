// Comparing species: which ape is our closest relative? From Go.
// https://biolang.dev/docs/tutorials/multispecies.html
package main

import (
	"fmt"
	"log"
	"os"
	"regexp"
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

	// Step 1: read the same gene of six species
	genes := must(s.ReadFasta("primate_cytb.fa")).Records()
	human := genes[0]["seq"].(biolang.DNA)
	fmt.Printf("species %d, bases %d\n", len(genes), len(human))

	// Step 2: compare each gene with the human one
	for _, gene := range genes[1:] {
		differences := must(s.HammingDistance(human, gene["seq"]))
		same := 100 * (1 - float64(differences)/float64(len(human)))
		fmt.Printf("%s %d differences, %.1f%% the same\n", gene["id"], differences, same)
	}

	// Step 3: translate the genes
	var proteins []biolang.Protein
	for _, gene := range genes {
		proteins = append(proteins, must(s.Translate(gene["seq"], map[string]any{"table": 2})))
	}
	standard := must(s.Translate(human))
	fmt.Printf("mitochondrial code %d letters, standard code %d\n", len(proteins[0]), len(standard))

	// Step 4: compare the proteins
	var counts []string
	for i, gene := range genes[1:] {
		counts = append(counts, fmt.Sprint(gene["id"], " ", must(s.HammingDistance(proteins[0], proteins[i+1]))))
	}
	fmt.Println(strings.Join(counts, ", "))

	// Step 5: measure every pair
	distances := must(s.DistanceMatrix(must(s.ReadAlignment("primate_cytb.fa"))))
	fmt.Printf("chimpanzee to gorilla %.4f\n", must(s.MatrixAt(distances, 1, 2)))

	// Step 6: build the tree
	joined := must(s.TreeReroot(must(s.NeighborJoining(distances)), "macaque"))
	tree := must(s.ToNewick(must(s.TreeLadderize(joined))))
	fmt.Println(regexp.MustCompile(":[0-9.]+").ReplaceAllString(tree, ""))

	// Step 7: draw the tree
	picture := must(s.PhyloTree(tree, map[string]any{"title": "Cytochrome b of six primates"}))
	must(s.SaveSvg(picture, "tree.svg"))
}
