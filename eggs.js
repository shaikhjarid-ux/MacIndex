/* MacIndex easter eggs: 10 small ones, all harmless and brief. Finding one shows a toast; the count is kept in localStorage.
   Motion is skipped for people who asked for reduced motion (they still get the toast). No libraries, no inline styles. */
(function () {
  'use strict';
  var KEY = 'macindex.eggs', TOTAL = 10, root = document.documentElement;
  var rm = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  function found() { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (_) { return []; } }
  function save(a) { try { localStorage.setItem(KEY, JSON.stringify(a)); } catch (_) { /* ignore */ } }
  function cute() { return root.getAttribute('data-theme') === 'cute'; }

  function toast(id, title, line) {
    var list = found(), fresh = list.indexOf(id) < 0;
    if (fresh) { list.push(id); save(list); }
    var box = document.getElementById('toasts');
    if (!box) return;
    Array.prototype.forEach.call(box.querySelectorAll('.toast.egg'), function (o) { o.remove(); }); /* one at a time */
    var t = document.createElement('div'); t.className = 'toast egg'; t.setAttribute('role', 'status');
    var em = document.createElement('span'); em.className = 'egg-emoji'; em.textContent = '🥚'; em.setAttribute('aria-hidden', 'true');
    var tx = document.createElement('span'); tx.className = 'egg-text';
    var b = document.createElement('strong');
    b.textContent = 'You found an easter egg! ' + (fresh ? '(' + list.length + '/' + TOTAL + ')' : '(found again)');
    var s1 = document.createElement('span'); s1.className = 'egg-name'; s1.textContent = title;
    tx.appendChild(b); tx.appendChild(s1);
    if (line) { var s2 = document.createElement('span'); s2.className = 'egg-line'; s2.textContent = line; tx.appendChild(s2); }
    if (fresh && list.length === TOTAL) { var s3 = document.createElement('span'); s3.className = 'egg-line'; s3.textContent = 'That’s all ' + TOTAL + '! You absolute legend ♡'; tx.appendChild(s3); }
    t.appendChild(em); t.appendChild(tx); box.appendChild(t);
    requestAnimationFrame(function () { t.classList.add('in'); });
    setTimeout(function () { t.classList.remove('in'); setTimeout(function () { t.remove(); }, 260); }, 4600);
  }

  function flag(cls, ms) { root.classList.add(cls); setTimeout(function () { root.classList.remove(cls); }, ms); }

  function overlay() {
    var c = document.createElement('canvas'); c.className = 'egg-canvas'; c.setAttribute('aria-hidden', 'true');
    c.width = window.innerWidth; c.height = window.innerHeight; document.body.appendChild(c);
    return c;
  }
  function run(ms, step, done) {
    var start = performance.now();
    (function f(t) { var k = (t - start) / ms; if (k >= 1) { done(); return; } step(k, t); requestAnimationFrame(f); })(start);
  }
  function confetti(hearts) {
    if (rm.matches) return;
    var c = overlay(), x = c.getContext('2d'), P = [], i;
    var cols = cute() ? ['#FF6B8B', '#FFB3C2', '#FFE1E8', '#FF9FB5'] : ['#4A90E2', '#7DB0EE', '#FBBF24', '#34D399', '#F87171', '#E4E6EE'];
    for (i = 0; i < 90; i++) P.push({ x: c.width / 2, y: c.height * .42, vx: (Math.random() - .5) * 11, vy: -Math.random() * 11 - 3, s: 4 + Math.random() * 5, r: Math.random() * 6, vr: (Math.random() - .5) * .4, c: cols[i % cols.length] });
    run(2200, function (k) {
      x.clearRect(0, 0, c.width, c.height); x.globalAlpha = k > .7 ? (1 - k) / .3 : 1;
      P.forEach(function (p) {
        p.vy += .28; p.x += p.vx; p.y += p.vy; p.r += p.vr; x.fillStyle = p.c;
        if (hearts) { x.font = (p.s * 3) + 'px sans-serif'; x.fillText('♥', p.x, p.y); }
        else { x.save(); x.translate(p.x, p.y); x.rotate(p.r); x.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); x.restore(); }
      });
    }, function () { c.remove(); });
  }
  function matrix() {
    if (rm.matches) return;
    var c = overlay(), x = c.getContext('2d'), size = 16, cols = Math.ceil(c.width / size), drops = [], i;
    var ch = 'アイウエオカキクケコサシスセソ0123456789';
    for (i = 0; i < cols; i++) drops.push(Math.random() * -30);
    var last = 0;
    run(3200, function (k, t) {
      if (t - last < 45) return; last = t;
      x.fillStyle = 'rgba(0,0,0,.12)'; x.fillRect(0, 0, c.width, c.height);
      x.font = size + 'px monospace';
      for (var j = 0; j < cols; j++) {
        x.fillStyle = cute() ? '#FF9FB5' : '#33ff77';
        x.fillText(ch.charAt(Math.floor(Math.random() * ch.length)), j * size, drops[j] * size);
        if (drops[j] * size > c.height && Math.random() > .96) drops[j] = 0; drops[j]++;
      }
      c.style.opacity = k > .8 ? String((1 - k) / .2) : '1';
    }, function () { c.remove(); });
  }
  function beachball() {
    var d = document.createElement('div'); d.className = 'egg-ball'; d.setAttribute('aria-hidden', 'true');
    var w = document.createElement('span'); w.className = 'egg-wheel';
    var p = document.createElement('span'); p.textContent = 'MacIndex is not responding…';
    d.appendChild(w); d.appendChild(p); document.body.appendChild(d);
    setTimeout(function () { p.textContent = '…just kidding ♡'; }, 1700);
    setTimeout(function () { d.remove(); }, 2700);
  }

  var EGGS = {
    konami: function () { toast('konami', 'The Konami Code', '↑↑↓↓←→←→ B A. A classic never dies.'); flag('egg-rainbow', 4000); confetti(); },
    logo: function () { toast('logo', 'Logo tickler', 'Five pokes and the logo throws a party.'); confetti(); },
    roll: function () { toast('roll', 'Do a barrel roll!', 'Wheeee.'); if (!rm.matches) flag('egg-roll', 1300); },
    askew: function () { toast('askew', 'Askew', 'Is it just us, or is everything slightly tilted?'); if (!rm.matches) flag('egg-askew', 4500); },
    sudo: function () { toast('sudo', 'sudo', 'You are not in the sudoers file. This incident will be reported.'); },
    matrix: function () { toast('matrix', 'Follow the white rabbit', 'There is no spoon. There are only Mac apps.'); matrix(); },
    quit: function () { toast('quit', 'Force Quit', 'The spinning wheel of patience.'); beachball(); },
    answer: function () { toast('answer', '42', 'The answer to life, the universe and everything. The question is still being compiled.'); },
    thanks: function () { toast('thanks', 'Good manners', 'You’re welcome ♡'); confetti(true); },
    mood: function () { toast('mood', 'Mood swings', 'Cutify, un-Cutify, Cutify… make up your mind ♡'); }
  };
  var QUERIES = {
    'do a barrel roll': 'roll', 'barrel roll': 'roll', 'askew': 'askew', 'tilt': 'askew', 'matrix': 'matrix', 'the matrix': 'matrix',
    'force quit': 'quit', 'beachball': 'quit', 'spinning beachball': 'quit', '42': 'answer', 'the answer to life the universe and everything': 'answer',
    'thanks': 'thanks', 'thank you': 'thanks', 'thx': 'thanks', 'konami': 'konami'
  };
  function query(q) {
    var n = String(q || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!n) return;
    var id = QUERIES[n] || (/^sudo( |$)/.test(n) ? 'sudo' : '');
    if (id) EGGS[id]();
  }
  window.mxEgg = { query: query, found: found, total: TOTAL };

  /* Konami code */
  var seq = [38, 38, 40, 40, 37, 39, 37, 39, 66, 65], pos = 0;
  document.addEventListener('keydown', function (e) {
    var t = e.target, typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
    if (typing) { pos = 0; return; }
    pos = (e.keyCode === seq[pos]) ? pos + 1 : (e.keyCode === seq[0] ? 1 : 0);
    if (pos === seq.length) { pos = 0; EGGS.konami(); }
  });
  /* 5 quick clicks on the logo (the first four are swallowed only while on the start page, so the link still works on results) */
  var clicks = [];
  document.addEventListener('click', function (e) {
    var lg = e.target && e.target.closest && e.target.closest('.brand-logo');
    if (!lg || document.body.classList.contains('has-results')) return;
    e.preventDefault();
    var now = Date.now(); clicks = clicks.filter(function (x) { return now - x < 2500; }); clicks.push(now);
    if (clicks.length >= 5) { clicks = []; EGGS.logo(); }
  });
  /* Cutify toggled 5 times within 6 seconds */
  var flips = [];
  document.addEventListener('mx:cutify', function () {
    var now = Date.now(); flips = flips.filter(function (x) { return now - x < 6000; }); flips.push(now);
    if (flips.length >= 5) { flips = []; EGGS.mood(); }
  });
})();
