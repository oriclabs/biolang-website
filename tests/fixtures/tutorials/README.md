# Tutorial CLI fixtures

Small deterministic inputs used by `scripts/check-doc-blocks.mjs` when it runs
the documentation through the native BioLang CLI. The harness overlays these
files on the compact format examples in `books/data` inside a temporary working
directory, so tutorial writes never modify the repository.

These are teaching fixtures, not biological reference datasets. Correctness is
checked through explicit expectations and structural validation; live API calls
remain a separate integration tier.
