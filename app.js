/* ==========================================================================
   MacIndex — app.js
   Vanilla ES2020, no build step.

   Sections
     1. Constants, state, tiny helpers
     2. Config load / merge / persist (config.json + localStorage overrides)
     3. URL helpers (TEST -> {query} converter, auto-naming)
     4. URL query sync
     5. Rendering (chips, direct search bar, sources modal)
     6. Google CSE loader (swaps between the two engine IDs)
     7. Secret slash-command engine
     8. Admin (Source Manager) drawer
     9. Keyboard shortcuts + event wiring + init
   ========================================================================== */
(() => {
  'use strict';

  /* ------------------------------------------------------------------ 1 */
  const STORE_KEY = 'macindex.overrides.v1';
  const TABS = ['software', 'games'];
  const TAB_LABEL = { software: 'Software', games: 'Games' };
  const PLACEHOLDER = { software: 'Search Mac software…', games: 'Search Mac games…' };
  const CSE_GNAME = 'macindex';
  /* Query-string keys auto-detected by the /add URL converter. */
  const QUERY_PARAMS = ['q', 's', 'query', 'keywords', 'keyword', 'story', 'nm', 'search', 'term', 'text'];
  const CMD_RE = /^\/(add|remove|admin|export|reset)(\s|$)/i;
  const AVATAR_COLORS = ['#3B82F6', '#8B5CF6', '#EC4899', '#F59E0B', '#10B981', '#06B6D4', '#EF4444', '#6366F1'];

  const state = {
    base: null,      // config.json exactly as shipped
    cfg: null,       // effective config (base + localStorage overrides)
    tab: 'software',
    q: '',
    filter: 0,       // index into filters[tab]
    peek: false,     // show direct bar in hero state (after /add)
    draft: null      // working copy inside the admin drawer
  };

  const $ = (sel, root = document) => root.querySelector(sel);
  const lc = (s) => String(s || '').trim().toLowerCase();
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const slug = (s) => lc(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

  /* Tiny DOM builder. Text always goes in as text nodes (no innerHTML). */
  function h(tag, props = {}, ...kids) {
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
    if (!box) return;
    const t = h('div', { class: 'toast ' + type, role: 'status' }, h('span', { class: 'toast-dot' }), h('span', { text: msg }));
    box.append(t);
    requestAnimationFrame(() => t.classList.add('in'));
    setTimeout(() => {
      t.classList.remove('in');
      setTimeout(() => t.remove(), 260);
    }, type === 'err' ? 4200 : 3000);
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
      try { ok = document.execCommand('copy'); } catch (_) { /* ignore */ }
      ta.remove();
      return ok;
    }
  }

  function downloadText(filename, text, type = 'application/json') {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = h('a', { href: url, download: filename });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  /* ------------------------------------------------------------------ 2 */
  function normalizeSource(s) {
    return { name: String(s.name || '').trim(), url: String(s.url || '').trim(), login: !!s.login };
  }

  function normalizeConfig(c) {
    c.pin = String(c.pin || '1234');
    c.cse = c.cse || {};
    c.sources = c.sources || {};
    c.filters = c.filters || {};
    c.suggestions = c.suggestions || {};
    for (const t of TABS) {
      const e = c.cse[t] || {};
      c.cse[t] = { cx: String(e.cx || ''), domains: Array.isArray(e.domains) ? e.domains.map(String) : [] };
      c.sources[t] = (c.sources[t] || []).map(normalizeSource);
      c.filters[t] = (c.filters[t] && c.filters[t].length ? c.filters[t] : [{ label: 'All', term: '' }])
        .map((f) => ({ label: String(f.label), term: String(f.term || '') }));
      c.suggestions[t] = (c.suggestions[t] || []).map(String);
    }
    return c;
  }

  function readOverrides() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (_) { return null; }
  }

  /* base + overrides. Items that exist only in the shipped config.json (and
     were not deliberately removed) are appended, so new defaults you commit
     later still show up on browsers that already have local edits. */
  function buildCfg(base, ov) {
    const cfg = clone(base);
    if (!ov) return cfg;
    if (ov.pin) cfg.pin = String(ov.pin);
    for (const t of TABS) {
      if (ov.cse && ov.cse[t]) cfg.cse[t] = { ...cfg.cse[t], ...ov.cse[t] };
      const list = ov.sources && ov.sources[t];
      if (Array.isArray(list)) {
        const removed = new Set(((ov.removed && ov.removed[t]) || []).map(lc));
        const have = new Set(list.map((s) => lc(s.name)));
        const extra = base.sources[t].filter((s) => !have.has(lc(s.name)) && !removed.has(lc(s.name)));
        cfg.sources[t] = [...list.map(normalizeSource), ...clone(extra)];
      }
    }
    return cfg;
  }

  async function loadConfig() {
    const res = await fetch('config.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error('config.json returned HTTP ' + res.status);
    state.base = normalizeConfig(await res.json());
    state.cfg = buildCfg(state.base, readOverrides());
    normalizeConfig(state.cfg);
  }

  /* Save only what differs from config.json. */
  function persist() {
    const { base, cfg } = state;
    const ov = {};
    if (cfg.pin !== base.pin) ov.pin = cfg.pin;
    const cse = {};
    const sources = {};
    const removed = {};
    for (const t of TABS) {
      if (JSON.stringify(cfg.cse[t]) !== JSON.stringify(base.cse[t])) cse[t] = cfg.cse[t];
      if (JSON.stringify(cfg.sources[t]) !== JSON.stringify(base.sources[t])) {
        sources[t] = cfg.sources[t];
        removed[t] = base.sources[t].map((s) => s.name).filter((n) => !cfg.sources[t].some((s) => lc(s.name) === lc(n)));
      }
    }
    if (Object.keys(cse).length) ov.cse = cse;
    if (Object.keys(sources).length) { ov.sources = sources; ov.removed = removed; }
    try {
      if (Object.keys(ov).length) localStorage.setItem(STORE_KEY, JSON.stringify(ov));
      else localStorage.removeItem(STORE_KEY);
    } catch (_) {
      toast('Could not save to this browser (storage blocked).', 'err');
    }
  }

  function buildExport(cfg) {
    return {
      _readme: state.base._readme,
      pin: cfg.pin,
      cse: cfg.cse,
      filters: cfg.filters,
      suggestions: cfg.suggestions,
      sources: cfg.sources
    };
  }

  function exportConfig(cfg = state.cfg) {
    downloadText('config.json', JSON.stringify(buildExport(cfg), null, 2) + '\n');
  }

  function doReset() {
    try { localStorage.removeItem(STORE_KEY); } catch (_) { /* ignore */ }
    state.cfg = buildCfg(state.base, null);
    if (state.filter >= state.cfg.filters[state.tab].length) state.filter = 0;
    render();
    renderSourcesModal();
  }

  /* ------------------------------------------------------------------ 3 */
  const buildUrl = (tpl, q) => tpl.split('{query}').join(encodeURIComponent(q));

  function hostOf(url) {
    try { return new URL(url.split('{query}').join('x')).hostname.replace(/^www\./, ''); } catch (_) { return ''; }
  }

  /* example.com -> "Example", my-site.co.uk -> "My Site" */
  function autoName(url) {
    const host = hostOf(url);
    if (!host) return 'Source';
    const labels = host.split('.');
    let core = labels[0];
    if (labels.length >= 3 && labels[labels.length - 1].length === 2 && labels[labels.length - 2].length <= 3) {
      core = labels[labels.length - 3];
    } else if (labels.length >= 2) {
      core = labels[labels.length - 2];
    }
    return core.split(/[-_]+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ') || 'Source';
  }

  /* Turns a pasted "I searched for TEST" URL into a {query} template.
       1. already has {query}             -> kept
       2. contains TEST (any case)        -> every TEST becomes {query}
       3. has ?q= ?s= ?query= … param     -> that value becomes {query}
       4. nothing recognisable            -> falls back to a site: web search
     Only the part after the host is touched, so "latest.com" stays intact. */
  function convertTemplate(input) {
    let raw = String(input || '').trim();
    if (!raw) return { error: 'Paste a URL first.' };
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) raw = 'https://' + raw;
    if (!/^https?:\/\//i.test(raw)) return { error: 'Only http(s) URLs are allowed.' };
    const m = raw.match(/^(https?:\/\/[^/?#]+)([\s\S]*)$/i);
    if (!m) return { error: 'That does not look like a valid URL.' };
    const head = m[1];
    const tail = m[2];
    let out = null;
    let how = '';

    if (/\{query\}/i.test(tail)) {
      out = head + tail.replace(/\{query\}/gi, '{query}');
      how = 'Already contains {query}.';
    } else {
      const testRe = /(?<![A-Za-z0-9])test(?![A-Za-z0-9])/gi;
      const viaTest = tail.replace(testRe, '{query}');
      if (viaTest !== tail) {
        out = head + viaTest;
        how = 'Replaced TEST with {query}.';
      } else {
        const paramRe = new RegExp('([?&](?:' + QUERY_PARAMS.join('|') + ')=)[^&#]*', 'i');
        const mm = tail.match(paramRe);
        if (mm) {
          out = head + tail.replace(paramRe, '$1{query}');
          how = 'Replaced the ' + mm[1].slice(1, -1) + '= value with {query}.';
        }
      }
    }

    if (!out) {
      const host = new URL(head).hostname.replace(/^www\./, '');
      out = 'https://www.google.com/search?q=site%3A' + encodeURIComponent(host) + '+{query}';
      how = 'No TEST or search parameter found, so it uses a site: web search instead. For true on-site search, search for TEST on the site and paste that URL.';
      return { url: out, how, fallback: true, host };
    }

    try { new URL(out.split('{query}').join('x')); } catch (_) { return { error: 'The resulting URL is not valid.' }; }
    return { url: out, how, fallback: false, host: new URL(head).hostname.replace(/^www\./, '') };
  }

  /* ------------------------------------------------------------------ 4 */
  function readUrl() {
    const p = new URLSearchParams(location.search);
    const tab = lc(p.get('tab'));
    state.tab = TABS.includes(tab) ? tab : 'software';
    state.q = (p.get('q') || '').trim().slice(0, 300);
    const f = lc(p.get('f'));
    const idx = state.cfg.filters[state.tab].findIndex((x) => slug(x.label) === f);
    state.filter = idx > 0 ? idx : 0;
  }

  function writeUrl(mode = 'push') {
    const p = new URLSearchParams();
    if (state.tab !== 'software') p.set('tab', state.tab);
    if (state.q) p.set('q', state.q);
    const f = state.cfg.filters[state.tab][state.filter];
    if (state.filter > 0 && f) p.set('f', slug(f.label));
    const qs = p.toString();
    const next = location.pathname + (qs ? '?' + qs : '');
    if (next === location.pathname + location.search) return;
    history[mode === 'replace' ? 'replaceState' : 'pushState'](null, '', next);
  }

  const activeFilterTerm = () => (state.cfg.filters[state.tab][state.filter] || {}).term || '';
  const fullQuery = () => [state.q, activeFilterTerm()].filter(Boolean).join(' ').trim();

  /* ------------------------------------------------------------------ 5 */
  function render({ runCse = true } = {}) {
    const input = $('#q');
    document.body.classList.toggle('is-hero', !state.q);
    document.body.classList.toggle('has-results', !!state.q);

    const seg = $('#seg');
    seg.dataset.active = state.tab;
    seg.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === state.tab)));
    input.placeholder = PLACEHOLDER[state.tab];
    if (document.activeElement !== input || input.value !== state.q) {
      if (!CMD_RE.test(input.value)) input.value = state.q;
    }
    syncInputUi();

    renderChips();
    renderSuggest();
    renderDirect();

    document.title = state.q
      ? state.q + ' — ' + TAB_LABEL[state.tab] + ' · MacIndex'
      : 'MacIndex — Mac software & games search';

    if (runCse) runCseSearch();
  }

  function syncInputUi() {
    const has = $('#q').value.length > 0;
    $('#clearBtn').hidden = !has;
    $('#searchForm').classList.toggle('has-text', has);
  }

  function renderChips() {
    const list = state.cfg.filters[state.tab] || [];
    $('#chips').replaceChildren(...list.map((f, i) =>
      h('button', {
        type: 'button',
        class: 'chip' + (i === state.filter ? ' is-active' : ''),
        'aria-pressed': String(i === state.filter),
        onclick: () => {
          state.filter = i;
          writeUrl('push');
          renderChips();
          if (state.q) runCseSearch();
        }
      }, f.label)
    ));
  }

  function renderSuggest() {
    const box = $('#suggest');
    const list = state.q ? [] : (state.cfg.suggestions[state.tab] || []);
    box.hidden = !list.length;
    box.replaceChildren(...list.map((s) =>
      h('button', { type: 'button', onclick: () => submitQuery(s) }, s)
    ));
  }

  function avatarColor(name) {
    let n = 0;
    for (const ch of name) n = (n * 31 + ch.charCodeAt(0)) >>> 0;
    return AVATAR_COLORS[n % AVATAR_COLORS.length];
  }

  function openAll() {
    if (!state.q) { toast('Type a search first.', 'err'); $('#q').focus(); return; }
    let blocked = 0;
    for (const s of state.cfg.sources[state.tab]) {
      const w = window.open(buildUrl(s.url, state.q), '_blank');
      if (w) { try { w.opener = null; } catch (_) { /* ignore */ } } else blocked++;
    }
    if (blocked) toast('Your browser blocked ' + blocked + ' tab(s). Allow popups for this site, then try again.', 'err');
  }

  function renderDirect() {
    const bar = $('#directBar');
    const list = state.cfg.sources[state.tab] || [];
    const show = (state.q || state.peek) && list.length > 0;
    bar.hidden = !show;
    if (!show) { bar.replaceChildren(); return; }

    const q = state.q;
    const sub = q
      ? h('p', {}, 'Open each site’s own search for ', h('em', { text: '“' + q + '”' }), ' in a new tab.')
      : h('p', { text: 'Type a search to use these.' });

    const head = h('div', { class: 'direct-head' },
      h('div', {}, h('h2', { text: 'Direct Search' }), sub),
      h('button', {
        type: 'button', class: 'btn btn-primary tip', id: 'openAll',
        'data-tip': 'Opens every source below in new tabs. Your browser may ask you to allow popups for this site.',
        onclick: openAll
      }, 'Open all', h('span', { class: 'count', text: String(list.length) }))
    );

    const pills = h('div', { class: 'pills' }, list.map((s) =>
      h('a', {
        class: 'pill-src',
        href: q ? buildUrl(s.url, q) : '#',
        target: '_blank',
        rel: 'noopener noreferrer',
        title: s.url.split('{query}').join('…'),
        onclick: (e) => {
          if (!state.q) { e.preventDefault(); toast('Type a search first.', 'err'); $('#q').focus(); }
        }
      },
        h('span', { class: 'pill-avatar', style: { background: avatarColor(s.name) }, 'aria-hidden': 'true', text: (s.name[0] || '?').toUpperCase() }),
        h('span', { class: 'pill-text' }, h('span', { class: 'pill-name', text: s.name }), h('span', { class: 'pill-host', text: hostOf(s.url) })),
        h('span', { class: 'badge ' + (s.login ? 'badge-login' : 'badge-direct'), text: s.login ? 'Login' : 'Direct' })
      )
    ));

    bar.replaceChildren(head, pills);
  }

  function renderSourcesModal() {
    const body = $('#sourcesBody');
    if (!body || !state.cfg) return;
    const sections = TABS.map((t) => {
      const domains = state.cfg.cse[t].domains;
      const copyBtn = h('button', { type: 'button', class: 'btn btn-small', onclick: async () => {
        const ok = await copyText(domains.map((d) => d + '/*').join('\n'));
        copyBtn.textContent = ok ? 'Copied ✓' : 'Copy failed';
        toast(ok ? TAB_LABEL[t] + ' site list copied. Paste it into Google CSE.' : 'Could not copy automatically.', ok ? 'ok' : 'err');
        setTimeout(() => { copyBtn.textContent = 'Copy Site List for Google CSE'; }, 1800);
      } }, 'Copy Site List for Google CSE');

      return h('section', { class: 'src-section' },
        h('div', { class: 'src-section-head' }, h('h3', { text: TAB_LABEL[t] }), copyBtn),
        h('div', { class: 'src-group-title', text: 'Web results (Google Programmable Search)' }),
        h('div', { class: 'dom-list' }, domains.map((d) => h('span', { class: 'dom', text: d }))),
        h('div', { class: 'src-group-title', text: 'Direct search links' }),
        h('ul', { class: 'src-list' }, state.cfg.sources[t].map((s) =>
          h('li', {},
            h('span', { text: s.name }),
            h('span', { class: 'row' },
              h('span', { class: 'mono', text: hostOf(s.url) }),
              h('span', { class: 'badge ' + (s.login ? 'badge-login' : 'badge-direct'), text: s.login ? 'Login' : 'Direct' })
            )
          )
        ))
      );
    });

    body.replaceChildren(
      h('p', { class: 'note' },
        'MacIndex combines two things: Google Programmable Search over the domains below, and one-click links that open each site’s own search in a new tab. ',
        'The “Copy Site List” buttons give you the exact lines to paste into the “Sites to search” box when you create each search engine at ',
        h('a', { href: 'https://programmablesearchengine.google.com/', target: '_blank', rel: 'noopener noreferrer', text: 'programmablesearchengine.google.com' }),
        '.'),
      ...sections
    );
  }

  /* ------------------------------------------------------------------ 6 */
  let cseCurrentCx = null;
  let cseLoading = null;
  let cseToken = 0;
  let cseObserver = null;

  const cseBox = () => $('#cse-results');

  function cseCx(tab) {
    const cx = (state.cfg.cse[tab].cx || '').trim();
    return !cx || /^(PASTE|YOUR)/i.test(cx) ? '' : cx;
  }

  function resetCse() {
    const s = $('#cse-script');
    if (s) s.remove();
    cseBox().replaceChildren();
    try { if (window.google && window.google.search) delete window.google.search.cse; } catch (_) { /* ignore */ }
    try { delete window.__gcse; } catch (_) { window.__gcse = undefined; }
    cseCurrentCx = null;
  }

  function loadCse(cx) {
    if (cseCurrentCx === cx && window.google && window.google.search && window.google.search.cse) return Promise.resolve();
    if (cseLoading && cseLoading.cx === cx) return cseLoading.promise;
    if (cseCurrentCx && cseCurrentCx !== cx) resetCse();

    const promise = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('timeout')), 10000);
      window.__gcse = {
        parsetags: 'explicit',
        callback: () => {
          try {
            window.google.search.cse.element.render({
              div: 'cse-results',
              tag: 'searchresults-only',
              gname: CSE_GNAME,
              attributes: {
                linkTarget: '_blank',
                enableHistory: false,
                noResultsString: 'No web results on the indexed sites. Try the Direct Search links above.'
              }
            });
            clearTimeout(timer);
            cseCurrentCx = cx;
            resolve();
          } catch (e) { clearTimeout(timer); reject(e); }
        }
      };
      const s = h('script', { id: 'cse-script', async: true, src: 'https://cse.google.com/cse.js?cx=' + encodeURIComponent(cx) });
      s.onerror = () => { clearTimeout(timer); reject(new Error('script blocked')); };
      document.head.append(s);
    });
    cseLoading = { cx, promise };
    promise.then(() => {}, () => {}).then(() => { if (cseLoading && cseLoading.promise === promise) cseLoading = null; });
    return promise;
  }

  function setCseLoading(on) {
    const el = $('#cseLoading');
    if (cseObserver) cseObserver.disconnect();
    el.hidden = !on;
    if (!on) return;
    const box = cseBox();
    cseObserver = new MutationObserver(() => {
      if (box.querySelector('.gsc-result, .gs-no-results-result')) { el.hidden = true; cseObserver.disconnect(); }
    });
    cseObserver.observe(box, { childList: true, subtree: true });
    setTimeout(() => { el.hidden = true; }, 7000);
  }

  function showCseMessage(title, text) {
    const card = $('#cseSetup');
    card.replaceChildren(h('strong', { text: title }), text);
    card.hidden = false;
  }

  async function runCseSearch() {
    const wrap = $('#cseWrap');
    if (!state.q) { wrap.hidden = true; return; }
    wrap.hidden = false;
    $('#cseScope').textContent = TAB_LABEL[state.tab] + ' · ' + fullQuery();

    const cx = cseCx(state.tab);
    if (!cx) {
      cseToken++;
      setCseLoading(false);
      cseBox().replaceChildren();
      showCseMessage('Web results aren’t available for ' + TAB_LABEL[state.tab] + ' yet', 'Use the Direct Search links above to search each site.');
      return;
    }
    $('#cseSetup').hidden = true;

    const token = ++cseToken;
    setCseLoading(true);
    try {
      await loadCse(cx);
      if (token !== cseToken) return;
      const exec = () => {
        const el = window.google.search.cse.element.getElement(CSE_GNAME);
        if (!el) throw new Error('element not ready');
        el.execute(fullQuery());
      };
      try { exec(); } catch (_) { await sleep(450); if (token !== cseToken) return; exec(); }
      try { sessionStorage.removeItem('macindex.reloaded'); } catch (_) { /* ignore */ }
    } catch (err) {
      if (token !== cseToken) return;
      setCseLoading(false);
      /* Swapping engines in place failed once: do a clean reload (guarded against loops). */
      let already = false;
      try { already = !!sessionStorage.getItem('macindex.reloaded'); sessionStorage.setItem('macindex.reloaded', '1'); } catch (_) { already = true; }
      if (!already) { location.reload(); return; }
      showCseMessage('Couldn’t load Google results', 'An ad/script blocker or a network issue may be blocking cse.google.com. The Direct Search links above still work.');
    }
  }

  /* ------------------------------------------------------------------ 7 */
  function normTab(s) {
    const v = lc(s);
    if (['software', 'soft', 'sw', 'apps', 'app'].includes(v)) return 'software';
    if (['games', 'game', 'gaming'].includes(v)) return 'games';
    return null;
  }

  function submitQuery(q) {
    state.q = String(q || '').trim().slice(0, 300);
    state.peek = false;
    $('#q').value = state.q;
    writeUrl('push');
    render();
    if (matchMedia('(pointer: coarse)').matches) $('#q').blur();
  }

  function runCommand(raw) {
    const input = $('#q');
    const parts = raw.trim().split(/\s+/);
    const cmd = parts[0].slice(1).toLowerCase();
    const args = parts.slice(1);
    input.value = '';          // never leave a PIN sitting in the box
    syncInputUi();

    if (args[0] !== state.cfg.pin) { toast('Invalid command.', 'err'); return; }
    const rest = args.slice(1);

    switch (cmd) {
      case 'add': return cmdAdd(rest);
      case 'remove': return cmdRemove(rest.join(' '));
      case 'admin': return openAdmin();
      case 'export':
        exportConfig();
        toast('Downloaded config.json. Commit it to GitHub to make your changes permanent.');
        return;
      case 'reset':
        doReset();
        toast('Local changes cleared. Back to config.json.');
        return;
      default: toast('Invalid command.', 'err');
    }
  }

  function cmdAdd(rest) {
    const usage = 'Usage: /add <pin> <software|games> <url with TEST> [Name] [--login]';
    const tab = normTab(rest[0]);
    if (!tab || !rest[1]) { toast(usage, 'err'); return; }

    const conv = convertTemplate(rest[1]);
    if (conv.error) { toast(conv.error, 'err'); return; }

    const tail = rest.slice(2);
    const login = tail.some((t) => lc(t) === '--login');
    const customName = tail.filter((t) => lc(t) !== '--login').join(' ').trim();
    const name = (customName || autoName(conv.url)).slice(0, 40);

    const verb = upsertSource(tab, { name, url: conv.url, login });
    persist();

    state.tab = tab;
    state.filter = 0;
    if (!state.q) state.peek = true;
    writeUrl('replace');
    render({ runCse: false });
    renderSourcesModal();

    let msg = verb + ' “' + name + '” ' + (verb === 'Added' ? 'to ' : 'in ') + TAB_LABEL[tab] + ' Direct Search';
    if (conv.fallback) msg += ' (site: search fallback)';
    toast(msg);
  }

  function upsertSource(tab, src) {
    const list = state.cfg.sources[tab];
    const i = list.findIndex((s) => lc(s.name) === lc(src.name));
    const item = normalizeSource(src);
    if (i >= 0) { list[i] = item; return 'Updated'; }
    list.push(item);
    return 'Added';
  }

  function cmdRemove(name) {
    if (!name) { toast('Usage: /remove <pin> <name>', 'err'); return; }
    const hit = [];
    for (const t of TABS) {
      const list = state.cfg.sources[t];
      const i = list.findIndex((s) => lc(s.name) === lc(name));
      if (i >= 0) { hit.push([t, list.splice(i, 1)[0].name]); }
    }
    if (!hit.length) { toast('No source named “' + name + '”.', 'err'); return; }
    persist();
    render({ runCse: false });
    renderSourcesModal();
    toast('Removed “' + hit[0][1] + '” from ' + hit.map((x) => TAB_LABEL[x[0]]).join(' & '));
  }

  /* ------------------------------------------------------------------ 8 */
  function openAdmin() {
    state.draft = clone(state.cfg);
    for (const t of TABS) state.draft.cse[t].domainsText = state.draft.cse[t].domains.join('\n');
    renderAdmin();
    const d = $('#adminDrawer');
    if (!d.open) d.showModal();
  }

  function cleanDomains(text) {
    const seen = new Set();
    const out = [];
    for (let line of String(text || '').split(/[\n,]+/)) {
      line = line.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/\*?$/, '').replace(/^\*\./, '');
      if (line && !seen.has(line)) { seen.add(line); out.push(line); }
    }
    return out;
  }

  function commitDraft() {
    const d = state.draft;
    const fail = (m) => { toast(m, 'err'); return false; };
    const pin = String(d.pin || '').trim();
    if (!pin || /\s/.test(pin)) return fail('PIN must be one word with no spaces.');
    const out = { ...clone(state.cfg), pin, cse: {}, sources: {} };

    for (const t of TABS) {
      const seen = new Set();
      out.sources[t] = [];
      for (const s of d.sources[t]) {
        const name = String(s.name || '').trim();
        const url = String(s.url || '').trim();
        if (!name && !url) continue;
        if (!name) return fail(TAB_LABEL[t] + ': a source is missing a name.');
        if (!/^https?:\/\//i.test(url) || !url.includes('{query}')) return fail('“' + name + '” needs an http(s) URL containing {query}.');
        if (seen.has(lc(name))) return fail(TAB_LABEL[t] + ': duplicate name “' + name + '”.');
        seen.add(lc(name));
        out.sources[t].push({ name, url, login: !!s.login });
      }
      out.cse[t] = { cx: String(d.cse[t].cx || '').trim(), domains: cleanDomains(d.cse[t].domainsText) };
    }

    state.cfg = normalizeConfig(out);
    if (state.filter >= state.cfg.filters[state.tab].length) state.filter = 0;
    persist();
    render();
    renderSourcesModal();
    return true;
  }

  function renderAdmin() {
    const body = $('#adminBody');
    const keep = body.scrollTop;
    const d = state.draft;
    const cards = [];

    /* Security */
    const pinInput = h('input', { class: 'field mono', value: d.pin, 'aria-label': 'PIN', autocomplete: 'off' });
    pinInput.addEventListener('input', () => { d.pin = pinInput.value; });
    cards.push(h('section', { class: 'card' },
      h('h3', { text: 'PIN' }), pinInput,
      h('p', { class: 'hint' }, 'Used by every hidden command. It lives in ', h('code', { text: 'config.json' }), ' (public on your site), so treat it as a speed bump, not real security.')
    ));

    /* Converter */
    cards.push(converterCard());

    /* Per-tab sources + CSE */
    for (const t of TABS) cards.push(tabCard(t));

    body.replaceChildren(...cards);
    body.scrollTop = keep;
  }

  function tabCard(t) {
    const d = state.draft;
    const list = d.sources[t];

    const rows = list.map((s, i) => {
      const name = h('input', { class: 'field', value: s.name, placeholder: 'Name', 'aria-label': 'Source name' });
      name.addEventListener('input', () => { s.name = name.value; });
      const url = h('input', { class: 'field mono', value: s.url, placeholder: 'https://site.com/search?q={query}', 'aria-label': 'URL template', spellcheck: 'false' });
      url.addEventListener('input', () => { s.url = url.value; });
      const cb = h('input', { type: 'checkbox', checked: !!s.login });
      cb.addEventListener('change', () => { s.login = cb.checked; });
      const move = (dir) => { const j = i + dir; [list[i], list[j]] = [list[j], list[i]]; renderAdmin(); };
      return h('div', { class: 'src-row' },
        h('div', { class: 'src-row-top' }, name, url),
        h('div', { class: 'src-row-bot' },
          h('label', { class: 'check' }, cb, 'Login required'),
          h('span', { class: 'spacer' }),
          h('button', { type: 'button', class: 'mini', title: 'Move up', 'aria-label': 'Move up', disabled: i === 0, onclick: () => move(-1) }, '↑'),
          h('button', { type: 'button', class: 'mini', title: 'Move down', 'aria-label': 'Move down', disabled: i === list.length - 1, onclick: () => move(1) }, '↓'),
          h('button', { type: 'button', class: 'mini del', title: 'Delete', 'aria-label': 'Delete source', onclick: () => { list.splice(i, 1); renderAdmin(); } }, '✕')
        )
      );
    });

    const cx = h('input', { class: 'field mono', value: d.cse[t].cx, placeholder: 'Search engine ID (cx)', 'aria-label': TAB_LABEL[t] + ' cx ID', spellcheck: 'false' });
    cx.addEventListener('input', () => { d.cse[t].cx = cx.value; });
    const ta = h('textarea', { class: 'field mono', 'aria-label': TAB_LABEL[t] + ' CSE domains', spellcheck: 'false', rows: '5' });
    ta.value = d.cse[t].domainsText;
    ta.addEventListener('input', () => { d.cse[t].domainsText = ta.value; });
    const copy = h('button', { type: 'button', class: 'btn btn-small', onclick: async () => {
      const ok = await copyText(cleanDomains(ta.value).map((x) => x + '/*').join('\n'));
      toast(ok ? 'Site list copied.' : 'Could not copy automatically.', ok ? 'ok' : 'err');
    } }, 'Copy site list');

    return h('section', { class: 'card' },
      h('h3', {}, TAB_LABEL[t] + ' sources',
        h('button', { type: 'button', class: 'btn btn-small', onclick: () => { list.push({ name: '', url: '', login: false }); renderAdmin(); } }, '+ Add')),
      h('div', { class: 'stack' }, rows.length ? rows : h('p', { class: 'hint', text: 'No sources yet.' })),
      h('h4', { text: 'Google CSE' }),
      h('div', { class: 'stack' },
        cx, ta,
        h('div', { class: 'row' }, copy, h('span', { class: 'hint', style: { margin: 0 } }, 'One domain per line. Paste into “Sites to search”.'))
      )
    );
  }

  function converterCard() {
    const url = h('input', { class: 'field mono', placeholder: 'Paste a URL where you searched for TEST', 'aria-label': 'URL to convert', spellcheck: 'false' });
    const tab = h('select', { class: 'field', 'aria-label': 'Tab', style: { maxWidth: '130px' } },
      TABS.map((t) => h('option', { value: t, text: TAB_LABEL[t], selected: t === state.tab })));
    const name = h('input', { class: 'field', placeholder: 'Name (optional)', 'aria-label': 'Name' });
    const cb = h('input', { type: 'checkbox' });
    const result = h('div', { class: 'conv-result', hidden: true });
    const explain = h('p', { class: 'hint', hidden: true });
    let current = null;

    const addBtn = h('button', { type: 'button', class: 'btn btn-small btn-primary', hidden: true, onclick: () => {
      if (!current) return;
      const t = tab.value;
      const nm = name.value.trim() || autoName(current.url);
      state.draft.sources[t] = state.draft.sources[t] || [];
      const i = state.draft.sources[t].findIndex((s) => lc(s.name) === lc(nm));
      const item = { name: nm, url: current.url, login: cb.checked };
      if (i >= 0) state.draft.sources[t][i] = item; else state.draft.sources[t].push(item);
      toast('Added “' + nm + '” to the ' + TAB_LABEL[t] + ' list. Save to apply.');
      renderAdmin();
    } }, 'Add to list');

    const run = () => {
      const c = convertTemplate(url.value);
      current = c.error ? null : c;
      result.hidden = false;
      result.classList.toggle('err', !!c.error);
      result.textContent = c.error || c.url;
      explain.hidden = !!c.error;
      explain.textContent = c.error ? '' : c.how;
      addBtn.hidden = !!c.error;
      if (!c.error && !name.value.trim()) name.placeholder = autoName(c.url);
    };
    url.addEventListener('input', run);
    url.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); run(); } });

    return h('section', { class: 'card' },
      h('h3', { text: 'Paste a TEST URL' }),
      h('div', { class: 'stack' },
        url,
        h('div', { class: 'row' }, tab, h('div', { style: { flex: '1', minWidth: '140px' } }, name), h('label', { class: 'check' }, cb, 'Login required')),
        result, explain,
        h('div', { class: 'row' }, addBtn)
      ),
      h('p', { class: 'hint' }, 'Search for ', h('code', { text: 'TEST' }), ' on any site and paste the address. ', h('code', { text: 'TEST' }), ' (or a ', h('code', { text: '?q=' }), ' / ', h('code', { text: '?s=' }), ' style value) becomes ', h('code', { text: '{query}' }), '.')
    );
  }

  /* ------------------------------------------------------------------ 9 */
  const isMac = /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent || '');

  function isTyping(el) {
    return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
  }

  function setTab(tab, { focus = true } = {}) {
    if (!TABS.includes(tab) || tab === state.tab) return;
    state.tab = tab;
    state.filter = 0;
    state.peek = false;
    writeUrl('push');
    render();
    if (focus) $('#q').focus();
  }

  function bind() {
    const input = $('#q');
    $('#kbdMod').textContent = isMac ? '⌘K' : 'Ctrl K';

    $('#searchForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const v = input.value.trim();
      if (CMD_RE.test(v)) { runCommand(v); return; }
      submitQuery(v);
    });

    input.addEventListener('input', syncInputUi);

    $('#clearBtn').addEventListener('click', () => {
      input.value = '';
      syncInputUi();
      input.focus();
      if (state.q) { state.q = ''; writeUrl('push'); render(); }
    });

    $('#seg').addEventListener('click', (e) => {
      const b = e.target.closest('[data-tab]');
      if (b) setTab(b.dataset.tab);
    });

    $('#btnSources').addEventListener('click', () => { renderSourcesModal(); $('#sourcesModal').showModal(); });

    /* dialogs: close on backdrop click or [data-close] */
    document.addEventListener('click', (e) => {
      if (e.target instanceof HTMLDialogElement && e.target.open) e.target.close();
      const c = e.target.closest && e.target.closest('[data-close]');
      if (c) { const dlg = c.closest('dialog'); if (dlg) dlg.close(); }
    });

    $('#btnSave').addEventListener('click', () => { if (commitDraft()) { $('#adminDrawer').close(); toast('Saved. Run /export to keep it permanently.'); } });
    $('#btnExport').addEventListener('click', () => {
      if (commitDraft()) { exportConfig(); toast('Downloaded config.json. Commit it to GitHub.'); }
    });
    $('#btnResetAll').addEventListener('click', () => {
      if (confirm('Discard all local changes and go back to config.json?')) { doReset(); $('#adminDrawer').close(); toast('Local changes cleared.'); }
    });
    $('#importFile').addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!file) return;
      try {
        const obj = JSON.parse(await file.text());
        if (!obj || typeof obj !== 'object' || !obj.sources) throw new Error('missing "sources"');
        const imported = normalizeConfig(obj);
        state.draft = clone(imported);
        for (const t of TABS) state.draft.cse[t].domainsText = state.draft.cse[t].domains.join('\n');
        renderAdmin();
        toast('Imported. Review it, then click Save changes.');
      } catch (err) {
        toast('Import failed: ' + err.message, 'err');
      }
    });

    /* global shortcuts */
    document.addEventListener('keydown', (e) => {
      const anyDialog = document.querySelector('dialog[open]');

      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'k') {
        if (anyDialog) return;
        e.preventDefault();
        input.focus();
        input.select();
        return;
      }
      if (anyDialog) return;

      if (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey && !isTyping(document.activeElement)) {
        e.preventDefault();
        input.focus();
        input.select();
        return;
      }
      if (e.altKey && !e.metaKey && !e.ctrlKey && (e.code === 'Digit1' || e.code === 'Digit2')) {
        e.preventDefault();
        setTab(e.code === 'Digit1' ? 'software' : 'games');
        return;
      }
      if (e.key === 'Tab' && !e.shiftKey && !e.altKey && !e.metaKey && !e.ctrlKey && document.activeElement === input) {
        e.preventDefault();
        setTab(state.tab === 'software' ? 'games' : 'software');
        return;
      }
      if (e.key === 'Escape' && document.activeElement === input) {
        e.preventDefault();
        if (input.value) { input.value = ''; syncInputUi(); } else input.blur();
      }
    });

    window.addEventListener('popstate', () => {
      readUrl();
      state.peek = false;
      input.value = state.q;
      render();
    });
  }

  async function init() {
    try {
      await loadConfig();
    } catch (err) {
      const main = $('#main');
      main.replaceChildren(h('div', { class: 'empty-card' },
        h('strong', { text: 'Couldn’t load config.json' }),
        'If you opened index.html straight from disk, serve the folder instead (for example ',
        h('code', { text: 'python3 -m http.server 8080' }), ').'));
      console.error(err);
      return;
    }
    bind();
    readUrl();
    $('#q').value = state.q;
    render();
    renderSourcesModal();
  }

  /* Tiny test hook (pure helpers only). */
  window.__macindex = { convertTemplate, autoName, buildUrl, buildCfg, normalizeConfig };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
