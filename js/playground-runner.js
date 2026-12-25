// The Playground's JavaScript runner, inside playground-runner.html.
//
// The frame is sandboxed without allow-same-origin, so it has an origin of
// its own: code run here cannot read the site's cookies or storage or touch
// the Playground page. The code runs in a module worker, the frame ends it
// when the page asks, and it imports the real npm package, `biolang`, from
// the site's copy (wasm/npm/), which the site serves with CORS for this.
//
// Messages in:   { type: "run", id, code, base, modules, files } | { type: "stop" }
//                { type: "prepare", base }: get ready, as a run is likely
//   base      the address of the site's wasm/ folder
//   modules   other modules the code may import, by name: { name: source }
//   files     files the code may read, by name: { name: bytes }
// Messages out:  { type: "output", id, stream: "stdout" | "stderr", text }
//                { type: "done", id, error? }
(function () {
  "use strict";

  var worker = null;
  var urls = [];
  // Loading and compiling the module is most of a short run. So once code has
  // used BioLang, or the page says it soon will, the next worker is started
  // ahead with the module loaded. It has run nobody's code, and is used once:
  // every run still starts clean. The compiled module itself is kept while the
  // page is open, so that a new worker does not compile it again.
  var next = null; // { worker, base, timer, sent }
  var engine = null; // { url, module }
  var KEEP = 5 * 60 * 1000;
  var bootUrl = null;
  var lastBase = null; // the wasm/ folder, when the last code used BioLang

  function startWorker() {
    // A classic worker: a sandboxed frame cannot start a module worker from a
    // blob: address (Chromium), but a classic one can still import() modules.
    if (!bootUrl) bootUrl = URL.createObjectURL(new Blob([BOOT], { type: "text/javascript" }));
    return new Worker(bootUrl);
  }

  function dropNext() {
    if (!next) return;
    clearTimeout(next.timer);
    next.worker.terminate();
    next = null;
  }

  // The compiled module: the one kept, unless the site has a newer one by now.
  // Undefined when it cannot be had here; the worker then loads its own.
  function compiled(base) {
    return fetch(base + "bl_wasm.js").then(function (response) {
      if (!response.ok) throw new Error("not found");
      return response.text();
    }).then(function (text) {
      var url = new URL(/bl_wasm_bg\.wasm[^'"]*/.exec(text)[0], base).href;
      if (!engine || engine.url !== url) {
        var made = { url: url, module: fetch(url).then(function (response) {
          if (!response.ok) throw new Error("not found");
          return response.arrayBuffer();
        }).then(function (bytes) { return WebAssembly.compile(bytes); }) };
        engine = made;
        made.module.catch(function () { if (engine === made) engine = null; });
      }
      return engine.module;
    }).catch(function () { return undefined; });
  }

  function prepareNext(base) {
    if (next) {
      // Still wanted: it stays for another while.
      clearTimeout(next.timer);
      next.timer = setTimeout(dropNext, KEEP);
    }
    if (next || !base) return;
    var made = { worker: startWorker(), base: base, timer: setTimeout(dropNext, KEEP) };
    next = made;
    // One that could not load (offline) is not kept: a later run tries again.
    made.worker.onmessage = made.worker.onerror = function (event) {
      if (event.preventDefault) event.preventDefault();
      if (next === made) dropNext();
    };
    made.sent = compiled(base).then(function (module) {
      var message = { prepare: [base + "npm/browser.js", base + "npm/pkg-web/bl_wasm.js"] };
      try {
        made.worker.postMessage(Object.assign({ module: module }, message));
      } catch (error) {
        made.worker.postMessage(message);
      }
    });
  }

  function takeWorker(base) {
    if (next && next.base !== base) dropNext();
    prepareNext(base);
    var ready = next;
    clearTimeout(next.timer);
    next = null;
    return ready;
  }

  function forget() {
    if (worker) worker.terminate();
    worker = null;
    urls.forEach(function (url) { URL.revokeObjectURL(url); });
    urls = [];
  }

  function moduleUrl(text) {
    var url = URL.createObjectURL(new Blob([text], { type: "text/javascript" }));
    urls.push(url);
    return url;
  }

  // In the worker: console output goes to the page, then the code is
  // imported; the import settles when its top-level code (and await) is done.
  var BOOT = [
    "function show(value) {",
    "  if (typeof value === 'string') return value;",
    "  if (value instanceof Error) return value.name + ': ' + value.message;",
    "  if (value === null || typeof value !== 'object') return String(value);",
    "  if (typeof value.toString === 'function' && value.toString !== Object.prototype.toString",
    "      && !Array.isArray(value)) return String(value);",
    "  try { return JSON.stringify(value, function (k, v) { return typeof v === 'bigint' ? String(v) : v; }); }",
    "  catch (e) { return String(value); }",
    "}",
    "function writer(stream) {",
    "  return function () {",
    "    postMessage({ stream: stream, text: Array.prototype.map.call(arguments, show).join(' ') + '\\n' });",
    "  };",
    "}",
    "console.log = console.info = console.debug = writer('stdout');",
    "console.error = console.warn = writer('stderr');",
    "function failed(error) {",
    "  var text = error && error.name ? error.name + ': ' + error.message : String(error);",
    "  postMessage({ done: true, error: text });",
    "}",
    "self.addEventListener('unhandledrejection', function (event) { failed(event.reason); });",
    "var ready = Promise.resolve();",
    "self.onmessage = function (event) {",
    "  if (event.data.prepare) {",
    "    var module = event.data.module;",
    "    ready = Promise.all(event.data.prepare.map(function (url) { return import(url); }))",
    "      .then(function (all) { return all[1].default(module && { module_or_path: module }); })",
    "      .catch(function () { postMessage({ unprepared: true }); });",
    "    return;",
    "  }",
    "  self.sampleFiles = event.data.files;",
    "  self.saves = event.data.saves;",
    "  ready.then(function () { return import(event.data.url); }).then(function () { postMessage({ done: true }); }, failed);",
    "};",
  ].join("\n");

  // `import ... from "biolang"` gets the site's copy of the package, whose
  // BioLang.create() loads the module the site already serves. The sample
  // files the page gave are read first; the rest is the package's own way.
  function packageShim(base) {
    var browser = JSON.stringify(base + "npm/browser.js");
    return "export * from " + browser + ";\n"
      + "import { BioLang as Package } from " + browser + ";\n"
      + "export class BioLang extends Package {\n"
      + "  static async create(options = {}) {\n"
      + "    const session = await Package.create({ wasmUrl: " + JSON.stringify(base + "bl_wasm.js") + ", ...options });\n"
      + "    const files = globalThis.sampleFiles ?? {};\n"
      + "    const bridge = globalThis.__blFetch;\n"
      + "    if (bridge && Object.keys(files).length) {\n"
      + "      const sync = bridge.sync;\n"
      + "      bridge.sync = (url) => (Object.hasOwn(files, url) ? new TextDecoder().decode(files[url]) : sync.call(bridge, url));\n"
      + "    }\n"
      + "    for (const [name, bytes] of Object.entries(files)) session.registerFile(name, bytes);\n"
      + "    const { text = [], plot = [], says, made, asText = [] } = globalThis.saves ?? {};\n"
      + "    let ready = false;\n"
      + "    const saves = new Map([...text, ...plot].map((name) => [name, (value, ...rest) => {\n"
      + "      if (plot.includes(name)) console.log(typeof value === 'string' ? value : session.renderPlot(value));\n"
      + "      if (asText.includes(name)) {\n"
      + "        if (!ready) { session.evalValue(made); ready = true; }\n"
      + "        const file = session.callValue('__bl_text_' + name.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase()), [value, ...rest]);\n"
      + "        if (typeof file?.text === 'string') {\n"
      + "          console.log('\\uE000' + (/(Text|Lines)$/.test(name) ? value : rest[0]) + '\\uE001' + file.text.replace(/\\n/g, '\\uE003').replace(/\\r/g, '\\uE004') + '\\uE002');\n"
      + "          return file.gives;\n"
      + "        }\n"
      + "      }\n"
      + "      console.log(name + '(): ' + says);\n"
      + "    }]));\n"
      + "    if (saves.size) return new Proxy(session, { get(target, name) {\n"
      + "      const value = saves.get(name) ?? target[name];\n"
      + "      return typeof value === 'function' && !saves.has(name) ? value.bind(target) : value;\n"
      + "    } });\n"
      + "    return session;\n"
      + "  }\n"
      + "}\n";
  }

  // Each import names "biolang" or one of the modules the page gave
  // (js/playground-imports.js finds them; text in strings and comments is
  // not an import). The frame's Content-Security-Policy (_headers) also stops
  // the worker loading or fetching anything but the site's own files.
  function linked(code, base, modules) {
    var found = PlaygroundImports.find(code);
    if (found.dynamic !== null) {
      throw new Error('import() takes a quoted module name here, such as import("biolang")');
    }
    var names = { biolang: moduleUrl(packageShim(base)) };
    lastBase = found.names.length ? base : null;
    Object.keys(modules || {}).forEach(function (name) { names[name] = moduleUrl(modules[name]); });
    var text = code;
    for (var k = found.names.length - 1; k >= 0; k--) {
      var item = found.names[k];
      if (!names[item.name]) {
        throw new Error('only "biolang" can be imported here, not "' + item.name + '"');
      }
      text = text.slice(0, item.start) + JSON.stringify(names[item.name]) + text.slice(item.end);
    }
    return moduleUrl(text);
  }

  function run(message) {
    forget();
    var id = message.id;
    var reply = function (data) { parent.postMessage(data, "*"); };
    var url;
    try {
      url = linked(message.code, message.base, message.modules);
    } catch (error) {
      reply({ type: "done", id: id, error: String(error.message || error) });
      return;
    }
    var taken = lastBase ? takeWorker(lastBase) : { worker: startWorker(), sent: Promise.resolve() };
    var mine = worker = taken.worker;
    worker.onmessage = function (event) {
      var data = event.data;
      if (data.unprepared) return; // the code's own import says what failed
      if (data.done) {
        reply({ type: "done", id: id, error: data.error });
        forget();
        prepareNext(lastBase);
      } else {
        reply({ type: "output", id: id, stream: data.stream, text: data.text });
      }
    };
    worker.onerror = function (event) {
      event.preventDefault();
      reply({ type: "done", id: id, error: event.message || "the code could not be loaded" });
      forget();
      prepareNext(lastBase);
    };
    // After the message that gets the worker ready.
    taken.sent.then(function () {
      if (worker === mine) mine.postMessage({ url: url, files: message.files || {}, saves: message.saves });
    });
  }

  window.addEventListener("message", function (event) {
    if (event.source !== parent) return;
    var message = event.data || {};
    if (message.type === "run") run(message);
    else if (message.type === "prepare") prepareNext(message.base);
    else if (message.type === "stop") { forget(); prepareNext(lastBase); }
  });
})();
