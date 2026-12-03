/* Unreleased / custom songs. A user-created catalogue ENTRY (title + artist as
   text): no audio, no artwork, nothing uploaded. It is an ordinary song rating
   in crate_songs_v1 flagged custom:true, keyed by a stable id derived from the
   folded artist|title, so the same song can never be added twice and it flows
   through ratings, profiles, Top lists, Replay and Depth like any other song.
   Artists are matched against (1) artists already in your crate, then (2) the
   catalogue search, using the same fold rule as api/_artists.js normName.
   Auto-accept only when exactly one exact match exists; otherwise show options;
   otherwise keep the artist exactly as typed (artistId '' is already handled). */
(function () {
  var MAX = 120;
  function fold(s) {
    return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
      .replace(/&/g, ' and ').replace(/^the\s+/, '').replace(/[^a-z0-9]+/g, '');
  }
  function clean(s) { return String(s || '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, MAX); }
  function idFor(artist, title) { return 'cs_' + fold(artist) + '_' + fold(title); }
  function esc(s) { return window.esc ? window.esc(s) : String(s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function reduced() { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } }

  /* Existing artist in your own crate (id + exact folded name). */
  function crateArtist(name) {
    var f = fold(name), hit = null;
    [window.loadAlbums, window.loadSongs].forEach(function (load) {
      if (hit || !load) return;
      var all = load();
      Object.keys(all).forEach(function (k) {
        var r = all[k];
        if (!hit && r && r.artistId && !/^cs_/.test(r.artistId) && fold((r.artist || '').split(',')[0]) === f) hit = { id: r.artistId, name: (r.artist || '').split(',')[0] };
      });
    });
    return hit;
  }
  async function catalogue(name) {
    try {
      var d = await spotifyFetch('/search?' + new URLSearchParams({ q: name, type: 'artist' }).toString(), { priority: true });
      var seen = {};
      return (((d.artists && d.artists.items) || []).filter(function (a) { if (!a.id || seen[a.id]) return false; seen[a.id] = 1; return true; }))
        .map(function (a) { return { id: a.id, name: a.name }; });
    } catch (e) { return null; }
  }
  /* -> {kind:'auto', artist} | {kind:'choose', options} | {kind:'unknown'} | {kind:'offline'} */
  async function resolveArtist(typed) {
    var mine = crateArtist(typed);
    if (mine) return { kind: 'auto', artist: mine, why: 'In your crate' };
    var list = await catalogue(typed);
    if (list === null) return { kind: 'offline' };
    var f = fold(typed), exact = list.filter(function (a) { return fold(a.name) === f; });
    // The route already ranks exact > prefix > substring by fans and dedupes
    // duplicate ids, so one exact match is a safe automatic pick.
    if (exact.length === 1) return { kind: 'auto', artist: exact[0], why: 'Found on the catalogue' };
    var opts = (exact.length > 1 ? exact : list.filter(function (a) { var g = fold(a.name); return g.indexOf(f) === 0 || f.indexOf(g) === 0 || lev(g, f) <= 2; })).slice(0, 4);
    return opts.length ? { kind: 'choose', options: opts } : { kind: 'unknown' };
  }
  function lev(a, b) {
    if (Math.abs(a.length - b.length) > 2) return 9;
    var d = [], i, j;
    for (i = 0; i <= a.length; i++) d[i] = [i];
    for (j = 0; j <= b.length; j++) d[0][j] = j;
    for (i = 1; i <= a.length; i++) for (j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
  }

  function existing(artist, title) {
    var songs = window.loadSongs ? loadSongs() : {}, id = idFor(artist, title), k = fold(title);
    if (songs[id]) return songs[id];
    var fa = fold(artist);
    return Object.keys(songs).map(function (i) { return songs[i]; }).filter(function (s) {
      return fold(s.name) === k && fold((s.artist || '').split(',')[0]) === fa;
    })[0] || null;
  }
  function save(title, artist, artistId, score) {
    var id = idFor(artist.name || artist, title), a = artist.name || artist;
    saveSong({ id: id, name: title, artists: [{ id: artistId || '', name: a }] },
      score, { id: 'cs_unreleased', name: 'Unreleased', art: '', custom: true });
    return id;
  }

  /* ---------- UI ---------- */
  var modal, st = {};
  function build() {
    if (modal) return modal;
    modal = document.createElement('div');
    modal.className = 'modal cs-modal'; modal.id = 'cs-modal';
    modal.setAttribute('role', 'dialog'); modal.setAttribute('aria-modal', 'true'); modal.setAttribute('aria-labelledby', 'cs-title');
    modal.innerHTML = '<div class="modal-panel cs-panel"><button class="modal-close" type="button" aria-label="Close" data-cs-close>&times;</button><div id="cs-body"></div></div>';
    document.body.appendChild(modal);
    modal.addEventListener('click', function (e) {
      if (e.target === modal || e.target.closest('[data-cs-close]')) close();
    });
    return modal;
  }
  function close() { if (modal) modal.classList.remove('open'); }
  function body() { return document.getElementById('cs-body'); }

  function stepForm(msg) {
    body().innerHTML =
      '<h3 id="cs-title">Add an unreleased song</h3>' +
      '<p class="cs-sub">Any song, even one nobody can stream yet. It is saved as a title and an artist: no audio is uploaded.</p>' +
      '<label class="cs-l" for="cs-t">Song title</label><input id="cs-t" class="cs-in" maxlength="' + MAX + '" autocomplete="off" value="' + esc(st.title || '') + '">' +
      '<label class="cs-l" for="cs-a">Artist</label><input id="cs-a" class="cs-in" maxlength="' + MAX + '" autocomplete="off" value="' + esc(st.artist || '') + '">' +
      '<div class="cs-msg" id="cs-msg" role="status">' + (msg ? esc(msg) : '') + '</div>' +
      '<button class="btn-primary cs-go" id="cs-next" type="button">Continue</button>';
    var t = document.getElementById('cs-t'), a = document.getElementById('cs-a');
    function go() { next(); }
    [t, a].forEach(function (el) { el.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); go(); } }); });
    document.getElementById('cs-next').addEventListener('click', go);
    setTimeout(function () { (st.title ? a : t).focus(); }, 60);
  }
  function say(m) { var el = document.getElementById('cs-msg'); if (el) el.textContent = m; }

  async function next() {
    var title = clean(document.getElementById('cs-t').value), artist = clean(document.getElementById('cs-a').value);
    st.title = title; st.artist = artist;
    if (!title || !artist) return say('Enter both a title and an artist.');
    if (window.hasSlur && (hasSlur(title) || hasSlur(artist))) return say('That cannot be added.');
    var dup = existing(artist, title);
    if (dup) return stepDupe(dup);
    var btn = document.getElementById('cs-next'); btn.disabled = true; btn.textContent = 'Looking for the artist…';
    var r = await resolveArtist(artist);
    if (!modal.classList.contains('open')) return;
    if (r.kind === 'auto') return stepRate(r.artist, r.why);
    if (r.kind === 'choose') return stepChoose(r.options);
    stepUnknown(r.kind === 'offline');
  }
  function stepDupe(s) {
    body().innerHTML = '<h3 id="cs-title">Already in your library</h3><p class="cs-sub"><b>' + esc(s.name) + '</b> by ' + esc(s.artist) +
      ' is already rated ' + esc(s.score) + '/10. Nothing was added twice.</p>' +
      '<button class="btn-primary cs-go" type="button" data-cs-close>Done</button>';
    if (window.buzz) buzz('soft');
  }
  function stepChoose(opts) {
    body().innerHTML = '<h3 id="cs-title">Which ' + esc(st.artist) + '?</h3><p class="cs-sub">Pick the artist, or keep it as you typed it.</p>' +
      '<div class="cs-opts">' + opts.map(function (o, i) { return '<button type="button" class="cs-opt" data-i="' + i + '">' + esc(o.name) + '</button>'; }).join('') +
      '<button type="button" class="cs-opt cs-none" data-i="-1">None of these &mdash; keep &ldquo;' + esc(st.artist) + '&rdquo;</button></div>' +
      '<button class="cs-back" type="button" id="cs-back">Back</button>';
    body().querySelectorAll('.cs-opt').forEach(function (b) {
      b.addEventListener('click', function () {
        var i = +b.dataset.i;
        if (i < 0) return stepRate({ id: '', name: st.artist }, 'Kept as typed');
        stepRate(opts[i], 'Matched');
      });
    });
    document.getElementById('cs-back').addEventListener('click', function () { stepForm(); });
  }
  function stepUnknown(offline) {
    stepRate({ id: '', name: st.artist }, offline ? 'Offline: kept as typed' : 'New to the catalogue: kept as typed');
  }
  function stepRate(artist, why) {
    st.pick = artist; st.score = null;
    body().innerHTML = '<div class="cs-found" id="cs-found"><div class="cs-disc" aria-hidden="true"></div>' +
      '<div class="cs-who"><span class="cs-why">' + esc(why) + '</span><b id="cs-art">' + esc(artist.name) + '</b>' +
      '<span class="cs-song">' + esc(st.title) + '</span></div></div>' +
      '<div class="cs-score"><div class="cs-num" id="cs-num">&ndash;</div>' +
      '<input type="range" id="cs-sl" min="1" max="10" step="1" value="5" aria-label="Your score out of 10"></div>' +
      '<button class="btn-primary cs-go" id="cs-add" type="button" disabled>Drag to score</button>' +
      '<button class="cs-back" type="button" id="cs-back">Back</button>';
    var sl = document.getElementById('cs-sl'), num = document.getElementById('cs-num'), add = document.getElementById('cs-add');
    function paint() {
      num.textContent = st.score; add.disabled = false; add.textContent = 'Add to my library';
      if (window.songColor) num.style.color = songColor(st.score);
    }
    sl.addEventListener('input', function () { st.score = +sl.value; paint(); if (window.buzz) buzz('select'); });
    sl.addEventListener('change', function () { if (st.score == null) { st.score = +sl.value; paint(); } });
    add.addEventListener('click', commit);
    document.getElementById('cs-back').addEventListener('click', function () { stepForm(); });
    var f = document.getElementById('cs-found');
    if (!reduced()) f.classList.add('cs-in-anim');
    if (window.buzz) buzz('good');
  }
  function commit() {
    if (st.score == null) return;
    var id = save(st.title, st.pick, st.pick.id, st.score);
    if (window.Sfx) try { Sfx.play('rate', { v: st.score / 10 }); } catch (e) {}
    if (window.buzz) buzz('big');
    var f = document.getElementById('cs-found');
    if (f) f.classList.add('cs-done');
    setTimeout(function () {
      body().innerHTML = '<div class="cs-ok"><svg viewBox="0 0 52 52" width="64" height="64" aria-hidden="true"><circle cx="26" cy="26" r="23" fill="none" stroke="currentColor" stroke-width="3"/><path d="M15 27l8 8 14-16" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg></div>' +
        '<h3 id="cs-title">Added</h3><p class="cs-sub"><b>' + esc(st.title) + '</b> by ' + esc(st.pick.name) + ' is in your songs, rated ' + st.score + '/10.</p>' +
        '<button class="btn-primary cs-go" type="button" data-cs-close>Done</button>';
      if (window.goToView && document.getElementById('view-songs') && st.show) { /* stay where the user was */ }
    }, reduced() ? 0 : 520);
    return id;
  }

  function open(prefill) {
    build(); st = prefill || {};
    stepForm(); modal.classList.add('open');
  }

  /* Entry point under Rate's search. */
  function mount() {
    var slot = document.getElementById('rate-search-slot');
    if (!slot || document.getElementById('cs-entry')) return;
    var b = document.createElement('button');
    b.id = 'cs-entry'; b.type = 'button'; b.className = 'cs-entry';
    b.innerHTML = 'Can&rsquo;t find it? <b>Add an unreleased song</b>';
    b.addEventListener('click', function () { open(); });
    slot.insertAdjacentElement('afterend', b);
  }
  document.addEventListener('DOMContentLoaded', function () { mount(); setTimeout(mount, 800); });
  if (document.readyState !== 'loading') { mount(); setTimeout(mount, 800); }

  window.CustomSong = { open: open, idFor: idFor, resolveArtist: resolveArtist, fold: fold, existing: existing, save: save };
})();
