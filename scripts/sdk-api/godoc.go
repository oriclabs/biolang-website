// Prints the documented API of one Go package as JSON, for
// scripts/generate-sdk-api.mjs: go/doc's view of it (exported names only),
// with each declaration printed as gofmt would and the file it is in.
//
//	go run scripts/sdk-api/godoc.go <package directory>
package main

import (
	"bytes"
	"encoding/json"
	"go/ast"
	"go/doc"
	"go/parser"
	"go/printer"
	"go/token"
	"os"
	"path/filepath"
	"sort"
	"strings"
)

type item struct {
	Name    string `json:"name"`
	Kind    string `json:"kind"`
	Decl    string `json:"decl"`
	Doc     string `json:"doc"`
	File    string `json:"file"`
	Recv    string `json:"recv,omitempty"`
	Funcs   []item `json:"funcs,omitempty"`
	Methods []item `json:"methods,omitempty"`
	Names   []string `json:"names,omitempty"`
}

type output struct {
	Name   string `json:"name"`
	Import string `json:"import"`
	Doc    string `json:"doc"`
	Consts []item `json:"consts"`
	Vars   []item `json:"vars"`
	Funcs  []item `json:"funcs"`
	Types  []item `json:"types"`
}

var fset = token.NewFileSet()

func print(node any) string {
	var b bytes.Buffer
	(&printer.Config{Mode: printer.UseSpaces | printer.TabIndent, Tabwidth: 8}).Fprint(&b, fset, node)
	return b.String()
}

func file(pos token.Pos) string { return filepath.Base(fset.Position(pos).Filename) }

func funcItem(f *doc.Func) item {
	decl := *f.Decl
	decl.Body = nil
	decl.Doc = nil
	return item{Name: f.Name, Kind: "func", Decl: print(&decl), Doc: f.Doc, File: file(f.Decl.Pos()), Recv: f.Recv}
}

func valueItems(values []*doc.Value, kind string) []item {
	out := []item{}
	for _, v := range values {
		decl := *v.Decl
		decl.Doc = nil
		out = append(out, item{Name: strings.Join(v.Names, ", "), Kind: kind, Decl: print(&decl), Doc: v.Doc, File: file(v.Decl.Pos()), Names: v.Names})
	}
	return out
}

func main() {
	dir := os.Args[1]
	entries, err := os.ReadDir(dir)
	if err != nil {
		panic(err)
	}
	var files []*ast.File
	for _, e := range entries {
		name := e.Name()
		if e.IsDir() || !strings.HasSuffix(name, ".go") || strings.HasSuffix(name, "_test.go") {
			continue
		}
		f, err := parser.ParseFile(fset, filepath.Join(dir, name), nil, parser.ParseComments)
		if err != nil {
			panic(err)
		}
		files = append(files, f)
	}
	sort.Slice(files, func(i, j int) bool { return fset.File(files[i].Pos()).Name() < fset.File(files[j].Pos()).Name() })
	pkg, err := doc.NewFromFiles(fset, files, "")
	if err != nil {
		panic(err)
	}
	out := output{Name: pkg.Name, Doc: pkg.Doc, Consts: []item{}, Vars: []item{}, Funcs: []item{}, Types: []item{}}
	out.Consts = valueItems(pkg.Consts, "const")
	out.Vars = valueItems(pkg.Vars, "var")
	for _, f := range pkg.Funcs {
		out.Funcs = append(out.Funcs, funcItem(f))
	}
	for _, t := range pkg.Types {
		decl := *t.Decl
		decl.Doc = nil
		text := t.Doc
		if text == "" && t.Decl.Doc != nil {
			// One of a group, as in type ( DNA string; RNA string ): the
			// group's comment is the documentation.
			text = t.Decl.Doc.Text()
		}
		ti := item{Name: t.Name, Kind: "type", Decl: print(&decl), Doc: text, File: file(t.Decl.Pos())}
		for _, f := range t.Funcs {
			ti.Funcs = append(ti.Funcs, funcItem(f))
		}
		for _, m := range t.Methods {
			ti.Methods = append(ti.Methods, funcItem(m))
		}
		ti.Funcs = append(ti.Funcs, append(valueItems(t.Consts, "const"), valueItems(t.Vars, "var")...)...)
		out.Types = append(out.Types, ti)
	}
	enc := json.NewEncoder(os.Stdout)
	enc.SetEscapeHTML(false)
	enc.SetIndent("", " ")
	if err := enc.Encode(out); err != nil {
		panic(err)
	}
}
