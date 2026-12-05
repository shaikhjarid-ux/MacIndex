/* ==========================================================================
   MacIndex — engine.js
   Runs inside engine.html (an iframe of the main page). Loads ONE Google
   Programmable Search engine and runs ONE query, both taken from the URL:
     engine.html?cx=<engine id>&q=<query>&rid=<request id>&domains=a.com,b.com
   With several engine IDs (cx=a,b) this page is a host: it shows one single-engine copy of itself
   (leaf=0, leaf=1, ...) per engine, one under the other, hides repeats of a page already shown by an
   earlier engine, and reports the combined count and height as if it were one engine.
   It reports back to the parent with postMessage:
     height  { h }                 content height, so the iframe can fit it
     results { total, off, h }     results are on screen (h = their height)
     empty                         Google found nothing
     error   { reason }            the engine couldn't be loaded or run
     page                          the person used Google's pagination
   ========================================================================== */
(() => {
  'use strict';
  const L = window.MacIndexLib;
  const params = new URLSearchParams(location.search);
  const cxs = (params.get('cx') || '').split(',').map((c) => c.trim()).filter(Boolean);
  const cx = cxs[0] || '';
  const leafIdx = params.get('leaf');   // set when this page is one engine inside a host page
  const q = (params.get('q') || '').trim().slice(0, 400);
  const rid = params.get('rid') || '';
  const domains = L.cleanDomains((params.get('domains') || '').split(','));
  const wrap = document.getElementById('wrap');
  const box = document.getElementById('results');

  function post(type, extra) {
    if (window.parent === window) return;
    window.parent.postMessage({ source: 'macindex-engine', rid, type, ...(leafIdx !== null ? { leaf: Number(leafIdx) } : {}), ...(extra || {}) }, location.origin);
  }

  /* The same page, whatever small differences in the address: host + path + query, no www, no trailing slash. */
  function canon(u) {
    try { const x = new URL(u); return x.hostname.replace(/^www\./, '').toLowerCase() + x.pathname.replace(/\/+$/, '') + x.search; } catch (_) { return String(u); }
  }

  /* ---------- host mode: several engines, one frame ---------- */
  if (cxs.length > 1 && leafIdx === null) {
    const PENDING_H = 900;  // while loading, each engine gets a tall window: a 0px-high frame can leave Google's results unpainted
    const GAP = 6;          // px between engines' results: the same as between any two result cards
    const GRACE_MS = 2500;  // after the first results appear, wait this long for the others before revealing
    const bad = !q || !cxs.every((c) => L.validCx(c));
    if (bad) { post('error', { reason: 'bad-params' }); return; }
    const st = cxs.map(() => ({ state: 'pending', urls: [], total: 0, h: 0, reason: '', rel: false }));
    const sentStrict = cxs.map((_, i) => i > 0);
    const frames = cxs.map((c, i) => {
      const f = document.createElement('iframe');
      f.className = 'leaf';
      f.title = 'Google web results ' + (i + 1);
      f.style.cssText = 'display:block;width:100%;height:' + PENDING_H + 'px;border:0;margin:0;overflow:hidden;transform:translateZ(0);background:var(--bg,#0B0D10);color-scheme:dark'; // not display:none, or the engine inside would never lay out
      f.setAttribute('scrolling', 'no');
      f.src = 'engine.html?v=' + encodeURIComponent(params.get('v') || '') + '&leaf=' + i + '&cx=' + encodeURIComponent(c) + '&q=' + encodeURIComponent(q) +
        '&rid=' + encodeURIComponent(rid) + '&domains=' + encodeURIComponent(params.get('domains') || '');
      return f;
    });
    wrap.style.padding = '0';
    document.documentElement.style.overflow = 'hidden';
    box.replaceChildren(...frames);
    const sentHide = cxs.map(() => '');
    let firstAt = 0;
    let revealed = false;
    let lastTotal = -1;
    let lastH = -1;
    let graceTimer = null;

    function update() {
      /* An engine hides any page an earlier engine already shows. */
      st.forEach((s, i) => {
        const keys = [];
        for (let j = 0; j < i; j++) if (st[j].state === 'results') keys.push(...st[j].urls.map(canon));
        const sig = JSON.stringify(keys);
        if (sig !== sentHide[i]) {
          sentHide[i] = sig;
          try { frames[i].contentWindow.postMessage({ type: 'hide', keys }, location.origin); } catch (_) { /* frame gone */ }
        }
      });
      /* An engine with only loose matches is switched to strict when another engine has relevant ones. */
      st.forEach((s, i) => {
        const strict = i > 0 || st.some((o, j) => j !== i && o.state === 'results' && o.rel);
        if (strict !== sentStrict[i]) {
          sentStrict[i] = strict;
          try { frames[i].contentWindow.postMessage({ type: 'strict', on: strict }, location.origin); } catch (_) { /* frame gone */ }
        }
      });
      /* The last engine keeps its full height (the "Enhanced by Google" line sits under it); every other engine is cut
         exactly at the bottom of its last card, so the gap between two engines is the same GAP as between any two cards. */
      const lastOn0 = st.reduce((acc, s, i) => (s.state === 'results' && s.h > 0 ? i : acc), -1);
      let total = 0; let h = 0; let shown = 0;
      st.forEach((s, i) => {
        const on = s.state === 'results' && s.h > 0;
        const own = on ? (i === lastOn0 ? s.h : (s.hc || s.h)) : 0;
        frames[i].style.marginTop = on && shown ? GAP + 'px' : '0';
        frames[i].style.height = on ? own + 'px' : s.state === 'pending' ? PENDING_H + 'px' : '0';
        if (on) { total += s.total; h += own + (shown ? GAP : 0); shown++; }
      });
      /* "Enhanced by Google" once, under the last engine that shows results. */
      const lastOn = st.reduce((acc, s, i) => (s.state === 'results' && s.h > 0 ? i : acc), -1);
      frames.forEach((f, i) => { try { f.contentDocument.documentElement.classList.toggle('mx-nobrand', lastOn >= 0 && i !== lastOn); } catch (_) { /* not loaded yet */ } });
      const pending = st.some((s) => s.state === 'pending');
      const any = st.some((s) => s.state === 'results' && (s.rel || !pending));   // loose matches wait until every engine has answered
      if (any && !firstAt) { firstAt = Date.now(); graceTimer = setTimeout(update, GRACE_MS + 20); }
      const ready = any && shown > 0 && (!pending || Date.now() - firstAt >= GRACE_MS);
      if (ready) {
        if (!revealed) { [400, 1500].forEach((ms) => setTimeout(() => frames.forEach((f) => { try { f.contentWindow.postMessage({ type: 'measure' }, location.origin); } catch (_) { /* gone */ } }), ms)); }
        if (!revealed || total !== lastTotal) { revealed = true; lastTotal = total; lastH = h; post('results', { total, off: 0, h }); } else if (h !== lastH) { lastH = h; post('height', { h }); }
        return;
      }
      if (!pending && !any && !revealed) {
        if (st.every((s) => s.state === 'error')) post('error', { reason: st[0].reason || 'execute-failed' });
        else post('empty');
      }
    }

    window.addEventListener('message', (e) => {
      const d = e.data;
      if (!d || d.source !== 'macindex-engine' || d.rid !== rid || !Number.isInteger(d.leaf) || !st[d.leaf]) return;
      if (e.source !== frames[d.leaf].contentWindow) return;
      const s = st[d.leaf];
      switch (d.type) {
        case 'results': case 'items': s.state = 'results'; s.rel = d.rel !== false; s.urls = Array.isArray(d.urls) ? d.urls : []; s.total = d.total || 0; if (d.h) { s.h = d.h; s.hc = d.hc || d.h; } break;
        case 'height': if (s.state === 'results' && d.h > 0) { s.h = d.h; s.hc = d.hc || d.h; } break;
        case 'empty': s.state = 'empty'; s.rel = d.rel === true; s.urls = []; s.total = 0; s.h = 0; break;
        case 'error': s.state = 'error'; s.reason = d.reason || ''; s.urls = []; s.total = 0; s.h = 0; break;
        case 'page': post('page'); return;
        case 'key': { const { source, rid: _r, leaf, type, ...rest } = d; post('key', rest); return; }
        default: return;
      }
      update();
    });
    document.addEventListener('keydown', (e) => {
      const slash = e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey;
      if (slash) e.preventDefault();
    });
    return;
  }

  if (!L.validCx(cx) || !q) { post('error', { reason: 'bad-params' }); return; }

  /* How tall is the content? Measured from the results themselves (not only from #wrap), so it is
     right even if Google lays something out of flow, and it is 0 until something is really visible. */
  const PARTS = '.gsc-result, .gsc-cursor-box, .gcsc-branding, .gsc-adBlock';
  function measure() {
    let bottom = 0;
    box.querySelectorAll(PARTS).forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.height > 0 && r.width > 0) bottom = Math.max(bottom, r.bottom + window.scrollY);
    });
    const wrapH = wrap.getBoundingClientRect().height;
    return Math.ceil(Math.max(bottom ? bottom + 6 : 0, bottom ? wrapH : 0));
  }

  /* Bottom edge of the last visible result card (no trailing space). */
  function measureCards() {
    let bottom = 0;
    box.querySelectorAll('.gsc-webResult.gsc-result').forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.height > 0 && r.width > 0) bottom = Math.max(bottom, r.bottom + window.scrollY);
    });
    return Math.round(bottom * 100) / 100;
  }

  let lastH = -1;
  let lastHC = -1;
  function reportHeight() {
    const h = measure();
    const hc = measureCards();
    if (h === lastH && hc === lastHC) return h;
    lastH = h; lastHC = hc;
    post('height', { h, hc });
    return h;
  }

  /* Work out what Google rendered. 'results' is only sent once at least one result is really on
     screen (has a size), and it carries the height, so the parent never reveals a collapsed frame. */
  /* Under each title, add "Source: site" as a link to the result's real page. The host comes only from
     the result's own link (never invented). If the link is missing or is a Google redirect, nothing is
     added and Google's own URL line stays visible. */
  function addSources(items) {
    items.forEach((el) => {
      if (el.hasAttribute('data-mx-src')) return;
      const t = el.querySelector('a.gs-title');
      const href = t && (t.getAttribute('data-ctorig') || t.getAttribute('href'));
      let url = ''; try { url = href ? new URL(href, location.href).href : ''; } catch (_) { return; }
      const host = url ? L.hostOf(url) : '';
      if (!host || /(^|\.)google\.[a-z.]+$/.test(host)) return;
      const line = document.createElement('div');
      line.className = 'mx-src';
      const a = document.createElement('a');
      a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = host;
      /* The site's own small icon, shown only if it loads. (Not display:none and not lazy: browsers never fetch those.) */
      const ico = document.createElement('img');
      ico.className = 'mx-fav'; ico.alt = ''; ico.width = 14; ico.height = 14;
      ico.referrerPolicy = 'no-referrer';
      ico.addEventListener('load', () => { ico.classList.add('is-on'); });
      ico.addEventListener('error', () => ico.remove());
      ico.src = 'https://www.google.com/s2/favicons?sz=32&domain=' + encodeURIComponent(host);
      line.append(ico, 'Source: ', a);
      const anchor = el.querySelector('.gsc-thumbnail-inside') || el.firstElementChild;
      if (!anchor) return;
      el.setAttribute('data-mx-src', host);
      anchor.after(line);
    });
  }

  /* Keep results exact and ordered. Google already puts the best match first; this only removes results
     that are not about the search, and never reorders. Tiers: (1) the title/URL has EVERY search word;
     (2) failing that, at least half of them; (3) failing that, nothing is shown, so the page says nothing was found instead of listing loose matches.
     No site is ever excluded. Words: letters/digits, 2+ characters (or a number such as "3"). */
  const tokenize = (str) => (String(str).toLowerCase().match(/[\p{L}\p{N}]+/gu) || []);
  const words = Array.from(new Set(tokenize(q).filter((w) => w.length >= 2 || /^\d$/.test(w))));
  const hrefOf = (el) => { try { const t = el.querySelector('a.gs-title'); const h = t && (t.getAttribute('data-ctorig') || t.getAttribute('href')); return h ? new URL(h, location.href).href : ''; } catch (_) { return ''; } };
  function hits(el) {
    const t = el.querySelector('a.gs-title');
    const have = tokenize((t ? t.textContent : '') + ' ' + hrefOf(el));
    return words.filter((w) => have.some((h) => h === w || (w.length >= 4 && h.startsWith(w)))).length;
  }
  let hideKeys = new Set();   // pages an earlier engine already shows (set by the host page)
  /* With several engines, an engine with nothing relevant must not fill the page with loose matches when
     another engine has relevant results (the host switches strict mode on for it). A second engine is always strict. */
  let strictMode = leafIdx !== null && Number(leafIdx) > 0;
  let rel = true;             // does this engine have results whose titles/addresses really match the search?
  function screenResults(items) {
    const list = Array.from(items);
    let keep = list;
    rel = true;
    if (words.length) {
      const score = new Map(list.map((el) => [el, hits(el)]));
      const all = list.filter((el) => score.get(el) === words.length);
      const half = list.filter((el) => score.get(el) >= Math.ceil(words.length / 2));
      rel = all.length > 0 || half.length > 0;
      keep = all.length ? all : half;
    }
    /* The same page twice (trailing slash, www, ...) counts once, here and across engines. */
    const seen = new Set();
    const set = new Set();
    keep.forEach((el) => {
      const k = canon(hrefOf(el));
      if (hideKeys.has(k) || seen.has(k)) return;
      seen.add(k); set.add(el);
    });
    list.forEach((el) => { if (set.has(el)) el.classList.remove('mx-hide'); else el.classList.add('mx-hide'); });
    return set.size;
  }

  /* An ad slot with no readable text and no link has nothing to show: hide it instead of leaving a blank bar. */
  function tidyAds() {
    box.querySelectorAll('.gsc-adBlock').forEach((el) => {
      const has = (el.textContent || '').replace(/\s+/g, '').length > 0 && !!el.querySelector('a[href]');
      el.classList.toggle('mx-empty', !has);
    });
  }

  /* Safety net: any element Google (or a Chrome quirk) paints light/white inside the results is made transparent,
     so no stray white bar can show on the dark page. Result cards (dark) are untouched. */
  function darken() {
    box.querySelectorAll('*').forEach((el) => {
      if (el.classList.contains('mx-card') || el.tagName === 'IMG' || el.tagName === 'SVG' || el.closest('.gcsc-branding')) return;
      const m = /^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/.exec(getComputedStyle(el).backgroundColor || '');
      if (!m) return;
      const a = m[4] === undefined ? 1 : parseFloat(m[4]);
      if (a > 0.3 && (Number(m[1]) + Number(m[2]) + Number(m[3])) / 3 > 170) el.style.setProperty('background', 'transparent', 'important');
    });
  }

  let last = '';
  let emptyTimer = 0;
  let queued = false;
  function inspect() {
    queued = false;
    /* Google's own "No Results" notice can sit inside a normal result wrapper; it is not a result. */
    const all = box.querySelectorAll('.gsc-webResult.gsc-result:not(.gsc-promotion)');
    const items = Array.from(all).filter((el) => !el.classList.contains('gs-no-results-result') && !el.querySelector('.gs-no-results-result') && el.querySelector('a.gs-title[href], a.gs-title[data-ctorig]'));
    const cardSet = new Set(items);
    all.forEach((el) => el.classList.toggle('mx-card', cardSet.has(el)));
    const noRes = !items.length && (all.length > 0 || !!box.querySelector('.gs-no-results-result'));
    tidyAds();
    darken();
    addSources(items);
    const kept = screenResults(items);
    reportHeight();
    const visible = Array.from(items).some((el) => el.getClientRects().length > 0 && el.getBoundingClientRect().height > 0);
    const state = visible ? 'results' : (items.length && !kept) ? 'empty' : noRes ? 'empty' : '';
    if (leafIdx !== null && state === 'results') {
      const u = JSON.stringify(shownUrls(items));
      if ((u !== lastUrls || rel !== lastRel) && last === 'results') { post('items', { total: kept, h: measure(), hc: measureCards(), urls: JSON.parse(u), rel }); }
      lastUrls = u; lastRel = rel;
    }
    /* Google can re-run the search (for example after the visitor takes its spelling fix) and end up with an empty
       list without ever drawing its own "no results" box. If results were showing and have vanished, say so. */
    clearTimeout(emptyTimer);
    if (!state && (last === 'results' || box.querySelector('.gsc-results-wrapper-visible, .gsc-resultsbox-visible')) && !Array.from(items).some((el) => !el.classList.contains('mx-hide'))) {
      emptyTimer = setTimeout(() => { if (last !== 'empty' && !Array.from(box.querySelectorAll('.gsc-webResult.gsc-result:not(.gsc-promotion)')).some((el) => el.getClientRects().length > 0)) { last = 'empty'; post('empty', { rel }); } }, 1200);
    }
    if (!state || state === last) return;
    last = state;
    if (state !== 'results') { post(state, { rel }); return; }
    post('results', { total: kept, off: 0, h: measure(), hc: measureCards(), urls: shownUrls(items), rel });
  }
  /* Addresses of the results that are on screen (used by a host page to remove repeats). */
  const shownUrls = (items) => Array.from(items).filter((el) => !el.classList.contains('mx-hide')).map(hrefOf).filter(Boolean);
  let lastUrls = '';
  let lastRel = true;
  function queue() {
    if (!queued) { queued = true; requestAnimationFrame(inspect); }
  }
  /* Re-check whenever Google adds/removes nodes, changes a style or class (for example, un-hides the
     results), or anything changes size (images loading, pagination, window resize). */
  new MutationObserver(queue).observe(box, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class'] });
  if ('ResizeObserver' in window) {
    const ro = new ResizeObserver(queue);
    ro.observe(wrap);
    ro.observe(box);
  }
  window.addEventListener('load', queue);
  window.addEventListener('message', (e) => {
    if (leafIdx === null || e.source !== window.parent || e.origin !== location.origin) return;
    const d = e.data;
    if (d && d.type === 'strict') { strictMode = !!d.on; last = last === 'results' || last === 'empty' ? 'recheck' : last; queue(); return; }
    if (d && d.type === 'measure') { lastH = -1; queue(); return; }
    if (d && d.type === 'hide' && Array.isArray(d.keys)) { hideKeys = new Set(d.keys.map(String)); last = last === 'results' || last === 'empty' ? 'recheck' : last; queue(); }
  });

  document.addEventListener('click', (e) => {
    if (e.target.closest && e.target.closest('.gsc-cursor-page')) post('page');
  });

  /* Keep the search shortcuts working after someone clicks inside the results. */
  document.addEventListener('keydown', (e) => {
    const slash = e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey;
    const cmdK = (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k';
    const alt12 = e.altKey && !e.metaKey && !e.ctrlKey && (e.code === 'Digit1' || e.code === 'Digit2');
    if (!slash && !cmdK && !alt12) return;
    e.preventDefault();
    post('key', { key: e.key, code: e.code, metaKey: e.metaKey, ctrlKey: e.ctrlKey, altKey: e.altKey, shiftKey: e.shiftKey });
  });

  /* Load the engine. */
  window.__gcse = {
    parsetags: 'explicit',
    callback: () => {
      try {
        window.google.search.cse.element.render({
          div: 'results',
          tag: 'searchresults-only',
          gname: 'macindex',
          attributes: { linkTarget: '_blank', enableHistory: false, webSearchResultSetSize: 15 }
        });
        const el = window.google.search.cse.element.getElement('macindex');
        if (!el) throw new Error('element missing');
        el.execute(q);
      } catch (err) {
        post('error', { reason: 'execute-failed' });
      }
    }
  };
  const s = document.createElement('script');
  s.async = true;
  s.src = 'https://cse.google.com/cse.js?cx=' + encodeURIComponent(cx);
  s.onerror = () => post('error', { reason: 'script-blocked' });
  document.head.append(s);

  setTimeout(() => { if (!last) post('error', { reason: 'timeout' }); }, 12000);
})();
