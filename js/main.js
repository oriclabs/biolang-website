// BioLang Docs — Component loader, dark mode, mobile menu, sidebar, search

(function () {
  'use strict';

  // ── Component Loader (parallel fetch) ──
  async function loadComponents() {
    var slots = document.querySelectorAll('[data-component]');
    // Fetch all components in parallel
    var promises = [];
    for (var i = 0; i < slots.length; i++) {
      promises.push(fetchComponent(slots[i]));
    }
    await Promise.all(promises);

    // All components injected — reveal the page
    document.body.classList.add('components-loaded');

    highlightActiveNav();
    initMobileMenu();
    initSidebar();
    initDarkMode();
    initSearch();
    initHighlighting();
  }

  async function fetchComponent(slot) {
    var name = slot.dataset.component;
    var base = slot.dataset.basePath || '.';
    var url = base + '/components/' + name + '.html';
    try {
      var resp = await fetch(url);
      if (!resp.ok) {
        console.error('[BioLang] Component fetch failed:', url, resp.status);
        return;
      }
      var html = await resp.text();
      html = html.replace(/\{BASE\}/g, base);
      slot.innerHTML = html;
    } catch (err) {
      console.error('[BioLang] Component error:', url, err);
    }
  }

  function initHighlighting() {
    if (typeof hljs !== 'undefined') {
      if (typeof window.registerBioLang === 'function' && !hljs.getLanguage('biolang')) {
        window.registerBioLang(hljs);
      }
      hljs.highlightAll();
    } else {
      var tries = 0;
      var wait = setInterval(function () {
        if (typeof hljs !== 'undefined') {
          if (typeof window.registerBioLang === 'function' && !hljs.getLanguage('biolang')) {
            window.registerBioLang(hljs);
          }
          hljs.highlightAll();
          clearInterval(wait);
        }
        if (++tries > 20) clearInterval(wait);
      }, 100);
    }
  }

  // ── Active Nav Highlight ──
  function highlightActiveNav() {
    // Find the element with data-active (could be on a data-component div)
    var activeEl = document.querySelector('[data-active]');
    if (!activeEl) return;
    var key = activeEl.dataset.active;
    document.querySelectorAll('#sidebar a[data-nav]').forEach(function (a) {
      if (a.dataset.nav === key) {
        a.classList.add('text-violet-400', 'font-semibold', 'border-l-2', 'border-violet-400');
        a.classList.remove('text-slate-400');
        var section = a.closest('[data-section]');
        if (section) section.open = true;
      }
    });
    document.querySelectorAll('#topnav a[data-nav]').forEach(function (a) {
      if (a.dataset.nav === key || key.startsWith(a.dataset.nav + '/')) {
        a.classList.add('text-violet-400');
        a.classList.remove('text-slate-400');
      }
    });
  }

  // ── Dark Mode ──
  function initDarkMode() {
    var toggle = document.getElementById('dark-toggle');
    if (!toggle) return;
    var html = document.documentElement;
    // The page head has already applied the stored choice or the system setting.
    toggle.addEventListener('click', function () {
      html.classList.toggle('dark');
      try { localStorage.setItem('theme', html.classList.contains('dark') ? 'dark' : 'light'); } catch (e) { /* this visit only */ }
      updateToggleIcon();
    });
    updateToggleIcon();

    function updateToggleIcon() {
      var isDark = html.classList.contains('dark');
      toggle.innerHTML = isDark
        ? '<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z"/></svg>'
        : '<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z"/></svg>';
      var meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.content = isDark ? '#101623' : '#f3f5f4';
      // Swap highlight.js theme
      var hljsLink = document.getElementById('hljs-theme');
      if (hljsLink) {
        // Both themes sit beside each other on this site; keep the page's own path to them.
        // The published link carries ?v=<hash> of one theme, which is not the other's.
        var current = hljsLink.getAttribute('href') || '';
        hljsLink.setAttribute('href', current.replace(/github(?:-dark)?\.min\.css(?:\?[^#]*)?$/, isDark ? 'github-dark.min.css' : 'github.min.css'));
      }
    }
  }

  // ── Mobile Menu ──
  function initMobileMenu() {
    var btn = document.getElementById('mobile-menu-btn');
    var sidebar = document.getElementById('sidebar');
    var overlay = document.getElementById('sidebar-overlay');
    var dropdown = document.getElementById('mobile-nav-dropdown');
    if (!btn) return;

    btn.addEventListener('click', function () {
      if (sidebar) {
        // Docs page with sidebar — toggle the sidebar
        sidebar.classList.toggle('-translate-x-full');
        if (overlay) overlay.classList.toggle('hidden');
      } else if (dropdown) {
        // Standalone page (no sidebar) — toggle the dropdown nav
        dropdown.classList.toggle('hidden');
      }
    });

    if (overlay) {
      overlay.addEventListener('click', function () {
        if (sidebar) sidebar.classList.add('-translate-x-full');
        overlay.classList.add('hidden');
      });
    }

    // Close dropdown when clicking outside
    if (dropdown) {
      document.addEventListener('click', function (e) {
        if (!btn.contains(e.target) && !dropdown.contains(e.target)) {
          dropdown.classList.add('hidden');
        }
      });
    }
  }

  // ── Tools Dropdown ──
  // ── Sidebar Collapse ──
  function initSidebar() {
    document.querySelectorAll('#sidebar details[data-section]').forEach(function (det) {
      var chevron = det.querySelector('summary svg');
      if (!chevron) return;
      function update() {
        chevron.style.transform = det.open ? 'rotate(180deg)' : '';
      }
      det.addEventListener('toggle', update);
      update();
    });
  }

  // ── Client-side Search ──
  //
  // search-index.json (scripts/build-search-index.mjs) lists every page, the
  // anchored sections of each, and every builtin with its summary. It is
  // fetched the first time the box gets focus.
  function initSearch() {
    var input = document.getElementById('search-input');
    var results = document.getElementById('search-results');
    if (!input || !results) return;
    var index = null, loading = null, shown = [], active = -1;
    var KIND = { builtin: 0, page: 1, section: 2 };

    function load() {
      if (!loading) {
        loading = fetch('/search-index.json').then(function (r) {
          if (!r.ok) throw new Error(r.status);
          return r.json();
        }).then(function (entries) {
          index = entries.map(function (e) {
            return { e: e, t: e.t.toLowerCase(), s: (e.s || '').toLowerCase() };
          });
          if (input.value.trim()) render();
        }).catch(function () { loading = null; });
      }
      return loading;
    }

    function rank(item, q, words) {
      var t = item.t;
      if (t === q || t === q.replace(/ /g, '_')) return 0;
      if (t.indexOf(q) === 0) return 1;
      var at = t.indexOf(q);
      if (at > 0 && /[\s_\-.(]/.test(t.charAt(at - 1))) return 2;
      if (at > 0) return 3;
      if (words.every(function (w) { return t.indexOf(w) >= 0; })) return 4;
      if (words.every(function (w) { return t.indexOf(w) >= 0 || item.s.indexOf(w) >= 0; })) return 5;
      return -1;
    }

    function escapeHtml(text) {
      return text.replace(/[&<>"']/g, function (c) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
      });
    }

    function render() {
      var q = input.value.toLowerCase().trim();
      active = -1;
      if (!q) { results.classList.add('hidden'); results.innerHTML = ''; return; }
      if (!index) {
        results.innerHTML = '<div class="px-4 py-3 text-slate-500 text-sm">Loading the search index…</div>';
        results.classList.remove('hidden');
        load();
        return;
      }
      var words = q.split(/\s+/);
      var scored = [];
      for (var i = 0; i < index.length; i++) {
        var r = rank(index[i], q, words);
        if (r >= 0) scored.push({ r: r, k: KIND[index[i].e.k], n: index[i].t.length, e: index[i].e });
      }
      scored.sort(function (a, b) { return a.r - b.r || a.k - b.k || a.n - b.n; });
      shown = scored.slice(0, 10).map(function (x) { return x.e; });
      if (!shown.length) {
        results.innerHTML = '<div class="px-4 py-3 text-slate-500 text-sm">Nothing found for “' + escapeHtml(input.value.trim()) + '”</div>';
      } else {
        results.innerHTML = shown.map(function (m, n) {
          var title = m.k === 'builtin' ? '<code>' + escapeHtml(m.t) + '</code>' : escapeHtml(m.t);
          var where = m.k === 'builtin' ? 'Builtin' + (m.p ? ' · ' + escapeHtml(m.p) : '') : m.k === 'section' ? escapeHtml(m.p || '') : 'Page';
          return '<a href="/' + m.u + '" data-result="' + n + '" class="block px-4 py-2 text-sm text-slate-300 hover:bg-slate-700/50 hover:text-violet-400 transition-colors">'
            + '<span class="block truncate">' + title + '</span>'
            + '<span class="block text-xs text-slate-500 truncate">' + where + (m.s ? ' — ' + escapeHtml(m.s) : '') + '</span></a>';
        }).join('');
      }
      results.classList.remove('hidden');
    }

    function highlight(n) {
      var links = results.querySelectorAll('a[data-result]');
      if (!links.length) return;
      active = (n + links.length) % links.length;
      links.forEach(function (a, i) { a.classList.toggle('bg-slate-700/50', i === active); });
      links[active].scrollIntoView({ block: 'nearest' });
    }

    input.addEventListener('focus', load);
    input.addEventListener('input', render);
    input.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') { e.preventDefault(); highlight(active + 1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); highlight(active - 1); }
      else if (e.key === 'Enter') {
        var target = shown[active >= 0 ? active : 0];
        if (target) { e.preventDefault(); window.location.href = '/' + target.u; }
      } else if (e.key === 'Escape') { results.classList.add('hidden'); input.blur(); }
    });

    document.addEventListener('click', function (e) {
      if (!input.contains(e.target) && !results.contains(e.target)) {
        results.classList.add('hidden');
      }
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === '/' && document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'TEXTAREA') {
        e.preventDefault();
        input.focus();
      }
    });
  }

  // ── Init ──
  // Safety timeout: reveal page even if component loading stalls
  var revealTimeout = setTimeout(function () {
    document.body.classList.add('components-loaded');
  }, 3000);

  // ── Clickable table rows ──
  //
  // Coverage tables mark rows with data-row-href. The row's own link stays the
  // accessible target — keyboard focus, middle-click and "open in new tab" all
  // go through it — and this only widens the hit area for a plain left click.
  // A stretched CSS pseudo-element was tried first and did not cover the row.
  function initRowLinks() {
    document.addEventListener('click', function (event) {
      // Never hijack a click already heading somewhere, or a modified click
      // the reader means to open in a new tab or window.
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
      if (event.target.closest('a, button, input, select, textarea')) return;
      if (window.getSelection && String(window.getSelection()).length > 0) return;

      var row = event.target.closest('tr[data-row-href]');
      if (!row) return;
      window.location.href = row.getAttribute('data-row-href');
    });
  }

  // ── Home hero: take the edited example to the Playground ──
  // The Playground opens code from #code=<base64url>, the form its Share
  // button writes, so the link always holds what is in the editor now.
  var MAX_PLAYGROUND_LINK = 8000;

  function initHeroPlaygroundLink() {
    var link = document.getElementById('hero-playground-link');
    var editors = document.querySelectorAll('[aria-label^="Editable "]');
    if (!link || !editors.length || typeof TextEncoder === 'undefined') return;
    function update() {
      // The one that shows: BioLang's or the JavaScript beside it.
      var editor = Array.prototype.filter.call(editors, function (el) { return el.offsetParent; })[0] || editors[0];
      var language = /JavaScript/.test(editor.getAttribute('aria-label')) ? 'javascript' : 'code';
      var bytes = new TextEncoder().encode(editor.innerText.replace(/\n+$/, ''));
      var binary = '';
      for (var i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
      var encoded = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      var href = 'playground.html#' + language + '=' + encoded;
      // Too long for a link: open the Playground without it rather than fail.
      link.href = href.length > MAX_PLAYGROUND_LINK ? 'playground.html' : href;
    }
    Array.prototype.forEach.call(editors, function (editor) { editor.addEventListener('input', update); });
    // Another tab may show by the time the link is used.
    ['pointerdown', 'focus', 'mouseenter'].forEach(function (when) { link.addEventListener(when, update); });
    update();
  }

  function initAll() {
    initRowLinks();
    initHeroPlaygroundLink();
    loadComponents().finally(function () {
      clearTimeout(revealTimeout);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAll);
  } else {
    initAll();
  }
})();
