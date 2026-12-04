// Site shell for small screens: the More sheet, installing the site as an app,
// and the service worker that lets opened pages be read offline.
(function () {
  'use strict';

  var sheet = document.getElementById('more-sheet');
  var open = document.getElementById('more-open');
  var close = document.getElementById('more-close');
  if (sheet && open && typeof sheet.showModal === 'function') {
    open.addEventListener('click', function () { sheet.showModal(); });
    if (close) close.addEventListener('click', function () { sheet.close(); });
    // A press on the dimmed area outside the sheet closes it.
    sheet.addEventListener('click', function (event) { if (event.target === sheet) sheet.close(); });
    sheet.addEventListener('close', function () { open.focus(); });
  } else if (open) {
    // No <dialog>: the header's menu still reaches every page.
    open.hidden = true;
  }

  var installButton = document.getElementById('install-app');
  var iosHint = document.getElementById('install-ios');
  var done = document.getElementById('install-done');
  var plain = document.getElementById('install-none');
  function show(element) {
    [installButton, iosHint, done, plain].forEach(function (other) { if (other) other.hidden = other !== element; });
  }
  var standalone = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  var ios = /iphone|ipad|ipod/i.test(navigator.userAgent) ||
            (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (standalone) show(done);
  else if (ios) show(iosHint);

  var offer = null;
  window.addEventListener('beforeinstallprompt', function (event) {
    event.preventDefault();
    offer = event;
    show(installButton);
  });
  if (installButton) {
    installButton.addEventListener('click', function () {
      if (!offer) return;
      offer.prompt();
      offer.userChoice.then(function (choice) {
        if (choice && choice.outcome === 'accepted') show(done);
        offer = null;
      });
    });
  }
  window.addEventListener('appinstalled', function () { show(done); });

  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    // The worker stands aside on localhost so development never sees a stale
    // file; `?offline-test` on the page asks it to behave as it does live.
    var test = /[?&]offline-test\b/.test(location.search) ? '?offline-test' : '';
    navigator.serviceWorker.register('/sw.js' + test, { scope: '/' }).catch(function () {});
  }
})();
