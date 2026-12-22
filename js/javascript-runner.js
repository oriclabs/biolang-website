// Runs JavaScript with the biolang npm package, for the Playground and for the
// examples on the pages.
//
// The code runs in playground-runner.html: a frame without this site's origin
// (sandbox="allow-scripts"), so it cannot read the site's cookies or storage
// or touch the page. js/playground-runner.js does the work in there.
//
//   BlJavaScript.available()   a promise: whether this site has the package
//   BlJavaScript.run(source, { modules, onOutput, before, files })
//     onOutput(text, kind)     kind: "stdout", "error" or "svg"
//     before                   code that runs first, its output not shown
//     files                    names of the site's sample files the code reads
//     gives { done, stop }; done resolves with { error, printed }
(function () {
  "use strict";

  if (window.BlJavaScript) return;

  // The site's root, from this script's own address.
  var root = new URL("../", document.currentScript.src).href;
  var MARK = "\u0001biolang\u0001";
  var available = null;
  var frame = null;
  var frameReady = null;
  var runs = {};
  var nextRun = 1;

  // The published site has the npm package's files beside its module; a plain
  // checkout does not.
  function isAvailable() {
    if (available === null) {
      available = fetch(root + "wasm/npm/browser.js", { method: "HEAD", cache: "no-store" })
        .then(function (response) { return response.ok; }, function () { return false; });
    }
    return available;
  }

  function runner() {
    if (frameReady) return frameReady;
    frame = document.createElement("iframe");
    frame.hidden = true;
    frame.title = "JavaScript runner";
    // Scripts only: no same origin, so none of this site's storage or cookies.
    frame.setAttribute("sandbox", "allow-scripts");
    frame.src = root + "playground-runner.html";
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
      if (run.waiting) {
        if (message.text.trim() === MARK) run.waiting = false;
        return;
      }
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

  // The site's sample files (books/data/), which the frame cannot fetch.
  function sampleFiles(names) {
    var files = {};
    return Promise.all((names || []).map(function (name) {
      return fetch(root + "books/data/" + name.replace(/^data\//, "")).then(function (response) {
        if (!response.ok) throw new Error(name + " could not be loaded");
        return response.text();
      }).then(function (text) { files[name] = text; });
    })).then(function () { return files; });
  }

  function run(source, options) {
    var id = nextRun++;
    var finish;
    var done = new Promise(function (resolve) { finish = resolve; });
    var code = source;
    if (options.before) {
      // After the imports and the line that makes `bl`, which both need.
      var made = /^const bl = await BioLang\.create\([^\n]*\);\n/m.exec(source);
      var at = made ? made.index + made[0].length : 0;
      code = source.slice(0, at) + options.before + '\nconsole.log("' + MARK.replace(/\u0001/g, "\\u0001") + '");\n' + source.slice(at);
    }
    // One run at a time: the frame ends the one before.
    Object.keys(runs).forEach(function (other) {
      runs[other].finish({ error: "stopped by another run", printed: runs[other].printed });
      delete runs[other];
    });
    runs[id] = { printed: "", waiting: Boolean(options.before), onOutput: options.onOutput, finish: finish };
    Promise.all([runner(), sampleFiles(options.files)]).then(function (got) {
      var ready = got[0];
      if (!runs[id]) return;
      ready.contentWindow.postMessage({
        type: "run", id: id, code: code, base: root + "wasm/", modules: options.modules || {}, files: got[1],
      }, "*");
    }).catch(function (error) {
      if (!runs[id]) return;
      delete runs[id];
      finish({ error: error.message, printed: "" });
    });
    return {
      done: done,
      stop: function () {
        delete runs[id];
        if (frame) frame.remove();
        frame = null;
        frameReady = null;
      },
    };
  }

  window.BlJavaScript = { available: isAvailable, run: run };
})();
