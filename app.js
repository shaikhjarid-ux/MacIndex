/* ==========================================================================
   MacIndex — app.js
   Vanilla ES2020, no build step. Pure helpers live in lib.js.

     1. State and small helpers
     2. Config: load, merge with local edits, save
     3. URL <-> state
     4. Rendering: header, chips, results frame, status messages
     5. Support Me dialog
     6. Slash commands
     7. Source Manager drawer
     8. Keyboard, events, init
   ========================================================================== */
(() => {
  'use strict';

  const L = window.MacIndexLib;
  const { TABS, TAB_LABEL, lc, clone, slug } = L;
  const STORE_KEY = 'macindex.overrides.v1';
  const PLACEHOLDER = { software: 'Search Mac software…', games: 'Search Mac games…', all: 'Search Mac software and games…' };
  const ENGINE_TIMEOUT_MS = 15000;

  const state = {
    base: null,      // config.json as shipped
    cfg: null,       // base + this browser's saved edits
    tab: 'software',
    all: false,      // search Software and Games together
    q: '',           // the submitted search
    filter: '',      // slug of the active quick refinement, '' for none
    draft: null      // working copy while the Source Manager is open
  };

  const ALL_KEY = 'macindex.all';
  const storedAll = () => { try { return localStorage.getItem(ALL_KEY) === '1'; } catch (_) { return false; } };
  const saveAll = (on) => { try { if (on) localStorage.setItem(ALL_KEY, '1'); else localStorage.removeItem(ALL_KEY); } catch (_) { /* storage blocked: the switch still works for this visit */ } };

  const $ = (sel, root = document) => root.querySelector(sel);
  const other = (tab) => (tab === 'software' ? 'games' : 'software');

  /* Tiny DOM builder. Text always goes in as text nodes, never as HTML. */
  function h(tag, props, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(n.style, v);
      else if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2), v);
      else if (v === true) n.setAttribute(k, '');
      else n.setAttribute(k, v);
    }
    for (const kid of kids.flat()) {
      if (kid == null || kid === false) continue;
      n.append(kid.nodeType ? kid : document.createTextNode(kid));
    }
    return n;
  }

  function toast(msg, type = 'ok') {
    const box = $('#toasts');
    const t = h('div', { class: 'toast ' + type, role: 'status' }, h('span', { class: 'toast-dot' }), h('span', { text: msg }));
    box.append(t);
    requestAnimationFrame(() => t.classList.add('in'));
    setTimeout(() => {
      t.classList.remove('in');
      setTimeout(() => t.remove(), 220);
    }, type === 'err' ? 4500 : 3000);
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (_) {
      const ta = h('textarea', { style: { position: 'fixed', opacity: '0', top: '0' } });
      ta.value = text;
      document.body.append(ta);
      ta.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (_e) { /* ignore */ }
      ta.remove();
      return ok;
    }
  }

  function downloadText(filename, text) {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const a = h('a', { href: url, download: filename });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  /* ------------------------------------------------------------------ 2 */

  function readOverrides() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (_) { return null; }
  }

  async function loadConfig() {
    const res = await fetch('config.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error('config.json returned HTTP ' + res.status);
    state.base = L.normalizeConfig(await res.json());
    const ov = readOverrides();
    state.cfg = L.applyOverrides(state.base, ov);
    /* Edits saved by an older version may carry a "pin". Rewrite them without it. */
    if (ov && typeof ov === 'object' && 'pin' in ov) persist();
  }

  function persist() {
    const ov = L.diffOverrides(state.base, state.cfg);
    try {
      if (ov) localStorage.setItem(STORE_KEY, JSON.stringify(ov));
      else localStorage.removeItem(STORE_KEY);
    } catch (_) {
      toast('Could not save in this browser (storage is blocked).', 'err');
    }
  }

  function exportConfig() {
    downloadText('config.json', JSON.stringify(L.buildExport(state.cfg), null, 2) + '\n');
  }

  function doReset() {
    try { localStorage.removeItem(STORE_KEY); } catch (_) { /* ignore */ }
    state.cfg = clone(state.base);
    if (!activeFilter()) state.filter = '';
    render();
  }

  /* ------------------------------------------------------------------ 3 */

  function readUrl() {
    const p = new URLSearchParams(location.search);
    const tab = lc(p.get('tab'));
    state.tab = TABS.includes(tab) ? tab : 'software';
    state.q = (p.get('q') || '').trim().slice(0, 300);
    /* A search address says for itself whether it was "both categories"; with no search, the saved choice applies. */
    state.all = state.q ? p.get('all') === '1' : storedAll();
    const f = lc(p.get('f'));
    state.filter = filtersFor().some((x) => slug(x.label) === f) ? f : '';
  }

  function writeUrl(mode) {
    const p = new URLSearchParams();
    if (state.tab !== 'software') p.set('tab', state.tab);
    if (state.q) p.set('q', state.q);
    if (state.q && state.all) p.set('all', '1');
    if (state.q && state.filter) p.set('f', state.filter);
    const qs = p.toString();
    const next = location.pathname + (qs ? '?' + qs : '');
    if (next === location.pathname + location.search) return;
    history[mode === 'replace' ? 'replaceState' : 'pushState'](null, '', next);
  }

  /* The quick refinements that apply right now: this tab's, or both tabs' when searching both categories. */
  function filtersFor() {
    if (!state.all) return state.cfg.filters[state.tab];
    const seen = new Set();
    return [...state.cfg.filters.software, ...state.cfg.filters.games].filter((f) => !seen.has(slug(f.label)) && seen.add(slug(f.label)));
  }

  const modeLabel = () => (state.all ? 'All' : TAB_LABEL[state.tab]);
  const phText = () => PLACEHOLDER[state.all ? 'all' : state.tab];

  /* Which Google engines and site list to ask. Both categories: Software's engine first, then Games' engines. */
  function engineCfg() {
    if (!state.all) return { cx: L.cxList(state.cfg.cse[state.tab]), domains: state.cfg.cse[state.tab].domains };
    const cx = [...new Set([...L.cxList(state.cfg.cse.software), ...L.cxList(state.cfg.cse.games)])];
    const domains = [...new Set([...state.cfg.cse.software.domains, ...state.cfg.cse.games.domains])];
    return { cx, domains };
  }

  function activeFilter() {
    return filtersFor().find((f) => slug(f.label) === state.filter) || null;
  }

  function fullQuery() {
    const f = activeFilter();
    return [state.q, f ? f.term : ''].filter(Boolean).join(' ');
  }

  /* One place that changes search state, so URL, input and results can't drift apart. */
  function go(next, mode = 'push') {
    Object.assign(state, next);
    if ('all' in next) saveAll(state.all);
    if (!activeFilter()) state.filter = '';
    if ('q' in next) $('#q').value = state.q;
    writeUrl(mode);
    render();
  }

  /* ---- Recent searches and short names (all kept on this device only) ---- */
  const RECENT_KEY = 'macindex.recent';
  let aliasList = [];
  let aliasMap = new Map();
  function loadRecent() {
    try { const a = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); return Array.isArray(a) ? a.filter((x) => typeof x === 'string' && x).slice(0, 8) : []; } catch (_) { return []; }
  }
  function saveRecent(list) { try { localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 8))); } catch (_) { /* private mode: no history, no problem */ } }
  function addRecent(t) {
    if (!t || L.parseCommand(t)) return;
    saveRecent([t].concat(loadRecent().filter((x) => x.toLowerCase() !== t.toLowerCase())));
  }
  async function loadAliases() {
    try {
      const r = await fetch('aliases.json');
      if (!r.ok) return;
      const j = await r.json();
      aliasList = (Array.isArray(j.aliases) ? j.aliases : []).filter((x) => x && typeof x.a === 'string' && typeof x.n === 'string' && x.a && x.n);
      aliasMap = new Map(aliasList.map((x) => [x.a.toLowerCase(), x.n]));
    } catch (_) { /* optional file */ }
  }

  function suggestBox() {
    const input = $('#q'), box = $('#sug');
    let items = [], active = -1, closeTimer = 0;
    const lc = (x) => x.toLowerCase();
    function compute() {
      const v = input.value.trim(), lv = lc(v), out = [], seen = new Set();
      const push = (text, kind, label) => { const k = lc(text); if (seen.has(k) || k === lv) return; seen.add(k); out.push({ text, kind, label }); };
      if (!v) loadRecent().slice(0, 6).forEach((t) => push(t, 'recent'));
      else if (v.length >= 2) {
        aliasList.filter((x) => lc(x.a).startsWith(lv) || lc(x.n).startsWith(lv)).slice(0, 4).forEach((x) => push(x.n, 'alias', lc(x.a) === lv ? '' : x.a));
        loadRecent().filter((t) => lc(t).includes(lv)).slice(0, 3).forEach((t) => push(t, 'recent'));
      }
      return out.slice(0, 6);
    }
    function close() { box.hidden = true; active = -1; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); }
    function mark(i) {
      active = i;
      box.querySelectorAll('.sug-item').forEach((el, n) => { el.classList.toggle('is-active', n === i); el.setAttribute('aria-selected', String(n === i)); });
      if (i >= 0) input.setAttribute('aria-activedescendant', 'sug' + i); else input.removeAttribute('aria-activedescendant');
    }
    function pick(i) {
      const it = items[i]; if (!it) return;
      close(); input.value = it.text; syncInputUi(); submitQuery(it.text);
    }
    function show() {
      items = compute();
      if (!items.length || document.activeElement !== input) { close(); return; }
      const empty = !input.value.trim();
      box.replaceChildren(...[
        empty ? h('div', { class: 'sug-head' }, h('span', { text: 'Recent' }), h('button', { type: 'button', class: 'sug-clear', onclick: () => { saveRecent([]); close(); } }, 'Clear')) : null,
        ...items.map((it, i) => h('div', { class: 'sug-item', role: 'option', id: 'sug' + i, 'aria-selected': 'false', 'data-i': i },
          h('span', { class: 'sug-ic', 'aria-hidden': 'true', text: it.kind === 'recent' ? '↺' : '↗' }),
          h('span', { class: 'sug-t', text: it.text }),
          it.label ? h('span', { class: 'sug-tag', text: it.label }) : null))
      ].filter(Boolean));
      box.hidden = false; input.setAttribute('aria-expanded', 'true'); active = -1;
    }
    box.addEventListener('mousedown', (e) => e.preventDefault()); /* keep the cursor in the search box */
    box.addEventListener('click', (e) => { const el = e.target.closest('.sug-item'); if (el) pick(Number(el.dataset.i)); });
    input.addEventListener('input', show);
    input.addEventListener('focus', show);
    input.addEventListener('blur', () => { clearTimeout(closeTimer); closeTimer = setTimeout(close, 180); });
    $('#searchForm').addEventListener('submit', close);
    input.addEventListener('keydown', (e) => {
      if (box.hidden) { if (e.key === 'ArrowDown' && !e.altKey) show(); return; }
      if (e.key === 'ArrowDown') { e.preventDefault(); mark((active + 1) % items.length); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); mark(active <= 0 ? items.length - 1 : active - 1); }
      else if (e.key === 'Enter' && active >= 0) { e.preventDefault(); pick(active); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    });
  }

  function submitQuery(q) {
    let t = String(q || '').trim().slice(0, 300);
    const full = aliasMap.get(t.toLowerCase());
    if (full) t = full; /* a short name such as "ps" searches for "Photoshop" */
    if (t) { addRecent(t); if (window.mxTrack) window.mxTrack('search', { search_term: t.slice(0, 100), category: modeLabel() }); }
    go({ q: t });
    if (matchMedia('(pointer: coarse)').matches) $('#q').blur();
  }

  function clearSearch() {
    go({ q: '', filter: '' });
    $('#q').focus();
  }

  function setTab(tab) {
    if (!TABS.includes(tab) || (tab === state.tab && !state.all)) return;
    const next = { tab, filter: '', all: false }; /* picking a category turns "both" off */
    if (state.q) {
      const typed = $('#q').value.trim();
      if (!L.parseCommand(typed)) next.q = typed.slice(0, 300);
    }
    go(next);
  }

  /* ------------------------------------------------------------------ 4 */

  let frameKey = '';
  let frameRid = 0;
  let frameTimer = null;
  let warnedOffList = '';

  /* The small status line under the search bar. Purely a readout of what the page is already doing. */
  function setLine(tone, ...parts) {
    const line = $('#statusLine');
    line.dataset.tone = tone;
    $('#statusLineText').replaceChildren(...parts.flatMap((p, i) => (i ? [h('span', { class: 'sep', text: '·' }), p] : [p])));
  }

  /* Slides the active-tab underline under the selected tab. */
  function placeThumb() {
    const seg = $('#seg');
    const b = seg.querySelector('[aria-pressed="true"]');
    if (!b) return;
    seg.style.setProperty('--thumb-x', b.offsetLeft + 'px');
    seg.style.setProperty('--thumb-w', b.offsetWidth + 'px');
    if (!seg.classList.contains('placed')) requestAnimationFrame(() => seg.classList.add('placed'));
  }

  /* Rotating typewriter placeholder (an overlay on top of the empty input). Runs only while the box is empty, unfocused, the page is visible and
     the visitor hasn't asked for reduced motion; focusing or typing stops it at once and restores the plain
     placeholder. It only ever changes the placeholder, never the value. */
  const MESSAGES = ["BEEP-BOOP!! BZZZZT... WHIRRRR... KCHUNK!", "Hey, get ready to DIEEE", "What are we getting ourselves into today?", "Go on, we're curious.", "Stealing your RAM. HEHE", "WHaT??! THERes SomThiNg U WaNt?!?!", "Stop staring at me", "Dig a little deeper.", "You have bad breath", "Stealing your IP address", "Me... no speak no english a espanol alo ba ba", "Find something cool. Or don't.", "Your storage is crying already", "Hunting for hidden gems and hidden malware (jk)", "Donate to the poor (me)", "% $ @ ! ?", "Boink Boink Boink", "Malware detected!!!!!", "We both know you don't need this.", "You're still here? Search something", "We promise we're more useful than Google Images", "This website is malicious... my nose just grew an inch", "DONATE IM BROKE PLZ!"];
  const TYPE_MS = 35, ERASE_MS = 20, GAP_MS = 350, RESUME_MS = 500;
  const holdMs = (msg) => 1100 + 16 * msg.length;
  const typer = (() => {
    const reduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
    let timer = 0;
    let running = false;
    let last = -1;
    const input = () => $('#q');
    const field = () => $('#qField');
    const text = () => $('#phText');
    const can = () => !reduce.matches && !document.hidden && input().value === '' && document.activeElement !== input();
    function plain() { input().placeholder = phText(); }
    function stop() { running = false; clearTimeout(timer); field().classList.remove('is-typing'); text().textContent = ''; plain(); }
    function later(fn, ms) { timer = setTimeout(() => { if (!running) return; if (!can()) { stop(); return; } fn(); }, ms); }
    /* Show the first n characters; once the text is wider than the box, slide it left so the caret stays visible. */
    function show(msg, n) {
      const t = text();
      t.textContent = msg.slice(0, n);
      const over = t.offsetWidth - field().clientWidth + 14;
      t.style.transform = over > 0 ? 'translateX(' + (-over) + 'px)' : '';
    }
    function next() {
      let i;
      do { i = Math.floor(Math.random() * MESSAGES.length); } while (MESSAGES.length > 1 && i === last);
      last = i;
      const msg = MESSAGES[i];
      let n = 0;
      const type = () => { n++; show(msg, n); if (n < msg.length) later(type, TYPE_MS); else later(erase, holdMs(msg)); };
      const erase = () => { n--; show(msg, Math.max(n, 0)); if (n > 0) later(erase, ERASE_MS); else later(next, GAP_MS); };
      later(type, TYPE_MS);
    }
    function start() {
      stop();
      if (!can()) return;
      running = true;
      field().classList.add('is-typing');
      later(next, 0);
    }
    return {
      start, stop,
      /* After anything that may have changed the box or the tab. Never focuses anything. */
      refresh() { start(); },
      init() {
        const el = input();
        el.addEventListener('focus', stop);
        el.addEventListener('input', () => { if (el.value) stop(); });
        el.addEventListener('keydown', stop);
        el.addEventListener('blur', () => { clearTimeout(timer); timer = setTimeout(start, RESUME_MS); });
        $('#searchForm').addEventListener('submit', stop);
        document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); else start(); });
        if (reduce.addEventListener) reduce.addEventListener('change', start);
        start();
      }
    };
  })();


  /* ------------------------------------------------------------------ PWA: install option + service worker */
  const pwa = (() => {
    const ua = navigator.userAgent || '';
    const touchMac = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
    const iOS = /iPad|iPhone|iPod/.test(ua) || touchMac;
    const android = /Android/.test(ua);
    const edge = /Edg(e|A|iOS)?\//.test(ua);
    const firefox = /Firefox|FxiOS/.test(ua);
    const safari = /Safari/.test(ua) && !/Chrome|Chromium|CriOS|FxiOS|Edg|OPR|Android/.test(ua);
    const mac = /Macintosh/.test(ua) && !iOS;
    const standalone = () => (window.matchMedia && (window.matchMedia('(display-mode: standalone)').matches || window.matchMedia('(display-mode: window-controls-overlay)').matches)) || window.navigator.standalone === true;
    let deferred = null;
    /* Chrome and Edge stop offering the install prompt once the app is installed, so remember it (per browser). */
    const FLAG = 'macindex.installed';
    const installedBefore = () => { try { return localStorage.getItem(FLAG) === '1'; } catch (_) { return false; } };
    const remember = (on) => { try { if (on) localStorage.setItem(FLAG, '1'); else localStorage.removeItem(FLAG); } catch (_) { /* storage blocked */ } };
    const btn = () => $('#btnInstall');
    /* Firefox on a computer cannot install sites as apps, so no button there. */
    const supported = () => !(firefox && !android && !iOS);

    function openHelp() {
      const li = (...k) => h('li', {}, ...k);
      const b = (t) => h('strong', { text: t });
      let where;
      if (iOS) where = li('Find ', b('MacIndex'), ' on your Home Screen.');
      else if (android) where = li('Find ', b('MacIndex'), ' on your home screen or in your app drawer.');
      else if (mac) where = li('Open ', b('MacIndex'), ' from your Dock, Launchpad or the Applications folder (Chrome and Edge keep it in a folder named after the browser).');
      else where = li('Open ', b('MacIndex'), ' from the Start menu or your desktop.');
      return { intro: 'MacIndex is already installed on this device.', steps: [where], note: 'Removed it? Reload this page and the install option comes back.' };
    }
    function help() {
      if (installedBefore() && !deferred) return openHelp();
      const li = (...k) => h('li', {}, ...k);
      const b = (t) => h('strong', { text: t });
      if (iOS) return { intro: 'Add MacIndex to your Home Screen:', steps: [li('Tap the ', b('Share'), ' button (the square with an arrow) in your browser.'), li('Choose ', b('Add to Home Screen'), ', then tap ', b('Add'), '.')], note: firefox ? 'If you do not see it, open MacIndex in Safari and try again.' : '' };
      if (mac && safari) return { intro: 'Add MacIndex to your Dock:', steps: [li('In the menu bar, choose ', b('File → Add to Dock…'), '.'), li('Click ', b('Add'), '.')], note: 'Needs Safari 17 or newer (macOS Sonoma or later).' };
      if (edge) return { intro: 'Install MacIndex as an app:', steps: [li('Open the ', b('… menu'), ' (top right).'), li('Choose ', b('Apps → Install this site as an app'), ', then ', b('Install'), '.')], note: '' };
      if (android) return { intro: 'Install MacIndex on your phone:', steps: [li('Open the browser menu (', b('⋮'), ').'), li('Choose ', b('Install app'), ' or ', b('Add to Home screen'), '.')], note: '' };
      if (firefox) return { intro: '', steps: [], note: 'Firefox on computers cannot install websites as apps. Open MacIndex in Safari, Chrome or Edge to install it.' };
      return { intro: 'Install MacIndex as an app:', steps: [li('Click the install icon at the right end of the address bar, or open the ', b('⋮ menu'), ' and choose ', b('Install MacIndex'), '.'), li('It may be under ', b('Cast, save, and share'), '. Then click ', b('Install'), '.')], note: mac ? 'Safari users: use File → Add to Dock instead.' : '' };
    }
    function showHelp() {
      const d = $('#installModal');
      const hp = help();
      /* replaceChildren turns null into the text "null", so empty parts are left out. */
      $('#installBody').replaceChildren(...[
        hp.intro ? h('p', { class: 'support-intro', text: hp.intro }) : null,
        hp.steps.length ? h('ol', { class: 'install-steps' }, ...hp.steps) : null,
        hp.note ? h('p', { class: 'install-note', text: hp.note }) : null
      ].filter(Boolean));
      if (!d.open) d.showModal();
    }
    function refresh() {
      const el = btn();
      if (!el) return;
      el.hidden = standalone() || !supported();
      el.textContent = installedBefore() && !deferred ? 'MacIndex installed' : 'Install MacIndex';
    }
    async function click() {
      if (deferred) {
        const ev = deferred; deferred = null;
        try { ev.prompt(); const r = await ev.userChoice; if (r && r.outcome === 'accepted') remember(true); } catch (_) { /* dismissed or unsupported: nothing to do */ }
        refresh();
        return;
      }
      showHelp();
    }
    function init() {
      const el = btn();
      if (el) el.addEventListener('click', click);
      window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; remember(false); refresh(); });
      window.addEventListener('appinstalled', () => { deferred = null; remember(true); if (el) el.hidden = true; });
      if (window.matchMedia) { const m = window.matchMedia('(display-mode: standalone)'); if (m.addEventListener) m.addEventListener('change', refresh); }
      refresh();
      /* Static files only; searches are never cached (see sw.js). */
      if ('serviceWorker' in navigator && (location.protocol === 'https:' || /^(localhost|127\.0\.0\.1)$/.test(location.hostname))) {
        const reg = () => navigator.serviceWorker.register('sw.js', { scope: './' }).catch(() => { /* private mode or blocked: the site works the same without it */ });
        if (document.readyState === 'complete') reg(); else window.addEventListener('load', reg, { once: true });
      }
    }
    return { init, help, standalone };
  })();

  function render() {
    const input = $('#q');
    document.body.classList.toggle('is-hero', !state.q);
    document.body.classList.toggle('has-results', !!state.q);

    const seg = $('#seg');
    seg.dataset.active = state.all ? 'all' : state.tab;
    seg.classList.toggle('is-all', state.all);
    seg.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-pressed', String(!state.all && b.dataset.tab === state.tab)));
    $('#allToggle').setAttribute('aria-checked', String(state.all));
    input.placeholder = phText();
    typer.refresh();
    syncInputUi();
    placeThumb();
    if (!state.q) setLine('idle', 'ready');

    renderChips();
    renderSuggest();
    renderResults();

    document.title = state.q
      ? state.q + ' — ' + modeLabel() + ' · MacIndex'
      : 'MacIndex — Mac software & games search';
  }

  function syncInputUi() {
    const has = $('#q').value.length > 0;
    $('#clearBtn').hidden = !has;
    $('#searchForm').classList.toggle('has-text', has);
  }

  /* Quick refinements add words to the Google query. They are not database filters. */
  function renderChips() {
    const list = filtersFor();
    const box = $('#chips');
    box.hidden = !list.length;
    box.replaceChildren(
      h('span', { class: 'chips-label', title: 'These add words to your Google search. They are quick refinements, not filters.', text: 'Add to search' }),
      ...list.map((f) => {
        const on = slug(f.label) === state.filter;
        return h('button', {
          type: 'button', class: 'chip', 'aria-pressed': String(on), title: 'Adds “' + f.term + '” to your search',
          onclick: () => go({ filter: on ? '' : slug(f.label) })
        }, f.label);
      })
    );
  }

  function renderSuggest() {
    let list = [];
    if (!state.q) {
      if (!state.all) list = state.cfg.suggestions[state.tab];
      else { /* a few from each category, alternating */
        const s = state.cfg.suggestions.software, g = state.cfg.suggestions.games;
        for (let i = 0; i < Math.max(s.length, g.length) && list.length < 6; i++) { if (s[i]) list.push(s[i]); if (g[i] && list.length < 6) list.push(g[i]); }
      }
    }
    const box = $('#suggest');
    box.hidden = !list.length;
    box.replaceChildren(...list.map((s) => h('button', { type: 'button', onclick: () => submitQuery(s) }, s)));
  }

  function renderResults() {
    const sec = $('#results');
    if (!state.q) { sec.hidden = true; stopFrame(); return; }
    sec.hidden = false;

    const f = activeFilter();
    $('#resultsTitle').textContent = 'Results for “' + state.q + '”';
    $('#resultsMeta').textContent = modeLabel() + ' · web results from Google' +
      (f ? ' · “' + f.term + '” added to your search' : '');

    const ec = engineCfg();
    const cx = ec.cx.join(','); // main engine first, then any extra engines
    const domains = ec.domains;
    const key = [state.all ? 'all' : state.tab, cx, fullQuery(), domains.join(',')].join('|');
    if (key === frameKey) return;
    startFrame(key, cx, domains);
  }

  function frameEl() { return $('#engineFrame'); }

  function navigateFrame(url) {
    const f = frameEl();
    /* replace() keeps the iframe from adding entries to the browser's back/forward history */
    try { f.contentWindow.location.replace(url); } catch (_) { f.src = url; }
  }

  /* Smallest height that can really be a results list. Anything below this is a measurement taken
     before Google finished laying out, and is ignored instead of collapsing the frame. */
  const MIN_RESULTS_H = 60;
  let frameReady = false;   // true while results are showing

  function validHeight(h) { return Number.isFinite(h) && h >= MIN_RESULTS_H; }
  function applyHeight(h) { frameEl().style.height = Math.min(Math.ceil(h), 30000) + 'px'; }

  function setPending(on) {
    const f = frameEl();
    frameReady = !on;
    f.classList.toggle('is-pending', on);
    f.inert = on;
    if (on) f.style.height = '';
  }

  function stopFrame() {
    frameRid++;
    clearTimeout(frameTimer);
    frameKey = '';
    if (frameEl().getAttribute('data-loaded')) navigateFrame('about:blank');
    frameEl().removeAttribute('data-loaded');
    setPending(true);
    hideStatus();
  }

  function startFrame(key, cx, domains) {
    frameKey = key;
    frameRid++;
    clearTimeout(frameTimer);
    setPending(true);

    if (!cx) {
      if (frameEl().getAttribute('data-loaded')) navigateFrame('about:blank');
      frameEl().removeAttribute('data-loaded');
      showStatus('setup');
      return;
    }
    if (!navigator.onLine) { showStatus('offline'); return; }
    showStatus('loading');
    const rid = String(frameRid);
    frameEl().setAttribute('data-loaded', '1');
    navigateFrame('engine.html?v=' + APP_VERSION + '&cx=' + encodeURIComponent(cx) + '&q=' + encodeURIComponent(fullQuery()) +
      '&rid=' + rid + '&domains=' + encodeURIComponent(domains.join(',')));
    frameTimer = setTimeout(() => onEngine({ source: 'macindex-engine', rid, type: 'error', reason: 'timeout' }), ENGINE_TIMEOUT_MS);
  }

  function onEngine(d) {
    if (!d || d.source !== 'macindex-engine' || d.rid !== String(frameRid)) return;
    switch (d.type) {
      case 'height':
        /* Only resize once results are showing, and never to a sliver: a results list is never this short. */
        if (frameReady && validHeight(d.h)) applyHeight(d.h);
        break;
      case 'results':
        clearTimeout(frameTimer);
        if (!(d.total > 0)) { setPending(true); showStatus('empty'); break; }
        hideStatus();
        setLine('ok', 'done', modeLabel().toLowerCase(), h('span', {}, (d.total || 0) + (d.total === 1 ? ' result' : ' results'), h('span', { class: 'status-long', text: ' on this page' })));
        /* Set the real height first, then reveal. engine.js only sends 'results' once they have a size. */
        if (validHeight(d.h)) applyHeight(d.h);
        setPending(false);
        if (d.off > 0 && warnedOffList !== frameKey) {
          warnedOffList = frameKey;
          console.warn('MacIndex: ' + d.off + ' of ' + d.total + ' results came from sites outside the configured list. ' +
            'The ' + modeLabel() + ' Google engine may be set to search the entire web. See README.');
        }
        break;
      case 'empty':
        clearTimeout(frameTimer);
        setPending(true);
        showStatus('empty');
        break;
      case 'error':
        clearTimeout(frameTimer);
        setPending(true);
        showStatus('error');
        break;
      case 'page':
        $('#results').scrollIntoView({ block: 'start' });
        break;
      case 'key':
        shortcut({ ...d, fromFrame: true });
        break;
      default:
    }
  }

  function hideStatus() { const s = $('#status'); s.hidden = true; s.replaceChildren(); s.className = 'status'; }

  function showStatus(kind) {
    const s = $('#status');
    s.className = 'status';
    s.hidden = false;
    const o = other(state.tab);

    if (kind === 'loading') {
      setLine('busy', 'searching', modeLabel().toLowerCase());
      s.classList.add('is-loading');
      s.replaceChildren(h('span', { class: 'sr-only', text: 'Loading results…' }), h('div', { class: 'skel' }), h('div', { class: 'skel' }), h('div', { class: 'skel' }));
    } else if (kind === 'empty') {
      setLine('warn', 'no results', modeLabel().toLowerCase());
      const f = activeFilter();
      const what = state.all ? 'software or game' : state.tab === 'games' ? 'game' : 'software';
      s.classList.add('is-empty');
      s.replaceChildren(
        h('strong', { text: 'Oh no... nothing found! (╥﹏╥)' }),
        h('p', { class: 'empty-line', text: 'We couldn’t find any ' + what + ' matching your search...' }),
        h('p', { class: 'empty-q', text: '“' + state.q + '”' }),
        h('p', { class: 'empty-line', text: 'Maybe try another keyword? Don’t give up just yet! ♡' }),
        h('p', { class: 'empty-face', 'aria-hidden': 'true', text: '(｡•́︿•̀｡)' }),
        h('div', { class: 'row' },
          f ? h('button', { type: 'button', class: 'btn btn-small', onclick: () => go({ filter: '' }) }, 'Turn off “' + f.label + '”') : null,
          state.all ? null : h('button', { type: 'button', class: 'btn btn-small', onclick: () => setTab(o) }, 'Try in ' + TAB_LABEL[o]))
      );
    } else if (kind === 'offline') {
      setLine('warn', 'offline');
      s.classList.add('is-offline');
      s.replaceChildren(
        h('strong', { text: 'You’re offline' }),
        'MacIndex needs a connection to search. Reconnect and it will pick up right where you left off.',
        h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn btn-small btn-primary', onclick: () => { frameKey = ''; renderResults(); } }, 'Try again'))
      );
    } else if (kind === 'error') {
      setLine('err', 'couldn’t load results');
      s.replaceChildren(
        h('strong', { text: 'Couldn’t load Google results' }),
        'The search engine didn’t respond. An ad or script blocker may be blocking cse.google.com, or the connection dropped.',
        h('div', { class: 'row' },
          h('button', { type: 'button', class: 'btn btn-small btn-primary', onclick: () => { frameKey = ''; renderResults(); } }, 'Try again'))
      );
    } else {
      setLine('warn', 'not set up for ' + modeLabel().toLowerCase());
      s.replaceChildren(
        h('strong', { text: 'Web results aren’t set up for ' + modeLabel() + ' yet' }),
        'This site has no Google search engine ID for this mode.'
      );
    }
  }

  /* ------------------------------------------------------------------ 5 */

  const APP_VERSION = '20261224'; // bump together with the ?v= on the script/style links, so GitHub Pages' cache can't serve mixed versions
  const SUPPORT_LTC = 'ltc1qp8sk8ku69rng7y5sfprs23767vhyksnlzpf98l';
  const SUPPORT_NOW = 'https://nowpayments.io/donation/Dono';

  function openSupport() {
    renderSupport();
    const d = $('#supportModal');
    if (!d.open) d.showModal();
  }

  /* The "Support Me" dialog. (Function names kept so the rest of the app is unchanged.) */
  function renderSupport() {
    const body = $('#supportBody');
    if (!body) return;
    const hint = h('span', { class: 'addr-hint', text: 'Click to copy' });
    const addr = h('button', { type: 'button', class: 'addr-copy', 'aria-label': 'Copy Litecoin address' },
      h('code', { id: 'supportAddr', text: SUPPORT_LTC }), hint);
    addr.addEventListener('click', async () => {
      const ok = await copyText(SUPPORT_LTC);
      hint.textContent = ok ? 'Copied!' : 'Press and hold to copy';
      addr.classList.toggle('is-copied', ok);
      setTimeout(() => { hint.textContent = 'Click to copy'; addr.classList.remove('is-copied'); }, 1800);
      toast(ok ? 'Address copied.' : 'Could not copy automatically. Select the address and copy it.', ok ? 'ok' : 'err');
    });
    body.replaceChildren(
      h('p', { class: 'support-intro', text: 'If you\u2019d like to support my work, you can send a crypto donation using the link or direct address below.' }),
      h('ul', { class: 'support-list' },
        h('li', null, h('strong', { text: 'Donate with any crypto: ' }),
          h('a', { href: SUPPORT_NOW, target: '_blank', rel: 'noopener noreferrer', text: 'Donate via NOWPayments' })),
        h('li', null, h('strong', { text: 'Direct Litecoin (LTC) donation address:' }), addr)
      )
    );
  }

  /* ------------------------------------------------------------------ 6 */

  function runCommand(cmd, args) {
    const input = $('#q');
    input.value = '';
    syncInputUi();

    if (cmd === 'add') return cmdAdd(args);
    if (cmd === 'remove') return cmdRemove(args);
    if (cmd === 'admin') return openAdmin();
    if (cmd === 'export') {
      exportConfig();
      toast('Downloaded config.json. Commit it to GitHub to make your changes permanent.');
      return undefined;
    }
    doReset();
    toast('Local changes cleared. Back to config.json.');
    return undefined;
  }

  function upsertSource(tab, src) {
    const list = state.cfg.sources[tab];
    const i = list.findIndex((s) => lc(s.name) === lc(src.name));
    if (i >= 0) { list[i] = { ...list[i], ...src }; return 'Updated'; }
    list.push(src);
    return 'Added';
  }

  function cmdAdd(args) {
    const p = L.parseAdd(args);
    if (p.error) { toast(p.error, 'err'); return; }
    const verb = upsertSource(p.tab, {
      name: p.name, url: p.url, category: 'Added by you',
      note: p.fallback ? 'Searches this site through Google' : '', login: p.login
    });
    persist();
    toast(verb + ' “' + p.name + '” ' + (verb === 'Added' ? 'to ' : 'in ') + TAB_LABEL[p.tab] + ' direct search' +
      (p.fallback ? ' (Google site search)' : ''));
  }

  function cmdRemove(args) {
    const p = L.parseRemove(args);
    if (p.error) { toast(p.error, 'err'); return; }
    const hit = [];
    for (const t of p.tab ? [p.tab] : TABS) {
      const list = state.cfg.sources[t];
      const i = list.findIndex((s) => lc(s.name) === lc(p.name));
      if (i >= 0) hit.push([t, list.splice(i, 1)[0].name]);
    }
    if (!hit.length) { toast('No source named “' + p.name + '”.', 'err'); return; }
    persist();
    toast('Removed “' + hit[0][1] + '” from ' + hit.map((x) => TAB_LABEL[x[0]]).join(' and '));
  }

  /* ------------------------------------------------------------------ 7 */

  function openAdmin() {
    state.draft = clone(state.cfg);
    for (const t of TABS) { state.draft.cse[t].domainsText = state.draft.cse[t].domains.join('\n'); state.draft.cse[t].extraText = (state.draft.cse[t].extraCx || []).join(', '); }
    renderAdmin();
    const d = $('#adminDrawer');
    if (!d.open) d.showModal();
  }

  function commitDraft() {
    const d = state.draft;
    const fail = (m) => { toast(m, 'err'); return false; };
    const out = { cse: {}, sources: {}, filters: clone(state.cfg.filters), suggestions: clone(state.cfg.suggestions) };

    for (const t of TABS) {
      const seen = new Set();
      out.sources[t] = [];
      for (const s of d.sources[t]) {
        const name = String(s.name || '').trim();
        const url = String(s.url || '').trim();
        if (!name && !url) continue;
        if (!name) return fail(TAB_LABEL[t] + ': a source needs a name.');
        if (!L.sanitizeSource({ name, url })) return fail('“' + name + '” needs an http(s) address containing {query}.');
        if (seen.has(lc(name))) return fail(TAB_LABEL[t] + ': “' + name + '” appears twice.');
        seen.add(lc(name));
        out.sources[t].push({ name, url, category: s.category, note: s.note, login: !!s.login });
      }
      const cx = String(d.cse[t].cx || '').trim();
      if (cx && !L.validCx(cx) && !/^(PASTE|YOUR)/i.test(cx)) return fail(TAB_LABEL[t] + ': that search engine ID doesn’t look right.');
      const extraRaw = String(d.cse[t].extraText || '').split(/[\s,]+/).filter(Boolean);
      const badExtra = extraRaw.find((x) => !L.validCx(x));
      if (badExtra) return fail(TAB_LABEL[t] + ': “' + badExtra + '” isn’t a valid extra search engine ID.');
      const sites = L.parseSiteList(d.cse[t].domainsText);
      if (sites.rejected.length) return fail(TAB_LABEL[t] + ': “' + sites.rejected[0] + '” isn’t a valid site. Use a domain, or a domain with a path.');
      out.cse[t] = { cx, domains: sites.sites, extraCx: extraRaw };
    }

    state.cfg = L.normalizeConfig(out);
    if (!activeFilter()) state.filter = '';
    persist();
    render();
    return true;
  }

  function renderAdmin() {
    const body = $('#adminBody');
    const keep = body.scrollTop;
    body.replaceChildren(converterCard(), ...TABS.map(tabCard));
    body.scrollTop = keep;
  }

  function tabCard(t) {
    const d = state.draft;
    const list = d.sources[t];

    const rows = list.map((s, i) => {
      const name = h('input', { class: 'field', value: s.name, placeholder: 'Name', 'aria-label': 'Source name' });
      name.addEventListener('input', () => { s.name = name.value; });
      const url = h('input', { class: 'field mono', value: s.url, placeholder: 'https://site.com/search?q={query}', 'aria-label': 'Search address', spellcheck: 'false' });
      url.addEventListener('input', () => { s.url = url.value; });
      const cat = h('input', { class: 'field', value: s.category || '', placeholder: 'Category', 'aria-label': 'Category' });
      cat.addEventListener('input', () => { s.category = cat.value; });
      const cb = h('input', { type: 'checkbox', checked: !!s.login });
      cb.addEventListener('change', () => { s.login = cb.checked; });
      const move = (dir) => { const j = i + dir; [list[i], list[j]] = [list[j], list[i]]; renderAdmin(); };
      return h('div', { class: 'src-row' },
        h('div', { class: 'src-row-top' }, name, url),
        h('div', { class: 'src-row-bot' },
          cat,
          h('label', { class: 'check' }, cb, 'Login'),
          h('button', { type: 'button', class: 'mini', title: 'Move up', 'aria-label': 'Move up', disabled: i === 0, onclick: () => move(-1) }, '↑'),
          h('button', { type: 'button', class: 'mini', title: 'Move down', 'aria-label': 'Move down', disabled: i === list.length - 1, onclick: () => move(1) }, '↓'),
          h('button', { type: 'button', class: 'mini del', title: 'Delete', 'aria-label': 'Delete ' + (s.name || 'source'), onclick: () => { list.splice(i, 1); renderAdmin(); } }, '✕')
        )
      );
    });

    const cx = h('input', { class: 'field mono', value: d.cse[t].cx, placeholder: 'Search engine ID (cx)', 'aria-label': TAB_LABEL[t] + ' search engine ID', spellcheck: 'false' });
    cx.addEventListener('input', () => { d.cse[t].cx = cx.value; });
    const extra = t === 'games' ? h('input', { class: 'field mono', value: d.cse[t].extraText || '', placeholder: 'Extra engine IDs, comma separated (optional)', 'aria-label': TAB_LABEL[t] + ' extra search engine IDs', spellcheck: 'false' }) : null;
    if (extra) extra.addEventListener('input', () => { d.cse[t].extraText = extra.value; });
    const ta = h('textarea', { class: 'field mono', 'aria-label': TAB_LABEL[t] + ' Google domains', spellcheck: 'false', rows: '5' });
    ta.value = d.cse[t].domainsText;
    ta.addEventListener('input', () => { d.cse[t].domainsText = ta.value; });
    const copy = h('button', { type: 'button', class: 'btn btn-small', onclick: async () => {
      const ok = await copyText(L.siteListText(L.cleanDomains(ta.value)));
      toast(ok ? 'Site list copied.' : 'Could not copy automatically.', ok ? 'ok' : 'err');
    } }, 'Copy site list');

    return h('section', { class: 'card' },
      h('h3', {}, TAB_LABEL[t] + ' · search directly',
        h('button', { type: 'button', class: 'btn btn-small', onclick: () => { list.push({ name: '', url: '', category: 'Added by you', note: '', login: false }); renderAdmin(); } }, '+ Add')),
      h('div', { class: 'stack' }, rows.length ? rows : h('p', { class: 'hint', text: 'No sources.' })),
      h('h4', { text: 'Google engine' }),
      h('div', { class: 'stack' }, cx, extra, ta, h('div', { class: 'row' }, copy,
        h('span', { class: 'hint', style: { margin: '0' }, text: 'One domain per line. This list must match the engine’s settings in Google.' })))
    );
  }

  function converterCard() {
    const url = h('input', { class: 'field mono', placeholder: 'Paste a URL where you searched for TEST', 'aria-label': 'URL to convert', spellcheck: 'false' });
    const tab = h('select', { class: 'field', 'aria-label': 'Mode', style: { maxWidth: '130px' } },
      TABS.map((t) => h('option', { value: t, text: TAB_LABEL[t], selected: t === state.tab })));
    const name = h('input', { class: 'field', placeholder: 'Name (optional)', 'aria-label': 'Name' });
    const cb = h('input', { type: 'checkbox' });
    const result = h('div', { class: 'conv-result', hidden: true });
    const explain = h('p', { class: 'hint', hidden: true });
    let current = null;

    const addBtn = h('button', { type: 'button', class: 'btn btn-small btn-primary', hidden: true, onclick: () => {
      if (!current) return;
      const t = tab.value;
      const nm = name.value.trim() || L.autoName(current.url);
      const item = { name: nm, url: current.url, category: 'Added by you', note: current.fallback ? 'Searches this site through Google' : '', login: cb.checked };
      const i = state.draft.sources[t].findIndex((s) => lc(s.name) === lc(nm));
      if (i >= 0) state.draft.sources[t][i] = item; else state.draft.sources[t].push(item);
      toast('Added “' + nm + '” to ' + TAB_LABEL[t] + '. Save changes to keep it.');
      renderAdmin();
    } }, 'Add to list');

    const run = () => {
      const c = L.convertTemplate(url.value);
      current = c.error ? null : c;
      result.hidden = false;
      result.classList.toggle('err', !!c.error);
      result.textContent = c.error || c.url;
      explain.hidden = !!c.error;
      explain.textContent = c.error ? '' : c.how;
      addBtn.hidden = !!c.error;
    };
    url.addEventListener('input', run);
    url.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); run(); } });

    return h('section', { class: 'card' },
      h('h3', { text: 'Add from a TEST URL' }),
      h('div', { class: 'stack' },
        url,
        h('div', { class: 'row' }, tab, h('div', { style: { flex: '1', minWidth: '140px' } }, name), h('label', { class: 'check' }, cb, 'Login')),
        result, explain,
        h('div', { class: 'row' }, addBtn)
      ),
      h('p', { class: 'hint' }, 'Search for ', h('code', { text: 'TEST' }), ' on any site and paste the address. ', h('code', { text: 'TEST' }), ' (or a ', h('code', { text: '?q=' }), ' value) becomes ', h('code', { text: '{query}' }), '.')
    );
  }

  /* ------------------------------------------------------------------ 8 */

  const isMac = /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent || '');

  function isTyping(el) {
    return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
  }

  function focusSearch() { const i = $('#q'); i.focus(); i.select(); }

  /* Used for real key events and for keys forwarded from the results frame.
     Returns true when the key was handled. */
  function shortcut(e) {
    const input = $('#q');
    const typing = e.fromFrame ? false : isTyping(document.activeElement);
    const dialogOpen = !!document.querySelector('dialog[open]');
    const plain = !e.metaKey && !e.ctrlKey && !e.altKey;

    if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && String(e.key).toLowerCase() === 'k') {
      if (dialogOpen) return false;
      focusSearch();
      return true;
    }
    if (dialogOpen) return false;

    if (e.key === '/' && plain && !typing) { focusSearch(); return true; }
    if (e.altKey && !e.metaKey && !e.ctrlKey && (e.code === 'Digit1' || e.code === 'Digit2')) {
      setTab(e.code === 'Digit1' ? 'software' : 'games');
      return true;
    }
    if (e.key === 'Escape' && !e.fromFrame && document.activeElement === input) {
      if (input.value || state.q || state.filter) clearSearch(); else input.blur();
      return true;
    }
    return false;
  }

  function bind() {
    const input = $('#q');
    document.querySelectorAll('.kbd-mod').forEach((k) => { k.textContent = isMac ? '⌘K' : 'Ctrl K'; });

    $('#searchForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const v = input.value.trim();
      const cmd = L.parseCommand(v);
      if (cmd) runCommand(cmd.cmd, cmd.args);
      else submitQuery(v);
    });
    input.addEventListener('input', syncInputUi);
    $('#clearBtn').addEventListener('click', clearSearch);
    suggestBox();
    $('#seg').addEventListener('click', (e) => {
      const b = e.target.closest('[data-tab]');
      if (b) setTab(b.dataset.tab); /* deliberately no input.focus(): switching category must not pop the mobile keyboard */
    });
    $('#btnSupport').addEventListener('click', openSupport);
    window.addEventListener('online', () => { const st = $('#status'); if (!st.hidden && st.classList.contains('is-offline')) { frameKey = ''; renderResults(); } });
    /* Suggest / request form (Formspree). The address lives in the form's action attribute. */
    (function feedback() {
      const dlg = $('#fbModal'), form = $('#fbForm'), out = $('#fbMsgOut'), send = $('#fbSend');
      const say = (t, cls) => { out.textContent = t; out.className = 'fb-out' + (cls ? ' ' + cls : ''); };
      $('#btnFeedback').addEventListener('click', () => { say(''); if (!dlg.open) dlg.showModal(); });
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const msg = form.message.value.trim();
        if (!msg) { say('Please write a short message first.', 'is-bad'); form.message.focus(); return; }
        if (form.email.value && !form.email.checkValidity()) { say('That email looks wrong. Fix it or leave it empty.', 'is-bad'); form.email.focus(); return; }
        if (form._gotcha.value) { say('Thank you! Your message was sent. ♡', 'is-ok'); return; }
        const url = form.getAttribute('action') || '';
        if (!/^https:\/\/formspree\.io\/f\/[A-Za-z0-9]+$/.test(url) || /FORM_ID/.test(url)) { say('Sending is not set up yet. Please try again later.', 'is-bad'); return; }
        send.disabled = true; say('Sending…');
        try {
          const r = await fetch(url, { method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify({ type: form.type.value, message: msg, email: form.email.value.trim(), page: location.href.slice(0, 300) }) });
          if (!r.ok) throw new Error(String(r.status));
          form.reset(); say('Thank you! Your message was sent. ♡', 'is-ok');
        } catch (_) { say('Could not send right now. Please try again in a moment.', 'is-bad'); }
        send.disabled = false;
      });
    })();
    $('#btnDmca').addEventListener('click', () => { const d = $('#dmcaModal'); if (!d.open) d.showModal(); });
    /* "Search both categories" switch + its (i) hint */
    const tip = $('#allTip'), info = $('#allInfo');
    let pinned = false; /* tapped open: stays until tapped again, Esc, or a tap elsewhere. Hovering only previews it. */
    const showTip = (on) => { tip.hidden = !on; info.setAttribute('aria-expanded', String(on)); if (!on) pinned = false; };
    $('#allToggle').addEventListener('click', () => go({ all: !state.all }, 'replace'));
    info.addEventListener('click', (e) => { e.stopPropagation(); pinned = !pinned; showTip(pinned); pinned = !tip.hidden && pinned; });
    info.addEventListener('mouseenter', () => { if (tip.hidden) showTip(true); });
    info.addEventListener('mouseleave', () => { if (!pinned) showTip(false); });
    info.addEventListener('blur', () => showTip(false));
    document.addEventListener('click', (e) => { if (!tip.hidden && !e.target.closest('#allRow')) showTip(false); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !tip.hidden) showTip(false); });
    typer.init();
    pwa.init();

    document.addEventListener('click', (e) => {
      if (e.target instanceof HTMLDialogElement && e.target.open) { e.target.close(); return; }
      const c = e.target.closest && e.target.closest('[data-close]');
      if (c) { const dlg = c.closest('dialog'); if (dlg) dlg.close(); }
    });

    $('#btnSave').addEventListener('click', () => {
      if (commitDraft()) { $('#adminDrawer').close(); toast('Saved in this browser. Use /export to make it permanent.'); }
    });
    $('#btnExport').addEventListener('click', () => {
      if (commitDraft()) { exportConfig(); toast('Downloaded config.json. Commit it to GitHub.'); }
    });
    $('#btnResetAll').addEventListener('click', () => {
      if (confirm('Discard all local changes and go back to config.json?')) {
        doReset();
        $('#adminDrawer').close();
        toast('Local changes cleared.');
      }
    });
    $('#importFile').addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!file) return;
      try {
        if (file.size > 300000) throw new Error('that file is too large');
        const obj = JSON.parse(await file.text());
        if (!obj || typeof obj !== 'object' || !obj.sources || typeof obj.sources !== 'object') throw new Error('this isn’t a MacIndex config');
        const report = { rejected: [] };
        const imported = L.normalizeConfig(obj, report);
        state.draft = clone(imported);
        for (const t of TABS) { state.draft.cse[t].domainsText = state.draft.cse[t].domains.join('\n'); state.draft.cse[t].extraText = (state.draft.cse[t].extraCx || []).join(', '); }
        renderAdmin();
        toast('Imported' + (report.rejected.length ? ' (' + report.rejected.length + ' invalid site entries ignored)' : '') + '. Review it, then click Save changes.');
      } catch (err) {
        toast('Import failed: ' + err.message, 'err');
      }
    });

    document.addEventListener('keydown', (e) => { if (shortcut(e)) e.preventDefault(); });

    window.addEventListener('message', (e) => {
      if (e.origin !== location.origin || e.source !== frameEl().contentWindow) return;
      onEngine(e.data);
    });

    window.addEventListener('resize', placeThumb);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(placeThumb);
    window.addEventListener('popstate', () => {
      readUrl();
      input.value = state.q;
      render();
    });
  }

  async function init() {
    try {
      await loadConfig();
    } catch (err) {
      $('#main').replaceChildren(h('div', { class: 'status' },
        h('strong', { text: 'Couldn’t load config.json' }),
        'If you opened index.html straight from disk, serve the folder instead, for example ',
        h('code', { text: 'python3 -m http.server 8080' }), '.'));
      console.error(err);
      return;
    }
    loadAliases();
    bind();
    readUrl();
    $('#q').value = state.q;
    render();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
