// Knowledge graphs: the proteins around p53, as a network, from Go.
// https://biolang.dev/docs/tutorials/knowledge-graphs.html
package main

import (
	"fmt"
	"log"
	"os"
	"slices"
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

// texts makes strings of a list of names.
func texts(list any) []string {
	var names []string
	for _, name := range list.([]any) {
		names = append(names, name.(string))
	}
	return names
}

// build makes a graph with an edge for each row.
func build(s *biolang.Session, rows any) map[string]any {
	a, b := must(s.Col(rows, "protein_a")), must(s.Col(rows, "protein_b"))
	scores := must(s.Col(rows, "score"))
	g := must(s.Graph())
	for i := range a {
		g = must(s.AddEdge(g, a[i], b[i], map[string]any{"score": scores[i]}))
	}
	return g
}

// show prints the parts of a graph, a line for each.
func show(s *biolang.Session, g any) {
	var lines []string
	for _, part := range must(s.ConnectedComponents(g)).([]any) {
		names := texts(part)
		slices.Sort(names)
		lines = append(lines, strings.Join(names, " "))
	}
	slices.Sort(lines)
	fmt.Println(strings.Join(lines, "\n"))
}

func main() {
	// BIOLANG_LIBRARY is the path of the C library you downloaded.
	lib := must(biolang.Open(os.Getenv("BIOLANG_LIBRARY")))
	s := must(lib.Session())
	defer s.Close()

	// Step 1: which proteins touch each other
	interactions := must(s.ReadTsv("p53_interactions.tsv"))
	fmt.Printf("%d interactions\n", must(s.Nrow(interactions)))

	// Step 2: a graph of the surest ones
	g := build(s, must(s.FilterBy(interactions, "score", ">=", 0.95)))
	fmt.Printf("%d proteins, %d interactions\n", must(s.NodeCount(g)), must(s.EdgeCount(g)))

	// Step 3: the neighbours of p53
	fmt.Println("TP53 touches", strings.Join(texts(must(s.Neighbors(g, "TP53"))), ", "))
	answer := "no"
	if must(s.HasEdge(g, "TP53", "BAX")) {
		answer = "yes"
	}
	fmt.Println("and BAX:", answer)

	// Step 4: the best connected
	names := texts(must(s.Nodes(g)))
	slices.Sort(names)
	degrees := map[string]int64{}
	for _, name := range names {
		degrees[name] = must(s.Degree(g, name))
	}
	slices.SortStableFunc(names, func(a, b string) int { return int(degrees[b] - degrees[a]) })
	for _, name := range names[:3] {
		fmt.Println(name, degrees[name])
	}

	// Step 5: a way through the network
	fmt.Println(strings.Join(texts(must(s.ShortestPath(g, "RB1", "BAX"))), " - "))

	// Step 6: the parts it is made of
	show(s, g)

	// Step 7: the same with the less sure ones
	show(s, build(s, interactions))

	// Step 8: without p53
	show(s, must(s.RemoveNode(g, "TP53")))

	// Step 9: one part by itself
	repair := must(s.Subgraph(g, []string{"BRCA1", "BRCA2", "PALB2", "RAD51"}))
	fmt.Printf("%d proteins, %d interactions\n", must(s.NodeCount(repair)), must(s.EdgeCount(repair)))

	// Step 10: who controls whom
	controls := must(s.Graph(true)) // with a direction
	for _, pair := range [][2]string{{"TP53", "MDM2"}, {"MDM2", "TP53"}, {"TP53", "CDKN1A"}, {"CDKN1A", "CDK2"},
		{"CDK2", "RB1"}, {"RB1", "E2F1"}, {"E2F1", "CCNE1"}, {"CCNE1", "CDK2"}} {
		controls = must(s.AddEdge(controls, pair[0], pair[1]))
	}
	fmt.Println(strings.Join(texts(must(s.ShortestPath(controls, "TP53", "CCNE1"))), " > "))
	back := "no way"
	if way := must(s.ShortestPath(controls, "CCNE1", "TP53")); way != nil {
		back = strings.Join(texts(way), " > ")
	}
	fmt.Println("back:", back)
}
