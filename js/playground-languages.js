// The Playground's language selector.
//
// BioLang runs in the page, as before (js/wasm-playground.js). Choosing
// another language shows the examples of oriclabs/biolang-samples in that
// SDK: the very code its CI runs, with the output CI checks it against
// (js/playground-sdk-examples.json, written by
// scripts/build-playground-sdk.mjs and fetched only when needed).
//
// JavaScript also runs here, with the real npm package, in a sandboxed frame
// (playground-runner.html) whose worker is ended by Stop. Python, R, C#, Go,
// Dart and C run on the reader's computer: Run is off, and the bar above the
// editor gives the command that runs the sample there.
//
// js/wasm-playground.js calls init() with the page's editor and output, and
// asks current() and run() when Run is pressed.
(function () {
  "use strict";

  var LANGUAGE_KEY = "bl-playground-language";
  var EXAMPLE_KEY = "bl-playground-sdk-example";
  var DRAFTS_KEY = "bl-playground-sdk-drafts";

  function byId(id) { return document.getElementById(id); }
  var app = byId("pg-app");
  var picker = byId("pg-language");
  var bar = byId("pg-sdk-bar");
  var barText = byId("pg-sdk-text");
  var command = byId("pg-sdk-command");
  var copyCommand = byId("pg-sdk-copy");
  var sourceLink = byId("pg-sdk-source");
  var undoEdits = byId("pg-sdk-undo");

  var ui = null;
  var data = null;
  var loading = null;
  var language = "biolang";
  var example = null;
  var biolangCode = null;
  // Whether the output panel shows the expected output (and its note).
  var showingExpected = false;
  var javascriptRuns = null;

  function stored(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }
  function store(key, value) {
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch (e) { /* storage blocked: the choice lasts until the page closes */ }
  }

  var drafts = {};
  try { drafts = JSON.parse(stored(DRAFTS_KEY) || "{}") || {}; } catch (e) { drafts = {}; }

  function languageName(key) {
    var option = picker.querySelector('option[value="' + key + '"]');
    return option ? option.textContent : key;
  }

  function loadExamples() {
    if (!loading) {
      loading = fetch("js/playground-sdk-examples.json")
        .then(function (response) {
          if (!response.ok) throw new Error("HTTP " + response.status);
          return response.json();
        })
        .then(function (json) {
          data = json;
          return json;
        });
      loading.catch(function () { loading = null; });
    }
    return loading;
  }

  function find(id) {
    for (var i = 0; i < data.examples.length; i++) if (data.examples[i].id === id) return data.examples[i];
    return data.examples[0];
  }

  // Whether this site has the npm package's files beside its module: the
  // published site does, a plain checkout does not.
  function canRunJavaScript() {
    if (javascriptRuns === null) {
      javascriptRuns = fetch("wasm/npm/browser.js", { method: "HEAD", cache: "no-store" })
        .then(function (response) { return response.ok; }, function () { return false; });
    }
    return javascriptRuns;
  }

  function edited() {
    return Boolean(example) && ui.editor.value !== example.code[language];
  }

  var EXPECTED_NOTE = "What this sample prints. The samples' CI runs the {name} version and checks it against this output.";
  var EDITED_NOTE = "You changed the code. This is what the unchanged sample prints, not what your version prints.";

  function expectedNote() {
    return (edited() ? EDITED_NOTE : EXPECTED_NOTE).replace("{name}", languageName(language));
  }

  function showExpected() {
    ui.clearOutput();
    ui.appendOutput(expectedNote(), "note");
    var lines = example.expected.replace(/\n$/, "").split("\n");
    lines.forEach(function (line) { ui.appendOutput(line, "stdout"); });
    showingExpected = true;
  }

  function updateBar() {
    // Code from a shared link is no sample: there is no command to give.
    bar.style.display = example ? "" : "none";
    if (!example) return;
    var name = languageName(language);
    command.textContent = example.run[language];
    sourceLink.href = data.repository + "/blob/main/" + example.sources[language];
    undoEdits.hidden = !edited();
    if (language !== "javascript") {
      barText.textContent = name + " runs on your computer, not in this page. To run this sample there, from a copy of biolang-samples:";
      return;
    }
    barText.textContent = "Checking whether JavaScript can run here…";
    canRunJavaScript().then(function (runs) {
      if (language !== "javascript") return;
      barText.textContent = runs
        ? "Runs in this page, with the biolang npm package, in a sandboxed frame. On your computer, from a copy of biolang-samples:"
        : "This copy of the site cannot run JavaScript yet. On your computer, from a copy of biolang-samples:";
    });
  }

  function updateRun() {
    var button = ui.runButton;
    if (language === "biolang") {
      button.disabled = false;
      ui.restoreStatus();
      return;
    }
    if (language !== "javascript") {
      button.disabled = true;
      button.title = languageName(language) + " runs on your computer: the bar above the code says how";
      ui.status("Runs on your computer");
      return;
    }
    button.disabled = true;
    ui.status("Checking");
    canRunJavaScript().then(function (runs) {
      if (language !== "javascript") return;
      button.disabled = !runs;
      button.title = runs ? ui.runTitle : "This copy of the site cannot run JavaScript yet";
      ui.status(runs ? "Ready" : "Runs on your computer");
    });
  }

  function keepDraft() {
    if (!example || language === "biolang") return;
    var forLanguage = drafts[language] || (drafts[language] = {});
    if (edited()) forLanguage[example.id] = ui.editor.value;
    else delete forLanguage[example.id];
    store(DRAFTS_KEY, JSON.stringify(drafts));
  }

  // `fromLanguage` is set when the editor still holds another language's
  // code, which choose() has already kept as that language's draft.
  function showExample(id, fromLanguage) {
    if (!fromLanguage) keepDraft();
    example = find(id);
    store(EXAMPLE_KEY, example.id);
    var kept = drafts[language] || {};
    // An emptied editor is a draft too.
    ui.openedExample({ id: example.id, name: example.title, code: example.code[language] });
    ui.setEditor(Object.prototype.hasOwnProperty.call(kept, example.id) ? kept[example.id] : example.code[language]);
    updateBar();
    updateRun();
    showExpected();
  }

  function choose(next) {
    if (next === language) return;
    if (ui.isRunning()) ui.stop();
    if (language === "biolang") biolangCode = ui.editor.value;
    else keepDraft();
    language = next;
    app.dataset.language = next;
    picker.value = next;
    store(LANGUAGE_KEY, next === "biolang" ? null : next);
    if (next === "biolang") {
      example = null;
      showingExpected = false;
      ui.setExamples(null);
      if (biolangCode !== null) ui.setEditor(biolangCode);
      updateRun();
      ui.clearOutput();
      ui.showWelcome();
      return;
    }
    ui.runButton.disabled = true;
    ui.status("Loading examples");
    // The Examples panel lists this language's samples in place of BioLang's.
    ui.setExamples([]);
    loadExamples().then(function () {
      if (language !== next) return;
      ui.setExamples(data.examples);
      showExample(example ? example.id : stored(EXAMPLE_KEY), true);
    }, function (error) {
      if (language !== next) return;
      ui.clearOutput();
      ui.appendOutput("The " + languageName(next) + " examples could not be loaded: " + error.message, "error");
      ui.status("Not loaded");
    });
  }

  // Code in another language, from a shared link. Like any shared code it
  // waits for Run.
  function openShared(next, code) {
    if (ui.isRunning()) ui.stop();
    if (language === "biolang") biolangCode = ui.editor.value;
    else keepDraft();
    language = next;
    app.dataset.language = next;
    picker.value = next;
    example = null;
    showingExpected = false;
    ui.setExamples([]);
    ui.setEditor(code);
    updateBar();
    updateRun();
    ui.clearOutput();
    ui.appendOutput("Code from a shared link. Read it, then " + (next === "javascript" ? "press Run." : "run it on your computer."), "note");
    loadExamples().then(function () {
      if (language !== next || example) return;
      ui.setExamples(data.examples);
    }, function () { /* the code itself needs no sample */ });
  }

  // ── JavaScript, in a sandboxed frame ──

  var frame = null;
  var frameReady = null;
  var runs = {};
  var nextRun = 1;

  function runner() {
    if (frameReady) return frameReady;
    frame = document.createElement("iframe");
    frame.hidden = true;
    frame.title = "JavaScript runner";
    // Scripts only: no same origin, so none of this site's storage or cookies.
    frame.setAttribute("sandbox", "allow-scripts");
    frame.src = "playground-runner.html";
    frameReady = new Promise(function (resolve) { frame.addEventListener("load", function () { resolve(frame); }); });
    document.body.appendChild(frame);
    return frameReady;
  }

  window.addEventListener("message", function (event) {
    if (!frame || event.source !== frame.contentWindow) return;
    var message = event.data || {};
    var run = runs[message.id];
    if (!run) return;
    if (message.type === "output") {
      run.printed += message.text;
      // A plot printed whole (bl.volcano(...) gives SVG text) is drawn, as
      // BioLang's plots are.
      var whole = message.text.trim();
      if (message.stream === "stdout" && /^<svg[\s>]/.test(whole) && /<\/svg>$/.test(whole)) {
        run.onOutput(whole, "svg");
        return;
      }
      message.text.replace(/\n$/, "").split("\n").forEach(function (line) {
        run.onOutput(line, message.stream === "stderr" ? "error" : "stdout");
      });
    } else if (message.type === "done") {
      delete runs[message.id];
      run.finish({ error: message.error, printed: run.printed });
    }
  });

  function endRunner() {
    if (frame) frame.remove();
    frame = null;
    frameReady = null;
  }

  // Runs JavaScript; `done` resolves with { error, matches } once it ends.
  function run(source, onOutput) {
    var id = nextRun++;
    var unchanged = Boolean(example) && source === example.code.javascript;
    var expected = example ? example.expected : null;
    var finish;
    var done = new Promise(function (resolve) { finish = resolve; });
    runs[id] = {
      printed: "",
      onOutput: onOutput,
      finish: function (result) {
        finish({ error: result.error, matches: unchanged && !result.error && result.printed === expected });
      },
    };
    showingExpected = false;
    runner().then(function (ready) {
      if (!runs[id]) return;
      ready.contentWindow.postMessage({
        type: "run",
        id: id,
        code: source,
        base: new URL("wasm/", location.href).href,
        modules: data ? data.modules : {},
      }, "*");
    });
    return {
      done: done,
      stop: function () {
        delete runs[id];
        endRunner();
      },
    };
  }

  // ── Wiring ──

  function init(page) {
    ui = page;
    picker.addEventListener("change", function () { choose(picker.value); });
    ui.editor.addEventListener("input", function () {
      if (language === "biolang" || !example) return;
      keepDraft();
      undoEdits.hidden = !edited();
      // The expected output no longer belongs to the code: say so.
      if (showingExpected && ui.output.firstChild) ui.output.firstChild.textContent = expectedNote();
    });
    undoEdits.addEventListener("click", function () {
      if (!example) return;
      ui.setEditor(example.code[language]);
      keepDraft();
      undoEdits.hidden = true;
      if (showingExpected) showExpected();
      ui.editor.focus();
    });
    copyCommand.addEventListener("click", function () {
      var text = command.textContent;
      var done = function () {
        copyCommand.textContent = "Copied";
        setTimeout(function () { copyCommand.textContent = "Copy"; }, 1500);
      };
      if (navigator.clipboard) navigator.clipboard.writeText(text).then(done, function () {});
    });
    // A shared link opens in its own language, whatever was chosen last.
    var last = stored(LANGUAGE_KEY);
    if (last && !ui.sharedLink() && picker.querySelector('option[value="' + last + '"]')) choose(last);
  }

  window.PlaygroundLanguages = {
    init: init,
    current: function () { return language; },
    run: run,
    choose: choose,
    openShared: openShared,
    // Chosen in the Examples panel.
    open: function (id) {
      if (ui.isRunning()) ui.stop();
      showExample(id);
    },
  };
})();
