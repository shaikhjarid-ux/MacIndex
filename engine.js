/* ==========================================================================
   MacIndex — engine.js
   Runs inside engine.html (an iframe of the main page). Loads ONE Google
   Programmable Search engine and runs ONE query, both taken from the URL:
     engine.html?cx=<engine id>&q=<query>&rid=<request id>&domains=a.com,b.com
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
  const cx = (params.get('cx') || '').trim();
  const q = (params.get('q') || '').trim().slice(0, 400);
  const rid = params.get('rid') || '';
  const domains = L.cleanDomains((params.get('domains') || '').split(','));
  const wrap = document.getElementById('wrap');
  const box = document.getElementById('results');

  function post(type, extra) {
    if (window.parent === window) return;
    window.parent.postMessage({ source: 'macindex-engine', rid, type, ...(extra || {}) }, location.origin);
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

  let lastH = -1;
  function reportHeight() {
    const h = measure();
    if (h === lastH) return h;
    lastH = h;
    post('height', { h });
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
      const host = href ? L.hostOf(new URL(href, location.href).href) : '';
      if (!host || /(^|\.)google\.[a-z.]+$/.test(host)) return;
      const url = new URL(href, location.href).href;
      const line = document.createElement('div');
      line.className = 'mx-src';
      const a = document.createElement('a');
      a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = host;
      line.append('Source: ', a);
      const anchor = el.querySelector('.gsc-thumbnail-inside') || el.firstElementChild;
      if (!anchor) return;
      el.setAttribute('data-mx-src', host);
      anchor.after(line);
    });
  }

  /* Keep results clean: (1) hide any result from a site that is not in the configured source list;
     (2) hide results whose title shares no words with the search (only if that still leaves results). */
  const words = (q.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).filter((w) => w.length >= 3);
  const need = Math.max(1, Math.ceil(words.length / 2));
  const hrefOf = (el) => { const t = el.querySelector('a.gs-title'); const h = t && (t.getAttribute('data-ctorig') || t.getAttribute('href')); return h ? new URL(h, location.href).href : ''; };
  function screenResults(items) {
    const list = Array.from(items);
    const inList = list.filter((el) => { const u = hrefOf(el); return !domains.length || !u || L.urlMatches(u, domains); });
    const related = words.length ? inList.filter((el) => {
      const t = (el.querySelector('a.gs-title') || el).textContent.toLowerCase() + ' ' + hrefOf(el).toLowerCase();
      return words.filter((w) => t.includes(w)).length >= need;
    }) : inList;
    const keep = new Set(related.length ? related : inList);
    list.forEach((el) => { if (keep.has(el)) el.classList.remove('mx-hide'); else el.classList.add('mx-hide'); });
    return keep.size;
  }

  let last = '';
  let queued = false;
  function inspect() {
    queued = false;
    const items = box.querySelectorAll('.gsc-webResult.gsc-result:not(.gsc-promotion)');
    addSources(items);
    const kept = screenResults(items);
    reportHeight();
    const visible = Array.from(items).some((el) => el.getClientRects().length > 0 && el.getBoundingClientRect().height > 0);
    const state = visible ? 'results' : (items.length && !kept) ? 'empty' : (!items.length && box.querySelector('.gs-no-results-result')) ? 'empty' : '';
    if (!state || state === last) return;
    last = state;
    if (state !== 'results') { post(state); return; }
    post('results', { total: kept, off: 0, h: measure() });
  }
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
          attributes: { linkTarget: '_blank', enableHistory: false }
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
