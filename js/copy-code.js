// Copy button for <pre> code blocks
(function () {
  'use strict';
  function addCopyButtons() {
    document.querySelectorAll('pre').forEach(function (pre) {
      // The button goes on the wrapper around `pre`, not inside it, so the
      // block itself carries the mark that it has one.
      if (pre.hasAttribute('data-copy-button')) return;
      pre.setAttribute('data-copy-button', '');

      // A runnable block already has a positioned wrapper holding its Run
      // button. Use that one: a second wrapper in between would separate the
      // block from its Run button and its output.
      var wrapper = pre.parentNode;
      if (wrapper.style.position !== 'relative') {
        wrapper = document.createElement('div');
        wrapper.style.cssText = 'position:relative;overflow:hidden;max-width:100%';
        pre.parentNode.insertBefore(wrapper, pre);
        wrapper.appendChild(pre);
      }

      var btn = document.createElement('button');
      btn.className = 'copy-btn';
      btn.style.cssText = 'position:absolute;top:8px;right:8px;padding:4px 8px;font-size:12px;border-radius:4px;background:rgb(var(--s-700, 51 65 85));color:rgb(var(--t-300, 203 213 225));border:none;cursor:pointer;z-index:10';
      btn.textContent = 'Copy';
      btn.addEventListener('click', function () {
        var code = pre.querySelector('code');
        var text = code ? code.textContent : pre.textContent;
        navigator.clipboard.writeText(text).then(function () {
          btn.textContent = 'Copied!';
          btn.style.color = 'rgb(var(--t-violet-400, 167 139 250))';
          setTimeout(function () { btn.textContent = 'Copy'; btn.style.color = ''; }, 2000);
        });
      });
            wrapper.appendChild(btn);
    });
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(addCopyButtons, 500); });
  } else {
    setTimeout(addCopyButtons, 500);
  }
})();
