/* MUSIC CROSSWORD (1.02). One small interlocking music crossword a day.

   - Puzzles: /assets/crossword-puzzles.json, built and validated offline by
     scripts/crossword/build.mjs (every run of letters is a clued entry, every
     entry crosses another, one connected grid, no clue names an answer in its
     own grid) and re-checked by scripts/crossword.selfcheck.mjs; song and
     album answers are checked against the catalogue by verify-facts.mjs.
     Self-authored content: no artwork, no third-party catalogue at play time.
   - The day is the device's local date, as Earworm's. Day 1 is the file's
     `start`; after the last puzzle the list starts again from the top, the
     number keeps counting.
   - Progress (letters, elapsed time, help used) is kept per day in
     crate_crossword_live, written on every keystroke, so a reload or a closed
     sheet comes back exactly where it was. The clock only runs while the sheet
     is open and the page visible.
   - Records (crate_crossword_v1, synced): per day the time and whether help
     was used. Best time and the streak only count unaided solves of that
     day's puzzle on that day.
   - Check and Reveal mark the solve as helped. Silent by rule: haptics only.
   - VINALL Unlimited seam: past puzzles open only when window.Entitlements
     says `unlimited` (absent from this build, so nobody sees the archive and
     no paywall is shown). This game is self-authored, so it is the right
     place for paid extras; Song Rush (Deezer data) never is. */
(function () {
  'use strict';
  var KEY = 'crate_crossword_v1', LIVE = 'crate_crossword_live', SRC = '/assets/crossword-puzzles.json?v=1';
  var ARCHIVE_DAYS = 14;

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function haptic(k) { if (window.buzz) try { buzz(k); } catch (e) {} }
  function fmt(ms) { var s = Math.max(0, Math.floor(ms / 1000)); var m = Math.floor(s / 60); s %= 60; return m + ':' + (s < 10 ? '0' : '') + s; }
  function dayKey(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function today() { return (window.__vinallTest && window.__cwToday) || dayKey(new Date()); }
  function shift(day, by) { var p = day.split('-'); var d = new Date(+p[0], +p[1] - 1, +p[2] + by); return dayKey(d); }
  function dayDiff(a, b) { var pa = a.split('-'), pb = b.split('-'); return Math.round((Date.UTC(+pb[0], +pb[1] - 1, +pb[2]) - Date.UTC(+pa[0], +pa[1] - 1, +pa[2])) / 864e5); }

  /* --- entitlement seam (inert in this build) -------------------------- */
  var Perks = {
    unlimited: function () { try { return !!(window.Entitlements && Entitlements.has && Entitlements.has('unlimited')); } catch (e) { return false; } },
    // 1.0.2: daily only (owner, 2026-12-13). No archive for anybody, whatever Entitlements says.
    archive: function () { return false; }
  };

  /* --- storage ---------------------------------------------------------- */
  function readJ(k) { try { var v = JSON.parse(localStorage.getItem(k)); return v && typeof v === 'object' ? v : null; } catch (e) { return null; } }
  function store() { var s = readJ(KEY) || {}; s.days = s.days || {}; return s; }
  function saveStore(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {} if (window.Cloud && Cloud.push) Cloud.push(KEY); }
  function lives() { return readJ(LIVE) || {}; }
  /* Two devices: a day keeps an unaided solve over a helped one, then the
     faster time; a late (archive) solve never displaces an on-the-day one. */
  function better(x, y) {
    if (!x) return y; if (!y) return x;
    if (!!x.late !== !!y.late) return x.late ? y : x;
    if (!!x.as !== !!y.as) return x.as ? y : x;
    return (x.t || 1e12) <= (y.t || 1e12) ? x : y;
  }
  function merge(a, b) {
    var out = { days: {} };
    [a && a.days, b && b.days].forEach(function (m) { Object.keys(m || {}).forEach(function (d) { out.days[d] = better(out.days[d], m[d]); }); });
    return out;
  }
  function clean(rec) { return rec && !rec.as && !rec.late; }
  function streak(s) {
    s = s || store(); var d = today(), n = 0;
    if (!clean(s.days[d])) d = shift(d, -1);
    while (clean(s.days[d])) { n++; d = shift(d, -1); }
    return n;
  }
  function bestTime(s) {
    s = s || store(); var b = 0;
    Object.keys(s.days).forEach(function (d) { var r = s.days[d]; if (clean(r) && r.t && (!b || r.t < b)) b = r.t; });
    return b;
  }

  /* --- puzzles ---------------------------------------------------------- */
  var data = null, loading = null;
  function loadAll() {
    if (data) return Promise.resolve(data);
    if (loading) return loading;
    loading = fetch(SRC).then(function (r) { if (!r.ok) throw new Error('puzzles ' + r.status); return r.json(); })
      .then(function (j) { data = j; return j; })
      .catch(function (e) { loading = null; throw e; });
    return loading;
  }
  /* Day -> { no, puzzle }. Day 1 is the file's start; before it (a wrong
     clock) is day 1; past the end it starts the list again. */
  function forDay(day) {
    var n = Math.max(0, dayDiff(data.start, day)), list = data.puzzles;
    return { no: n + 1, p: list[n % list.length] };
  }
  function build(p) {
    var g = [], i, r, c;
    for (r = 0; r < p.h; r++) { g.push([]); for (c = 0; c < p.w; c++) g[r].push(null); }
    p.e.forEach(function (e, ei) {
      for (i = 0; i < e.a.length; i++) {
        r = e.r + (e.d === 'd' ? i : 0); c = e.c + (e.d === 'a' ? i : 0);
        g[r][c] = g[r][c] || { r: r, c: c, ch: e.a[i], a: -1, d: -1 };
        g[r][c][e.d] = ei;
      }
    });
    var n = 0, nums = {};
    for (r = 0; r < p.h; r++) for (c = 0; c < p.w; c++) {
      if (!g[r][c]) continue;
      var sa = (c === 0 || !g[r][c - 1]) && c + 1 < p.w && g[r][c + 1];
      var sd = (r === 0 || !g[r - 1][c]) && r + 1 < p.h && g[r + 1][c];
      if (sa || sd) { n++; g[r][c].num = n; nums[r + ',' + c] = n; }
    }
    var entries = p.e.map(function (e, ei) {
      var cells = [];
      for (i = 0; i < e.a.length; i++) cells.push(g[e.r + (e.d === 'd' ? i : 0)][e.c + (e.d === 'a' ? i : 0)]);
      return { i: ei, d: e.d, num: nums[e.r + ',' + e.c], clue: e.clue, en: e.en, a: e.a, cells: cells };
    });
    var order = entries.slice().sort(function (x, y) { return (x.d === y.d ? 0 : x.d === 'a' ? -1 : 1) || x.num - y.num; });
    var flat = [];
    for (r = 0; r < p.h; r++) for (c = 0; c < p.w; c++) if (g[r][c]) flat.push(g[r][c]);
    return { g: g, entries: entries, order: order, cells: flat };
  }

  /* --- state ------------------------------------------------------------ */
  var el = {}, st = null, clock = { on: false, at: 0, iv: 0 };

  function liveFor(day, no) {
    var L = lives()[day];
    return L && L.no === no ? L : null;
  }
  function persist() {
    if (!st) return;
    var all = lives();
    // Only today's and the archive day being played are kept.
    Object.keys(all).forEach(function (d) { if (d !== today() && d !== st.day) delete all[d]; });
    all[st.day] = { no: st.no, f: st.cells.map(function (x) { return x.v || '.'; }).join(''), rv: st.cells.map(function (x) { return x.rv ? 1 : 0; }).join(''),
      t: Math.round(st.t), as: !!st.as, done: !!st.done, cur: [st.cur.r, st.cur.c], dir: st.dir };
    try { localStorage.setItem(LIVE, JSON.stringify(all)); } catch (e) {}
  }

  function start(day) {
    var pick = forDay(day), m = build(pick.p);
    st = { day: day, no: pick.no, p: pick.p, g: m.g, entries: m.entries, order: m.order, cells: m.cells,
           t: 0, as: false, done: false, dir: 'a', cur: null, late: day !== today() };
    var L = liveFor(day, pick.no);
    if (L) {
      st.cells.forEach(function (x, k) { var ch = L.f && L.f[k]; x.v = ch && ch !== '.' ? ch : ''; x.rv = !!(L.rv && L.rv[k] === '1'); });
      st.t = L.t || 0; st.as = !!L.as; st.done = !!L.done; st.dir = L.dir === 'd' ? 'd' : 'a';
      if (L.cur && st.g[L.cur[0]] && st.g[L.cur[0]][L.cur[1]]) st.cur = st.g[L.cur[0]][L.cur[1]];
    }
    var rec = store().days[day];
    // A finished grid with no record (the record was lost): record it again.
    if (st.done && !(rec && rec.no === pick.no)) {
      var s0 = store(); s0.days[day] = { no: pick.no, t: Math.max(1000, Math.round(st.t)), as: st.as, late: st.late, at: Date.now() }; saveStore(s0);
      rec = s0.days[day];
    }
    if (rec && rec.no === pick.no && !st.done) {
      // Solved on another device: show it solved.
      st.done = true; st.t = rec.t; st.as = !!rec.as;
      st.cells.forEach(function (x) { x.v = x.ch; });
    }
    if (!st.cur) { var first = st.order[0]; st.dir = first.d; st.cur = first.cells[0]; }
    if (st.cur[st.dir] < 0) st.dir = st.dir === 'a' ? 'd' : 'a';
    renderGrid(); paint();
  }

  function entryAt(cell, dir) { var i = cell[dir]; return i >= 0 ? st.entries[i] : null; }
  function curEntry() { return entryAt(st.cur, st.dir) || entryAt(st.cur, st.dir === 'a' ? 'd' : 'a'); }

  /* --- clock ------------------------------------------------------------ */
  function running() { return !!(st && !st.done && el.modal.classList.contains('open') && document.visibilityState !== 'hidden'); }
  function clockSync() {
    var now = performance.now();
    if (clock.on && st) st.t += now - clock.at;
    clock.at = now;
    clock.on = running();
    if (clock.on && !clock.iv) clock.iv = setInterval(function () { clockSync(); paintTime(); if (st && Math.round(st.t / 1000) % 5 === 0) persist(); }, 1000);
    if (!clock.on && clock.iv) { clearInterval(clock.iv); clock.iv = 0; }
  }
  function paintTime() { if (el.time && st) el.time.textContent = fmt(st.t); }

  /* --- rendering -------------------------------------------------------- */
  function renderGrid() {
    var p = st.p, html = '';
    el.grid.style.setProperty('--cw-w', p.w); el.grid.style.setProperty('--cw-h', p.h);
    el.board.style.setProperty('--cw-w', p.w); el.board.style.setProperty('--cw-h', p.h);
    for (var r = 0; r < p.h; r++) for (var c = 0; c < p.w; c++) {
      var x = st.g[r][c];
      if (!x) { html += '<i class="cw-x" aria-hidden="true"></i>'; continue; }
      html += '<button type="button" class="cw-cell" data-r="' + r + '" data-c="' + c + '" aria-label="' + (x.num ? x.num + ', ' : '') + 'row ' + (r + 1) + ' column ' + (c + 1) + '">' +
        (x.num ? '<small>' + x.num + '</small>' : '') + '<b></b></button>';
    }
    el.grid.innerHTML = html;
    st.cells.forEach(function (x) { x.node = el.grid.querySelector('[data-r="' + x.r + '"][data-c="' + x.c + '"]'); x.letter = x.node.lastChild; });
  }

  function paint() {
    var e = curEntry(), inWord = {};
    if (e) e.cells.forEach(function (x) { inWord[x.r + ',' + x.c] = 1; });
    st.cells.forEach(function (x) {
      var n = x.node;
      if (x.letter.textContent !== (x.v || '')) x.letter.textContent = x.v || '';
      n.classList.toggle('cw-word', !!inWord[x.r + ',' + x.c] && !st.done);
      n.classList.toggle('cw-cur', x === st.cur && !st.done);
      n.classList.toggle('cw-bad', !!x.bad && x.v !== x.ch ? !!x.v : false);
      n.classList.toggle('cw-rv', !!x.rv);
    });
    if (e) {
      el.clueNum.textContent = e.num + (e.d === 'a' ? 'A' : 'D');
      el.clueText.innerHTML = esc(e.clue) + ' <span class="cw-en">' + esc(e.en) + '</span>';
    }
    el.modal.classList.toggle('cw-done', !!st.done);
    el.sub.textContent = (st.late ? 'From ' + niceDay(st.day) : niceDay(st.day)) + ' · No. ' + st.no;
    paintTime();
    paintResult();
    paintArchiveBtn();
  }
  function niceDay(day) {
    var p = day.split('-'), d = new Date(+p[0], +p[1] - 1, +p[2]);
    try { return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }); } catch (e) { return day; }
  }

  function paintResult() {
    if (!st.done) { el.result.hidden = true; return; }
    var s = store(), rec = s.days[st.day], b = bestTime(s), sk = streak(s);
    var t = rec ? rec.t : st.t, unaided = rec ? clean(rec) : (!st.as && !st.late);
    var isBest = unaided && t && t === b;
    var note = st.late ? 'Archive puzzle' : (st.as ? 'Solved with help' : (isBest && Object.keys(s.days).length > 1 ? 'New best time' : (b ? 'Best ' + fmt(b) : '')));
    el.result.hidden = false;
    el.result.innerHTML =
      '<div class="cw-r-time"><span>Solved in</span><b>' + fmt(t) + '</b></div>' +
      '<div class="cw-r-row">' +
        '<div><b>' + sk + '</b><span>' + (sk === 1 ? 'day' : 'days') + ' in a row</span></div>' +
        '<div><b>' + Object.keys(s.days).filter(function (d) { return s.days[d]; }).length + '</b><span>solved</span></div>' +
        '<div><b>' + (b ? fmt(b) : '–') + '</b><span>best</span></div>' +
      '</div>' +
      (note ? '<p class="cw-r-note">' + esc(note) + '</p>' : '') +
      '<div class="cw-r-actions"><button type="button" class="btn-primary" id="cw-share">' + esc((window.Native && Native.hand) || 'Copy') + ' result</button></div>' +
      (st.late ? '' : '<p class="cw-r-next">A new grid tomorrow</p>');
  }

  function paintArchiveBtn() {
    if (!el.archive) return;
    el.archive.hidden = !Perks.archive();
  }

  /* --- moving and typing ------------------------------------------------ */
  function select(cell, dir) {
    if (!cell) return;
    if (dir && cell[dir] >= 0) st.dir = dir;
    else if (cell[st.dir] < 0) st.dir = st.dir === 'a' ? 'd' : 'a';
    st.cur = cell;
    paint(); persist();
  }
  function tapCell(cell) {
    if (st.done) return;
    if (cell === st.cur && cell.a >= 0 && cell.d >= 0) { st.dir = st.dir === 'a' ? 'd' : 'a'; paint(); persist(); haptic('select'); return; }
    select(cell); haptic('select');
  }
  function stepIn(e, from, by) {
    var k = e.cells.indexOf(from) + by;
    return k >= 0 && k < e.cells.length ? e.cells[k] : null;
  }
  function nextEntry(e, by) {
    var k = st.order.indexOf(e);
    return st.order[(k + by + st.order.length) % st.order.length];
  }
  function firstEmpty(e) { for (var i = 0; i < e.cells.length; i++) if (!e.cells[i].v) return e.cells[i]; return null; }
  /* After a letter: the next empty cell in this word; when the word is full,
     the first empty cell of the next clue that still has one. */
  function advance(e) {
    var k = e.cells.indexOf(st.cur);
    for (var i = k + 1; i < e.cells.length; i++) if (!e.cells[i].v) return select(e.cells[i], e.d);
    for (var j = 0; j < k; j++) if (!e.cells[j].v) return select(e.cells[j], e.d);
    for (var n = 1; n <= st.order.length; n++) {
      var ne = nextEntry(e, n), fe = firstEmpty(ne);
      if (fe) return select(fe, ne.d);
    }
    paint();
  }
  function typeLetter(ch) {
    if (st.done) return;
    var e = curEntry(); if (!e) return;
    if (st.cur.rv) { advance(e); return; }
    st.cur.v = ch; st.cur.bad = false;
    haptic('select');
    if (complete()) return;
    advance(e);
  }
  function back() {
    if (st.done) return;
    var e = curEntry(); if (!e) return;
    if (st.cur.v && !st.cur.rv) { st.cur.v = ''; st.cur.bad = false; paint(); persist(); return; }
    var prev = stepIn(e, st.cur, -1);
    if (prev) { if (!prev.rv) { prev.v = ''; prev.bad = false; } select(prev, e.d); }
  }
  function move(dr, dc) {
    var want = dc ? 'a' : 'd';
    if (st.dir !== want && st.cur[want] >= 0) { st.dir = want; paint(); persist(); return; }
    var r = st.cur.r + dr, c = st.cur.c + dc;
    while (r >= 0 && c >= 0 && r < st.p.h && c < st.p.w) {
      if (st.g[r][c]) return select(st.g[r][c], st.g[r][c][want] >= 0 ? want : null);
      r += dr; c += dc;
    }
  }
  function jumpClue(by) {
    var e = nextEntry(curEntry(), by);
    select(firstEmpty(e) || e.cells[0], e.d);
  }

  /* --- help ------------------------------------------------------------- */
  function checkAll() {
    if (st.done) return;
    var wrong = 0;
    st.cells.forEach(function (x) { if (x.v && x.v !== x.ch) { x.bad = true; wrong++; } });
    st.as = true;
    paint(); persist();
    toast(wrong ? wrong + (wrong === 1 ? ' square is' : ' squares are') + ' wrong' : 'All correct so far');
    haptic(wrong ? 'warn' : 'good');
  }
  function revealWord() {
    if (st.done) return;
    var e = curEntry(); if (!e) return;
    e.cells.forEach(function (x) { if (x.v !== x.ch) { x.v = x.ch; x.rv = true; x.bad = false; } });
    st.as = true;
    haptic('tap');
    if (complete()) return;
    advance(e);
    persist();
  }
  var toastT = 0;
  function toast(t) {
    el.toast.textContent = t;
    el.toast.classList.remove('cw-show'); void el.toast.offsetWidth; el.toast.classList.add('cw-show');
    clearTimeout(toastT); toastT = setTimeout(function () { el.toast.classList.remove('cw-show'); }, 1800);
  }

  /* --- completion ------------------------------------------------------- */
  function complete() {
    var full = st.cells.every(function (x) { return x.v; });
    if (!full) { paint(); persist(); return false; }
    var right = st.cells.every(function (x) { return x.v === x.ch; });
    if (!right) {
      paint(); persist();
      toast('Not quite. Something’s wrong.');
      haptic('bad');
      el.board.classList.remove('cw-shake'); void el.board.offsetWidth; el.board.classList.add('cw-shake');
      return true;
    }
    clockSync();
    st.done = true;
    clockSync();
    var s = store(), prevBest = bestTime(s);
    var rec = { no: st.no, t: Math.max(1000, Math.round(st.t)), as: !!st.as, late: !!st.late, at: Date.now() };
    st.t = rec.t;
    s.days[st.day] = better(s.days[st.day], rec);
    saveStore(s);
    persist();
    if (window.notePlay) notePlay('crossword');
    // The wave: every square lights in reading order, then the result.
    st.cells.forEach(function (x, k) { x.node.style.setProperty('--cw-k', k); });
    el.board.classList.add('cw-wave');
    setTimeout(function () { el.board.classList.remove('cw-wave'); }, 1400 + st.cells.length * 22);
    paint();
    paintCard();
    haptic('big');
    var newBest = clean(rec) && (!prevBest || rec.t < prevBest);
    if (typeof window.celebrate === 'function') {
      var sk = streak();
      celebrate(st.as ? 'Crossword solved' : (newBest && prevBest ? 'New best time' : 'Crossword solved'), fmt(rec.t) + (sk > 1 ? ' · ' + sk + ' days running' : ''),
        { eyebrow: 'Music Crossword', accent: '#FFD60A' });
    }
    return true;
  }

  function shareText() {
    var rec = store().days[st.day] || { t: st.t, as: st.as };
    return 'VINALL Music Crossword No. ' + st.no + '\n' + fmt(rec.t) + (rec.as ? ' (with help)' : '') + (streak() > 1 ? ' · ' + streak() + ' days running' : '') +
      '\n' + ((window.Native && Native.host) || location.host);
  }

  /* --- clue list -------------------------------------------------------- */
  function openList(on) {
    el.list.hidden = !on;
    if (!on) return;
    var html = '';
    ['a', 'd'].forEach(function (d) {
      html += '<h4>' + (d === 'a' ? 'Across' : 'Down') + '</h4>';
      st.order.filter(function (e) { return e.d === d; }).forEach(function (e) {
        var full = e.cells.every(function (x) { return x.v; });
        html += '<button type="button" class="cw-li' + (e === curEntry() ? ' cw-on' : '') + (full ? ' cw-full' : '') + '" data-e="' + e.i + '"><b>' + e.num + '</b><span>' + esc(e.clue) + ' <i>' + esc(e.en) + '</i></span></button>';
      });
    });
    el.listBody.innerHTML = html;
  }

  function openArchive() {
    if (!Perks.archive()) return;
    var s = store(), html = '';
    for (var k = 1; k <= ARCHIVE_DAYS; k++) {
      var d = shift(today(), -k), rec = s.days[d];
      html += '<button type="button" class="cw-li" data-day="' + d + '"><b>' + (rec ? '✓' : '') + '</b><span>' + esc(niceDay(d)) + (rec ? ' <i>' + fmt(rec.t) + '</i>' : '') + '</span></button>';
    }
    el.listBody.innerHTML = '<h4>Past puzzles</h4>' + html;
    el.list.hidden = false;
  }

  /* --- keyboard --------------------------------------------------------- */
  var ROWS = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];
  function renderKeys() {
    el.keys.innerHTML = ROWS.map(function (row, i) {
      return '<div class="cw-krow">' + row.split('').map(function (ch) { return '<button type="button" class="cw-key" data-k="' + ch + '">' + ch + '</button>'; }).join('') +
        (i === 2 ? '<button type="button" class="cw-key cw-wide" data-k="BACK" aria-label="Delete">&#9003;</button>' : '') + '</div>';
    }).join('');
  }
  function onKey(e) {
    if (!el.modal.classList.contains('open') || !st) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    var t = e.target;
    if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return;
    if (document.activeElement && document.activeElement !== document.body && !el.modal.contains(document.activeElement)) return;
    var k = e.key;
    if (k === 'Escape' && !el.list.hidden) { e.preventDefault(); openList(false); return; }
    if (st.done) return;
    if (/^[a-zA-Z]$/.test(k)) { e.preventDefault(); typeLetter(k.toUpperCase()); return; }
    if (k === 'Backspace' || k === 'Delete') { e.preventDefault(); back(); return; }
    if (k === 'ArrowLeft') { e.preventDefault(); move(0, -1); return; }
    if (k === 'ArrowRight') { e.preventDefault(); move(0, 1); return; }
    if (k === 'ArrowUp') { e.preventDefault(); move(-1, 0); return; }
    if (k === 'ArrowDown') { e.preventDefault(); move(1, 0); return; }
    if (k === 'Tab' || k === 'Enter') { e.preventDefault(); jumpClue(e.shiftKey ? -1 : 1); return; }
    if (k === ' ') { e.preventDefault(); if (st.cur.a >= 0 && st.cur.d >= 0) { st.dir = st.dir === 'a' ? 'd' : 'a'; paint(); persist(); } }
  }

  /* --- open / close ----------------------------------------------------- */
  function open(opts) {
    el.modal.classList.add('open');
    el.result.hidden = true;
    openList(false);
    var want = (opts && opts.day && Perks.archive()) ? opts.day : today();
    el.board.classList.add('cw-loading');
    loadAll().then(function () {
      el.board.classList.remove('cw-loading');
      el.err.hidden = true;
      if (!st || st.day !== want || st.no !== forDay(want).no) { if (st) { clockSync(); persist(); } clock.on = false; start(want); }
      else paint();
      clockSync();
    }).catch(function (e) {
      el.board.classList.remove('cw-loading');
      el.err.hidden = false;
      try { if (window.reportIssue) reportIssue('crossword:load', { error: String((e && e.message) || e) }); } catch (x) {}
    });
  }
  function close() { el.modal.classList.remove('open'); }
  function onClosed() { clockSync(); persist(); paintCard(); }

  function paintCard() {
    var node = document.getElementById('cw-card-status');
    if (!node) return;
    var s = store(), rec = s.days[today()], sk = streak(s);
    node.textContent = rec ? 'Solved ' + fmt(rec.t) + (sk > 1 ? ' · ' + sk + ' days' : '') : (sk ? 'Streak ' + sk : '');
  }
  function bestLabel() { var b = bestTime(); return b ? fmt(b) : ''; }

  function init() {
    el.modal = document.getElementById('cw-modal');
    if (!el.modal) return;
    var $ = function (id) { return document.getElementById(id); };
    el.board = $('cw-board'); el.grid = $('cw-grid'); el.time = $('cw-time'); el.sub = $('cw-sub');
    el.clue = $('cw-clue'); el.clueNum = $('cw-clue-num'); el.clueText = $('cw-clue-text');
    el.keys = $('cw-keys'); el.toast = $('cw-toast'); el.result = $('cw-result'); el.list = $('cw-list'); el.listBody = $('cw-list-body');
    el.err = $('cw-err'); el.archive = $('cw-archive');
    renderKeys();
    $('cw-close').addEventListener('click', close);
    el.grid.addEventListener('click', function (e) {
      var b = e.target.closest('.cw-cell'); if (!b || !st) return;
      tapCell(st.g[+b.dataset.r][+b.dataset.c]);
    });
    el.keys.addEventListener('click', function (e) {
      var b = e.target.closest('[data-k]'); if (!b || !st) return;
      if (b.dataset.k === 'BACK') back(); else typeLetter(b.dataset.k);
    });
    $('cw-prev').addEventListener('click', function () { if (st && !st.done) jumpClue(-1); });
    $('cw-next').addEventListener('click', function () { if (st && !st.done) jumpClue(1); });
    $('cw-clue-text').addEventListener('click', function () { if (st && !st.done && st.cur.a >= 0 && st.cur.d >= 0) { st.dir = st.dir === 'a' ? 'd' : 'a'; paint(); persist(); haptic('select'); } });
    $('cw-clues').addEventListener('click', function () { if (st) openList(true); });
    $('cw-check').addEventListener('click', checkAll);
    $('cw-reveal').addEventListener('click', revealWord);
    $('cw-list-close').addEventListener('click', function () { openList(false); });
    $('cw-retry').addEventListener('click', function () { open(); });
    if (el.archive) el.archive.addEventListener('click', openArchive);
    el.listBody.addEventListener('click', function (e) {
      var b = e.target.closest('.cw-li'); if (!b) return;
      openList(false);
      if (b.dataset.day) { open({ day: b.dataset.day }); return; }
      var en = st.entries[+b.dataset.e]; select(firstEmpty(en) || en.cells[0], en.d);
    });
    el.result.addEventListener('click', function (e) {
      var b = e.target.closest('#cw-share'); if (!b) return;
      if (typeof window.handOff === 'function') handOff(b, { text: shareText() });
      else if (navigator.clipboard) navigator.clipboard.writeText(shareText()).catch(function () {});
    });
    document.addEventListener('keydown', onKey);
    document.addEventListener('visibilitychange', function () { if (st) { clockSync(); persist(); } });
    window.addEventListener('pagehide', function () { if (st) { clockSync(); persist(); } });
    new MutationObserver(function () {
      if (!el.modal.classList.contains('open')) onClosed(); else clockSync();
    }).observe(el.modal, { attributes: true, attributeFilter: ['class'] });
    var card = document.getElementById('cw-card');
    if (card) card.addEventListener('click', function () { open(); });
    paintCard();
  }

  window.Crossword = {
    open: open, merge: merge, bestLabel: bestLabel, paintCard: paintCard, KEY: KEY, Perks: Perks,
    _test: function () { return { st: st, store: store, streak: streak, bestTime: bestTime, forDay: forDay, today: today, load: loadAll, persist: persist, clockSync: clockSync }; }
  };
  // Read by the Arcade's "to play today" pill.
  window.CrosswordDaily = { done: function () { try { return !!store().days[today()]; } catch (e) { return false; } } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
