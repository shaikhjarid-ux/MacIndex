/* MacIndex background atmosphere. ONE effect is picked at random per page load (never the one used last time,
   never mixed, never switched mid-session). Tiny canvas, no libraries, pointer-events:none (see styles.css),
   ~30fps, paused while the tab is hidden or the results page is showing, one static frame for reduced motion. */
(() => {
  'use strict';
  const cv = document.getElementById('fx');
  if (!cv || !cv.getContext) return;
  const ctx = cv.getContext('2d');
  const EFFECTS = ['dust', 'snow', 'drizzle', 'bits', 'haze'];
  const cute = () => document.documentElement.getAttribute('data-theme') === 'cute';
  const KEY = 'macindex.fx';
  let fx;
  try {
    const prev = localStorage.getItem(KEY);
    const pool = EFFECTS.filter((n) => n !== prev);
    fx = pool[Math.floor(Math.random() * pool.length)];
    localStorage.setItem(KEY, fx);
  } catch (_) { fx = EFFECTS[Math.floor(Math.random() * EFFECTS.length)]; }
  const normalFx = fx;
  fx = cute() ? 'petals' : normalFx;
  cv.dataset.effect = fx;

  const rm = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  const R = Math.random;
  let W = 0, H = 0, dpr = 1, ps = [], raf = 0, last = 0;

  function seed() {
    const per = { dust: 9000, snow: 9000, drizzle: 16000, bits: 12000, haze: 0, petals: 14000 }[fx];
    const n = fx === 'haze' ? 0 : Math.min(70, Math.round((W * H) / per));
    ps = [];
    for (let i = 0; i < n; i++) ps.push({ x: R() * W, y: R() * H, r: .6 + R() * 1.3, vx: (R() - .5) * .3, vy: (R() - .5) * .2, a: .15 + R() * .3, ph: R() * 6.28, l: 8 + R() * 8 });
  }
  function size() {
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    W = window.innerWidth; H = window.innerHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    seed();
  }
  function paint(t) {
    ctx.clearRect(0, 0, W, H);
    if (fx === 'haze') {
      const g = [[.28 + .08 * Math.sin(t / 9000), .3, '74,144,226', .1], [.74 + .08 * Math.cos(t / 11000), .72, '59,130,246', .08]];
      for (const q of g) {
        const gr = ctx.createRadialGradient(q[0] * W, q[1] * H, 0, q[0] * W, q[1] * H, Math.max(W, H) * .5);
        gr.addColorStop(0, 'rgba(' + q[2] + ',' + q[3] + ')'); gr.addColorStop(1, 'rgba(' + q[2] + ',0)');
        ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
      }
      return;
    }
    for (const p of ps) {
      if (fx === 'petals') {
        p.y += .3 + p.r * .25; p.x += Math.sin(t / 1600 + p.ph) * .45;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.ph + t / 2400);
        ctx.fillStyle = 'rgba(255,179,194,' + (p.a + .1) + ')'; ctx.beginPath(); ctx.ellipse(0, 0, p.r * 3.2, p.r * 1.7, 0, 0, 6.28); ctx.fill(); ctx.restore();
        if (p.y > H + 14) { p.y = -12; p.x = R() * W; } if (p.x < -12) p.x = W + 10; if (p.x > W + 12) p.x = -10;
        continue;
      }
      if (fx === 'dust') { p.x += p.vx; p.y += p.vy; ctx.fillStyle = 'rgba(201,205,255,' + p.a + ')'; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.28); ctx.fill(); }
      else if (fx === 'snow') { p.y += .25 + p.r * .22; p.x += Math.sin(t / 1800 + p.ph) * .25; ctx.fillStyle = 'rgba(232,234,240,' + (p.a + .1) + ')'; ctx.beginPath(); ctx.arc(p.x, p.y, p.r * .9, 0, 6.28); ctx.fill(); }
      else if (fx === 'drizzle') { p.y += 3.2 + p.r; p.x += .9; ctx.strokeStyle = 'rgba(125,176,238,' + (p.a * .55) + ')'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.l * .27, p.y - p.l); ctx.stroke(); }
      else { p.y -= .18 + p.r * .08; p.x += Math.sin(t / 2500 + p.ph) * .12; const tw = .5 + .5 * Math.sin(t / 1200 + p.ph); ctx.fillStyle = 'rgba(124,131,255,' + (p.a * tw) + ')'; const s = 1.5 + p.r; ctx.fillRect(Math.round(p.x), Math.round(p.y), s, s); }
      if (p.x < -12) p.x = W + 10; if (p.x > W + 12) p.x = -10; if (p.y > H + 14) p.y = -12; if (p.y < -14) p.y = H + 12;
    }
  }
  const hidden = () => document.hidden || document.body.classList.contains('has-results');
  function loop(t) {
    raf = 0;
    if (rm.matches || hidden()) return;
    if (t - last > 33) { last = t; paint(t); }
    raf = requestAnimationFrame(loop);
  }
  function kick() {
    if (raf) return;
    if (rm.matches) { paint(0); return; }
    if (!hidden()) raf = requestAnimationFrame(loop);
  }
  size();
  /* Cutify on/off: swap the effect live */
  new MutationObserver(() => { const n = cute() ? 'petals' : normalFx; if (n === fx) return; fx = n; cv.dataset.effect = fx; seed(); ctx.clearRect(0, 0, W, H); if (rm.matches || hidden()) paint(0); else kick(); })
    .observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  let rt = 0;
  window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { size(); if (rm.matches || hidden()) paint(0); }, 150); });
  document.addEventListener('visibilitychange', kick);
  if (rm.addEventListener) rm.addEventListener('change', kick);
  /* the results page toggles a body class; watch it so the loop resumes when the visitor returns to the start page */
  new MutationObserver(() => { if (document.body.classList.contains('has-results')) ctx.clearRect(0, 0, W, H); kick(); })
    .observe(document.body, { attributes: true, attributeFilter: ['class'] });
  kick();
})();
