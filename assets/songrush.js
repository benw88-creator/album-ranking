/* SONG RUSH (1.02). One artist, sixty seconds, name as many of their songs
   as you can.

   - The artist's songs come from /api/catalogue?path=artist-songs (text only,
     one entry per song, most popular first) and are loaded BEFORE the clock
     can start: the Start button is the catalogue's "ready". Every answer is
     then marked on the device by assets/songmatch.js, so marking costs no
     network and no frame.
   - An exact answer lands as you type it; one that is also the start of a
     longer unfound title ("Yesterday" / "Yesterday Once More") waits for
     Enter or a short pause. Typos are forgiven on Enter only.
   - Points: 100 a song, 150 past the artist's top ten, 250 past their top
     thirty-five (a deep cut), times the streak (x1.5 from 3 in a row, x2 from
     6, x3 from 10). A wrong Enter ends the streak; naming a song twice does
     not score and does not end it.
   - The clock is a wall-clock deadline: leaving the app does not stop it.
     A title complete in the field when time runs out still counts.
   - Bests are per artist (crate_songrush_v1, synced; merged by max in
     pullAndMerge). Silent by rule: haptics only, never a sound.
   - No artwork anywhere in this game, and nothing in it is ever paid for:
     the song lists are Deezer metadata, whose terms are non-commercial.
   - Friend challenges (assets/challenge.js): the challenger's loaded song
     list is sealed with the challenge, so both play the same artist, the same
     list (the same tiers) for the same minute. The run records each find and
     wrong Enter with its time; the server replays that list to score it. */
(function () {
  'use strict';
  var KEY = 'crate_songrush_v1';
  var RUN_MS = 60000, HOLD_MS = 650, MIN_SONGS = 25;
  var TIERS = [10, 35];                    // top-ten, top thirty-five, then deep
  var TIER_PTS = [100, 150, 250];       // mirrored pair: TIERS, TIER_PTS and mult() <-> _ac_songrush_score() (challenges)
  var M = window.SongMatch;

  /* SONG_RUSH_POOL: artists with a deep, well-known catalogue. Every name is
     checked by scripts/songrush-pool.mjs against the live catalogue path
     (resolves to the same artist, at least 40 songs). */
  var POOL = [
    'The Beatles', 'Taylor Swift', 'Arctic Monkeys', 'Kendrick Lamar', 'ABBA', 'Queen', 'Oasis', 'Coldplay',
    'Radiohead', 'Ed Sheeran', 'Beyoncé', 'Drake', 'Rihanna', 'Madonna', 'Michael Jackson', 'Prince',
    'David Bowie', 'The Rolling Stones', 'Elton John', 'Fleetwood Mac', 'Blur', 'Pulp', 'The Smiths',
    'Amy Winehouse', 'Stormzy', 'Dua Lipa', 'Harry Styles', 'One Direction', 'Little Mix', 'Spice Girls',
    'Kylie Minogue', 'Robbie Williams', 'Take That', 'The Killers', 'Kanye West', 'Eminem', 'Lady Gaga',
    'Ariana Grande', 'Billie Eilish', 'The Weeknd', 'Bruno Mars', 'Nirvana', 'Foo Fighters',
    'Red Hot Chili Peppers', 'Metallica', 'AC/DC', 'Led Zeppelin', 'Pink Floyd', 'The Cure', 'Depeche Mode',
    'Pet Shop Boys', 'Muse', 'The 1975', 'Florence + The Machine', 'Lana Del Rey', 'Tyler, The Creator',
    'SZA', 'Travis Scott', 'Dave', 'Charli xcx', 'Gorillaz', 'Daft Punk', 'Stevie Wonder', 'Whitney Houston',
    'Mariah Carey', 'Bob Dylan', 'Kate Bush', 'George Michael', 'Paramore', 'Green Day', 'Linkin Park',
    'Sabrina Carpenter', 'Olivia Rodrigo', 'Calvin Harris', 'Justin Bieber', 'Katy Perry', 'Miley Cyrus',
    'Sam Smith', 'Lewis Capaldi', 'Stereophonics', 'Kasabian', 'Manic Street Preachers', 'Bon Jovi', 'U2'
  ];
  /* END SONG_RUSH_POOL */

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function n(v) { return Number(v || 0).toLocaleString('en-GB'); }
  function haptic(k) { if (window.buzz) try { buzz(k); } catch (e) {} }
  function report(where, e) { try { if (window.reportIssue) reportIssue('songrush:' + where, { error: String((e && e.message) || e) }); } catch (x) {} }

  /* --- storage --------------------------------------------------------- */
  function store() {
    var s; try { s = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
    s = (s && typeof s === 'object') ? s : {};
    s.a = s.a || {}; s.runs = s.runs || 0; s.recent = s.recent || [];
    return s;
  }
  function save(s) {
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {}
    if (window.Cloud && Cloud.push) Cloud.push(KEY);
  }
  /* Two devices' records: each artist keeps its best score and best count
     separately (both only ever go up), runs keep the larger. */
  function merge(a, b) {
    a = a || {}; b = b || {};
    var out = { a: {}, runs: Math.max(a.runs || 0, b.runs || 0), recent: (a.recent && a.recent.length ? a.recent : b.recent) || [] };
    [a.a || {}, b.a || {}].forEach(function (m) {
      Object.keys(m).forEach(function (k) {
        var x = m[k] || {}, y = out.a[k] || {};
        out.a[k] = { n: x.n || y.n || '', s: Math.max(x.s || 0, y.s || 0), c: Math.max(x.c || 0, y.c || 0),
                     runs: Math.max(x.runs || 0, y.runs || 0), at: Math.max(x.at || 0, y.at || 0) };
      });
    });
    return out;
  }
  function artistKey(name) { return M.key(name); }
  function bestFor(name) { return store().a[artistKey(name)] || null; }

  /* --- catalogue ------------------------------------------------------- */
  var cache = {};    // artistKey -> Promise<{ artist, songs }>
  function api() { return (window.Native && Native.api) || ''; }
  function load(name) {
    var k = artistKey(name);
    if (cache[k]) return cache[k];
    var p = (function attempt(tries) {
      return fetch(api() + '/api/catalogue?path=artist-songs&name=' + encodeURIComponent(name))
        .then(function (r) {
          if (r.status === 429 && tries < 3) {
            var wait = Math.min(6, +(r.headers.get('Retry-After') || 3)) * 1000;
            return new Promise(function (res) { setTimeout(res, wait); }).then(function () { return attempt(tries + 1); });
          }
          if (!r.ok) throw new Error('catalogue ' + r.status);
          return r.json();
        });
    })(0).then(function (j) {
      var songs = (j && j.songs || []).filter(function (t) { return typeof t === 'string' && t.trim(); });
      return { artist: (j && j.artist && j.artist.name) || name, songs: songs.map(function (t) { return { t: t }; }), degraded: !!(j && j.degraded) };
    });
    cache[k] = p;
    // A failure is never kept: the next try asks again.
    p.catch(function () { if (cache[k] === p) delete cache[k]; });
    return p;
  }

  /* --- recent ---------------------------------------------------------- */
  function noteRecent(name) {
    var s = store();
    s.recent = [name].concat(s.recent.filter(function (x) { return artistKey(x) !== artistKey(name); })).slice(0, 6);
    save(s);
  }

  /* --- state ----------------------------------------------------------- */
  var el = {}, st = null, lobby = { artist: null, data: null, err: null, token: 0 };

  function newRun(data) {
    return {
      artist: data.artist, songs: data.songs, idx: M.index(data.songs), found: {}, order: [],
      score: 0, streak: 0, bestStreak: 0, deep: 0, misses: 0,
      deadline: 0, over: false, raf: 0, holdT: 0, lastShown: -1
    };
  }
  function tierOf(i) { return i < TIERS[0] ? 0 : (i < TIERS[1] ? 1 : 2); }
  function mult(streak) { return streak >= 10 ? 3 : streak >= 6 ? 2 : streak >= 3 ? 1.5 : 1; }

  /* --- lobby ----------------------------------------------------------- */
  function showStage(name) {
    ['lobby', 'play', 'over'].forEach(function (k) { el[k].hidden = k !== name; });
    el.modal.dataset.stage = name;
  }

  /* 1.0.2: pick an artist, start. The search and the Popular chart are Guess
     from Tracklist's own (window.GamePicker, index.html), text only: this game
     shows no artwork. Recent artists (with their bests) stand in for an empty
     search, and the last one played is chosen when the sheet opens. */
  var srch = { t: 0, q: '', list: [] }, mode = 'search';
  function picker() { return window.GamePicker || null; }
  function recentArtists() {
    var a = store().a;
    return Object.keys(a).map(function (k) { return a[k]; }).filter(function (x) { return x && x.n; })
      .sort(function (x, y) { return (y.at || 0) - (x.at || 0); }).slice(0, 6);
  }
  function isSel(name) { return !!lobby.artist && artistKey(lobby.artist) === artistKey(name); }
  function rowHtml(name, sub) {
    return '<button type="button" class="g-sugg-item sr-row' + (isSel(name) ? ' sel' : '') + '" role="option" aria-selected="' + isSel(name) + '" data-sr-artist="' + esc(name) + '">' +
      '<div><div class="g-sugg-name">' + esc(name) + '</div>' + (sub ? '<div class="g-sugg-genre">' + esc(sub) + '</div>' : '') + '</div></button>';
  }
  function bestSub(name) { var b = bestFor(name); return b && b.s ? 'Best ' + n(b.s) : ''; }
  function paintResults() {
    var q = el.pickIn.value.trim();
    if (q.length < 2) {
      var r = recentArtists();
      el.results.innerHTML = r.length ? '<h4 class="sr-h">Recent</h4>' + r.map(function (x) { return rowHtml(x.n, x.s ? 'Best ' + n(x.s) : ''); }).join('')
        : '<p class="sr-hint">Search for any artist, or pick one from Popular.</p>';
      return;
    }
    if (srch.q !== q) return;   // still searching: the last answer stays until the new one lands
    el.results.innerHTML = srch.list.length
      ? srch.list.map(function (a) { return rowHtml(a.name, bestSub(a.name) || a.genre); }).join('')
      : '<p class="sr-hint">No artist found for “' + esc(q) + '”.</p>';
  }
  function search() {
    var q = el.pickIn.value.trim();
    clearTimeout(srch.t);
    if (q.length < 2) { el.spin.style.display = 'none'; srch.q = ''; paintResults(); return; }
    var p = picker(); if (!p) return;
    el.spin.style.display = 'block';
    srch.t = setTimeout(function () {
      p.search(q).then(function (list) { return list || []; }, function () { return []; }).then(function (list) {
        if (el.pickIn.value.trim() !== q) return;
        el.spin.style.display = 'none';
        srch.q = q; srch.list = list; paintResults();
      });
    }, 280);
  }
  function paintPopular() {
    var p = picker();
    if (!p) { el.pop.innerHTML = '<div class="g-pop-note">Search for an artist instead.</div>'; return; }
    if (!el.pop.querySelector('[data-popname]')) el.pop.innerHTML = '<div class="g-pop-note ld-line">Loading…</div>';
    p.popular().then(function (list) {
      el.pop.innerHTML = list && list.length ? p.popularHtml(list) : '<div class="g-pop-note">Nothing in the chart just now.</div>';
      markSel();
    }, function () { if (!el.pop.querySelector('[data-popname]')) el.pop.innerHTML = '<div class="g-pop-note">Couldn’t load the chart. Search instead.</div>'; });
  }
  function markSel() {
    el.pop.querySelectorAll('[data-popname]').forEach(function (b) { b.classList.toggle('sel', isSel(b.getAttribute('data-popname'))); });
    el.results.querySelectorAll('[data-sr-artist]').forEach(function (b) { var on = isSel(b.getAttribute('data-sr-artist')); b.classList.toggle('sel', on); b.setAttribute('aria-selected', String(on)); });
  }
  function setMode(m) {
    mode = m === 'popular' ? 'popular' : 'search';
    el.seg.querySelectorAll('[data-srm]').forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-srm') === mode); });
    el.search.hidden = mode !== 'search';
    el.popular.hidden = mode !== 'popular';
    if (mode === 'popular') { try { el.pickIn.blur(); } catch (e) {} paintPopular(); } else paintResults();
  }

  function paintLobby() {
    var a = lobby.artist, ready = !!(lobby.data && lobby.data.songs.length >= MIN_SONGS), b = a ? bestFor(a) : null;
    el.start.disabled = !ready;
    el.start.textContent = a ? 'Start' : 'Choose an artist';
    if (lobby.err) el.ready.innerHTML = '<span class="sr-err">' + esc(lobby.err) + '</span> <button type="button" class="sr-link" id="sr-retry">Try again</button>';
    else if (!a) el.ready.textContent = '';
    else if (!lobby.data) el.ready.innerHTML = '<b>' + esc(a) + '</b> · loading songs…';
    else el.ready.innerHTML = '<b>' + esc(a) + '</b> · ' + n(lobby.data.songs.length) + ' songs' + (b && b.s ? ' · best ' + n(b.s) : '');
    markSel();
  }

  function setArtist(name) {
    lobby.artist = name; lobby.data = null; lobby.err = null;
    var tok = ++lobby.token;
    paintLobby();
    load(name).then(function (d) {
      if (tok !== lobby.token) return;
      if (d.songs.length < MIN_SONGS) {
        // Not enough of a catalogue for a fair minute: say so, never swap it.
        lobby.err = d.songs.length ? 'Only ' + d.songs.length + ' songs found. Pick a bigger catalogue.' : 'Couldn’t find that artist.';
        paintLobby(); return;
      }
      lobby.data = d;
      if (d.artist && d.artist !== name) lobby.artist = d.artist;
      paintLobby();
    }).catch(function (e) {
      if (tok !== lobby.token) return;
      report('load', e);
      lobby.err = navigator.onLine === false ? 'You’re offline.' : 'Couldn’t load the songs.';
      paintLobby();
    });
  }
  function pick(name) {
    name = String(name || '').trim();
    if (!name) return;
    haptic('tap');
    try { el.pickIn.blur(); } catch (e) {}
    if (isSel(name) && (lobby.data || !lobby.err)) { markSel(); return; }
    setArtist(name);
  }

  /* --- play ------------------------------------------------------------ */
  function start() {
    if (!lobby.data || el.start.disabled) return;
    begin(lobby.data, null);
  }
  function begin(data, ch) {
    st = newRun(data);
    st.ch = ch; st.ev = [];
    noteRecent(st.artist);
    showStage('play');
    el.playArtist.textContent = st.artist;
    paintBanner();
    el.total.textContent = n(st.songs.length);
    el.chips.innerHTML = '';
    el.input.value = '';
    // Focused inside the tap so iOS raises the keyboard; the count-in runs
    // with the keys already up.
    try { el.input.focus({ preventScroll: true }); } catch (e) { el.input.focus(); }
    paintHud(true);
    countIn(3);
  }

  function countIn(k) {
    el.count.hidden = false;
    el.count.textContent = k ? String(k) : 'Go';
    el.count.classList.remove('sr-tick'); void el.count.offsetWidth; el.count.classList.add('sr-tick');
    haptic('tap');
    if (k) { st.countT = setTimeout(function () { if (st) countIn(k - 1); }, 520); return; }
    st.countT = setTimeout(function () { if (st) el.count.hidden = true; }, 420);
    st.deadline = performance.now() + RUN_MS;
    st.started = Date.now();
    tick();
    // Typed during the count-in: it counts from Go, it is not thrown away.
    if (el.input.value) onInput();
  }

  function remaining() { return st && st.deadline ? Math.max(0, st.deadline - performance.now()) : RUN_MS; }

  function tick() {
    if (!st || st.over) return;
    var left = remaining();
    var secs = Math.ceil(left / 1000);
    if (secs !== st.lastShown) {
      st.lastShown = secs;
      el.clock.textContent = String(secs);
      el.hud.classList.toggle('sr-low', secs <= 10);
      if (secs <= 5 && secs > 0) haptic('tap');
    }
    /* Custom properties written only when they change a visible step: one on
       the sheet root restyles every chip under it, so a per-frame write made
       typing lag on a phone. The ring moves in 1/400ths, the heat in 1/100ths. */
    var rp = Math.round(left / RUN_MS * 400) / 400, burn = Math.round((1 - left / RUN_MS) * 100) / 100;
    if (rp !== st.rp) { st.rp = rp; el.ring.style.setProperty('--sr-p', rp.toFixed(4)); }
    if (burn !== st.burn) { st.burn = burn; el.modal.style.setProperty('--sr-burn', burn.toFixed(2)); } // the ground warms as the minute runs out (arcade-skin.css)
    if (left <= 0) { finish(); return; }
    st.raf = requestAnimationFrame(tick);
  }

  function paintHud(reset) {
    el.score.textContent = n(st.score);
    el.got.textContent = String(st.order.length);
    var m = mult(st.streak);
    el.streak.hidden = m === 1;
    el.streak.textContent = '×' + (m % 1 ? m.toFixed(1) : m) + ' · ' + st.streak + ' in a row';
    if (reset) { el.clock.textContent = String(RUN_MS / 1000); el.ring.style.setProperty('--sr-p', '1'); el.hud.classList.remove('sr-low'); el.streak.hidden = true; }
  }

  function flash(kind, text) {
    el.field.classList.remove('sr-ok', 'sr-dup', 'sr-no');
    void el.field.offsetWidth;
    el.field.classList.add('sr-' + kind);
    if (text != null) {
      el.note.textContent = text;
      el.note.classList.remove('sr-show'); void el.note.offsetWidth; el.note.classList.add('sr-show');
    }
  }

  function note(i) {
    if (!st.ch) return;
    st.ev.push([i, Math.max(0, Math.round(RUN_MS - remaining()))]);
    if (window.Challenge) Challenge.save(st.ch.id, 'songrush', { ev: st.ev });
  }
  function award(i, how) {
    if (st.found[i]) return;
    st.found[i] = 1;
    st.order.push(i);
    note(i);
    st.streak++;
    if (st.streak > st.bestStreak) st.bestStreak = st.streak;
    var t = tierOf(i);
    if (t === 2) st.deep++;
    var pts = Math.round(TIER_PTS[t] * mult(st.streak));
    st.score += pts;
    el.input.value = '';
    clearTimeout(st.holdT);
    var chip = document.createElement('span');
    chip.className = 'sr-chip' + (t === 2 ? ' sr-deep' : '');
    chip.innerHTML = '<span>' + esc(st.songs[i].t) + '</span><i>+' + pts + '</i>';
    el.chips.insertBefore(chip, el.chips.firstChild);
    flash('ok', t === 2 ? 'Deep cut' : (mult(st.streak) > mult(st.streak - 1) ? '×' + mult(st.streak) + ' streak' : ''));
    el.score.classList.remove('sr-bump'); void el.score.offsetWidth; el.score.classList.add('sr-bump');
    paintHud();
    haptic(mult(st.streak) > mult(st.streak - 1) || t === 2 ? 'good' : 'tap');
  }

  // Is q the start of a title still to find? Then a pause is not a finished answer.
  function openPrefix(q) {
    return st.idx.list.some(function (e) { return !st.found[e.i] && e.k.some(function (k) { return k.length > q.length && k.indexOf(q) === 0; }); });
  }
  function onInput(e) {
    if (!st || st.over || !st.deadline) return;
    if (e && e.isComposing) return;            // mid-composition (IME, dictation): wait for compositionend
    clearTimeout(st.holdT);
    var r = M.match(el.input.value, st.idx, st.found, { fuzzy: false });
    if (r.song == null) return;
    if (r.dup) {
      // Typed one already found: say so after a pause and clear the field, unless
      // it is also the start of another title still to find.
      if (openPrefix(r.q)) return;
      var was = el.input.value;
      st.holdT = setTimeout(function () {
        if (!st || st.over || el.input.value !== was) return;
        flash('dup', 'Already got that'); haptic('warn'); el.input.value = '';
      }, HOLD_MS);
      return;
    }
    if (!r.held) { award(r.song, 'exact'); return; }
    var typed = el.input.value;
    st.holdT = setTimeout(function () {
      if (!st || st.over || el.input.value !== typed) return;
      var again = M.match(typed, st.idx, st.found, { fuzzy: false });
      if (again.song != null && !again.dup) award(again.song, 'held');
    }, HOLD_MS);
  }

  function submit() {
    if (!st || st.over || !st.deadline) return;
    var v = el.input.value;
    if (!M.key(v)) return;
    clearTimeout(st.holdT);
    var r = M.match(v, st.idx, st.found, { fuzzy: true });
    if (r.dup) { flash('dup', 'Already got that'); haptic('warn'); el.input.value = ''; return; }
    if (r.song != null) { award(r.song, r.fuzzy ? 'fuzzy' : 'exact'); return; }
    st.misses++;
    note(-1);
    var hadStreak = st.streak >= 3;
    st.streak = 0;
    paintHud();
    flash('no', hadStreak ? 'Streak lost' : 'Not one of theirs');
    haptic('bad');
    // Cleared, not selected: a selection on iOS raises its Cut/Copy bar over the field.
    el.input.value = '';
  }

  /* --- the end --------------------------------------------------------- */
  function finish(quiet) {
    if (!st || st.over) return;
    // The buzzer: a title already complete in the field counts.
    if (st.deadline) {
      var last = M.match(el.input.value, st.idx, st.found, { fuzzy: true });
      if (last.song != null && !last.dup) award(last.song, 'buzzer');
    }
    st.over = true;
    cancelAnimationFrame(st.raf); clearTimeout(st.holdT); clearTimeout(st.countT);
    try { el.input.blur(); } catch (e) {}      // also when closed during the count-in: never leave the keyboard up
    if (!st.deadline) {
      // Closed during the count-in: no solo run. A challenge go is spent all
      // the same (the list has been dealt), and files what it has: nothing.
      if (st.ch && window.Challenge) Challenge.submit(st.ch.id, 'songrush', { ev: [] });
      st = null; return;
    }
    if (st.ch && window.Challenge) {
      var run = st;
      st.vsP = Challenge.submit(st.ch.id, 'songrush', { ev: st.ev }).then(function (r) {
        run.vs = r;
        if (st === run && !el.over.hidden) paintVs();
        return r;
      });
    }
    try { el.input.blur(); } catch (e) {}
    var s = store(), k = artistKey(st.artist), prev = s.a[k] || { n: st.artist, s: 0, c: 0, runs: 0 };
    var newBest = st.score > (prev.s || 0) && st.score > 0;
    s.a[k] = { n: st.artist, s: Math.max(prev.s || 0, st.score), c: Math.max(prev.c || 0, st.order.length), runs: (prev.runs || 0) + 1, at: Date.now() };
    s.runs = (s.runs || 0) + 1;
    save(s);
    if (window.notePlay) notePlay('songrush', { artist: st.artist, score: st.score });
    st.result = { newBest: newBest, prev: prev.s || 0 };
    if (quiet) return;
    paintOver();
    showStage('over');
    haptic(newBest ? 'big' : 'good');
    if (newBest && prev.s && typeof window.celebrate === 'function') {
      celebrate('New best', st.artist + ' · ' + n(st.score), { eyebrow: 'Song Rush', accent: 'var(--sr-hue)' });
    }
  }

  function paintVs() {
    var host = document.getElementById('sr-o-vs');
    if (!host) { host = document.createElement('div'); host.id = 'sr-o-vs'; el.oBest.after(host); }
    if (!st || !st.ch || !window.Challenge) { host.innerHTML = ''; return; }
    var r = st.vs;
    if (!r) { host.innerHTML = ''; return; }
    if (r.queued) Challenge.verdict(host, Object.assign({}, st.ch, { mine: { score: st.score } }), { queued: true, unit: 'points' });
    else if (r.challenge) Challenge.verdict(host, r.challenge, { unit: 'points' });
    else host.innerHTML = r.error ? '<div class="sr-o-best">' + esc(Challenge.say(r.error)) + '</div>' : '';
  }
  function paintBanner() {
    var b = document.getElementById('sr-vs');
    if (!b) { b = document.createElement('div'); b.id = 'sr-vs'; b.className = 'ac-banner'; b.style.setProperty('--ac-c', 'var(--sr-hue, #FF9F0A)'); el.playArtist.before(b); }
    b.hidden = !(st && st.ch);
    b.innerHTML = st && st.ch ? '<i class="ac-ic" aria-hidden="true"></i><span>vs ' + esc((st.ch.foe && st.ch.foe.username) || 'a friend') + '</span>' : '';
  }

  /* --- challenges ------------------------------------------------------ */
  // From the lobby: the artist on screen, its song list as loaded, to a friend.
  async function challenge() {
    if (!window.Challenge) return;
    if (!lobby.data || lobby.data.songs.length < MIN_SONGS) { if (window.Social && Social.toast) Social.toast(lobby.artist ? 'Wait for the songs to load' : 'Choose an artist first'); return; }
    var data = lobby.data, artist = lobby.artist;
    var f = await Challenge.pick('songrush');
    if (!f) return;
    var c = await Challenge.create('songrush', f.id, artist, { s: data.songs.map(function (x) { return x.t; }) });
    if (c.error) { Challenge.fail(c); return; }
    var r = await Challenge.start(c.id, 'songrush');
    if (r.error) { Challenge.fail(r); return; }
    play(r.challenge, r.deck);
  }
  // From the inbox (or straight after creating): the sealed list, now.
  function play(view, deck) {
    if (!deck || !deck.s) return;
    el.modal.classList.add('open');
    if (st && !st.over) finish(true);
    lobby.token++;
    begin({ artist: (view.params && view.params.label) || '', songs: deck.s.map(function (t) { return { t: t }; }) }, view);
  }

  function paintOver() {
    var r = st, res = st.result;
    paintVs();
    el.oArtist.textContent = r.artist;
    el.oScore.textContent = n(r.score);
    el.oBadge.hidden = !res.newBest;
    el.oBadge.textContent = res.prev ? 'New best' : 'First run';
    var stats = [
      ['Songs', r.order.length + '<small>/' + n(r.songs.length) + '</small>'],
      ['Best streak', r.bestStreak],
      ['Deep cuts', r.deep]
    ];
    el.oStats.innerHTML = stats.map(function (x) { return '<div><b>' + x[1] + '</b><span>' + x[0] + '</span></div>'; }).join('');
    var b = bestFor(r.artist);
    el.oBest.textContent = res.newBest ? (res.prev ? 'Up from ' + n(res.prev) : '') : 'Best ' + n(b ? b.s : 0);
    var missed = [];
    for (var i = 0; i < r.songs.length && missed.length < 6; i++) if (!r.found[i]) missed.push(r.songs[i].t);
    el.oMissed.innerHTML = missed.length
      ? '<h4>Biggest ones you missed</h4><p>' + missed.map(function (t) { return '<span>' + esc(t) + '</span>'; }).join('') + '</p>' : '<h4>You got every big one</h4>';
    el.oGot.innerHTML = r.order.length
      ? r.order.map(function (i) { return '<span class="sr-chip sr-static' + (tierOf(i) === 2 ? ' sr-deep' : '') + '">' + esc(r.songs[i].t) + '</span>'; }).join('')
      : '';
  }

  /* --- open / close ---------------------------------------------------- */
  function open() {
    el.modal.classList.add('open');
    if (st && !st.over) return;
    showStage('lobby');
    if (window.Challenge) Challenge.strip(el.lobby, 'songrush', { onChallenge: challenge });
    st = null;
    el.pickIn.value = ''; srch.q = ''; clearTimeout(srch.t); el.spin.style.display = 'none';   // a fresh sheet opens on Recent, not a stale search
    // The last artist played is chosen already: back for another go is one tap.
    if (!lobby.artist) { var r = recentArtists()[0]; if (r) setArtist(r.n); else paintLobby(); }
    else paintLobby();
    setMode(mode);
  }
  function close() {
    if (st && !st.over) finish(true);
    el.modal.classList.remove('open');
    paintCard();
  }

  function paintCard() {
    var node = document.getElementById('sr-card-status');
    if (!node) return;
    var s = store(), top = 0;
    Object.keys(s.a).forEach(function (k) { if ((s.a[k].s || 0) > top) top = s.a[k].s; });
    node.textContent = top ? 'Best ' + n(top) : '';
  }
  function bestLabel() {
    var s = store(), top = null;
    Object.keys(s.a).forEach(function (k) { var x = s.a[k]; if (!top || (x.s || 0) > top.s) top = x; });
    return top && top.s ? n(top.s) + ' pts' : '';
  }

  function init() {
    el.modal = document.getElementById('sr-modal');
    if (!el.modal || !M) return;
    var $ = function (id) { return document.getElementById(id); };
    el.lobby = $('sr-lobby'); el.play = $('sr-play'); el.over = $('sr-over');
    el.ready = $('sr-ready'); el.start = $('sr-start'); el.seg = $('sr-seg'); el.search = $('sr-search'); el.popular = $('sr-popular');
    el.pickIn = $('sr-pick-in'); el.spin = $('sr-pick-spin'); el.results = $('sr-results'); el.pop = $('sr-pop');
    el.hud = $('sr-hud'); el.clock = $('sr-clock'); el.ring = $('sr-ring'); el.score = $('sr-score'); el.got = $('sr-got');
    el.total = $('sr-total'); el.streak = $('sr-streak'); el.playArtist = $('sr-play-artist');
    el.chips = $('sr-chips'); el.field = $('sr-field'); el.input = $('sr-input'); el.note = $('sr-note'); el.count = $('sr-count');
    el.oArtist = $('sr-o-artist'); el.oScore = $('sr-o-score'); el.oBadge = $('sr-o-badge'); el.oBest = $('sr-o-best');
    el.oStats = $('sr-o-stats'); el.oMissed = $('sr-o-missed'); el.oGot = $('sr-o-got');

    $('sr-close').addEventListener('click', close);
    el.start.addEventListener('click', start);
    el.ready.addEventListener('click', function (e) { if (e.target.closest('#sr-retry')) setArtist(lobby.artist); });
    el.seg.addEventListener('click', function (e) { var b = e.target.closest('[data-srm]'); if (b) setMode(b.getAttribute('data-srm')); });
    el.pickIn.addEventListener('input', search);
    el.pickIn.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' || e.isComposing) return;
      e.preventDefault();
      var v = el.pickIn.value.trim(), first = el.results.querySelector('[data-sr-artist]');
      pick(first && srch.q === v ? first.getAttribute('data-sr-artist') : v);
    });
    el.results.addEventListener('click', function (e) { var b = e.target.closest('[data-sr-artist]'); if (b) pick(b.getAttribute('data-sr-artist')); });
    el.pop.addEventListener('click', function (e) { var b = e.target.closest('[data-popname]'); if (b) pick(b.getAttribute('data-popname')); });

    /* The answer field. Enter/Go goes through the form's submit (Android
       keyboards do not always send a keydown Enter); a held Enter or one that
       ends an IME composition does not submit. Composition ends are marked like
       typing. A tap anywhere on the play stage keeps the keyboard up. */
    el.input.addEventListener('input', onInput);
    el.input.addEventListener('compositionend', function () { onInput(); });
    el.input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && (e.repeat || e.isComposing)) e.preventDefault();
    });
    el.field.addEventListener('submit', function (e) {
      e.preventDefault();
      submit();
      if (st && !st.over && document.activeElement !== el.input) try { el.input.focus({ preventScroll: true }); } catch (x) {}
    });
    el.play.addEventListener('mousedown', function (e) { if (st && !st.over && e.target !== el.input) e.preventDefault(); });
    el.play.addEventListener('click', function (e) {
      if (!st || st.over || e.target.closest('button') || document.activeElement === el.input) return;
      try { el.input.focus({ preventScroll: true }); } catch (x) { el.input.focus(); }
    });

    $('sr-again').addEventListener('click', function () {
      // Same artist, straight in: this tap is the gesture that raises the keyboard.
      var a = st && st.artist, solo = !(st && st.ch);
      st = null;
      if (solo && lobby.data && a && artistKey(lobby.artist || '') === artistKey(a)) { begin(lobby.data, null); return; }
      showStage('lobby'); setMode(mode);
      if (a) setArtist(a); else paintLobby();
    });
    $('sr-next').addEventListener('click', function () {
      st = null; lobby.artist = null; lobby.data = null; lobby.err = null; lobby.token++;
      showStage('lobby'); paintLobby(); setMode(mode);
    });
    // The sheet's own Back (popstate) removes .open without calling close().
    new MutationObserver(function () {
      if (!el.modal.classList.contains('open') && st && !st.over) { finish(true); paintCard(); }
    }).observe(el.modal, { attributes: true, attributeFilter: ['class'] });

    var card = document.getElementById('sr-card');
    if (card) card.addEventListener('click', open);
    paintCard();
    if (window.Challenge) Challenge.register('songrush', { play: play, challenge: function () { open(); challenge(); } });
  }

  window.SongRush = {
    open: open, merge: merge, bestLabel: bestLabel, paintCard: paintCard, KEY: KEY, POOL: POOL,
    _test: function () { return { st: st, lobby: lobby, pick: pick, setMode: setMode, store: store, remaining: remaining, setDeadline: function (ms) { if (st) st.deadline = performance.now() + ms; } }; }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
