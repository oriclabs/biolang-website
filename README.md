# BioLang Website

This repository owns the source and deployment of [biolang.dev](https://biolang.dev).
It deliberately does not own the BioLang implementation or applied learning
material.

| Repository | Owns |
|---|---|
| [`oriclabs/biolang`](https://github.com/oriclabs/biolang) | Compiler, runtime, CLI, packages, desktop workbench, language reference, and browser WASM |
| [`oriclabs/biolang-workflows`](https://github.com/oriclabs/biolang-workflows) | Examples, practical courses, notebooks, workflows, benchmarks, and independent validation |
| `oriclabs/biolang-website` | Static pages, website components, browser tests, custom domain, and deployment |

## How publication works

The Pages workflow checks out the three repositories and `oriclabs/biolang-statistics`. It uses this repository
as the static shell, then builds and stages:

- the language reference, workbench, WASM runtime, and example packs from
  `biolang`;
- practical courses and learning material from `biolang-workflows`;
- the assembled site, deployed to Cloudflare Pages (project `biolang`).

Generated learning sites, packs, WASM, and workbench bundles are ignored here. They are
never hand-edited and do not create large generated diffs in any source
repository.

Publication runs after a website change, on a six-hour schedule to pick up
source changes, and on demand. The manual workflow accepts exact branches,
tags, or commit hashes for both source repositories.

## Local development

Needs Node 22.12 or newer.

```bash
npm ci
npm run build    # writes the site to dist/
npm run serve    # serves dist/ on http://localhost:3000
```

`npm run dev` does both. `npm run build:css` rebuilds only the stylesheet.

### How a page is built

Pages are written as plain HTML in this repository, at the address they are
served from. A page asks for the shared frame with three markers:

```html
<div data-component="header" data-base-path="."></div>
<div data-component="nav" data-base-path="."></div>      <!-- sidebar, documentation pages -->
<div data-component="footer" data-base-path="."></div>
```

The build (`scripts/build-site.mjs`) runs Tailwind, then Astro, which renders
each page that has those markers through `src/layouts/Page.astro` and fills
them from `src/components/` (`Header`, `Sidebar`, `Footer`). The result is laid
over a copy of the tree in `dist/`, so no address changes. The build fails if a
marker is left unfilled.

- Top navigation: `src/data/site.json`
- Documentation sidebar: `src/data/nav.json`
- Colours, type, spacing and icons: `design/` (edit `design/tokens.json`, then
  `node design/build.mjs`; it refuses any text colour below WCAG AA)

### Checks

```bash
npm run test:links       # every internal link resolves
npm run test:contrast    # every page, light and dark, meets WCAG AA (needs dist/)
npx playwright test      # browser tests, served from dist/
npm run test:notebook    # notebook format and runtime
```

`dist/` holds the authored pages only. The generated learning sites, playground
runtime, packs, and workbench are present only in a fully assembled deployment
unless you stage them from adjacent BioLang checkouts.

## License

MIT. See [LICENSE](LICENSE).
