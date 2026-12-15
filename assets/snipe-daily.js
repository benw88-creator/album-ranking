/* SEARCH SNIPE DAILY (1.0.2). Five records, the same for everybody today; guess
   each one's Wikipedia searches (English Wikipedia readers over the twelve
   complete months before today). No clock, no opponent, one completed run a day.

   - The deal comes from GET /api/bid-war-create?path=daily&d=<London day>
     (api/_snipe.js): seeded by the day, so a reload or a second device is dealt
     the same five, never a fresh set.
   - Each guess is written to crate_snipe_v1 (synced, SYNC_KEYS) BEFORE its real
     figure is shown, and a written guess is final: closing, reloading or
     reopening resumes at the next record. Cross-device merge keeps the longer
     run for a day and never shortens one (merge()).
   - Score: SnipeScore.points (assets/snipe-score.js, selfchecked), 100 a
     record on a log scale, out of 500. Recomputed from the guesses and the
     figures, never stored as a claim; the stored total is display only.
   - Pays nothing, no board. Silent: haptics only. Sleeves follow ArcadeKit
     (Apple under Rights through apple.js's swap; never altered). */
(function () {
  'use strict';
  var K = window.ArcadeKit, S = window.SnipeScore;
  if (!K || !S) return;
  var KEY = 'crate_snipe_v1', BOARD = 'crate_snipe_board';
  var MIN = 2, MAX = 7.3, START = 50000;
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var esc = K.esc;
  function n(v) { return Math.round(Number(v) || 0).toLocaleString('en-GB'); }
  function buzz(k) { if (window.buzz) try { window.buzz(k); } catch (e) {} }
  function api() { return (window.Native && Native.api) || ''; }

  /* ---- storage ---------------------------------------------------------- */
  function store() {
    var s; try { s = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
    s = s && typeof s === 'object' ? s : {}; s.days = s.days && typeof s.days === 'object' ? s.days : {};
    return s;
  }
  function save(s) {
    // keep a season of days; older ones are only ever a total
    var keys = Object.keys(s.days).sort();
    keys.slice(0, Math.max(0, keys.length - 120)).forEach(function (k) { delete s.days[k]; });
    // only the latest day keeps its pinned five (see pinned()): app_state stays small
    keys.slice(0, -1).forEach(function (k) { var r = s.days[k]; if (r) { delete r.r; delete r.p; } });
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {}
    if (window.Cloud && Cloud.push) Cloud.push(KEY);
  }
  function dayRec(s, d) { var r = s.days[d]; if (!r || !Array.isArray(r.g)) r = s.days[d] = { g: [] }; return r; }
  /* Two devices: per day the run with more locked guesses wins (a guess is final,
     so the shorter is a prefix of the longer); equal length keeps this device's. */
  function merge(a, b) {
    a = a || {}; b = b || {};
    var A = a.days || {}, B = b.days || {}, out = { days: {} };
    Object.keys(B).concat(Object.keys(A)).forEach(function (d) {
      var x = A[d], y = B[d];
      var gx = x && Array.isArray(x.g) ? x.g.length : -1, gy = y && Array.isArray(y.g) ? y.g.length : -1;
      out.days[d] = gx >= gy ? x : y;
    });
    return out;
  }
  function today() { return (window.__vinallTest && window.__snipeToday) || K.day(); }
  function done(d) { var r = store().days[d || today()]; return !!(r && r.g && r.g.length >= S.PER_DAY); }

  /* ---- the deal --------------------------------------------------------- */
  var deal = null, dealP = null;
  function readBoard(d) { try { var b = JSON.parse(localStorage.getItem(BOARD)); return b && b.day === d && b.records && b.records.length === S.PER_DAY ? b : null; } catch (e) { return null; } }
  /* The five a run began with are pinned in the synced day record at the first
     guess (name, artist, figure, period). Every later guess, the score and the
     end screen use the pin, so a run resumed on another device, after the cache
     went, or on a day the server dealt differently (a lookup that failed) is
     still scored against the records it was played on. Sleeves come from the
     served deal when it matches. */
  function pinned(d) { var r = store().days[d]; return r && Array.isArray(r.r) && r.r.length === S.PER_DAY ? r : null; }
  function withPin(j, d) {
    var p = pinned(d); if (!p) return j;
    var art = {};
    ((j && j.records) || []).forEach(function (x) { art[(x.name + '|' + x.artist).toLowerCase()] = x.art; });
    return { day: d, from: (p.p && p.p[0]) || (j && j.from), to: (p.p && p.p[1]) || (j && j.to),
      records: p.r.map(function (x) { return { name: x[0], artist: x[1], value: x[2], art: art[(x[0] + '|' + x[1]).toLowerCase()] || '' }; }) };
  }
  function pin(rec) {
    if (rec.r || !deal) return;
    rec.r = deal.records.map(function (x) { return [x.name, x.artist, x.value]; });
    rec.p = [deal.from, deal.to];
  }
  function load(d) {
    if (deal && deal.day === d) return Promise.resolve(deal = withPin(deal, d));
    var b = readBoard(d); if (b) { deal = withPin(b, d); return Promise.resolve(deal); }
    if (dealP) return dealP;
    dealP = fetch(api() + '/api/bid-war-create?path=daily&d=' + encodeURIComponent(d))
      .then(function (r) { if (!r.ok) throw new Error('daily ' + r.status); return r.json(); })
      .then(function (j) {
        if (!j || j.day !== d || !j.records || j.records.length !== S.PER_DAY) throw new Error('daily shape');
        try { localStorage.setItem(BOARD, JSON.stringify(j)); } catch (e) {}
        return (deal = withPin(j, d));
      }, function (e) {
        if (pinned(d)) return (deal = withPin(null, d));   // offline mid-run: the pin is enough to carry on
        throw e;
      })
      .finally(function () { dealP = null; });
    return dealP;
  }
  function asRecord(r) { return { name: r.name, album: r.name, artist: r.artist, art: r.art, kind: 'album' }; }
  function ym(s) { var m = /^(\d{4})-(\d{2})$/.exec(String(s || '')); return m ? MON[+m[2] - 1] + ' ' + m[1] : ''; }
  function period() { return deal ? ym(deal.from) + ' – ' + ym(deal.to) : ''; }
  function off(g, v) {
    g = Number(g) || 0; v = Number(v) || 0;
    if (!v) return '';
    if (g === v) return 'Spot on';
    var r = g / v;
    if (r >= 2) return (r < 10 ? r.toFixed(1) : Math.round(r)) + '× too high';
    if (r <= 0.5) return (1 / r < 10 ? (1 / r).toFixed(1) : Math.round(1 / r)) + '× too low';
    var p = Math.round((r - 1) * 100);
    return p === 0 ? 'Within 1%' : (p > 0 ? '+' : '−') + Math.abs(p) + '%';
  }

  /* ---- the sheet -------------------------------------------------------- */
  var sheet = null, st = null;   // { d, i, reveal, v }
  function ensure() {
    if (sheet) return sheet;
    sheet = K.sheet({ id: 'snipe-daily', cls: 'sd', label: 'Search Snipe daily', onClose: function () { st = null; paintEntry(); } });
    sheet.root.addEventListener('click', onClick);
    return sheet;
  }
  function top() {
    return '<div class="sd-top"><button class="sd-x" data-sd="close" aria-label="Close"><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></button>' +
      '<span class="sd-brand">Search Snipe</span><span class="sd-pill">Daily</span></div>';
  }
  function sleeve(r, cls) {
    return '<span class="sd-sl ' + (cls || '') + '">' + (r.art ? '<img alt="" decoding="async" src="' + esc(r.art) + '" onload="this.classList.add(\'ld\')" onerror="this.remove()">' : '') + '</span>';
  }
  function dots(i, reveal) {
    var h = '';
    for (var k = 0; k < S.PER_DAY; k++) h += '<i class="' + (k < i || (k === i && reveal) ? 'done' : k === i ? 'now' : '') + '"></i>';
    return '<div class="sd-dots" aria-hidden="true">' + h + '</div><div class="sd-count">' + (i + 1) + ' of ' + S.PER_DAY + '</div>';
  }

  function open() {
    ensure(); sheet.open(); buzz('soft');
    var d = today();
    st = { d: d, i: 0, reveal: false, v: START };
    sheet.paint(top() + '<div class="sd-wait"><i></i></div>', true);
    load(d).then(function () {
      if (!st || st.d !== d) return;
      K.ready(deal.records.map(asRecord), 1500).then(function () { if (st && st.d === d) resume(); });
    }, function () {
      if (!st) return;
      sheet.paint(top() + '<div class="sd-empty"><h2>Today’s five aren’t ready</h2><p>Check your connection and try again.</p><button class="sd-go" data-sd="retry">Try again</button></div>', true);
    });
  }
  function resume() {
    var g = dayRec(store(), st.d).g;
    if (g.length >= S.PER_DAY) return paintEnd(true);
    st.i = g.length; st.reveal = false; st.v = START;
    paintGuess(true);
  }

  function toVal(p) { var v = Math.pow(10, MIN + (p / 1000) * (MAX - MIN)); var mag = Math.pow(10, Math.max(0, Math.floor(Math.log10(v)) - 1)); return Math.round(v / mag) * mag; }
  function toPos(v) { return Math.max(0, Math.min(1000, Math.round((Math.log10(Math.max(1, v)) - MIN) / (MAX - MIN) * 1000))); }
  function ticks() {
    return [[100, '100'], [1e3, '1K'], [1e4, '10K'], [1e5, '100K'], [1e6, '1M'], [1e7, '10M']].map(function (t) {
      return '<span style="left:' + (toPos(t[0]) / 10) + '%">' + t[1] + '</span>';
    }).join('');
  }

  function paintGuess(enter) {
    var r = deal.records[st.i];
    sheet.paint(top() +
      '<div class="sd-body">' + dots(st.i, false) +
        '<div class="sd-card">' + sleeve(r) + '<div class="sd-nm">' + esc(r.name) + '</div><div class="sd-ar">' + esc(r.artist) + '</div></div>' +
        '<p class="sd-q">How many Wikipedia searches?</p>' +
        '<p class="sd-when">' + esc(period()) + '</p>' +
        '<label class="sd-num"><input id="sd-input" type="text" inputmode="numeric" enterkeyhint="done" autocomplete="off" aria-label="Your guess, in Wikipedia searches"></label>' +
        '<div class="sd-slide"><input id="sd-range" class="wg-range" type="range" min="0" max="1000" step="1" aria-label="Your guess, on a scale from 100 to 20 million">' +
        '<div class="wg-ticks" aria-hidden="true">' + ticks() + '</div></div>' +
        '<button class="sd-go" id="sd-lock" data-sd="lock">Lock in</button>' +
      '</div>', enter);
    var input = document.getElementById('sd-input'), range = document.getElementById('sd-range'), lastMag = 0;
    function set(v, from) {
      v = Math.max(0, Math.min(999999999999, Math.round(v) || 0));
      st.v = v;
      if (from !== 'input') input.value = v ? n(v) : '';
      if (from !== 'range') range.value = toPos(v);
      range.style.setProperty('--p', (range.value / 10) + '%');
      var mag = v ? Math.floor(Math.log10(v)) : 0;
      if (from === 'range' && mag !== lastMag) buzz('select');
      lastMag = mag;
      document.getElementById('sd-lock').disabled = !(v > 0);
    }
    range.addEventListener('input', function () { set(toVal(+range.value), 'range'); });
    input.addEventListener('input', function () {
      var digits = input.value.replace(/\D/g, '').slice(0, 12);
      set(+digits, 'input');
      input.value = digits ? n(+digits) : '';
    });
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); input.blur(); lock(); } });
    input.addEventListener('focus', function () { setTimeout(function () { try { input.select(); } catch (x) {} }, 0); });
    set(st.v, 'deal');
  }

  function lock() {
    if (!st || st.reveal || !(st.v > 0)) return;
    // Next and Lock in sit in the same place: a double tap on Next must not lock the new record unseen.
    if (Date.now() - (st.nextAt || 0) < 450) return;
    var s = store(), rec = dayRec(s, st.d);
    if (rec.g.length !== st.i) { deal = withPin(deal, st.d); resume(); return; }   // another tab or device got here first: its guess (and its five) stand
    pin(rec);
    rec.g.push(st.v);
    if (rec.g.length >= S.PER_DAY) rec.s = S.total(rec.g, deal.records.map(function (r) { return r.value; }));
    save(s);                                       // written before the figure is shown
    st.reveal = true;
    if (rec.g.length >= S.PER_DAY && window.notePlay) notePlay('bidwar');
    paintReveal();
  }

  function paintReveal() {
    var r = deal.records[st.i], g = dayRec(store(), st.d).g[st.i], pts = S.points(g, r.value), last = st.i >= S.PER_DAY - 1;
    sheet.paint(top() +
      '<div class="sd-body">' + dots(st.i, true) +
        '<div class="sd-card">' + sleeve(r) + '<div class="sd-nm">' + esc(r.name) + '</div><div class="sd-ar">' + esc(r.artist) + '</div></div>' +
        '<div class="sd-real"><b id="sd-real">0</b><small>Wikipedia searches</small></div>' +
        '<div class="sd-mine">You said ' + n(g) + ' · ' + esc(off(g, r.value)) + '</div>' +
        '<div class="sd-pts' + (pts >= 90 ? ' hot' : '') + '">+' + pts + '</div>' +
        '<button class="sd-go" data-sd="next">' + (last ? 'See your score' : 'Next record') + '</button>' +
      '</div>', false);
    K.countTo(document.getElementById('sd-real'), r.value, 700);
    buzz(pts >= 90 ? 'good' : 'tap');
  }

  function paintEnd(enter) {
    var g = dayRec(store(), st.d).g, vals = deal.records.map(function (r) { return r.value; }), t = S.total(g, vals);
    sheet.paint(top() +
      '<div class="sd-end">' +
        '<span class="sd-k">Today</span>' +
        '<div class="sd-total"><b>' + n(t) + '</b><small>/ ' + S.OUT_OF + '</small></div>' +
        '<div class="sd-rows">' + deal.records.map(function (r, i) {
          return '<div class="sd-row">' + sleeve(r, 'sm') +
            '<div class="sd-row-t"><b>' + esc(r.name) + '</b><small>' + n(r.value) + ' · you ' + n(g[i]) + '</small></div>' +
            '<span class="sd-row-p">' + S.points(g[i], r.value) + '</span></div>';
        }).join('') + '</div>' +
        '<p class="sd-when">Wikipedia searches · ' + esc(period()) + '</p>' +
        '<button class="sd-go" data-sd="close">Back tomorrow</button>' +
      '</div>', enter);
  }

  function onClick(e) {
    var b = e.target.closest('[data-sd]'); if (!b) return;
    var k = b.getAttribute('data-sd');
    if (k === 'close') { sheet.close(); return; }
    if (k === 'retry') { open(); return; }
    if (k === 'lock') { lock(); return; }
    if (k === 'next') {
      if (st.i >= S.PER_DAY - 1) { paintEnd(true); buzz('big'); return; }
      st.i++; st.reveal = false; st.v = START; st.nextAt = Date.now(); paintGuess(true);
    }
  }

  /* ---- entry points: the Search Snipe page and the Arcade card ------------ */
  function label() {
    var r = store().days[today()];
    if (r && r.g && r.g.length >= S.PER_DAY) return { done: true, t: 'Today ' + n(r.s != null ? r.s : 0) + ' / ' + S.OUT_OF };
    if (r && r.g && r.g.length) return { done: false, t: r.g.length + ' of ' + S.PER_DAY + ' guessed' };
    return { done: false, t: 'Five records, no clock' };
  }
  function paintEntry() {
    var l = label();
    var host = document.getElementById('snipe-daily-entry');
    if (host) {
      host.innerHTML = '<button type="button" class="sd-entry' + (l.done ? ' is-done' : '') + '" data-sd-open>' +
        '<span class="sd-entry-k">Daily</span><b>' + (l.done ? 'Played today' : 'Today’s five') + '</b><small>' + esc(l.t) + '</small>' +
        '<span class="sd-entry-go" aria-hidden="true">' + (l.done ? 'See it' : 'Play') + '</span></button>';
    }
    var c = document.getElementById('war-card-status');
    if (c) c.textContent = l.done ? l.t : 'Daily ready';
  }

  function init() {
    var host = document.getElementById('snipe-daily-entry');
    if (host) host.addEventListener('click', function (e) { if (e.target.closest('[data-sd-open]')) open(); });
    var view = document.getElementById('view-wars');
    if (view) new MutationObserver(function () { if (view.style.display !== 'none') paintEntry(); }).observe(view, { attributes: true, attributeFilter: ['style'] });
    paintEntry();
    window.addEventListener('focus', paintEntry);
  }

  window.SnipeDaily = { open: open, done: function () { try { return done(); } catch (e) { return false; } }, merge: merge, paintEntry: paintEntry, KEY: KEY,
    _test: function () { return { st: st, deal: deal, store: store, today: today }; } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
