import { defineConfig } from "astro/config";

// Astro renders the shared page frame (head, header, sidebar, footer) around
// the authored pages. Each page keeps its address: docs/x.html stays
// docs/x.html, so `format: "file"` and no trailing-slash rewriting.
// scripts/build-site.mjs lays the output over the authored tree.
export default defineConfig({
  site: "https://biolang.dev",
  outDir: "./.site-pages",
  publicDir: "./src/public",
  build: { format: "file" },
  trailingSlash: "never",
  compressHTML: false,
  devToolbar: { enabled: false },
});
