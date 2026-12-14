# Databases: one mutation, the one behind sickle cell, in six of them, from Python.
# https://biolang.dev/docs/tutorials/databases.html
import biolang as bl

# Step 1: the gene at NCBI
found = bl.ncbi_search("gene", "HBB[sym] AND human[orgn]", 5)  # a list of ids
for gene in bl.ncbi_summary(found, "gene"):
    print(f"{gene['uid']} {gene['name']} {gene['maplocation']} {gene['description']}")

# Step 2: its place in the genome, from Ensembl
gene = bl.ensembl_symbol("human", "HBB")
strand = "forward" if gene["strand"] == 1 else "reverse"
print(f"{gene['id']} chromosome {gene['chromosome']}, {strand} strand")
print(f"main transcript {gene['canonical_transcript']}")

# Step 3: the bases that code for the protein
cds = bl.ensembl_sequence(gene["canonical_transcript"], "cds")["seq"]
print(f"{len(cds)} bases {cds[:21]} ... {cds[-3:]}")

# Step 4: translate them, and compare with the protein in UniProt
protein = str(bl.translate(bl.dna(cds))).rstrip("*")
fasta = bl.uniprot_fasta("P68871")
same = protein == "".join(fasta.splitlines()[1:])  # without the header line
print(f"{len(protein)} amino acids {protein[:10]} same as UniProt: {'yes' if same else 'no'}")

# Step 5: what the protein does
entry = bl.uniprot_entry("P68871")
print(f"{entry['name']}, {entry['organism']}")
print(entry["function"])

# Step 6: change one base, A to T, and translate again
changed = cds[:19] + "T" + cds[20:]
sickle = str(bl.translate(bl.dna(changed)))
print(f"codon 7 {cds[18:21]} to {changed[18:21]}")
print(f"amino acid 7 {protein[6]} to {sickle[6]}")

# Step 7: what Ensembl predicts for the same change in the genome
variant = bl.ensembl_vep("11:g.5227002T>A")[0]
for effect in variant["transcript_consequences"]:
    if effect["transcript_id"] == gene["canonical_transcript"]:
        print(f"{variant['allele_string']} {', '.join(effect['consequences'])} {effect['impact']}")

# Step 8: what UniProt knows about that place
for feature in bl.uniprot_features("P68871"):
    if feature["type"] == "Natural variant" and feature["location"] == "7..7":
        print(feature["description"])

# Step 9: the KEGG pathways the gene is in
for link in bl.kegg_link("pathway", "hsa:3043"):
    pathway = link["target"].removeprefix("path:")
    name = bl.kegg_get(pathway).splitlines()[1]  # the second line of the entry
    print(f"{pathway} {name.removeprefix('NAME').strip()}")

# Step 10: the structure of the changed protein, and the paper that found the difference
structure = bl.pdb_entry("2HBS")
print(f"{structure['title']}, {structure['resolution']} angstrom")
paper = bl.ncbi_summary("13369537", "pubmed")[0]
print(f"{paper['source']} {paper['pubdate'][:4]}: {paper['title']}")
