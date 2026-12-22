// Examples in other languages.
//
// A block of class code-tabs holds one pane per language (class
// code-tab-pane, data-lang the language's name): BioLang, and the same
// computation in a BioLang SDK or in the usual tools, where it was run and
// gave the same answer.
//
// On the docs pages one bar at the top of the page chooses the language every
// block is shown in, and optionally a second one beside it. A block shows at
// most those two panes: side by side on a wide screen, as two tabs on a narrow
// one. A block without a pane in the chosen language shows BioLang and says so.
// The choice is kept in a cookie for .biolang.dev, so it holds on every page of
// biolang.dev and learn.biolang.dev; the ids are Learn's.
//
// Outside the docs (the home page) each block keeps its own tabs.
//
// Without JavaScript every pane shows, stacked and labelled, which loses
// nothing. Run buttons (playground.js) are only on BioLang code; copy buttons
// (copy-code.js) are on every pane.
(function () {
  'use strict';

  // A pane's label, as the pages write it, to the language's id. The Reference
  // pages and the SDK guides call the BioLang SDKs python, r, javascript...;
  // a pane labelled Python or R (capitalised) is plain Python or R.
  var IDS = {
    'BioLang': 'biolang',
    'python': 'python', 'r': 'r', 'javascript': 'javascript', 'JavaScript': 'javascript', 'TypeScript': 'javascript',
    'dotnet': 'dotnet', '.NET': 'dotnet', 'C#': 'dotnet', 'go': 'go', 'Go': 'go', 'dart': 'dart', 'Dart': 'dart',
    'c': 'c', 'C': 'c', 'react-native': 'react-native', 'React Native': 'react-native',
    'Biopython': 'biopython', 'BioPython': 'biopython', 'Bioconductor': 'bioconductor', 'SciPy': 'scipy',
    'Python': 'python-plain', 'R': 'base-r', 'Base R': 'base-r', 'base R': 'base-r'
  };
  var NAMES = {
    biolang: 'BioLang', python: 'Python', r: 'R', javascript: 'JavaScript', dotnet: 'C#', go: 'Go', dart: 'Dart', c: 'C',
    'react-native': 'React Native', biopython: 'Biopython', bioconductor: 'Bioconductor', scipy: 'SciPy',
    'python-plain': 'Python, no packages', 'base-r': 'base R'
  };
  // In this order in the bar; any other tool after them, by name.
  var SDKS = ['python', 'r', 'javascript', 'dotnet', 'go', 'dart', 'c', 'react-native'];
  var TOOLS = ['biopython', 'bioconductor', 'scipy', 'python-plain', 'base-r'];

  function idOf(label) {
    if (IDS.hasOwnProperty(label)) return IDS[label];
    return label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  }
  function nameOf(id, label) { return NAMES[id] || label || id; }

  // The choice: a cookie for every biolang.dev site or, where there is no such
  // domain (a copy served locally), one for this host.
  var COOKIE = { language: 'biolang_language', beside: 'biolang_beside' };
  function read(key) {
    var m = document.cookie.match(new RegExp('(?:^|; )' + COOKIE[key] + '=([^;]*)'));
    return m ? decodeURIComponent(m[1]) : null;
  }
  // BioLang is saved too, not left out: a site that also keeps an older
  // choice of its own (Learn, the Reference pages) would otherwise go back to it.
  function write(key, value) {
    var text = COOKIE[key] + '=' + encodeURIComponent(value || '') + '; Path=/; SameSite=Lax; Max-Age=' + (value ? 31536000 : 0);
    if (location.protocol === 'https:') text += '; Secure';
    if (/(^|\.)biolang\.dev$/.test(location.hostname)) text += '; Domain=.biolang.dev';
    document.cookie = text;
  }

  // A block's panes: [{ id, name, pane }].
  function panesOf(block) {
    return Array.prototype.slice.call(block.children).filter(function (el) {
      return el.classList.contains('code-tab-pane');
    }).map(function (pane) {
      var label = pane.getAttribute('data-lang') || '';
      var id = idOf(label);
      // none: the pane only says why the example is not in that language.
      return { id: id, name: nameOf(id, label), label: label, pane: pane, none: pane.hasAttribute('data-none') };
    });
  }

  function tab(text, selected) {
    var b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-selected', selected ? 'true' : 'false');
    b.tabIndex = selected ? 0 : -1;
    b.className = 'code-tab' + (selected ? ' code-tab-active' : '');
    return b;
  }

  function verifiedNote(block) {
    var note = block.getAttribute('data-verified-note');
    if (!note) return null;
    var href = block.getAttribute('data-verified-href');
    var el = document.createElement(href ? 'a' : 'span');
    if (href) el.href = href;
    el.className = 'code-tab-note';
    el.textContent = note;
    return el;
  }

  // Tabs over the given panes, the first one showing. Arrow keys move between
  // them, as a screen reader user expects of a tablist.
  // `chosen` is told of a tab the reader picks, not of the one that opens.
  function tabs(block, panes, named, open, chosen) {
    var strip = document.createElement('div');
    strip.className = 'code-tab-strip';
    strip.setAttribute('role', 'tablist');
    var buttons = panes.map(function (p, i) {
      var b = tab(named ? p.name : p.label, i === 0);
      b.addEventListener('click', function () { pick(i); if (chosen) chosen(p.id); });
      b.addEventListener('keydown', function (event) {
        if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
        event.preventDefault();
        var next = (i + (event.key === 'ArrowRight' ? 1 : -1) + panes.length) % panes.length;
        pick(next);
        buttons[next].focus();
        if (chosen) chosen(panes[next].id);
      });
      strip.appendChild(b);
      return b;
    });
    function pick(index) {
      panes.forEach(function (p, i) {
        p.pane.hidden = i !== index;
        buttons[i].setAttribute('aria-selected', String(i === index));
        buttons[i].tabIndex = i === index ? 0 : -1;
        buttons[i].className = 'code-tab' + (i === index ? ' code-tab-active' : '');
      });
    }
    var note = verifiedNote(block);
    if (note) strip.appendChild(note);
    block.insertBefore(strip, block.firstChild);
    pick(open || 0);
  }

  // An example in BioLang and JavaScript, which both run on the page: its two
  // panes, JavaScript first, as more readers know it.
  function pairOf(panes) {
    var find = function (id) { return panes.filter(function (p) { return p.id === id; })[0]; };
    return find('javascript') && find('biolang') ? [find('javascript'), find('biolang')] : null;
  }
  // The one that shows first: JavaScript, until the reader picks BioLang.
  function startsWith() { return read('language') === 'biolang' ? 'biolang' : 'javascript'; }

  // Picking a tab changes every example of the page, and is remembered.
  var redraw = null;
  function pairTabs(block, pair, id) {
    pair.forEach(function (p) { p.pane.style.order = ''; });
    // Where the example has no JavaScript, BioLang shows and the other tab says why.
    tabs(block, pair, true, pair[1].id === id || pair[0].none ? 1 : 0, function (picked) {
      if (picked === 'javascript' && pair[0].none) return;
      // The examples above change height: keep this one where it is.
      var top = block.getBoundingClientRect().top;
      write('language', picked);
      if (redraw) redraw(picked);
      window.scrollBy({ top: block.getBoundingClientRect().top - top, behavior: 'instant' });
      var strip = block.querySelector('.code-tab-strip [aria-selected="true"]');
      if (strip) strip.focus({ preventScroll: true });
    });
  }

  // Outside the docs: every pane a tab, as before.
  function ownTabs(block) {
    var panes = panesOf(block);
    var pair = pairOf(panes);
    if (pair && panes.length === 2) pairTabs(block, pair, startsWith());
    else if (panes.length > 1) tabs(block, panes);
  }

  // On the docs: what the page's bar asks for.
  var narrow = window.matchMedia('(max-width: 48rem)');
  function show(block, language, beside) {
    Array.prototype.slice.call(block.children).forEach(function (el) {
      if (el.classList.contains('code-tab-strip') || el.classList.contains('code-tab-missing')) el.remove();
    });
    block.classList.remove('code-tabs-two');
    var panes = panesOf(block);
    if (!panes.length) return;
    var find = function (id) { return panes.filter(function (p) { return p.id === id; })[0] || null; };
    var asked = find(language);
    var first = (asked && !asked.none && asked) || find('biolang') || panes[0];
    var second = beside && beside !== first.id ? find(beside) : null;
    var missing = [language, beside].filter(function (id, i, all) {
      // JavaScript shows first unasked; only a choice of it is worth a note.
      if (id === 'javascript' && read('language') !== 'javascript' && beside !== id) return false;
      return id && id !== 'biolang' && !find(id) && all.indexOf(id) === i;
    });
    var shown = second ? [first, second] : [first];
    // Panes keep their place in the page; their order on screen follows the
    // choice, so each sits under its own label.
    panes.forEach(function (p) {
      p.pane.hidden = shown.indexOf(p) < 0;
      p.pane.style.order = shown.indexOf(p) < 0 ? '' : String(shown.indexOf(p) + 1);
    });

    // The note goes above everything else in the block, the labels or tabs
    // included, and spans both columns.
    function sayMissing() {
      if (!missing.length) return;
      var why = document.createElement('p');
      why.className = 'code-tab-missing';
      var reason = missing.map(function (id) { return block.getAttribute('data-why-no-' + id); }).filter(Boolean)[0];
      why.textContent = 'No ' + missing.map(function (id) { return nameOf(id); }).join(' or ') + ' version of this example'
        + (reason ? ': ' + reason : '.');
      block.insertBefore(why, block.firstChild);
    }
    // Where a block has the two that run on the page, they are its tabs.
    var pair = pairOf(panes);
    if (shown.length === 1 && pair && pair.indexOf(first) >= 0) {
      pairTabs(block, pair, first.id);
      sayMissing();
      return;
    }
    // BioLang alone looks as the page always did.
    if (shown.length === 1 && first.id === 'biolang') { sayMissing(); return; }
    if (shown.length === 2 && narrow.matches) { tabs(block, shown, true); sayMissing(); return; }

    // One pane, or two side by side: each named above it.
    var strip = document.createElement('div');
    strip.className = 'code-tab-strip code-tab-labels';
    shown.forEach(function (p) {
      var label = document.createElement('span');
      label.className = 'code-tab code-tab-active';
      label.textContent = p.name;
      strip.appendChild(label);
    });
    var note = verifiedNote(block);
    if (note) strip.appendChild(note);
    if (shown.length === 2) block.classList.add('code-tabs-two');
    block.insertBefore(strip, block.firstChild);
    sayMissing();
  }

  function bar(blocks) {
    var found = {};
    blocks.forEach(function (block) {
      panesOf(block).forEach(function (p) { if (p.id !== 'biolang') found[p.id] = p.name; });
    });
    var ids = Object.keys(found);
    if (!ids.length) return null;
    var sdks = SDKS.filter(function (id) { return ids.indexOf(id) >= 0; });
    var tools = TOOLS.filter(function (id) { return ids.indexOf(id) >= 0; }).concat(
      ids.filter(function (id) { return SDKS.indexOf(id) < 0 && TOOLS.indexOf(id) < 0; }).sort());
    // JavaScript, which every page opens with, heads the list.
    var js = sdks.indexOf('javascript') >= 0;
    if (js) sdks = sdks.filter(function (id) { return id !== 'javascript'; });
    var option = function (id) { return '<option value="' + id + '">' + found[id] + '</option>'; };
    var options = function (first) {
      return (js ? option('javascript') : '') + first
        + (sdks.length ? '<optgroup label="BioLang in another language">' + sdks.map(option).join('') + '</optgroup>' : '')
        + (tools.length ? '<optgroup label="Other tools">' + tools.map(option).join('') + '</optgroup>' : '');
    };
    var el = document.createElement('div');
    el.className = 'examples-bar not-prose';
    el.innerHTML = '<p class="examples-bar-help">The examples on this page can also be shown in another language, or beside one,'
      + ' where they were run and gave the same answer. Your choice is kept on every page of biolang.dev and learn.biolang.dev.</p>'
      + '<div class="examples-bar-choices"><label>Show the examples in <select id="examples-language">'
      + options('<option value="biolang">BioLang</option>') + '</select></label>'
      + '<label>beside them <select id="examples-beside">' + '<option value="">nothing</option>' + options('<option value="biolang">BioLang</option>') + '</select></label>'
      + '<button type="button" id="examples-reset">Reset</button></div>';
    return el;
  }

  // The Reference pages have a choice of language of their own.
  function reference(blocks) {
    var render = function () { blocks.forEach(function (b) { show(b, startsWith(), ''); }); };
    redraw = render;
    document.querySelectorAll('.ref-langs').forEach(function (el) { el.addEventListener('click', function () { setTimeout(render); }); });
    render();
  }

  function docs(blocks) {
    if (document.querySelector('.ref-langs')) { reference(blocks); return; }
    var el = bar(blocks);
    if (!el) { blocks.forEach(ownTabs); return; }
    var heading = document.querySelector('article h1');
    if (heading) heading.parentNode.insertBefore(el, heading.nextSibling);
    else blocks[0].parentNode.insertBefore(el, blocks[0]);
    var language = el.querySelector('#examples-language'), beside = el.querySelector('#examples-beside');
    var has = function (select, value) { return Array.prototype.some.call(select.options, function (o) { return o.value === value; }); };
    // A language this page has no examples in leaves the choice as it is, for
    // the next page that has.
    // "none" beside is a choice of nothing, as Learn writes it too.
    var wanted = read('language'), alongside = read('beside');
    if (alongside === 'none') alongside = '';
    if (has(language, wanted)) language.value = wanted;
    else if (has(language, 'javascript')) language.value = 'javascript';
    if (has(beside, alongside)) beside.value = alongside;
    function render() { blocks.forEach(function (b) { show(b, language.value, beside.value); }); }
    redraw = function (picked) {
      if (has(language, picked)) language.value = picked;
      if (picked === 'biolang') forgetReference();
      render();
    };
    // The Reference pages keep their own choice too; when the shared one is
    // cleared here, theirs goes with it, or they would stay on the old SDK.
    function forgetReference() { try { localStorage.removeItem('reference-language'); } catch (e) {} }
    language.addEventListener('change', function () {
      if (language.value === 'biolang') forgetReference();
      write('language', language.value);
      render();
    });
    beside.addEventListener('change', function () { write('beside', beside.value || 'none'); render(); });
    // Back to what a first visit shows: JavaScript, with nothing beside it.
    el.querySelector('#examples-reset').addEventListener('click', function () {
      language.value = has(language, 'javascript') ? 'javascript' : 'biolang';
      beside.value = '';
      write('language', '');
      write('beside', 'none');
      forgetReference();
      render();
    });
    if (narrow.addEventListener) narrow.addEventListener('change', render);
    render();
  }

  // Some examples were compared twice, and their BioLang pane is a block of
  // tabs itself. One block is left: the code of the pane's own language stays
  // in it, and a language the outer block lacks becomes a pane of that.
  function flatten(inner) {
    var pane = inner.parentElement.closest('.code-tab-pane');
    var outer = pane && pane.parentElement;
    if (!outer || !outer.classList.contains('code-tabs')) return;
    var own = idOf(pane.getAttribute('data-lang') || '');
    if (!panesOf(inner).some(function (p) { return p.id === own; })) return;
    panesOf(inner).forEach(function (p) {
      if (p.id === own) while (p.pane.firstChild) inner.parentNode.insertBefore(p.pane.firstChild, inner);
      else if (!panesOf(outer).some(function (q) { return q.id === p.id; })) outer.appendChild(p.pane);
    });
    inner.remove();
  }

  function init() {
    document.querySelectorAll('.code-tab-pane .code-tabs').forEach(flatten);
    var blocks = Array.prototype.slice.call(document.querySelectorAll('.code-tabs'));
    // A block inside another block's pane is that pane's content: only the
    // outermost blocks follow the bar.
    var outer = blocks.filter(function (b) { return !b.parentElement.closest('.code-tabs'); });
    if (!outer.length) return;
    if (/\/docs\//.test(location.pathname)) {
      docs(outer);
      blocks.filter(function (b) { return outer.indexOf(b) < 0; }).forEach(ownTabs);
    } else {
      redraw = function () {
        blocks.forEach(function (block) {
          var pair = pairOf(panesOf(block)), strip = block.querySelector(':scope > .code-tab-strip');
          if (!pair || panesOf(block).length !== 2) return;
          if (strip) strip.remove();
          pairTabs(block, pair, startsWith());
        });
      };
      blocks.forEach(ownTabs);
    }
  }

  window.BioLangChoice = { read: read, write: write };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
