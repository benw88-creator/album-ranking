/* ================================================================
   ARCADE KIT (1.0.2): the small things Time Machine and Chain Reaction
   share, so neither re-invents them and both behave like the rest of the
   Arcade.

     Kit.buzz(kind)      the app's haptics (window.buzz): tap soft press good warn bad big
     Kit.calm()          reduced motion asked for: animate nothing
     Kit.esc(s) / fold(s)  HTML-escape / accent-fold for search and matching (NFD)
     Kit.store(key)      { get(), set(obj) } on localStorage, never throws
     Kit.rng(seed)       mulberry32; Kit.seed(str) hashes a string to a seed
     Kit.day()           today's date in London (YYYY-MM-DD): the daily changes at UK midnight
     Kit.sheet(opts)     a full-screen .modal the global back handler can close
     Kit.countTo(el, n)  a number that rolls up (instant under reduced motion)
     Kit.sleeves(list)   warm and decode the sleeves for records about to show
     Kit.ready(list, ms) the same, as a promise capped at ms (gate a round on it)
     Kit.allow(feature)  the VINALL Unlimited seam (below)

   VINALL UNLIMITED SEAM. Nothing is gated today, on purpose: GATES_LIVE is
   false and allow() answers true for everyone. When Unlimited ships, the
   only switch is here: allow() reads the shared answer
   (window.Entitlements.has('unlimited'), assets/entitlements.js on
   archive/1.02-entitlements) and the games already ask allow() at the
   places a membership would matter (named in FEATURES). Two hard limits
   travel with this seam (CLAUDE.md §3, §6): Deezer's terms are
   non-commercial, so a paid tier needs the web catalogue moved first; and
   no artwork on a paid surface. The games stay free and whole until both
   are settled. Nothing protected may ever read allow(): it is UI only.
   ================================================================ */
(function () {
  'use strict';
  if (window.ArcadeKit) return;

  var GATES_LIVE = false;
  var FEATURES = {
    'tm.endless': 'Endless Time Machine runs beyond the daily',
    'cr.practice': 'Chain Reaction practice beyond the daily',
    'cr.hints': 'Chain Reaction hints'
  };
  function unlimited() {
    try { return !!(window.Entitlements && Entitlements.has && Entitlements.has('unlimited')); } catch (e) { return false; }
  }
  function allow(feature) {
    if (!GATES_LIVE || !FEATURES[feature]) return true;
    return unlimited();
  }
  function onEntitlement(fn) { window.addEventListener('vinall:entitlement', function (e) { try { fn(e.detail || {}); } catch (x) {} }); }

  function buzz(k) { if (window.buzz) try { window.buzz(k); } catch (e) {} }
  function calm() {
    try { if (window.motionReduced) return !!motionReduced(); } catch (e) {}
    return !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fold(s) {
    return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
      .replace(/[’‘`]/g, "'").replace(/\$/g, 's').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
  }
  function store(key) {
    return {
      get: function () { try { var v = JSON.parse(localStorage.getItem(key)); return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; } },
      set: function (v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) {} }
    };
  }
  function seed(str) { var h = 2166136261; str = String(str); for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function rng(a) { a = a >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; var t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function day() {
    try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); }
    catch (e) { return new Date().toISOString().slice(0, 10); }
  }
  function countTo(el, to, ms) {
    if (!el) return;
    if (calm()) { el.textContent = to.toLocaleString('en-GB'); return; }
    var from = +(String(el.textContent).replace(/[^\d]/g, '')) || 0, t0 = performance.now(), d = ms || 520;
    (function f(now) {
      var k = Math.min(1, (now - t0) / d), v = Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3)));
      el.textContent = v.toLocaleString('en-GB'); if (k < 1) requestAnimationFrame(f);
    })(t0);
  }
  /* 1.0.2: Kit.ready(records, ms) resolves when every sleeve is looked up
     (Rights) AND downloaded and decoded, or after ms, whichever is first; it
     never rejects, so a dead image can never hold a game. The download goes
     through Image().src only: under Rights apple.js turns that Deezer url into
     the same Apple url at the same size the round's <img> will ask for, so the
     round paints from the decoded cache (never fetch/preload, which would
     bypass the swap and ask Deezer for an image). Records are
     { name|album, artist, art, kind }; a bare url string is just decoded. */
  function noop() {}
  function decodeUrl(u) {
    if (!u || typeof u !== 'string') return null;
    var im = new Image(); im.decoding = 'async'; im.src = u;
    if (/sleeve-blank\.svg/.test(im.src)) return null;   // still unknown under Rights (apple.js's stand-in): nothing to decode
    if (im.decode) return im.decode().catch(noop);
    return new Promise(function (res) { im.onload = im.onerror = res; });
  }
  function ready(list, ms) {
    list = (list || []).filter(Boolean);
    var recs = list.filter(function (r) { return typeof r === 'object'; }), warm = null;
    if (recs.length && window.Rights && Rights.ON && Rights.warmArtwork) try { warm = Rights.warmArtwork(recs, 'high'); } catch (e) {}
    var work = Promise.resolve(warm).catch(noop).then(function () {
      return Promise.all(list.map(function (r) { return decodeUrl(typeof r === 'object' ? r.art : r); }));
    }).then(noop, noop);
    if (!ms) return work;
    return Promise.race([work, new Promise(function (res) { setTimeout(res, ms); })]);
  }
  function sleeves(list) { ready(list); }

  /* A full-screen sheet in the Charades pattern: a .modal the app's back
     handler closes by removing `open`; onClose runs however it closed. */
  function sheet(o) {
    var root = document.createElement('div');
    root.id = o.id; root.className = 'modal ak-sheet ' + (o.cls || '');
    root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', o.label);
    root.innerHTML = '<div class="ak-stage"></div>';
    document.body.appendChild(root);
    var stage = root.firstChild, wasOpen = false;
    new MutationObserver(function () {
      var now = root.classList.contains('open');
      if (wasOpen && !now) { document.documentElement.classList.remove('ak-lock'); if (o.onClose) o.onClose(); }
      wasOpen = now;
    }).observe(root, { attributes: true, attributeFilter: ['class'] });
    return {
      root: root, stage: stage,
      open: function () { root.classList.add('open'); document.documentElement.classList.add('ak-lock'); },
      close: function () { root.classList.remove('open'); },
      isOpen: function () { return root.classList.contains('open'); },
      paint: function (html, enter) {
        stage.innerHTML = html;
        if (enter && !calm()) { stage.classList.remove('ak-in'); void stage.offsetWidth; stage.classList.add('ak-in'); }
      }
    };
  }

  /* data files: fetched once, kept in memory (the SW caches the ?v= URL) */
  var jobs = {};
  function data(url) {
    if (!jobs[url]) jobs[url] = fetch(url).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .catch(function (e) { delete jobs[url]; if (window.reportIssue) try { reportIssue('arcade data failed', { url: url, e: String(e) }); } catch (x) {} throw e; });
    return jobs[url];
  }

  /* a card in #games-grid opens its game; Enter/Space too */
  function wire(cardId, open) {
    function go() {
      var c = document.getElementById(cardId); if (!c) return false;
      c.setAttribute('role', 'button'); c.tabIndex = 0;
      c.addEventListener('click', function () { if (!c.classList.contains('locked')) open(); });
      c.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
      return true;
    }
    if (!go() && document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go);
  }

  window.ArcadeKit = {
    buzz: buzz, calm: calm, esc: esc, fold: fold, store: store, seed: seed, rng: rng, day: day,
    countTo: countTo, sleeves: sleeves, ready: ready, sheet: sheet, data: data, wire: wire,
    allow: allow, unlimited: unlimited, onEntitlement: onEntitlement, FEATURES: FEATURES
  };
})();
