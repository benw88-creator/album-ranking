/* ================================================================
   TIME MACHINE (1.0.2): put every record in its place on the timeline.

   One record in your hand, a timeline under it. Drag it (or tap a gap,
   then tap again) to where it belongs. Right, and it locks in, the line
   grows and the next record is harder to place. Wrong, and the run is over.

   THE DATES. assets/tm-albums.json, built by
   scripts/arcade/build-timemachine.mjs: every date is MusicBrainz's
   first-release-date for the album (the original, not a remaster), and a
   record whose year disagreed with the year VINALL already ships was left
   out rather than guessed. Never edit a date by hand.

   FAIR TIES. Only the year is asked. A placement is right when
   left.year <= year <= right.year, so a record released the same year as
   a neighbour is right on either side of it, and the reveal says so.

   PACING. The first record is an anchor. Each next record is picked so the
   gap to its nearest year on the line shrinks as the line grows (about
   14 years apart at the start, same-year squeezes after ~17), so a run
   starts with decades and ends with months.

   SCORING. 100 a record + a precision bonus for a narrow window
   (900 / (window + 3), window = years between the neighbours), times a
   pace multiplier that steps up every 3 records (x1, x1.25, x1.5 …).
   Daily: one deal for everybody, seeded by the London date; the first
   finished run of the day is the day's score. Endless: a fresh deal.

   Silent (games make no sound); haptics through window.buzz. Sleeves are
   whole <img>s, never rotated, filtered or masked: motion is on wrappers.
   ================================================================ */
(function () {
  'use strict';
  var K = window.ArcadeKit; if (!K) return;
  var DATA_URL = '/assets/tm-albums.json?v=1';
  var KEY = 'timemachine';
  var ST = K.store('vinall_timemachine_v1');
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var esc = K.esc;

  var REC = null;           // [{t,a,d,y,art}]
  var S = null;             // the run
  var sheet = null;
  var drag = null;
  var pending = -1;         // tapped slot awaiting a second tap

  function ensure() {
    if (sheet) return sheet;
    sheet = K.sheet({ id: 'timemachine', cls: 'tm', label: 'Time Machine', onClose: onClosed });
    sheet.root.addEventListener('click', onClick);
    sheet.root.addEventListener('pointerdown', onDown);
    return sheet;
  }
  function onClosed() { endDrag(true); paintCard(); }

  function load() {
    if (REC) return Promise.resolve(REC);
    return K.data(DATA_URL).then(function (j) {
      REC = (j.r || []).map(function (r) { return { t: r[0], a: r[1], d: r[2], y: +String(r[2]).slice(0, 4), art: r[3] }; })
        .filter(function (r) { return r.y > 1900 && r.t && r.a; });
      return REC;
    });
  }
  /* The year only, everywhere: MusicBrainz's first day and month are sometimes
     a promo pressing's, while its year was checked (the build and a person). */
  function nice(d) { return String(d).slice(0, 4); }

  /* ---- the run ---------------------------------------------------------- */
  function newRun(mode) {
    var today = K.day();
    S = { mode: mode, day: today, rnd: K.rng(K.seed('tm|' + (mode === 'daily' ? today : Date.now() + ':' + Math.random()))),
      line: [], left: REC.map(function (_, i) { return i; }), cur: -1, score: 0, placed: 0, over: false, lastArtist: '' };
    // the anchor: a record from the middle of the pool, so both ends have room
    var mid = S.left.filter(function (i) { return REC[i].y >= 1967 && REC[i].y <= 2014; });
    var a = mid[Math.floor(S.rnd() * mid.length)];
    take(a); S.line.push(a); S.lastArtist = REC[a].a;
    deal();
  }
  function take(i) { var k = S.left.indexOf(i); if (k >= 0) S.left.splice(k, 1); }
  function target() { return Math.max(0, Math.round(14 * Math.pow(0.86, S.line.length - 1))); }
  function deal() {
    if (!S.left.length) { S.cur = -1; return finish(true); }
    var want = target(), years = S.line.map(function (i) { return REC[i].y; }), best = null, bestV = Infinity;
    S.left.forEach(function (i) {
      var r = REC[i]; if (r.a === S.lastArtist) return;
      var g = Infinity; for (var k = 0; k < years.length; k++) g = Math.min(g, Math.abs(years[k] - r.y));
      var v = Math.abs(g - want) + S.rnd() * 3.2;
      if (v < bestV) { bestV = v; best = i; }
    });
    if (best == null) best = S.left[0];
    take(best); S.cur = best; S.lastArtist = REC[best].a;
    // the next few sleeves, before they are needed
    K.sleeves([REC[best]].concat(S.left.slice(0, 2).map(function (i) { return REC[i]; })).map(asRecord));
  }
  function asRecord(r) { return { name: r.t, album: r.t, artist: r.a, art: r.art, kind: 'album' }; }
  function bounds(slot) {
    var l = slot > 0 ? REC[S.line[slot - 1]] : null, r = slot < S.line.length ? REC[S.line[slot]] : null;
    return { l: l, r: r };
  }
  function fits(slot, rec) { var b = bounds(slot); return (!b.l || b.l.y <= rec.y) && (!b.r || rec.y <= b.r.y); }
  function rightSlot(rec) { for (var s = 0; s <= S.line.length; s++) if (fits(s, rec)) return s; return S.line.length; }
  function mult() { return 1 + 0.25 * Math.floor(S.placed / 3); }
  function points(slot) {
    var b = bounds(slot), lo = b.l ? b.l.y : 1950, hi = b.r ? b.r.y : 2030;
    return Math.round((100 + 900 / (Math.max(0, hi - lo) + 3)) * mult());
  }

  /* ---- painting --------------------------------------------------------- */
  function open() {
    ensure(); sheet.open(); K.buzz('soft');
    if (!REC) { sheet.paint('<div class="tm-wait"><i></i></div>'); }
    load().then(function () { if (S && !S.over) paintPlay(true); else paintIntro(); }, function () {
      sheet.paint(top('') + '<div class="tm-empty"><h2>Can’t reach the records</h2><p>Check your connection and try again.</p><button class="tm-go" data-tm="retry">Try again</button></div>', true);
    });
  }
  function top(right) {
    return '<div class="tm-top"><button class="tm-x" data-tm="close" aria-label="Close"><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></button>' +
      '<span class="tm-brand">Time Machine</span><span class="tm-topr">' + (right || '') + '</span></div>';
  }
  function stats() { var s = ST.get(); s.daily = s.daily || {}; return s; }
  function paintIntro() {
    var s = stats(), today = s.daily[K.day()];
    var html = top('') +
      '<div class="tm-intro">' +
        '<div class="tm-hero" aria-hidden="true"><span class="tm-hero-line"></span>' +
          ['1969', '1977', '1991', '2011'].map(function (y, i) { return '<b style="--i:' + i + '">' + y + '</b>'; }).join('') + '</div>' +
        '<h1 class="tm-h1">Put every record<br>in its year.</h1>' +
        '<div class="tm-modes">' +
          '<button class="tm-mode" data-tm="daily"><span class="tm-mode-k">Daily</span><b>' + (today ? today.placed + ' placed · ' + today.score.toLocaleString('en-GB') : 'Play today') + '</b></button>' +
          '<button class="tm-mode" data-tm="endless"><span class="tm-mode-k">Endless</span><b>' + (s.best ? 'Best ' + s.best.toLocaleString('en-GB') : 'Play') + '</b></button>' +
        '</div>' +
      '</div>';
    sheet.paint(html, true);
  }
  function hud() {
    return '<div class="tm-hud"><span><small>Score</small><b id="tm-score">' + S.score.toLocaleString('en-GB') + '</b></span>' +
      '<span><small>Placed</small><b id="tm-placed">' + S.placed + '</b></span>' +
      '<span><small>Pace</small><b id="tm-mult">×' + mult().toFixed(2).replace(/0$/, '').replace(/\.0$/, '') + '</b></span></div>';
  }
  function cardHtml(r) {
    return '<div class="tm-card" id="tm-card" role="button" aria-label="' + esc(r.t + ' by ' + r.a + '. Drag it onto the timeline, or tap a gap.') + '">' +
      '<span class="tm-sl"><img alt="" decoding="async" src="' + esc(r.art) + '" onload="this.classList.add(\'ld\')" onerror="this.remove()"></span>' +
      '<span class="tm-cardtx"><b>' + esc(r.t) + '</b><small>' + esc(r.a) + '</small><em>Drag onto the line, or tap a gap</em></span></div>';
  }
  function rowHtml(i, extra) {
    var r = REC[i];
    return '<li class="tm-row' + (extra || '') + '" data-rec="' + i + '"><span class="tm-yr">' + r.y + '</span>' +
      '<span class="tm-sl sm"><img alt="" decoding="async" src="' + esc(r.art) + '" onload="this.classList.add(\'ld\')" onerror="this.remove()"></span>' +
      '<span class="tm-rowtx"><b>' + esc(r.t) + '</b><small>' + esc(r.a) + '</small></span></li>';
  }
  function slotHtml(s) { return '<li class="tm-slot" data-slot="' + s + '"><button type="button" data-tm="slot" data-s="' + s + '" aria-label="Place here"><i></i></button></li>'; }
  function lineHtml() {
    var out = ['<li class="tm-cap">Earlier</li>'];
    for (var s = 0; s <= S.line.length; s++) { out.push(slotHtml(s)); if (s < S.line.length) out.push(rowHtml(S.line[s])); }
    out.push('<li class="tm-cap">Later</li>');
    return out.join('');
  }
  /* Deezer's sleeves on the web need Deezer's logo where they are shown (mandatory, unaltered: the footer's
     wordmark, which this full-screen sheet covers). Apple's (Rights on) are an owner decision: BASELINE §5. */
  function credit() {
    return window.Rights && Rights.ON ? '' : '<a class="dz-credit tm-dz" href="https://www.deezer.com" target="_blank" rel="noopener">Sleeves from <img class="dz-wordmark" src="/assets/deezer-logo.png" alt="Deezer" width="72" height="20"></a>';
  }
  function paintPlay(enter) {
    pending = -1;
    sheet.paint(top('<span class="tm-pill">' + (S.mode === 'daily' ? 'Daily' : 'Endless') + '</span>') + hud() +
      '<div class="tm-deck" id="tm-deck">' + (S.cur >= 0 ? cardHtml(REC[S.cur]) : '') + '</div>' +
      '<div class="tm-scroll" id="tm-scroll"><ol class="tm-line" id="tm-line">' + lineHtml() + '</ol></div>' + credit(), enter);
    centreOn(S.line.length > 1 ? null : 0);
  }
  function centreOn(recIdx) {
    var sc = document.getElementById('tm-scroll'); if (!sc) return;
    var el = recIdx == null ? null : sc.querySelector('[data-rec="' + (recIdx === 0 ? S.line[0] : recIdx) + '"]');
    if (el) sc.scrollTop = Math.max(0, el.offsetTop - sc.clientHeight / 2 + el.offsetHeight / 2);
  }

  /* ---- placing ---------------------------------------------------------- */
  function place(slot, fromRect) {
    if (!S || S.over || S.cur < 0) return;
    var rec = REC[S.cur], ok = fits(slot, rec), idx = S.cur, right = ok ? slot : rightSlot(rec);
    var b = bounds(slot), tie = ok && ((b.l && b.l.y === rec.y) || (b.r && b.r.y === rec.y));
    var line = document.getElementById('tm-line'), sc = document.getElementById('tm-scroll');
    var before = {};
    if (line) line.querySelectorAll('.tm-row').forEach(function (el) { before[el.dataset.rec] = el.getBoundingClientRect().top; });
    if (ok) {
      var got = points(slot);
      S.line.splice(slot, 0, idx); S.score += got; S.placed++;
      S.cur = -1;
      if (line) { line.innerHTML = lineHtml(); }
      var row = line && line.querySelector('[data-rec="' + idx + '"]');
      if (row) {
        row.classList.add('tm-new');
        if (tie) row.insertAdjacentHTML('beforeend', '<span class="tm-tie">Same year · either side counts</span>');
        row.insertAdjacentHTML('beforeend', '<span class="tm-plus">+' + got + '</span>');
        keepInView(sc, row);
      }
      flip(line, before, row, fromRect);
      K.buzz(S.placed % 5 === 0 ? 'big' : 'good');
      K.countTo(document.getElementById('tm-score'), S.score);
      var pl = document.getElementById('tm-placed'); if (pl) pl.textContent = S.placed;
      var m = document.getElementById('tm-mult'); if (m) m.textContent = '×' + String(mult());
      var deck = document.getElementById('tm-deck');
      deal();
      if (deck && S.cur >= 0) setTimeout(function () {
        if (!S || S.over || !document.getElementById('tm-deck')) return;
        deck.innerHTML = cardHtml(REC[S.cur]);
        if (!K.calm()) { deck.classList.remove('tm-deal'); void deck.offsetWidth; deck.classList.add('tm-deal'); }
      }, K.calm() ? 0 : 260);
    } else {
      S.over = true; S.lost = { rec: idx, chose: slot, right: right };
      K.buzz('bad');
      var deckEl = document.getElementById('tm-deck'); if (deckEl) deckEl.innerHTML = '';
      S.line.splice(right, 0, idx);
      if (line) line.innerHTML = lineHtml();
      var wrong = line && line.querySelector('[data-rec="' + idx + '"]');
      if (wrong) { wrong.classList.add('tm-wrong'); wrong.insertAdjacentHTML('beforeend', '<span class="tm-date">It belongs here</span>'); }
      // where the player put it: the chosen gap, measured in the old line (the record is now inside it)
      var chosen = line && line.querySelector('.tm-slot[data-slot="' + (slot > right ? slot + 1 : slot) + '"]');
      if (chosen) chosen.classList.add('tm-chose');
      flip(line, before, wrong, fromRect);
      if (wrong) keepInView(sc, wrong);
      setTimeout(function () { finish(false); }, K.calm() ? 400 : 1700);
    }
  }
  function keepInView(sc, el) {
    if (!sc || !el) return;
    var top = el.offsetTop - sc.clientHeight * 0.4;
    if (K.calm()) sc.scrollTop = top; else sc.scrollTo({ top: top, behavior: 'smooth' });
  }
  /* FLIP: rows slide from where they were; the new row flies from the card. */
  function flip(line, before, row, fromRect) {
    if (!line || K.calm()) return;
    line.querySelectorAll('.tm-row').forEach(function (el) {
      var was = before[el.dataset.rec]; if (was == null || el === row) return;
      var dy = was - el.getBoundingClientRect().top; if (Math.abs(dy) < 1) return;
      el.animate([{ transform: 'translateY(' + dy + 'px)' }, { transform: 'none' }], { duration: 340, easing: 'cubic-bezier(.2,.8,.2,1)' });
    });
    if (row && fromRect) {
      var to = row.getBoundingClientRect();
      var dx = fromRect.left - to.left, dy2 = fromRect.top - to.top, sx = Math.max(.5, Math.min(1.6, fromRect.width / to.width));
      row.animate([
        { transform: 'translate(' + dx + 'px,' + dy2 + 'px) scale(' + sx + ')', opacity: .9, offset: 0 },
        { transform: 'translate(0,0) scale(1.035)', opacity: 1, offset: .72 },
        { transform: 'none', opacity: 1, offset: 1 }
      ], { duration: 420, easing: 'cubic-bezier(.2,.85,.25,1)' });
    }
  }

  function finish(cleared) {
    S.over = true;
    var s = stats(), newBest = false, counted = false;
    s.runs = (s.runs || 0) + 1;
    if (S.mode === 'daily') {
      if (!s.daily[S.day]) { s.daily[S.day] = { score: S.score, placed: S.placed }; counted = true; }
      // keep a fortnight of dailies
      Object.keys(s.daily).sort().slice(0, -14).forEach(function (d) { delete s.daily[d]; });
    }
    if (S.score > (s.best || 0)) { s.best = S.score; newBest = S.placed > 0; }
    if (S.placed > (s.longest || 0)) s.longest = S.placed;
    ST.set(s);
    if (window.notePlay) try { notePlay(KEY, { score: S.score }); } catch (e) {}
    K.buzz(newBest ? 'big' : 'press');
    var lost = S.lost && REC[S.lost.rec];
    var html = '<div class="tm-end" role="status">' +
      '<span class="tm-mode-k">' + (cleared ? 'Every record placed' : (S.mode === 'daily' ? 'Daily' : 'Endless') + ' · run over') + '</span>' +
      '<b class="tm-end-score" id="tm-end-score">0</b>' +
      '<p class="tm-end-sub">' + S.placed + ' record' + (S.placed === 1 ? '' : 's') + ' in order' + (newBest ? ' · <em>New best</em>' : s.best ? ' · Best ' + s.best.toLocaleString('en-GB') : '') + '</p>' +
      (lost ? '<p class="tm-end-why"><b>' + esc(lost.t) + '</b> came out in ' + esc(nice(lost.d)) + '.</p>' : '') +
      (S.mode === 'daily' && !counted ? '<p class="tm-end-why">Today’s first run is the one that counts.</p>' : '') +
      '<div class="tm-end-row"><button class="tm-go" data-tm="again">' + (S.mode === 'daily' ? 'Play Endless' : 'Play again') + '</button>' +
      '<button class="tm-ghost" data-tm="share">' + esc((window.Native && Native.hand) || 'Share') + '</button></div>' +
      '<button class="tm-link" data-tm="look">See the timeline</button></div>';
    var stage = sheet.stage; var old = stage.querySelector('.tm-end'); if (old) old.remove();
    stage.insertAdjacentHTML('beforeend', html);
    K.countTo(document.getElementById('tm-end-score'), S.score, 800);
    paintCard();
  }
  function shareText() {
    var bar = ''; for (var i = 0; i < Math.min(S.placed, 30); i++) bar += '🟨'; if (!S.placed) bar = '⬛';
    var d = S.day.split('-');
    return 'VINALL Time Machine' + (S.mode === 'daily' ? ' · ' + (+d[2]) + ' ' + MONTHS[+d[1] - 1] : '') + '\n' +
      S.placed + ' records in order · ' + S.score.toLocaleString('en-GB') + '\n' + bar + '\n' + ((window.Native && Native.host) || location.host);
  }

  /* ---- input ------------------------------------------------------------ */
  /* 1.0.2 QA: the anchor and the first card are decoded before the board paints (capped 0.9 s,
     never held by a dead image), so a run does not open on two empty sleeves. */
  var starting = 0;
  function begin(btn) {
    var run = S, my = ++starting;
    // The tap shows at once (Cover Fire's bl-wait): dimmed after 150 ms, so a warm start never flickers.
    if (btn && btn.style) { btn.setAttribute('aria-busy', 'true'); btn.style.transition = 'opacity .2s ease .15s'; btn.style.opacity = '.55'; }
    var first = run.line.concat(run.cur >= 0 ? [run.cur] : []).map(function (i) { return asRecord(REC[i]); });
    (K.ready ? K.ready(first, 900) : Promise.resolve()).then(function () { if (my === starting && S === run && sheet.isOpen()) paintPlay(true); });
  }
  function onClick(e) {
    var b = e.target.closest('[data-tm]'); if (!b) return;
    var k = b.dataset.tm;
    if (k === 'close') return sheet.close();
    if (k === 'retry') return open();
    if (k === 'daily' || k === 'endless') {
      if (k === 'endless' && !K.allow('tm.endless')) return;   // Unlimited seam: always allowed today
      K.buzz('press'); newRun(k); return begin(b);
    }
    if (k === 'again') { K.buzz('press'); newRun('endless'); return begin(b); }
    if (k === 'look') { var end = sheet.stage.querySelector('.tm-end'); if (end) end.classList.toggle('tm-peek'); b.textContent = end && end.classList.contains('tm-peek') ? 'Back to the score' : 'See the timeline'; return; }
    if (k === 'share') { if (window.handOff) handOff(b, { text: shareText() }); return; }
    if (k === 'slot') {
      if (!S || S.over || S.cur < 0) return;
      var s = +b.dataset.s;
      if (pending === s) { var card = document.getElementById('tm-card'); var r = card && card.getBoundingClientRect(); clearPending(); return place(s, r); }
      clearPending(); pending = s; b.parentNode.classList.add('tm-armed'); b.setAttribute('aria-label', 'Tap again to place here');
      K.buzz('tap');
    }
  }
  function clearPending() {
    pending = -1;
    if (sheet) sheet.stage.querySelectorAll('.tm-armed').forEach(function (el) { el.classList.remove('tm-armed'); var bt = el.querySelector('button'); if (bt) bt.setAttribute('aria-label', 'Place here'); });
  }

  function onDown(e) {
    var card = e.target.closest('#tm-card'); if (!card || !S || S.over || drag) return;
    if (e.button != null && e.button !== 0) return;
    e.preventDefault(); clearPending();
    var r = card.getBoundingClientRect();
    var ghost = card.cloneNode(true); ghost.id = ''; ghost.className = 'tm-card tm-ghost-card';
    ghost.style.cssText = 'left:' + r.left + 'px;top:' + r.top + 'px;width:' + r.width + 'px;height:' + r.height + 'px';
    sheet.root.appendChild(ghost);
    card.classList.add('tm-lifted');
    drag = { id: e.pointerId, card: card, ghost: ghost, ox: e.clientX - r.left, oy: e.clientY - r.top, x: e.clientX, y: e.clientY, slot: -1, raf: 0, moved: false, w: r.width, h: r.height };
    try { card.setPointerCapture(e.pointerId); } catch (x) {}
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp); window.addEventListener('pointercancel', onCancel);
    K.buzz('soft');
    tickDrag();
  }
  function onMove(e) {
    if (!drag || e.pointerId !== drag.id) return;
    e.preventDefault();
    drag.x = e.clientX; drag.y = e.clientY;
    if (!drag.moved && Math.hypot(e.clientX - drag.ox - drag.ghost.offsetLeft, e.clientY - drag.oy - drag.ghost.offsetTop) > 4) drag.moved = true;
  }
  function tickDrag() {
    if (!drag) return;
    var g = drag.ghost, sc = document.getElementById('tm-scroll');
    // the ghost shrinks toward row size as it nears the line: it reads as "this goes in there"
    var near = 0;
    if (sc) { var sr = sc.getBoundingClientRect(); near = Math.max(0, Math.min(1, (drag.y - (sr.top - 90)) / 90)); }
    var sx = 1 - near * 0.22;
    g.style.transform = 'translate(' + (drag.x - drag.ox - g.offsetLeft) + 'px,' + (drag.y - drag.oy - g.offsetTop) + 'px) scale(' + sx + ')';
    if (sc) {
      var rect = sc.getBoundingClientRect();
      // auto-scroll near the edges of the line
      if (drag.y > rect.top - 10 && drag.y < rect.top + 56) sc.scrollTop -= 9 * (1 - (drag.y - rect.top + 10) / 66);
      else if (drag.y > rect.bottom - 56 && drag.y < rect.bottom + 40) sc.scrollTop += 9 * ((drag.y - rect.bottom + 56) / 96);
      var slot = -1;
      if (drag.y >= rect.top - 40) {
        /* Measured against the line as it would be with no gap open: the open
           gap pushes every row under it down, and judging by where the rows
           are NOW would move the target away from a finger travelling down
           (it lands one gap early, and one wrong gap ends a run). */
        var openEl = drag.slot >= 0 ? sc.querySelector('.tm-slot[data-slot="' + drag.slot + '"]') : null;
        var extra = openEl ? Math.max(0, openEl.getBoundingClientRect().height - 22) : 0;
        var rows = sc.querySelectorAll('.tm-row'); slot = rows.length;
        for (var i = 0; i < rows.length; i++) {
          var rr = rows[i].getBoundingClientRect(), mid = rr.top + rr.height / 2 - (i >= drag.slot && drag.slot >= 0 ? extra : 0);
          if (drag.y < mid) { slot = i; break; }
        }
      }
      if (slot !== drag.slot) {
        var was = sc.querySelector('.tm-slot.tm-over'); if (was) was.classList.remove('tm-over');
        if (slot >= 0) { var el = sc.querySelector('.tm-slot[data-slot="' + slot + '"]'); if (el) el.classList.add('tm-over'); K.buzz('tap'); }
        drag.slot = slot;
      }
    }
    drag.raf = requestAnimationFrame(tickDrag);
  }
  function onUp(e) {
    if (!drag || e.pointerId !== drag.id) return;
    var slot = drag.slot, gr = drag.ghost.getBoundingClientRect(), moved = drag.moved;
    if (slot >= 0) { endDrag(false); place(slot, gr); }
    else {
      var d = drag; endDrag(true, d);
      if (!moved) { K.buzz('tap'); var c = document.getElementById('tm-card'); if (c && !K.calm()) c.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(6px)' }, { transform: 'none' }], { duration: 300, easing: 'ease-out' }); }
    }
  }
  function onCancel(e) { if (drag && e.pointerId === drag.id) endDrag(true); }
  function endDrag(back) {
    if (!drag) return;
    var d = drag; drag = null;
    cancelAnimationFrame(d.raf);
    window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); window.removeEventListener('pointercancel', onCancel);
    var over = sheet && sheet.stage.querySelector('.tm-slot.tm-over'); if (over) over.classList.remove('tm-over');
    if (back && !K.calm() && d.ghost.isConnected) {
      var a = d.ghost.animate([{ transform: d.ghost.style.transform }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' });
      a.onfinish = function () { d.ghost.remove(); d.card.classList.remove('tm-lifted'); };
    } else { d.ghost.remove(); d.card.classList.remove('tm-lifted'); }
  }
  window.addEventListener('keydown', function (e) { if (e.key === 'Escape' && sheet && sheet.isOpen() && pending >= 0) clearPending(); });

  /* ---- the Arcade card -------------------------------------------------- */
  function paintCard() {
    var el = document.getElementById('tm-card-status'); if (!el) return;
    var s = stats(), t = s.daily[K.day()];
    el.textContent = t ? 'Today: ' + t.placed + ' placed' : (s.best ? 'Best ' + s.best.toLocaleString('en-GB') : '');
  }
  K.wire('timemachine-card', open);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', paintCard); else paintCard();

  window.TimeMachine = {
    open: open,
    _test: { fits: function (slot, y) { return fits(slot, { y: y }); }, state: function () { return S; }, place: function (s) { place(s, null); }, rightSlot: function () { return S && S.cur >= 0 ? rightSlot(REC[S.cur]) : -1; }, records: function () { return REC; } }
  };
})();
