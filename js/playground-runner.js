// The Playground's JavaScript runner, inside playground-runner.html.
//
// The frame is sandboxed without allow-same-origin, so it has an origin of
// its own: code run here cannot read the site's cookies or storage or touch
// the Playground page. The code runs in a module worker, the frame ends it
// when the page asks, and it imports the real npm package, `biolang`, from
// the site's copy (wasm/npm/), which the site serves with CORS for this.
//
// Messages in:   { type: "run", id, code, base, modules, files } | { type: "stop" }
//   base      the address of the site's wasm/ folder
//   modules   other modules the code may import, by name: { name: source }
//   files     files the code may read, by name: { name: bytes }
// Messages out:  { type: "output", id, stream: "stdout" | "stderr", text }
//                { type: "done", id, error? }
(function () {
  "use strict";

  var worker = null;
  var urls = [];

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
    "self.onmessage = function (event) {",
    "  self.sampleFiles = event.data.files;",
    "  self.saves = event.data.saves;",
    "  import(event.data.url).then(function () { postMessage({ done: true }); }, failed);",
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
    // A classic worker: a sandboxed frame cannot start a module worker from a
    // blob: address (Chromium), but a classic one can still import() modules.
    worker = new Worker(moduleUrl(BOOT));
    worker.onmessage = function (event) {
      var data = event.data;
      if (data.done) {
        reply({ type: "done", id: id, error: data.error });
        forget();
      } else {
        reply({ type: "output", id: id, stream: data.stream, text: data.text });
      }
    };
    worker.onerror = function (event) {
      event.preventDefault();
      reply({ type: "done", id: id, error: event.message || "the code could not be loaded" });
      forget();
    };
    worker.postMessage({ url: url, files: message.files || {}, saves: message.saves });
  }

  window.addEventListener("message", function (event) {
    if (event.source !== parent) return;
    var message = event.data || {};
    if (message.type === "run") run(message);
    else if (message.type === "stop") forget();
  });
})();
