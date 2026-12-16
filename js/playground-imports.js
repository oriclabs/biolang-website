// Finds the module names a piece of JavaScript imports, for the Playground's
// JavaScript runner (playground-runner.js), which swaps "biolang" for the
// site's copy of the npm package and refuses anything else.
//
// A scanner, not a regular expression: text in strings, template literals,
// comments and regular-expression literals is skipped, so
// console.log('import "x"') or // read from "file.txt" is not an import.
// What it reports:
//   import ... from "name"     export ... from "name"     import "name"
//   import("name")             (a quoted name only)
// An import() of anything else (a template, a variable, "a" + b) is reported
// as dynamic: the runner refuses it, as it cannot tell what would load.
//
// PlaygroundImports.find(code) -> { names: [{ start, end, name }], dynamic: null | index }
//   start/end span the name's quotes, so code.slice(start, end) is '"name"'.
(function (root) {
  "use strict";

  var KEYWORDS_BEFORE_EXPRESSION = {
    "return": 1, "typeof": 1, "instanceof": 1, "in": 1, "of": 1, "new": 1, "delete": 1,
    "void": 1, "throw": 1, "case": 1, "do": 1, "else": 1, "yield": 1, "await": 1,
  };

  var CONTROL = { "if": 1, "while": 1, "for": 1, "with": 1 };

  function isIdentifierStart(ch) { return /[A-Za-z_$\u0080-\uFFFF]/.test(ch); }
  function isIdentifierPart(ch) { return /[A-Za-z0-9_$\u0080-\uFFFF]/.test(ch); }

  // The code as tokens: { type, start, end, value }, type one of "ident",
  // "string", "template", "regex", "number" or "punct". Comments and
  // white space are dropped. A template literal is one token, the code in
  // its ${...} parts tokens of their own.
  function tokens(code) {
    var out = [];
    var i = 0;
    var n = code.length;
    // One entry per open ${ (the brace depth to return to the template at).
    var templates = [];
    var depth = 0;
    // One entry per open "(": whether it opened the condition of if, while, for or with.
    var parens = [];

    function last() { return out.length ? out[out.length - 1] : null; }

    function regexAllowed() {
      var t = last();
      if (!t) return true;
      if (t.type === "ident") return KEYWORDS_BEFORE_EXPRESSION.hasOwnProperty(t.value);
      // ")" ends an expression, except the condition of if, while, for or with: a statement follows it.
      if (t.type === "punct") return t.value === ")" ? !!t.control : t.value !== "]";
      return false;
    }

    // From a ` or a } that closes a ${, to the template's end or next ${.
    function templateRest(start) {
      while (i < n) {
        var ch = code[i];
        if (ch === "\\") { i += 2; continue; }
        if (ch === "`") { i++; out.push({ type: "template", start: start, end: i }); return; }
        if (ch === "$" && code[i + 1] === "{") {
          i += 2;
          out.push({ type: "template", start: start, end: i });
          templates.push(depth);
          return;
        }
        i++;
      }
      out.push({ type: "template", start: start, end: n });
    }

    while (i < n) {
      var ch = code[i];
      var next = code[i + 1];
      if (/\s/.test(ch)) { i++; continue; }
      if (ch === "/" && next === "/") {
        while (i < n && code[i] !== "\n") i++;
        continue;
      }
      if (ch === "/" && next === "*") {
        var close = code.indexOf("*/", i + 2);
        i = close < 0 ? n : close + 2;
        continue;
      }
      var start = i;
      if (ch === "'" || ch === '"') {
        i++;
        while (i < n && code[i] !== ch && code[i] !== "\n") i += code[i] === "\\" ? 2 : 1;
        i = Math.min(i + 1, n);
        out.push({ type: "string", start: start, end: i, value: code.slice(start + 1, i - 1) });
        continue;
      }
      if (ch === "`") { i++; templateRest(start); continue; }
      if (ch === "}" && templates.length && templates[templates.length - 1] === depth) {
        templates.pop();
        i++;
        templateRest(start);
        continue;
      }
      if (ch === "/" && regexAllowed()) {
        i++;
        var inClass = false;
        while (i < n && code[i] !== "\n") {
          var c = code[i];
          if (c === "\\") { i += 2; continue; }
          if (c === "[") inClass = true;
          else if (c === "]") inClass = false;
          else if (c === "/" && !inClass) break;
          i++;
        }
        i++;
        while (i < n && isIdentifierPart(code[i])) i++;
        out.push({ type: "regex", start: start, end: i });
        continue;
      }
      if (isIdentifierStart(ch)) {
        while (i < n && isIdentifierPart(code[i])) i++;
        out.push({ type: "ident", start: start, end: i, value: code.slice(start, i) });
        continue;
      }
      if (/[0-9]/.test(ch) || (ch === "." && /[0-9]/.test(next || ""))) {
        i++;
        while (i < n && /[0-9A-Za-z_.]/.test(code[i])) i++;
        out.push({ type: "number", start: start, end: i });
        continue;
      }
      if (ch === "{") depth++;
      if (ch === "}") depth--;
      if (ch === "(") {
        var opener = last();
        parens.push(!!opener && opener.type === "ident" && CONTROL.hasOwnProperty(opener.value));
      }
      // "?." and "..." matter below only as not being a lone "." before import.
      var punct = code.slice(i, i + 3) === "..." ? "..." : ch;
      i += punct.length;
      var token = { type: "punct", start: start, end: i, value: punct };
      if (ch === ")" && parens.length && parens.pop()) token.control = true;
      out.push(token);
    }
    return out;
  }

  // Whether the "(" at list[open] begins a method's parameters: its ")" is followed by "{".
  function isMethod(list, open) {
    var level = 0;
    for (var j = open; j < list.length; j++) {
      var p = list[j];
      if (p.type !== "punct") continue;
      if (p.value === "(") level++;
      else if (p.value === ")" && --level === 0) {
        var body = list[j + 1];
        return !!body && body.type === "punct" && body.value === "{";
      }
    }
    return false;
  }

  function find(code) {
    var list = tokens(code);
    var names = [];
    var dynamic = null;
    for (var k = 0; k < list.length; k++) {
      var t = list[k];
      if (t.type !== "ident") continue;
      var before = list[k - 1];
      // obj.import, obj.from: property names, not syntax.
      if (before && before.type === "punct" && before.value === ".") continue;
      var after = list[k + 1];
      if (!after) continue;
      if ((t.value === "from" || t.value === "import") && after.type === "string") {
        names.push({ start: after.start, end: after.end, name: after.value });
        continue;
      }
      if (t.value === "import" && after.type === "punct" && after.value === "(") {
        // { import(x) { ... } } or class { static import() {} }: a method named import, not an import.
        if (isMethod(list, k + 1)) continue;
        var argument = list[k + 2];
        var then = list[k + 3];
        if (argument && argument.type === "string" && then && then.type === "punct"
            && (then.value === ")" || then.value === ",")) {
          names.push({ start: argument.start, end: argument.end, name: argument.value });
        } else if (dynamic === null) {
          dynamic = t.start;
        }
      }
    }
    return { names: names, dynamic: dynamic };
  }

  var api = { find: find, tokens: tokens };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.PlaygroundImports = api;
})(this);
