const EXECUTABLE_LANGUAGES = new Set(["", "bl", "biolang"]);

function normalizeNewlines(source) {
  return String(source ?? "").replace(/\r\n?/g, "\n");
}

function pushCell(cells, type, source) {
  const value = source.replace(/^\n+|\n+$/g, "");
  if (!value && type === "markdown") return;
  if (type === "markdown" && cells.at(-1)?.type === "markdown") {
    cells.at(-1).source += `\n\n${value}`;
    return;
  }
  cells.push({ type, source: value });
}

/** Parse BioLang's plain-text .bln format into editable cells. */
export function parseNotebook(source) {
  const lines = normalizeNewlines(source).split("\n");
  const cells = [];
  let prose = [];

  const flushProse = () => {
    pushCell(cells, "markdown", prose.join("\n"));
    prose = [];
  };

  for (let index = 0; index < lines.length;) {
    const fence = lines[index].match(/^\s*(`{3,}|~{3,})\s*([^\s`]*)\s*$/);
    if (fence) {
      const marker = fence[1];
      const language = fence[2].toLowerCase();
      let end = index + 1;
      const closePattern = new RegExp(`^\\s*${marker[0]}{${marker.length},}\\s*$`);
      while (end < lines.length && !closePattern.test(lines[end])) end += 1;

      if (end < lines.length && EXECUTABLE_LANGUAGES.has(language)) {
        flushProse();
        pushCell(cells, "code", lines.slice(index + 1, end).join("\n"));
      } else {
        prose.push(...lines.slice(index, Math.min(end + 1, lines.length)));
      }
      index = Math.min(end + 1, lines.length);
      continue;
    }

    // Original .bln files can delimit executable cells with paired --- lines.
    if (lines[index].trim() === "---") {
      const end = lines.findIndex((line, candidate) => candidate > index && line.trim() === "---");
      if (end !== -1) {
        flushProse();
        pushCell(cells, "code", lines.slice(index + 1, end).join("\n"));
        index = end + 1;
        continue;
      }
    }

    prose.push(lines[index]);
    index += 1;
  }
  flushProse();
  return cells.length ? cells : [{ type: "markdown", source: "" }];
}

function codeFenceFor(source) {
  const longest = Math.max(0, ...Array.from(source.matchAll(/`+/g), match => match[0].length));
  return "`".repeat(Math.max(3, longest + 1));
}

/** Serialize cells back to a portable fenced-code .bln document. */
export function serializeNotebook(cells) {
  return cells
    .filter(cell => cell && (cell.type === "code" || cell.type === "markdown"))
    .map(cell => {
      const source = normalizeNewlines(cell.source).replace(/^\n+|\n+$/g, "");
      if (cell.type === "markdown") return source;
      const fence = codeFenceFor(source);
      return `${fence}biolang\n${source}\n${fence}`;
    })
    .filter(Boolean)
    .join("\n\n") + "\n";
}

export function cellDirectives(source) {
  const directives = new Set();
  for (const line of normalizeNewlines(source).split("\n")) {
    const match = line.match(/^\s*#\s*@(hide-output|hide-code|hide|skip|echo)\s*$/i);
    if (match) {
      directives.add(match[1].toLowerCase());
      continue;
    }
    if (line.trim() && !line.trimStart().startsWith("#")) break;
  }
  return {
    skip: directives.has("skip"),
    hideCode: directives.has("hide") || directives.has("hide-code"),
    hideOutput: directives.has("hide") || directives.has("hide-output"),
    echo: directives.has("echo"),
  };
}

export function executableSource(source) {
  return normalizeNewlines(source)
    .split("\n")
    .filter(line => !/^\s*#\s*@(hide-output|hide-code|hide|skip|echo)\s*$/i.test(line))
    .join("\n")
    .trim();
}

export function notebookName(value, fallback = "notebook.bln") {
  const cleaned = String(value || "")
    .split(/[\\/]/).at(-1)
    .replace(/[?#].*$/, "")
    .replace(/[^a-zA-Z0-9._ -]/g, "_")
    .trim();
  if (!cleaned) return fallback;
  return /\.(bln|bl\.md)$/i.test(cleaned) ? cleaned : `${cleaned}.bln`;
}

/** Resolve a user-provided notebook URL while excluding active-content schemes. */
export function resolveNotebookUrl(value, base = "https://biolang.dev/notebook/") {
  const url = new URL(String(value).trim(), base);
  if (!/^https?:$/.test(url.protocol) || url.username || url.password) {
    throw new Error("Use an http:// or https:// URL without embedded credentials.");
  }
  const githubFile = url.hostname === "github.com"
    ? url.pathname.match(/^\/([^/]+)\/([^/]+)\/blob\/([^/]+)\/(.+)$/)
    : null;
  if (githubFile) {
    return new URL(`https://raw.githubusercontent.com/${githubFile[1]}/${githubFile[2]}/${githubFile[3]}/${githubFile[4]}`);
  }
  return url;
}

export function safeResourceUrl(value, base) {
  const raw = String(value || "").trim();
  if (!raw) return null;
  if (raw.startsWith("#")) return raw;
  try {
    const url = new URL(raw, base);
    if (["http:", "https:", "blob:"].includes(url.protocol)) return url.href;
    if (url.protocol === "data:" && /^data:image\/(png|gif|jpe?g|webp);/i.test(raw)) return raw;
  } catch (_) {
    return null;
  }
  return null;
}
