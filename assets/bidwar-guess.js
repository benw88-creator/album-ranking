/* Bid Wars, guess mode (1.0.2): what each player sees of a 'guess' war.
   The war itself (dealing, sealing, settling, paying) is unchanged and lives in
   the BID WARS module in index.html, /api/bid-war-create and bid_war_submit.

   The figure is real and fixed when the war is dealt: how many times the
   record's English Wikipedia article was viewed over the twelve complete months
   named on the board (Wikimedia pageviews). It is sealed until both players have
   guessed, so nothing here can show it early, and nothing here ever stands in a
   number or a sleeve for one that has not arrived. */
(function () {
  'use strict';
  var MIN = 2, MAX = 7.3;                 // the slider: 100 to 20 million views, on a log scale
  var START = 50000;
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function esc(s) { return window.esc ? window.esc(s) : String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function n(v) { return Math.round(Number(v) || 0).toLocaleString('en-GB'); }
  function reduced() { return !!(window.motionReduced ? motionReduced() : (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)); }
  function buzz(k) { if (window.buzz) try { window.buzz(k); } catch (e) {} }
  function $(id) { return document.getElementById(id); }

  /* A sleeve url the page may load: thumbed, and never a Deezer image under Apple
     rights (apple.js swaps those in the DOM; a preload would still fetch it). */
  function art(u, px) {
    u = String(u || '');
    if (!u) return '';
    if (window.Rights && Rights.ON && /dzcdn|deezer/i.test(u)) return u;   // the DOM swap handles it; never preloaded
    return window.thumb ? thumb(u, px || 600) : u;
  }
  var warm = {};
  function preload(u) {
    if (!u || warm[u] || (window.Rights && Rights.ON && /dzcdn|deezer/i.test(u))) return;
    var im = new Image(); im.decoding = 'async'; im.src = u;
    warm[u] = im.decode ? im.decode().catch(function () {}) : true;
  }
  function prefetch(w) {
    (w && w.records || []).forEach(function (r) { preload(art(r.art)); });
    /* Under Apple rights the Deezer urls above are skipped (never fetched), and
       nothing looked their sleeves up until each card was on screen, so a
       record could open blank (1.0.2 final). The whole deal is named to Apple
       now (one barcode batch) and decoded, the way Cover Fire and the daily
       five do; the first card waits for it, capped (ArcadeKit.ready). */
    if (window.ArcadeKit && ArcadeKit.ready && window.Rights && Rights.ON)
      return ArcadeKit.ready((w && w.records || []).map(function (r) { return { name: r.name, album: r.name, artist: r.artist, art: r.art, kind: 'album' }; }), 1500);
    return null;
  }

  function ym(s) { var m = /^(\d{4})-(\d{2})$/.exec(String(s || '')); return m ? MON[+m[2] - 1] + ' ' + m[1] : ''; }
  /* "Dec 2025 – Nov 2026", read off the war (every record carries the same window) */
  function period(w) {
    var r = (w && w.records || [])[0] || {};
    var a = ym(r.from), b = ym(r.to);
    return a && b ? a + ' – ' + b : '';
  }
  function sleeve(r, cls) {
    var u = art(r.art);
    return '<span class="wg-sl ' + (cls || '') + '">' + (u ? '<img alt="" decoding="async" src="' + esc(u) + '" onerror="this.remove()">' : '') + '</span>';
  }

  // ---- guessing, one record at a time ---------------------------------------
  var st = null;   // { w, i, guesses, submit }

  function toVal(p) { var v = Math.pow(10, MIN + (p / 1000) * (MAX - MIN)); var mag = Math.pow(10, Math.max(0, Math.floor(Math.log10(v)) - 1)); return Math.round(v / mag) * mag; }
  function toPos(v) { return Math.max(0, Math.min(1000, Math.round((Math.log10(Math.max(1, v)) - MIN) / (MAX - MIN) * 1000))); }
  function ticks() {
    return [[100, '100'], [1e3, '1K'], [1e4, '10K'], [1e5, '100K'], [1e6, '1M'], [1e7, '10M']].map(function (t) {
      return '<span style="left:' + (toPos(t[0]) / 10) + '%">' + t[1] + '</span>';
    }).join('');
  }

  function board(w, opts) {
    st = { w: w, i: 0, guesses: {}, submit: opts.submit, lock: 0 };
    var warmP = prefetch(w), mine = st;
    var when = period(w);
    $('war-board').innerHTML =
      '<div class="wg">' +
        '<div class="wg-dots" aria-hidden="true"></div>' +
        '<div class="wg-deck"></div>' +
        '<p class="wg-q">How many Wikipedia searches did it get?</p>' +
        (when ? '<p class="wg-when">Last 12 months &middot; ' + esc(when) + '</p>' : '') +
        '<label class="wg-num"><input id="wg-input" type="text" inputmode="numeric" enterkeyhint="done" autocomplete="off" aria-label="Your guess, in Wikipedia searches"></label>' +
        '<div class="wg-slide"><input id="wg-range" class="wg-range" type="range" min="0" max="1000" step="1" aria-label="Your guess, on a scale from 100 to 20 million">' +
        '<div class="wg-ticks" aria-hidden="true">' + ticks() + '</div></div>' +
      '</div>';
    var input = $('wg-input'), range = $('wg-range');
    var lastMag = 0;
    function set(v, from) {
      v = Math.max(0, Math.min(999999999999, Math.round(v) || 0));
      st.v = v;
      if (from !== 'input') input.value = v ? n(v) : '';
      if (from !== 'range') range.value = toPos(v);
      range.style.setProperty('--p', (range.value / 10) + '%');
      var mag = v ? Math.floor(Math.log10(v)) : 0;
      if (from === 'range' && mag !== lastMag) buzz('select');
      lastMag = mag;
      var b = $('war-submit'); if (b) b.disabled = !(v > 0);
    }
    st.set = set;
    range.addEventListener('input', function () { set(toVal(+range.value), 'range'); });
    input.addEventListener('input', function () {
      var digits = input.value.replace(/\D/g, '').slice(0, 12);
      set(+digits, 'input');
      input.value = digits ? n(+digits) : '';
    });
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); input.blur(); primary(); } });
    // A tap on the number selects it, so typing replaces the starting guess rather than adding to it.
    input.addEventListener('focus', function () { setTimeout(function () { try { input.select(); } catch (x) {} }, 0); });
    if (warmP) warmP.then(function () { if (st === mine && !$('war-board').querySelector('.wg-card')) deal(false); });
    else deal(false);
  }

  function deal(animate) {
    var w = st.w, recs = w.records || [], r = recs[st.i];
    $('war-board').querySelector('.wg-dots').innerHTML = recs.map(function (_, k) {
      return '<i class="' + (k < st.i ? 'done' : k === st.i ? 'now' : '') + '"></i>';
    }).join('') + '<span>' + (st.i + 1) + ' of ' + recs.length + '</span>';
    var deck = $('war-board').querySelector('.wg-deck');
    var old = deck.querySelector('.wg-card');
    var card = document.createElement('div');
    card.className = 'wg-card' + (animate && !reduced() ? ' in' : '');
    card.innerHTML = sleeve(r) + '<div class="wg-nm">' + esc(r.name) + '</div><div class="wg-ar">' + esc(r.artist) + '</div>';
    if (old) {
      if (animate && !reduced()) { old.classList.add('out'); setTimeout(function () { old.remove(); }, 220); }
      else old.remove();
    }
    deck.appendChild(card);
    st.set(START, 'deal');
    var b = $('war-submit');
    if (b) b.textContent = st.i === recs.length - 1 ? 'Lock in and send' : 'Lock in';
  }

  function primary() {
    if (!st) return;
    var now = Date.now();
    if (now - st.lock < 400 || !(st.v > 0)) return;   // a double tap must not lock the next record unseen
    st.lock = now;
    var recs = st.w.records || [];
    st.guesses[recs[st.i].album_id] = st.v;
    buzz('tap');
    if (st.i < recs.length - 1) { st.i++; deal(true); return; }
    var b = $('war-submit'); if (b) { b.disabled = true; b.textContent = 'Sending…'; }
    st.submit(st.guesses);
  }
  function failed() { var b = $('war-submit'); if (b) { b.disabled = false; b.textContent = 'Try again'; } }

  // ---- waiting ---------------------------------------------------------------
  function waiting(w, guesses) {
    $('war-mybids').innerHTML = '<h3 class="prof-section-title" style="margin-top:0;">Your guesses</h3>' +
      (w.records || []).map(function (r) {
        return '<div class="war-rev in wg-row">' + sleeve(r, 'sm') +
          '<div class="war-rec-meta"><div class="war-rec-nm">' + esc(r.name) + '</div><div class="war-rec-ar">' + esc(r.artist) + '</div></div>' +
          '<div class="wg-mine">' + n((guesses || {})[r.album_id]) + '</div></div>';
      }).join('') +
      (period(w) ? '<p class="wg-when">Wikipedia searches &middot; ' + esc(period(w)) + '</p>' : '');
  }

  // ---- the reveal --------------------------------------------------------------
  /* How far a guess was, as people say it: "spot on", "+12%", "3.4× too high". */
  function off(g, v) {
    g = Number(g) || 0; v = Number(v) || 0;
    if (!v) return '';
    if (g === v) return 'spot on';
    var r = g / v;
    if (r >= 2) return (r < 10 ? r.toFixed(1) : Math.round(r)) + '× over';
    if (r <= 0.5) return (g ? (1 / r < 10 ? (1 / r).toFixed(1) : Math.round(1 / r)) + '× under' : 'no guess');
    var p = Math.round((r - 1) * 100);
    return p === 0 ? 'within 1%' : (p > 0 ? '+' : '−') + Math.abs(p) + '%';
  }
  /* One settled record: the real number, both guesses on one log line. */
  function row(r, w, meId, themName) {
    var iAmInit = w.initiator_id === meId;
    var mine = Number(iAmInit ? r.bid_initiator : r.bid_opponent) || 0;
    var theirs = Number(iAmInit ? r.bid_opponent : r.bid_initiator) || 0;
    var v = Number(r.value) || 0;
    var won = r.won_by && r.won_by === meId, tie = !r.won_by;
    var pts = [v, mine, theirs].filter(function (x) { return x > 0; });
    var lo = Math.log10(Math.min.apply(null, pts) / 1.6), hi = Math.log10(Math.max.apply(null, pts) * 1.6);
    function at(x) { return x > 0 ? ((Math.log10(x) - lo) / (hi - lo) * 100).toFixed(1) + '%' : '0%'; }
    return '<div class="war-rev wg-res' + (tie ? ' tie' : won ? ' won' : ' lost') + '" data-v="' + v + '">' +
      '<div class="wg-res-top">' + sleeve(r, 'sm') +
        '<div class="war-rec-meta"><div class="war-rec-nm">' + esc(r.name) + '</div><div class="war-rec-ar">' + esc(r.artist) + '</div></div>' +
        '<div class="wg-real"><b class="wg-count">' + n(v) + '</b><small>searches</small></div></div>' +
      '<div class="wg-line" aria-hidden="true"><i class="wg-mk real" style="--x:' + at(v) + '"></i>' +
        '<i class="wg-mk me' + (won ? ' win' : '') + '" style="--x:' + at(mine) + '"></i><i class="wg-mk them' + (!won && !tie ? ' win' : '') + '" style="--x:' + at(theirs) + '"></i></div>' +
      '<div class="wg-gs"><span class="me' + (won ? ' win' : '') + '"><em>You</em> ' + n(mine) + ' <small>' + off(mine, v) + '</small></span>' +
        '<span class="them' + (!won && !tie ? ' win' : '') + '"><em>' + esc(themName) + '</em> ' + n(theirs) + ' <small>' + off(theirs, v) + '</small></span></div>' +
      (r.article ? '<p class="wg-src">Wikipedia article: ' + esc(r.article) + '</p>' : '') +
    '</div>';
  }
  /* A row arriving: the real number counts up from nothing, the markers slide in. */
  function land(el) {
    if (!el) return;
    var c = el.querySelector('.wg-count'), v = +el.getAttribute('data-v') || 0;
    if (c && window.Play && Play.count && !reduced()) Play.count(c, 0, v, 900, n);
    if (el.classList.contains('won')) buzz('select');
  }

  window.WarGuess = { board: board, primary: primary, failed: failed, waiting: waiting, row: row, land: land, prefetch: prefetch, period: period, active: function () { return !!st; }, reset: function () { st = null; } };
})();
