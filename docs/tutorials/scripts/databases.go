// Databases: one mutation, the one behind sickle cell, in six of them, from Go.
// https://biolang.dev/docs/tutorials/databases.html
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

	// Step 1: the gene at NCBI
	found := must(s.NcbiSearch("gene", "HBB[sym] AND human[orgn]", 5)) // ids
	for _, item := range must(s.NcbiSummary(found, "gene")) {
		g := item.(map[string]any)
		fmt.Println(g["uid"], g["name"], g["maplocation"], g["description"])
	}

	// Step 2: its place in the genome, from Ensembl
	gene := must(s.EnsemblSymbol("human", "HBB"))
	strand := "reverse"
	if gene["strand"] == int64(1) {
		strand = "forward"
	}
	fmt.Printf("%v chromosome %v, %s strand\n", gene["id"], gene["chromosome"], strand)
	fmt.Println("main transcript", gene["canonical_transcript"])

	// Step 3: the bases that code for the protein
	cds := must(s.EnsemblSequence(gene["canonical_transcript"], "cds"))["seq"].(string)
	fmt.Printf("%d bases %s ... %s\n", len(cds), cds[:21], cds[len(cds)-3:])

	// Step 4: translate them, and compare with the protein in UniProt
	protein := strings.TrimSuffix(fmt.Sprint(must(s.Translate(biolang.DNA(cds)))), "*")
	_, letters, _ := strings.Cut(must(s.UniprotFasta("P68871")), "\n") // without the header line
	same := "no"
	if protein == strings.ReplaceAll(letters, "\n", "") {
		same = "yes"
	}
	fmt.Printf("%d amino acids %s same as UniProt: %s\n", len(protein), protein[:10], same)

	// Step 5: what the protein does
	entry := must(s.UniprotEntry("P68871"))
	fmt.Printf("%v, %v\n", entry["name"], entry["organism"])
	fmt.Println(entry["function"])

	// Step 6: change one base, A to T, and translate again
	changed := cds[:19] + "T" + cds[20:]
	sickle := fmt.Sprint(must(s.Translate(biolang.DNA(changed))))
	fmt.Printf("codon 7 %s to %s\n", cds[18:21], changed[18:21])
	fmt.Printf("amino acid 7 %c to %c\n", protein[6], sickle[6])

	// Step 7: what Ensembl predicts for the same change in the genome
	variant := must(s.EnsemblVep("11:g.5227002T>A"))[0].(map[string]any)
	for _, item := range variant["transcript_consequences"].([]any) {
		effect := item.(map[string]any)
		if effect["transcript_id"] == gene["canonical_transcript"] {
			fmt.Println(variant["allele_string"], must(s.Join(effect["consequences"], ", ")), effect["impact"])
		}
	}

	// Step 8: what UniProt knows about that place
	for _, item := range must(s.UniprotFeatures("P68871")) {
		feature := item.(map[string]any)
		if feature["type"] == "Natural variant" && feature["location"] == "7..7" {
			fmt.Println(feature["description"])
		}
	}

	// Step 9: the KEGG pathways the gene is in
	for _, item := range must(s.KeggLink("pathway", "hsa:3043")) {
		pathway := strings.TrimPrefix(item.(map[string]any)["target"].(string), "path:")
		name := strings.Split(must(s.KeggGet(pathway)), "\n")[1] // the second line of the entry
		fmt.Println(pathway, strings.TrimSpace(strings.TrimPrefix(name, "NAME")))
	}

	// Step 10: the structure of the changed protein, and the paper that found the difference
	structure := must(s.PdbEntry("2HBS"))
	fmt.Printf("%v, %v angstrom\n", structure["title"], structure["resolution"])
	paper := must(s.NcbiSummary("13369537", "pubmed"))[0].(map[string]any)
	fmt.Printf("%v %s: %v\n", paper["source"], paper["pubdate"].(string)[:4], paper["title"])
}
