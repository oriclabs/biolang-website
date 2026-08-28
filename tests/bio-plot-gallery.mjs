#!/usr/bin/env node
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const GALLERY = path.join(ROOT, "assets", "bio-plot-gallery");
const EXPECTED = [
  "manhattan", "qq_plot", "ideogram", "circos", "hic_map", "oncoprint",
  "rainfall", "cnv_plot", "lollipop", "violin", "density", "kaplan_meier",
  "forest_plot", "roc_curve", "pca_plot", "sashimi", "clustered_heatmap",
  "sequence_logo", "phylo_tree", "venn", "upset",
];

function fail(message) {
  throw new Error(`Bio plot gallery: ${message}`);
}

const manifest = JSON.parse(await fs.readFile(path.join(GALLERY, "manifest.json"), "utf8"));
if (manifest.schema !== 1 || !Array.isArray(manifest.plots)) fail("unsupported manifest");
if (manifest.plots.length !== EXPECTED.length) {
  fail(`expected ${EXPECTED.length} plots, found ${manifest.plots.length}`);
}

const ids = manifest.plots.map((plot) => plot.id);
if (new Set(ids).size !== ids.length) fail("plot ids are not unique");
for (const id of EXPECTED) if (!ids.includes(id)) fail(`missing ${id}`);

const html = await fs.readFile(path.join(ROOT, "docs", "builtins", "bio-plots.html"), "utf8");
for (const required of ["data-plot-grid", "bio-plot-modal", "js/bio-plot-gallery.js"]) {
  if (!html.includes(required)) fail(`page is missing ${required}`);
}

for (const plot of manifest.plots) {
  if (!plot.code || !plot.description || !plot.category || !plot.section) {
    fail(`${plot.id} has incomplete metadata`);
  }
  if (!html.includes(`id="${plot.section}"`)) fail(`${plot.id} links to missing #${plot.section}`);

  const svgPath = path.join(GALLERY, `${plot.id}.svg`);
  const pngPath = path.join(GALLERY, `${plot.id}@2x.png`);
  const svg = await fs.readFile(svgPath, "utf8");
  if (!svg.startsWith("<svg") || /<script\b/i.test(svg)) fail(`${plot.id} is not a safe SVG`);
  const actualTheme = svg.match(/\bdata-biolang-theme="([^"]+)"/)?.[1] || "renderer-default";
  if (actualTheme !== plot.theme) fail(`${plot.id} theme metadata is stale`);

  const png = await sharp(pngPath).metadata();
  if (png.format !== "png" || !png.width || png.width < 1500 || !png.height) {
    fail(`${plot.id} does not have a high-resolution PNG`);
  }
}

console.log(`Bio plot gallery: ${manifest.plots.length} current SVG previews and 2x PNG downloads verified.`);
