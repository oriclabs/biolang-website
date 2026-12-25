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

  // ── JSON whose numbers keep every digit ──
  // JSON.parse turns 9007199254740993 into ...992 and 1e-400 into 0. Results
  // are shown and copied as BioLang gave them, so numbers stay text here.
  var NUMBER = /-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/y;

  function stringEnd(text, from) {
    var i = from + 1;
    while (i < text.length && text[i] !== '"') i += text[i] === '\\' ? 2 : 1;
    return i + 1;
  }

  // The digits and the power of ten of a number, however it is written.
  function digits(number) {
    var parts = /^(-?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(number);
    if (!parts) return number;
    var all = (parts[2] + (parts[3] || '')).replace(/^0+/, '');
    var power = Number(parts[4] || 0) - (parts[3] || '').length;
    var short = all.replace(/0+$/, '');
    return short ? parts[1] + short + 'e' + (power + all.length - short.length) : '0';
  }

  // JSON.parse, but a number JavaScript cannot hold arrives as its text.
  function parseExact(text) {
    var out = '';
    var from = 0;
    var i = 0;
    while (i < text.length) {
      var c = text[i];
      if (c === '"') { i = stringEnd(text, i); continue; }
      if (c === '-' || (c >= '0' && c <= '9')) {
        NUMBER.lastIndex = i;
        var found = NUMBER.exec(text);
        if (found) {
          if (digits(found[0]) !== digits(String(Number(found[0])))) {
            out += text.slice(from, i) + '"' + found[0] + '"';
            from = i + found[0].length;
          }
          i += found[0].length;
          continue;
        }
      }
      i++;
    }
    return JSON.parse(out + text.slice(from));
  }

  // Valid JSON over several lines. Only the spaces between its parts change.
  function indentJson(text) {
    var out = '';
    var depth = 0;
    function line() { return '\n' + new Array(depth + 1).join('  '); }
    for (var i = 0; i < text.length;) {
      var c = text[i];
      if (c === '"') { var end = stringEnd(text, i); out += text.slice(i, end); i = end; continue; }
      i++;
      if (/\s/.test(c)) continue;
      if (c === '{' || c === '[') {
        while (/\s/.test(text[i])) i++;
        if (text[i] === CLOSE[c]) { out += c + text[i++]; continue; }
        depth++;
        out += c + line();
      } else if (c === '}' || c === ']') { depth--; out += line() + c; }
      else if (c === ',') out += c + line();
      else out += c === ':' ? ': ' : c;
    }
    return out;
  }

  // One record, list or JSON text, laid out; anything else comes back as is.
  function layOut(text) {
    if (!/^\s*[{[]/.test(text) || text.length <= WIDTH || text.length > 200000) return text;
    if (/^\s*(\{\s*"|\[\s*[{["\d])/.test(text)) {
      try {
        JSON.parse(text);
        return indentJson(text);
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

  // The text around plots and the plots, in turn: [text, svg, text, ...]. A plot
  // can hold others (a layered plot does), so it ends where its own <svg> closes.
  function splitSvg(text) {
    var tag = /<svg(?=[\s>])[^>]*>|<\/svg>/gi, parts = [], from = 0, start = 0, open = 0, found;
    while ((found = tag.exec(text))) {
      if (found[0].slice(-2) === '/>') continue;
      if (found[0][1] !== '/') { if (!open++) start = found.index; }
      else if (open && !--open) {
        parts.push(text.slice(from, start), text.slice(start, tag.lastIndex));
        from = tag.lastIndex;
      }
    }
    parts.push(text.slice(from));
    return parts;
  }

  // The text without its plots.
  function withoutSvg(text) {
    return splitSvg(text).filter(function (part, i) { return i % 2 === 0; })
      .map(function (part, i) { return i ? part.replace(/^\n/, '') : part; }).join('');
  }

  var api = { layOut: layOut, blocks: blocks, parseExact: parseExact, withoutSvg: withoutSvg, splitSvg: splitSvg, KEY: KEY };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.BlResultFormat = api;
})();
