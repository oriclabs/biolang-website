/**
 * Writes a short BioLang example with the npm package's methods.
 *
 * It knows the part of BioLang that examples use, and throws on anything else.
 * It does not promise that the two mean the same (BioLang's + joins lists, and
 * its == compares them): scripts/build-javascript-examples.mjs runs both and
 * keeps only a translation that gives what BioLang gives.
 */

const KEYWORDS = new Set(["let", "fn", "if", "else", "for", "in", "while", "return", "true", "false", "nil", "and", "or", "not", "match", "try", "catch", "break", "continue", "import", "enum", "struct", "impl", "trait", "yield", "await", "async", "const", "assert", "do", "then", "end", "where", "with", "guard", "unless", "type", "pipeline", "stage", "parallel", "test", "defer", "given", "otherwise", "into"]);
// Words that are also names of functions and fields.
const SOFT = new Set(["type", "into", "test", "end", "where", "with", "stage", "given", "do", "then", "assert"]);
const HARD = new Set(["match", "import", "enum", "struct", "impl", "trait", "yield", "await", "async", "guard", "unless", "pipeline", "parallel", "defer"].filter((w) => w !== "match"));
const RESERVED = new Set("arguments await break case catch class const continue debugger default delete do else enum eval export extends false finally for function if implements import in instanceof interface let new null package private protected public return static super switch this throw true try typeof var void while with yield bl console Math Number String Array Object Map Set".split(" "));
const OPERATORS = ["|>>", "|>", "...", "..=", "..", "**", "==", "!=", "<=", ">=", "&&", "||", "??", "=>", "->", "+=", "-=", "*=", "/=", "~=", "+", "-", "*", "/", "%", "<", ">", "=", "!", "(", ")", "[", "]", "{", "}", ",", ":", ".", "|", "?", "~", "^", "&"];

function tokens(source) {
  const out = [];
  let i = 0;
  const push = (type, value, extra) => out.push({ type, value, ...extra });
  while (i < source.length) {
    const rest = source.slice(i);
    let m;
    if ((m = /^[ \t\r]+/.exec(rest))) { i += m[0].length; if (out.length) out.at(-1).spaced = true; continue; }
    if (rest[0] === "\n") { push("newline", "\n"); i += 1; continue; }
    if ((m = /^#[^\n]*/.exec(rest))) {
      // A comment on a line of its own is kept; one after code too.
      push("comment", m[0].replace(/^#+ ?/, ""), { own: !out.length || out.at(-1).type === "newline" });
      i += m[0].length;
      continue;
    }
    if ((m = /^"""([^]*?)"""/.exec(rest))) { push("string", m[1], { prefix: "", long: true }); i += m[0].length; continue; }
    if (/^f?"""/.test(rest)) throw new Error("a triple-quoted string");
    // A text in a text: f"{gc(dna"ACGT")}".
    if (rest.startsWith('f"')) {
      let depth = 0, j = 2, inner = false;
      for (; j < rest.length; j += 1) {
        if (rest[j] === "\\") { j += 1; continue; }
        if (rest[j] === '"') { if (!depth) break; inner = !inner; continue; }
        if (inner) continue;
        if (rest[j] === "{" && rest[j + 1] === "{" && !depth) { j += 1; continue; }
        if (rest[j] === "{") depth += 1; else if (rest[j] === "}" && depth) depth -= 1;
      }
      if (rest[j] === '"') { push("string", rest.slice(2, j), { prefix: "f" }); i += j + 1; continue; }
    }
    if ((m = /^(dna|rna|protein|f|r|qual)?"((?:[^"\\]|\\[^])*)"/.exec(rest))) {
      push("string", m[2], { prefix: m[1] ?? "" });
      i += m[0].length;
      continue;
    }
    if ((m = /^(?:\d[\d_]*\.\d+(?:[eE][+-]?\d+)?|\d[\d_]*[eE][+-]?\d+|\d[\d_]*)/.exec(rest))) {
      push("number", m[0]);
      i += m[0].length;
      continue;
    }
    if ((m = /^[A-Za-z_]\w*/.exec(rest))) {
      push(KEYWORDS.has(m[0]) ? "word" : "name", m[0]);
      i += m[0].length;
      continue;
    }
    const op = OPERATORS.find((o) => rest.startsWith(o));
    if (!op) throw new Error(`the character ${JSON.stringify(rest[0])}`);
    push("op", op);
    i += op.length;
  }
  push("end", "");
  return out;
}

const LEVELS = [["??"], ["||", "or"], ["&&", "and"], ["==", "!=", "<", "<=", ">", ">=", "in"], ["&"], ["..", "..="], ["+", "-"], ["*", "/", "%"], ["**"]];

function parse(source) {
  const list = tokens(source);
  let at = 0;
  const peek = () => list[at];
  const is = (value) => (list[at].type === "op" || list[at].type === "word") && list[at].value === value;
  const lines = () => { while (["newline", "comment"].includes(list[at].type)) at += 1; };
  const take = (value) => { if (!is(value)) return false; at += 1; return true; };
  const need = (value) => { if (!take(value)) throw new Error(`expected ${value}, found ${peek().value || "the end"}`); };
  const name = () => {
    const t = list[at];
    if (t.type !== "name" && t.type !== "word") throw new Error(`expected a name, found ${t.value}`);
    at += 1;
    return t.value;
  };
  // A line that starts with |> or . carries the expression on.
  const carriesOn = (value) => {
    const start = at;
    lines();
    if (is(value)) return true;
    at = start;
    return false;
  };

  function statements(until) {
    const out = [];
    for (;;) {
      while (peek().type === "newline") { at += 1; if (list[at].type === "newline") out.push({ kind: "gap" }); }
      if (peek().type === "comment") { out.push({ kind: "comment", text: peek().value, own: peek().own }); at += 1; continue; }
      if (until ? is(until) : peek().type === "end") return out;
      if (peek().type === "end") throw new Error("the code ends too early");
      out.push(statement());
      if (peek().type !== "newline" && peek().type !== "end" && peek().type !== "comment" && !(until && is(until))) throw new Error(`unexpected ${peek().value}`);
    }
  }
  function statement() {
    if (peek().type === "word" && HARD.has(peek().value)) throw new Error(`a ${peek().value} statement`);
    if (take("let") || take("const")) {
      if (is("[") || is("{")) {
        const close = is("[") ? "]" : "}";
        at += 1;
        const names = [name()];
        let rest = null;
        while (take(",")) { if (take("...")) { rest = name(); break; } names.push(name()); }
        need(close);
        need("=");
        return { kind: "let", names, rest, close, name: names[0], value: expression() };
      }
      if (is("(")) throw new Error("a pattern after let");
      const n = name();
      if (take(":")) typeName();
      need("=");
      lines();
      const value = expression();
      if (value.kind === "into") throw new Error("a let that ends with into");
      return { kind: "let", name: n, value };
    }
    if (take("fn")) {
      const n = name();
      const params = parameters();
      if (take("->")) typeName();
      const where = take("where") ? expression(true) : null;
      return { kind: "fn", name: n, params, where, body: block() };
    }
    if (take("try")) {
      const body = block();
      lines();
      need("catch");
      const n = is("{") ? null : name();
      return { kind: "try", body, name: n, caught: block() };
    }
    if (take("for")) {
      let n;
      if (take("[")) {
        n = [name()];
        while (take(",")) n.push(name());
        need("]");
      } else n = name();
      if (is(",")) throw new Error("two names after for");
      need("in");
      const over = expression(true);
      return { kind: "for", name: n, over, body: block() };
    }
    if (take("return")) return { kind: "return", value: expression() };
    if (take("while")) { const test = expression(true); return { kind: "while", test, body: block() }; }
    if (is("break") || is("continue")) return { kind: "jump", word: list[at++].value };
    if (is("assert") && list[at].spaced && !(list[at + 1].type === "op" && list[at + 1].value === "=")) {
      at += 1;
      const test = expression();
      return { kind: "assert", test, message: take(",") ? expression() : null };
    }
    // if ... then ... on its own may give a value to a name, and needs no else.
    if (is("if")) {
      const start = at;
      const made = primary(false, true);
      if (["newline", "comment", "end"].includes(peek().type) || is("}")) { const here = at; if (!carriesOn("|>")) { at = here; return { kind: "value", value: made }; } }
      at = start;
    }
    const value = expression();
    if (value.kind === "into") return { kind: "let", name: value.name, value: value.value };
    if (take("=")) {
      if (value.kind !== "name") throw new Error("an assignment to a part");
      return { kind: "assign", name: value.name, value: expression() };
    }
    return { kind: "value", value };
  }
  function parameters() {
    need("(");
    const params = [];
    while (!is(")")) {
      const n = name();
      if (take(":")) typeName();
      params.push(take("=") ? { name: n, value: expression() } : n);
      if (!take(",")) break;
    }
    need(")");
    return params;
  }
  // Float, List[Int], Record?: JavaScript has no place for them.
  function typeName() {
    name();
    if (take("[") || take("<")) { while (!is("]") && !is(">")) at += 1; at += 1; }
    take("?");
  }
  function block() {
    need("{");
    const body = statements("}");
    need("}");
    return body;
  }
  function expression(noRecord = false) {
    let left = binary(0, noRecord);
    while (is("|>") || carriesOn("|>")) {
      at += 1;
      lines();
      if (is("into") && ["name", "word"].includes(list[at + 1].type)) { at += 1; return { kind: "into", name: name(), value: left }; }
      const right = postfix(noRecord);
      left = right.kind === "call" ? { ...right, args: [left, ...right.args], piped: true } : { kind: "call", callee: right, args: [left], piped: true };
    }
    if (is("|>>") || carriesOn("|>>")) throw new Error("the |>> pipe");
    return left;
  }
  function binary(level, noRecord) {
    if (level === LEVELS.length) return unary(noRecord);
    let left = binary(level + 1, noRecord);
    for (;;) {
      const op = LEVELS[level].find((o) => is(o));
      if (!op) return left;
      at += 1;
      lines();
      const right = binary(op === "**" ? level : level + 1, noRecord);
      left = { kind: "binary", op, left, right };
    }
  }
  function unary(noRecord) {
    if (take("-")) return { kind: "unary", op: "-", value: unary(noRecord) };
    if (take("!") || take("not")) return { kind: "unary", op: "!", value: unary(noRecord) };
    return postfix(noRecord);
  }
  function postfix(noRecord) {
    let value = primary(noRecord);
    for (;;) {
      if (is("(")) {
        at += 1;
        const args = [];
        lines();
        while (!is(")")) {
          if (list[at].type === "name" && list[at + 1].type === "op" && [":", "="].includes(list[at + 1].value)) throw new Error("a named argument");
          args.push(take("...") ? { kind: "spread", value: expression() } : expression());
          lines();
          if (!take(",")) break;
          lines();
        }
        need(")");
        value = { kind: "call", callee: value, args };
      } else if (is("[")) {
        at += 1;
        const index = is(":") ? { kind: "number", text: "0" } : expression();
        if (take(":")) {
          const to = is("]") ? null : expression();
          need("]");
          value = { kind: "part", value, from: index, to };
          continue;
        }
        need("]");
        value = { kind: "index", value, index };
      } else if (is("?") && list[at + 1].type === "op" && list[at + 1].value === ".") {
        at += 2;
        value = { kind: "field", value, name: name(), safe: true };
      } else if (is(".") || (peek().type === "newline" && carriesOn("."))) {
        at += 1;
        value = { kind: "field", value, name: name() };
      } else return value;
    }
  }
  function primary(noRecord, asStatement = false) {
    const t = peek();
    if (t.type === "number") { at += 1; return { kind: "number", text: t.value }; }
    if (t.type === "string") { at += 1; return { kind: "string", text: t.value, prefix: t.prefix, long: t.long }; }
    if (take("try")) {
      const body = block();
      lines();
      need("catch");
      const n = is("{") ? null : name();
      return { kind: "at once", items: [{ kind: "try", body, name: n, caught: block() }] };
    }
    if (t.type === "name" || (t.type === "word" && SOFT.has(t.value))) { at += 1; return { kind: "name", name: t.value }; }
    if (take("true")) return { kind: "raw", text: "true" };
    if (take("false")) return { kind: "raw", text: "false" };
    if (take("nil")) return { kind: "raw", text: "null" };
    if (take("(")) { lines(); const value = expression(); lines(); need(")"); return { kind: "group", value }; }
    if (take("[")) {
      const items = [];
      lines();
      while (!is("]")) {
        items.push(take("...") ? { kind: "spread", value: expression() } : expression());
        if (is("for") && items.length === 1) { const made = comprehension(); need("]"); return { kind: "made", item: items[0], ...made }; }
        lines();
        if (!take(",")) break;
        lines();
      }
      need("]");
      return { kind: "list", items };
    }
    if (is("||") || is("|")) {
      const params = [];
      if (!take("||")) {
        need("|");
        while (!is("|")) { params.push(name()); if (!take(",")) break; }
        need("|");
      }
      lines();
      if (is("{") && !recordAhead()) return { kind: "lambda", params, body: block() };
      return { kind: "lambda", params, value: expression() };
    }
    if (take("match")) {
      const of = expression(true);
      need("{");
      const arms = [];
      lines();
      while (!is("}")) {
        const tests = [];
        do {
          const p = peek();
          if (p.type === "name" && p.value === "_") { at += 1; tests.push(null); } else if (p.type === "string" || p.type === "number" || is("true") || is("false") || is("nil")) tests.push(primary());
          else throw new Error("a match pattern that takes a value apart");
        } while (take("|"));
        if (is("if")) throw new Error("a match pattern with a test");
        need("=>");
        lines();
        arms.push({ tests, value: expression() });
        take(",");
        lines();
      }
      need("}");
      return { kind: "match", of, arms };
    }
    if (take("if")) {
      const test = expression(true);
      if (take("then")) {
        lines();
        if (asStatement) {
          const yes = [statement()];
          const start = at;
          lines();
          if (!take("else")) { at = start; return { kind: "if", test, yes, no: null }; }
          lines();
          return { kind: "if", test, yes, no: [statement()] };
        }
        const value = expression();
        lines();
        need("else");
        lines();
        return { kind: "if", test, yes: [{ kind: "value", value }], no: [{ kind: "value", value: expression() }] };
      }
      const yes = block();
      let no = null;
      const start = at;
      lines();
      if (take("else")) no = is("if") ? [{ kind: "value", value: primary() }] : block();
      else at = start;
      return { kind: "if", test, yes, no };
    }
    if (is("{") && !noRecord) {
      if (!recordAhead()) return { kind: "at once", items: block() };
      need("{");
      const items = [];
      lines();
      while (!is("}")) {
        if (take("...")) items.push({ kind: "spread", value: expression() });
        else {
          const key = peek().type === "string" && !peek().prefix ? JSON.stringify(text(list[at++].value)) : name();
          if (take(":")) { lines(); items.push({ key, value: expression() }); } else items.push({ key, value: { kind: "name", name: key } });
          if (is("for") && items.length === 1) { const made = comprehension(); lines(); need("}"); return { kind: "made record", ...items[0], ...made }; }
        }
        lines();
        if (!take(",")) break;
        lines();
      }
      need("}");
      return { kind: "record", items };
    }
    throw new Error(`${t.type === "end" ? "the end" : JSON.stringify(t.value)} where a value should be`);
  }
  // for x in xs if test: after the item.
  function comprehension() {
    need("for");
    const n = name();
    need("in");
    const over = binary(0, false);
    const test = take("if") ? expression() : null;
    lines();
    return { name: n, over, test };
  }
  function recordAhead() {
    let i = at + 1;
    while (["newline", "comment"].includes(list[i].type)) i += 1;
    if (list[i].type === "op" && ["}", "..."].includes(list[i].value)) return true;
    const next = list[i + 1];
    return ["name", "word", "string"].includes(list[i].type) && next?.type === "op" && next.value === ":";
  }
  return statements(null);
}

/** A quoted BioLang text, its escapes read. */
function text(raw) {
  return raw.replace(/\\(u\{([0-9a-fA-F]+)\}|[^])/g, (all, one, hex) => {
    if (hex) return String.fromCodePoint(parseInt(hex, 16));
    const known = { n: "\n", t: "\t", r: "\r", "\\": "\\", '"': '"', "'": "'", 0: "\0", "{": "{", "}": "}" };
    if (!(one in known)) throw new Error(`the escape ${all}`);
    return known[one];
  });
}

const camel = (n) => n.replace(/_([a-z0-9])/g, (all, letter) => letter.toUpperCase());

/**
 * @param {string} source BioLang code
 * @param {{ isBuiltin: (name: string) => boolean, before?: string, show?: boolean, asText?: boolean }} about
 *   isBuiltin: whether a name is a BioLang builtin; before: the code of the
 *   page's earlier examples that this one uses
 * @returns {{ before: string, code: string }} the statements in JavaScript,
 *   without the import; the last value of the code is printed
 *   unless show is false. With asText, a value inside a text is written by
 *   bl.str(), as BioLang writes it: a list with its brackets.
 */
export function toJavaScript(source, { isBuiltin, before = "", show = true, asText = false, anyName = false }) {
  const [earlier, tree] = [before, source].map((s) => parse(s.replace(/\r\n/g, "\n")));
  const scopes = [new Map()];
  const lookup = (n) => { for (let i = scopes.length - 1; i >= 0; i--) if (scopes[i].has(n)) return scopes[i].get(n); return null; };
  const declare = (n) => {
    let made = camel(n);
    if (/_/.test(n) && n === n.toUpperCase()) made = n;
    if (RESERVED.has(made)) made += "Value";
    scopes.at(-1).set(n, made);
    return made;
  };
  // What catch names: an Error here, a text in BioLang.
  const caughtNames = new Set();
  const isCaught = (e) => e.kind === "name" && caughtNames.has(e.name);
  const inScope = (f) => { scopes.push(new Map()); try { return f(); } finally { scopes.pop(); } };
  const paramsOf = (list) => list.map((p) => (typeof p === "string" ? declare(p) : `${declare(p.name)} = ${out(p.value)[0]}`));
  // Names that are given a value again.
  const again = new Set();
  (function walk(items, seen) {
    for (const s of items) {
      if (s.kind === "assign") again.add(s.name);
      if (s.kind === "let") { if (seen.has(s.name)) again.add(s.name); seen.add(s.name); }
      if (s.body) walk(s.body, new Set());
      if (s.caught) walk(s.caught, new Set());
    }
  })([...earlier, ...tree], new Set());

  const PREC = { "??": 1, "||": 2, "&&": 3, "===": 5, "!==": 5, "&": 4, "<": 6, "<=": 6, ">": 6, ">=": 6, "+": 8, "-": 8, "*": 9, "/": 9, "%": 9, "**": 10 };
  const wrap = (code, prec, least) => (prec < least ? `(${code})` : code);

  // Each returns [code, precedence]; 20 needs no brackets anywhere.
  function out(e) {
    switch (e.kind) {
      case "raw": return [e.text, 20];
      case "number": {
        const plain = e.text.replaceAll("_", "");
        // JavaScript has no 2.0: the check says whether that matters.
        return [plain, 20];
      }
      case "string": return stringOf(e);
      case "name": {
        const local = lookup(e.name);
        if (local && isCaught(e)) return [`${local}.message`, 20];
        if (local) return [local, 20];
        if (e.name === "pi" || e.name === "PI") return ["Math.PI", 20];
        if (isBuiltin(e.name)) return [`bl.${camel(e.name)}`, 20];
        if (anyName) return [camel(e.name), 20];
        throw new Error(`the name ${e.name}, which nothing defines`);
      }
      case "group": { const inner = out(e.value); return inner[1] === 20 ? inner : [`(${inner[0]})`, 20]; }
      case "list": return [`[${e.items.map((i) => (i.kind === "spread" ? `...${out(i.value)[0]}` : out(i)[0])).join(", ")}]`, 20];
      case "record": {
        if (!e.items.length) return ["{}", 20];
        const items = e.items.map((i) => {
          if (i.kind === "spread") return `...${out(i.value)[0]}`;
          const value = out(i.value)[0];
          return value === i.key ? value : `${/^["\w$]/.test(i.key) ? i.key : JSON.stringify(i.key)}: ${value}`;
        });
        return [`{ ${items.join(", ")} }`, 20];
      }
      case "at once": return [`(() => {\n${inScope(() => indent(blockOf(e.items, true)))}\n})()`, 20];
      case "made": case "made record": {
        const over = wrap(...out(e.over), 19);
        return inScope(() => {
          const n = declare(e.name);
          const from = e.test ? `${over}.filter((${n}) => ${out(e.test)[0]})` : over;
          if (e.kind === "made") return [`${from}.map((${n}) => ${e.item.kind === "record" ? `(${out(e.item)[0]})` : out(e.item)[0]})`, 20];
          // {g: 1 for g in ...}: the key is the value of g.
          const key = lookup(e.key) ?? JSON.stringify(e.key);
          return [`Object.fromEntries(${from}.map((${n}) => [${key}, ${out(e.value)[0]}]))`, 20];
        });
      }
      case "part": return [`${wrap(...out(e.value), 19)}.slice(${out(e.from)[0]}${e.to ? `, ${out(e.to)[0]}` : ""})`, 20];
      case "match": {
        // Tested one by one, as match does.
        const of = out(e.of);
        if (e.of.kind !== "name") throw new Error("a match of a value without a name");
        let code = "null";
        for (const arm of [...e.arms].reverse()) {
          const value = wrap(...out(arm.value), 0.4);
          code = arm.tests.includes(null) ? value : `${arm.tests.map((x) => `${of[0]} === ${out(x)[0]}`).join(" || ")} ? ${value} : ${code}`;
        }
        return [code, 0.4];
      }
      case "field": if (isCaught(e.value)) return [`${lookup(e.value.name)}.${e.name}`, 20]; return [`${wrap(...out(e.value), 19)}${e.safe ? "?" : ""}.${e.name}`, 20];
      case "index": {
        if (e.index.kind === "binary" && e.index.op.startsWith("..")) {
          if (e.index.op !== "..") throw new Error("an index ..=");
          return [`${wrap(...out(e.value), 19)}.slice(${out(e.index.left)[0]}, ${out(e.index.right)[0]})`, 20];
        }
        if (e.index.kind === "unary") return [`${wrap(...out(e.value), 19)}.at(${out(e.index)[0]})`, 20];
        return [`${wrap(...out(e.value), 19)}[${out(e.index)[0]}]`, 20];
      }
      case "call": return call(e);
      case "unary": { const v = out(e.value); return [`${e.op}${wrap(...v, 15)}`, 14]; }
      case "binary": return binary(e);
      case "lambda": return inScope(() => {
        const params = paramsOf(e.params);
        const head = `(${params.join(", ")}) =>`;
        if (e.value) { const body = out(e.value); return [`${head} ${e.value.kind === "record" ? `(${body[0]})` : body[0]}`, 0]; }
        const only = e.body.filter((s) => s.kind !== "gap");
        if (only.length === 1 && only[0].kind === "value") {
          const body = out(only[0].value);
          return [`${head} ${only[0].value.kind === "record" ? `(${body[0]})` : body[0]}`, 0];
        }
        return [`${head} {\n${indent(blockOf(e.body, true))}\n}`, 0];
      });
      case "if": {
        const single = (b) => { const s = b?.filter((x) => x.kind !== "gap"); if (s?.length !== 1 || s[0].kind !== "value") throw new Error("an if of several statements as a value"); return s[0].value; };
        const several = (b) => b && b.filter((x) => x.kind !== "gap").length !== 1;
        if (several(e.yes) || several(e.no)) return [`(() => {\n${inScope(() => indent(blockOf([{ kind: "value", value: e }], true)))}\n})()`, 20];
        const [test, yes, no] = [out(e.test), out(single(e.yes)), e.no ? out(single(e.no)) : ["null", 20]];
        return [`${wrap(...test, 1)} ? ${wrap(...yes, 0.5)} : ${wrap(...no, 0.4)}`, 0.4];
      }
      default: throw new Error(`a ${e.kind}`);
    }
  }
  function binary(e) {
    if (e.op.startsWith("..")) {
      const [a, b] = [out(e.left)[0], out(e.right)[0]];
      if (!isBuiltin("range") || lookup("range")) throw new Error("a range");
      return [`bl.range(${a}, ${e.op === "..=" ? `${wrap(...out(e.right), 8)} + 1` : b})`, 20];
    }
    if (e.op === "in") return [`${wrap(...out(e.right), 19)}.includes(${out(e.left)[0]})`, 20];
    const op = { or: "||", and: "&&", "==": "===", "!=": "!==" }[e.op] ?? e.op;
    const prec = PREC[op];
    const [l, r] = [out(e.left), out(e.right)];
    // ?? and ** ask for brackets where others do not.
    const strict = op === "??" || op === "**" ? prec + 0.5 : prec;
    const left = op === "**" ? wrap(l[0], l[1] === 14 ? 0 : l[1], strict) : wrap(...l, op === "??" ? 4 : prec);
    return [`${left} ${op} ${wrap(...r, op === "**" ? prec : op === "??" ? 4 : prec + 0.5)}`, prec];
  }
  function call(e) {
    const args = e.args.map((a) => (a.kind === "spread" ? `...${out(a.value)[0]}` : out(a)[0]));
    const given = e.callee;
    if (given.kind === "name" && !lookup(given.name)) {
      const n = given.name;
      if ((n === "println" || n === "print") && e.args.length === 1) return [shown(e.args[0]), 20];
      if (!isBuiltin(n)) throw new Error(`the function ${n}, which nothing defines`);
      return [`bl.${camel(n)}(${args.join(", ")})`, 20];
    }
    return [`${wrap(...out(given), 19)}(${args.join(", ")})`, 20];
  }
  // console.log for text, bl.println for a value: it prints a table as a table.
  function shown(e) {
    const code = out(e)[0];
    if (isCaught(e)) return `console.log(${code})`;
    return e.kind === "string" && !["dna", "rna", "protein"].includes(e.prefix) ? `console.log(${code})` : `bl.println(${code})`;
  }
  function stringOf(e) {
    if (["dna", "rna", "protein"].includes(e.prefix)) return [`bl.${e.prefix}(${JSON.stringify(text(e.text))})`, 20];
    if (e.prefix === "r") return [JSON.stringify(e.text), 20];
    if (e.prefix === "qual") return [`bl.qual(${JSON.stringify(text(e.text))})`, 20];
    if (e.long) return [`\`${quoteTemplate(e.text).replaceAll("\\n", "\n")}\``, 20];
    if (e.prefix !== "f") return [JSON.stringify(text(e.text)), 20];
    let made = "";
    let i = 0;
    const raw = e.text;
    while (i < raw.length) {
      if (raw[i] === "\\") { made += quoteTemplate(text(raw.slice(i, i + 2))); i += 2; continue; }
      if (raw.startsWith("{{", i) || raw.startsWith("}}", i)) { made += raw[i]; i += 2; continue; }
      if (raw[i] !== "{") { made += quoteTemplate(raw[i]); i += 1; continue; }
      let depth = 0;
      let j = i;
      let quoted = false;
      for (; j < raw.length; j += 1) {
        if (raw[j] === "\\") { j += 1; if (raw[j] === '"') quoted = !quoted; continue; }
        if (quoted) continue;
        if (raw[j] === "{") depth += 1;
        else if (raw[j] === "}" && --depth === 0) break;
      }
      let inner = raw.slice(i + 1, j).replaceAll('\\"', '"');
      const format = /^([^]*?[^:]):(\.?[^:"'\[\]{}()]*)$/.exec(inner);
      let digits = null;
      if (format && /^\.\d+[fe]?$/.test(format[2])) { digits = format[2]; inner = format[1]; } else if (format && !/[?]/.test(inner)) throw new Error(`the format ${format[2]}`);
      const parsed = parse(inner);
      if (parsed.length !== 1 || parsed[0].kind !== "value") throw new Error("a statement in a text");
      let code = out(parsed[0].value);
      if (digits) code = [`${wrap(...code, 19)}.${digits.endsWith("e") ? "toExponential" : "toFixed"}(${parseInt(digits.slice(1), 10)})`, 20];
      else if (asText && !/^(?:bl\.str\(|[`"\d])/.test(code[0])) code = [`bl.str(${code[0]})`, 20];
      made += `\${${code[0]}}`;
      i = j + 1;
    }
    return [`\`${made}\``, 20];
  }
  const quoteTemplate = (t) => t.replace(/[`\\]/g, "\\$&").replaceAll("${", "\\${").replaceAll("\n", "\\n").replaceAll("\t", "\\t").replaceAll("\r", "\\r");
  const indent = (code) => code.split("\n").map((l) => (l ? `  ${l}` : l)).join("\n");

  /** Statements; `gives`: the last one is the value of a function; "show": it is printed. */
  function blockOf(items, gives) {
    const lines = [];
    let last = items.length - 1;
    while (last >= 0 && ["gap", "comment"].includes(items[last].kind)) last -= 1;
    items.forEach((s, i) => {
      const end = i === last ? gives : false;
      if (s.kind === "gap") { if (lines.length && lines.at(-1) !== "") lines.push(""); return; }
      if (s.kind === "comment") { if (s.own || !lines.length) lines.push(`// ${s.text}`); else lines[lines.length - 1] += ` // ${s.text}`; return; }
      if (s.kind === "let" || s.kind === "assign") {
        const value = out(s.value)[0];
        if (s.names) {
          const more = s.rest ? `, ...${declare(s.rest)}` : "";
          if (s.names.some((n) => scopes.at(-1).has(n))) throw new Error("a pattern after let for names in use");
          lines.push(s.close === "]" ? `const [${s.names.map(declare).join(", ")}${more}] = ${value};` : `const { ${s.names.map((n) => { const made = declare(n); return made === n ? n : `${n}: ${made}`; }).join(", ")}${more} } = ${value};`);
          return;
        }
        const known = scopes.at(-1).has(s.name) || (s.kind === "assign" && lookup(s.name));
        const made = known ? lookup(s.name) : declare(s.name);
        if (s.kind === "assign" && !known) throw new Error(`a value for ${s.name}, which is not there`);
        lines.push(`${known ? "" : again.has(s.name) ? "let " : "const "}${made} = ${value};`);
        return;
      }
      if (s.kind === "fn") {
        const made = declare(s.name);
        lines.push(inScope(() => { const params = paramsOf(s.params); const where = s.where ? `  if (!(${out(s.where)[0]})) throw new Error("${s.name}() does not take these values");\n` : ""; return `function ${made}(${params.join(", ")}) {\n${where}${indent(blockOf(s.body, true))}\n}`; }));
        return;
      }
      if (s.kind === "for") {
        const over = out(s.over)[0];
        lines.push(inScope(() => { const made = Array.isArray(s.name) ? `[${s.name.map(declare).join(", ")}]` : declare(s.name); return `for (const ${made} of ${over}) {\n${indent(blockOf(s.body, false))}\n}`; }));
        return;
      }
      if (s.kind === "while") { lines.push(`while (${out(s.test)[0]}) ${inScope(() => `{\n${indent(blockOf(s.body, false))}\n}`)}`); return; }
      if (s.kind === "jump") { lines.push(`${s.word};`); return; }
      if (s.kind === "assert") { lines.push(`if (!(${out(s.test)[0]})) throw new Error(${s.message ? out(s.message)[0] : '"assertion failed"'});`); return; }
      if (s.kind === "try") {
        const body = inScope(() => indent(blockOf(s.body, end)));
        const caught = inScope(() => { if (s.name) caughtNames.add(s.name); const made = s.name ? ` (${declare(s.name)})` : ""; return `catch${made} {\n${indent(blockOf(s.caught, end))}\n}`; });
        lines.push(`try {\n${body}\n} ${caught}`);
        return;
      }
      if (s.kind === "return") { lines.push(`return ${out(s.value)[0]};`); return; }
      if (s.value.kind === "if" && end !== "show") { lines.push(ifStatement(s.value, end)); return; }
      const prints = s.value.kind === "call" && s.value.callee.kind === "name" && ["println", "print", "each"].includes(s.value.callee.name) && !lookup(s.value.callee.name);
      const code = out(s.value)[0];
      if (end === true) lines.push(`return ${code};`);
      else if (end === "show" && !prints) lines.push(`${shown(s.value)};`);
      else lines.push(s.value.kind === "record" ? `(${code});` : `${code};`);
    });
    while (lines.at(-1) === "") lines.pop();
    return lines.join("\n");
  }
  function ifStatement(e, gives) {
    const part = (b) => inScope(() => `{\n${indent(blockOf(b, gives))}\n}`);
    let code = `if (${out(e.test)[0]}) ${part(e.yes)}`;
    if (e.no) code += ` else ${e.no.length === 1 && e.no[0].kind === "value" && e.no[0].value.kind === "if" ? ifStatement(e.no[0].value, gives) : part(e.no)}`;
    return code;
  }
  return { before: blockOf(earlier, false), code: blockOf(tree, show ? "show" : false) };
}

/** The names a piece of BioLang defines for the code after it, and all the names in it. */
export function namesOf(source) {
  let list;
  try { list = tokens(source.replace(/\r\n/g, "\n")); } catch { list = null; }
  const defined = new Set([...source.matchAll(/^(?:let|fn)\s+(\w+)/gm)].map((m) => m[1]));
  // let g = g |> ... needs the g before it.
  const own = new Set([...source.matchAll(/^let\s+(\w+)\s*=(.*)/gm)].filter((m) => new RegExp(`(?<![.\\w"])${m[1]}\\b(?!\\s*:)`).test(m[2])).map((m) => m[1]));
  for (const m of source.matchAll(/\|>\s*into\s+(\w+)/g)) defined.add(m[1]);
  const used = new Set(list
    ? list.flatMap((t) => (t.type === "name" ? [t.value] : t.type === "string" && t.prefix === "f" ? t.value.match(/[A-Za-z_]\w*/g) ?? [] : []))
    : source.match(/[A-Za-z_]\w*/g) ?? []);
  return { defined, used, own };
}
