/* ==========================================================================
   MacIndex — lib.js
   Pure helpers shared by app.js, engine.js and the unit tests.
   No DOM access in here, so it also runs under Node.
   ========================================================================== */
(function (root, factory) {
  const lib = factory();
  if (typeof module === 'object' && module.exports) module.exports = lib;
  else root.MacIndexLib = lib;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const TABS = ['software', 'games'];
  const TAB_LABEL = { software: 'Software', games: 'Games' };
  /* Query-string keys the /add converter treats as "the search box". */
  const QUERY_PARAMS = ['q', 's', 'query', 'keywords', 'keyword', 'story', 'nm', 'search', 'term', 'text'];
  const CMD_RE = /^\/(add|remove|admin|export|reset)(?=\s|$)/i;
  const USAGE_ADD = 'Usage: /add <software|games> <url with TEST> [Name] [--login]';
  const USAGE_REMOVE = 'Usage: /remove [software|games] <name>';

  const lc = (s) => String(s == null ? '' : s).trim().toLowerCase();
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const slug = (s) => lc(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const cut = (s, n) => String(s == null ? '' : s).trim().slice(0, n);

  /* ---------- URLs ---------- */

  const buildUrl = (tpl, q) => String(tpl).split('{query}').join(encodeURIComponent(q));

  function parseHttp(url) {
    try {
      const u = new URL(String(url));
      return u.protocol === 'http:' || u.protocol === 'https:' ? u : null;
    } catch (_) { return null; }
  }

  function hostOf(url) {
    const u = parseHttp(String(url).split('{query}').join('x'));
    return u ? u.hostname.replace(/^www\./, '') : '';
  }

  /* Where to send someone who has no search yet: the site's home page. */
  function homeOf(url) {
    const u = parseHttp(String(url).split('{query}').join('x'));
    return u ? u.origin + '/' : '';
  }

  /* Google CSE engine IDs look like "a1b2c3d4e5f6g7h8i" or "0123:abcdef". */
  function validCx(cx) {
    const v = String(cx || '').trim();
    return /^[A-Za-z0-9:_-]{6,80}$/.test(v) && !/^(PASTE|YOUR)/i.test(v);
  }

  /* The engine IDs for one tab: the main "cx" first, then any extra engines (their results are added
     underneath, duplicates removed). Invalid or repeated IDs are dropped. */
  const MAX_EXTRA_CX = 3;
  function extraCxList(list, main) {
    const seen = new Set([String(main || '').trim()]);
    const out = [];
    for (const x of Array.isArray(list) ? list : []) {
      const v = String(x || '').trim();
      if (!validCx(v) || seen.has(v)) continue;
      seen.add(v); out.push(v);
      if (out.length >= MAX_EXTRA_CX) break;
    }
    return out;
  }
  function cxList(e) {
    const main = String((e && e.cx) || '').trim();
    return [...(validCx(main) ? [main] : []), ...extraCxList(e && e.extraCx, main)];
  }

  /* ---------- Google site entries ----------
     An entry is a host, or a host plus a path, exactly as it would go in the
     "Sites to search" box of a Programmable Search Engine:
         brew.sh                              the site and its subdomains
         github.com/iCHAIT/awesome-macOS      only that path and anything below it
     Hosts are lower-cased. Paths keep their capitalisation. A trailing "/*" or "/"
     is dropped (both mean "and everything below"). */

  const HOST_RE = /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/;
  const SEGMENT_RE = /^[A-Za-z0-9._~%+-]+$/;

  /* Returns { host, path, key } or null when the entry is not a safe, plain site. */
  function parseSite(entry) {
    let s = String(entry == null ? '' : entry).trim();
    if (!s || s.length > 200 || /\s/.test(s)) return null;
    s = s.replace(/^https?:\/\//i, '');
    if (/[?#@\\:*]/.test(s.replace(/^\*\./, '').replace(/\/\*$/, ''))) return null; // ports, schemes, credentials, query, wildcards inside
    s = s.replace(/^\*\./, '');
    const slash = s.indexOf('/');
    const host = (slash < 0 ? s : s.slice(0, slash)).toLowerCase();
    if (!HOST_RE.test(host)) return null;
    let path = slash < 0 ? '' : s.slice(slash).replace(/\/\*$/, '').replace(/\/+$/, '');
    if (path) {
      const segments = path.slice(1).split('/');
      for (const seg of segments) {
        if (!seg || seg === '.' || seg === '..' || !SEGMENT_RE.test(seg) || /%(2e|2f|5c)/i.test(seg)) return null;
      }
    }
    return { host, path, key: host + path };
  }

  /* Splits free text or a list into valid, de-duplicated entries and the ones that were refused. */
  function parseSiteList(input) {
    const list = Array.isArray(input) ? input : String(input || '').split(/[\n,]+/);
    const seen = new Set();
    const sites = [];
    const rejected = [];
    for (const item of list) {
      if (!String(item == null ? '' : item).trim()) continue;
      const p = parseSite(item);
      if (!p) { rejected.push(String(item).trim().slice(0, 80)); continue; }
      if (seen.has(p.key.toLowerCase())) continue;
      seen.add(p.key.toLowerCase());
      sites.push(p.key);
    }
    return { sites, rejected };
  }

  const cleanDomains = (input) => parseSiteList(input).sites;

  /* One entry per line, in the format Google's "Sites to search" box expects. */
  const siteListText = (domains) => domains.map((d) => d + '/*').join('\n');

  function safeDecode(s) {
    try { return decodeURIComponent(s); } catch (_) { return s; }
  }

  /* Does this URL belong to one of the site entries?
       host-only entry   -> that host or any subdomain of it (www. is ignored)
       host + path entry -> that exact host (www. ignored) and that path or anything below it
     Look-alikes (notgog.com, gog.com.evil.net, github.com@evil.com) never match. */
  function urlMatches(url, entries) {
    const u = parseHttp(url);
    if (!u) return false;
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    const path = safeDecode(u.pathname).toLowerCase();
    for (const raw of entries) {
      const e = parseSite(raw);
      if (!e) continue;
      const eh = e.host.replace(/^www\./, '');
      if (!e.path) {
        if (host === eh || host.endsWith('.' + eh)) return true;
      } else if (host === eh) {
        const ep = safeDecode(e.path).toLowerCase();
        if (path === ep || path.startsWith(ep + '/')) return true;
      }
    }
    return false;
  }

  /* "example.com" -> "Example", "my-site.co.uk" -> "My Site" */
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
       1. {query} already there        -> kept
       2. TEST (any case)              -> becomes {query}
       3. ?q= ?s= ?query= … value      -> becomes {query}
       4. nothing recognisable         -> falls back to a site: search on Google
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
    const host = parseHttp(head) ? parseHttp(head).hostname.replace(/^www\./, '') : '';
    if (!host) return { error: 'That does not look like a valid URL.' };

    let out = null;
    let how = '';
    if (/\{query\}/i.test(tail)) {
      out = head + tail.replace(/\{query\}/gi, '{query}');
      how = 'Already contains {query}.';
    } else {
      const viaTest = tail.replace(/(?<![A-Za-z0-9])test(?![A-Za-z0-9])/gi, '{query}');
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
      return {
        url: 'https://www.google.com/search?q=site%3A' + encodeURIComponent(host) + '+{query}',
        how: 'No TEST or search parameter found, so this uses a Google site: search. For the site’s own search, search for TEST on the site and paste that URL.',
        fallback: true,
        host
      };
    }
    if (!parseHttp(out.split('{query}').join('x'))) return { error: 'The resulting URL is not valid.' };
    return { url: out, how, fallback: false, host };
  }

  /* ---------- Config ---------- */

  /* Returns a clean source or null when it can't be used safely. */
  function sanitizeSource(s) {
    if (!s || typeof s !== 'object') return null;
    const name = cut(s.name, 40);
    const url = cut(s.url, 500);
    if (!name || !url.includes('{query}') || !parseHttp(url.split('{query}').join('x'))) return null;
    return {
      name,
      url,
      category: cut(s.category, 40) || 'Other',
      note: cut(s.note, 120),
      login: !!s.login
    };
  }

  function dedupeSources(list) {
    const seen = new Set();
    return list.filter((s) => (seen.has(lc(s.name)) ? false : seen.add(lc(s.name))));
  }

  function sanitizeFilters(list) {
    const out = [];
    for (const f of Array.isArray(list) ? list : []) {
      const label = cut(f && f.label, 30);
      const term = cut(f && f.term, 60);
      /* Old configs had an "All" entry with an empty term. It's not a filter. */
      if (label && term && !out.some((x) => slug(x.label) === slug(label))) out.push({ label, term });
    }
    return out;
  }

  /* Whatever comes in (config.json, an import, old localStorage), what comes
     out has the current shape. Unknown keys, including a legacy "pin", are
     dropped. */
  const MAX_SOURCES = 100;
  const MAX_DOMAINS = 200;
  const MAX_FILTERS = 12;

  function normalizeConfig(raw, report) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const out = { cse: {}, filters: {}, suggestions: {}, sources: {} };
    for (const t of TABS) {
      const e = (src.cse && src.cse[t]) || {};
      const sites = parseSiteList(Array.isArray(e.domains) ? e.domains.slice(0, MAX_DOMAINS) : []);
      if (report) report.rejected.push(...sites.rejected);
      out.cse[t] = { cx: cut(e.cx, 100), domains: sites.sites };
      const extra = extraCxList(e.extraCx, out.cse[t].cx);
      if (extra.length) out.cse[t].extraCx = extra;
      out.sources[t] = dedupeSources((Array.isArray(src.sources && src.sources[t]) ? src.sources[t] : []).slice(0, MAX_SOURCES).map(sanitizeSource).filter(Boolean));
      out.filters[t] = sanitizeFilters(src.filters && src.filters[t]).slice(0, MAX_FILTERS);
      out.suggestions[t] = (Array.isArray(src.suggestions && src.suggestions[t]) ? src.suggestions[t] : [])
        .map((x) => cut(x, 40)).filter(Boolean).slice(0, 8);
    }
    return out;
  }

  /* config.json + this browser's saved edits. Entries that only exist in the
     shipped config (and weren't deliberately removed) are appended, so new
     defaults you deploy later still reach browsers that have local edits. */
  function applyOverrides(base, ov) {
    const cfg = clone(base);
    if (!ov || typeof ov !== 'object') return cfg;
    for (const t of TABS) {
      if (ov.cse && ov.cse[t]) cfg.cse[t] = normalizeConfig({ cse: { [t]: ov.cse[t] } }).cse[t];
      const list = ov.sources && ov.sources[t];
      if (Array.isArray(list)) {
        const mine = list.map(sanitizeSource).filter(Boolean);
        const removed = new Set(((ov.removed && ov.removed[t]) || []).map(lc));
        const have = new Set(mine.map((s) => lc(s.name)));
        const extra = base.sources[t].filter((s) => !have.has(lc(s.name)) && !removed.has(lc(s.name)));
        cfg.sources[t] = dedupeSources([...mine, ...clone(extra)]);
      }
    }
    return cfg;
  }

  /* Only what differs from the shipped config. null means "nothing to save". */
  function diffOverrides(base, cfg) {
    const ov = {};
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
    return Object.keys(ov).length ? ov : null;
  }

  function buildExport(cfg) {
    const c = normalizeConfig(cfg);
    return { cse: c.cse, filters: c.filters, suggestions: c.suggestions, sources: c.sources };
  }

  /* ---------- Slash commands ---------- */

  function normTab(s) {
    const v = lc(s);
    if (['software', 'soft', 'sw', 'apps', 'app'].includes(v)) return 'software';
    if (['games', 'game', 'gaming'].includes(v)) return 'games';
    return null;
  }

  /* "/add software https://x.com/?q=TEST" -> { cmd: 'add', args: [...] }, else null */
  function parseCommand(raw) {
    const s = String(raw || '').trim();
    const m = s.match(CMD_RE);
    if (!m) return null;
    return { cmd: m[1].toLowerCase(), args: s.slice(m[0].length).trim().split(/\s+/).filter(Boolean) };
  }

  function parseAdd(args) {
    const tab = normTab(args[0]);
    if (!tab || !args[1]) return { error: USAGE_ADD };
    const conv = convertTemplate(args[1]);
    if (conv.error) return { error: conv.error };
    const rest = args.slice(2);
    const login = rest.some((t) => lc(t) === '--login');
    const custom = rest.filter((t) => lc(t) !== '--login').join(' ').trim();
    return {
      tab,
      url: conv.url,
      name: cut(custom || autoName(conv.url), 40),
      login,
      fallback: !!conv.fallback
    };
  }

  function parseRemove(args) {
    let list = args;
    let tab = null;
    if (list.length > 1 && normTab(list[0])) { tab = normTab(list[0]); list = list.slice(1); }
    const name = list.join(' ').trim();
    return name ? { tab, name } : { error: USAGE_REMOVE };
  }

  return {
    TABS, TAB_LABEL, QUERY_PARAMS, USAGE_ADD, USAGE_REMOVE,
    lc, clone, slug, extraCxList, cxList, MAX_EXTRA_CX,
    buildUrl, hostOf, homeOf, validCx, autoName, convertTemplate,
    parseSite, parseSiteList, cleanDomains, siteListText, urlMatches, sanitizeSource, sanitizeFilters, normalizeConfig, applyOverrides, diffOverrides, buildExport,
    normTab, parseCommand, parseAdd, parseRemove
  };
});
