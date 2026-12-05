// The page's side of the BioLang interpreter, which runs in a worker
// (js/bl-worker.js) so that a long script cannot freeze the tab.
//
//   var engine = BlEngine.create({ files: function () { return map; } });
//     also: missingFileHint (text added to "file not found"), and baseUrl, a
//     function giving the address relative locations are read from
//   engine.ready.then(...)                 // the interpreter has loaded
//   engine.evaluate(source).then(json)     // every call returns a promise
//   engine.stop()                          // end whatever is running
//
// Stopping ends the worker, because nothing else can interrupt code that is
// already running in it, and starts another. The new interpreter has the
// files the page gave it and none of the variables: the caller says so.
(function () {
  "use strict";

  var here = document.currentScript && document.currentScript.src;

  function Stopped() {
    var error = new Error("stopped");
    error.stopped = true;
    return error;
  }

  function create(options) {
    options = options || {};
    var worker = null;
    var nextId = 1;
    var pending = new Map();
    // Which worker is current. A call started on a worker that has since been
    // stopped must not touch the count kept for the one that replaced it.
    var generation = 0;
    var engine = { ready: null, running: 0 };

    function send(call, args) {
      return new Promise(function (resolve, reject) {
        var id = nextId++;
        pending.set(id, { resolve: resolve, reject: reject });
        worker.postMessage({ id: id, call: call, args: args || [] });
      });
    }

    function failAll(error) {
      var waiting = Array.from(pending.values());
      pending.clear();
      waiting.forEach(function (entry) { entry.reject(error); });
    }

    function start() {
      worker = new Worker(new URL("bl-worker.js", here || document.baseURI), { type: "module" });
      worker.onmessage = function (event) {
        var entry = pending.get(event.data.id);
        if (!entry) return;
        pending.delete(event.data.id);
        if (event.data.ok) entry.resolve(event.data.value);
        else entry.reject(new Error(event.data.error));
      };
      worker.onerror = function (event) {
        failAll(new Error(event.message || "the BioLang worker failed to load"));
      };
      var files = options.files ? Array.from(options.files()) : [];
      engine.ready = send("start", [{
        files: files,
        missingFileHint: options.missingFileHint || "",
        baseUrl: options.baseUrl ? options.baseUrl() : "",
      }]);
      // Reported where it is awaited; this keeps an unawaited copy quiet.
      engine.ready.catch(function () {});
      return engine.ready;
    }

    // A call to the interpreter by its exported name.
    engine.call = function (name) {
      var args = Array.prototype.slice.call(arguments, 1);
      var mine = generation;
      engine.running++;
      // stop() has already set the count to zero for calls it ended.
      var done = function () { if (mine === generation) engine.running--; };
      var result = send(name, args);
      result.then(done, done);
      return result;
    };
    engine.evaluate = function (source) { return engine.call("evaluate", source); };
    engine.reset = function () { return engine.call("reset"); };
    engine.listVariables = function () { return engine.call("list_variables"); };

    engine.setFile = function (name, text) { return send("set_file", [name, text]); };
    engine.deleteFile = function (name) { return send("delete_file", [name]); };
    // Where relative locations are read from; see js/bl-worker.js.
    engine.setBase = function (url) { return send("set_base", [url]); };

    // End the run in progress. Resolves when a fresh interpreter is ready.
    engine.stop = function () {
      worker.terminate();
      generation++;
      failAll(Stopped());
      engine.running = 0;
      return start();
    };

    start();
    return engine;
  }

  window.BlEngine = { create: create };
})();
