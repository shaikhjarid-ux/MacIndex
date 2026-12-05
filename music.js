/* MacIndex background music. No controls, nothing shown: it just plays, quietly, on a loop (no lyrics).
   bg-normal and bg-cute (in the repo root) (.mp4, .m4a or .mp3 all work; audio-only files are best). Missing file = silence, no errors shown.
   Browsers refuse sound before the visitor has touched the page, so it starts on the first tap, click or key press. */
(function () {
  'use strict';
  if (!window.Audio) return;
  var root = document.documentElement, VOL = 0.12, a = new Audio(), started = false, missing = {}, EXT = ['mp4', 'm4a', 'mp3'], tries = 0;
  a.loop = true; a.preload = 'none'; a.volume = VOL;
  function theme() { return root.getAttribute('data-theme') === 'cute' ? 'cute' : 'normal'; }
  function play() {
    var t = theme();
    if (missing[t]) { a.pause(); return; }
    if (a.getAttribute('data-t') !== t) { tries = 0; a.src = 'bg-' + t + '.' + EXT[0]; a.setAttribute('data-t', t); }
    var p = a.play(); if (p && p.catch) p.catch(function () { /* blocked or file missing: stay silent */ });
  }
  a.addEventListener('error', function () {
    var t = a.getAttribute('data-t');
    if (++tries < EXT.length) { a.src = 'bg-' + t + '.' + EXT[tries]; var p = a.play(); if (p && p.catch) p.catch(function () { /* ignore */ }); }
    else missing[t] = true;
  });
  function start() {
    if (started) return; started = true;
    ['pointerdown', 'keydown', 'touchstart'].forEach(function (n) { document.removeEventListener(n, start, true); });
    play();
  }
  ['pointerdown', 'keydown', 'touchstart'].forEach(function (n) { document.addEventListener(n, start, true); });
  new MutationObserver(function () { if (started) play(); }).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  document.addEventListener('visibilitychange', function () { if (!started) return; if (document.hidden) a.pause(); else play(); });
})();
