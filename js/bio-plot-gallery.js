(function () {
  'use strict';

  var root = document.getElementById('bio-plot-gallery');
  if (!root) return;

  var manifestUrl = root.getAttribute('data-manifest');
  var grid = root.querySelector('[data-plot-grid]');
  var search = root.querySelector('[data-plot-search]');
  var category = root.querySelector('[data-plot-category]');
  var count = root.querySelector('[data-plot-count]');
  var empty = root.querySelector('[data-plot-empty]');
  var modal = document.getElementById('bio-plot-modal');
  var plots = [];
  var lastTrigger = null;

  function create(tag, className, text) {
    var element = document.createElement(tag);
    if (className) element.className = className;
    if (text != null) element.textContent = text;
    return element;
  }

  function copyText(text, button) {
    function showCopied() {
      var original = button.textContent;
      button.textContent = 'Copied';
      setTimeout(function () { button.textContent = original; }, 1400);
    }
    function legacyCopy() {
      var area = document.createElement('textarea');
      area.value = text;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      area.remove();
      showCopied();
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(showCopied).catch(legacyCopy);
    } else {
      legacyCopy();
    }
  }

  function closeModal() {
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    document.body.classList.remove('bio-plot-modal-open');
    if (lastTrigger) lastTrigger.focus();
  }

  function openModal(plot, trigger) {
    lastTrigger = trigger;
    modal.querySelector('[data-modal-title]').textContent = plot.id;
    modal.querySelector('[data-modal-description]').textContent = plot.description;
    var image = modal.querySelector('[data-modal-image]');
    image.src = plot.svg;
    image.alt = plot.id + ' plot preview';
    modal.querySelector('[data-modal-code]').textContent = plot.code;
    var svgDownload = modal.querySelector('[data-download-svg]');
    svgDownload.href = plot.svg;
    svgDownload.download = plot.id + '.svg';
    var pngDownload = modal.querySelector('[data-download-png]');
    pngDownload.href = plot.png;
    pngDownload.download = plot.id + '@2x.png';
    var docsLink = modal.querySelector('[data-docs-link]');
    docsLink.href = '#' + plot.section;
    docsLink.onclick = closeModal;
    modal.querySelector('[data-copy-code]').onclick = function () {
      copyText(plot.code, this);
    };
    modal.hidden = false;
    document.body.classList.add('bio-plot-modal-open');
    modal.querySelector('[data-modal-close]').focus();
  }

  function cardFor(plot) {
    var card = create('article', 'bio-plot-card');
    card.setAttribute('data-category', plot.category);
    card.setAttribute('data-search', (plot.id + ' ' + plot.category + ' ' + plot.description).toLowerCase());

    var preview = create('button', 'bio-plot-preview');
    preview.type = 'button';
    preview.setAttribute('aria-label', 'Open large preview of ' + plot.id);
    preview.style.setProperty('--plot-aspect', String(plot.aspectRatio || 1.3333));
    var image = create('img');
    image.src = plot.svg;
    image.alt = plot.id + ' plot preview';
    image.loading = 'lazy';
    image.decoding = 'async';
    preview.appendChild(image);
    preview.appendChild(create('span', 'bio-plot-preview-hint', 'Preview larger'));
    preview.addEventListener('click', function () { openModal(plot, preview); });
    card.appendChild(preview);

    var body = create('div', 'bio-plot-card-body');
    var heading = create('div', 'bio-plot-card-heading');
    var title = create('a', 'bio-plot-card-title', plot.id);
    title.href = '#' + plot.section;
    heading.appendChild(title);
    heading.appendChild(create('span', 'bio-plot-theme', plot.theme === 'publication' ? 'Publication' : 'Renderer default'));
    body.appendChild(heading);
    body.appendChild(create('p', 'bio-plot-card-description', plot.description));
    var actions = create('div', 'bio-plot-card-actions');
    var copy = create('button', '', 'Copy code');
    copy.type = 'button';
    copy.addEventListener('click', function () { copyText(plot.code, copy); });
    var download = create('a', '', 'SVG');
    download.href = plot.svg;
    download.download = plot.id + '.svg';
    actions.appendChild(copy);
    actions.appendChild(download);
    body.appendChild(actions);
    card.appendChild(body);
    return card;
  }

  function filterPlots() {
    var needle = search.value.trim().toLowerCase();
    var selected = category.value;
    var visible = 0;
    Array.prototype.forEach.call(grid.children, function (card) {
      var matchesText = !needle || card.getAttribute('data-search').indexOf(needle) !== -1;
      var matchesCategory = !selected || card.getAttribute('data-category') === selected;
      card.hidden = !(matchesText && matchesCategory);
      if (!card.hidden) visible += 1;
    });
    count.textContent = visible + (visible === 1 ? ' plot' : ' plots');
    empty.hidden = visible !== 0;
  }

  function render(items) {
    plots = items;
    var categories = Array.from(new Set(plots.map(function (plot) { return plot.category; })));
    categories.forEach(function (name) {
      var option = create('option', '', name);
      option.value = name;
      category.appendChild(option);
    });
    plots.forEach(function (plot) { grid.appendChild(cardFor(plot)); });
    search.addEventListener('input', filterPlots);
    category.addEventListener('change', filterPlots);
    filterPlots();
  }

  root.addEventListener('click', function (event) {
    var clear = event.target.closest('[data-clear-filters]');
    if (!clear) return;
    search.value = '';
    category.value = '';
    filterPlots();
    search.focus();
  });

  modal.querySelector('[data-modal-close]').addEventListener('click', closeModal);
  modal.addEventListener('click', function (event) {
    if (event.target === modal) closeModal();
  });
  document.addEventListener('keydown', function (event) {
    if (modal.hidden) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      closeModal();
      return;
    }
    if (event.key === 'Tab') {
      var focusable = modal.querySelectorAll('button:not([disabled]), a[href]');
      if (!focusable.length) return;
      var first = focusable[0];
      var last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  });

  fetch(manifestUrl)
    .then(function (response) {
      if (!response.ok) throw new Error('HTTP ' + response.status);
      return response.json();
    })
    .then(function (manifest) {
      if (!manifest || manifest.schema !== 1 || !Array.isArray(manifest.plots)) {
        throw new Error('unsupported gallery manifest');
      }
      render(manifest.plots);
    })
    .catch(function (error) {
      root.querySelector('[data-plot-status]').textContent = 'Plot previews could not be loaded: ' + error.message;
    });
})();
