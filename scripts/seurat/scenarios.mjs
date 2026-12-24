// The scenarios of docs/seurat/single-cell.html. Each BioLang block is a whole script; run-scenarios.mjs runs them all.
const start = `import "singlecell" as sc

fn prepared(folder) {
    let cells = sc.filter_genes(sc.load(folder, true), 3)
    let found = sc.variable_genes(sc.normalize(cells), 2000)
    sc.run_pca(sc.scale(found), 50, true)
}`;
export const scenarios = [
{ id: "one-sample", title: "One sample", picture: "DimPlot", alt: "UMAP map of nine kinds of blood cells", caption: "The map this script draws, with the clusters named by their marker genes.",
  when: "You have one tube of cells and want to know which kinds of cells are in it. Every other scenario builds on these steps.",
  steps: ["Leave out cells with few genes (often empty droplets), very many genes (often two cells) or a lot of mitochondrial RNA (often dying).", "Normalise, choose the genes that vary, and scale them.", "Find components, neighbours and clusters, and draw a map.", "Look for the genes that mark each cluster, and name the clusters by them."],
  careful: "The limits of 200 and 2,500 genes and 5% mitochondrial RNA suit this blood sample. Look at your own violin plots before you choose yours.",
  r: `library(Seurat)
pbmc <- CreateSeuratObject(Read10X("pbmc3k"), min.cells = 3, min.features = 200)
pbmc[["percent.mt"]] <- PercentageFeatureSet(pbmc, pattern = "^MT-")
pbmc <- subset(pbmc, nFeature_RNA > 200 & nFeature_RNA < 2500 & percent.mt < 5)
pbmc <- NormalizeData(pbmc)
pbmc <- FindVariableFeatures(pbmc)
pbmc <- ScaleData(pbmc)
pbmc <- RunPCA(pbmc)
pbmc <- FindNeighbors(pbmc, dims = 1:10)
pbmc <- FindClusters(pbmc, resolution = 0.5)
pbmc <- RunUMAP(pbmc, dims = 1:10)
markers <- FindAllMarkers(pbmc, only.pos = TRUE)
DimPlot(pbmc)`,
  bl: `import "singlecell" as sc

let raw = sc.filter_genes(sc.load("pbmc3k", true), 3)
let qc = cell_qc(raw.matrix, raw.genes)
let genes = col(qc, "n_genes")
let mito = col(qc, "pct_mito")
let good = range(0, len(genes)) |> filter(|i| genes[i] > 200 && genes[i] < 2500 && mito[i] < 5)

let pbmc = sc.normalize(sc_subset_cells(raw, good))
let pbmc = sc.scale(sc.variable_genes(pbmc, 2000))
let pbmc = sc.run_pca(pbmc, 50, true)
let pbmc = sc.neighbors(pbmc, 20, true, 10, true)
let pbmc = sc.cluster_louvain(pbmc, 20, 0.5)
let pbmc = sc.run_umap(pbmc, 10, 30, 0.3, 42, true)

let markers = sc.find_all_markers(pbmc, 0.01, 0.1, true)
println(markers |> take(5) |> to_table())
sc.seurat_dim_plot(pbmc.umap, pbmc.clusters, "", {axis: "umap"}) |> save_svg("map.svg")` },
{ id: "cell-cycle", title: "Cells that are dividing", picture: null,
  when: "Clusters split by S and G2M genes rather than by kind of cell. Common in tumours, embryos and cell lines.",
  steps: ["Score every cell for genes of the S phase and of the G2M phase.", "Look whether the clusters follow the scores.", "If they do and you do not want them to, take the scores out when you scale."],
  careful: "Do not take the cell cycle out if division is part of your question, for example when one kind of cell divides and another does not.",
  r: `pbmc <- CellCycleScoring(pbmc, s.features = cc.genes$s.genes, g2m.features = cc.genes$g2m.genes)
table(pbmc$Phase)
pbmc <- ScaleData(pbmc, vars.to.regress = c("S.Score", "G2M.Score"))
pbmc <- RunPCA(pbmc)`,
  bl: `${start}

let pbmc = prepared("pbmc3k")
# A few genes of each phase; the lists of Tirosh et al. 2016 have 43 and 54.
let s_genes = ["MCM5", "PCNA", "TYMS", "MCM2", "MCM4", "RRM1", "UNG", "GINS2"]
let g2m_genes = ["HMGB2", "CKS2", "TOP2A", "NUSAP1", "UBE2C", "BIRC5", "CKS1B", "MKI67"]
let places = |names| names |> map(|g| index_of(pbmc.genes, g)) |> filter(|i| i >= 0)

let scored = sc.cell_cycle(pbmc, places(s_genes), places(g2m_genes))
let cycle = scored.cell_cycle_info
println(frequencies(cycle |> map(|c| c.phase)))

let phases = {s: cycle |> map(|c| c.s_score), g2m: cycle |> map(|c| c.g2m_score)}
let even = sc.run_pca(sc.scale(scored, 10.0, phases), 50, true)
println(len(even.pca_scores))` },
{ id: "several-samples", title: "Several samples", picture: null,
  when: "The same kinds of cells come from several donors, days or machines, and on the map the cells lie by sample instead of by kind.",
  steps: ["Join the samples and work out components for all cells.", "Look at the map first. If the kinds of cells already lie together, stop here.", "Otherwise bring the samples together in the components, and cluster on those."],
  careful: "Joining can also hide true differences, such as a kind of cell that only one sample has. Find clusters on the joined components, but test genes on the counts.",
  r: `both <- merge(control, treated)
both <- NormalizeData(both) |> FindVariableFeatures() |> ScaleData() |> RunPCA()
both <- IntegrateLayers(both, method = CCAIntegration, orig.reduction = "pca",
                        new.reduction = "joined")
both <- FindNeighbors(both, reduction = "joined", dims = 1:20)
both <- FindClusters(both, resolution = 0.5)`,
  bl: `import "singlecell" as sc

let one = sc.load("control", true)
let two = sc.load("treated", true)
let both = sc.merge(one, two, "control", "treated")
let both = sc.scale(sc.variable_genes(sc.normalize(both), 2000))
let both = sc.run_pca(both, 50, true)

# method is "cca", "rpca" (quicker, more careful) or "joint"
let joined = sc.integrate_layers(both, both.batch_ids, {method: "cca", dims: 20})
let both = {...both, integrated_embedding: joined}
let both = sc.cluster_louvain(sc.neighbors(both, 20, true, 20, true), 20, 0.5)
println(frequencies(both.clusters))` },
{ id: "two-conditions", title: "Comparing conditions", picture: null,
  when: "You have treated and untreated samples and ask which genes change in each kind of cell.",
  steps: ["Join the samples as above, so that each kind of cell is one cluster.", "Find markers that hold in both conditions, to name the clusters.", "Add up the counts of each donor and kind of cell, and test donors against donors."],
  careful: "Cells of one donor are not independent. A test of cells against cells calls far too many genes changed. Use at least three donors for each condition; with one each there is no sound test.",
  r: `FindConservedMarkers(both, ident.1 = "B", grouping.var = "condition")
sums <- AggregateExpression(both, group.by = c("condition", "donor", "cell_type"),
                            return.seurat = TRUE)
FindMarkers(sums, ident.1 = "B_treated", ident.2 = "B_control", test.use = "DESeq2")`,
  bl: `import "singlecell" as sc

let both = sc.normalize(sc.merge(sc.load("control", true), sc.load("treated", true), "control", "treated"))
let both = sc.run_pca(sc.scale(sc.variable_genes(both, 2000)), 50, true)
let both = sc.cluster_louvain(sc.neighbors(both, 20, true, 10, true), 20, 0.5)

# Here the donors are made up from the cell numbers; use your own list.
let donors = range(0, both.n_cells) |> map(|i| f"donor{i % 3 + 1}")
let kept = sc.find_conserved_markers(both, 0, both.batch_ids)
println(kept |> take(3) |> to_table())

let kinds = both.clusters |> map(|c| str(c))
let changed = sc.paired_pseudobulk_de(both, donors, both.batch_ids, kinds, "0", "treated", "control")
println(changed |> take(5) |> to_table())` },
{ id: "reference", title: "Naming cells from a reference", picture: null,
  when: "Someone has already named the cells of a similar tissue, and you want those names for your own cells.",
  steps: ["Prepare the reference and your cells in the same way.", "Find pairs of cells, one of each, that are each other's nearest.", "Carry the names over, and look at the score of each cell.", "Place your cells on the map of the reference, which does not move."],
  careful: "Every cell gets a name, also a kind of cell that the reference does not have. Treat scores under about 0.75 as unknown, and look at the mapping score.",
  r: `anchors <- FindTransferAnchors(reference, query, dims = 1:30, reference.reduction = "pca")
query <- MapQuery(anchors, query, reference, refdata = list(kind = "cell_type"),
                  reference.reduction = "pca", reduction.model = "umap")
table(query$predicted.kind)
MappingScore(anchors)`,
  bl: `${start}

let reference = prepared("reference")
let reference = sc.cluster_louvain(sc.neighbors(reference, 20, true, 10, true), 20, 0.5)
let reference = sc.run_umap(reference, 30, 30, 0.3, 42, true)
let query = sc.normalize(sc.load("query", true))
# Both need the genes of the reference, in its order.
let place = range(0, len(query.genes)) |> group_by(|i| query.genes[i])
let query = sc_subset_genes(query, reference.genes |> map(|g| place[g][0]))

let anchors = sc.transfer_anchors(reference, query)
let names = sc.transfer_labels(anchors, reference.clusters |> map(|c| f"group {c}"))
println(frequencies(sc.confident_labels(names, 0.75)))
println(quantile(sc.mapping_fit(anchors), [0.1, 0.5, 0.9]))

let places = sc.place_on_umap(anchors, reference.umap)
println(dim(places))` },
{ id: "rna-protein", title: "RNA and proteins (CITE-seq)", picture: null,
  when: "Antibodies with barcodes were counted in the same cells. Proteins tell some kinds of cells apart, such as CD4 and CD8 T cells, better than RNA does.",
  steps: ["Prepare the RNA as for one sample.", "Normalise the proteins by the centred log ratio, and scale them.", "Find neighbours by both, with a weight for each cell.", "Cluster and draw the map from those neighbours."],
  careful: "With fewer than about 20 proteins use the scaled proteins themselves, as here. With a large panel work out components for them too.",
  r: `cbmc <- NormalizeData(cbmc, assay = "ADT", normalization.method = "CLR", margin = 2)
cbmc <- ScaleData(cbmc, assay = "ADT") |> RunPCA(assay = "ADT", reduction.name = "apca")
cbmc <- FindMultiModalNeighbors(cbmc, reduction.list = list("pca", "apca"),
                                dims.list = list(1:20, 1:5))
cbmc <- RunUMAP(cbmc, nn.name = "weighted.nn")
cbmc <- FindClusters(cbmc, graph.name = "wsnn", algorithm = 3)`,
  bl: `${start}

let cells = prepared("pbmc3k")
let table_of = read_csv("proteins.csv")
let names = colnames(table_of) |> drop(1)
let counts = matrix(to_records(table_of) |> map(|r| names |> map(|n| float(r[n]))))
let proteins = sc_scale(clr_transform(counts, {by: "cell"}))

let rna = matrix(cells.pca_scores |> map(|r| r |> take(20)))
let near = sc.weighted_neighbors([rna, proteins])
let cells = sc.umap_from_neighbors(cells, near)
let groups = louvain_graph(near.edges, cells.n_cells, 0.5, {method: "slm"})
println([len(cells.umap), typeof(groups)])
# The weight of the RNA in each cell; the rest is the proteins'.
println(quantile(near.weights[0], [0.1, 0.5, 0.9]))` },
{ id: "rna-atac", title: "RNA and open chromatin", picture: null,
  when: "You have open chromatin (scATAC-seq) without RNA, a named RNA reference, and one experiment in which both were measured in the same cells.",
  steps: ["The cells with both kinds of data are the bridge.", "Extend the reference over the bridge to open chromatin.", "Find anchors between the extended reference and your cells, and carry the names over."],
  careful: "The bridge must hold the kinds of cells you want to find. The first component of open chromatin follows the depth of the cell, so it is left out.",
  r: `extended <- PrepareBridgeReference(reference, bridge, reference.reduction = "pca",
                                   reference.dims = 1:30, normalization.method = "LogNormalize")
anchors <- FindBridgeTransferAnchors(extended, query, reduction = "lsiproject", dims = 2:30)
query <- MapQuery(anchors, query, extended, refdata = list(kind = "cell_type"))`,
  bl: `${start}

let reference = prepared("reference")
let reference = sc.cluster_louvain(sc.neighbors(reference, 20, true, 10, true), 20, 0.5)

let same_genes = |obj| { let place = range(0, len(obj.genes)) |> group_by(|i| obj.genes[i])
    sc_subset_genes(obj, reference.genes |> map(|g| place[g][0])) }
let bridge_rna = same_genes(sc.normalize(sc.load("multiome_rna", true)))
let peaks = |folder| { let o = sc.normalize(sc.load(folder, true))
    {...o, hvg_genes: o.genes} }

let extended = sc.prepare_bridge(reference, bridge_rna, peaks("multiome_atac"))
let anchors = sc.bridge_anchors(extended, peaks("query_atac"))
let names = sc.bridge_labels(anchors, reference.clusters |> map(|c| f"group {c}"))
println(frequencies(names.labels))` },
{ id: "hashtags", title: "Samples pooled with hashtags", picture: null,
  when: "Several samples were marked with hashtag antibodies and run in one lane, which saves money and shows cells that stuck together.",
  steps: ["Normalise the hashtag counts by the centred log ratio.", "Decide for each cell which tag it carries: one, two (a doublet) or none.", "Keep the cells with one tag."],
  careful: "Two cells of the same sample in one droplet carry one tag, so they are not found this way.",
  r: `cells <- NormalizeData(cells, assay = "HTO", normalization.method = "CLR")
cells <- HTODemux(cells, assay = "HTO", positive.quantile = 0.99)
table(cells$HTO_classification.global)
HTOHeatmap(cells, assay = "HTO")`,
  bl: `import "singlecell" as sc

let tags = read_csv("hashtags.csv")
let names = colnames(tags) |> drop(1)
let counts = names |> map(|n| col(tags, n) |> map(|v| float(v)))
# The centred log ratio, for each tag across the cells.
let values = counts |> map(|c| { let middle = exp(sum(c |> map(|v| log(1 + v))) / len(c))
    c |> map(|v| log(1 + v / middle)) })

let found = sc.demux_hashtags(counts, values, names)
println(frequencies(found.cells |> map(|c| c.kind)))` },
{ id: "screens", title: "Knock-out screens (Perturb-seq)", picture: null,
  when: "Each cell got a guide that switches one gene off, and you ask what each knock-out does.",
  steps: ["Take from each cell the average of its nearest untouched cells. What is left is the effect of the knock-out.", "Tell cells that changed from cells in which the guide did not work.", "Set the knock-outs apart with a discriminant analysis, and compare genes."],
  careful: "Guides fail in many cells. If you compare all cells with a guide, the effect looks smaller than it is.",
  r: `screen <- CalcPerturbSig(screen, gd.class = "target", nt.cell.class = "NT")
screen <- RunMixscape(screen, labels = "target", nt.class.name = "NT")
table(screen$mixscape_class.global)
PlotPerturbScore(screen, target.gene.ident = "STAT1")`,
  bl: `${start}

let screen = prepared("screen")
let targets = col(read_csv("guides.csv"), "target") |> map(|t| str(t))
let marked = sc.perturbation_signature(screen, targets |> map(|t| t == "NT"))
let found = sc.find_perturbed(marked, targets)
println(frequencies(found.classes))` },
{ id: "spatial", title: "Cells in their place", picture: "SpatialDimPlot", alt: "Clusters of spots on a slice of mouse brain", caption: "The clusters this script finds in a slice of mouse brain.",
  when: "The counts come from a slice of tissue (Visium, Xenium, MERSCOPE, CosMx and others) and you ask where kinds of cells and genes lie.",
  steps: ["Read the counts with the places, and cluster as for one sample.", "Draw the clusters and genes on the tissue.", "Look for genes that depend on place."],
  careful: "A Visium spot holds several cells, so a cluster of spots is a mixture, not a kind of cell.",
  r: `brain <- Load10X_Spatial("visium")
brain <- SCTransform(brain, assay = "Spatial") |> RunPCA() |> FindNeighbors(dims = 1:30)
brain <- FindClusters(brain)
SpatialDimPlot(brain)
SpatialFeaturePlot(brain, "Hpca")
brain <- FindSpatiallyVariableFeatures(brain, selection.method = "moransi",
                                       features = VariableFeatures(brain)[1:1000])`,
  bl: `import "singlecell" as sc
import "spatial" as spatial

let brain = spatial.load_visium("visium")
let brain = sc.sctransform(brain, 3000)
let brain = sc.run_pca(brain, 30, true)
let brain = sc.cluster_louvain(sc.neighbors(brain, 20, true, 30, true), 20, 0.8)
spatial.spatial_dim_plot(brain, brain.clusters) |> save_svg("tissue.svg")
let brain = spatial.find_spatially_variable_features(brain,
    {method: "moransi", features: brain.hvg_genes |> take(1000)})
println(spatial.spatially_variable_features(brain, "moransi") |> take(10))` },
{ id: "very-many-cells", title: "Very many cells", picture: null,
  when: "There are more cells than your computer handles in comfort, from some hundred thousand on.",
  steps: ["Draw a sketch: a few thousand cells that keep the rare kinds.", "Cluster and name the sketch.", "Carry the names and components to all cells."],
  careful: "BioLang holds the counts in memory. A sketch saves time, but all counts still have to fit once.",
  r: `obj <- SketchData(obj, ncells = 50000, method = "LeverageScore", sketched.assay = "sketch")
DefaultAssay(obj) <- "sketch"
obj <- FindVariableFeatures(obj) |> ScaleData() |> RunPCA() |> FindNeighbors(dims = 1:30)
obj <- FindClusters(obj)
obj <- ProjectData(obj, sketched.assay = "sketch", assay = "RNA", full.reduction = "pca.full",
                   sketched.reduction = "pca", refdata = list(kind = "seurat_clusters"))`,
  bl: `${start}

let all = prepared("pbmc3k")
let place = range(0, len(all.genes)) |> group_by(|i| all.genes[i])
let variable = sc_subset_genes(all, all.hvg_genes |> map(|g| place[g][0]))
let sketch = sc.sketch_cells(variable, 800).cells

let part = sc_subset_cells(sc.filter_genes(sc.load("pbmc3k", true), 3), sketch)
let part = sc.run_pca(sc.scale(sc.variable_genes(sc.normalize(part), 2000)), 50, true)
let part = sc.cluster_louvain(sc.neighbors(part, 20, true, 10, true), 20, 0.5)

let whole = sc.project_sketch(all, part, sketch, part.clusters |> map(|c| f"group {c}"))
println(frequencies(whole.labels.labels))` },
];
