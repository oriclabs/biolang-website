// BioLang WASM Playground — runs the interpreter in a worker (js/bl-engine.js),
// so a long script leaves the page usable and can be stopped.
(function () {
  'use strict';

  var engine = null;
  var ready = false;
  var running = false;

  var editor   = document.getElementById('pg-editor');
  var output   = document.getElementById('pg-output');
  var lineNums = document.getElementById('pg-line-nums');
  var runBtn   = document.getElementById('pg-run');
  var clearBtn = document.getElementById('pg-clear');
  var resetBtn = document.getElementById('pg-reset');
  var statusDot  = document.getElementById('pg-status-dot');
  var statusText = document.getElementById('pg-status-text');
  var timingEl   = document.getElementById('pg-timing');
  var varsBar    = document.getElementById('pg-vars');
  var exToggle   = document.getElementById('pg-examples-toggle');
  var exMenu     = document.getElementById('pg-examples-menu');
  var exWrap     = document.getElementById('pg-examples');
  var exLabel    = document.getElementById('pg-examples-label');
  var exSearch   = document.getElementById('pg-examples-search');
  var exList     = document.getElementById('pg-examples-list');
  var exNone     = document.getElementById('pg-examples-none');
  var exTopics   = document.getElementById('pg-examples-topics');
  var exResults  = document.getElementById('pg-examples-results');
  var announcer  = document.getElementById('pg-announce');
  var copyBtn    = document.getElementById('pg-copy');
  var shortcutEl = document.getElementById('pg-shortcut');
  var editorHelp = document.getElementById('pg-editor-help');
  var restoreBar = document.getElementById('pg-restore-bar');
  var restoreBtn = document.getElementById('pg-restore');
  var restoreText = document.getElementById('pg-restore-text');
  var restoreDismiss = document.getElementById('pg-restore-dismiss');
  var NO_VARS = ''; // an empty list hides the bar
  var app        = document.getElementById('pg-app');
  var titleEl    = document.getElementById('pg-title');
  var nextBtn    = document.getElementById('pg-next');
  var split      = document.getElementById('pg-split');

  if (!editor) return;

  // ── Line numbers ──
  function updateLineNumbers() {
    var lines = editor.value.split('\n').length;
    var html = '';
    for (var i = 1; i <= lines; i++) {
      html += i + '\n';
    }
    lineNums.textContent = html;
    colour();
    syncScroll();
  }

  function syncScroll() {
    lineNums.style.paddingTop = (16 - editor.scrollTop) + 'px';
    colours.style.transform = 'translate(' + -editor.scrollLeft + 'px,' + -editor.scrollTop + 'px)';
  }

  // ── Syntax colours ──
  // A coloured copy of the code under the see-through text of the editor.
  // Without the highlighter, or for very long code, the text stays plain.
  var colours = document.querySelector('#pg-colours pre');
  var GRAMMARS = { biolang: 'biolang', javascript: 'javascript', python: 'python', r: 'r',
    csharp: 'csharp', go: 'go', c: 'c', dart: 'java' }; // Dart's own is not in the bundle

  function colour() {
    var hl = window.hljs;
    if (hl && !hl.getLanguage('biolang') && window.registerBioLang) window.registerBioLang(hl);
    var grammar = GRAMMARS[language()];
    var on = Boolean(hl && grammar && hl.getLanguage(grammar)) && editor.value.length < 60000;
    if (on) {
      // The last, empty line needs something in it to have a height.
      colours.innerHTML = hl.highlight(editor.value, { language: grammar, ignoreIllegals: true }).value + '\n';
    } else {
      colours.textContent = '';
    }
    editor.parentElement.classList.toggle('coloured', on);
  }

  editor.addEventListener('input', updateLineNumbers);
  editor.addEventListener('scroll', syncScroll);

  // Strip leading newline from initial textarea content
  editor.value = editor.value.replace(/^\n/, '');
  updateLineNumbers();

  // ── Code or output, on a phone ──
  var tabs = Array.prototype.slice.call(document.querySelectorAll('.pg-tab'));
  function showPane(name) {
    app.dataset.pane = name;
    tabs.forEach(function (tab) { tab.setAttribute('aria-pressed', String(tab.dataset.pane === name)); });
  }
  tabs.forEach(function (tab) {
    tab.addEventListener('click', function () { showPane(tab.dataset.pane); });
  });

  // ── The divider ──
  // Dragged, or moved with the arrow keys; its place is kept in this browser.
  var SPLIT_KEY = 'bl-playground-split';
  function setSplit(percent, keep) {
    percent = Math.round(Math.min(80, Math.max(20, percent)));
    split.parentElement.style.setProperty('--pg-split', percent + '%');
    split.setAttribute('aria-valuenow', String(percent));
    if (keep) try { localStorage.setItem(SPLIT_KEY, String(percent)); } catch (e) { /* not kept */ }
  }
  try { if (Number(localStorage.getItem(SPLIT_KEY))) setSplit(Number(localStorage.getItem(SPLIT_KEY))); } catch (e) { /* halves */ }
  split.addEventListener('pointerdown', function (e) {
    e.preventDefault();
    split.setPointerCapture(e.pointerId);
  });
  split.addEventListener('pointermove', function (e) {
    if (!split.hasPointerCapture(e.pointerId)) return;
    var box = split.parentElement.getBoundingClientRect();
    setSplit((e.clientX - box.left) / box.width * 100, true);
  });
  split.addEventListener('dblclick', function () { setSplit(50, true); });
  split.addEventListener('keydown', function (e) {
    var step = e.key === 'ArrowLeft' ? -5 : e.key === 'ArrowRight' ? 5 : 0;
    if (!step) return;
    e.preventDefault();
    setSplit(Number(split.getAttribute('aria-valuenow')) + step, true);
  });

  // ── Your code, kept between visits ──
  // In this browser only (localStorage); it is not sent anywhere. The
  // starter code is not saved, so a first visit always shows the current one.
  var SAVE_KEY = 'bl-playground-code';
  var STARTER = editor.value;

  // The language chosen above the editor (js/playground-languages.js).
  function language() {
    return window.PlaygroundLanguages ? window.PlaygroundLanguages.current() : 'biolang';
  }

  function saveCode() {
    // Code in another language is kept by js/playground-languages.js.
    if (language() !== 'biolang') return;
    try {
      if (editor.value === STARTER) localStorage.removeItem(SAVE_KEY);
      else localStorage.setItem(SAVE_KEY, editor.value);
    } catch (e) { /* storage full or blocked: the editor still works */ }
  }

  function savedCode() {
    try { return localStorage.getItem(SAVE_KEY); } catch (e) { return null; }
  }

  editor.addEventListener('input', saveCode);

  // ── Keyboard ──
  var IS_MAC = /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent || '');
  var SHORTCUT = IS_MAC ? '\u2318 Enter' : 'Ctrl+Enter';
  var RUN_TITLE = 'Run (' + SHORTCUT + ')';
  if (shortcutEl) shortcutEl.textContent = SHORTCUT;
  runBtn.title = RUN_TITLE;
  runBtn.setAttribute('aria-keyshortcuts', IS_MAC ? 'Meta+Enter' : 'Control+Enter');
  if (editorHelp) {
    editorHelp.textContent = 'Tab inserts two spaces. To leave the editor, press Escape, then Tab. '
      + SHORTCUT + ' runs the code.';
  }

  // Tab indents, as in any code editor. On its own that would trap keyboard
  // users in the editor, so Escape releases it: Escape then Tab moves on, as
  // in VS Code and CodeMirror. Shift+Tab always moves back.
  var tabLeaves = false;
  editor.addEventListener('focus', function () { tabLeaves = false; });
  editor.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      tabLeaves = true;
      return;
    }
    if (e.key === 'Tab') {
      if (tabLeaves || e.shiftKey) {
        tabLeaves = false;
        return;
      }
      e.preventDefault();
      // insertText keeps the browser's undo history; the fallback does not.
      var inserted = false;
      try { inserted = document.execCommand('insertText', false, '  '); } catch (err) { inserted = false; }
      if (!inserted) {
        var start = this.selectionStart;
        var end = this.selectionEnd;
        this.value = this.value.substring(0, start) + '  ' + this.value.substring(end);
        this.selectionStart = this.selectionEnd = start + 2;
        updateLineNumbers();
        saveCode();
      }
      return;
    }
    if (e.key !== 'Shift') tabLeaves = false;
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      runCode();
    }
  });

  // ── Screen readers ──
  // A run is announced as a summary; reading out every line would bury it.
  function announce(text) {
    if (!announcer) return;
    announcer.textContent = '';
    setTimeout(function () { announcer.textContent = text; }, 50);
  }

  function describeOutput() {
    var lines = output.querySelectorAll('.pg-output-line:not(.pg-output-note)').length;
    var figures = output.querySelectorAll('svg').length;
    var parts = [];
    if (lines) parts.push(lines + (lines === 1 ? ' line' : ' lines') + ' of output');
    if (figures) parts.push(figures + (figures === 1 ? ' figure' : ' figures'));
    return parts.length ? parts.join(' and ') + '.' : 'No output.';
  }

  // ── WASM loading ──
  var RUN_LABEL = '<svg width="12" height="14" viewBox="0 0 12 14" fill="currentColor" aria-hidden="true"><path d="M0 0l12 7-12 7z"/></svg> Run';
  var STOP_LABEL = '<svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true"><rect width="12" height="12" rx="1.5"/></svg> Stop';

  function whenReady() {
    return engine.ready.then(function () {
      ready = true;
      statusDot.classList.remove('loading');
      // Another language says where its code runs instead.
      if (language() === 'biolang') statusText.textContent = 'Ready';
    }, function (err) {
      ready = false;
      statusDot.classList.remove('loading');
      statusDot.classList.add('error');
      statusText.textContent = 'Failed to load';
      appendOutput('Failed to load BioLang WASM module: ' + err.message, 'error');
      console.error('WASM load error:', err);
    });
  }

  function loadWasm() {
    engine = window.BlEngine.create();
    whenReady();
  }

  loadWasm();

  // ── Progress ──
  // The engine does not say how far a run is, so this says what it is doing
  // and for how long. Quick runs end before it shows.
  var progress = document.getElementById('pg-progress');
  var progressText = document.getElementById('pg-progress-text');
  var progressTimer = null;
  var ASKS = /https?:\/\/|\b(?:ncbi|ensembl|uniprot|gtex|string|gnomad|clinvar|cbio|pdb|ot|pubmed|reactome|geo|ucsc|datasets|biocontainers|kegg)(?:_[a-z]|[A-Z])\w*\(/;

  function startProgress(source) {
    stopProgress();
    var t0 = performance.now();
    var doing = ASKS.test(source) ? 'Running, waiting for data from the internet' : 'Running';
    function show() {
      var seconds = Math.floor((performance.now() - t0) / 1000);
      progressText.textContent = doing
        + (seconds ? ': ' + (seconds < 60 ? seconds + ' s' : Math.floor(seconds / 60) + ' min ' + (seconds % 60) + ' s') : '')
        + (seconds >= 10 ? '. Stop ends it.' : '');
      progress.hidden = false;
    }
    progressTimer = setTimeout(function () {
      show();
      announce(doing);
      progressTimer = setInterval(show, 1000);
    }, 400);
  }

  function stopProgress() {
    clearTimeout(progressTimer);
    clearInterval(progressTimer);
    progress.hidden = true;
  }

  // ── Run code ──
  // A JavaScript run in progress: { done, stop } from PlaygroundLanguages.run().
  var sdkRun = null;

  function runSdk() {
    var source = editor.value;
    if (!source.trim() || runBtn.disabled) return;
    running = true;
    runBtn.classList.add('running');
    runBtn.innerHTML = STOP_LABEL;
    runBtn.title = 'Stop the run';
    statusText.textContent = 'Running';
    output.innerHTML = '';
    timingEl.textContent = '';
    startProgress(source);
    var t0 = performance.now();
    var current = window.PlaygroundLanguages.run(source, function (text, kind) {
      if (kind === 'svg') appendSvg(text);
      else appendOutput(text, kind);
    });
    sdkRun = current;
    current.done.then(function (result) {
      if (sdkRun !== current) return;
      sdkRun = null;
      if (result.error) appendOutput(result.error, 'error');
      if (!output.firstChild) appendOutput('The code ran and printed nothing.', 'note');
      if (result.matches) appendOutput('This is the output the samples\u2019 CI expects.', 'note');
      var took = finishRun(t0);
      announce(result.error
        ? 'Run finished with an error: ' + String(result.error).split('\n')[0]
        : 'Run finished in ' + took + '. ' + describeOutput());
    });
  }

  function runCode() {
    if (running) return;
    showPane('output');
    if (language() !== 'biolang') {
      runSdk();
      return;
    }
    if (!ready) {
      appendOutput('WASM module not loaded yet. Please wait...', 'error');
      return;
    }

    var source = editor.value;
    if (!source.trim()) return;

    running = true;
    runBtn.classList.add('running');
    runBtn.innerHTML = STOP_LABEL;
    runBtn.title = 'Stop the run';
    statusText.textContent = 'Running';

    // Clear previous output
    output.innerHTML = '';
    timingEl.textContent = '';
    startProgress(source);

    var t0 = performance.now();
    engine.evaluate(source).then(function (resultJson) {
      var result;
      try {
        result = window.BlResultFormat.parseExact(resultJson);
      } catch (e) {
        appendOutput('Could not parse result', 'error');
        finishRun(t0);
        return;
      }

      // What the script printed. A printed plot is in there as the text of
      // its SVG, and comes again below as a figure: leave the text out.
      var printed = (result.output || '').replace(/<svg[\s\S]*?<\/svg>\n?/g, '');
      // Tables come with their values too, whole where the text is shortened.
      var tables = (result.results || []).filter(function (item) { return item && item.kind === 'table' && item.columns; });
      if (printed.trim()) {
        window.BlResultFormat.blocks(printed).forEach(function (block) {
          appendOutput(block.text, 'stdout', null, block.kind);
          if (block.kind === 'table') appendTableCopy(takeTable(tables, block.text));
        });
      }

      // Plots, printed or left as the last value, as figures.
      var plots = (result.results || []).filter(function (item) {
        return item && item.kind === 'plot' && item.format === 'svg' && typeof item.data === 'string';
      });
      plots.forEach(function (item) { appendSvg(item.data); });
      var valueIsPlot = result.structured && result.structured.kind === 'plot';

      // Show result or error
      if (result.ok) {
        if (!valueIsPlot && result.value && result.value !== 'nil' && result.value !== '()') {
          var shown = window.BlResultFormat.blocks(result.value);
          if (shown.length === 1) {
            appendOutput(shown[0].text, 'result', result.type, shown[0].kind);
            if (shown[0].kind === 'table') appendTableCopy(takeTable(tables, shown[0].text));
          }
          else appendOutput(result.value, 'result', result.type);
        }
      } else if (result.error) {
        appendOutput(result.error, 'error');
      }
      // Say so, rather than leaving the panel looking as if nothing ran.
      if (!output.firstChild) appendOutput('The code ran and printed nothing.', 'note');

      var took = finishRun(t0);
      announce(result.ok
        ? 'Run finished in ' + took + '. ' + describeOutput()
        : 'Run finished with an error: ' + String(result.error || '').split('\n')[0]);
      updateVarsBar();
    }, function (err) {
      if (err && err.stopped) return; // stopRun() has reported it
      appendOutput('Runtime error: ' + err.message, 'error');
      finishRun(t0);
      announce('Run finished with an error: ' + err.message);
    });
  }

  // End the run in progress. Only ending the worker can interrupt code that
  // is already running, so the variables go with it; the page says so.
  function stopRun() {
    if (!running) return;
    if (sdkRun) {
      sdkRun.stop();
      sdkRun = null;
      finishRun(null);
      statusText.textContent = 'Ready';
      appendOutput('Stopped.', 'stdout');
      announce('Stopped.');
      return;
    }
    ready = false;
    var restarted = engine.stop();
    finishRun(null);
    appendOutput('Stopped. Variables were cleared.', 'stdout');
    announce('Stopped. Variables were cleared.');
    varsBar.innerHTML = NO_VARS;
    statusDot.classList.add('loading');
    statusText.textContent = 'Restarting';
    restarted.then(function () {}, function () {});
    whenReady();
  }

  // Returns how long the run took, as shown beside the output.
  function finishRun(t0) {
    stopProgress();
    var took = '';
    if (t0 !== null) {
      var elapsed = performance.now() - t0;
      took = elapsed < 1 ? '<1ms' : Math.round(elapsed) + 'ms';
      timingEl.textContent = took;
      statusText.textContent = 'Ready';
    }
    // Read from the start, unless it went wrong at the end.
    if (t0 !== null && !output.querySelector('.pg-output-error')) output.scrollTop = 0;
    running = false;
    runBtn.classList.remove('running');
    runBtn.innerHTML = RUN_LABEL;
    runBtn.title = RUN_TITLE;
    return took;
  }

  // `layout` is 'table' or 'data' for text with columns or indents to keep.
  function appendOutput(text, kind, typeName, layout) {
    var line = document.createElement('div');
    line.className = 'pg-output-line';
    if (kind === 'error') line.className += ' pg-output-error';
    else if (kind === 'result') line.className += ' pg-output-result';
    else if (kind === 'note') line.className += ' pg-output-note';
    else line.className += ' pg-output-stdout';
    if (layout === 'table' || layout === 'data') line.className += ' pg-block';
    if (layout === 'data') colourKeys(line, text);
    else line.textContent = text;

    if (typeName && kind === 'result') {
      var typeSpan = document.createElement('span');
      typeSpan.className = 'pg-output-type';
      typeSpan.textContent = '  : ' + typeName;
      line.appendChild(typeSpan);
    }

    output.appendChild(line);
    output.scrollTop = output.scrollHeight;
  }

  // The field names of a laid-out record, in the accent colour.
  function colourKeys(line, text) {
    text.split('\n').forEach(function (row, i) {
      if (i) line.appendChild(document.createTextNode('\n'));
      var indent = /^ */.exec(row)[0];
      var key = window.BlResultFormat.KEY.exec(row.slice(indent.length));
      if (!key) { line.appendChild(document.createTextNode(row)); return; }
      line.appendChild(document.createTextNode(indent));
      var name = document.createElement('span');
      name.className = 'pg-key';
      name.textContent = key[1];
      line.appendChild(name);
      line.appendChild(document.createTextNode(row.slice(indent.length + key[1].length)));
    });
  }

  // The values of a printed table: the first left of the same size and names.
  function takeTable(tables, text) {
    var lines = text.split('\n');
    var size = /^Table: (\d+) rows x (\d+) cols/.exec(lines[0]);
    for (var i = 0; size && i < tables.length; i++) {
      var t = tables[i];
      if (t.totalRows === +size[1] && t.columns.length === +size[2] && (lines[1] || '').trim().indexOf(String(t.columns[0]).slice(0, 8)) === 0) {
        return tables.splice(i, 1)[0];
      }
    }
    return null;
  }

  // Tabs between columns, which spreadsheets paste as columns.
  function appendTableCopy(table) {
    if (!table || !table.rows.length) return;
    var actions = document.createElement('div');
    actions.className = 'pg-figure-actions';
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'pg-btn pg-btn-sm';
    b.textContent = 'Copy table';
    b.title = 'Copy with columns, to paste into a spreadsheet';
    b.addEventListener('click', function () {
      var text = [table.columns].concat(table.rows).map(function (row) {
        return row.map(function (value) {
          return value === null || value === undefined ? '' : String(value).replace(/[\t\r\n]+/g, ' ');
        }).join('\t');
      }).join('\n');
      var part = table.rows.length < table.totalRows;
      var copied = navigator.clipboard && navigator.clipboard.writeText
        ? navigator.clipboard.writeText(text) : Promise.reject();
      copied.then(function () { flash(b, part ? 'Copied the first ' + table.rows.length + ' of ' + table.totalRows + ' rows' : 'Copied'); },
                  function () { flash(b, 'Could not copy'); });
    });
    actions.appendChild(b);
    output.appendChild(actions);
  }

  function appendSvg(svgStr) {
    var svg = window.BlSafeSvg.sanitize(svgStr);
    // Not a drawing after all: show it as the text it is.
    if (!svg) { appendOutput(svgStr, 'stdout'); return; }
    var figure = document.createElement('div');
    figure.className = 'pg-figure';
    var frame = document.createElement('div');
    frame.appendChild(svg);
    figure.appendChild(frame);
    var actions = document.createElement('div');
    actions.className = 'pg-figure-actions';
    ['SVG', 'PNG'].forEach(function (kind) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'pg-btn pg-btn-sm';
      b.textContent = 'Save ' + kind;
      b.addEventListener('click', function () { saveFigure(svg, kind, b); });
      actions.appendChild(b);
    });
    if (window.ClipboardItem && navigator.clipboard && navigator.clipboard.write) {
      var copy = document.createElement('button');
      copy.type = 'button';
      copy.className = 'pg-btn pg-btn-sm';
      copy.textContent = 'Copy image';
      copy.addEventListener('click', function () {
        // Safari wants the promise itself, made while the click is handled.
        navigator.clipboard.write([new window.ClipboardItem({ 'image/png': pngOf(svg) })])
          .then(function () { flash(copy, 'Copied'); }, function () { flash(copy, 'Could not copy'); });
      });
      actions.appendChild(copy);
    }
    figure.appendChild(actions);
    output.appendChild(figure);
    output.scrollTop = output.scrollHeight;
  }

  // ── Saving results ──
  // Made in the page; nothing is uploaded.
  function download(blob, extension) {
    var name = (opened ? opened.name : 'biolang').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    var link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = (name || 'biolang') + '.' + extension;
    link.click();
    setTimeout(function () { URL.revokeObjectURL(link.href); }, 10000);
  }

  function saveFigure(svg, kind, button) {
    if (kind === 'SVG') { download(drawing(svg).blob, 'svg'); return; }
    pngOf(svg).then(function (png) { download(png, 'png'); }, function () { flash(button, 'Could not save'); });
  }

  // The plot at the size it was drawn at, whatever the window makes of it.
  function drawing(svg) {
    var box = svg.viewBox && svg.viewBox.baseVal;
    var width = parseFloat(svg.getAttribute('width')) || (box && box.width) || svg.clientWidth;
    var height = parseFloat(svg.getAttribute('height')) || (box && box.height) || svg.clientHeight;
    var copy = svg.cloneNode(true);
    copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    copy.setAttribute('width', width);
    copy.setAttribute('height', height);
    return { width: width, height: height, blob: new Blob([new XMLSerializer().serializeToString(copy)], { type: 'image/svg+xml' }) };
  }

  function pngOf(svg) {
    var plot = drawing(svg);
    var url = URL.createObjectURL(plot.blob);
    return new Promise(function (resolve, reject) {
      var image = new Image();
      image.onload = function () {
        // Twice the size, to stay sharp on a slide or in print.
        var canvas = document.createElement('canvas');
        canvas.width = Math.round(plot.width * 2);
        canvas.height = Math.round(plot.height * 2);
        var context = canvas.getContext('2d');
        context.fillStyle = '#fff';
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        canvas.toBlob(function (png) { if (png) resolve(png); else reject(new Error('no image')); }, 'image/png');
      };
      image.onerror = function () { URL.revokeObjectURL(url); reject(new Error('not drawn')); };
      image.src = url;
    });
  }

  // What was printed, without the page's own notes and buttons.
  function outputText() {
    return Array.prototype.map.call(output.querySelectorAll('.pg-output-line:not(.pg-output-note)'),
      function (line) { return line.textContent; }).join('\n');
  }

  document.getElementById('pg-save').addEventListener('click', function () {
    var text = outputText();
    if (text) download(new Blob([text + '\n'], { type: 'text/plain' }), 'txt');
    else flash(this, 'No text yet');
  });

  // ── Variables bar ──
  function updateVarsBar() {
    if (!ready) return;
    engine.listVariables().then(function (varsJson) {
      var vars = JSON.parse(varsJson);
      if (vars.length === 0) {
        varsBar.innerHTML = NO_VARS;
        return;
      }
      var html = '';
      for (var i = 0; i < vars.length; i++) {
        var v = vars[i];
        html += '<span class="pg-var-tag">';
        html += '<span class="pg-var-name">' + escapeHtml(v.name) + '</span>';
        html += '<span class="pg-var-type">' + escapeHtml(v.type) + '</span>';
        html += '</span>';
      }
      varsBar.innerHTML = html;
    }).catch(function () { /* the bar is a convenience */ });
  }

  // ── Buttons ──
  runBtn.addEventListener('click', function () {
    if (running) stopRun(); else runCode();
  });

  clearBtn.addEventListener('click', function () {
    output.innerHTML = '';
    timingEl.textContent = '';
    if (language() === 'biolang') showWelcome();
  });

  // Forgets the variables; what earlier runs printed stays.
  resetBtn.addEventListener('click', function () {
    if (!ready || running) return;
    engine.reset().then(function () {
      varsBar.innerHTML = NO_VARS;
      var welcome = output.querySelector('.pg-welcome');
      if (welcome) welcome.remove();
      appendOutput('Variables cleared.', 'note');
      announce('Variables cleared.');
    }).catch(function () {});
  });

  if (copyBtn) copyBtn.addEventListener('click', function () {
    var text = outputText();
    if (!text) return;
    var copied = navigator.clipboard && navigator.clipboard.writeText
      ? navigator.clipboard.writeText(text) : Promise.reject();
    copied.then(function () { flash(copyBtn, 'Copied'); },
                function () { flash(copyBtn, 'Could not copy'); });
  });

  // ── Format ──
  var formatBtn = document.getElementById('pg-format');
  if (formatBtn) formatBtn.addEventListener('click', function () {
    if (!ready || running || !editor.value.trim()) return;
    engine.call('format', editor.value, 4).then(function (formatted) {
      if (typeof formatted !== 'string' || formatted === editor.value) return;
      editor.value = formatted;
      updateLineNumbers();
      saveCode();
    }).catch(function () { /* code that does not parse is left as it is */ });
  });

  // ── Share ──
  // The code travels in the link itself, after the #, which browsers do not
  // send to any server. Opening such a link fills the editor and stops there:
  // code from someone else runs when the reader presses Run.
  // #code= holds BioLang; another language's link names it: #javascript=.
  function sharePrefix() { return '#' + (language() === 'biolang' ? 'code' : language()) + '='; }
  var MAX_SHARE_URL = 8000;

  function encodeShared(text) {
    var bytes = new TextEncoder().encode(text);
    var binary = '';
    for (var i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function decodeShared(encoded) {
    try {
      var binary = atob(encoded.replace(/-/g, '+').replace(/_/g, '/'));
      var bytes = new Uint8Array(binary.length);
      for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch (e) {
      return null;
    }
  }

  function flash(button, text) {
    var label = button.textContent;
    button.textContent = text;
    setTimeout(function () { button.textContent = label; }, 2000);
  }

  var shareBtn = document.getElementById('pg-share');
  if (shareBtn) shareBtn.addEventListener('click', function () {
    if (!editor.value.trim()) return;
    var url = location.href.split('#')[0] + sharePrefix() + encodeShared(editor.value);
    if (url.length > MAX_SHARE_URL) {
      flash(shareBtn, 'Too long for a link');
      return;
    }
    history.replaceState(null, '', url);
    var copied = navigator.clipboard && navigator.clipboard.writeText
      ? navigator.clipboard.writeText(url) : Promise.reject();
    copied.then(function () { flash(shareBtn, 'Link copied'); },
                function () { flash(shareBtn, 'Link is in the address bar'); });
  });

  // True when the address held a shared link, readable or not.
  function loadShared() {
    var link = /^#([a-z]+)=(.*)$/.exec(location.hash);
    var picker = document.getElementById('pg-language');
    if (!link || (link[1] !== 'code' && !picker.querySelector('option[value="' + link[1] + '"]'))) return false;
    var code = decodeShared(link[2]);
    if (code === null) {
      appendOutput('This link does not hold readable code.', 'error');
      return true;
    }
    if (link[1] !== 'code' && link[1] !== 'biolang') {
      window.PlaygroundLanguages.openShared(link[1], code);
      return true;
    }
    if (language() !== 'biolang') window.PlaygroundLanguages.choose('biolang');
    editor.value = code;
    updateLineNumbers();
    recognise();
    var welcome = output.querySelector('.pg-welcome');
    if (welcome) welcome.remove();
    appendOutput('Code from a shared link. Read it, then press Run.', 'stdout');
    return true;
  }
  window.addEventListener('hashchange', loadShared);

  // ── Examples dropdown ──
  var EXAMPLES = [
    { cat: 'Basics' },
    { name: 'Hello DNA', code:
      '# DNA sequence basics\n' +
      'let seq = dna"ATCGATCGATCG"\n' +
      'println(f"Sequence: {seq}")\n' +
      'println(f"Length:   {seq_len(seq)} bp")\n' +
      'println(f"GC:      {round(gc_content(seq) * 100, 1)}%")\n\n' +
      '# DNA literals are first-class types\n' +
      'let prot = protein"MKAF"\n' +
      'println(f"Protein: {prot}")\n' +
      'println(f"Protein length: {len(prot)} aa")\n'
    },
    { name: 'Variables & Types', code:
      '# BioLang is dynamically typed\n' +
      'let name = "BRCA1"\n' +
      'let count = 42\n' +
      'let ratio = 0.95\n' +
      'let active = true\n' +
      'let genes = ["TP53", "EGFR", "BRCA1"]\n\n' +
      'println(f"Gene: {name}")\n' +
      'println(f"Count: {count}")\n' +
      'println(f"Genes: {genes}")\n' +
      'println(f"Length: {len(genes)}")\n'
    },
    { name: 'Pipes & Transforms', code:
      '# Pipe operator |> passes result as first argument\n' +
      'let nums = [3, 1, 4, 1, 5, 9, 2, 6]\n\n' +
      'let result = nums\n' +
      '  |> filter(|n| n > 3)\n' +
      '  |> sort()\n' +
      '  |> map(|n| n * 10)\n\n' +
      'println(f"Original: {nums}")\n' +
      'println(f"Filtered, sorted, scaled: {result}")\n' +
      'println(f"Sum: {sum(result)}")\n'
    },
    { cat: 'Bioinformatics' },
    { name: 'DNA Operations', code:
      '# Full DNA analysis pipeline\n' +
      'let seq = dna"ATCGATCGATCG"\n' +
      'println(f"Sequence:    {seq}")\n' +
      'println(f"Complement:  {complement(seq)}")\n' +
      'println(f"Rev-comp:    {reverse_complement(seq)}")\n' +
      'println(f"Transcribed: {transcribe(seq)}")\n\n' +
      '# Translate a coding sequence\n' +
      'let coding = dna"ATGAAAGCTTTTGACTGA"\n' +
      'println(f"DNA:     {coding}")\n' +
      'println(f"Protein: {translate(coding)}")\n'
    },
    { name: 'GC Content Analysis', code:
      '# Analyze GC content using built-in functions\n' +
      'let sequences = [\n' +
      '  dna"ATCGATCGATCGATCG",\n' +
      '  dna"GCGCGCGCATATATAT",\n' +
      '  dna"AAATTTAAATTTAAAT",\n' +
      '  dna"GCGCGCGCGCGCGCGC"\n' +
      ']\n\n' +
      'let gc_values = sequences |> map(|s| round(gc_content(s) * 100, 1))\n' +
      'println(f"GC% values: {gc_values}")\n' +
      'println(f"Mean GC%:   {round(mean(gc_values), 1)}")\n' +
      'println(f"Min GC%:    {min(gc_values)}")\n' +
      'println(f"Max GC%:    {max(gc_values)}")\n'
    },
    { name: 'K-mer Counting', code:
      '# Count k-mers in a DNA sequence\n' +
      'let seq = dna"ATCGATCGATCGATCG"\n\n' +
      '# kmer_count returns a table of k-mer frequencies\n' +
      'let tri = kmer_count(seq, 3)\n' +
      'println("3-mer counts:")\n' +
      'println(tri)\n\n' +
      '# Try different k values\n' +
      'let di = kmer_count(seq, 2)\n' +
      'println("\\n2-mer counts:")\n' +
      'println(di)\n'
    },
    { name: 'Sequence Literals', code:
      '# BioLang has native DNA, RNA, and Protein literals\n' +
      'let dna_seq = dna"ATGAAAGCGTTCGAA"\n' +
      'let rna_seq = rna"AUGAAAGCGUUCGAA"\n' +
      'let prot = protein"MKAFEPG"\n\n' +
      'println(f"DNA:     {dna_seq} ({seq_len(dna_seq)} bp)")\n' +
      'println(f"RNA:     {rna_seq} ({seq_len(rna_seq)} bases)")\n' +
      'println(f"Protein: {prot} ({len(prot)} aa)")\n\n' +
      '# Type checking\n' +
      'println(f"DNA type:     {type(dna_seq)}")\n' +
      'println(f"RNA type:     {type(rna_seq)}")\n' +
      'println(f"Protein type: {type(prot)}")\n'
    },
    { name: 'ORF Finding', code:
      '# Find open reading frames in a sequence\n' +
      'let seq = dna"AATGATGAAAGCTTTTGACTGAATCGATG"\n' +
      '# At least 15 bases long, stop codon included\n' +
      'let orfs = find_orfs(seq, 15)\n' +
      'println(f"Sequence: {seq}")\n' +
      'println(f"Found {len(orfs)} ORFs:")\n' +
      'orfs |> each(|orf| println(f"  {orf}"))\n\n' +
      '# Codon usage analysis\n' +
      'let coding = dna"ATGAAAGCTTTTGACTGA"\n' +
      'let usage = codon_usage(coding)\n' +
      'println(f"\\nCodon usage: {usage}")\n'
    },
    { cat: 'Statistics' },
    { name: 'Descriptive Stats', code:
      '# Statistical functions\n' +
      'let data = [2.5, 3.1, 4.7, 5.2, 3.8, 6.1, 4.3, 5.5]\n\n' +
      'println(f"Mean:   {round(mean(data), 2)}")\n' +
      'println(f"Median: {median(data)}")\n' +
      'println(f"Stdev:  {round(stdev(data), 2)}")\n' +
      'println(f"Min:    {min(data)}")\n' +
      'println(f"Max:    {max(data)}")\n' +
      'println(f"Sum:    {sum(data)}")\n' +
      'println(f"Sorted: {sort(data)}")\n'
    },
    { name: 'Hypothesis Testing', code:
      '# T-test: are tumor and normal different?\n' +
      'let normal = [5.2, 4.8, 5.1, 4.9, 5.3]\n' +
      'let tumor = [8.1, 7.9, 8.5, 7.6, 8.3]\n\n' +
      'let result = ttest(normal, tumor)\n' +
      'println(f"t-statistic: {round(result.statistic, 3)}")\n' +
      'println(f"p-value:     {result.p_value}")\n' +
      'println(f"Significant: {result.p_value < 0.05}")\n\n' +
      '# Correlation\n' +
      'let x = [1.0, 2.0, 3.0, 4.0, 5.0]\n' +
      'let y = [2.1, 4.0, 5.8, 8.1, 9.9]\n' +
      'let r = cor(x, y)\n' +
      'println(f"\\nCorrelation: {round(r, 4)}")\n'
    },
    { name: 'Linear Regression', code:
      '# Simple linear regression\n' +
      'let x = [1.0, 2.0, 3.0, 4.0, 5.0, 6.0]\n' +
      'let y = [2.1, 3.9, 6.2, 7.8, 10.1, 12.3]\n\n' +
      'let model = lm(x, y)\n' +
      'println(f"Slope:     {round(model.slope, 3)}")\n' +
      'println(f"Intercept: {round(model.intercept, 3)}")\n' +
      'println(f"R-squared: {round(model.r_squared, 3)}")\n' +
      'println(f"p-value:   {model.p_value}")\n'
    },
    { cat: 'Data & Functions' },
    { name: 'Records', code:
      '# Records (like structs/objects)\n' +
      'let gene = {\n' +
      '  name: "BRCA1",\n' +
      '  chrom: "chr17",\n' +
      '  start: 43044295,\n' +
      '  end: 43125483\n' +
      '}\n\n' +
      'println(f"Gene: {gene.name}")\n' +
      'println(f"Location: {gene.chrom}:{gene.start}-{gene.end}")\n' +
      'println(f"Length: {gene.end - gene.start} bp")\n'
    },
    { name: 'Functions & Closures', code:
      '# Define custom functions\n' +
      'fn classify_gc(seq) {\n' +
      '  let gc = gc_content(seq) * 100\n' +
      '  if gc > 60.0 { "GC-rich" } else if gc < 40.0 { "AT-rich" } else { "balanced" }\n' +
      '}\n\n' +
      'let seqs = [\n' +
      '  dna"GCGCGCGCGC",\n' +
      '  dna"ATATATATAT",\n' +
      '  dna"ATCGATCGAT"\n' +
      ']\n\n' +
      'seqs |> each(|s| {\n' +
      '  let gc = round(gc_content(s) * 100, 1)\n' +
      '  println(f"{s}: GC={gc}% -> {classify_gc(s)}")\n' +
      '})\n'
    }
  ];
  // Plots and database queries (js/playground-examples.js).
  EXAMPLES = EXAMPLES.concat(window.PlaygroundExamples || []);

  // Code that came from an example: replacing it loses nothing of the user's.
  var knownCode = {};
  knownCode[STARTER] = true;
  EXAMPLES.forEach(function (ex) { if (ex.code) knownCode[ex.code] = true; });

  function indexOfExample(name) {
    for (var i = 0; i < EXAMPLES.length; i++) if (EXAMPLES[i].name === name) return i;
    return -1;
  }

  // The topic chosen beside the list; '' is all of them.
  var topic = '';

  // What an example shows is its first comment line.
  function aboutExample(code) {
    var first = /^# *(.+)/.exec(code || '');
    return first ? first[1] : '';
  }

  function exampleRow(attribute, name, about, note) {
    return '<button type="button" ' + attribute + '><span class="pg-ex-name">' + escapeHtml(name) + '</span>'
      + (note ? '<span class="pg-ex-note"> \u00b7 ' + escapeHtml(note) + '</span>' : '')
      + (about ? '<span class="pg-ex-about">' + escapeHtml(about) + '</span>' : '') + '</button>';
  }

  // The topics are the headings of the list, with how many examples each has.
  function buildTopics() {
    var topics = [];
    Array.prototype.forEach.call(exList.children, function (node) {
      if (node.classList.contains('pg-ex-cat')) topics.push({ name: node.textContent, count: 0 });
      else if (topics.length) topics[topics.length - 1].count++;
    });
    var all = { name: '', count: exampleButtons().length };
    exTopics.innerHTML = [all].concat(topics).map(function (t) {
      return '<button type="button" data-topic="' + escapeHtml(t.name) + '" aria-pressed="' + (t.name === topic) + '">'
        + escapeHtml(t.name || 'All examples') + ' <span>' + t.count + '</span></button>';
    }).join('');
  }

  function chooseTopic(name) {
    topic = name;
    Array.prototype.forEach.call(exTopics.children, function (b) {
      b.setAttribute('aria-pressed', String(b.dataset.topic === name));
    });
    filterExamples();
    exResults.scrollTop = 0;
  }

  exTopics.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-topic]');
    if (!btn) return;
    exSearch.value = '';
    chooseTopic(btn.dataset.topic);
  });

  // The samples of the SDK language chosen, or null while it is BioLang.
  var sdkExamples = null;
  var packRows = ''; // the example packs' rows, once their catalog is here

  function renderExamples() {
    var html = '';
    if (sdkExamples) {
      var group = null;
      sdkExamples.forEach(function (item) {
        if (item.group !== group) html += topicHeading(group = item.group);
        html += exampleRow('data-sdk-ex="' + escapeHtml(item.id) + '"', item.title, item.summary, item.network ? 'needs the network' : '');
      });
    } else {
      EXAMPLES.forEach(function (ex, i) {
        html += ex.cat ? topicHeading(ex.cat)
          : exampleRow('data-ex="' + i + '"', ex.name, aboutExample(ex.code), ex.network ? 'needs the network' : '');
      });
      html += packRows;
    }
    exList.innerHTML = html;
    updateExampleCount();
    filterExamples();
  }

  function topicHeading(name) {
    return '<div class="pg-ex-cat" role="heading" aria-level="3">' + escapeHtml(name) + '</div>';
  }

  exList.addEventListener('click', function (e) {
    var btn = e.target.closest('button');
    if (!btn) return;
    if (btn.dataset.packEx) {
      loadPackProblem(btn.dataset.packEx, btn);
    } else if (btn.dataset.sdkEx) {
      openSdkExample(btn.dataset.sdkEx);
    } else {
      var ex = EXAMPLES[parseInt(btn.dataset.ex, 10)];
      if (ex && ex.code) loadIntoEditor(ex.code, ex.name);
    }
  });

  // Its code; a language that runs here runs it, any other shows its known output.
  function openSdkExample(id) {
    closeExamples(false);
    window.PlaygroundLanguages.open(id);
    showPane('code');
  }

  function exampleButtons() {
    return Array.prototype.slice.call(exList.querySelectorAll('button'));
  }

  function updateExampleCount() {
    var count = exampleButtons().length;
    exLabel.textContent = count ? 'Examples (' + count + ')' : 'Examples';
    buildTopics();
  }

  // Every word typed must appear in the example's name, its description or its
  // topic's name. A search looks in every topic.
  function filterExamples() {
    var words = exSearch.value.toLowerCase().split(/\s+/).filter(Boolean);
    var heading = null;
    var headingShown = false;
    var any = false;
    function closeGroup() { if (heading) heading.style.display = headingShown ? '' : 'none'; }
    var nodes = exList.children;
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      if (node.classList.contains('pg-ex-cat')) {
        closeGroup();
        heading = node;
        headingShown = false;
        continue;
      }
      var hay = ((heading ? heading.textContent : '') + ' ' + node.textContent).toLowerCase();
      var show = words.length
        ? words.every(function (w) { return hay.indexOf(w) >= 0; })
        : !topic || (heading && heading.textContent === topic);
      node.style.display = show ? '' : 'none';
      if (show) { headingShown = true; any = true; }
    }
    closeGroup();
    exNone.hidden = any;
    exTopics.classList.toggle('searching', words.length > 0);
  }

  function visibleExamples() {
    return exampleButtons().filter(function (b) { return b.style.display !== 'none'; });
  }

  function openExamples() {
    exMenu.classList.add('open');
    exToggle.setAttribute('aria-expanded', 'true');
    exSearch.value = '';
    filterExamples();
    exampleButtons().forEach(function (b) {
      var ex = EXAMPLES[parseInt(b.dataset.ex, 10)];
      if (sdkExamples ? opened && b.dataset.sdkEx === opened.id : ex && ex.code === editor.value) b.setAttribute('aria-current', 'true');
      else b.removeAttribute('aria-current');
    });
    exSearch.focus();
  }

  function closeExamples(returnFocus) {
    if (!exMenu.classList.contains('open')) return;
    exMenu.classList.remove('open');
    exToggle.setAttribute('aria-expanded', 'false');
    if (returnFocus) exToggle.focus();
  }

  // ── Which example is in the editor ──
  var opened = null; // { name, code } of the example last opened

  function showTitle() {
    if (!opened && !editor.value.trim()) titleEl.textContent = '';
    else if (!opened) titleEl.textContent = editor.value === STARTER ? 'A first look' : 'Your code';
    else titleEl.textContent = opened.name + (editor.value === opened.code ? '' : ' (edited)');
    titleEl.title = titleEl.textContent;
    nextBtn.hidden = nextExample() === null;
  }

  // The example after the open one, in the menu's order.
  function nextExample() {
    if (!opened) return null;
    var i;
    if (sdkExamples) {
      for (i = 0; i < sdkExamples.length; i++) if (sdkExamples[i].id === opened.id) return sdkExamples[i + 1] || null;
      return null;
    }
    i = indexOfExample(opened.name);
    if (i < 0) return null;
    for (i++; i < EXAMPLES.length; i++) if (EXAMPLES[i].code) return EXAMPLES[i];
    return null;
  }

  // Saved code that is an example, unchanged, is still that example.
  function recognise() {
    if (language() !== 'biolang') { showTitle(); return; }
    opened = null;
    EXAMPLES.forEach(function (ex) { if (ex.code && ex.code === editor.value) opened = { name: ex.name, code: ex.code }; });
    showTitle();
  }

  editor.addEventListener('input', showTitle);
  nextBtn.addEventListener('click', function () {
    var next = nextExample();
    if (!next) return;
    if (sdkExamples) openSdkExample(next.id);
    else loadIntoEditor(next.code, next.name);
  });

  // ── First visit: what to do, where the output will go ──
  var STARTERS = ['Hello DNA', 'K-mer Counting', 'Volcano and MA plots', 'A gene in NCBI and Ensembl'];

  function showWelcome() {
    if (output.firstChild) return;
    var box = document.createElement('div');
    box.className = 'pg-welcome';
    var intro = document.createElement('p');
    intro.textContent = 'Press Run (' + SHORTCUT + ') to run the code, or start from one of these:';
    box.appendChild(intro);
    var list = document.createElement('div');
    list.className = 'pg-starters';
    STARTERS.forEach(function (name) {
      var i = indexOfExample(name);
      if (i < 0) return;
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'pg-btn';
      b.dataset.starter = String(i);
      b.textContent = name;
      list.appendChild(b);
    });
    box.appendChild(list);
    var heading = document.createElement('h2');
    heading.textContent = 'Examples by topic';
    box.appendChild(heading);
    var topics = document.createElement('div');
    topics.className = 'pg-topics';
    Array.prototype.forEach.call(exTopics.children, function (from) {
      if (!from.dataset.topic) return;
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'pg-btn';
      b.dataset.openTopic = from.dataset.topic;
      b.innerHTML = from.innerHTML;
      topics.appendChild(b);
    });
    box.appendChild(topics);
    var all = document.createElement('button');
    all.type = 'button';
    all.className = 'pg-btn pg-btn-examples';
    all.id = 'pg-browse';
    all.textContent = 'Browse all examples';
    box.appendChild(all);
    output.appendChild(box);
  }

  output.addEventListener('click', function (e) {
    var starter = e.target.closest('[data-starter]');
    if (starter) {
      var ex = EXAMPLES[parseInt(starter.dataset.starter, 10)];
      if (ex) loadIntoEditor(ex.code, ex.name);
      return;
    }
    var byTopic = e.target.closest('[data-open-topic]');
    if (byTopic || e.target.closest('#pg-browse')) {
      e.stopPropagation();
      openExamples();
      chooseTopic(byTopic ? byTopic.dataset.openTopic : '');
    }
  });

  // ── Loading an example keeps what it replaced ──
  var stashed = null;

  function hideRestore() {
    stashed = null;
    restoreBar.hidden = true;
  }

  restoreBtn.addEventListener('click', function () {
    if (stashed === null) return;
    editor.value = stashed;
    hideRestore();
    recognise();
    updateLineNumbers();
    saveCode();
    editor.focus();
    announce('Your code is back in the editor.');
  });
  restoreDismiss.addEventListener('click', hideRestore);

  function loadIntoEditor(code, name) {
    var previous = editor.value;
    if (previous !== code && previous.trim() && !knownCode[previous]) stashed = previous;
    knownCode[code] = true;
    if (stashed !== null) {
      restoreText.textContent = 'Replaced your code with '
        + (name ? '\u201c' + name + '\u201d' : 'an example') + '.';
      restoreBar.hidden = false;
    }
    editor.value = code;
    editor.scrollTop = 0;
    updateLineNumbers();
    saveCode();
    opened = name ? { name: name, code: code } : null;
    showTitle();
    showPane('output');
    closeExamples(false);
    // Start clean and run. A script still running is stopped first, which
    // replaces the interpreter: the example then has to wait for the new one,
    // as it does when the page itself has not finished loading. Running at
    // once printed "not loaded yet" in place of the example's output.
    if (running) stopRun();
    if (!ready) {
      engine.ready.then(function () {
        // Unless something else has been put in the editor meanwhile.
        if (editor.value === code && !running) runCode();
      }, function () { /* whenReady() reports a failed load */ });
      return;
    }
    // Calls reach the worker in order, so the reset is done before the run.
    engine.reset().catch(function () {});
    varsBar.innerHTML = '';
    runCode();
  }

  // ── Example packs ──
  //
  // The pack catalog is published alongside the site by scripts/build-packs.mjs,
  // so new packs appear here without editing this file. Failure is silent by
  // design: the playground's own examples are built in, and a missing catalog
  // (offline, or a site built before packs existed) must not break them.

  var packProblems = {};
  var packBundles = {};

  function packsBase() {
    return (window.__blPacksBase || '/packs');
  }

  function loadPacksIntoMenu() {
    fetch(packsBase() + '/index.json')
      .then(function (response) { return response.ok ? response.json() : Promise.reject(); })
      .then(function (catalog) {
        var html = '';
        (catalog.packs || []).forEach(function (pack) {
          html += topicHeading(pack.name);
          (pack.index || []).forEach(function (problem) {
            var key = pack.id + ':' + problem.id;
            packProblems[key] = { pack: pack, problem: problem };
            // Say up front which ones need the network, so a reader does not
            // discover it only after pressing Run and waiting on a request.
            var suffix = problem.network ? 'needs NCBI'
              : problem.status !== 'solved' ? 'partial'
              : '';
            html += exampleRow('data-pack-ex="' + escapeHtml(key) + '"', problem.id + ' — ' + problem.title, '', suffix);
          });
        });
        packRows = html;
        if (html && !sdkExamples) renderExamples();
      })
      .catch(function () { /* no catalog published; built-in examples still work */ });
  }

  function loadPackProblem(key, btn) {
    var entry = packProblems[key];
    if (!entry) return;
    var pack = entry.pack;
    var title = entry.problem.id + ' — ' + entry.problem.title;
    var cached = packBundles[pack.id];
    if (cached) {
      loadIntoEditor(cached.files[entry.problem.file] || '', title);
      return;
    }
    var label = btn.innerHTML;
    btn.textContent = 'Downloading ' + pack.name + '…';
    fetch(packsBase() + '/' + pack.bundle.file)
      .then(function (response) { return response.ok ? response.json() : Promise.reject(); })
      .then(function (bundle) {
        packBundles[pack.id] = bundle;
        btn.innerHTML = label;
        loadIntoEditor(bundle.files[entry.problem.file] || '', title);
      })
      .catch(function () {
        btn.innerHTML = label;
        // Report rather than leaving a button that quietly does nothing.
        if (statusText) statusText.textContent = 'Could not download ' + pack.name;
      });
  }

  renderExamples();
  loadPacksIntoMenu();

  exToggle.addEventListener('click', function (e) {
    e.stopPropagation();
    if (exMenu.classList.contains('open')) closeExamples(false);
    else openExamples();
  });
  document.addEventListener('click', function () { closeExamples(false); });
  exMenu.addEventListener('click', function (e) { e.stopPropagation(); });
  exSearch.addEventListener('input', filterExamples);

  // Arrow keys move through the list, Escape closes it; focus leaving the
  // menu closes it too, so it never sits open behind the keyboard.
  exMenu.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeExamples(true);
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return;
    var items = exTopics.contains(document.activeElement)
      ? Array.prototype.slice.call(exTopics.children) : visibleExamples();
    if (!items.length) return;
    var at = items.indexOf(document.activeElement);
    if ((e.key === 'Home' || e.key === 'End') && at < 0) return;
    e.preventDefault();
    if (e.key === 'Home') items[0].focus();
    else if (e.key === 'End') items[items.length - 1].focus();
    else if (e.key === 'ArrowDown') items[at < 0 ? 0 : Math.min(at + 1, items.length - 1)].focus();
    else if (at <= 0) exSearch.focus();
    else items[at - 1].focus();
  });
  exWrap.addEventListener('focusout', function (e) {
    if (e.relatedTarget && !exWrap.contains(e.relatedTarget)) closeExamples(false);
  });

  // A shared link wins over saved code; saved code over the starter.
  // One in another language waits for the language selector, below.
  var sharedOther = /^#(?!code=|biolang=)[a-z]+=/.test(location.hash);
  var shared = !sharedOther && loadShared();
  if (!shared) {
    var saved = savedCode();
    if (saved) {
      editor.value = saved;
      updateLineNumbers();
    }
    showWelcome();
  }
  recognise();

  if (window.PlaygroundLanguages) {
    window.PlaygroundLanguages.init({
      editor: editor,
      output: output,
      runButton: runBtn,
      runTitle: RUN_TITLE,
      setEditor: function (text) {
        editor.value = text;
        // New code starts at its top, with the line numbers beside it.
        editor.scrollTop = 0;
        editor.dispatchEvent(new Event('scroll'));
        updateLineNumbers();
        // The replaced BioLang code is offered again on coming back to it.
        restoreBar.hidden = stashed === null || language() !== 'biolang';
        saveCode();
        recognise();
      },
      clearOutput: function () {
        output.innerHTML = '';
        timingEl.textContent = '';
      },
      appendOutput: appendOutput,
      setExamples: function (list) {
        sdkExamples = list;
        opened = null;
        topic = '';
        renderExamples();
      },
      openedExample: function (item) { opened = item; },
      // The BioLang example in the editor, unchanged, or null.
      openExampleName: function () { return opened && editor.value === opened.code ? opened.name : null; },
      // The BioLang example of this name, unless the editor holds code of the reader's.
      openTwin: function (name) {
        var i = indexOfExample(name);
        if (i < 0 || (editor.value.trim() && !knownCode[editor.value])) return;
        editor.value = EXAMPLES[i].code;
        editor.scrollTop = 0;
        updateLineNumbers();
        restoreBar.hidden = true;
        saveCode();
        recognise();
      },
      run: runCode,
      showWelcome: showWelcome,
      isRunning: function () { return running; },
      stop: stopRun,
      status: function (text) { statusText.textContent = text; },
      restoreStatus: function () {
        runBtn.title = RUN_TITLE;
        statusText.textContent = ready ? 'Ready' : (statusDot.classList.contains('error') ? 'Failed to load' : 'Loading BioLang');
      },
      sharedLink: function () { return shared || sharedOther; },
    });
    if (sharedOther) loadShared();
  }

  // ── Utility ──
  function escapeHtml(str) {
    var div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

})();
