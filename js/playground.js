// BioLang Playground — WASM-powered inline code execution for docs
// Auto-adds Run buttons to all language-biolang code blocks
// Lazy-loads WASM on first Run click (about 6 MB), then cached for session

(function () {
  'use strict';

  // ── Fetch bridge for WASM file I/O ──
  // Allows read_csv, read_fasta etc. to fetch data files from the server
  var _pageBasePath = (function() {
    var path = window.location.pathname;
    var idx = path.lastIndexOf("/");
    return idx >= 0 ? path.substring(0, idx + 1) : "/";
  })();

  window.__blFiles = window.__blFiles || {};

  if (!window.__blFetch) {
    window.__blFetch = {
      sync: function(url) {
        if (window.__blFiles && window.__blFiles[url]) {
          return window.__blFiles[url];
        }
        var fetchUrl = url;
        var isRelative = !/^https?:\/\//.test(url) && !/^\//.test(url);
        var tryPaths = isRelative
          ? [_pageBasePath + url, "/books/data/" + url.replace(/^data\//, "")]
          : [fetchUrl];

        for (var pi = 0; pi < tryPaths.length; pi++) {
          try {
            var xhr = new XMLHttpRequest();
            xhr.open("GET", tryPaths[pi], false);
            xhr.send(null);
            if (xhr.status >= 200 && xhr.status < 300) {
              window.__blFiles[url] = xhr.responseText;
              return xhr.responseText;
            }
          } catch (e) {
            // Try next path
          }
        }
        return "ERROR:404 File not found (" + url + ")";
      }
    };
  }

  // ── WASM module state ──
  var wasm = null;

  // ── Native-only call detection ──
  //
  // The WASM build ships a subset of the CLI's builtins. Rather than maintain a
  // regex allowlist (which drifted, leaving Run buttons on blocks that could
  // never work), ask the module what it actually has and name the missing
  // function in the message.
  var __blKnown = null;
  // Seeded by pages that supply their own data — an exported notebook embeds
  // the files it reads, so they are available before any catalog is fetched.
  var __blDataFiles = window.__blDataFiles || {};
  var __blAvailablePageLocals = {};
  var __blUnavailablePageLocals = {};
  function __blKnownBuiltins() {
    if (__blKnown) return __blKnown;
    if (!wasm || !wasm.list_builtins) return null;
    try {
      var arr = JSON.parse(wasm.list_builtins());
      __blKnown = {};
      (arr || []).forEach(function (b) {
        if (b && b.name) __blKnown[b.name] = true;
      });
      return __blKnown;
    } catch (e) {
      return null;
    }
  }

  // Keywords that are followed by a parenthesis and would otherwise be read as
  // calls to functions that do not exist, disabling the block.
  //
  // This list must stay in step with CALL_KEYWORDS in scripts/generate-pack-docs.mjs
  // and KEYWORDS in tests/audit_browser_claims.mjs. It did not: `then` was
  // missing here and present in both of those, so every block written as
  // `if x then (…) else …` was marked CLI Only in the browser while the docs
  // table and the browser-claims audit both said it ran. Neither of those
  // checks looks at the button, which is why the page-level Playwright sweep
  // exists.
  //
  // The list below is only what is used until the catalog arrives, or when
  // the catalog predates `keywords`. The catalog's list comes from the
  // interpreter's own lexer (wasm/builtins.json, written by
  // tests/write_wasm_builtins.mjs), so a keyword added to the language no
  // longer has to be added here as well: `unless (x)` and `guard (x)` were
  // CLI Only for exactly that reason.
  var __BL_KEYWORDS = {
    "if": 1, "for": 1, "while": 1, "fn": 1, "let": 1, "match": 1, "return": 1,
    "and": 1, "or": 1, "not": 1, "in": 1, "else": 1, "then": 1, "import": 1,
    "yield": 1, "enum": 1, "into": 1, "true": 1, "false": 1, "nil": 1,
    "try": 1, "catch": 1, "assert": 1, "dna": 1, "rna": 1, "protein": 1
  };

  // Names the snippet binds itself: let/fn, fn params, for vars, lambda params.
  function __blLocalNames(code) {
    var local = {}, m, re;
    re = /\b(?:let|fn)\s+([A-Za-z_][A-Za-z0-9_]*)/g;
    while ((m = re.exec(code))) local[m[1]] = true;
    re = /\bfn\s+[A-Za-z_][A-Za-z0-9_]*\s*\(([^)]*)\)/g;
    while ((m = re.exec(code))) {
      m[1].split(",").forEach(function (p) {
        var n = p.split("=")[0].trim();
        if (n) local[n] = true;
      });
    }
    re = /\bfor\s+([A-Za-z_][A-Za-z0-9_]*)\s+in\b/g;
    while ((m = re.exec(code))) local[m[1]] = true;
    // The bar of a pipe, |>, opens no parameters.
    var bars = code.replace(/\|>/g, '  ');
    re = /\|([^|\n]*)\|/g;
    while ((m = re.exec(bars))) {
      m[1].split(",").forEach(function (p) {
        var n = p.trim();
        if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(n)) local[n] = true;
      });
    }
    return local;
  }

  function __blTopLevelNames(code) {
    var names = {}, m;
    var re = /(?:^|\n)\s*(?:let|fn)\s+([A-Za-z_][A-Za-z0-9_]*)/g;
    while ((m = re.exec(code))) names[m[1]] = true;
    // `value |> into name` creates page state just like `let name = value`.
    // If the producing block is CLI-only, every later block that reads the
    // name must be CLI-only too. Missing this case left a Run button on the
    // protein tutorial's `sorted` consumer even though its producer depended
    // on a UniProt-only block.
    re = /\|>\s*into\s+([A-Za-z_][A-Za-z0-9_]*)/g;
    while ((m = re.exec(code))) names[m[1]] = true;
    return names;
  }

  // Blocks on a docs page share one interpreter session, so a block that uses a
  // name defined by an earlier CLI-only block cannot run either.
  //
  // The comparison is against code with comments and strings blanked out. It
  // used to run against the raw text, so prose was enough to trigger it: ITWV
  // was disabled because a comment of its own read "two motifs be found in
  // unrelated parts", and an earlier network-only block happened to define a
  // variable called `found`. Nothing in ITWV depended on it.
  function blUsesUnavailablePageLocal(code) {
    var stripped = blStripNonCode(code);
    var locals = __blLocalNames(stripped);
    return Object.keys(__blUnavailablePageLocals).some(function(name) {
      return !locals[name] && new RegExp("\\b" + name + "\\b").test(stripped);
    });
  }

  function blHasUnavailableDataFile(code) {
    var re = /\b(?:csv|tsv|fasta|fastq|vcf|bed|gff|read_(?:csv|tsv|fasta|fastq|vcf|bed|gff|gtf|text|lines|json|gmt|genbank|structure|bigwig|alignment)|bigwig|bam|sam|count_lines|stream_lines|verify_checksum)\s*\(\s*/g;
    var match;
    while ((match = re.exec(code))) {
      var rest = code.slice(re.lastIndex);
      // A page may read public files on GitHub, by address or by one made of parts.
      if (/^"https:\/\/raw\.githubusercontent\.com\//.test(rest)) continue;
      if (/^f"\{\w+\}\//.test(rest) && /=\s*"https:\/\/raw\.githubusercontent\.com/.test(code)) continue;
      var literal = rest.match(/^"([^"]+)"/);
      if (!literal) return true;
      var normalized = literal[1].replace(/\\/g, "/").replace(/^data\//, "");
      if (!__blDataFiles[normalized]) return true;
    }
    return false;
  }

  // Distinct called names this build cannot provide. Empty when the builtin
  // list is unavailable, so an unknown state never blocks a run.
  // Comments and string literals are prose, not code. Scanning them for calls
  // reads any "word (" as a missing builtin — "renders as DNA(ACGT)" or
  // "appears at least twice (counting ...)" both did — and wrongly disables the
  // block as requiring file I/O or the network.
  // Blank out comments and string contents in one pass, tracking which of the
  // two we are inside.
  //
  // Doing it in two passes — comments first, then strings — breaks on a string
  // containing a hash. `let joined = a + "#" + b` became `let joined = a + "`,
  // which left an unbalanced quote and made the string stripper mis-pair every
  // quote after it, exposing the contents of later strings as if they were
  // code. BA9E was disabled in the browser for exactly that reason: the letters
  // AGA out of a println were read as a call to a function that does not exist.
  function blStripNonCode(code) {
    var text = String(code), out = "", inString = false;
    for (var i = 0; i < text.length; i++) {
      var c = text.charAt(i);
      if (inString) {
        if (c === "\\") { out += "  "; i++; continue; }
        if (c === '"') { inString = false; out += '"'; continue; }
        out += (c === "\n" ? "\n" : " ");
        continue;
      }
      if (c === '"') { inString = true; out += '"'; continue; }
      if (c === "#") {
        while (i < text.length && text.charAt(i) !== "\n") i++;
        out += "\n";
        continue;
      }
      out += c;
    }
    return out;
  }

  /**
   * Comments removed, string literals kept.
   *
   * `blStripNonCode` also blanks the inside of strings, which is right when
   * looking for calls and wrong for anything that reads a literal: the data
   * file check matches `read_csv("reads.csv")` and then looks the name up, so
   * blanking it turns every available file into a missing one. `#` inside a
   * string is not a comment.
   */
  function blStripComments(code) {
    var text = String(code), out = "", inString = false;
    for (var i = 0; i < text.length; i++) {
      var c = text.charAt(i);
      if (inString) {
        if (c === "\\") { out += c + text.charAt(i + 1); i++; continue; }
        if (c === '"') inString = false;
        out += c;
        continue;
      }
      if (c === '"') { inString = true; out += c; continue; }
      if (c === "#") {
        while (i < text.length && text.charAt(i) !== "\n") i++;
        out += "\n";
        continue;
      }
      out += c;
    }
    return out;
  }

  function blUnsupportedCalls(code) {
    var known = __blKnownBuiltins();
    if (!known) return [];
    code = blStripNonCode(code);
    var local = __blLocalNames(code), bad = [], m;
    var re = /([A-Za-z_][A-Za-z0-9_]*)\s*\(/g;
    while ((m = re.exec(code))) {
      var n = m[1];
      // `stat.proportion_ci(...)` calls a function of an imported package or
      // a field of a record, not a builtin, so the builtin list says nothing
      // about it. The runtime reports it properly if it does not exist.
      if (m.index > 0 && code.charAt(m.index - 1) === ".") continue;
      if (local[n] || __blAvailablePageLocals[n] || known[n] || __BL_KEYWORDS[n]) continue;
      if (bad.indexOf(n) === -1) bad.push(n);
    }
    return bad;
  }

  function blShowNativeOnly(outputEl, names) {
    var list = names.join(", ");
    var el = outputEl.querySelector(".bl-result") || outputEl;
    outputEl.style.display = "block";
    el.textContent =
      "Not available in the browser: " + list + "\n\n" +
      "This example uses functions that only exist in the CLI build " +
      "(file system, shell, or network APIs). Run it locally with:\n\n    bl run example.bl";
    el.style.color = "var(--bl-amber,#6a4500)";
  }
  var wasmLoading = false;
  var wasmQueue = [];

  function getWasmBasePath() {
    // The site serves the runtime from its root, but a notebook exported by
    // `bl notebook --export html-wasm` is a loose file that can sit anywhere —
    // a subdirectory, another host, or the local disk — so it declares where
    // the runtime lives instead of inheriting this default.
    if (typeof window.__blWasmBase === 'string' && window.__blWasmBase) {
      return window.__blWasmBase.replace(/\/+$/, '');
    }
    var meta = document.querySelector('meta[name="bl-wasm-base"]');
    if (meta && meta.content) {
      return meta.content.replace(/\/+$/, '');
    }
    return '/wasm';
  }

  function loadWasm(callback) {
    if (wasm) { callback(null); return; }
    if (wasmLoading) { wasmQueue.push(callback); return; }
    wasmLoading = true;
    wasmQueue.push(callback);

    var basePath = getWasmBasePath();
    var script = document.createElement('script');
    script.type = 'module';
    script.textContent = [
      'try {',
      '  var mod = await import("' + basePath + '/bl_wasm.js");',
      '  await mod.default();',
      '  mod.init();',
      '  window.__blWasm = { evaluate: mod.evaluate, reset: mod.reset, list_builtins: mod.list_builtins };',
      '  window.dispatchEvent(new Event("bl-wasm-ready"));',
      '} catch(e) {',
      '  window.__blWasmError = e;',
      '  window.dispatchEvent(new Event("bl-wasm-error"));',
      '}'
    ].join('\n');
    document.head.appendChild(script);

    window.addEventListener('bl-wasm-ready', function() {
      wasm = window.__blWasm;
      wasmLoading = false;
      var q = wasmQueue.slice();
      wasmQueue = [];
      q.forEach(function(cb) { cb(null); });
    }, { once: true });

    window.addEventListener('bl-wasm-error', function() {
      wasmLoading = false;
      var err = window.__blWasmError || new Error('WASM load failed');
      var q = wasmQueue.slice();
      wasmQueue = [];
      q.forEach(function(cb) { cb(err); });
    }, { once: true });
  }

  function escapeHtml(s) {
    var d = document.createElement('div');
    d.textContent = s;
    return d.innerHTML;
  }

  function unquoteStringValue(value, type) {
    if (type !== 'Str' || typeof value !== 'string') return value;
    if (value.length >= 2 && value.charAt(0) === '"' && value.charAt(value.length - 1) === '"') {
      return value.slice(1, -1);
    }
    return value;
  }

  function sanitizeSvgMarkup(markup) {
    if (typeof markup !== 'string' || markup.trimStart().indexOf('<svg') !== 0) return null;

    var parsed = new DOMParser().parseFromString(markup, 'image/svg+xml');
    var root = parsed.documentElement;
    if (!root || root.localName !== 'svg' || parsed.querySelector('parsererror')) return null;

    root.querySelectorAll('script, foreignObject, iframe, object, embed, link, style').forEach(function(el) {
      el.remove();
    });
    [root].concat(Array.prototype.slice.call(root.querySelectorAll('*'))).forEach(function(el) {
      Array.prototype.slice.call(el.attributes || []).forEach(function(attr) {
        var name = attr.name.toLowerCase();
        var value = attr.value.trim().toLowerCase();
        if (
          name.indexOf('on') === 0 ||
          ((name === 'href' || name === 'xlink:href') &&
            /^(?:javascript:|data:|https?:|\/\/)/.test(value)) ||
          (name === 'style' && /(?:javascript:|expression\s*\(|url\s*\()/i.test(value))
        ) {
          el.removeAttribute(attr.name);
        }
      });
    });

    return new XMLSerializer().serializeToString(root);
  }

  function svgOutputHtml(markup) {
    var safe = sanitizeSvgMarkup(markup);
    if (!safe) return null;
    return '<div class="bl-svg-output">' + safe + '</div>';
  }

  // A wide table: a fade at the right while there is more to see, and the arrow
  // keys once it has the focus.
  function scrollsSideways(frame, table) {
    frame.style.overflowX = table ? 'auto' : '';
    var update = function () {
      var room = frame.scrollWidth - frame.clientWidth;
      var wide = table && room > 1;
      frame.classList.toggle('bl-more-right', wide && frame.scrollLeft < room - 1);
      if (wide) {
        frame.tabIndex = 0;
        frame.setAttribute('role', 'region');
        frame.setAttribute('aria-label', 'Result, scrolls sideways');
      } else {
        ['tabindex', 'role', 'aria-label'].forEach(function (name) { frame.removeAttribute(name); });
      }
    };
    frame.scrollLeft = 0;
    if (!frame.blSideways) {
      frame.addEventListener('scroll', function () { frame.blSideways(); }, { passive: true });
      window.addEventListener('resize', function () { frame.blSideways(); });
    }
    frame.blSideways = update;
    update();
  }

  function prepareVisualOutput(resultEl) {
    // A printed table keeps its lines, and scrolls sideways when it is wide.
    var table = /^\s*-+\+-[-+]*\s*$/m.test(resultEl.textContent);
    resultEl.style.whiteSpace = table ? 'pre' : 'pre-wrap';
    var frame = resultEl.closest('pre');
    if (frame) scrollsSideways(frame, table);
    var containers = Array.prototype.slice.call(resultEl.querySelectorAll('.bl-svg-output'));
    resultEl.classList.toggle('bl-result-visuals', containers.length > 0);
    resultEl.classList.toggle('bl-visual-gallery', containers.length > 1);
    if (frame) frame.classList.toggle('bl-visual-result-frame', containers.length > 0);
  }

  // ── CLI detection ──

  // Every function that makes a request to a remote service. This is the
  // one list: the checks under scripts/ and tests/ read it from this file
  // through scripts/network-calls.mjs, and tests/check_api_docs.mjs fails
  // when the runtime registers an API function that is not in it.
  var BL_NETWORK_CALLS = [
    // NCBI
    "ncbi_search", "ncbi_gene", "ncbi_sequence", "ncbi_summary", "ncbi_fetch", "ncbi_pubmed",
    "pubmed_search", "pubmed_abstract", "paper_score", "datasets_gene",
    // Ensembl and BioMart
    "ensembl_gene", "ensembl_symbol", "ensembl_sequence", "ensembl_vep", "biomart_query",
    // UniProt
    "uniprot_search", "uniprot_entry", "uniprot_fasta", "uniprot_features", "uniprot_go",
    // UCSC
    "ucsc_genomes", "ucsc_sequence", "ucsc_tracks",
    // KEGG, Reactome, GO, STRING
    "kegg_get", "kegg_find", "kegg_link", "reactome_pathways", "reactome_search", "go_term",
    "go_annotations", "go_parents", "go_children", "go_ancestors", "go_descendants",
    "string_network", "string_enrichment",
    // PDB
    "pdb_entry", "pdb_search", "pdb_entity", "pdb_sequence", "pdb_chains",
    // Clinical and population data
    "clinvar_search", "clinvar_gene", "clinvar_variant", "clinvar_pathogenic", "gnomad_gene",
    "gnomad_variant", "gnomad_populations", "gtex_expression", "gtex_tissues",
    "gtex_top_tissues", "gtex_eqtls", "geo_search", "geo_series", "geo_samples",
    "geo_platforms", "cbio_studies", "cbio_mutations", "cbio_clinical", "cbio_expression",
    "ot_target", "ot_associations", "ot_drugs", "ot_safety", "cosmic_gene",
    // Tool registries
    "biocontainers_search", "biocontainers_popular", "biocontainers_info",
    "biocontainers_versions", "galaxy_search", "galaxy_popular", "galaxy_categories",
    "galaxy_tool", "nfcore_list", "nfcore_search", "nfcore_info", "nfcore_releases",
    "nfcore_params",
    // Lookups by one name
    "clinvar_lookup", "gnomad_freq", "fetch_sra", "blast_remote", "cite", "liftover",
    // Plain HTTP
    "fetch", "http_get", "http_post",
  ];
  var BL_NETWORK_CALL_RE = new RegExp('\\b(' + BL_NETWORK_CALLS.join('|') + ')\\b');

  // Of those, the ones a web page cannot use: the service does not let pages
  // read its answers (no CORS headers) or needs a key, or the browser build
  // does not have the function.
  var BL_NOT_IN_BROWSER = [
    "biomart_query", "kegg_get", "kegg_find", "kegg_link", "nfcore_list", "nfcore_search",
    "galaxy_categories", "galaxy_popular", "cosmic_gene", "fetch", "http_get", "http_post",
  ];
  var BL_NOT_IN_BROWSER_RE = new RegExp('\\b(' + BL_NOT_IN_BROWSER.join('|') + ')\\b');

  // Names that blocks for the Playground define, for the blocks after them.
  var __blPlaygroundLocals = {};

  // Where a block can run: "page" (a Run button), "playground" (it asks a live
  // database, so it opens in the Playground, whose worker keeps the page
  // responsive while the request is out) or "cli".
  function whereToRun(pre) {
    if (isCLIRequired(pre)) return 'cli';
    // One short question that the page says it asks: it runs where it is.
    if (pre.closest('[data-live]')) return 'page';
    var code = pre.querySelector('code');
    var text = blStripComments(code ? code.textContent : '');
    var stripped = blStripNonCode(text);
    var locals = __blLocalNames(stripped);
    var follows = Object.keys(__blPlaygroundLocals).some(function (name) {
      return !locals[name] && new RegExp('\\b' + name + '\\b').test(stripped);
    });
    if (!follows && !BL_NETWORK_CALL_RE.test(text)) return 'page';
    // The Playground has none of this site's sample files.
    if (/\b(read_\w+|csv|tsv|fasta|fastq|vcf|bed|gff)\s*\(\s*"(?!https:)/.test(text)) return 'cli';
    return 'playground';
  }

  // The block's code, after the earlier blocks that define what it uses.
  function playgroundSource(blockIndex) {
    var parts = [];
    function add(index) {
      if (parts.indexOf(index) !== -1) return;
      var text = blStripNonCode(allBlocks[index].source);
      var locals = __blLocalNames(text);
      for (var i = index - 1; i >= 0; i--) {
        var other = allBlocks[i];
        if (other.where === 'cli') continue;
        var used = Object.keys(__blTopLevelNames(other.source)).some(function (name) {
          return !locals[name] && new RegExp('\\b' + name + '\\b').test(text);
        });
        if (used) add(i);
      }
      parts.push(index);
    }
    add(blockIndex);
    return parts.sort(function (a, b) { return a - b; })
      .map(function (i) { return allBlocks[i].source.trim(); }).join('\n\n') + '\n';
  }

  function playgroundLink(source, language) {
    var binary = '';
    new TextEncoder().encode(source).forEach(function (byte) { binary += String.fromCharCode(byte); });
    // An exported notebook can sit anywhere: from there, the site's own.
    return (getWasmBasePath() === '/wasm' ? '' : 'https://biolang.dev') + '/playground.html#' + (language || 'code') + '='
      + btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  // What a page cannot do, whichever language asks: BioLang's block says
  // "CLI Only" and the JavaScript beside it "Node.js Only".
  var BL_WRITES = [
    "write_csv", "write_tsv", "write_json", "write_text", "write_lines", "write_fasta", "write_fastq",
    "write_vcf", "write_bed", "write_gff", "write_genbank", "write_html",
  ];
  // Files a page cannot fetch as text.
  var BL_BINARY_READS = [
    "read_sam", "read_bam", "read_excel", "excel_sheets", "read_sav", "read_dta", "read_sas", "read_h5ad", "read_10x",
  ];
  // They open or write a path, need a clock or a process, or a model's key.
  var BL_LOCAL_CALLS = [
    "open", "save", "write_file", "mkdir", "save_plot", "save_svg", "save_png",
    "checkpoint", "resume_checkpoint", "write_excel", "bench", "exit", "chat", "chat_code", "llm", "ask_llm",
  ];
  var BL_OPENS_PATH = ["trim_quality", "read_stats", "filter_reads"];
  var BL_ANY_NAME_RE = new RegExp('\\b(' + BL_WRITES.concat(BL_BINARY_READS).join('|') + ')\\b');
  var BL_LOCAL_CALL_RE = new RegExp('\\b(' + BL_LOCAL_CALLS.join('|') + ')\\s*\\(');
  var BL_OPENS_PATH_RE = new RegExp('\\b(' + BL_OPENS_PATH.join('|') + ')\\s*\\(\\s*["\']');

  function isCLIRequired(pre) {
    // Check if the preceding element is a blockquote/note with "Requires CLI"
    var prev = pre.previousElementSibling;
    if (prev && prev.textContent && prev.textContent.indexOf('Requires CLI') !== -1) return true;
    // Check code content for CLI-only patterns
    var code = pre.querySelector('code');
    // Every check below reads the block as code, so drop the comments first.
    // `blUnsupportedCalls` already did that internally; the file and pattern
    // checks did not, so a commented-out `read_csv("missing.csv")` — the "BAD:"
    // half of a good/bad pair — disabled the runnable half beside it. Comments
    // only: the file check reads the literal, so blanking strings as well would
    // make every available data file look missing.
    var text = blStripComments(code ? code.textContent : '');
    if (blUnsupportedCalls(text).length) return true;
    if (blUsesUnavailablePageLocal(text) || blHasUnavailableDataFile(text)) return true;
    // Read operations are allowed: the fetch bridge loads data from the server.
    if (BL_ANY_NAME_RE.test(text) || BL_LOCAL_CALL_RE.test(text) || BL_OPENS_PATH_RE.test(text)) return true;
    // Fragment files are opened by path.
    if (/"[^"]*fragments[^"]*\.tsv"/.test(text)) return true;
    // Live databases run in the Playground (whereToRun), all but these.
    if (BL_NOT_IN_BROWSER_RE.test(text)) return true;
    // Notebooks and pipelines
    if (/\b(notebook|import\s+")\b/.test(text)) return true;
    // pipeline keyword — only match if it starts a line (not in comments)
    if (/^\s*pipeline\s+\w/m.test(text)) return true;
    return false;
  }

  // ── Detect runnable code blocks ──

  // A mistake shown on purpose, a call that needs an account or a big
  // download, or comments alone, whatever words they hold.
  function nothingToRun(text) {
    return /^\s*#\s*illustrative\b/im.test(text) || !blStripComments(text).trim();
  }

  function shouldSkipBlock(code) {
    var text = code.textContent || '';
    // Skip REPL interaction (bl> prompt)
    if (text.trimStart().indexOf('bl>') === 0) return true;
    if (nothingToRun(text)) return true;
    text = blStripComments(text);
    // Skip very short blocks (single-line comments or trivial)
    var lines = text.trim().split('\n');
    if (lines.length < 2 && !text.includes('let ') && !text.includes('print') && !text.includes('|>') && !text.includes('println')) return true;
    // Skip blocks that are just output (no code keywords)
    var hasCode = /\b(let|fn|if|for|while|print|println|dna"|rna"|protein"|import|\|>)\b/.test(text);
    if (!hasCode) return true;
    return false;
  }

  function autoMarkRunnable() {
    var blocks = document.querySelectorAll('code.language-biolang, code.language-bio');
    blocks.forEach(function(code) {
      // What an example gives is not code, whatever the highlighter guessed.
      if (shouldSkipBlock(code) || code.closest('.ref-result')) return;
      var pre = code.parentElement;
      if (pre && pre.tagName === 'PRE') {
        pre.setAttribute('data-runnable', '');
      }
    });
  }

  // ── Warm the runtime on intent ──
  //
  // The module is a download of about 6 MB and it only starts when someone presses Run,
  // so the whole wait lands after the click. Starting it when the pointer
  // reaches a runnable block, or the button takes focus, buys most of that time
  // back before the press.
  //
  // Deliberately not started on page load. Most readers never run anything, and
  // they should not spend 3 MB — often on a phone — on a download they will not
  // use. Hover, focus and touch are intent; arriving on the page is not.
  //
  // `loadWasm` already returns early once loaded and coalesces concurrent
  // callers into one fetch, so calling this repeatedly costs nothing.
  function warmRuntime() {
    if (wasm || wasmLoading) return;
    loadWasm(function () {});
  }

  // ── UI: Add Run buttons ──

  // Ordered list of runnable blocks on the page. Examples in docs pages build
  // on each other the same way they do in the books, so running block N must
  // replay blocks 0..N-1 first rather than starting from a blank interpreter.
  var allBlocks = [];

  var RUN_STYLE = 'position:absolute;top:8px;right:52px;padding:4px 12px;font-size:12px;border-radius:4px;background:var(--bl-accent-solid,#43308f);color:#fff;border:none;cursor:pointer;z-index:10;font-family:system-ui,sans-serif;font-weight:600;';

  // The panel under a block for what a run gives, hidden until there is some.
  // `link` gives the Playground's address for the code, if it can open there.
  function outputPanel(wrapper, pre, link) {
    var outputEl = document.createElement('div');
    outputEl.className = 'bl-output';
    outputEl.style.cssText = 'display:none;border:1px solid var(--bl-border-strong,#798a83);border-top:none;border-radius:0 0 8px 8px;overflow:hidden;';
    outputEl.innerHTML =
      '<div style="padding:6px 12px;background:rgb(var(--s-800, 30 41 59) / 0.6);border-bottom:1px solid var(--bl-border-strong,#798a83);display:flex;align-items:center;justify-content:space-between">' +
        '<span style="font-size:11px;color:rgb(var(--t-500, 100 116 139));font-family:system-ui,sans-serif">Output</span>' +
        '<div style="display:flex;align-items:center;gap:8px">' +
          '<span class="bl-timing" style="font-size:11px;color:rgb(var(--t-400, 148 163 184));font-family:system-ui,sans-serif"></span>' +
          (link ? '<a class="bl-open" target="_blank" rel="noopener" style="font-size:11px;color:var(--bl-accent,#43308f);font-family:system-ui,sans-serif">Open in Playground</a>' : '') +
          '<button class="bl-close" style="font-size:14px;color:rgb(var(--t-500, 100 116 139));background:none;border:none;cursor:pointer;line-height:1">&times;</button>' +
        '</div>' +
      '</div>' +
      '<pre style="border:0;border-radius:0;margin:0;background:rgb(var(--s-900, 15 23 42) / 0.85);padding:8px 12px;max-height:300px;overflow-y:auto"><code class="bl-result" style="font-size:13px;line-height:1.5;white-space:pre-wrap"></code></pre>';
    wrapper.appendChild(outputEl);
    // The output touches the code: the space below the code goes below both.
    var space = getComputedStyle(pre).marginBottom;
    pre.style.marginBottom = '0';
    if (!parseFloat(getComputedStyle(wrapper).marginBottom)) wrapper.style.marginBottom = space;
    outputEl.querySelector('.bl-close').addEventListener('click', function () {
      outputEl.style.display = 'none';
      pre.style.borderRadius = '';
    });
    var open = outputEl.querySelector('.bl-open');
    // Made when Run is pressed: the names on the page are all known by then.
    if (open) wrapper.addEventListener('click', function () { open.href = link(); }, true);
    return outputEl;
  }

  function addPlaygroundButtons() {
    __blAvailablePageLocals = {};
    __blUnavailablePageLocals = {};
    document.querySelectorAll('pre[data-runnable]').forEach(function (pre) {
      // The button is appended to the wrapper around `pre`, not inside it, so
      // looking for it inside `pre` never matched and every extra call to this
      // function added a second button and a second `allBlocks` entry — which
      // also made the cumulative replay run each earlier block twice.
      if (pre.hasAttribute('data-bl-buttons') || nothingToRun(pre.textContent)) return;
      pre.setAttribute('data-bl-buttons', '');

      // Ensure wrapper has relative positioning for button placement
      var wrapper = pre.parentNode;
      if (!wrapper.style.position || wrapper.style.position === 'static') {
        var div = document.createElement('div');
        div.style.cssText = 'position:relative;overflow:hidden;max-width:100%';
        pre.parentNode.insertBefore(div, pre);
        div.appendChild(pre);
        wrapper = div;
      }

      var where = whereToRun(pre);
      var cliRequired = where !== 'page';
      var blockCode = pre.querySelector('code');
      var source = blockCode ? blockCode.textContent : pre.textContent;
      var topLevel = __blTopLevelNames(source);
      Object.keys(topLevel).forEach(function(name) {
        if (where === 'cli') __blUnavailablePageLocals[name] = true;
        else if (where === 'playground') __blPlaygroundLocals[name] = true;
        else __blAvailablePageLocals[name] = true;
      });
      var blockIndex = allBlocks.length;
      allBlocks.push({ pre: pre, cliRequired: cliRequired, where: where, source: source });

      // Run button — positioned over the code block
      var btn = document.createElement('button');
      btn.className = 'bl-run-btn';
      if (where === 'playground') {
        btn.style.cssText = 'position:absolute;top:8px;right:52px;padding:4px 12px;font-size:12px;border-radius:4px;background:var(--bl-accent-solid,#43308f);color:#fff;border:none;cursor:pointer;z-index:10;font-family:system-ui,sans-serif;font-weight:600;';
        btn.innerHTML = '&#9654; Open in Playground';
        btn.title = 'Asks a live database: opens in the Playground, where Run sends the request from your browser';
        btn.addEventListener('click', function () { window.open(playgroundLink(playgroundSource(blockIndex)), '_blank', 'noopener'); });
      } else if (cliRequired) {
        btn.style.cssText = 'position:absolute;top:8px;right:52px;padding:4px 12px;font-size:12px;border-radius:4px;background:rgb(var(--s-700, 51 65 85));color:rgb(var(--t-400, 148 163 184));border:none;cursor:not-allowed;z-index:10;font-family:system-ui,sans-serif;font-weight:600;';
        btn.innerHTML = '&#9654; CLI Only';
        btn.title = 'This example requires file I/O or network APIs — run with: bl run';
        btn.disabled = true;
      } else {
        btn.style.cssText = 'position:absolute;top:8px;right:52px;padding:4px 12px;font-size:12px;border-radius:4px;background:var(--bl-accent-solid,#43308f);color:#fff;border:none;cursor:pointer;z-index:10;font-family:system-ui,sans-serif;font-weight:600;';
        btn.innerHTML = '&#9654; Run';
        btn.title = 'Run this code (loads BioLang WASM on first click)';
      }
      if (!cliRequired) {
        // A CLI-only block never loads the runtime, so it must not warm it.
        wrapper.addEventListener('mouseenter', warmRuntime);
        btn.addEventListener('focus', warmRuntime);
        // Touch has no hover; the press itself is the earliest signal available.
        btn.addEventListener('touchstart', warmRuntime, { passive: true });
      }
      wrapper.appendChild(btn);

      var outputEl = outputPanel(wrapper, pre, cliRequired ? null : function () { return playgroundLink(playgroundSource(blockIndex)); });

      if (!cliRequired) {
        btn.addEventListener('click', function () {
          var code = pre.querySelector('code');
          var src = code ? code.textContent : pre.textContent;
          runCode(src, btn, outputEl, blockIndex);
        });
      }
    });
  }

  // ── JavaScript examples ──
  //
  // They run as BioLang's do, beside the code, in the Playground's sandboxed
  // frame (js/javascript-runner.js), and open in the Playground. A block that
  // starts from the import is a whole program; one that uses what an earlier
  // example made carries that code in data-before. On a tutorial page the
  // blocks after the import carry on from it.
  function methodCalls(names, on, then) {
    return new RegExp((on || '\\.') + '(' + names.map(function (name) {
      return name.replace(/_([a-z0-9])/g, function (all, letter) { return letter.toUpperCase(); });
    }).join('|') + ')\\(' + (then || ''));
  }
  var JS_LOCAL_CALL_RE = methodCalls(BL_WRITES.concat(BL_BINARY_READS, BL_LOCAL_CALLS), '\\bbl\\.');
  var JS_OPENS_PATH_RE = methodCalls(BL_OPENS_PATH, '\\bbl\\.', '\\s*["\'`]');
  var JS_NETWORK_CALL_RE = methodCalls(BL_NETWORK_CALLS);
  var JS_NOT_IN_BROWSER_RE = methodCalls(BL_NOT_IN_BROWSER);

  function runsInBrowser(source, files) {
    // The site's own sample files are handed to the code.
    (files || []).forEach(function (name) { source = source.split('"' + name + '"').join('"https:"'); });
    var imports = source.match(/^\s*import\b[^;]*?["'][^"']+["']/gm) || [];
    return imports.every(function (line) { return /["']biolang["']$/.test(line); })
      && !/\bprocess\.|\brequire\(|\bimport\(|\bfetch\(/.test(source)
      && !JS_NOT_IN_BROWSER_RE.test(source)
      && !/\bBioLang\.create\(\{[^)]*\bwrite: true/.test(source) && !JS_LOCAL_CALL_RE.test(source) && !JS_OPENS_PATH_RE.test(source)
      && !/"[^"]*fragments[^"]*\.tsv"/.test(source)
      // A file of the reader's own: the page has only what a URL gives.
      && !/\bread[A-Z]\w*\(\s*["'`](?!https?:|\$\{)/.test(source)
      // An address made of parts is fine when its parts hold a URL.
      && (!/\bread[A-Z]\w*\(\s*`\$\{/.test(source) || /=\s*["'`]https:/.test(source));
  }

  // Prints when run, not only in a function it defines.
  function prints(source) {
    return /\bconsole\.\w+\(|\.println\(/.test(source) && /^(console\.|\w+\.println\(|\w+\.each\(|for\b|if\b|try\b)/m.test(source);
  }

  var javascriptLoading = null;
  function loadJavaScriptRunner() {
    if (!javascriptLoading) {
      javascriptLoading = new Promise(function (resolve, reject) {
        var script = document.createElement('script');
        script.src = getWasmBasePath().replace(/wasm\/?$/, '') + 'js/javascript-runner.js';
        script.onload = function () { resolve(window.BlJavaScript); };
        script.onerror = function () { javascriptLoading = null; reject(new Error('the runner did not load')); };
        document.head.appendChild(script);
      }).then(function (runner) {
        return runner.available().then(function (yes) {
          if (!yes) throw new Error('this copy of the site does not have the JavaScript package');
          return runner;
        });
      });
    }
    return javascriptLoading;
  }

  function addJavaScriptButtons() {
    var follows = /\/docs\/tutorials\/[^/]*-javascript(\.html)?$/.test(location.pathname);
    var earlier = null; // the program so far, or null when there is none
    document.querySelectorAll('pre > code.language-javascript').forEach(function (code) {
      var pre = code.parentNode;
      var source = code.textContent.trim() + '\n';
      var before = pre.getAttribute('data-before') || '';
      if (/^import\b[^;]*from\s+["']biolang["']/m.test(source)) earlier = source;
      else if (follows && earlier) earlier = source = earlier + '\n' + source;
      else return;
      // One that waits for the reader's own table, or shows a mistake, runs nowhere as it is.
      if (/^\/\/\s*illustrative\b/im.test(source) || pre.hasAttribute('data-js-button') || pre.hasAttribute('data-needs-value') || !prints(source)) return;
      var files = (pre.getAttribute('data-files') || '').split(' ').filter(Boolean);
      // JavaScript written in the page names the site's own files itself.
      (source.match(/["'](?:data\/)?[\w.-]+\.\w+["']/g) || []).forEach(function (quoted) {
        var name = quoted.slice(1, -1);
        if (__blDataFiles[name.replace(/^data\//, '')] && files.indexOf(name) < 0) files.push(name);
      });
      var here = !pre.hasAttribute('data-needs-file') && runsInBrowser(before + '\n' + source, files);
      pre.setAttribute('data-js-button', '');
      var wrapper = document.createElement('div');
      wrapper.style.cssText = 'position:relative;overflow:hidden;max-width:100%';
      pre.parentNode.insertBefore(wrapper, pre);
      wrapper.appendChild(pre);
      var btn = document.createElement('button');
      btn.className = 'bl-js-btn';
      btn.style.cssText = RUN_STYLE;
      wrapper.appendChild(btn);
      if (!here) {
        btn.innerHTML = '&#9654; Node.js Only';
        btn.title = 'Needs files on your computer, or a service that refuses web pages: run it with Node.js';
        btn.disabled = true;
        btn.classList.add('bl-node-only');
        btn.style.background = '#475569';
        btn.style.cursor = 'not-allowed';
        return;
      }
      // An example that can be edited runs as it is now.
      var now = function () { return code.isContentEditable ? code.innerText.trim() + '\n' : source; };
      var whole = before ? source.replace(/^(const bl = await BioLang\.create\([^\n]*\);\n)/m, function (line) { return line + '\n' + before + '\n'; }) : source;
      if (JS_NETWORK_CALL_RE.test(whole) && !pre.closest('[data-live]')) {
        btn.innerHTML = '&#9654; Open in Playground';
        btn.title = 'Asks a live database: opens in the Playground, where Run sends the request from your browser';
        btn.addEventListener('click', function () { window.open(playgroundLink(whole, 'javascript'), '_blank', 'noopener'); });
        return;
      }
      btn.innerHTML = '&#9654; Run';
      btn.title = 'Run this JavaScript here (loads BioLang on the first click)';
      var outputEl = outputPanel(wrapper, pre, !files.length && function () { return playgroundLink(code.isContentEditable ? now() : whole, 'javascript'); });
      btn.addEventListener('click', function () { runJavaScript(now(), before, btn, outputEl, pre, files); });
    });
  }

  function runJavaScript(source, before, btn, outputEl, pre, files) {
    var timingEl = outputEl.querySelector('.bl-timing');
    var resultEl = outputEl.querySelector('.bl-result');
    btn.disabled = true;
    btn.innerHTML = '&#9654; Running...';
    btn.style.background = '#475569';
    timingEl.textContent = '';
    outputEl.style.display = 'block';
    pre.style.borderRadius = '8px 8px 0 0';
    resultEl.innerHTML = blBusyHtml('Running...');
    var t0 = performance.now();
    var lines = [];
    loadJavaScriptRunner().then(function (runner) {
      return runner.run(source, {
        before: before,
        files: files,
        onOutput: function (text, kind) {
          var drawn = kind === 'svg' && svgOutputHtml(text);
          lines.push(drawn || '<span style="color:' + (kind === 'error' ? 'rgb(var(--t-red-400, 248 113 113))' : 'rgb(var(--t-200, 226 232 240))') + '">' + escapeHtml(text) + '</span>');
        },
      }).done;
    }).then(function (result) { return result.error; }, function (error) { return error.message; }).then(function (error) {
      if (error) lines.push('<span style="color:rgb(var(--t-red-400, 248 113 113))">\u2716 ' + escapeHtml(error) + '</span>');
      if (!lines.length) lines.push('<span style="color:rgb(var(--t-500, 100 116 139))">(no output)</span>');
      resultEl.innerHTML = lines.join('\n');
      prepareVisualOutput(resultEl);
      timingEl.textContent = formatElapsed(t0);
      resetButton(btn);
    });
  }

  // ── Busy indicator ──
  //
  // Evaluation is synchronous: the WASM call blocks the main thread, so the
  // panel used to open empty and stay empty until it finished. A spinner built
  // on `transform` keeps turning anyway, because Chrome and Firefox animate
  // transforms on the compositor rather than the blocked main thread. Anything
  // animating a layout property would simply freeze.
  var __blSpinnerStyled = false;
  function blEnsureSpinnerStyles() {
    if (__blSpinnerStyled) return;
    __blSpinnerStyled = true;
    var style = document.createElement('style');
    style.textContent =
      '@keyframes bl-spin{to{transform:rotate(360deg)}}' +
      '.bl-spinner{box-sizing:border-box;width:14px;height:14px;border-radius:50%;flex:none;' +
        'border:2px solid rgba(148,163,184,0.25);border-top-color:var(--bl-accent,#43308f);' +
        'animation:bl-spin 0.7s linear infinite}' +
      '@media (prefers-reduced-motion:reduce){.bl-spinner{animation-duration:2.4s}}';
    document.head.appendChild(style);
  }

  function blBusyHtml(message) {
    blEnsureSpinnerStyles();
    return '<span style="display:inline-flex;align-items:center;gap:8px;color:rgb(var(--t-400, 148 163 184))">' +
             '<span class="bl-spinner"></span>' +
             '<span>' + escapeHtml(message) + '</span>' +
           '</span>';
  }

  // ── Execute code via WASM ──

  function runCode(code, btn, outputEl, blockIndex) {
    btn.disabled = true;
    btn.style.opacity = '1';
    btn.innerHTML = '&#9203; Loading...';
    btn.style.background = '#475569';

    var timingEl = outputEl.querySelector('.bl-timing');
    var resultEl = outputEl.querySelector('.bl-result');
    timingEl.textContent = '';
    resultEl.innerHTML = '';
    outputEl.style.display = 'none';

    if (wasm) {
      executeCode(code, btn, timingEl, resultEl, outputEl, blockIndex);
      return;
    }

    // Lazy-load WASM
    timingEl.textContent = '';
    outputEl.style.display = 'block';
    resultEl.innerHTML = blBusyHtml('Downloading BioLang runtime (about 6 MB, once per visit)...');
    var pre = outputEl.previousElementSibling || outputEl.parentNode.querySelector('pre');
    if (pre) pre.style.borderRadius = '8px 8px 0 0';

    loadWasm(function(err) {
      if (err) {
        resultEl.innerHTML = '<span style="color:rgb(var(--t-red-400, 248 113 113))">Failed to load WASM: ' + escapeHtml(String(err)) + '</span>';
        resetButton(btn);
        return;
      }
      executeCode(code, btn, timingEl, resultEl, outputEl, blockIndex);
    });
  }

  function executeCode(code, btn, timingEl, resultEl, outputEl, blockIndex) {
    var hasFileOps = /\bread_(csv|fasta|fastq|vcf|bed|gff|parquet)\s*\(/.test(code);
    btn.innerHTML = hasFileOps ? '&#9654; Loading data...' : '&#9654; Running...';
    outputEl.style.display = 'block';
    var pre = outputEl.previousElementSibling || outputEl.parentNode.querySelector('pre');
    if (pre) pre.style.borderRadius = '8px 8px 0 0';
    resultEl.innerHTML = blBusyHtml(hasFileOps ? 'Fetching data files...' : 'Running...');

    // Use setTimeout to let the UI update before blocking on sync XHR
    setTimeout(function() {
    var __missing = blUnsupportedCalls(code);
    if (__missing.length) {
      blShowNativeOnly(outputEl, __missing);
      if (btn) { btn.disabled = false; btn.innerHTML = '&#9654; Run'; }
      return;
    }
    var t0 = performance.now();
    // Reset, then replay every earlier runnable block so this one sees the
    // variables and functions the page defined before it. Resetting first keeps
    // re-runs idempotent — without it, running the same block twice would
    // accumulate state.
    if (wasm.reset) { try { wasm.reset(); } catch(_) {} }
    // Generated pack pages mark their blocks standalone: Rosalind problems are
    // independent, so replaying the fourteen before this one would only burn a
    // second or two reproducing state nothing here reads.
    var standalone = pre && pre.hasAttribute('data-standalone');
    if (typeof blockIndex === 'number' && !standalone) {
      for (var bi = 0; bi < blockIndex; bi++) {
        var prev = allBlocks[bi];
        if (!prev || prev.cliRequired) continue;
        var prevCode = prev.pre.querySelector('code');
        try {
          wasm.evaluate(prevCode ? prevCode.textContent : prev.pre.textContent);
        } catch (_) {
          // An earlier block failing must not stop this one from running; its
          // own error is reported when the reader runs it directly.
        }
      }
    }
    var resultJson;
    try {
      resultJson = wasm.evaluate(code);
    } catch (e) {
      resultEl.innerHTML = '<span style="color:rgb(var(--t-red-400, 248 113 113))">Runtime error: ' + escapeHtml(String(e)) + '</span>';
      timingEl.textContent = formatElapsed(t0);
      resetButton(btn);
      return;
    }

    var result;
    try {
      result = JSON.parse(resultJson);
    } catch (e) {
      resultEl.innerHTML = '<span style="color:rgb(var(--t-400, 148 163 184))">' + escapeHtml(resultJson) + '</span>';
      timingEl.textContent = formatElapsed(t0);
      resetButton(btn);
      return;
    }

    var lines = [];

    // Show stdout
    if (result.output && result.output.trim()) {
      var stdoutText = result.output.trimEnd();
      if (stdoutText.indexOf('<svg') !== -1) {
        var parts = stdoutText.split(/(<svg[\s\S]*?<\/svg>)/);
        for (var pi = 0; pi < parts.length; pi++) {
          if (parts[pi].trimStart().indexOf('<svg') === 0) {
            var stdoutSvg = svgOutputHtml(parts[pi].trim());
            lines.push(stdoutSvg || '<span style="color:rgb(var(--t-200, 226 232 240))">' + escapeHtml(parts[pi]) + '</span>');
          } else if (parts[pi].trim()) {
            lines.push('<span style="color:rgb(var(--t-200, 226 232 240))">' + escapeHtml(parts[pi]) + '</span>');
          }
        }
      } else {
        lines.push('<span style="color:rgb(var(--t-200, 226 232 240))">' + escapeHtml(stdoutText) + '</span>');
      }
    }

    if (result.ok) {
      // Show return value (skip nil/null/empty)
      if (result.value && result.value !== 'null' && result.value !== 'nil' && result.value !== 'Nil' && result.value !== '()' && result.value !== 'None') {
        // Detect SVG output — render inline instead of escaping
        var rawValue = unquoteStringValue(result.value, result.type);
        var valueSvg = svgOutputHtml(rawValue);
        if (valueSvg) {
          lines.push(valueSvg);
        } else {
          var typeLabel = result.type ? '<span style="color:rgb(var(--t-400, 148 163 184));font-size:11px"> : ' + escapeHtml(result.type) + '</span>' : '';
          lines.push('<span style="color:rgb(var(--t-green-400, 74 222 128))">\u2192 ' + escapeHtml(result.value) + typeLabel + '</span>');
        }
      }
    } else {
      lines.push('<span style="color:rgb(var(--t-red-400, 248 113 113))">\u2716 ' + escapeHtml(result.error || 'Unknown error') + '</span>');
    }

    if (lines.length === 0) {
      lines.push('<span style="color:rgb(var(--t-500, 100 116 139))">(no output)</span>');
    }

    resultEl.innerHTML = lines.join('\n');
    prepareVisualOutput(resultEl);
    timingEl.textContent = formatElapsed(t0);
    saveToHistory(code);
    resetButton(btn);
    }, 50); // end setTimeout — allows UI to show "Loading data..." before sync XHR blocks
  }

  function saveToHistory(code) {
    try {
      var history = JSON.parse(localStorage.getItem("bl-playground-history") || "[]");
      history.unshift({ code: code.trim(), time: Date.now() });
      if (history.length > 50) history = history.slice(0, 50);
      localStorage.setItem("bl-playground-history", JSON.stringify(history));
    } catch (_) { /* localStorage unavailable */ }
  }

  function formatElapsed(t0) {
    var ms = performance.now() - t0;
    return ms < 1 ? '<1ms' : ms < 1000 ? Math.round(ms) + 'ms' : (ms / 1000).toFixed(3) + 's';
  }

  function resetButton(btn) {
    btn.innerHTML = '&#9654; Run';
    btn.disabled = false;
    btn.style.background = 'var(--bl-accent-solid,#43308f)';
  }

  // ── Init ──

  function startPlayground() {
    autoMarkRunnable();
    addPlaygroundButtons();
    addJavaScriptButtons();
  }

  function initPlayground() {
    fetch(getWasmBasePath() + '/builtins.json')
      .then(function(response) { return response.ok ? response.json() : Promise.reject(); })
      .then(function(catalog) {
        __blKnown = {};
        (catalog.builtins || []).forEach(function(name) { __blKnown[name] = true; });
        (catalog.keywords || []).forEach(function(word) { __BL_KEYWORDS[word] = 1; });
        // Merge rather than replace: an exported notebook carries its own data
        // inline and declares it here, and those files exist regardless of what
        // the host site happens to publish.
        (catalog.dataFiles || []).forEach(function(name) { __blDataFiles[name] = true; });
      })
      .catch(function() {
        // Keep the existing regex checks when the generated catalog is absent.
      })
      .then(startPlayground);
  }

  // Wait for components to load (main.js sets components-loaded)
  //
  // The fallback below has to be cancelled once the observer fires, otherwise
  // both paths call initPlayground and the page gets two of everything.
  var __blStarted = false;
  function startOnce() {
    if (__blStarted) return;
    __blStarted = true;
    initPlayground();
  }

  if (document.body.classList.contains('components-loaded')) {
    setTimeout(startOnce, 200);
  } else {
    var fallback = setTimeout(startOnce, 3000);
    var observer = new MutationObserver(function () {
      if (document.body.classList.contains('components-loaded')) {
        observer.disconnect();
        clearTimeout(fallback);
        setTimeout(startOnce, 200);
      }
    });
    observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
  }

  // ── Inline docs — show signature on hover over builtin names ──

  var BUILTIN_DOCS = {
    "println": "println(value) — Print value with newline",
    "print": "print(value) — Print value without newline",
    "len": "len(collection) — Length of list, string, or table",
    "map": "map(list, fn) — Transform each element",
    "filter": "filter(list, fn) — Keep elements where fn returns true",
    "reduce": "reduce(list, fn, init) — Fold list to single value",
    "each": "each(list, fn) — Execute fn for side effects, returns nil",
    "sort_by": "sort_by(list, fn) — Sort by comparison function",
    "mean": "mean(list) — Arithmetic mean",
    "median": "median(list) — Middle value",
    "stdev": "stdev(list) — Standard deviation",
    "sum": "sum(list) — Sum of numeric values",
    "min": "min(list) — Minimum value",
    "max": "max(list) — Maximum value",
    "gc_content": "gc_content(seq) — GC fraction (0.0-1.0)",
    "reverse_complement": "reverse_complement(seq) — Reverse complement of DNA/RNA",
    "transcribe": "transcribe(dna) — DNA → RNA (T→U)",
    "translate": "translate(seq) — DNA/RNA → protein",
    "kmers": "kmers(seq, k) — All k-mers as list",
    "find_motif": "find_motif(seq, motif) — Find motif positions",
    "seq_len": "seq_len(seq) — Sequence length",
    "tm": "tm(seq) — Melting temperature",
    "read_csv": "read_csv(path) — Read CSV file as table",
    "read_fasta": "read_fasta(path) — Read FASTA file as list of records",
    "read_fastq": "read_fastq(path) — Read FASTQ file as list of records",
    "read_vcf": "read_vcf(path) — Read VCF file as list of records",
    "read_bed": "read_bed(path) — Read BED file as list of records",
    "read_gff": "read_gff(path) — Read GFF file as list of records",
    "collect": "collect(stream) — Materialize stream into list",
    "typeof": "typeof(value) — Get type name as string",
    "range": "range(start, end, [step]) — Generate number sequence",
    "sort": "sort(list) — Sort ascending",
    "reverse": "reverse(list) — Reverse list order",
    "unique": "unique(list) — Remove duplicates",
    "flatten": "flatten(list) — Flatten nested lists",
    "zip": "zip(list1, list2) — Pair elements",
    "enumerate": "enumerate(list) — Add index to each element",
    "take": "take(list, n) — First n elements",
    "skip": "skip(list, n) — Skip first n elements",
    "head": "head(list, n) — First n elements (alias for take)",
    "join": "join(list, sep) — Join list to string",
    "split": "split(str, sep) — Split string to list",
    "contains": "contains(collection, item) — Check membership",
    "keys": "keys(record) — Get record field names",
    "values": "values(record) — Get record field values",
    "round": "round(num, [decimals]) — Round number",
    "abs": "abs(num) — Absolute value",
    "str": "str(value) — Convert to string",
    "int": "int(value) — Convert to integer",
    "float": "float(value) — Convert to float",
    "assert": "assert(condition, message) — Assert truth, error if false",
    "from_records": "from_records(list) — List of records → Table",
    "to_table": "to_table(list) — List of records → Table",
    "select": "select(table, cols...) — Pick columns",
    "group_by": "group_by(table, col) — Group rows by column",
    "summarize": "summarize(grouped, fn) — Aggregate groups",
    "mutate": "mutate(table, col, fn) — Add/modify column",
    "arrange": "arrange(table, col) — Sort table by column",
    "bio_join": "bio_join(left, right, [key], [type]) — Multi-omics join",
    "resolve": "resolve(id, [db]) — Cross-database ID resolver",
    "heatmap": "heatmap(data, [opts]) — SVG heatmap visualization",
    "volcano_plot": "volcano_plot(data, [opts]) — DE volcano plot",
    "pca_plot": "pca_plot(data, [opts]) — PCA scatter plot",
    "bar_chart": "bar_chart(data, [title]) — SVG bar chart",
    "scatter": "scatter(x, y, [opts]) — SVG scatter plot",
    "histogram": "histogram(data, [bins]) — SVG histogram",
    "qc_report": "qc_report(reads) — FASTQ quality metrics",
    "primer_design": "primer_design(seq, start, end) — PCR primer design",
    "blast": "blast(query, targets) — Local k-mer similarity search",
    "diff_table": "diff_table(a, b, [key]) — Compare two tables",
    "liftover": "liftover(chr, start, end) — Genome coordinate conversion",
    "ncbi_search": "ncbi_search(db, query) — Search NCBI database",
    "ncbi_gene": "ncbi_gene(query) — Get NCBI gene info",
    "ttest": "ttest(group1, group2) — Two-sample t-test",
    "cor": "cor(x, y) — Pearson correlation",
    "quantile": "quantile(list, p) — p-th quantile",
    "variance": "variance(list) — Sample variance",
    "mean_phred": "mean_phred(quality_str) — Mean Phred quality score"
  };

  // Create tooltip element
  var docTooltip = document.createElement("div");
  docTooltip.id = "bl-doc-tooltip";
  docTooltip.style.cssText = "display:none;position:fixed;z-index:9999;background:rgb(var(--s-800, 30 41 59));color:rgb(var(--t-200, 226 232 240));border:1px solid var(--bl-border-strong,#798a83);border-radius:6px;padding:4px 10px;font-size:12px;font-family:system-ui,sans-serif;pointer-events:none;max-width:350px;box-shadow:0 4px 12px rgba(0,0,0,0.3);white-space:nowrap;";
  document.body.appendChild(docTooltip);

  // Scan code blocks and wrap builtin names in hoverable spans
  function addDocHints() {
    document.querySelectorAll('code.language-biolang, code.language-bio').forEach(function(code) {
      if (code.dataset.hinted) return;
      code.dataset.hinted = "1";

      var html = code.innerHTML;
      Object.keys(BUILTIN_DOCS).forEach(function(name) {
        // Only match whole words that look like function calls or pipe targets
        var re = new RegExp("\\b(" + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ")\\b(?=\\s*[\\(|])", "g");
        html = html.replace(re, '<span class="bl-hint" data-doc="' + name + '">$1</span>');
      });
      code.innerHTML = html;
    });

    document.addEventListener("mouseover", function(e) {
      var hint = e.target.closest ? e.target.closest(".bl-hint") : null;
      if (hint) {
        var doc = BUILTIN_DOCS[hint.dataset.doc];
        if (doc) {
          docTooltip.textContent = doc;
          docTooltip.style.display = "block";
          var r = hint.getBoundingClientRect();
          docTooltip.style.left = r.left + "px";
          docTooltip.style.top = (r.top - 30) + "px";
        }
      } else {
        docTooltip.style.display = "none";
      }
    });
  }

  // Run after playground init
  setTimeout(addDocHints, 2000);
})();
