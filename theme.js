/* MacIndex "Cutify" theme switch. Runs in <head> (index.html and engine.html) so the colours are right on first paint.
   The choice is kept in localStorage; the results frames are same-origin, so a 'storage' event updates them live. */
(function () {
  'use strict';
  var KEY = 'macindex.cute', root = document.documentElement;
  function read() { try { return localStorage.getItem(KEY) === '1'; } catch (_) { return false; } }
  function apply(on) {
    if (on) root.setAttribute('data-theme', 'cute'); else root.removeAttribute('data-theme');
    var m = document.querySelector('meta[name="theme-color"]');
    if (m) m.setAttribute('content', on ? '#14090F' : '#0B0D10');
    var b = document.getElementById('cuteToggle');
    if (b) b.setAttribute('aria-checked', String(on));
  }
  apply(read());
  window.addEventListener('storage', function (e) { if (e.key === KEY || e.key === null) apply(read()); });
  document.addEventListener('DOMContentLoaded', function () {
    var b = document.getElementById('cuteToggle');
    apply(read());
    if (!b) return;
    b.addEventListener('click', function () {
      var on = !(root.getAttribute('data-theme') === 'cute');
      try { localStorage.setItem(KEY, on ? '1' : '0'); } catch (_) { /* private mode: still switch for this visit */ }
      apply(on);
      /* storage events only reach OTHER documents, so tell the results frames ourselves */
      var all = document.querySelectorAll('iframe');
      for (var i = 0; i < all.length; i++) {
        try {
          var d = all[i].contentDocument;
          if (!d) continue;
          if (on) d.documentElement.setAttribute('data-theme', 'cute'); else d.documentElement.removeAttribute('data-theme');
          var n = d.querySelectorAll('iframe');
          for (var j = 0; j < n.length; j++) {
            var dd = n[j].contentDocument;
            if (dd) { if (on) dd.documentElement.setAttribute('data-theme', 'cute'); else dd.documentElement.removeAttribute('data-theme'); }
          }
        } catch (_) { /* cross-origin frame: ignore */ }
      }
      document.dispatchEvent(new CustomEvent('mx:cutify', { detail: { on: on } }));
      if (window.mxTrack) { try { window.mxTrack('cutify', { on: on ? 1 : 0 }); } catch (_) { /* ignore */ } }
    });
  });
})();
