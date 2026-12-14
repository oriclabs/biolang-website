# Knowledge graphs: the proteins around p53, as a network, from Python.
# https://biolang.dev/docs/tutorials/knowledge-graphs.html
import biolang as bl


def build(rows):
    g = bl.graph()
    for row in rows:
        g = bl.add_edge(g, row["protein_a"], row["protein_b"], {"score": row["score"]})
    return g


def show(g):
    for line in sorted(" ".join(sorted(part)) for part in bl.connected_components(g)):
        print(line)


# Step 1: which proteins touch each other
interactions = bl.read_tsv("p53_interactions.tsv").to_dicts()
print(f"{len(interactions)} interactions")

# Step 2: a graph of the surest ones
g = build(row for row in interactions if row["score"] >= 0.95)
print(f"{bl.node_count(g)} proteins, {bl.edge_count(g)} interactions")

# Step 3: the neighbours of p53
print("TP53 touches", ", ".join(bl.neighbors(g, "TP53")))
print("and BAX:", "yes" if bl.has_edge(g, "TP53", "BAX") else "no")

# Step 4: the best connected
degrees = {name: bl.degree(g, name) for name in sorted(bl.nodes(g))}
for name in sorted(degrees, key=degrees.get, reverse=True)[:3]:
    print(name, degrees[name])

# Step 5: a way through the network
print(" - ".join(bl.shortest_path(g, "RB1", "BAX")))

# Step 6: the parts it is made of
show(g)

# Step 7: the same with the less sure ones
show(build(interactions))

# Step 8: without p53
show(bl.remove_node(g, "TP53"))

# Step 9: one part by itself
repair = bl.subgraph(g, ["BRCA1", "BRCA2", "PALB2", "RAD51"])
print(f"{bl.node_count(repair)} proteins, {bl.edge_count(repair)} interactions")

# Step 10: who controls whom
controls = bl.graph(True)  # with a direction
for a, b in [("TP53", "MDM2"), ("MDM2", "TP53"), ("TP53", "CDKN1A"), ("CDKN1A", "CDK2"),
             ("CDK2", "RB1"), ("RB1", "E2F1"), ("E2F1", "CCNE1"), ("CCNE1", "CDK2")]:
    controls = bl.add_edge(controls, a, b)
print(" > ".join(bl.shortest_path(controls, "TP53", "CCNE1")))
print("back:", bl.shortest_path(controls, "CCNE1", "TP53") or "no way")
