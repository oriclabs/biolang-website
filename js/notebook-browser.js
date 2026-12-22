import {
  cellDirectives,
  executableSource,
  notebookName,
  parseNotebook,
  resolveNotebookUrl,
  safeResourceUrl,
  serializeNotebook,
} from "./notebook-format.js";

const MAX_NOTEBOOK_BYTES = 5 * 1024 * 1024;
const MAX_ATTACHED_BYTES = 25 * 1024 * 1024;
const MAX_ATTACHED_TOTAL = 100 * 1024 * 1024;
const OPTIONAL_PACKAGES = {
  statdata: {
    local: new URL("../notebook/packages/statdata.json", import.meta.url).href,
    remote: "https://raw.githubusercontent.com/oriclabs/biolang-statistics/main/browser/statdata.json",
  },
};
const SAMPLE = `# See a distribution, then summarise it

This small notebook runs entirely in your browser. Change a value and run the second cell again.

\`\`\`biolang
let measurements = [4, 5, 5, 6, 7, 8, 8, 8, 11]
summary(measurements)
\`\`\`

The mean describes the equal-share centre. The median is the halfway observation after sorting.

\`\`\`biolang
let centre = {mean: mean(measurements), median: median(measurements)}
println(centre)
histogram(measurements, {bins: 8, title: "Measurements"})
\`\`\`
`;

const elements = Object.fromEntries([
  "kernel-badge", "notebook-title", "open-button", "run-all-button", "stop-button", "restart-button",
  "save-button", "welcome-panel", "drop-zone", "welcome-open-button", "sample-button",
  "url-form", "url-input", "notebook-panel", "notice", "cells", "add-text-button",
  "add-code-button", "attach-button", "file-list", "build-info", "notebook-file-input",
  "data-file-input", "cell-template",
].map(id => [id.replaceAll("-", "_"), document.getElementById(id)]));

// Files a script can read, kept in step with the interpreter, which runs in
// a worker and has its own copy.
class MirroredFiles extends Map {
  set(name, text) {
    super.set(name, text);
    state.wasm?.setFile(name, text).catch(() => {});
    return this;
  }
  delete(name) {
    state.wasm?.deleteFile(name).catch(() => {});
    return super.delete(name);
  }
  clear() {
    for (const name of this.keys()) state.wasm?.deleteFile(name).catch(() => {});
    super.clear();
  }
}

const state = {
  cells: [],
  filename: "notebook.bln",
  sourceUrl: null,
  wasm: null,
  wasmLoading: null,
  running: false,
  validThrough: -1,
  dirty: false,
  nextId: 1,
  localFiles: new MirroredFiles(),
  packageFiles: new MirroredFiles(),
  packageLoads: new Map(),
  objectUrls: new Map(),
};

function importedOptionalPackages(source) {
  const found = new Set();
  const pattern = /\bimport\s+["']([^"']+)["']/g;
  for (const match of String(source).matchAll(pattern)) {
    const name = match[1].replaceAll("\\", "/").split("/")[0];
    if (Object.hasOwn(OPTIONAL_PACKAGES, name)) found.add(name);
  }
  return found;
}

async function fetchOptionalPackage(name) {
  const locations = OPTIONAL_PACKAGES[name];
  let lastError = null;
  for (const url of [locations.local, locations.remote]) {
    try {
      const response = await fetch(url, { credentials: "omit", referrerPolicy: "no-referrer" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return await response.json();
    } catch (error) {
      lastError = error;
    }
  }
  throw new Error(`Optional package '${name}' could not be downloaded: ${lastError?.message || "unknown error"}`);
}

async function sha256(value) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

async function verifyOptionalPackage(name, bundle) {
  if (!bundle?.module?.sha256 || await sha256(bundle.module.source) !== bundle.module.sha256) {
    throw new Error(`Optional package '${name}' failed its module integrity check.`);
  }
  const entries = Object.entries(bundle.files || {});
  await Promise.all(entries.map(async ([path, contents]) => {
    const expected = bundle.file_sha256?.[path];
    if (!expected || await sha256(contents) !== expected) {
      throw new Error(`Optional package '${name}' failed its integrity check for '${path}'.`);
    }
  }));
}

async function ensureOptionalPackage(name, wasm) {
  if (!state.packageLoads.has(name)) {
    state.packageLoads.set(name, (async () => {
      const bundle = await fetchOptionalPackage(name);
      if (bundle?.schema !== 1 || bundle?.package !== name ||
          bundle?.module?.path !== name || typeof bundle?.module?.source !== "string" ||
          !bundle.files || typeof bundle.files !== "object") {
        throw new Error(`Optional package '${name}' has an invalid browser bundle.`);
      }
      await verifyOptionalPackage(name, bundle);
      for (const [path, contents] of Object.entries(bundle.files)) {
        if (typeof contents !== "string" || !path.startsWith(`${name}/`)) {
          throw new Error(`Optional package '${name}' contains an invalid data file.`);
        }
      }
      return bundle;
    })());
  }
  try {
    const bundle = await state.packageLoads.get(name);
    // Registration is cheap and idempotent. Repeating it also repairs the
    // interpreter after WASM recovers from a user-code panic.
    await wasm.register_module(bundle.module.path, bundle.module.source);
    for (const [path, contents] of Object.entries(bundle.files)) {
      state.packageFiles.set(path, contents);
    }
    return bundle;
  } catch (error) {
    state.packageLoads.delete(name);
    throw error;
  }
}

async function prepareOptionalPackages(wasm, start, end) {
  const packages = new Set();
  for (let index = start; index <= end; index += 1) {
    const cell = state.cells[index];
    if (cell?.type === "code") {
      for (const name of importedOptionalPackages(cell.source)) packages.add(name);
    }
  }
  await Promise.all([...packages].map(name => ensureOptionalPackage(name, wasm)));
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
}

function sourceBase() {
  return state.sourceUrl || location.href;
}

function resolveMarkdownAsset(value) {
  const name = decodeURIComponent(String(value).split(/[?#]/)[0]).split(/[\\/]/).at(-1);
  if (state.objectUrls.has(name)) return state.objectUrls.get(name);
  return safeResourceUrl(value, sourceBase());
}

function inlineMarkdown(raw) {
  const tokens = [];
  const keep = html => {
    const key = `\u0000${tokens.length}\u0000`;
    tokens.push(html);
    return key;
  };
  let text = String(raw);
  text = text.replace(/`([^`\n]+)`/g, (_, code) => keep(`<code>${escapeHtml(code)}</code>`));
  text = text.replace(/!\[([^\]]*)\]\(([^\s)]+)(?:\s+"([^"]*)")?\)/g, (_, alt, url, title) => {
    const safe = resolveMarkdownAsset(url);
    if (!safe) return escapeHtml(alt);
    const titleAttr = title ? ` title="${escapeHtml(title)}"` : "";
    return keep(`<img src="${escapeHtml(safe)}" alt="${escapeHtml(alt)}" loading="lazy"${titleAttr}>`);
  });
  text = text.replace(/\[([^\]]+)\]\(([^\s)]+)(?:\s+"([^"]*)")?\)/g, (_, label, url, title) => {
    const safe = safeResourceUrl(url, sourceBase());
    if (!safe) return escapeHtml(label);
    const external = /^https?:/i.test(safe) ? ' target="_blank" rel="noopener noreferrer"' : "";
    const titleAttr = title ? ` title="${escapeHtml(title)}"` : "";
    return keep(`<a href="${escapeHtml(safe)}"${external}${titleAttr}>${escapeHtml(label)}</a>`);
  });
  text = escapeHtml(text)
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/__([^_]+)__/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");
  return text.replace(/\u0000(\d+)\u0000/g, (_, index) => tokens[Number(index)]);
}

function renderMarkdown(source) {
  const lines = String(source).replace(/\r\n?/g, "\n").split("\n");
  const html = [];
  let index = 0;
  while (index < lines.length) {
    const line = lines[index];
    if (!line.trim()) { index += 1; continue; }

    const fence = line.match(/^\s*(`{3,}|~{3,})(.*)$/);
    if (fence) {
      const marker = fence[1];
      const code = [];
      index += 1;
      while (index < lines.length && !new RegExp(`^\\s*${marker[0]}{${marker.length},}\\s*$`).test(lines[index])) {
        code.push(lines[index++]);
      }
      index += 1;
      html.push(`<pre><code>${escapeHtml(code.join("\n"))}</code></pre>`);
      continue;
    }

    const heading = line.match(/^(#{1,4})\s+(.+)$/);
    if (heading) {
      const level = heading[1].length;
      html.push(`<h${level}>${inlineMarkdown(heading[2])}</h${level}>`);
      index += 1;
      continue;
    }

    if (line.includes("|") && index + 1 < lines.length && /^\s*\|?\s*:?-{3,}/.test(lines[index + 1])) {
      const split = row => row.trim().replace(/^\||\|$/g, "").split("|").map(cell => cell.trim());
      const headers = split(line);
      index += 2;
      const rows = [];
      while (index < lines.length && lines[index].includes("|") && lines[index].trim()) rows.push(split(lines[index++]));
      html.push(`<div class="overflow-x-auto"><table><thead><tr>${headers.map(cell => `<th>${inlineMarkdown(cell)}</th>`).join("")}</tr></thead><tbody>${rows.map(row => `<tr>${headers.map((_, column) => `<td>${inlineMarkdown(row[column] || "")}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`);
      continue;
    }

    if (/^\s*[-*+]\s+/.test(line) || /^\s*\d+[.)]\s+/.test(line)) {
      const ordered = /^\s*\d/.test(line);
      const items = [];
      const pattern = ordered ? /^\s*\d+[.)]\s+(.+)$/ : /^\s*[-*+]\s+(.+)$/;
      while (index < lines.length) {
        const match = lines[index].match(pattern);
        if (!match) break;
        items.push(`<li>${inlineMarkdown(match[1])}</li>`);
        index += 1;
      }
      html.push(`<${ordered ? "ol" : "ul"}>${items.join("")}</${ordered ? "ol" : "ul"}>`);
      continue;
    }

    if (/^\s*>/.test(line)) {
      const quote = [];
      while (index < lines.length && /^\s*>/.test(lines[index])) quote.push(lines[index++].replace(/^\s*>\s?/, ""));
      html.push(`<blockquote>${inlineMarkdown(quote.join(" "))}</blockquote>`);
      continue;
    }

    if (/^\s*([-*_])(?:\s*\1){2,}\s*$/.test(line)) {
      html.push("<hr>"); index += 1; continue;
    }

    const paragraph = [line.trim()];
    index += 1;
    while (index < lines.length && lines[index].trim() && !/^(#{1,4})\s+/.test(lines[index]) && !/^\s*[-*+]\s+/.test(lines[index]) && !/^\s*>/.test(lines[index])) {
      paragraph.push(lines[index++].trim());
    }
    html.push(`<p>${inlineMarkdown(paragraph.join(" "))}</p>`);
  }
  return html.join("");
}

function createCell(type, source = "") {
  return { id: state.nextId++, type, source, editing: type === "code", status: "", result: null, diagnostics: [] };
}

const diagnosticTimers = new Map();
function renderDiagnostics(cell, target) {
  target.replaceChildren();
  const diagnostics = Array.isArray(cell.diagnostics) ? cell.diagnostics : [];
  target.classList.toggle("hidden", diagnostics.length === 0);
  for (const item of diagnostics.slice(0, 4)) {
    const row = document.createElement("p");
    row.textContent = `Line ${Number(item.line || 0) + 1}:${Number(item.column || 0) + 1} — ${item.message}`;
    target.append(row);
  }
}

function scheduleDiagnostics(cell, target) {
  clearTimeout(diagnosticTimers.get(cell.id));
  const timer = setTimeout(async () => {
    try {
      const wasm = await ensureWasm();
      cell.diagnostics = JSON.parse(await wasm.language_diagnostics(executableSource(cell.source)));
    } catch (error) {
      // A check cut off by Stop says nothing about the code.
      if (!error?.stopped) {
        cell.diagnostics = [{ line: 0, column: 0, message: `Live check unavailable: ${error.message}` }];
      }
    }
    renderDiagnostics(cell, target);
    diagnosticTimers.delete(cell.id);
  }, 280);
  diagnosticTimers.set(cell.id, timer);
}

function setNotice(message, kind = "info") {
  if (!message) {
    elements.notice.classList.add("hidden");
    return;
  }
  const themes = {
    info: ["border-violet-500/30", "bg-violet-500/[0.06]", "text-violet-200"],
    error: ["border-red-500/30", "bg-red-500/[0.06]", "text-red-200"],
    success: ["border-emerald-500/30", "bg-emerald-500/[0.06]", "text-emerald-200"],
  };
  elements.notice.className = `mb-4 rounded-xl border px-4 py-3 text-sm ${themes[kind].join(" ")}`;
  elements.notice.textContent = message;
}

function setKernelBadge(label, tone = "idle") {
  const colors = { idle: "bg-slate-500", ready: "bg-emerald-400", busy: "bg-amber-400", error: "bg-red-400" };
  elements.kernel_badge.innerHTML = "";
  const dot = document.createElement("span");
  dot.className = `w-1.5 h-1.5 rounded-full ${colors[tone]}`;
  const text = document.createTextNode(label);
  elements.kernel_badge.append(dot, text);
}

function setDirty(value = true) {
  state.dirty = value;
  document.title = `${value ? "• " : ""}${state.filename} — BioLang Notebook`;
  elements.notebook_title.textContent = state.filename;
}

function invalidateFrom(index) {
  state.validThrough = Math.min(state.validThrough, index - 1);
  state.cells.forEach((cell, position) => {
    if (position >= index && cell.type === "code") {
      cell.status = cell.result ? "stale" : "";
    }
  });
}

function fitTextarea(textarea) {
  textarea.style.height = "auto";
  textarea.style.height = `${Math.max(textarea.scrollHeight, 112)}px`;
}

function makeButtonHandler(button, handler) {
  if (button) button.addEventListener("click", handler);
}

function renderStructured(item, container) {
  if (!item || typeof item !== "object") return;
  if (item.kind === "plot" && item.format === "svg" && typeof item.data === "string") {
    const plot = document.createElement("div");
    plot.className = "nb-plot overflow-auto rounded-lg bg-white p-2";
    const svg = sanitizedSvg(item.data);
    if (svg) plot.append(svg);
    else plot.textContent = "The plot could not be rendered safely.";
    container.append(plot);
    return;
  }
  if (item.kind === "table" || item.kind === "matrix") {
    const columns = item.columns || item.columnNames || [];
    const wrapper = document.createElement("div");
    wrapper.className = "overflow-auto max-h-[32rem] rounded-lg border border-slate-800";
    const table = document.createElement("table");
    table.className = "nb-result-table";
    const thead = table.createTHead();
    const header = thead.insertRow();
    columns.forEach(column => { const th = document.createElement("th"); th.textContent = String(column); header.append(th); });
    const tbody = table.createTBody();
    (item.rows || []).forEach(row => {
      const tr = tbody.insertRow();
      (Array.isArray(row) ? row : []).forEach(value => { const td = tr.insertCell(); td.textContent = value == null ? "" : String(value); });
    });
    wrapper.append(table);
    container.append(wrapper);
    if (item.truncated) {
      const note = document.createElement("p");
      note.className = "mt-2 text-xs text-slate-500";
      note.textContent = `Showing ${item.rows?.length || 0} of ${item.totalRows} rows.`;
      container.append(note);
    }
  }
}

// Shared with the playground and the workbench: js/safe-svg.js.
const sanitizedSvg = markup => window.BlSafeSvg.sanitize(markup);

function renderOutput(cell, target) {
  target.innerHTML = "";
  const result = cell.result;
  if (!result) { target.classList.add("hidden"); return; }
  target.classList.remove("hidden");
  target.classList.toggle("border-red-500/30", !result.ok);

  if (!result.ok) {
    const error = document.createElement("pre");
    error.className = "whitespace-pre-wrap break-words text-sm text-red-300 font-mono";
    error.textContent = result.error || "Execution failed";
    target.append(error);
    if (/module|plugin|container|subprocess|filesystem|not available|unsupported/i.test(result.error || "")) {
      const hint = document.createElement("p");
      hint.className = "mt-3 text-xs leading-5 text-amber-200";
      hint.textContent = `This step may require native BioLang. Save the notebook and run: bl notebook ${state.filename}`;
      target.append(hint);
    }
    return;
  }

  const directives = cellDirectives(cell.source);
  if (directives.hideOutput) {
    target.classList.add("hidden");
    return;
  }
  const output = String(result.output || "").replace(/<svg[\s\S]*?<\/svg>/gi, "").trim();
  if (output) {
    const pre = document.createElement("pre");
    pre.className = "whitespace-pre-wrap break-words text-sm text-slate-300 font-mono mb-3";
    pre.textContent = output;
    target.append(pre);
  }
  (Array.isArray(result.results) ? result.results : []).forEach(item => renderStructured(item, target));
  if (!output && !(result.results || []).length && result.value && result.value !== "nil") {
    const pre = document.createElement("pre");
    pre.className = "whitespace-pre-wrap break-words text-sm text-slate-300 font-mono";
    pre.textContent = String(result.value);
    target.append(pre);
  }
  if (!target.childNodes.length) target.classList.add("hidden");
}

// Cells are rendered in place. A cell keeps its element for as long as it is
// the same kind of thing, so running one cell does not replace the editor of
// another: what was typed there can still be undone, and it stays scrolled
// and focused where it was.
const cellNodes = new Map(); // cell id -> { article, kind }

function cellKind(cell) {
  if (cell.type === "code") return "code";
  return cell.editing ? "text-editing" : "text";
}

function buildCell(cell) {
  const fragment = elements.cell_template.content.cloneNode(true);
  const article = fragment.querySelector("article");
  article.dataset.cellId = cell.id;
  // Looked up when needed: a cell moves, and its handlers must follow it.
  const position = () => state.cells.indexOf(cell);
  const status = fragment.querySelector('[data-role="cell-state"]');
  const body = fragment.querySelector('[data-role="body"]');
  const edit = fragment.querySelector('[data-action="edit"]');
  const run = fragment.querySelector('[data-action="run"]');

  if (cell.type === "code") {
    run.classList.remove("hidden");
    const textarea = document.createElement("textarea");
    textarea.className = "nb-editor block w-full bg-slate-950/70 p-4 font-mono text-[13px] leading-6 text-slate-200 focus:outline-none";
    textarea.value = cell.source;
    textarea.spellcheck = false;
    const diagnostics = document.createElement("div");
    diagnostics.className = "nb-diagnostics hidden";
    diagnostics.setAttribute("role", "alert");
    textarea.addEventListener("input", () => {
      cell.source = textarea.value;
      invalidateFrom(position());
      setDirty();
      fitTextarea(textarea);
      // Every cell from here down is now out of date, and says so.
      state.cells.forEach(other => {
        const node = cellNodes.get(other.id);
        if (node) node.article.querySelector('[data-role="cell-state"]').textContent = other.status;
      });
      status.textContent = cell.result ? "stale" : "";
      scheduleDiagnostics(cell, diagnostics);
    });
    textarea.addEventListener("keydown", event => handleEditorShortcut(event, position()));
    body.append(textarea, diagnostics);
    renderDiagnostics(cell, diagnostics);
    scheduleDiagnostics(cell, diagnostics);
    requestAnimationFrame(() => fitTextarea(textarea));
  } else if (cell.editing) {
    edit.classList.remove("hidden");
    edit.textContent = "Preview";
    const textarea = document.createElement("textarea");
    textarea.className = "nb-markdown-editor block w-full bg-slate-950/50 p-4 text-sm leading-6 text-slate-200 focus:outline-none";
    textarea.value = cell.source;
    textarea.addEventListener("input", () => { cell.source = textarea.value; setDirty(); fitTextarea(textarea); });
    textarea.addEventListener("keydown", event => handleEditorShortcut(event, position()));
    body.append(textarea);
    requestAnimationFrame(() => fitTextarea(textarea));
  } else {
    edit.classList.remove("hidden");
    const preview = document.createElement("div");
    preview.className = "nb-prose px-5 py-4 min-h-12";
    preview.dataset.role = "preview";
    preview.addEventListener("dblclick", () => { cell.editing = true; renderCells(); });
    body.append(preview);
  }
  return article;
}

function updateCell(cell, index, article) {
  article.querySelector('[data-role="cell-number"]').textContent = `[${index + 1}]`;
  article.querySelector('[data-role="cell-type"]').textContent = cell.type;
  const status = article.querySelector('[data-role="cell-state"]');
  status.textContent = cell.status;
  status.classList.toggle("nb-running", cell.status === "running");
  const up = article.querySelector('[data-action="up"]');
  const down = article.querySelector('[data-action="down"]');
  up.disabled = index === 0;
  down.disabled = index === state.cells.length - 1;
  up.classList.toggle("opacity-30", up.disabled);
  down.classList.toggle("opacity-30", down.disabled);

  const textarea = article.querySelector("textarea");
  if (textarea) {
    textarea.setAttribute("aria-label", `${cell.type === "code" ? "Code" : "Text"} cell ${index + 1}`);
    // Only when something other than typing changed the source.
    if (textarea.value !== cell.source) { textarea.value = cell.source; fitTextarea(textarea); }
  }
  // A preview is redrawn: an image it shows may have been attached since.
  const preview = article.querySelector('[data-role="preview"]');
  if (preview) preview.innerHTML = renderMarkdown(cell.source);
  renderOutput(cell, article.querySelector('[data-role="output"]'));
}

function renderCells() {
  const open = new Set(state.cells.map(cell => cell.id));
  for (const [id, node] of cellNodes) {
    if (!open.has(id)) { node.article.remove(); cellNodes.delete(id); }
  }
  state.cells.forEach((cell, index) => {
    const kind = cellKind(cell);
    let node = cellNodes.get(cell.id);
    if (!node || node.kind !== kind) {
      const article = buildCell(cell);
      if (node) node.article.replaceWith(article);
      node = { article, kind };
      cellNodes.set(cell.id, node);
    }
    updateCell(cell, index, node.article);
    // Moved only when out of place: moving an element drops its focus.
    const here = elements.cells.children[index];
    if (here !== node.article) elements.cells.insertBefore(node.article, here || null);
  });
}

function handleEditorShortcut(event, index) {
  if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
    event.preventDefault();
    if (state.cells[index].type === "code") runCell(index);
  } else if (event.shiftKey && event.key === "Enter") {
    event.preventDefault();
    if (state.cells[index].type === "code") runCell(index).then(() => focusCell(index + 1));
    else focusCell(index + 1);
  } else if (event.key === "Tab" && event.target instanceof HTMLTextAreaElement) {
    event.preventDefault();
    const target = event.target;
    target.setRangeText("  ", target.selectionStart, target.selectionEnd, "end");
    target.dispatchEvent(new Event("input", { bubbles: true }));
  }
}

function focusCell(index) {
  const cell = state.cells[index];
  if (!cell) return;
  const article = elements.cells.querySelector(`[data-cell-id="${cell.id}"]`);
  article?.querySelector("textarea,button[data-action='run'],button[data-action='edit']")?.focus();
}

// The interpreter, in a worker (js/bl-engine.js): a cell that runs for a
// minute, or for ever, leaves the page usable and can be stopped. Every call
// on it returns a promise.
function kernel() {
  const engine = window.BlEngine.create({
    files: () => new Map([...state.packageFiles, ...state.localFiles]),
    missingFileHint: ". Attach the file, or use a URL that allows cross-origin reads.",
    baseUrl: () => sourceBase(),
  });
  return {
    ready: () => engine.ready,
    evaluate: source => engine.evaluate(source),
    reset: () => engine.reset(),
    register_module: (path, source) => engine.call("register_module", path, source),
    language_diagnostics: source => engine.call("language_diagnostics", source),
    setFile: (name, text) => engine.setFile(name, text),
    deleteFile: name => engine.deleteFile(name),
    setBase: url => engine.setBase(url),
    stop: () => engine.stop(),
  };
}

async function ensureWasm() {
  if (state.wasm) { await state.wasm.ready(); return state.wasm; }
  if (state.wasmLoading) return state.wasmLoading;
  setKernelBadge("Loading WebAssembly…", "busy");
  state.wasmLoading = (async () => {
    const wasm = kernel();
    try {
      await wasm.ready();
      state.wasm = wasm;
      setKernelBadge("WASM kernel ready", "ready");
      elements.restart_button.disabled = false;
      loadBuildInfo();
      return wasm;
    } catch (error) {
      setKernelBadge("Kernel failed to load", "error");
      throw new Error(`BioLang WebAssembly could not load: ${error.message}`);
    } finally {
      state.wasmLoading = null;
    }
  })();
  return state.wasmLoading;
}

async function loadBuildInfo() {
  try {
    const response = await fetch(new URL("../wasm-build-fingerprint.json", import.meta.url));
    if (!response.ok) return;
    const build = await response.json();
    const date = build.builtAt ? new Date(build.builtAt).toLocaleDateString() : "unknown date";
    const hash = String(build.sources || build.sourceHash || build.hash || "").slice(0, 9);
    elements.build_info.textContent = `WASM build: ${date}${hash ? ` · ${hash}` : ""}`;
  } catch (_) { /* informational only */ }
}

async function restartKernel(announce = true) {
  const wasm = await ensureWasm();
  await wasm.reset();
  state.validThrough = -1;
  state.cells.forEach(cell => { if (cell.type === "code") cell.status = cell.result ? "stale" : ""; });
  if (announce) setNotice("Kernel restarted. Run a cell to rebuild its variables.", "info");
  renderCells();
}

function invalidateKernelWithoutLoading() {
  state.wasm?.reset().catch(() => {});
  state.validThrough = -1;
  state.cells.forEach(cell => { if (cell.type === "code") cell.status = cell.result ? "stale" : ""; });
}

async function executeRange(start, end) {
  const wasm = await ensureWasm();
  await prepareOptionalPackages(wasm, start, end);
  state.running = true;
  updateActionState();
  try {
    for (let index = start; index <= end; index += 1) {
      const cell = state.cells[index];
      if (!cell || cell.type !== "code") { state.validThrough = index; continue; }
      const directives = cellDirectives(cell.source);
      if (directives.skip || !executableSource(cell.source)) {
        cell.status = directives.skip ? "skipped" : "empty";
        cell.result = null;
        state.validThrough = index;
        renderCells();
        continue;
      }
      cell.status = "running";
      cell.result = null;
      renderCells();
      await new Promise(resolve => requestAnimationFrame(resolve));
      let result;
      try {
        result = window.BlResultFormat.parseExact(await wasm.evaluate(executableSource(cell.source)));
      } catch (error) {
        if (error?.stopped) {
          cell.status = "stopped";
          renderCells();
          return false;
        }
        result = { ok: false, error: error.message, output: "" };
      }
      cell.result = result;
      cell.status = result.ok ? "done" : "error";
      renderCells();
      if (!result.ok) {
        state.validThrough = index - 1;
        setNotice(`Stopped at code cell ${index + 1}: ${result.error || "execution failed"}`, "error");
        return false;
      }
      state.validThrough = index;
    }
    return true;
  } finally {
    state.running = false;
    updateActionState();
  }
}

// End the run in progress. Only ending the worker can interrupt code that is
// already running, so the variables go with it; attached files are handed to
// the interpreter that replaces it.
async function stopRun() {
  if (!state.running || !state.wasm) return;
  setKernelBadge("Restarting…", "busy");
  const restarted = state.wasm.stop();
  state.validThrough = -1;
  state.cells.forEach(cell => {
    if (cell.type === "code" && cell.status !== "running") cell.status = cell.result ? "stale" : "";
  });
  setNotice("Stopped. Variables were cleared; run a cell to rebuild them. Attached files are still here.", "info");
  try {
    await restarted;
    setKernelBadge("WASM kernel ready", "ready");
  } catch (error) {
    setKernelBadge("Kernel failed to load", "error");
    setNotice(`BioLang WebAssembly could not restart: ${error.message}`, "error");
  }
}

async function runCell(index) {
  if (state.running || state.cells[index]?.type !== "code") return;
  setNotice("");
  try {
    if (index <= state.validThrough) await restartKernel(false);
    const start = Math.max(0, state.validThrough + 1);
    const ok = await executeRange(start, index);
    if (ok) setNotice(`Cell ${index + 1} finished. Earlier code cells were run when needed.`, "success");
  } catch (error) {
    if (!error?.stopped) setNotice(error.message, "error");
  }
}

async function runAll() {
  if (state.running || !state.cells.length) return;
  setNotice("");
  try {
    await restartKernel(false);
    const ok = await executeRange(0, state.cells.length - 1);
    if (ok) setNotice("Notebook finished successfully.", "success");
  } catch (error) {
    if (!error?.stopped) setNotice(error.message, "error");
  }
}

function updateActionState() {
  const open = state.cells.length > 0;
  elements.run_all_button.disabled = !open || state.running;
  elements.save_button.disabled = !open || state.running;
  elements.restart_button.disabled = !state.wasm || state.running;
  elements.stop_button.hidden = !state.running;
}

async function openNotebookText(source, name, url = null) {
  if (new TextEncoder().encode(source).length > MAX_NOTEBOOK_BYTES) throw new Error("Notebook is larger than the 5 MB browser limit. Use the BioLang CLI for this file.");
  state.wasm?.reset().catch(() => {});
  state.cells = parseNotebook(source).map(cell => createCell(cell.type, cell.source));
  state.filename = notebookName(name);
  state.sourceUrl = url;
  state.wasm?.setBase(sourceBase()).catch(() => {});
  state.validThrough = -1;
  state.localFiles.clear();
  clearObjectUrls();
  state.dirty = false;
  elements.welcome_panel.classList.add("hidden");
  elements.notebook_panel.classList.remove("hidden");
  setDirty(false);
  setNotice(`${state.cells.length} cells loaded. Run any code cell; prerequisites will run automatically.`, "info");
  renderCells();
  renderFileList();
  updateActionState();
}

async function openLocalFile(file) {
  if (!file || file.size > MAX_NOTEBOOK_BYTES) throw new Error("Choose a .bln notebook no larger than 5 MB.");
  const source = await file.text();
  await openNotebookText(source, file.name);
  state.localFiles.set(file.name, source);
  state.localFiles.set(file.name.split(/[\\/]/).at(-1), state.localFiles.get(file.name));
  renderFileList();
}

async function loadUrl(value) {
  const url = resolveNotebookUrl(value, location.href);
  if (location.protocol === "https:" && url.protocol === "http:" && !/^(localhost|127\.0\.0\.1)$/.test(url.hostname)) {
    throw new Error("An HTTPS page cannot load an insecure HTTP notebook. Use HTTPS or open the file locally.");
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch(url, { signal: controller.signal, credentials: "omit", referrerPolicy: "no-referrer" });
    if (!response.ok) throw new Error(`Notebook request returned HTTP ${response.status}.`);
    const length = Number(response.headers.get("content-length") || 0);
    if (length > MAX_NOTEBOOK_BYTES) throw new Error("Remote notebook is larger than 5 MB.");
    const source = await response.text();
    await openNotebookText(source, notebookName(url.pathname), url.href);
    const pageUrl = new URL(location.href);
    pageUrl.searchParams.set("url", url.href);
    history.replaceState(null, "", pageUrl);
  } catch (error) {
    if (error.name === "AbortError") throw new Error("Notebook loading timed out after 20 seconds.");
    if (/Failed to fetch/i.test(error.message)) throw new Error("The notebook host blocked browser access (CORS), or the network is unavailable. Download the file and open it locally.");
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

function clearObjectUrls() {
  state.objectUrls.forEach(url => URL.revokeObjectURL(url));
  state.objectUrls.clear();
}

async function attachFiles(files) {
  const selected = Array.from(files || []);
  const total = selected.reduce((sum, file) => sum + file.size, 0);
  if (selected.some(file => file.size > MAX_ATTACHED_BYTES)) throw new Error("Each attached file must be 25 MB or smaller in the browser.");
  if (total > MAX_ATTACHED_TOTAL) throw new Error("Attached files are limited to 100 MB per notebook session.");
  for (const file of selected) {
    const name = file.name.split(/[\\/]/).at(-1);
    if (/^image\//.test(file.type) || /\.(png|jpe?g|gif|webp)$/i.test(name)) {
      if (state.objectUrls.has(name)) URL.revokeObjectURL(state.objectUrls.get(name));
      state.objectUrls.set(name, URL.createObjectURL(file));
    } else {
      const content = await file.text();
      state.localFiles.set(file.name, content);
      state.localFiles.set(name, content);
    }
  }
  renderFileList();
  renderCells();
  setNotice(`${selected.length} file${selected.length === 1 ? "" : "s"} attached for this browser session.`, "success");
}

function renderFileList() {
  const names = new Set([...state.localFiles.keys(), ...state.objectUrls.keys()]);
  elements.file_list.innerHTML = "";
  if (!names.size) {
    const item = document.createElement("li"); item.textContent = "No files attached"; elements.file_list.append(item); return;
  }
  [...names].sort().forEach(name => {
    const item = document.createElement("li");
    item.className = "truncate rounded bg-slate-950/60 px-2 py-1.5";
    item.textContent = name;
    item.title = name;
    elements.file_list.append(item);
  });
}

async function saveNotebook() {
  const source = serializeNotebook(state.cells);
  const blob = new Blob([source], { type: "text/markdown;charset=utf-8" });
  if (window.showSaveFilePicker && window.isSecureContext) {
    try {
      const handle = await window.showSaveFilePicker({
        suggestedName: state.filename,
        types: [{ description: "BioLang notebook", accept: { "text/markdown": [".bln", ".bl.md"] } }],
      });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      state.filename = notebookName(handle.name);
      setDirty(false);
      setNotice(`Saved ${state.filename}.`, "success");
      return;
    } catch (error) {
      if (error.name === "AbortError") return;
    }
  }
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = state.filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  setDirty(false);
  setNotice(`Downloaded ${state.filename}.`, "success");
}

function addCell(type) {
  const cell = createCell(type, type === "markdown" ? "Write an explanation here." : "# Write BioLang code here");
  if (type === "markdown") cell.editing = true;
  state.cells.push(cell);
  setDirty();
  renderCells();
  updateActionState();
  focusCell(state.cells.length - 1);
}

function cellIndexFromEvent(event) {
  const article = event.target.closest("[data-cell-id]");
  return article ? state.cells.findIndex(cell => String(cell.id) === article.dataset.cellId) : -1;
}

elements.cells.addEventListener("click", event => {
  const button = event.target.closest("button[data-action]");
  if (!button || state.running) return;
  const index = cellIndexFromEvent(event);
  if (index < 0) return;
  const action = button.dataset.action;
  if (action === "run") runCell(index);
  if (action === "edit") { state.cells[index].editing = !state.cells[index].editing; renderCells(); if (state.cells[index].editing) focusCell(index); }
  if (action === "delete") {
    const wasCode = state.cells[index].type === "code";
    state.cells.splice(index, 1);
    if (wasCode) invalidateKernelWithoutLoading();
    setDirty(); renderCells(); updateActionState();
  }
  if (action === "up" || action === "down") {
    const destination = action === "up" ? index - 1 : index + 1;
    if (destination < 0 || destination >= state.cells.length) return;
    [state.cells[index], state.cells[destination]] = [state.cells[destination], state.cells[index]];
    invalidateKernelWithoutLoading();
    setDirty(); renderCells(); focusCell(destination);
  }
});

makeButtonHandler(elements.open_button, () => elements.notebook_file_input.click());
makeButtonHandler(elements.welcome_open_button, () => elements.notebook_file_input.click());
makeButtonHandler(elements.sample_button, () => openNotebookText(SAMPLE, "statistics-example.bln").catch(error => setNotice(error.message, "error")));
makeButtonHandler(elements.run_all_button, runAll);
makeButtonHandler(elements.stop_button, stopRun);
makeButtonHandler(elements.restart_button, () => restartKernel(true).catch(error => setNotice(error.message, "error")));
makeButtonHandler(elements.save_button, saveNotebook);
makeButtonHandler(elements.attach_button, () => elements.data_file_input.click());
makeButtonHandler(elements.add_text_button, () => addCell("markdown"));
makeButtonHandler(elements.add_code_button, () => addCell("code"));

elements.notebook_file_input.addEventListener("change", () => {
  openLocalFile(elements.notebook_file_input.files?.[0]).catch(error => alert(error.message));
  elements.notebook_file_input.value = "";
});
elements.data_file_input.addEventListener("change", () => {
  attachFiles(elements.data_file_input.files).catch(error => setNotice(error.message, "error"));
  elements.data_file_input.value = "";
});
elements.url_form.addEventListener("submit", event => {
  event.preventDefault();
  const button = elements.url_form.querySelector("button[type='submit']");
  button.disabled = true;
  button.textContent = "Loading…";
  loadUrl(elements.url_input.value).catch(error => {
    alert(error.message);
  }).finally(() => { button.disabled = false; button.textContent = "Load URL"; });
});

for (const eventName of ["dragenter", "dragover"]) {
  elements.drop_zone.addEventListener(eventName, event => { event.preventDefault(); elements.drop_zone.classList.add("bg-violet-500/[0.06]"); });
}
for (const eventName of ["dragleave", "drop"]) {
  elements.drop_zone.addEventListener(eventName, event => { event.preventDefault(); elements.drop_zone.classList.remove("bg-violet-500/[0.06]"); });
}
elements.drop_zone.addEventListener("drop", event => {
  const files = Array.from(event.dataTransfer?.files || []);
  const notebook = files.find(file => /\.(bln|bl\.md|md)$/i.test(file.name));
  if (!notebook) { alert("Drop a .bln, .bl.md, or Markdown notebook file."); return; }
  openLocalFile(notebook).then(() => attachFiles(files.filter(file => file !== notebook))).catch(error => alert(error.message));
});
elements.drop_zone.addEventListener("keydown", event => {
  if (event.key === "Enter" || event.key === " ") { event.preventDefault(); elements.notebook_file_input.click(); }
});

window.addEventListener("beforeunload", event => {
  if (!state.dirty) return;
  event.preventDefault();
  event.returnValue = "";
});
// pagehide, not unload: browsers are retiring unload and it blocks the back/forward cache.
window.addEventListener("pagehide", clearObjectUrls);

const initialUrl = new URL(location.href).searchParams.get("url");
if (initialUrl) {
  elements.url_input.value = initialUrl;
  loadUrl(initialUrl).catch(error => alert(error.message));
}
if ("launchQueue" in window) {
  window.launchQueue.setConsumer(async launchParams => {
    const handle = launchParams.files?.[0];
    if (!handle) return;
    try { await openLocalFile(await handle.getFile()); }
    catch (error) { alert(error.message); }
  });
}
if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
  // The same address the rest of the site registers, so there is one worker.
  const swTest = /[?&]offline-test(?:&|$)/.test(location.search) ? "?offline-test" : "";
  navigator.serviceWorker.register("../sw.js" + swTest, { scope: "/" }).catch(() => {});
  // Keep the interpreter for offline use: this page loads it at the first run.
  navigator.serviceWorker.ready
    .then(registration => registration.active?.postMessage({ type: "cache-tools" }))
    .catch(() => {});
}
