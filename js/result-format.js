// Lays out printed results for reading. BioLang prints a record as one line,
// {n: 8, data: Table: ...}; a long one is indented here, a field to a line,
// and so is JSON that a database sent. Text that is neither, or that does not
// parse, is left exactly as it was printed.
(function () {
  'use strict';

  var WIDTH = 76; // what fits on a line stays on it
  var KEY = /^("(?:[^"\\]|\\.)*"|[A-Za-z_][\w.\-]*): /;
  var CLOSE = { '{': '}', '[': ']', '(': ')' };

  // The end of the bracket opened at `from`, or -1. Strings inside records
  // are printed without quotes, so an odd bracket in one means "leave it".
  function closing(text, from) {
    var open = [];
    for (var i = from; i < text.length; i++) {
      var c = text[i];
      if (CLOSE[c]) open.push(CLOSE[c]);
      else if (c === '}' || c === ']' || c === ')') {
        if (open.pop() !== c) return -1;
        if (!open.length) return i;
      }
    }
    return -1;
  }

  // The items between the brackets. A record's text may hold ", " itself, so
  // a new field starts only where a name and a colon follow.
  function items(body, record) {
    var parts = [];
    var start = 0;
    for (var i = 0; i < body.length; i++) {
      if (CLOSE[body[i]]) {
        var end = closing(body, i);
        if (end < 0) return null;
        i = end;
      } else if (body[i] === ',' && body[i + 1] === ' ' && (!record || KEY.test(body.slice(i + 2)))) {
        parts.push(body.slice(start, i));
        start = i + 2;
      }
    }
    parts.push(body.slice(start));
    return parts;
  }

  function lay(text, indent) {
    var inner = indent + '  ';
    var kind = text[0];
    if ((kind !== '{' && kind !== '[') || closing(text, 0) !== text.length - 1) {
      // A table inside a record: its rows start on a line of their own.
      if (/^Table: \d+ rows/.test(text)) return text.replace(/\s+$/, '').split('\n').join('\n' + inner);
      return text;
    }
    if (text.indexOf('\n') < 0 && indent.length + text.length <= WIDTH) return text;
    var parts = items(text.slice(1, -1), kind === '{');
    if (!parts) return text;
    if (kind === '[' && !parts.some(function (part) { return /^[{[]/.test(part); })) return wrap(parts, indent);
    return kind + '\n' + parts.map(function (part) {
      var key = kind === '{' && KEY.exec(part);
      return inner + (key ? key[0] + lay(part.slice(key[0].length), inner) : lay(part, inner));
    }).join(',\n') + '\n' + indent + CLOSE[kind];
  }

  // A long list of plain values: as many to a line as fit.
  function wrap(parts, indent) {
    var lines = [];
    var line = indent + '  ';
    parts.forEach(function (part, i) {
      var piece = part + (i < parts.length - 1 ? ',' : '');
      if (line.trim() && line.length + piece.length > WIDTH) {
        lines.push(line.replace(/ $/, ''));
        line = indent + '  ';
      }
      line += piece + ' ';
    });
    lines.push(line.replace(/ $/, ''));
    return '[\n' + lines.join('\n') + '\n' + indent + ']';
  }

  // One record, list or JSON text, laid out; anything else comes back as is.
  function layOut(text) {
    if (!/^\s*[{[]/.test(text) || text.length <= WIDTH || text.length > 200000) return text;
    if (/^\s*(\{\s*"|\[\s*[{["\d])/.test(text)) {
      try {
        var value = JSON.parse(text);
        // Numbers a double cannot hold would change: keep those as printed.
        if (!/\d{16}/.test(text)) return JSON.stringify(value, null, 2);
      } catch (e) { /* BioLang's own form */ }
    }
    var trimmed = text.trim();
    var laid = lay(trimmed, '');
    return laid === trimmed ? text : laid;
  }

  // Printed text as blocks: { kind: 'text' | 'data' | 'table', text }.
  function blocks(printed) {
    var lines = printed.split('\n');
    if (lines[lines.length - 1] === '') lines.pop();
    var found = [];
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      if (/^Table: \d+ rows x \d+ cols/.test(line)) {
        var table = [line];
        while (i + 1 < lines.length && /^ /.test(lines[i + 1])) table.push(lines[++i]);
        found.push({ kind: 'table', text: table.join('\n') });
        continue;
      }
      if (/^[{[]/.test(line)) {
        // A record holding a table is printed over several lines.
        var whole = line;
        var last = i;
        while (closing(whole, 0) < 0 && last + 1 < lines.length && last - i < 400) whole += '\n' + lines[++last];
        if (closing(whole, 0) === whole.length - 1) {
          var laid = layOut(whole);
          found.push({ kind: laid === whole && whole.indexOf('\n') < 0 ? 'text' : 'data', text: laid });
          i = last;
          continue;
        }
      }
      found.push({ kind: 'text', text: line });
    }
    return found;
  }

  var api = { layOut: layOut, blocks: blocks, KEY: KEY };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.BlResultFormat = api;
})();
