/* ================================================================
   VINALL REPLAY — the experience (window.RxReplay).

   One full-screen layer over the app, fourteen stages, one small engine.
   Every number comes from RxData.compute (demo or live: the same shape), so
   no stage knows or cares where its figures came from, and every stage reads
   the same two rankings (topSongs by plays, topAlbums by time).

   Art direction: each stage has its own material — a waveform of the year,
   a colour-split pressing, a newspaper review, typographic sleeves, a solar
   system, full-bleed chapters, a painted world, a fingerprint, a report card,
   a gold pressing — joined by one type system: heavy system sans for numbers,
   New York (ui-serif) italic for the voice, SF Mono for labels. Gold is an
   accent, never the default.

   Engine: tap right / swipe left = next, tap left / swipe right = back; a
   stage that asks a question waits for the answer (Skip is offered); a stage
   may consume "next" to step through its own reveals. Motion is transform /
   opacity in CSS, or one rAF loop owned by the stage and stopped when it
   leaves. Reduced motion shows every final state at once. Haptics only
   through buzz(). No sound, no artwork from any catalogue: sleeves are
   VINALL-drawn and typographic.
   ================================================================ */
(function () {
  'use strict';
  var D = window.RxData, WD = window.RxWorld;
  if (!D || !WD) return;

  var GOLD_KEY = 'rx_golden_v1', DEMO_RANK_KEY = 'rx_demo_alltime_v1';   // local only, never in SYNC_KEYS
  var S = null;
  var SRC_CACHE = {};   // year -> { at, p } live sources for this session (a year of rows is not re-read on every open)

  /* ---- helpers ------------------------------------------------------------ */
  function $(sel, el) { return (el || document).querySelector(sel); }
  function $$(sel, el) { return Array.prototype.slice.call((el || document).querySelectorAll(sel)); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function n(x) { return Math.round(Number(x || 0)).toLocaleString('en-GB'); }
  function pl(k, w) { return n(k) + ' ' + w + (Math.round(k) === 1 ? '' : 's'); }
  function buzz(k) { try { if (window.buzz) window.buzz(k); else if (navigator.vibrate) navigator.vibrate(k === 'big' ? [18, 40, 12] : 8); } catch (e) {} }
  function reduced() { try { return !!(S && S.forceReduced) || (window.motionReduced && window.motionReduced()) || matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } }
  function report(m, x) { try { if (window.reportIssue) reportIssue(m, x); } catch (e) {} }
  function ease(p) { return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2; }
  function easeOut(p) { return 1 - Math.pow(1 - p, 4); }
  function h32(s) { return D._hash(s); }
  function fam(id) { return D.FAMILIES.filter(function (x) { return x.id === id; })[0] || null; }
  function famColor(id) { var f = fam(id); return f ? f.color : '#9a9aa2'; }
  function roman(k) { return ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'][k] || String(k + 1); }
  function andList(a) { return a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; }
  function isDev() {
    try {
      var q = new URLSearchParams(location.search);
      if (q.get('rxdev') === '0') { localStorage.removeItem('rx_dev'); return false; }
      if (q.get('rxdev') === '1') localStorage.setItem('rx_dev', '1');
      var lab = /(^|\.)vinall-lab\.vercel\.app$/.test(location.hostname) || /^(localhost|127\.0\.0\.1)$/.test(location.hostname) || (location.protocol === 'capacitor:' && /\.lab$/.test(String((window.Native && Native.bundle) || '.lab')));
      return lab && localStorage.getItem('rx_dev') === '1';
    } catch (e) { return false; }
  }
  /* Shrink a line of type until it fits its box: big numbers and long titles
     never overflow, at any phone width. Sets the final text first (tabular
     figures keep the width while a count runs up to it). */
  function fit(el, maxPx, minPx) {
    if (!el || !el.parentNode) return;
    var box = el.parentNode.clientWidth; if (!box) return;
    var s = maxPx; el.style.fontSize = s + 'px';
    var guard = 0;
    while (el.scrollWidth > box + 0.5 && s > (minPx || 12) && guard++ < 60) { s = Math.max(minPx || 12, s * Math.min(0.97, box / el.scrollWidth)); el.style.fontSize = s.toFixed(1) + 'px'; }
  }

  /* VINALL-drawn typographic sleeve: a colour field, a mark and the title in
     type, never an imitation of real artwork. Four house styles, chosen by
     hash so a record always gets the same sleeve. */
  function sleeve(item, opts) {
    opts = opts || {};
    var hs = h32((item.name || '') + '|' + (item.artist || '')), c = famColor(item.fam), v = hs % 4;
    var t = String(item.name || '').replace(/\s*[\(\[].*$/, '') || item.name || '';
    return '<div class="rx-sl rx-sl' + v + (opts.small ? ' rx-sl-sm' : '') + (opts.single ? ' rx-sl-single' : '') + '" style="--c:' + c + ';--r:' + (hs % 360) + 'deg;--o:' + (20 + hs % 60) + '%" aria-hidden="true">' +
      '<i class="rx-sl-mark"></i>' + (opts.text === false ? '' : '<b class="rx-sl-t">' + esc(t) + '</b><span class="rx-sl-a">' + esc(item.artist || '') + '</span>') + '</div>';
  }

  /* ---- engine ------------------------------------------------------------- */
  function mkCtx(page, sec) {
    var timers = [], rafs = [], leaves = [];
    var ctx = {
      M: S.M, sec: sec, page: page, isDone: !page.wait,
      after: function (ms, fn) { if (reduced()) ms = Math.min(ms, 30); var t = setTimeout(function () { if (S && S.ctx === ctx) fn(); }, ms); timers.push(t); return t; },
      tween: function (dur, fn, ez) {
        return new Promise(function (res) {
          if (reduced() || dur <= 0) { fn(1); res(); return; }
          var t0 = performance.now(), id;
          function f(now) { var p = Math.min(1, (now - t0) / dur); fn((ez || ease)(p)); if (p < 1 && S && S.ctx === ctx) { id = requestAnimationFrame(f); rafs.push(id); } else res(); }
          id = requestAnimationFrame(f); rafs.push(id);
        });
      },
      loop: function (fn) {
        var id, alive = true, t0 = performance.now();
        function f(now) { if (!alive || !S || S.ctx !== ctx) return; if (!document.hidden) fn((now - t0) / 1000); id = requestAnimationFrame(f); }
        id = requestAnimationFrame(f); leaves.push(function () { alive = false; cancelAnimationFrame(id); });
      },
      onLeave: function (fn) { leaves.push(fn); },
      done: function () { if (ctx.isDone && sec.classList.contains('rx-done')) return; ctx.isDone = true; sec.classList.add('rx-done'); paintHint(); },
      count: function (el, to, dur, fmt) { fmt = fmt || n; return ctx.tween(dur, function (p) { el.textContent = fmt(to * p); }, easeOut); },
      leave: function () { timers.forEach(clearTimeout); rafs.forEach(cancelAnimationFrame); leaves.forEach(function (f) { try { f(); } catch (e) {} }); }
    };
    return ctx;
  }
  function pagesFor(M) { return PAGES.filter(function (p) { return !p.needs || p.needs(M); }); }

  function go(i, dir) {
    if (!S) return;
    var list = S.pages; i = Math.max(0, Math.min(list.length - 1, i));
    if (S.ctx && S.i === i) return;
    var page = list[i], stage = S.stage, old = S.sec, oldCtx = S.ctx;
    if (oldCtx) oldCtx.leave();
    var sec = document.createElement('section');
    sec.className = 'rx-p rx-p-' + page.id + (reduced() ? ' rx-still' : '');
    sec.setAttribute('aria-label', page.title);
    stage.appendChild(sec);
    S.i = i; S.sec = sec;
    S.root.setAttribute('data-page', page.id);
    S.root.classList.toggle('rx-light', !!page.light);
    var ctx = mkCtx(page, sec); S.ctx = ctx;
    try { page.mount(sec, ctx); }
    catch (e) { report('rx page failed', { page: page.id, e: String(e && e.stack || e).slice(0, 400) }); sec.innerHTML = '<div class="rx-fail">This page could not be drawn.</div>'; ctx.done(); }
    if (old) {
      old.classList.add(dir < 0 ? 'rx-out-back' : 'rx-out');
      sec.classList.add(dir < 0 ? 'rx-in-back' : 'rx-in');
      setTimeout(function () { old.remove(); }, reduced() ? 0 : 700);
    }
    paintProgress(); paintHint();
    if (S.devPanel) paintDev();
    try { history.replaceState(history.state, '', location.pathname + location.search + '#replay-' + page.id); } catch (e) {}
  }
  function next() {
    if (!S) return;
    var ctx = S.ctx, page = ctx && ctx.page;
    if (page && page.next && page.next(ctx)) return;
    if (ctx && !ctx.isDone) { nudge(); return; }
    if (S.i < S.pages.length - 1) { buzz('tap'); go(S.i + 1, 1); }
  }
  function prev() {
    if (!S) return;
    var ctx = S.ctx, page = ctx && ctx.page;
    if (page && page.prev && page.prev(ctx)) return;
    if (S.i > 0) { buzz('tap'); go(S.i - 1, -1); }
  }
  function nudge() { var b = $('.rx-wait', S.sec); if (b) { b.classList.remove('rx-nudge'); void b.offsetWidth; b.classList.add('rx-nudge'); } buzz('soft'); }

  function paintProgress() {
    var bar = S.bar; if (!bar) return;
    if (bar.children.length !== S.pages.length) bar.innerHTML = S.pages.map(function () { return '<i><b></b></i>'; }).join('');
    $$('i', bar).forEach(function (seg, k) { seg.className = k < S.i ? 'past' : k === S.i ? 'now' : ''; });
    S.root.querySelector('.rx-count').textContent = (S.i + 1) + ' / ' + S.pages.length;
  }
  function paintHint() {
    if (!S) return;
    var h = S.hint, ctx = S.ctx; if (!h || !ctx) return;
    h.classList.toggle('on', !!ctx.isDone && S.i < S.pages.length - 1 && !ctx.page.noHint);
  }

  function build() {
    var root = document.createElement('div');
    root.id = 'rx'; root.className = 'rx' + (S.M.demo ? ' rx-is-demo' : '');
    root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', 'VINALL Replay ' + S.M.label);
    root.innerHTML =
      '<div class="rx-stage"></div>' +
      '<div class="rx-top"><div class="rx-bar" aria-hidden="true"></div><div class="rx-topline">' +
        '<span class="rx-brand">VINALL <b>Replay ' + esc(S.M.label) + '</b></span>' +
        (S.M.demo ? '<span class="rx-demo" title="An invented listener with invented listening">Demo</span>' : '') +
        '<span class="rx-count" aria-hidden="true"></span>' +
        (S.dev ? '<button class="rx-devbtn" type="button" aria-label="Developer panel">Dev</button>' : '') +
        '<button class="rx-x" type="button" aria-label="Close Replay"><svg viewBox="0 0 24 24" width="17" height="17"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg></button>' +
      '</div></div>' +
      '<div class="rx-hint" aria-hidden="true"><span>Tap to continue</span><i></i></div>' +
      '<div class="rx-dev" hidden></div>';
    document.body.appendChild(root);
    S.root = root; S.stage = $('.rx-stage', root); S.bar = $('.rx-bar', root); S.hint = $('.rx-hint', root);
    $('.rx-x', root).addEventListener('click', function (e) { e.stopPropagation(); close(); });
    var db = $('.rx-devbtn', root); if (db) db.addEventListener('click', function (e) { e.stopPropagation(); S.devPanel = !S.devPanel; paintDev(); });

    // Tap zones + swipes. Anything interactive, or marked data-rx-hold, keeps its own gestures:
    // a held area turns the page on a plain tap, and keeps drags and taps on its own targets (S.consumed).
    var sx = 0, sy = 0, st = 0, moved = false;
    function own(t) { return t.closest && t.closest('button, a, input, label, .rx-dev, .rx-top, [data-rx-own]'); }
    function hold(t) { return t.closest && t.closest('[data-rx-hold]'); }
    var px = 0, py = 0;
    S.stage.addEventListener('pointerdown', function (e) { px = e.clientX; py = e.clientY; S.holdMoved = false; }, { passive: true });
    S.stage.addEventListener('pointermove', function (e) { if ((e.buttons || e.pointerType === 'touch') && hold(e.target) && (Math.abs(e.clientX - px) > 8 || Math.abs(e.clientY - py) > 8)) S.holdMoved = true; }, { passive: true });
    S.stage.addEventListener('touchstart', function (e) { var p = e.touches[0]; sx = p.clientX; sy = p.clientY; st = Date.now(); moved = false; S.holdMoved = false; }, { passive: true });
    S.stage.addEventListener('touchmove', function (e) { var p = e.touches[0]; if (Math.abs(p.clientX - sx) > 10 || Math.abs(p.clientY - sy) > 10) { moved = true; if (hold(e.target)) S.holdMoved = true; } }, { passive: true });
    S.stage.addEventListener('touchend', function (e) {
      if (own(e.target) || hold(e.target)) return;
      var p = e.changedTouches[0], dx = p.clientX - sx, dy = p.clientY - sy;
      if (moved && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.3 && Date.now() - st < 700) { S.swiped = Date.now(); if (dx < 0) next(); else prev(); }
    }, { passive: true });
    S.stage.addEventListener('click', function (e) {
      if (own(e.target) || (S.swiped && Date.now() - S.swiped < 400)) return;
      if (hold(e.target) && (S.holdMoved || (S.consumed && Date.now() - S.consumed < 400))) return;
      var w = S.stage.getBoundingClientRect().width;
      if (e.clientX < w * 0.28) prev(); else next();
    });
    S.key = function (e) {
      if (e.target && /^(INPUT|TEXTAREA)$/.test(e.target.tagName) && e.key !== 'Escape') return;
      if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); next(); }
      else if (e.key === 'ArrowLeft') prev();
      else if (e.key === 'Escape') close();
    };
    document.addEventListener('keydown', S.key);
    document.documentElement.classList.add('rx-open');
  }

  function paintDev() {
    var box = $('.rx-dev', S.root); if (!box) return;
    box.hidden = !S.devPanel; if (!S.devPanel) return;
    var api = S.worldApi, fps = api && api.fps ? Math.round(api.fps()) : null;
    box.innerHTML = '<div class="rx-dev-h">Replay developer panel <small>Lab only</small></div>' +
      '<div class="rx-dev-g"><b>Jump to page</b>' + S.pages.map(function (p, k) { return '<button type="button" data-p="' + k + '" class="' + (k === S.i ? 'on' : '') + '">' + (k + 1) + '. ' + esc(p.title) + '</button>'; }).join('') + '</div>' +
      '<div class="rx-dev-g"><b>Listening world</b>' + Object.keys(WD.WORLDS).map(function (id) { return '<button type="button" data-w="' + id + '" class="' + (id === worldId() ? 'on' : '') + '">' + esc(WD.WORLDS[id].name) + (id === S.M.world ? ' · assigned' : '') + '</button>'; }).join('') + '</div>' +
      '<div class="rx-dev-g"><b>Options</b><button type="button" data-o="rm" class="' + (S.forceReduced ? 'on' : '') + '">Reduced motion</button>' +
      '<button type="button" data-o="src">' + (S.M.demo ? 'Try my live data' : 'Back to demo data') + '</button>' +
      '<button type="button" data-o="reset">Clear guesses</button></div>' +
      '<div class="rx-dev-n">World scores: ' + S.M.worlds.map(function (w) { return esc(w.id) + ' ' + w.score.toFixed(2); }).join(' · ') +
      (fps != null ? '<br>World fps: ' + fps : '') + '<br>Rows: ' + n(S.M.plays) + ' plays · ' + n(S.M.songCount) + ' songs · ' + n(S.M.universe.total) + ' artists' + (S.M.truncated ? ' · TRUNCATED' : '') +
      '<br>Discovery: ' + (S.M.universe.discoveryValid ? n(S.M.universe.fresh) + ' new' : 'not claimed (history too short)') + ' · genre basis: ' + S.M.genreBasis + (S.M.genreCoverage != null ? ' ' + Math.round(S.M.genreCoverage * 100) + '%' : '') + '</div>';
    box.onclick = function (e) {
      e.stopPropagation();
      var b = e.target.closest('button'); if (!b) return;
      if (b.dataset.p) { S.ctx && S.ctx.leave(); S.ctx = null; go(+b.dataset.p, 1); }
      else if (b.dataset.w) { S.worldOverride = b.dataset.w; var wi = S.pages.findIndex(function (p) { return p.id === 'world'; }); S.ctx && S.ctx.leave(); S.ctx = null; go(wi, 1); }
      else if (b.dataset.o === 'rm') { S.forceReduced = !S.forceReduced; var k = S.i; S.ctx && S.ctx.leave(); S.ctx = null; go(k, 1); }
      else if (b.dataset.o === 'src') { var demo = !S.M.demo, at = S.pages[S.i].id; close(true); open({ demo: demo, page: at, dev: true }); return; }
      else if (b.dataset.o === 'reset') { S.guess = {}; }
      paintDev();
    };
  }
  function worldId() { return S.worldOverride || S.M.world; }

  function close(silent) {
    if (!S) return;
    if (S.ctx) S.ctx.leave();
    document.removeEventListener('keydown', S.key);
    var root = S.root; S = null;
    document.documentElement.classList.remove('rx-open');
    if (root) { root.classList.add('rx-closing'); setTimeout(function () { root.remove(); }, silent ? 0 : 420); }
    try { if (/^#replay-/.test(location.hash)) history.replaceState(history.state, '', location.pathname + location.search); } catch (e) {}
    if (!silent && window.RX_STANDALONE) setTimeout(function () { open({ demo: true }); }, 460);
    if (window.Replay && Replay.renderHome && window.currentMode === 'replay') try { Replay.renderHome(); } catch (e) {}
  }

  function liveSrc(year) {
    var c = SRC_CACHE[year];
    if (c && Date.now() - c.at < 10 * 60000) return c.p;
    var p = D.live(year);
    SRC_CACHE[year] = { at: Date.now(), p: p };
    p.catch(function () { delete SRC_CACHE[year]; });
    return p;
  }

  /* open({ demo, year, page, world, dev }) */
  function open(opts) {
    opts = opts || {};
    if (S) close(true);
    var year = opts.year || new Date().getFullYear();
    var src = opts.demo === false ? liveSrc(year).catch(function (e) { report('rx live read failed', { e: String(e) }); return D.demo(year).then(function (d) { d.liveFailed = true; return d; }); }) : D.demo(year);
    return Promise.resolve(src).then(function (s) {
      var M;
      try { M = D.compute(s, { kind: 'year' }); }
      catch (e) {
        if (s.demo) throw e;
        report('rx live compute failed', { e: String(e && e.stack || e).slice(0, 400) });
        return D.demo(year).then(function (d) { var m2 = D.compute(d); m2.fallbackWhy = 'We couldn’t build your own Replay just now, so this is a demo.'; return m2; });
      }
      if (s.liveFailed) M.fallbackWhy = 'We couldn’t reach your listening just now, so this is a demo.';
      // Live with nothing to say at all: be honest and show the demo, saying why.
      // A year of listening with few ratings is still a Replay: rating pages drop out on their own.
      if (!M.demo && !M.hasListening && M.ratedCount < 5) {
        return D.demo(year).then(function (d) { var m2 = D.compute(d); m2.fallbackWhy = 'Import your Spotify history or rate a few albums to make your own. This is a demo.'; return m2; });
      }
      return M;
    }).then(function (M) {
      if (opts.name) M.name = opts.name;
      S = { M: M, i: -1, guess: {}, dev: opts.dev || isDev(), worldOverride: opts.world || null };
      S.pages = pagesFor(M);
      build();
      var at = 0; if (opts.page) { var k = S.pages.findIndex(function (p) { return p.id === opts.page; }); if (k >= 0) at = k; }
      go(at, 1);
      buzz('soft');
    }).catch(function (e) { report('rx open failed', { e: String(e && e.stack || e).slice(0, 400) }); });
  }

  /* ================================================================
     STAGES
     ================================================================ */
  var PAGES = [];
  function page(p) { PAGES.push(p); }

  /* 1 ─ Opening titles. A beam of light opens the frame; the year rises
     through it, its digits lit by the colours of the listener's own genres;
     their artists drift past behind, set in hairline type. */
  page({ id: 'intro', title: 'Your Replay', noHint: true, mount: function (sec, ctx) {
    var M = ctx.M, yr = String(M.year);
    var cols = M.genres.slice(0, 4).map(function (g) { return g.color; }); while (cols.length < 3) cols.push(['#ffb340', '#ff5a7a', '#7aa2ff'][cols.length]);
    var names = (M.universe.list.length ? M.universe.list : M.topAlbums).slice(0, 18).map(function (a) { return a.name; });
    var rowsHtml = [0, 1, 2, 3].map(function (r) {
      var set = names.filter(function (x, k) { return k % 4 === r; }); if (!set.length) set = ['VINALL'];
      var line = set.concat(set).concat(set).map(esc).join('<i>·</i>');
      return '<div class="rxi-row" style="--r:' + r + ';--d:' + (r % 2 ? -1 : 1) + '"><span>' + line + '</span><span aria-hidden="true">' + line + '</span></div>';
    }).join('');
    var span = M.hasListening ? pl(M.activeDays, 'day') + ' of music' : pl(M.ratedCount, 'album') + ' rated';
    sec.innerHTML =
      '<div class="rxi" style="--g1:' + cols[0] + ';--g2:' + cols[1] + ';--g3:' + cols[2] + '">' +
        '<div class="rxi-names" aria-hidden="true">' + rowsHtml + '</div>' +
        '<div class="rxi-beam" aria-hidden="true"></div>' +
        '<div class="rxi-mid">' +
          '<p class="rxi-for">' + (M.name ? esc(M.name) + '’s' : 'Your') + ' year in music</p>' +
          '<h1 class="rxi-year" aria-label="' + yr + '">' + yr.split('').map(function (c, k) { return '<span style="--k:' + k + '"><b>' + c + '</b></span>'; }).join('') + '</h1>' +
          '<p class="rxi-word">Replay</p>' +
        '</div>' +
        '<div class="rxi-foot">' +
          '<p class="rxi-range"><span>' + esc(M.range) + '</span><span>' + esc(span) + '</span></p>' +
          (M.fallbackWhy ? '<p class="rxi-why">' + esc(M.fallbackWhy) + '</p>' : '') +
          (M.coverageNote ? '<p class="rxi-why">' + esc(M.coverageNote) + '.</p>' : '') +
          '<button type="button" class="rx-cta rxi-go"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M7 4.5v15l12.5-7.5z" fill="currentColor"/></svg>Play my year</button>' +
        '</div>' +
      '</div>';
    $('.rxi-go', sec).addEventListener('click', function (e) { e.stopPropagation(); buzz('press'); next(); });
    var y = $('.rxi-year', sec); fit(y, Math.min(innerWidth * 0.42, 220), 60);
    ctx.after(1500, function () { buzz('soft'); });
  } });

  /* 2 ─ Minutes: the year as a waveform. Every day is a bar, mirrored about
     the line like the groove of a record; a playhead draws it through the
     seasons while the number climbs. Then the finger can read any day. */
  function seasonColor(f) {
    // Jan ice → spring green → July gold → autumn ember → Dec violet
    var stops = [[0, [122, 162, 255]], [0.25, [92, 214, 170]], [0.52, [255, 190, 80]], [0.78, [255, 106, 74]], [1, [180, 120, 255]]];
    for (var i = 1; i < stops.length; i++) if (f <= stops[i][0]) { var a = stops[i - 1], b = stops[i], t = (f - a[0]) / (b[0] - a[0]); return [0, 1, 2].map(function (k) { return Math.round(a[1][k] + (b[1][k] - a[1][k]) * t); }); }
    return stops[stops.length - 1][1];
  }
  page({ id: 'minutes', title: 'Minutes listened', needs: function (M) { return M.hasListening; }, mount: function (sec, ctx) {
    var M = ctx.M, days = Math.floor(M.minutes / 1440), hrs = Math.floor((M.minutes % 1440) / 60);
    var maxDay = Math.max.apply(null, M.byDay) || 1, N = M.byDay.length;
    sec.innerHTML =
      '<div class="rxm">' +
        '<p class="rx-kicker">Minutes listened</p>' +
        '<div class="rxm-num"><b class="rxm-count">' + n(M.minutes) + '</b></div>' +
        '<p class="rxm-unit"><span class="rxm-word">minutes</span><span class="rxm-when">1 Jan</span></p>' +
        '<div class="rxm-wave" data-rx-hold><canvas></canvas><div class="rxm-pins"></div><div class="rxm-read" hidden></div></div>' +
        '<div class="rxm-months" aria-hidden="true">' + M.months.map(function (m) { return '<span>' + m.label.charAt(0) + '</span>'; }).join('') + '</div>' +
        '<div class="rxm-after">' +
          '<p class="rxm-line">That’s <em>' + (days ? pl(days, 'day') + (hrs ? ', ' + pl(hrs, 'hour') : '') : pl(hrs, 'hour')) + '</em> of music.</p>' +
          '<div class="rxm-facts">' +
            '<div><b>' + n(M.perDay) + '</b><span>minutes a day</span></div>' +
            '<div><b>' + n(M.bestDay.min) + '</b><span>on ' + esc(M.bestDay.date) + ', your biggest day</span></div>' +
            '<div><b>' + n(M.streak) + '</b><span>days in a row, your longest run</span></div>' +
          '</div>' +
        '</div>' +
      '</div>';
    var count = $('.rxm-count', sec), when = $('.rxm-when', sec), wave = $('.rxm-wave', sec), cv = $('canvas', wave), g = cv.getContext('2d');
    fit(count, Math.min(innerWidth * 0.27, 150), 36);
    var dpr = Math.min(2, window.devicePixelRatio || 1), W = 0, H = 0;
    function size() { var r = wave.getBoundingClientRect(); W = r.width; H = r.height; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    size();
    var cols = []; for (var i = 0; i < N; i++) cols.push(seasonColor(i / Math.max(1, N - 1)));
    // Pins: milestones and the biggest day, placed over the bars.
    var pins = $('.rxm-pins', sec);
    pins.innerHTML = M.milestones.map(function (m, k) {
      var x = (m.i + 0.5) / N * 100, peak = m.kind === 'peak';
      return '<div class="rxm-pin' + (peak ? ' peak' : '') + (x > 72 ? ' left' : '') + '" data-i="' + m.i + '" style="--x:' + x.toFixed(2) + '%;--lvl:' + (k % 2) + '"><b>' + esc(peak ? 'Biggest day' : m.label) + '</b><span>' + esc(m.date) + '</span></div>';
    }).join('');
    var pinEls = $$('.rxm-pin', sec), lit = {};
    function draw(p, scrubAt) {
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
      var mid = H * 0.7, bw = W / N, head = p * N;
      for (var i = 0; i < N; i++) {
        var v = M.byDay[i] / maxDay, h = Math.max(1, Math.pow(v, 0.75) * mid * 0.62), x = i * bw;
        var on = i < head, c = cols[i];
        var a = on ? 0.95 : 0.10; if (scrubAt != null) a = Math.abs(i - scrubAt) < 0.6 ? 1 : 0.32;
        g.fillStyle = 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')';
        g.fillRect(x + bw * 0.12, mid - h, Math.max(0.6, bw * 0.76), h);
        g.fillStyle = 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a * 0.28 + ')';
        g.fillRect(x + bw * 0.12, mid + 1.5, Math.max(0.6, bw * 0.76), Math.min(H - mid - 2, h * 0.4));
      }
      g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(0, mid, W, 1);
      if (p < 1 && scrubAt == null) { var hx = head * bw; var gr = g.createLinearGradient(hx - 40, 0, hx, 0); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(255,255,255,.35)'); g.fillStyle = gr; g.fillRect(hx - 40, 0, 40, H); g.fillStyle = '#fff'; g.fillRect(hx, mid - mid * 0.66, 1.5, mid * 0.66 + (H - mid) * 0.8); }
    }
    function at(p) {
      var fi = Math.min(N - 1, Math.floor(p * N)), v = M.cumMs[fi] / 60000;
      draw(p);
      count.textContent = n(p >= 1 ? M.minutes : v);
      var dt = new Date(M.from + fi * 864e5); when.textContent = p >= 1 ? 'in ' + M.label : 'by ' + dt.getDate() + ' ' + D.MON[dt.getMonth()];
      pinEls.forEach(function (el) { var k = +el.dataset.i; if (k <= fi && !lit[k]) { lit[k] = 1; el.classList.add('on'); buzz(el.classList.contains('peak') ? 'press' : 'soft'); } });
    }
    count.textContent = '0'; at(0);
    var drawn = false;
    ctx.after(600, function () {
      ctx.tween(5600, at, function (p) { return p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2; }).then(function () {
        drawn = true; at(1); sec.classList.add('rx-final'); buzz('big'); ctx.done();
      });
    });
    var read = $('.rxm-read', sec);
    function scrub(e) {
      if (!drawn) return; var r = wave.getBoundingClientRect(), pt = e.touches ? e.touches[0] : e;
      var f = Math.max(0, Math.min(0.9999, (pt.clientX - r.left) / r.width)), i = Math.floor(f * N);
      draw(1, i); var dt = new Date(M.from + i * 864e5);
      read.hidden = false; read.style.setProperty('--x', ((i + 0.5) / N * 100).toFixed(2) + '%');
      read.innerHTML = '<b>' + n(M.byDay[i]) + ' min</b><span>' + dt.getDate() + ' ' + D.MON[dt.getMonth()] + '</span>';
      sec.classList.add('rx-scrub');
    }
    function rel() { if (drawn) { draw(1); read.hidden = true; sec.classList.remove('rx-scrub'); } }
    wave.addEventListener('pointermove', function (e) { if (e.buttons || e.pointerType === 'touch') scrub(e); });
    wave.addEventListener('pointerdown', scrub);
    wave.addEventListener('touchmove', scrub, { passive: true });
    wave.addEventListener('pointerleave', rel); wave.addEventListener('touchend', rel); wave.addEventListener('pointerup', rel);
    var ro = function () { size(); draw(drawn ? 1 : 0); }; window.addEventListener('resize', ro); ctx.onLeave(function () { window.removeEventListener('resize', ro); });
  } });

  /* 3 ─ Your Sound: a colour-split pressing seen edge-on. Genres are bands in
     proportion; anything under 4% is gathered into one band that names them,
     so a 0.4% genre is never a sliver nobody can read. */
  page({ id: 'genres', title: 'Your sound', needs: function (M) { return M.genres.length > 0; }, mount: function (sec, ctx) {
    var M = ctx.M, all = M.genres, big = all.filter(function (g, k) { return k < 5 && g.share >= 0.04; }), tail = all.filter(function (g) { return big.indexOf(g) < 0; });
    var bands = big.slice();
    if (tail.length) bands.push({ id: 'tail', name: tail.length === 1 ? tail[0].name : 'And ' + tail.length + ' more', color: '#5b5b63', share: tail.reduce(function (s, g) { return s + g.share; }, 0), tail: tail });
    var lead = all[0], pct = Math.round(lead.share * 100);
    var basis = M.genreBasis === 'ratings' ? 'From the albums you rated' : 'Weighted by minutes' + (M.genreCoverage != null && M.genreCoverage < 0.9 ? ' · ' + Math.round(M.genreCoverage * 100) + '% of your listening is by artists you’ve rated' : '');
    sec.innerHTML =
      '<div class="rxs">' +
        '<p class="rx-kicker">Your sound</p>' +
        '<h2 class="rxs-h"><span class="rxs-pct">' + pct + '%</span><em style="color:' + lead.color + '">' + esc(lead.name) + '</em></h2>' +
        '<div class="rxs-split">' + bands.map(function (b, k) {
          var p = b.share * 100, small = p < 9;
          return '<div class="rxs-band' + (small ? ' small' : '') + (b.tail ? ' tail' : '') + '" style="--c:' + b.color + ';--f:' + Math.max(b.share, 0.035).toFixed(4) + ';--k:' + k + '">' +
            '<span class="rxs-n">' + esc(b.name) + '</span>' +
            '<span class="rxs-a">' + esc(b.tail ? b.tail.map(function (t) { return t.name + ' ' + (t.share < 0.01 ? '<1' : Math.round(t.share * 100)) + '%'; }).join(' · ') : (b.top || '')) + '</span>' +
            '<b class="rxs-p">' + (p < 1 ? '<1' : Math.round(p)) + '%</b></div>';
        }).join('') + '</div>' +
        '<p class="rxs-foot">' + esc(basis) + '</p>' +
      '</div>';
    var bandEls = $$('.rxs-band', sec);
    bandEls.forEach(function (b, k) { ctx.after(500 + k * 420, function () { b.classList.add('in'); buzz(k ? 'soft' : 'press'); }); });
    ctx.after(500 + bandEls.length * 420 + 400, function () { sec.classList.add('rx-final'); ctx.done(); });
  } });

  /* 4 ─ The Critic: a newspaper review of the listener. First a guess, set on
     a ruled scale; then the verdict, set in type. */
  page({ id: 'critic', title: 'The Critic', wait: true, light: true, needs: function (M) { return M.critic.n >= 3; }, mount: function (sec, ctx) {
    var M = ctx.M, C = M.critic, prior = S.guess.critic, maxD = Math.max.apply(null, C.dist) || 1, LO = 30;
    function X(v) { return ((Math.max(LO, Math.min(100, v)) - LO) / (100 - LO) * 100).toFixed(2) + '%'; }
    var ch = C.changed[0];
    sec.innerHTML =
      '<div class="rxc">' +
        '<header class="rxc-mast"><span>The Critic</span><span>' + esc(M.label) + ' review</span></header>' +
        '<div class="rxc-ask">' +
          '<h2 class="rxc-q">What’s your <em>average score</em>?</h2>' +
          '<p class="rxc-sub">Across the ' + pl(C.n, 'album') + ' you rated this year.</p>' +
          '<div class="rxc-dial"><span class="rxc-gv">70</span></div>' +
          '<div class="rxc-rule" data-rx-own><div class="rxc-ticks">' + [30, 40, 50, 60, 70, 80, 90, 100].map(function (t) { return '<i style="--x:' + X(t) + '"><span>' + t + '</span></i>'; }).join('') + '</div>' +
            '<input class="rx-range" type="range" min="30" max="100" step="1" value="70" aria-label="Your guess at your average score"></div>' +
          '<div class="rxc-btns"><button type="button" class="rx-skip">Skip</button><button type="button" class="rx-cta rx-wait">Lock it in</button></div>' +
        '</div>' +
        '<div class="rxc-res" hidden>' +
          '<div class="rxc-top"><div class="rxc-avg"><b class="rxc-av">0.0</b><span>average score</span></div><p class="rxc-you"></p></div>' +
          '<div class="rxc-scale"><div class="rxc-line"></div>' +
            (C.community != null ? '<i class="rxc-mk room" style="--x:' + X(C.community) + '"><span>VINALL ' + C.community.toFixed(1) + '</span></i>' : '') +
            '<i class="rxc-mk guess"><span>Your guess</span></i>' +
            '<i class="rxc-mk you" style="--x:' + X(C.avg) + '"><span>You</span></i>' +
            '<div class="rxc-ends"><span>30 · harsher</span><span>kinder · 100</span></div></div>' +
          '<h3 class="rxc-persona">' + esc(C.persona.name) + '</h3><p class="rxc-pl">' + esc(C.persona.line) + '</p>' +
          '<div class="rxc-hist" aria-label="How your scores spread">' + C.dist.map(function (v, k) { return '<div class="' + (k === C.mode ? 'mode' : '') + '" style="--h:' + (v / maxD).toFixed(3) + ';--k:' + k + '"><b>' + (v || '') + '</b><i></i><span>' + (k === 9 ? '90+' : k * 10) + '</span></div>'; }).join('') + '</div>' +
          '<div class="rxc-facts">' +
            '<div><b>' + C.perfect.length + '</b><span>' + (C.perfect.length === 1 ? 'perfect score' : 'perfect scores') + (C.perfect.length ? ': ' + esc(C.perfect.slice(0, 2).map(function (a) { return a.name; }).join(', ')) + (C.perfect.length > 2 ? ' and more' : '') : '') + '</span></div>' +
            (ch ? '<div><b>' + ch.from + '→' + ch.to + '</b><span>changed your mind on ' + esc(ch.name) + '</span></div>' : (C.lowest ? '<div><b>' + C.lowest.score + '</b><span>your lowest: ' + esc(C.lowest.name) + '</span></div>' : '')) +
          '</div>' +
        '</div>' +
      '</div>';
    var rng = $('.rx-range', sec), gv = $('.rxc-gv', sec), lastV = 70;
    rng.addEventListener('input', function () { gv.textContent = rng.value; if (Math.abs(rng.value - lastV) >= 5) { lastV = +rng.value; buzz('tap'); } });
    function reveal(guess) {
      var ask = $('.rxc-ask', sec), res = $('.rxc-res', sec);
      if (guess != null) S.guess.critic = { guess: guess, actual: C.avg };
      ask.classList.add('rx-gone'); ask.hidden = true; res.hidden = false; sec.classList.add('rxc-on');
      var gm = $('.rxc-mk.guess', sec);
      if (guess != null) {
        gm.style.setProperty('--x', X(guess));
        var off = Math.round(Math.abs(guess - C.avg));
        $('.rxc-you', sec).innerHTML = 'You guessed <b>' + guess + '</b>. ' + (off <= 2 ? 'Spot on.' : guess < C.avg ? 'Kinder than you think, by ' + off + '.' : 'Tougher than you think, by ' + off + '.');
      } else { gm.remove(); $('.rxc-you', sec).textContent = pl(C.n, 'album') + ', ' + (C.sd ? '±' + Math.round(C.sd) + ' either side.' : ''); }
      ctx.after(300, function () {
        ctx.count($('.rxc-av', sec), C.avg, 1800, function (v) { return (Math.round(v * 10) / 10).toFixed(1); }).then(function () { buzz('big'); sec.classList.add('rx-final'); ctx.done(); });
      });
    }
    $('.rx-wait', sec).addEventListener('click', function (e) { e.stopPropagation(); buzz('press'); reveal(+rng.value); });
    $('.rx-skip', sec).addEventListener('click', function (e) { e.stopPropagation(); reveal(null); });
    if (prior) { rng.value = prior.guess; gv.textContent = prior.guess; reveal(prior.guess); }
  } });

  /* Guessing stages share one board and one countdown reveal. */
  function guessPage(cfg) {
    return { id: cfg.id, title: cfg.title, wait: true, needs: cfg.needs, mount: function (sec, ctx) {
      var M = ctx.M, G = cfg.data(M), board = G.board, answer = G.answer, want = answer.length, chosen = [];
      var prior = S.guess[cfg.id], top = answer[0], maxV = cfg.value(top) || 1;
      sec.innerHTML =
        '<div class="rxg rxg-' + cfg.id + '" style="--c:' + famColor(top.fam) + '">' +
          '<div class="rxg-ask">' +
            '<p class="rx-kicker">' + esc(cfg.kicker) + '</p>' +
            '<h2 class="rxg-h">' + cfg.ask + '</h2>' +
            '<div class="rxg-board" style="--rows:' + Math.ceil(board.length / 2) + '">' + board.map(function (x, k) {
              return '<button type="button" class="rxg-pick" data-k="' + k + '" style="--k:' + k + '" aria-pressed="false" aria-label="' + esc(x.name + ', ' + x.artist) + '">' + sleeve(x, { single: cfg.id === 'songs' }) + '<i class="rxg-tick"></i></button>';
            }).join('') + '</div>' +
            '<div class="rxg-bar"><button type="button" class="rx-skip">Skip</button><span class="rxg-n">Pick ' + want + '</span><button type="button" class="rx-cta rx-wait" disabled>Reveal</button></div>' +
          '</div>' +
          '<div class="rxg-res" hidden>' +
            '<p class="rx-kicker">' + esc(cfg.resKicker) + '</p>' +
            '<ol class="rxg-rank">' + answer.map(function (a, i) {
              var v = cfg.value(a);
              return '<li class="rxg-r rxg-r' + (i + 1) + '" data-r="' + (i + 1) + '" style="--w:' + (v / maxV).toFixed(3) + '">' +
                '<span class="rxg-no">' + (i + 1) + '</span>' + (i === 0 ? sleeve(a, { single: cfg.id === 'songs', text: false }) : '') +
                '<span class="rxg-t"><b>' + esc(a.name) + '</b><span>' + esc(a.artist) + (a.score != null ? ' · you rated it ' + a.score + (cfg.id === 'songs' ? '/10' : '') : '') + '</span>' +
                  '<em><i class="rxg-meter"><i></i></i><span class="rxg-cnt" data-v="' + v + '">0</span> ' + cfg.unit + '</em><i class="rxg-stamp"></i></span>' +
                (cfg.id === 'songs' ? '<button type="button" class="rxg-add" data-i="' + i + '" aria-label="Add ' + esc(a.name) + ' to your all-time top 10">' + (inAllTime(a) ? 'In all-time' : '+ All-time') + '</button>' : '') +
              '</li>';
            }).join('') + '</ol>' +
            '<p class="rxg-score"></p>' +
          '</div>' +
        '</div>';
      var btn = $('.rx-wait', sec), cnt = $('.rxg-n', sec);
      $$('.rxg-pick', sec).forEach(function (el) {
        el.addEventListener('click', function (e) {
          e.stopPropagation();
          var k = +el.dataset.k, at = chosen.indexOf(k);
          if (at >= 0) { chosen.splice(at, 1); el.classList.remove('on'); el.setAttribute('aria-pressed', 'false'); buzz('tap'); }
          else if (chosen.length < want) { chosen.push(k); el.classList.add('on'); el.setAttribute('aria-pressed', 'true'); buzz('press'); }
          else { buzz('warn'); el.classList.remove('rx-shake'); void el.offsetWidth; el.classList.add('rx-shake'); return; }
          $$('.rxg-pick', sec).forEach(function (p) { var j = chosen.indexOf(+p.dataset.k); p.querySelector('.rxg-tick').textContent = j >= 0 ? j + 1 : ''; });
          cnt.textContent = chosen.length === want ? 'Ready' : chosen.length + ' of ' + want; btn.disabled = chosen.length !== want;
          sec.classList.toggle('rxg-full', chosen.length === want);
        });
      });
      function reveal(picks) {
        var hits = 0, guessed = picks ? picks.map(function (k) { return board[k]; }) : [];
        if (picks) answer.forEach(function (a) { if (guessed.indexOf(a) >= 0) hits++; });
        if (picks) S.guess[cfg.id] = { picks: picks.slice(), hits: hits, of: want };
        var ask = $('.rxg-ask', sec); ask.hidden = true;
        $('.rxg-res', sec).hidden = false; sec.classList.add('rxg-on');
        var rows = $$('.rxg-r', sec);
        rows.forEach(function (li, i) { var a = answer[i]; if (picks) li.classList.add(guessed.indexOf(a) >= 0 ? 'hit' : 'miss'); $('.rxg-stamp', li).textContent = picks ? (guessed.indexOf(a) >= 0 ? 'Called it' : 'Missed') : ''; });
        // Countdown: the lowest rank first, number one last and loudest.
        var order = rows.slice().reverse(), gap = cfg.id === 'albums' ? 1050 : 720;
        order.forEach(function (li, j) {
          ctx.after(420 + j * gap + (j === order.length - 1 ? 380 : 0), function () {
            li.classList.add('in');
            var c = $('.rxg-cnt', li); if (c) ctx.count(c, +c.dataset.v, 1000);
            buzz(li.dataset.r === '1' ? 'big' : li.classList.contains('hit') ? 'good' : 'soft');
            if (j === order.length - 1) ctx.after(1100, function () {
              $('.rxg-score', sec).innerHTML = picks ? '<b>' + hits + ' of ' + want + '</b> ' + cfg.verdict(hits, want) : 'Next time, guess first.';
              sec.classList.add('rx-final'); ctx.done();
            });
          });
        });
        if (cfg.id === 'songs') $$('.rxg-add', sec).forEach(function (b) {
          if (b.textContent === 'In all-time') b.classList.add('on');
          b.addEventListener('click', function (e) { e.stopPropagation(); var a = answer[+b.dataset.i]; addAllTime({ id: a.id, name: a.name, artist: a.artist, album: a.album }, b); });
        });
      }
      btn.addEventListener('click', function (e) { e.stopPropagation(); if (chosen.length === want) { buzz('press'); reveal(chosen); } });
      $('.rx-skip', sec).addEventListener('click', function (e) { e.stopPropagation(); reveal(null); });
      if (prior) { chosen = prior.picks.slice(); reveal(prior.picks); }
    } };
  }

  /* 5 ─ Top three albums */
  page(guessPage({
    id: 'albums', title: 'Top three albums', kicker: 'Guess your top three', resKicker: 'Your most played albums',
    needs: function (M) { return !!M.guessAlbums; }, data: function (M) { return M.guessAlbums; },
    ask: 'Three albums owned your year. <em>Which three?</em>', unit: 'minutes',
    value: function (a) { return a.min; },
    verdict: function (h) { return ['— the numbers had other plans.', '— one for the instincts.', '— sharp ears.', '— you knew all along.'][h]; }
  }));

  /* 6 ─ Top five songs */
  page(guessPage({
    id: 'songs', title: 'Top five songs', kicker: 'Guess your top five', resKicker: 'Your most played songs',
    needs: function (M) { return !!M.guessSongs; }, data: function (M) { return M.guessSongs; },
    ask: 'Five songs you couldn’t stop playing. <em>Name them.</em>', unit: 'plays',
    value: function (s) { return s.plays; },
    verdict: function (h, w) { return h >= w - 1 ? '— you know exactly what you’re like.' : h >= 2 ? '— close enough to hum along.' : '— your thumb has a mind of its own.'; }
  }));

  function demoRanks() { try { return JSON.parse(localStorage.getItem(DEMO_RANK_KEY)) || []; } catch (e) { return []; } }
  function inAllTime(s) { return S && S.M.demo && demoRanks().some(function (x) { return x.name === s.name && x.artist === s.artist; }); }
  function addAllTime(item, btn) {
    if (btn.classList.contains('on')) return;
    function ok(msg) { btn.classList.add('on'); btn.textContent = msg || 'In all-time'; buzz('good'); }
    if (S.M.demo) {
      var list = demoRanks(); if (list.length >= 10) { btn.textContent = 'Top 10 full'; buzz('warn'); return; }
      list.push({ name: item.name, artist: item.artist, album: item.album }); try { localStorage.setItem(DEMO_RANK_KEY, JSON.stringify(list)); } catch (e) {}
      ok('Added · #' + list.length); return;
    }
    if (!window.Fav || !Fav.addTo) { btn.textContent = 'Open Favourites to add'; return; }
    btn.textContent = 'Adding…';
    Fav.addTo('all', item).then(function (r) {
      if (r === true) ok('Added');
      else if (r === 'dupe') ok('Already there');
      else if (r === 'full') { btn.textContent = 'Top 10 full'; buzz('warn'); }
      else btn.textContent = '+ All-time';
    });
  }

  /* 7 ─ The Verdict: ears against pen. One chart, four quadrants that are named
     in plain words, and the findings walked through one at a time. */
  page({ id: 'verdict', title: 'The Verdict', needs: function (M) { return !!M.verdict && M.verdict.n >= 6; }, mount: function (sec, ctx) {
    var V = ctx.M.verdict, step = -1, cases = [];
    function morePlayedThan(a) { var below = V.pts.filter(function (p) { return p.min < a.min; }).length; return Math.round(below / Math.max(1, V.pts.length - 1) * 100); }
    if (V.guilty[0]) cases.push({ k: 'guilty', tag: 'Guilty pleasure', a: V.guilty[0], big: n(V.guilty[0].min), unit: 'minutes', small: 'You rated it <b>' + V.guilty[0].score + '</b>, and played it more than ' + morePlayedThan(V.guilty[0]) + '% of the albums you rated.' });
    if (V.shelf[0]) cases.push({ k: 'shelf', tag: 'Loved from a distance', a: V.shelf[0], big: String(V.shelf[0].score), unit: 'your score', small: V.shelf[0].min ? 'Played for just <b>' + n(V.shelf[0].min) + ' minutes</b> all year.' : 'Not played once this year. Respect, from a distance.' });
    if (V.trueLove) cases.push({ k: 'love', tag: 'The real thing', a: V.trueLove, big: n(V.trueLove.min), unit: 'minutes', small: 'Rated <b>' + V.trueLove.score + '</b> and played like it.' });
    var spot = {}; cases.forEach(function (c) { spot[c.a.name] = c.k; });
    var maxMin = Math.max.apply(null, V.pts.map(function (p) { return p.min; })) || 1;
    function pct(arr, v) { var lo = 0, eq = 0; arr.forEach(function (x) { if (x < v) lo++; else if (x === v) eq++; }); return (lo + eq / 2) / arr.length; }
    var mins = V.pts.map(function (p) { return p.min; }), scs = V.pts.map(function (p) { return p.score; });
    sec.innerHTML =
      '<div class="rxv">' +
        '<p class="rx-kicker">The Verdict</p>' +
        '<h2 class="rxv-h">What you <em>play</em> vs what you <em>rate</em></h2>' +
        '<div class="rxv-plot" data-rx-hold>' +
          '<div class="rxv-q q1"><span>Loved &amp; played</span></div><div class="rxv-q q2"><span>Loved, rarely played</span></div><div class="rxv-q q3"><span>Passed through</span></div><div class="rxv-q q4"><span>Guilty pleasures</span></div>' +
          '<span class="rxv-ax x">← less played · more played →</span>' +
          V.pts.map(function (p, k) {
            var hs = h32(p.name), x = 6 + pct(mins, p.min) * 88 + ((hs % 7) - 3) * 0.5, y = 94 - pct(scs, p.score) * 88 + (((hs >> 4) % 7) - 3) * 0.6, r = 6 + Math.sqrt(p.min / maxMin) * 12;
            return '<i class="rxv-dot' + (spot[p.name] ? ' sp sp-' + spot[p.name] : '') + '" data-name="' + esc(p.name) + '" style="--x:' + x.toFixed(1) + '%;--y:' + y.toFixed(1) + '%;--r:' + r.toFixed(1) + 'px;--c:' + famColor(p.fam) + ';--d:' + (k * 18) + 'ms"><span>' + esc(p.name) + '<small>' + p.score + ' · ' + n(p.min) + ' min</small></span></i>';
          }).join('') +
        '</div>' +
        '<div class="rxv-cases">' + cases.map(function (c, k) {
          return '<div class="rxv-case rxv-' + c.k + '" data-k="' + k + '"><span class="rxv-tag">' + esc(c.tag) + '</span><div class="rxv-big"><b>' + c.big + '</b><small>' + esc(c.unit) + '</small></div><b class="rxv-a">' + esc(c.a.name) + '</b><span class="rxv-ar">' + esc(c.a.artist) + '</span><p>' + c.small + '</p></div>';
        }).join('') +
          '<div class="rxv-case rxv-sum" data-k="' + cases.length + '"><span class="rxv-tag">Ears vs pen</span><div class="rxv-big"><b><span class="rxv-agree">0</span>%</b><small>in agreement</small></div><p>' +
          (V.agree >= 62 ? 'You play what you rate. Your scores are a diary.' : V.agree >= 48 ? 'Mostly honest. A few records you’d rather we didn’t mention.' : 'Your ears and your scores disagree. We won’t tell anyone.') + '</p></div>' +
        '</div>' +
        '<div class="rxv-steps" aria-hidden="true">' + cases.concat([0]).map(function (c, k) { return '<i data-k="' + k + '"></i>'; }).join('') + '</div>' +
      '</div>';
    var plot = $('.rxv-plot', sec);
    plot.addEventListener('click', function (e) { var d = e.target.closest('.rxv-dot'); $$('.rxv-dot.tip', sec).forEach(function (x) { if (x !== d) x.classList.remove('tip'); }); if (d) { d.classList.toggle('tip'); buzz('tap'); S.consumed = Date.now(); } });
    function show(k) {
      step = k;
      $$('.rxv-case', sec).forEach(function (c) { c.classList.toggle('on', +c.dataset.k === k); });
      $$('.rxv-steps i', sec).forEach(function (c) { c.classList.toggle('on', +c.dataset.k <= k); });
      var c = cases[k];
      sec.classList.toggle('rxv-focus', !!c);
      $$('.rxv-dot', sec).forEach(function (d) { d.classList.toggle('focus', !!c && d.dataset.name === c.a.name); });
      if (!c) { ctx.count($('.rxv-agree', sec), V.agree, 1200); ctx.done(); buzz('big'); } else buzz('press');
    }
    ctx.after(1300, function () { show(0); });
    ctx._v = { get: function () { return step; }, max: cases.length, show: show };
  }, next: function (ctx) {
    var v = ctx._v; if (!v) return false;
    if (v.get() < v.max) { v.show(v.get() + 1); return true; }
    return false;
  }, prev: function (ctx) {
    var v = ctx._v; if (!v || v.get() <= 0) return false;
    v.show(v.get() - 1); return true;
  } });

  /* 8 ─ Artist Universe: a solar system with a structure you can read. Your
     number one is the sun; the next four orbit close and are named; the next
     eleven ride a middle orbit; the rest are the dust of the outer ring.
     Inner orbits turn faster; the plane is tilted so the system has depth;
     drag to spin it, tap any planet to read it. */
  page({ id: 'universe', title: 'Artist Universe', needs: function (M) { return M.universe.total >= 8; }, mount: function (sec, ctx) {
    var U = ctx.M.universe, sun = U.list[0];
    var tiers = [{ from: 1, to: 5, r: 0.36, sp: 0.16 }, { from: 5, to: 16, r: 0.62, sp: 0.09 }, { from: 16, to: 48, r: 0.88, sp: 0.05 }];
    var planets = [];
    tiers.forEach(function (t, ti) {
      var group = U.list.slice(t.from, t.to);
      group.forEach(function (a, j) {
        var hs = h32(a.name);
        planets.push({ a: a, tier: ti, r: t.r * (0.94 + (hs % 100) / 900), sp: t.sp, ang: (j / group.length) * Math.PI * 2 + ti * 0.7 + (hs % 50) / 100, size: ti === 0 ? 6 + Math.sqrt(a.ms / sun.ms) * 16 : ti === 1 ? 3 + Math.sqrt(a.ms / sun.ms) * 10 : 1.4 + Math.sqrt(a.ms / sun.ms) * 5, c: famColor(a.fam), label: ti === 0 });
      });
    });
    var fresh = U.discoveryValid ? U.fresh : null;
    sec.innerHTML =
      '<div class="rxu">' +
        '<canvas class="rxu-cv" data-rx-hold></canvas>' +
        '<div class="rxu-top"><p class="rx-kicker">Artist Universe</p>' +
          '<div class="rxu-nums"><div><b class="rxu-total">0</b><span>artists</span></div>' +
          (fresh != null ? '<div class="new"><b class="rxu-fresh">0</b><span>new to you</span></div>' : '<div><b>' + n(U.loyal) + '%</b><span>of your time on your top five</span></div>') + '</div></div>' +
        '<div class="rxu-sun"><span>Your sun</span><b>' + esc(sun.name) + '</b><em>' + n(sun.min) + ' minutes</em></div>' +
        '<div class="rxu-foot">' +
          (U.bestNew ? '<div class="new"><span class="rx-tag">Biggest discovery</span><b>' + esc(U.bestNew.name) + '</b><em>' + n(U.bestNew.min) + ' min · new this year</em></div>' : '') +
          '<div><span class="rx-tag">Heard once or twice</span><b>' + n(U.oneTimers) + '</b><em>artists passing through</em></div>' +
        '</div>' +
        '<p class="rxu-hint">Drag to spin · tap a planet</p>' +
      '</div>';
    var cv = $('.rxu-cv', sec), g = cv.getContext('2d'), dpr = Math.min(2, window.devicePixelRatio || 1);
    var rot = 0, vel = 0, drag = null, tip = null, W = 0, H = 0, born = performance.now();
    function size() { var r = cv.getBoundingClientRect(); W = r.width; H = r.height; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    size();
    var stars = []; for (var k = 0; k < 120; k++) { var hs = h32('s' + k); stars.push({ x: (hs % 1000) / 1000, y: ((hs >> 10) % 1000) / 1000, s: 0.4 + (hs % 9) / 12, tw: (hs % 628) / 100 }); }
    var TILT = 0.5;
    function geom() { var cx = W / 2, cy = H * 0.5, R = Math.min(W * 0.49, H * 0.4 / TILT * 0.5); return { cx: cx, cy: cy, R: R }; }
    var counted = false, sunLab = $('.rxu-sun', sec);
    ctx.loop(function (t) {
      var G = geom();
      sunLab.style.top = (G.cy + G.R * 0.88 * TILT + 22).toFixed(0) + 'px';
      var _ = G, grow = reduced() ? 1 : easeOut(Math.min(1, t / 1.8));
      if (!drag && !reduced()) { rot += 0.0016 + vel; vel *= 0.95; }
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
      stars.forEach(function (s) { g.fillStyle = 'rgba(255,255,255,' + (0.18 + 0.14 * Math.sin(t * 0.8 + s.tw)) + ')'; g.fillRect(s.x * W, s.y * H, s.s, s.s); });
      // orbits
      tiers.forEach(function (tr) { g.strokeStyle = 'rgba(255,255,255,.09)'; g.lineWidth = 1; g.beginPath(); g.ellipse(G.cx, G.cy, tr.r * G.R * grow, tr.r * G.R * TILT * grow, 0, 0, Math.PI * 2); g.stroke(); });
      planets.forEach(function (p) { var a = p.ang + rot * (p.sp / 0.05) + t * p.sp * (reduced() ? 0 : 0.25); p.x = G.cx + Math.cos(a) * p.r * G.R * grow; p.z = Math.sin(a); p.y = G.cy + p.z * p.r * G.R * TILT * grow; p.k = 0.78 + 0.22 * (p.z + 1) / 2; });
      var behind = planets.filter(function (p) { return p.z < 0; }), front = planets.filter(function (p) { return p.z >= 0; });
      function body(p) {
        var s = p.size * p.k, a = 0.5 + 0.5 * p.k;
        if (s > 3) { var gl = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, s * 2.6); gl.addColorStop(0, p.c); gl.addColorStop(1, 'rgba(0,0,0,0)'); g.globalAlpha = 0.35 * a; g.fillStyle = gl; g.beginPath(); g.arc(p.x, p.y, s * 2.6, 0, 7); g.fill(); }
        g.globalAlpha = a;
        var sh = g.createRadialGradient(p.x - s * 0.35, p.y - s * 0.35, s * 0.1, p.x, p.y, s); sh.addColorStop(0, '#fff'); sh.addColorStop(0.35, p.c); sh.addColorStop(1, 'rgba(0,0,0,.85)');
        g.fillStyle = sh; g.beginPath(); g.arc(p.x, p.y, Math.max(0.8, s), 0, 7); g.fill();
        if (p.a.isNew && p.tier < 2) { g.strokeStyle = 'rgba(126,224,129,.9)'; g.lineWidth = 1.2; g.beginPath(); g.arc(p.x, p.y, s + 3, 0, 7); g.stroke(); }
        g.globalAlpha = 1;
      }
      // Labels last, over everything, and never on the sun or on each other: inner tier first.
      function label(p, boxes) {
        var s = p.size * p.k, a = 0.5 + 0.5 * p.k;
        {
          g.font = (p === tip ? '700 13px' : '600 11.5px') + ' -apple-system, system-ui, sans-serif';
          var nm = p.a.name.length > 22 ? p.a.name.slice(0, 21) + '…' : p.a.name, w = g.measureText(nm).width + 6, bx = { x0: p.x - w / 2, x1: p.x + w / 2, y0: p.y - s - 22, y1: p.y - s - 4 };
          if (p !== tip && boxes.some(function (o) { return bx.x0 < o.x1 && bx.x1 > o.x0 && bx.y0 < o.y1 && bx.y1 > o.y0; })) return;
          boxes.push(bx);
          g.globalAlpha = p === tip ? 1 : 0.92 * a; g.textAlign = 'center';
          g.font = (p === tip ? '700 13px' : '600 11.5px') + ' -apple-system, system-ui, sans-serif'; g.fillStyle = '#fff';
          g.fillText(nm, p.x, p.y - s - 8);
          if (p === tip) { g.font = '500 10.5px ui-monospace, Menlo, monospace'; g.fillStyle = 'rgba(255,255,255,.75)'; g.fillText(n(p.a.min) + ' min' + (p.a.isNew ? ' · new' : ''), p.x, p.y + s + 15); }
        }
        g.globalAlpha = 1;
      }
      behind.forEach(body);
      // the sun
      var sr = Math.min(W, H) * 0.075 * grow, cx = G.cx, cy = G.cy, pulse = 1 + 0.03 * Math.sin(t * 1.4);
      var co = g.createRadialGradient(cx, cy, 0, cx, cy, sr * 4.2 * pulse); co.addColorStop(0, 'rgba(255,196,96,.55)'); co.addColorStop(0.35, 'rgba(255,140,60,.16)'); co.addColorStop(1, 'rgba(255,120,40,0)');
      g.fillStyle = co; g.beginPath(); g.arc(cx, cy, sr * 4.2 * pulse, 0, 7); g.fill();
      var core = g.createRadialGradient(cx - sr * 0.3, cy - sr * 0.3, 0, cx, cy, sr); core.addColorStop(0, '#fffbe8'); core.addColorStop(0.5, '#ffd27a'); core.addColorStop(1, '#ff9a3c');
      g.fillStyle = core; g.beginPath(); g.arc(cx, cy, sr, 0, 7); g.fill();
      front.forEach(body);
      var boxes = [{ x0: cx - sr * 1.15, x1: cx + sr * 1.15, y0: cy - sr * 1.15, y1: cy + sr * 1.15 }];
      // planets in front of a label's anchor also block it
      front.forEach(function (p) { var s = p.size * p.k; boxes.push({ x0: p.x - s, x1: p.x + s, y0: p.y - s, y1: p.y + s }); });
      if (tip) label(tip, boxes);
      if (t > 1.6) planets.filter(function (p) { return p.label && p !== tip && p.z > -0.6; }).sort(function (x, y) { return x.tier - y.tier || y.z - x.z; }).forEach(function (p) { label(p, boxes); });
      if (!counted && t > 0.5) {
        counted = true;
        ctx.count($('.rxu-total', sec), U.total, 1600).then(function () { var f = $('.rxu-fresh', sec); if (f) { buzz('soft'); return ctx.count(f, fresh, 1100); } }).then(function () { buzz('big'); sec.classList.add('rx-final'); ctx.done(); });
      }
    });
    var lastX = 0;
    cv.addEventListener('pointerdown', function (e) { drag = { x: e.clientX, moved: false }; lastX = e.clientX; try { cv.setPointerCapture(e.pointerId); } catch (x) {} });
    cv.addEventListener('pointermove', function (e) { if (!drag) return; var dx = e.clientX - lastX; lastX = e.clientX; if (Math.abs(e.clientX - drag.x) > 6) drag.moved = true; rot += dx / 260; vel = dx / 2600; });
    cv.addEventListener('pointerup', function (e) {
      if (drag && !drag.moved) {
        var r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, best = null, bd = 28;
        planets.forEach(function (p) { var d = Math.hypot(p.x - x, p.y - y); if (d < bd + p.size) { bd = d; best = p; } });
        if (best) { tip = best === tip ? null : best; buzz('tap'); S.consumed = Date.now(); }
      } else if (drag) S.consumed = Date.now();
      drag = null;
    });
    var ro = function () { size(); }; window.addEventListener('resize', ro); ctx.onLeave(function () { window.removeEventListener('resize', ro); });
  } });

  /* 9 ─ Your Eras: the year as chapters. Each chapter takes the whole screen in
     its own colour, with its numeral, its months lit on the year strip, its lead
     artist and the song that was its anthem. Tap to turn the chapter. */
  page({ id: 'eras', title: 'Your Eras', needs: function (M) { return M.eras.length >= 2; }, mount: function (sec, ctx) {
    var M = ctx.M, E = M.eras, maxMin = Math.max.apply(null, M.months.map(function (m) { return m.min; })) || 1;
    var monthEra = M.months.map(function (m) { return E.findIndex(function (e) { return e.months.indexOf(m.m) >= 0; }); });
    sec.innerHTML =
      '<div class="rxe" style="--c:' + E[0].color + '">' +
        '<div class="rxe-wash" aria-hidden="true"></div>' +
        '<div class="rxe-head"><p class="rx-kicker">Your Eras</p><span class="rxe-of"><b class="rxe-k">I</b> of ' + roman(E.length - 1) + '</span></div>' +
        '<div class="rxe-strip" aria-hidden="true">' + M.months.map(function (m, k) { var e = E[monthEra[k]]; return '<div data-e="' + monthEra[k] + '" style="--h:' + (0.15 + 0.85 * m.min / maxMin).toFixed(3) + ';--c:' + (e ? e.color : '#333') + '"><i></i><span>' + m.label.charAt(0) + '</span></div>'; }).join('') + '</div>' +
        '<div class="rxe-stack">' + E.map(function (e, k) {
          return '<article class="rxe-ch" data-k="' + k + '" style="--c:' + e.color + '">' +
            '<span class="rxe-num" aria-hidden="true">' + roman(k) + '</span>' +
            '<ol class="rxe-mo">' + (function () {
              // each month's most-played song; months that share one are grouped
              var runs = [];
              e.months.forEach(function (mi) { var mo = M.months.filter(function (x) { return x.m === mi; })[0]; if (!mo || !mo.song) return; var L = runs[runs.length - 1];
                if (L && L.name === mo.song.name) L.to = mo.label; else runs.push({ from: mo.label, to: mo.label, name: mo.song.name }); });
              return runs.length > 1 ? runs.map(function (r) { return '<li><span>' + r.from + (r.to !== r.from ? ' – ' + r.to : '') + '</span><b>' + esc(r.name) + '</b></li>'; }).join('') : '';
            })() + '</ol>' +
            '<p class="rxe-range">' + esc(e.range) + ' · ' + esc(e.genre) + '</p>' +
            '<h3 class="rxe-name">' + esc(e.name) + '</h3>' +
            '<p class="rxe-line">' + esc(e.line) + '</p>' +
            '<dl class="rxe-dl">' +
              (e.artist ? '<div><dt>Led by</dt><dd>' + esc(e.artist) + '</dd></div>' : '') +
              (e.anthem ? '<div><dt>Anthem</dt><dd>' + esc(e.anthem) + (e.anthemPlays ? ' <small>' + pl(e.anthemPlays, 'play') + '</small>' : '') + '</dd></div>' : '') +
              '<div><dt>Time</dt><dd>' + n(e.min) + ' minutes</dd></div>' +
            '</dl></article>';
        }).join('') + '</div>' +
      '</div>';
    var wrap = $('.rxe', sec), cur = -1;
    function setEra(k, quiet) {
      k = Math.max(0, Math.min(E.length - 1, k)); if (k === cur) return; var back = k < cur; cur = k;
      wrap.style.setProperty('--c', E[k].color);
      $('.rxe-k', sec).textContent = roman(k);
      $$('.rxe-strip div', sec).forEach(function (m) { m.classList.toggle('on', +m.dataset.e === k); m.classList.toggle('past', +m.dataset.e < k && +m.dataset.e >= 0); });
      $$('.rxe-ch', sec).forEach(function (a) { var j = +a.dataset.k; a.classList.toggle('on', j === k); a.classList.toggle('gone', j < k); a.classList.toggle('back', back); });
      if (!quiet) buzz('press');
      if (k === E.length - 1) ctx.after(900, function () { sec.classList.add('rx-final'); ctx.done(); });
    }
    setEra(0, true);
    ctx._e = { get: function () { return cur; }, set: setEra };
    var auto = function (k) { ctx.after(3600 + k * 3600, function () { if (cur === k && !ctx._touched) { setEra(k + 1); if (k + 1 < E.length - 1) auto(k + 1); } }); };
    if (!reduced()) auto(0); else ctx.done();
  }, next: function (ctx) {
    var e = ctx._e; if (!e) return false; ctx._touched = true;
    if (e.get() < ctx.M.eras.length - 1) { e.set(e.get() + 1); return true; }
    return false;
  }, prev: function (ctx) {
    var e = ctx._e; if (!e || e.get() <= 0) return false; ctx._touched = true;
    e.set(e.get() - 1); return true;
  } });

  /* 10 ─ Your Listening World: the reveal. The painting arrives first, then
     its name, then the three true things that chose it. */
  page({ id: 'world', title: 'Your Listening World', mount: function (sec, ctx) {
    var M = ctx.M, id = worldId(), W = WD.WORLDS[id], rec = M.worlds.filter(function (w) { return w.id === id; })[0] || M.worlds[0];
    var why = rec.why.slice(0, 3);
    sec.innerHTML =
      '<div class="rxwp" style="--tint:' + (W.tint || '#ffb340') + '"><div class="rxwp-gl"></div><div class="rxwp-shade"></div>' +
        '<div class="rxwp-txt"><p class="rx-kicker">Your listening world</p>' +
          '<h2 class="rxwp-name">' + esc(W.name).split(' ').map(function (w, k) { return '<span style="--k:' + k + '"><b>' + w + '</b></span>'; }).join(' ') + '</h2>' +
          '<p class="rxwp-line">' + esc(W.line) + '</p>' +
          (why.length ? '<ul class="rxwp-why">' + why.map(function (w, k) { return '<li style="--k:' + k + '">' + esc(w) + '</li>'; }).join('') + '</ul>' : '') +
        '</div></div>';
    var api = WD.mount($('.rxwp-gl', sec), id, { still: reduced(), intro: !reduced() });
    S.worldApi = api;
    ctx.onLeave(function () { api.stop(); if (S) S.worldApi = null; });
    ctx.after(3000, function () { buzz('big'); sec.classList.add('rx-final'); ctx.done(); });
  } });

  /* 11 ─ Music DNA: a fingerprint grown from eight measurements, coloured by
     genre around the dial. The ridges are the person's own numbers; the same
     listener always draws the same print. */
  function drawDNA(g, size, M, prog, mono) {
    var A = M.dna.all, cx = size / 2, cy = size / 2, rings = 34, r0 = size * 0.07, r1 = size * 0.47;
    var seed = h32(M.dna.code), G = M.dna.genres.length ? M.dna.genres : [{ color: '#FFB340', share: 1 }];
    var grad = null;
    if (!mono && g.createConicGradient) {
      grad = g.createConicGradient(-Math.PI / 2 + (seed % 628) / 100, cx, cy);
      var acc = 0, tot = G.reduce(function (s, x) { return s + x.share; }, 0) || 1;
      G.forEach(function (x, i) { var a = acc / tot, b = (acc + x.share) / tot; grad.addColorStop(Math.min(1, a + 0.01), x.color); grad.addColorStop(Math.max(0, b - 0.01), x.color); acc += x.share; });
      grad.addColorStop(1, G[0].color);
    }
    g.lineCap = 'round'; g.lineJoin = 'round';
    for (var r = 0; r < rings; r++) {
      var vis = Math.max(0, Math.min(1, prog * (rings + 6) - r)); if (vis <= 0) break;
      var f = r / (rings - 1), R0 = r0 + (r1 - r0) * f, segs = 180;
      g.beginPath();
      for (var s = 0; s <= segs * vis; s++) {
        var th = s / segs * Math.PI * 2 - Math.PI / 2, rr = R0;
        for (var j = 0; j < A.length; j++) {
          var v = A[j].v == null ? 0.25 : A[j].v, ph = ((seed >> (j * 3)) & 7) * 0.8;
          rr += Math.sin(th * (j + 2) + ph + f * 2.2 * v) * v * size * 0.0065 * (0.25 + f);
        }
        // the whorl: a ridge that breaks once per ring, where the print's core twists
        var x = cx + Math.cos(th) * rr, y = cy + Math.sin(th) * rr;
        if (!s) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.lineWidth = size * (0.0032 + 0.0026 * f);
      g.globalAlpha = 0.28 + 0.72 * f;
      g.strokeStyle = mono ? '#fff' : (grad || G[0].color);
      g.stroke();
    }
    g.globalAlpha = 1;
  }
  page({ id: 'dna', title: 'Music DNA', mount: function (sec, ctx) {
    var M = ctx.M, DN = M.dna;
    sec.innerHTML =
      '<div class="rxd"><p class="rx-kicker">Music DNA</p>' +
        '<div class="rxd-print"><canvas class="rxd-cv"></canvas><div class="rxd-scan" aria-hidden="true"></div></div>' +
        '<div class="rxd-id"><h2 class="rxd-title">' + esc(DN.title) + '</h2><span class="rxd-code">' + esc(DN.code) + '</span></div>' +
        '<div class="rxd-axes">' + DN.all.map(function (a, k) {
          return '<div class="' + (a.v == null ? 'na' : DN.strong.indexOf(a.k) >= 0 ? 'strong' : '') + '" style="--v:' + (a.v == null ? 0 : a.v).toFixed(3) + ';--k:' + k + '"><span>' + esc(a.k) + '</span><i><b></b></i><em>' + (a.v == null ? '—' : Math.round(a.v * 100)) + '</em></div>';
        }).join('') + '</div>' +
        '<button type="button" class="rx-ghost rxd-share">Share my DNA</button>' +
      '</div>';
    var cv = $('.rxd-cv', sec), dpr = Math.min(2, window.devicePixelRatio || 1), sz = 0;
    function size() { sz = cv.getBoundingClientRect().width; cv.width = cv.height = Math.round(sz * dpr); }
    size();
    var g = cv.getContext('2d');
    ctx.after(350, function () {
      ctx.tween(2800, function (p) { g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, sz, sz); drawDNA(g, sz, M, p); }, function (p) { return p; })
        .then(function () { sec.classList.add('rx-final'); buzz('big'); ctx.done(); });
    });
    $('.rxd-share', sec).addEventListener('click', function (e) { e.stopPropagation(); shareCard('dna', e.currentTarget); });
  } });

  /* 12 ─ Know Yourself: the report card on your own guesses. */
  page({ id: 'know', title: 'Know Yourself', needs: function (M) { return M.critic.n >= 3 || !!M.guessAlbums || !!M.guessSongs; }, mount: function (sec, ctx) {
    var G = S.guess, rows = [], pts = 0, max = 0;
    if (G.critic) { var off = Math.abs(G.critic.guess - G.critic.actual), sc = Math.max(0, 1 - off / 20); pts += sc; max++; rows.push({ k: 'Average score', you: 'You said ' + G.critic.guess, real: 'It was ' + G.critic.actual.toFixed(1), v: sc, ok: off <= 4 }); }
    if (G.albums) { pts += G.albums.hits / G.albums.of; max++; rows.push({ k: 'Top three albums', you: G.albums.hits + ' of ' + G.albums.of, real: G.albums.hits === G.albums.of ? 'All three' : G.albums.hits ? 'Partly' : 'None', v: G.albums.hits / G.albums.of, ok: G.albums.hits >= 2 }); }
    if (G.songs) { pts += G.songs.hits / G.songs.of; max++; rows.push({ k: 'Top five songs', you: G.songs.hits + ' of ' + G.songs.of, real: G.songs.hits >= 4 ? 'Uncanny' : G.songs.hits >= 2 ? 'Close' : 'Surprised?', v: G.songs.hits / G.songs.of, ok: G.songs.hits >= 3 }); }
    var acc = max ? Math.round(pts / max * 100) : 0;
    var grade = !max ? '?' : acc >= 90 ? 'A+' : acc >= 75 ? 'A' : acc >= 60 ? 'B' : acc >= 40 ? 'C' : 'D';
    var title = !max ? 'Still a mystery' : acc >= 75 ? 'You know yourself' : acc >= 50 ? 'Mostly self-aware' : acc >= 30 ? 'Full of surprises' : 'A mystery, even to you';
    var avail = ['critic', 'albums', 'songs'].filter(function (id) { return S.pages.some(function (p) { return p.id === id; }); });
    sec.innerHTML =
      '<div class="rxk"><p class="rx-kicker">Know yourself</p>' +
        '<div class="rxk-card">' +
          '<div class="rxk-grade"><b class="rxk-g">' + grade + '</b><span><b class="rxk-n">0</b>% self-aware</span></div>' +
          '<h2 class="rxk-title">' + esc(title) + '</h2>' +
          (max ? '<ul class="rxk-rows">' + rows.map(function (r, k) { return '<li class="' + (r.ok ? 'ok' : 'no') + '" style="--k:' + k + ';--v:' + r.v.toFixed(3) + '"><i class="rxk-mark" aria-hidden="true"></i><span>' + esc(r.k) + '</span><b>' + esc(r.you) + '</b><em>' + esc(r.real) + '</em></li>'; }).join('') + '</ul>'
            : '<p class="rxk-sub">You skipped every guess. Go back and play — it’s more fun when you’re wrong.</p><div class="rxk-go">' +
              avail.map(function (id) { return '<button type="button" class="rx-ghost" data-go="' + id + '">' + ({ critic: 'Guess your average', albums: 'Guess your albums', songs: 'Guess your songs' })[id] + '</button>'; }).join('') + '</div>') +
        '</div>' +
      '</div>';
    $$('[data-go]', sec).forEach(function (b) { b.addEventListener('click', function (e) { e.stopPropagation(); var k = S.pages.findIndex(function (p) { return p.id === b.dataset.go; }); go(k, -1); }); });
    ctx.after(500, function () {
      sec.classList.add('rxk-in');
      ctx.count($('.rxk-n', sec), acc, 1500).then(function () { sec.classList.add('rx-final'); buzz(acc >= 55 ? 'good' : 'big'); ctx.done(); });
    });
  } });

  /* 13 ─ Your Golden Record: a one-off pressing. It slides out of its sleeve,
     catches the light as you tilt it, and is yours with one press. */
  function drawGolden(cv, M, px) {
    var g = cv.getContext('2d'), s = px, c = s / 2; cv.width = cv.height = s;
    var R = s * 0.495;
    // body: polished gold, with the lathe's concentric sheen
    var body = g.createRadialGradient(c, c, R * 0.15, c, c, R);
    body.addColorStop(0, '#5a400c'); body.addColorStop(0.45, '#3d2b08'); body.addColorStop(0.92, '#6b4e12'); body.addColorStop(1, '#2a1d05');
    g.fillStyle = body; g.beginPath(); g.arc(c, c, R, 0, 7); g.fill();
    // grooves: one band per month, cut as deep (bright) as that month was played
    var mm = M.months.length ? M.months : [{ min: 1 }], maxM = Math.max.apply(null, mm.map(function (m) { return m.min; })) || 1, outer = R * 0.965, inner = R * 0.39, bw = (outer - inner) / mm.length;
    mm.forEach(function (m, k) {
      var r0 = outer - k * bw, lum = 0.2 + 0.8 * (m.min / maxM);
      for (var l = 1.2; l < bw - 1.5; l += Math.max(1.1, s / 640)) {
        g.strokeStyle = 'rgba(255,' + Math.round(196 + 40 * lum) + ',' + Math.round(110 + 70 * lum) + ',' + (0.04 + 0.16 * lum * (0.65 + 0.35 * Math.sin(l * 2.1))) + ')';
        g.lineWidth = s / 1500; g.beginPath(); g.arc(c, c, r0 - l, 0, 7); g.stroke();
      }
      g.strokeStyle = 'rgba(20,12,2,.7)'; g.lineWidth = s / 520; g.beginPath(); g.arc(c, c, r0 - bw + 0.6, 0, 7); g.stroke();
    });
    // anisotropic highlights: the light streaks across the grooves
    if (g.createConicGradient) {
      [[-0.75, 0.34], [-0.75 + Math.PI, 0.22], [0.6, 0.1]].forEach(function (L) {
        var sh = g.createConicGradient(L[0], c, c);
        sh.addColorStop(0, 'rgba(255,236,180,0)'); sh.addColorStop(0.045, 'rgba(255,236,180,' + L[1] + ')'); sh.addColorStop(0.09, 'rgba(255,236,180,0)'); sh.addColorStop(1, 'rgba(255,236,180,0)');
        g.fillStyle = sh; g.beginPath(); g.arc(c, c, R, 0, 7); g.arc(c, c, inner * 0.95, 0, 7, true); g.fill();
      });
    }
    g.strokeStyle = 'rgba(255,230,160,.5)'; g.lineWidth = s / 400; g.beginPath(); g.arc(c, c, R - s / 800, 0, 7); g.stroke();
    // label: cream paper, letterpress
    var LR = R * 0.355, lab = g.createRadialGradient(c - LR * 0.3, c - LR * 0.35, 0, c, c, LR);
    lab.addColorStop(0, '#fbf3df'); lab.addColorStop(1, '#e6d4ad');
    g.fillStyle = lab; g.beginPath(); g.arc(c, c, LR, 0, 7); g.fill();
    g.strokeStyle = 'rgba(120,84,20,.35)'; g.lineWidth = s / 700; g.beginPath(); g.arc(c, c, LR * 0.93, 0, 7); g.stroke();
    g.fillStyle = '#2a1d07'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '700 ' + (s * 0.024) + 'px ui-monospace, Menlo, monospace'; g.fillText('V I N A L L   R E P L A Y', c, c - LR * 0.62);
    g.font = 'italic 600 ' + (s * 0.03) + 'px ui-serif, "New York", Georgia, serif'; g.fillText('The Golden Record', c, c - LR * 0.42);
    g.font = '800 ' + (s * 0.082) + 'px -apple-system, system-ui, sans-serif'; g.fillText(String(M.year), c, c - LR * 0.08);
    g.font = '600 ' + (s * 0.026) + 'px -apple-system, system-ui, sans-serif'; g.fillText(M.name ? M.name + '’s pressing' : 'Pressed for one', c, c + LR * 0.28);
    g.font = '500 ' + (s * 0.017) + 'px ui-monospace, Menlo, monospace'; g.fillStyle = '#6b5426';
    if (M.hasListening) g.fillText(n(M.minutes) + ' MIN · ' + M.months.length + ' GROOVES', c, c + LR * 0.48);
    g.fillText('CAT. ' + M.dna.code, c, c + LR * 0.64);
    if (M.demo) { g.fillStyle = '#a0522d'; g.fillText('DEMO PRESSING', c, c + LR * 0.8); }
    g.fillStyle = '#0a0703'; g.beginPath(); g.arc(c, c, s * 0.011, 0, 7); g.fill();
  }
  function golden() { try { return JSON.parse(localStorage.getItem(GOLD_KEY)) || {}; } catch (e) { return {}; } }
  page({ id: 'golden', title: 'Your Golden Record', mount: function (sec, ctx) {
    var M = ctx.M, key = (M.demo ? 'demo-' : '') + M.year, have = !!golden()[key];
    var top = M.topSongs[0], art = M.topArtist;
    sec.innerHTML =
      '<div class="rxgr"><p class="rx-kicker">Your Golden Record</p>' +
        '<div class="rxgr-stage" data-rx-hold>' +
          '<div class="rxgr-spot" aria-hidden="true"></div>' +
          '<div class="rxgr-tilt"><div class="rxgr-rec"><canvas class="rxgr-cv"></canvas><i class="rxgr-glint"></i></div>' +
          '<div class="rxgr-sleeve"><span>VINALL</span><b>' + esc(M.label) + '</b><em>Replay pressing</em><i></i></div></div>' +
        '</div>' +
        '<h2 class="rxgr-h">Pressed once. <em>Only for you.</em></h2>' +
        '<p class="rxgr-sub">' + (M.hasListening ? M.months.length + ' grooves, one a month, cut as deep as you listened.' : 'Your year, pressed in gold.') + (top ? ' Side A opens with ' + esc(top.name) + '.' : art ? ' Featuring ' + esc(art.name) + '.' : '') + '</p>' +
        '<button type="button" class="rx-cta rxgr-add">' + (have ? 'In your Crate' : 'Add to your Crate') + '</button>' +
        '<p class="rxgr-note">' + (M.demo ? 'Demo pressing, kept on this device.' : 'Kept on this device.') + '</p>' +
      '</div>';
    var cv = $('.rxgr-cv', sec);
    drawGolden(cv, M, Math.round(Math.min(360, innerWidth * 0.72) * Math.min(2, window.devicePixelRatio || 1)));
    var btn = $('.rxgr-add', sec); if (have) { btn.classList.add('on'); sec.classList.add('rxgr-saved'); }
    btn.addEventListener('click', function (e) {
      e.stopPropagation(); if (btn.classList.contains('on')) return;
      var all = golden(); all[key] = { year: M.year, at: Date.now(), code: M.dna.code, minutes: M.minutes, demo: M.demo };
      try { localStorage.setItem(GOLD_KEY, JSON.stringify(all)); } catch (x) {}
      btn.classList.add('on'); btn.textContent = 'In your Crate'; sec.classList.remove('rxgr-saved'); void sec.offsetWidth; sec.classList.add('rxgr-saved', 'rxgr-press'); buzz('big');
    });
    // Tilt: the light moves across the grooves as the finger moves.
    var st = $('.rxgr-stage', sec), tilt = $('.rxgr-tilt', sec);
    function lean(e) {
      var r = st.getBoundingClientRect(), p = e.touches ? e.touches[0] : e; if (!p) return;
      var x = (p.clientX - r.left) / r.width - 0.5, y = (p.clientY - r.top) / r.height - 0.5;
      tilt.style.setProperty('--rx', (-y * 16).toFixed(2) + 'deg'); tilt.style.setProperty('--ry', (x * 20).toFixed(2) + 'deg'); tilt.style.setProperty('--gx', (50 + x * 80).toFixed(1) + '%');
    }
    st.addEventListener('pointermove', lean); st.addEventListener('touchmove', lean, { passive: true });
    st.addEventListener('pointerleave', function () { tilt.style.setProperty('--rx', '0deg'); tilt.style.setProperty('--ry', '0deg'); });
    ctx.after(2300, function () { sec.classList.add('rx-final'); buzz('soft'); ctx.done(); });
  } });

  /* 14 ─ The card: one 1080×1920 image made to be posted. */
  function loadImg(src) { return new Promise(function (res) { var i = new Image(); i.onload = function () { res(i); }; i.onerror = function () { res(null); }; i.src = src; }); }
  function fitText(g, txt, max, w0, weight, family) { var s = w0; do { g.font = weight + ' ' + s + 'px ' + (family || '-apple-system, system-ui, sans-serif'); s -= 2; } while (g.measureText(txt).width > max && s > 18); return txt; }
  function clip(g, txt, max) { if (g.measureText(txt).width <= max) return txt; while (txt.length > 2 && g.measureText(txt + '…').width > max) txt = txt.slice(0, -1); return txt + '…'; }
  function drawCard(M, kind) {
    var W = 1080, H = 1920, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    var g = cv.getContext('2d'), wid = S ? worldId() : M.world, world = WD.WORLDS[wid], L = 92;
    return loadImg(WD.url(wid)).then(function (img) {
      g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
      if (kind === 'dna') {
        if (img) { g.globalAlpha = 0.22; var sc0 = Math.max(W / img.width, H / img.height); g.drawImage(img, (W - img.width * sc0) / 2, (H - img.height * sc0) / 2, img.width * sc0, img.height * sc0); g.globalAlpha = 1; }
        g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(0, 0, W, H);
        header(); var size = 820; g.save(); g.translate((W - size) / 2, 300); drawDNA(g, size, M, 1); g.restore();
        g.textAlign = 'center'; g.fillStyle = '#fff'; fitText(g, M.dna.title, W - 2 * L, 120, '800'); g.fillText(M.dna.title, W / 2, 1290);
        g.font = '500 34px ui-monospace, Menlo, monospace'; g.fillStyle = 'rgba(255,255,255,.7)'; g.fillText(M.dna.code, W / 2, 1356);
        var axes = M.dna.all;
        axes.forEach(function (a, k) {
          var col = k % 2, row = k >> 1, x = L + col * 470, y = 1470 + row * 74;
          g.textAlign = 'left'; g.fillStyle = 'rgba(255,255,255,.62)'; g.font = '600 25px ui-monospace, Menlo, monospace'; g.fillText(a.k.toUpperCase(), x, y);
          g.fillStyle = 'rgba(255,255,255,.14)'; g.fillRect(x, y + 14, 400, 6); if (a.v != null) { g.fillStyle = '#fff'; g.fillRect(x, y + 14, 400 * a.v, 6); }
        });
      } else {
        // The world fills the top half, falling into black; the year's headline sits on it.
        var band = 1000;
        if (img) { var sc = Math.max(W / img.width, band / img.height); g.save(); g.beginPath(); g.rect(0, 0, W, band); g.clip(); g.drawImage(img, (W - img.width * sc) / 2, (band - img.height * sc) * 0.45, img.width * sc, img.height * sc); g.restore(); }
        var sh = g.createLinearGradient(0, 0, 0, band); sh.addColorStop(0, 'rgba(0,0,0,.6)'); sh.addColorStop(0.22, 'rgba(0,0,0,.08)'); sh.addColorStop(0.55, 'rgba(0,0,0,.25)'); sh.addColorStop(0.86, 'rgba(0,0,0,.86)'); sh.addColorStop(1, '#000');
        g.fillStyle = sh; g.fillRect(0, 0, W, band);
        header();
        g.textAlign = 'left'; g.fillStyle = '#fff';
        g.font = 'italic 500 50px ui-serif, "New York", Georgia, serif'; g.fillText((M.name ? M.name + '’s' : 'My') + ' ' + M.label + ' in music', L, 600);
        var y = 640;
        if (M.hasListening) {
          var big = n(M.minutes), bs = 250;
          do { g.font = '800 ' + bs + 'px -apple-system, system-ui, sans-serif'; bs -= 4; } while (g.measureText(big).width > W - 2 * L && bs > 80);
          g.textBaseline = 'top'; g.fillText(big, L - 6, y); g.textBaseline = 'alphabetic'; y += bs * 0.9;
          g.font = '600 40px -apple-system, system-ui, sans-serif'; g.fillStyle = 'rgba(255,255,255,.85)'; g.fillText('minutes of music', L, y + 56); y += 56;
        } else if (M.critic.n) {
          g.font = '800 200px -apple-system, system-ui, sans-serif'; g.textBaseline = 'top'; g.fillText(String(M.critic.n), L - 6, y); g.textBaseline = 'alphabetic'; y += 160;
          g.font = '600 40px -apple-system, system-ui, sans-serif'; g.fillStyle = 'rgba(255,255,255,.85)'; g.fillText('albums rated', L, y + 56); y += 56;
        }
        y = Math.max(y + 70, band - 40);
        M.heads.slice(0, 3).forEach(function (h) {
          g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(L, y, W - 2 * L, 2);
          g.textAlign = 'left'; g.fillStyle = 'rgba(255,255,255,.55)'; g.font = '600 24px ui-monospace, Menlo, monospace'; g.fillText(h.label.toUpperCase(), L, y + 48);
          if (h.val) { g.textAlign = 'right'; g.fillStyle = world.tint || '#FFB340'; g.fillText(h.val.toUpperCase(), W - L, y + 48); g.textAlign = 'left'; }
          var fs = 62; do { g.font = '800 ' + fs + 'px -apple-system, system-ui, sans-serif'; fs -= 2; } while (g.measureText(h.big).width > W - 2 * L && fs > 44);
          g.fillStyle = '#fff'; g.fillText(clip(g, h.big, W - 2 * L), L, y + 116);
          g.fillStyle = 'rgba(255,255,255,.6)'; g.font = '500 30px -apple-system, system-ui, sans-serif'; g.fillText(clip(g, h.sub, W - 2 * L), L, y + 160);
          y += 196;
        });
        // the world and the DNA print sign it off
        var ds = 150, dy = H - 140 - ds;
        g.save(); g.translate(W - L - ds, dy); drawDNA(g, ds, M, 1); g.restore();
        g.textAlign = 'left'; g.fillStyle = world.tint || '#FFB340'; g.font = '600 24px ui-monospace, Menlo, monospace'; g.fillText('MY WORLD', L, dy + 46);
        g.fillStyle = '#fff'; g.font = '800 46px -apple-system, system-ui, sans-serif'; g.fillText(world.name, L, dy + 100);
        g.fillStyle = 'rgba(255,255,255,.6)'; g.font = '500 28px -apple-system, system-ui, sans-serif'; g.fillText(M.dna.title + ' · ' + M.dna.code, L, dy + 144);
      }
      g.textAlign = 'left'; g.fillStyle = 'rgba(255,255,255,.42)'; g.font = '600 24px ui-monospace, Menlo, monospace'; g.fillText('VINALL · WHAT YOU PLAY, WHAT YOU THINK', L, H - 84);
      if (M.demo) {
        g.save(); g.translate(W / 2, H / 2); g.rotate(-0.42); g.textAlign = 'center'; g.fillStyle = 'rgba(255,255,255,.10)'; g.font = '900 120px -apple-system, system-ui, sans-serif'; g.fillText('DEMO DATA', 0, 0); g.restore();
        g.textAlign = 'left'; g.fillStyle = '#FFB340'; g.font = '700 24px ui-monospace, Menlo, monospace'; g.fillText('DEMO · INVENTED LISTENER', L, H - 48);
      }
      return cv;
    });
    function header() {
      g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillStyle = '#fff'; g.font = '800 46px -apple-system, system-ui, sans-serif'; g.fillText('VINALL', L, 120);
      g.textAlign = 'right'; g.font = '600 28px ui-monospace, Menlo, monospace'; g.fillStyle = 'rgba(255,255,255,.85)'; g.fillText('REPLAY ' + M.label, W - L, 122);
      g.textBaseline = 'alphabetic';
    }
  }
  function toBlob(c) { return new Promise(function (res, rej) { try { c.toBlob(function (b) { b ? res(b) : rej(new Error('empty')); }, 'image/png'); } catch (e) { rej(e); } }); }
  function cardFile(kind) {
    S.cards = S.cards || {};
    var k2 = kind + ':' + worldId();
    if (S.cards[k2]) return Promise.resolve(S.cards[k2]);
    var M = S.M;
    return drawCard(M, kind).then(toBlob).then(function (b) {
      var name = 'vinall-replay-' + (M.demo ? 'demo-' : '') + M.year + (kind === 'dna' ? '-dna' : '') + '.png';
      S.cards[k2] = { blob: b, url: URL.createObjectURL(b), name: name };
      return S.cards[k2];
    });
  }
  function shareCard(kind, btn, saveOnly) {
    if (!S) return;
    var M = S.M;
    cardFile(kind).then(function (c) {
      var file = new File([c.blob], c.name, { type: 'image/png' });
      if (!saveOnly && navigator.canShare && navigator.canShare({ files: [file] })) {
        return navigator.share({ files: [file], title: 'My VINALL Replay', text: M.demo ? '' : 'My ' + M.label + ' on VINALL' }).then(function () { buzz('good'); }, function () {});
      }
      var a = document.createElement('a'); a.href = c.url; a.download = c.name; document.body.appendChild(a); a.click(); a.remove();
      if (btn) { var t = btn.textContent; btn.textContent = window.Native && Native.on ? 'Press and hold the card to save' : 'Saved'; setTimeout(function () { if (btn.isConnected) btn.textContent = t; }, 2400); }
    }).catch(function (e) { report('rx card failed', { e: String(e) }); if (btn) btn.textContent = 'Couldn’t make the card'; });
  }
  page({ id: 'summary', title: 'Your Replay card', mount: function (sec, ctx) {
    var M = ctx.M;
    sec.innerHTML =
      '<div class="rxz"><p class="rx-kicker">Replay ' + esc(M.label) + '</p>' +
        '<div class="rxz-card"><div class="rxz-ld">Pressing your card…</div></div>' +
        '<div class="rxz-btns"><button type="button" class="rx-cta rxz-share">Share</button><button type="button" class="rx-ghost rxz-save">Save image</button></div>' +
        '<div class="rxz-end"><button type="button" class="rx-link rxz-again">Watch again</button><button type="button" class="rx-link rxz-close">Done</button></div>' +
      '</div>';
    cardFile('story').then(function (c) {
      if (!S || S.ctx !== ctx) return;
      $('.rxz-card', sec).innerHTML = '<img src="' + c.url + '" alt="Your VINALL Replay ' + esc(M.label) + ' card" style="-webkit-touch-callout:default;user-select:auto">';
      sec.classList.add('rx-final'); buzz('good');
    }).catch(function (e) { $('.rxz-card', sec).innerHTML = '<div class="rxz-ld">Couldn’t draw the card</div>'; report('rx summary failed', { e: String(e) }); });
    $('.rxz-share', sec).addEventListener('click', function (e) { e.stopPropagation(); buzz('press'); shareCard('story', e.currentTarget); });
    $('.rxz-save', sec).addEventListener('click', function (e) { e.stopPropagation(); shareCard('story', e.currentTarget, true); });
    $('.rxz-again', sec).addEventListener('click', function (e) { e.stopPropagation(); go(0, -1); });
    $('.rxz-close', sec).addEventListener('click', function (e) { e.stopPropagation(); close(); });
    ctx.done();
  } });

  /* ================================================================
     THE REPLAY TAB: one entry. replay.js keeps the gate (a five-day login
     streak, decided by the server) and its locked page; once open it hands
     the whole page to home() below, and every other door (the Home bar, the
     You tile) opens this Replay.
     ================================================================ */
  function home(h, info) {
    info = info || {};
    var yr = new Date().getFullYear(), years = (info.years || []).filter(function (y) { return y !== yr; }).slice(0, 4);
    var signed = !!(window.Cloud && Cloud.getUser && Cloud.getUser());
    h.innerHTML =
      '<div class="rxh">' +
        '<button type="button" class="rxh-hero" data-rx-year="' + yr + '" aria-label="Play your ' + yr + ' Replay">' +
          '<span class="rxh-grooves" aria-hidden="true"></span><span class="rxh-light" aria-hidden="true"></span>' +
          '<span class="rxh-k">VINALL Replay</span>' +
          '<span class="rxh-year">' + yr + '</span>' +
          '<span class="rxh-sub">Your year in music, from the first play to the last.</span>' +
          '<span class="rxh-play"><svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="M7 4.5v15l12.5-7.5z" fill="currentColor"/></svg>Play your year</span>' +
        '</button>' +
        (years.length ? '<div class="rxh-past"><p class="rxh-label">Earlier years</p><div class="rxh-years">' + years.map(function (y) { return '<button type="button" class="rxh-y" data-rx-year="' + y + '"><b>' + y + '</b><span>Replay</span></button>'; }).join('') + '</div></div>' : '') +
        '<div class="rxh-more">' +
          (info.noListening ? '<button type="button" class="rxh-row" data-rx-act="import"><b>' + (signed ? 'Add your Spotify history' : 'Log in to add your Spotify history') + '</b><span>Replay is built from what you play and what you rate.</span></button>' : '') +
          '<button type="button" class="rxh-row" data-rx-act="demo"><b>Watch a demo Replay</b><span>An invented listener, start to finish.</span></button>' +
        '</div>' +
      '</div>';
    if (!h._rxWired) {
      h._rxWired = true;
      h.addEventListener('click', function (e) {
        var y = e.target.closest('[data-rx-year]');
        if (y) { buzz('press'); open({ demo: !signed, year: +y.dataset.rxYear }); return; }
        var a = e.target.closest('[data-rx-act]');
        if (a && a.dataset.rxAct === 'demo') { buzz('press'); open({ demo: true }); }
        else if (a && a.dataset.rxAct === 'import' && window.SpotifyBridge) SpotifyBridge.open('intro');
      });
    }
  }

  // ?replay=demo|live[&page=<id>&world=<id>] opens it once the sign-in gate and onboarding are gone.
  function boot() {
    var q; try { q = new URLSearchParams(location.search); } catch (e) { return; }
    var v = q.get('replay'); if (!v || v === '0') return;
    var opts = { demo: v !== 'live', page: q.get('page') || null, world: q.get('world') || null, dev: q.get('rxdev') === '1' || undefined };
    if (window.RX_STANDALONE) { open(opts); return; }
    var tries = 0;
    (function when() {
      var busy = (window.vxGateUp && vxGateUp()) || document.documentElement.classList.contains('vx-gate') || document.documentElement.classList.contains('vx-onb') || document.querySelector('#onb.open, #onb2.open, #age-gate');
      if (busy) { if (++tries < 300) setTimeout(when, 1000); return; }
      setTimeout(function () { open(opts); }, 300);
    })();
  }
  if (document.readyState === 'complete') boot(); else window.addEventListener('load', boot);

  window.RxReplay = {
    open: open, close: close, home: home, go: function (id) { var k = S ? S.pages.findIndex(function (p) { return p.id === id; }) : -1; if (k >= 0) go(k, 1); },
    isOpen: function () { return !!S; },
    PAGES: PAGES.map(function (p) { return p.id; }),
    _state: function () { return S && { page: S.pages[S.i].id, i: S.i, n: S.pages.length, done: S.ctx && S.ctx.isDone, guess: S.guess, world: worldId(), demo: S.M.demo, pages: S.pages.map(function (p) { return p.id; }) }; },
    _next: next, _prev: prev, _card: function (k) { return cardFile(k || 'story'); }, _model: function () { return S && S.M; }
  };
})();
