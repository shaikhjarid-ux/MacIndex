/* MacIndex background music: quiet, looped, no lyrics. One small "Music" switch under the example searches turns it on/off (remembered).
   bg-normal.mp3 for the default theme, bg-cute.mp3 for Cutify (repo root). Missing file = silence, no errors shown.
   Browsers refuse sound before the visitor has touched the page, so it starts on the first tap, click or key press.
   Switching theme crossfades between the two tracks, and each track resumes where it left off. */
(function () {
  'use strict';
  if (!window.Audio) return;
  var root = document.documentElement, MAXV = 0.6, FADE = 1000;
  var vs = document.getElementById('musicVol'), VOL = 0.22, pct = 37;
  try { var sv = parseInt(localStorage.getItem('macindex.vol'), 10); if (sv >= 0 && sv <= 100) pct = sv; } catch (_) { /* default */ }
  VOL = pct / 100 * MAXV;
  var started = false, tracks = {}, KEY = 'macindex.music', sw = document.getElementById('musicToggle');
  var enabled = false; try { enabled = localStorage.getItem(KEY) === '1'; } catch (_) { /* default off */ }
  function paint() {
    if (sw) sw.setAttribute('aria-checked', String(enabled));
    if (vs) { vs.disabled = !enabled; vs.value = String(pct); vs.style.setProperty('--p', pct + '%'); }
  }
  paint();
  function mk(name) {
    var a = document.createElement('audio');
    a.src = 'bg-' + name + '.mp3'; a.loop = true; a.preload = 'none'; a.volume = 0; a.hidden = true; a.setAttribute('data-t', name);
    document.body.appendChild(a); tracks[name] = a; return a;
  }
  function theme() { return root.getAttribute('data-theme') === 'cute' ? 'cute' : 'normal'; }
  function noop() { /* blocked, or the file is missing: stay silent */ }
  function fade(a, to, done) {
    clearInterval(a._f);
    var from = a.volume, t0 = Date.now();
    a._f = setInterval(function () {
      var k = Math.min(1, (Date.now() - t0) / FADE);
      a.volume = Math.max(0, Math.min(1, from + (to - from) * k));
      if (k >= 1) { clearInterval(a._f); a._f = 0; if (done) done(); }
    }, 40);
  }
  function play(a) { var p = a.play(); if (p && p.catch) p.catch(noop); }
  function sync() {
    if (!started) return;
    if (!enabled) { ['normal', 'cute'].forEach(function (n) { var t = tracks[n]; if (!t.paused) fade(t, 0, function () { if (!enabled) t.pause(); }); }); return; }
    var cur = theme(), other = cur === 'cute' ? 'normal' : 'cute';
    var a = tracks[cur], b = tracks[other];
    if (document.hidden) { a.pause(); b.pause(); return; }
    if (a.paused) { a.preload = 'auto'; play(a); }
    fade(a, VOL);
    if (!b.paused) fade(b, 0, function () { if (theme() !== other) b.pause(); });
  }
  function begin() {
    if (!started) { started = true; mk('normal'); mk('cute'); }
    sync();
  }
  function gesture() { if (!enabled) return; if (!started) begin(); else if (tracks[theme()].paused && !document.hidden) sync(); }
  ['pointerdown', 'keydown', 'touchstart'].forEach(function (n) { document.addEventListener(n, gesture, true); });
  if (vs) vs.addEventListener('input', function () {
    pct = parseInt(vs.value, 10) || 0; VOL = pct / 100 * MAXV; vs.style.setProperty('--p', pct + '%');
    try { localStorage.setItem('macindex.vol', String(pct)); } catch (_) { /* ignore */ }
    var a = tracks[theme()];
    if (a) { clearInterval(a._f); a._f = 0; a.volume = VOL; }
  });
  if (sw) sw.addEventListener('click', function (e) {
    e.stopPropagation();
    enabled = !enabled; paint();
    try { localStorage.setItem(KEY, enabled ? '1' : '0'); } catch (_) { /* ignore */ }
    if (enabled) begin(); else sync(); /* the click itself is the gesture browsers need */
  });
  new MutationObserver(sync).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  document.addEventListener('visibilitychange', sync);
  /* watchdog: if the browser paused the current track for some reason (focus change, a dialog, a call), bring it back */
  setInterval(function () {
    if (!started || !enabled || document.hidden) return;
    var a = tracks[theme()];
    if (a.paused && !a.error) play(a);
    if (!a.paused && a.volume < VOL - 0.01 && !a._f) fade(a, VOL);
  }, 2500);
})();
