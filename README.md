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

The Pages workflow checks out all three repositories. It uses this repository
as the static shell, then builds and stages:

- the language reference, workbench, WASM runtime, and example packs from
  `biolang`;
- practical courses and learning material from `biolang-workflows`;
- the assembled site as one GitHub Pages artifact.

Generated learning sites, packs, WASM, and workbench bundles are ignored here. They are
never hand-edited and do not create large generated diffs in any source
repository.

Publication runs after a website change, on a six-hour schedule to pick up
source changes, and on demand. The manual workflow accepts exact branches,
tags, or commit hashes for both source repositories.

## Local static development

```bash
npm ci
npm run build
npm run serve
```

That serves the authored static pages. The generated learning sites, playground runtime,
packs, and workbench are present only in a fully assembled deployment unless
you stage them from adjacent BioLang checkouts.

## License

MIT. See [LICENSE](LICENSE).
