/* Unreleased / custom songs. PUBLIC since 1.0.2: a song is a row in VINALL's
   shared unreleased catalogue (public.unreleased_singles, written only by the
   unreleased_song_create RPC, which folds, validates, filters abuse, limits
   10 a day and settles duplicates), id us-…, found by everyone through
   unreleased_song_search (which also finds unreleased albums' tracks).
   Songs added before 1.0.2 (cs_ ids, private) keep their key and are
   published once, in the background, when you are signed in (publishLegacy).

   The original design note: a user-created catalogue ENTRY (title + artist as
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
  /* UNRELEASED SLEEVES: no artwork exists, so each record gets its own
     gradient, derived from its id alone (same on every device and account,
     nothing stored or uploaded). Two hues a third of the wheel or so apart, a
     lit bloom and a shadow placed by the hash, and a soft vignette. */
  function hash(s) { var h = 2166136261; s = String(s || ''); for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function rnd(seed) { return function () { seed = (Math.imul(seed ^ (seed >>> 15), 2246822507) + 0x9e3779b9) >>> 0; return seed / 4294967296; }; }
  var _art = {}, HUES = [350, 12, 28, 42, 188, 200, 215, 232, 252, 268, 285, 305, 322, 165];
  function art(id) {
    id = String(id || ''); if (_art[id]) return _art[id];
    // Analogous hues (never complementary: that is where mud comes from), a bright base and a deep corner.
    // The base hue comes from a set of anchors (no lime band) with a little jitter.
    var r = rnd(hash(id)); r(); r();
    var h1 = (HUES[Math.floor(r() * HUES.length)] + Math.floor(r() * 16) - 8 + 360) % 360;
    var dir = r() < .5 ? 1 : -1, h2 = (h1 + dir * (30 + Math.floor(r() * 40)) + 360) % 360, h3 = (h1 - dir * (25 + Math.floor(r() * 30)) + 360) % 360;
    var s1 = 66 + Math.floor(r() * 16), l1 = 54 + Math.floor(r() * 10), l2 = 32 + Math.floor(r() * 10);
    var ang = Math.floor(r() * 360), bx = 15 + Math.floor(r() * 70), by = 10 + Math.floor(r() * 50), dx = 20 + Math.floor(r() * 60), dy = 60 + Math.floor(r() * 35);
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600"><defs>' +
      '<linearGradient id="a" gradientTransform="rotate(' + ang + ' .5 .5)"><stop offset="0" stop-color="hsl(' + h1 + ',' + s1 + '%,' + l1 + '%)"/><stop offset="1" stop-color="hsl(' + h2 + ',' + s1 + '%,' + l2 + '%)"/></linearGradient>' +
      '<radialGradient id="b" cx="' + bx + '%" cy="' + by + '%" r="62%"><stop offset="0" stop-color="hsl(' + h3 + ',95%,74%)" stop-opacity=".9"/><stop offset="1" stop-color="hsl(' + h3 + ',95%,74%)" stop-opacity="0"/></radialGradient>' +
      '<radialGradient id="c" cx="' + dx + '%" cy="' + dy + '%" r="58%"><stop offset="0" stop-color="hsl(' + h2 + ',80%,20%)" stop-opacity=".6"/><stop offset="1" stop-color="hsl(' + h2 + ',80%,20%)" stop-opacity="0"/></radialGradient>' +
      '<radialGradient id="v" r="75%"><stop offset=".6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".35"/></radialGradient>' +
      '</defs><rect width="600" height="600" fill="url(#a)"/><rect width="600" height="600" fill="url(#c)"/><rect width="600" height="600" fill="url(#b)"/><rect width="600" height="600" fill="url(#v)"/></svg>';
    return (_art[id] = 'data:image/svg+xml,' + svg.replace(/%/g, '%25').replace(/#/g, '%23').replace(/</g, '%3C').replace(/>/g, '%3E').replace(/"/g, "'"));
  }
  /* The hue the album page tints itself with (a canvas read of an SVG can be refused). */
  function artHue(id) { var r = rnd(hash(String(id || ''))); r(); r(); return (HUES[Math.floor(r() * HUES.length)] + Math.floor(r() * 16) - 8 + 360) % 360; }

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
    if (mine) return { kind: 'auto', artist: mine, why: 'In your ratings' };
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
      score, { id: 'cs_unreleased', name: 'Unreleased', art: art(id), custom: true });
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
      '<p class="cs-sub">Any song, even one nobody can stream yet. Everyone on VINALL can find and rate it. It is saved as a title and an artist: no audio is uploaded.</p>' +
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
    if (!signedIn()) { close(); if (window.Cloud && Cloud.openAuth) Cloud.openAuth(); return; }
    var btn = document.getElementById('cs-next'); btn.disabled = true; btn.textContent = 'Checking the catalogue…';
    var cat = await inCatalogue(title, artist);
    if (!modal.classList.contains('open')) return;
    if (cat) { close(); if (window.toast) toast('It’s already on VINALL: rate it here'); return rateSheet(cat); }
    btn.textContent = 'Looking for the artist…';
    var r = await resolveArtist(artist);
    if (!modal.classList.contains('open')) return;
    if (r.kind === 'auto') return stepRate(r.artist, r.why);
    if (r.kind === 'choose') return stepChoose(r.options);
    stepUnknown(r.kind === 'offline');
  }
  /* A song you already have opens the same rating sheet as everywhere else,
     on the record you already have (its score and history), so nothing is
     added twice and changing your mind is one drag. */
  function stepDupe(s) {
    close();
    if (/^cs_/.test(String(s.id)) && signedIn()) publish(s.name, s.artist, s.artistId).catch(function () {});
    if (window.buzz) buzz('soft');
    if (window.toast) toast('Already in your library: your score is ' + s.score + '/10');
    var al = { id: s.albumId || 'cs_unreleased', name: s.albumName || 'Unreleased', art: s.art || '', artist: (s.artist || '').split(',')[0], custom: !!s.custom };
    rateSheet({ id: s.id, name: s.name, artists: [{ id: s.artistId || '', name: s.artist || '' }], artist: s.artist || '', artistId: s.artistId || '',
      art: s.art || (s.custom ? art(al.id !== 'cs_unreleased' ? al.id : s.id) : ''), custom: !!s.custom, album: al });
  }
  function rateSheet(meta) {
    meta.kind = 'song';
    if (window.RateSheet) RateSheet.open(meta);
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
  /* The song goes into the shared catalogue first (an existing one, whoever
     added it, comes back instead of a copy), then VINALL's one rating sheet
     (RateSheet, song mode, 1-10): no preview or store badge for a record with
     no audio, and the sleeve is the song's own gradient. */
  var CERR = { submission_limit: 'You can add 10 unreleased songs a day. Try again tomorrow.', song_unavailable: 'That song was removed from VINALL.',
    not_allowed: 'That cannot be added.', invalid_text: 'Use plain text, up to 120 characters each.', sign_in_required: 'Sign in to add a song.' };
  async function stepRate(artist, why) {
    st.pick = artist;
    body().querySelectorAll('button').forEach(function (b) { b.disabled = true; });
    var btn = document.getElementById('cs-next'); if (btn) btn.textContent = 'Adding…';
    var row;
    try { row = await publish(st.title, artist.name, artist.id); }
    catch (e) {
      var m = String((e && e.message) || e), t = 'Couldn’t add it. Check your connection and try again.';
      for (var k in CERR) if (m.indexOf(k) >= 0) t = CERR[k];
      if (window.reportIssue && t.indexOf('Couldn’t') === 0) reportIssue('unreleased song create failed', { e: m });
      return stepForm(t);
    }
    close();
    if (window.buzz) buzz('good');
    var mine = window.findSongRec ? findSongRec(loadSongs(), { id: row.id, name: st.title, artists: [{ name: artist.name }] }, null) : null;
    if (!row.created && window.toast) toast(mine ? 'Already in your library: your score is ' + mine.score + '/10' : 'Already on VINALL: someone added it, so rate theirs');
    rateSheet(songMeta(row.id, st.title, artist.name, artist.id, null, row.created ? why : ''));
  }
  /* -> {id, created}; throws the server's reason. */
  async function publish(title, artist, artistId) {
    var c = window.Cloud && Cloud.client && Cloud.client();
    if (!c) throw new Error('offline');
    var r = await c.rpc('unreleased_song_create', { p_title: title, p_artist: String(artist || '').split(',')[0], p_artist_id: String(artistId || '') });
    if (r.error) throw new Error(r.error.message || String(r.error));
    var row = Array.isArray(r.data) ? r.data[0] : r.data;
    if (!row || !row.id) throw new Error('no id');
    return row;
  }
  function signedIn() { return !!(window.Cloud && Cloud.isOn && Cloud.isOn()); }
  /* A song search result / sheet record for a public unreleased song (us-) or
     an unreleased album's track (ut-, with its album so the sheet links to it). */
  function songMeta(id, title, artist, artistId, album, why) {
    var al = album && album.id ? { id: album.id, name: album.title || album.name || '', art: art(album.id), artist: artist, custom: true }
      : { id: 'cs_unreleased', name: 'Unreleased', art: art(id), artist: artist, custom: true };
    return { kind: 'song', id: id, name: title, artists: [{ id: artistId || '', name: artist }], artist: artist, artistId: artistId || '',
      art: al.art, custom: true, why: why || undefined, album: al };
  }
  /* The catalogue already has it? Then that is the song: rate the real one. */
  async function inCatalogue(title, artist) {
    try {
      var d = await spotifyFetch('/search?' + new URLSearchParams({ q: artist + ' ' + title, type: 'track' }).toString(), { priority: true });
      var ft = fold(title), fa = fold(artist);
      var hit = ((d.tracks && d.tracks.items) || []).filter(function (t) {
        return fold(t.name) === ft && fold((t.artists && t.artists[0] && t.artists[0].name) || '') === fa;
      })[0];
      return hit && window.songSuggestion ? songSuggestion(hit) : null;
    } catch (e) { return null; }
  }
  /* Songs search: public unreleased songs and unreleased albums' tracks. */
  var _q = {};
  function search(q) {
    var k = fold(q), c = window.Cloud && Cloud.client && Cloud.client();
    if (k.length < 2 || !c) return Promise.resolve([]);
    if (_q[k]) return _q[k];
    var p = Promise.resolve(c.rpc('unreleased_song_search', { p_query: q })).then(function (r) {
      if (r.error) { delete _q[k]; return []; }
      return (r.data || []).map(function (x) {
        return songMeta(x.id, x.title, x.artist, x.artist_id, x.album_id ? { id: x.album_id, title: x.album_title } : null);
      });
    }, function () { delete _q[k]; return []; });
    _q[k] = p; setTimeout(function () { if (_q[k] === p) delete _q[k]; }, 60000);
    return p;
  }
  /* Songs added while they were private (cs_ ids) join the public catalogue
     once, a few per launch (the server allows 10 a day); the rating keeps its
     key. Done-set is per account. */
  var LEG = 'vinall_cs_published';
  async function publishLegacy() {
    if (!signedIn()) return;
    var me = (Cloud.getUser && Cloud.getUser() || {}).id; if (!me) return;
    var done = {}; try { done = JSON.parse(localStorage.getItem(LEG) || '{}'); } catch (e) {}
    var mine = done[me] || (done[me] = {});
    var songs = window.loadSongs ? loadSongs() : {};
    var todo = Object.keys(songs).filter(function (k) { return /^cs_/.test(k) && songs[k] && songs[k].custom && !mine[k]; }).slice(0, 5);
    for (var i = 0; i < todo.length; i++) {
      var s = songs[todo[i]];
      try { await publish(s.name, s.artist, s.artistId); mine[todo[i]] = 1; }
      catch (e) { if (/submission_limit|not_allowed|invalid_text|song_unavailable/.test(String(e.message))) mine[todo[i]] = /submission_limit/.test(String(e.message)) ? 0 : 1; break; }
    }
    Object.keys(mine).forEach(function (k) { if (!mine[k]) delete mine[k]; });
    try { localStorage.setItem(LEG, JSON.stringify(done)); } catch (e) {}
  }
  setTimeout(function () { publishLegacy().catch(function () {}); }, 8000);

  function open(prefill) {
    build(); st = prefill || {};
    stepForm(); modal.classList.add('open');
  }

  /* Entry point under Rate's search: it follows the search's tab, an album on
     Albums (assets/ualbum.js), a song on Songs. */
  function albumsTab() {
    var b = document.querySelector('#search-seg [data-stype="album"]');
    return !!window.UAlbum && (!b || b.classList.contains('on'));
  }
  function mount() {
    var slot = document.getElementById('rate-search-slot');
    if (!slot || document.getElementById('cs-entry')) return;
    var b = document.createElement('button');
    b.id = 'cs-entry'; b.type = 'button'; b.className = 'cs-entry';
    function paint() { b.innerHTML = 'Can&rsquo;t find it? <b>Add an unreleased ' + (albumsTab() ? 'album' : 'song') + '</b>'; }
    paint();
    b.addEventListener('click', function () { if (albumsTab()) UAlbum.open(); else open(); });
    slot.insertAdjacentElement('afterend', b);
    var seg = document.getElementById('search-seg');
    if (seg && window.MutationObserver) new MutationObserver(paint).observe(seg, { subtree: true, attributes: true, attributeFilter: ['class'] });
  }
  document.addEventListener('DOMContentLoaded', function () { mount(); setTimeout(mount, 800); });
  if (document.readyState !== 'loading') { mount(); setTimeout(mount, 800); }

  window.CustomSong = { open: open, idFor: idFor, resolveArtist: resolveArtist, fold: fold, clean: clean, existing: existing, save: save, art: art, artHue: artHue, lev: lev,
    search: search, publishLegacy: publishLegacy };
})();
