// The BioLang interpreter, off the page's thread.
//
// A script that takes a minute, or never ends, used to take the tab with it:
// the interpreter ran where the page paints and listens for clicks. Here it
// runs in a worker, so the page stays live and can end a run by ending the
// worker. js/bl-engine.js is the page's side of this.
//
// Messages in:  { id, call, args }
// Messages out: { id, ok: true, value } or { id, ok: false, error }

import init, * as bl from "../wasm/bl_wasm.js";

// The generated glue reaches its host hooks through `window`.
self.window = self;

// Files the page has opened, by the name a script reads them under.
const files = new Map();
let missingFileHint = "";
// Where a relative location is read from, for a page that has one (a
// notebook opened from a URL reads its data beside itself). Without it only
// a full http(s) address is fetched.
let baseUrl = "";

function basename(location) {
  const path = location.split(/[?#]/)[0];
  const name = path.replace(/^.*[/\\]/, "");
  try { return decodeURIComponent(name); } catch { return name; }
}

function fetchable(location) {
  if (/^https?:\/\//i.test(location)) return location;
  if (!baseUrl) return null;
  try {
    const resolved = new URL(location, baseUrl);
    return /^https?:$/.test(resolved.protocol) ? resolved.href : null;
  } catch {
    return null;
  }
}

self.__blFetch = {
  sync(url) {
    url = String(url || "");
    const name = basename(url);
    if (files.has(url)) return files.get(url);
    if (files.has(name)) return files.get(name);
    const target = fetchable(url);
    if (target) {
      try {
        // Synchronous on purpose: the interpreter calls this mid-statement.
        // It blocks this worker, not the page.
        const request = new XMLHttpRequest();
        request.open("GET", target, false);
        request.send();
        return request.status >= 200 && request.status < 300
          ? request.responseText
          : "ERROR:HTTP " + request.status + " loading '" + target + "'" + missingFileHint;
      } catch (error) {
        return "ERROR:" + ((error && error.message) || error) + missingFileHint;
      }
    }
    return "ERROR:File not found: " + url + missingFileHint;
  },
};

// Only these reach the interpreter: the page asks by name.
const CALLS = new Set([
  "evaluate",
  "reset",
  "list_variables",
  "list_builtins",
  "inspect_variable",
  "export_variable",
  "import_source",
  "validate_import",
  "language_diagnostics",
  "language_completions",
  "language_signature",
  "register_module",
  "format",
  "tokenize",
  "runtime_version",
]);

const ready = init().then(() => bl.init());

self.onmessage = async (event) => {
  const { id, call, args = [] } = event.data;
  try {
    let value;
    if (call === "start") {
      const options = args[0] || {};
      missingFileHint = options.missingFileHint || "";
      baseUrl = options.baseUrl || "";
      for (const [name, text] of options.files || []) files.set(name, text);
      await ready;
    } else if (call === "set_file") {
      files.set(args[0], args[1]);
    } else if (call === "delete_file") {
      files.delete(args[0]);
    } else if (call === "set_base") {
      baseUrl = args[0] || "";
    } else if (CALLS.has(call)) {
      await ready;
      value = bl[call](...args);
    } else {
      throw new Error("unknown call: " + call);
    }
    self.postMessage({ id, ok: true, value });
  } catch (error) {
    self.postMessage({ id, ok: false, error: String((error && error.message) || error) });
  }
};
