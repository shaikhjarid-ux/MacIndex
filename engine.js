/* ==========================================================================
   MacIndex — engine.js
   Runs inside engine.html (an iframe of the main page). Loads ONE Google
   Programmable Search engine and runs ONE query, both taken from the URL:
     engine.html?cx=<engine id>&q=<query>&rid=<request id>&domains=a.com,b.com
   It reports back to the parent with postMessage:
     height  { h }                 content height, so the iframe can fit it
     results { total, off }        results are on screen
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

  /* Tell the parent how tall we are. */
  if ('ResizeObserver' in window) {
    new ResizeObserver(() => post('height', { h: Math.ceil(wrap.getBoundingClientRect().height) })).observe(wrap);
  }

  /* Work out what Google rendered. */
  let last = '';
  let queued = false;
  function inspect() {
    queued = false;
    const items = box.querySelectorAll('.gsc-webResult.gsc-result:not(.gsc-promotion)');
    const state = items.length ? 'results' : box.querySelector('.gs-no-results-result') ? 'empty' : '';
    if (!state || state === last) return;
    last = state;
    if (state !== 'results') { post(state); return; }
    let off = 0;
    items.forEach((el) => {
      const a = el.querySelector('a.gs-title');
      const href = a && (a.getAttribute('data-ctorig') || a.getAttribute('href'));
      if (!href || !domains.length) return;
      if (!L.urlMatches(new URL(href, location.href).href, domains)) off++;
    });
    post('results', { total: items.length, off });
  }
  new MutationObserver(() => {
    if (!queued) { queued = true; requestAnimationFrame(inspect); }
  }).observe(box, { childList: true, subtree: true });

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
