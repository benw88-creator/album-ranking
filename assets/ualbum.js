/* UNRELEASED ALBUMS (1.0.2). A shared, public catalogue entry for an album
   nobody can stream yet: title + artist (matched to the catalogue's artist
   when exactly one fits, as CustomSong does), and tracks its creator types
   in. Stored server-side (public.unreleased_albums / _tracks, written only
   through the unreleased_album_* RPCs, which fold, validate, filter abuse,
   rate-limit and settle duplicates), so everyone can find, open and rate it.

   Everything else is the ordinary album machinery: openAlbum() renders it
   (ids are ua-…, tracks ut-…), ratings are plain album/song ratings flagged
   custom, the sleeve is CustomSong.art(id) (a gradient derived from the id,
   never stored server-side: crate_feed keeps only catalogue sleeves). No
   audio, no store badge, no certification. */
(function () {
  'use strict';
  var MAX = 120;
  function $(id) { return document.getElementById(id); }
  function esc(s) { return window.esc ? window.esc(s) : String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function sb() { return window.Cloud && Cloud.client ? Cloud.client() : null; }
  function is(id) { return /^ua-[0-9a-f]{32}$/.test(String(id || '')); }
  function art(id) { return window.CustomSong ? CustomSong.art(id) : ''; }
  function fold(s) { return window.CustomSong ? CustomSong.fold(s) : String(s || '').toLowerCase(); }
  function clean(s) { return window.CustomSong ? CustomSong.clean(s) : String(s || '').trim().slice(0, MAX); }

  /* The album page's tint, from the same hash as the sleeve (no canvas read of an SVG). */
  function tint(id) {
    var h = window.CustomSong ? CustomSong.artHue(id) : 260, s = .62, l = .5;
    var k = function (n) { return (n + h / 30) % 12; }, a = s * Math.min(l, 1 - l);
    var f = function (n) { return Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1))))); };
    return { r: f(0), g: f(8), b: f(4) };
  }
  /* What openAlbum is handed for one of these, whoever handed it over. */
  function meta(m) {
    return Object.assign({}, m, { art: art(m.id), custom: true, genre: 'Unreleased' });
  }

  var _albums = {};
  function shape(a) {
    var items = (a.tracks || []).map(function (t) {
      return { id: t.id, name: t.title, track_number: t.position, duration_ms: 0, artists: [{ id: a.artist_id || '', name: a.artist }] };
    });
    return { id: a.id, name: a.title, artist: a.artist, artistId: a.artist_id || '', mine: !!a.mine,
      album_type: 'album', release_date: a.year || '', tracks: { items: items } };
  }
  /* The album and its tracks, shaped like a catalogue album so renderTracks needs nothing new. */
  async function load(id) {
    var c = sb(); if (!c) throw new Error('offline');
    var r = await c.rpc('unreleased_album_get', { p_id: id });
    if (r.error) { if (window.reportIssue) reportIssue('ua get failed', { e: String(r.error.message || r.error) }); throw new Error('Couldn’t reach VINALL'); }
    if (!r.data) throw new Error('This album is no longer available');
    return (_albums[id] = shape(r.data));
  }

  /* ---------- the album page: add tracks (creator), report (everyone else) ---------- */
  function paint(data, m) {
    var host = $('detail-tracks'); if (!host || !data) return;
    var n = data.tracks.items.length;
    if (!n) host.innerHTML = '<div class="sugg-empty ua-none">' + (data.mine ? 'No tracks yet. Add them below, in order.' : 'No tracks yet. Whoever added this album can add them.') + '</div>';
    var old = $('ua-tools'); if (old) old.remove();
    var tools = document.createElement('div');
    tools.id = 'ua-tools'; tools.className = 'ua-tools';
    if (data.mine) {
      tools.innerHTML = '<form class="ua-add" id="ua-add" autocomplete="off">' +
        '<span class="ua-add-n" aria-hidden="true">' + (n + 1) + '</span>' +
        '<input id="ua-add-t" class="ua-add-in" maxlength="' + MAX + '" placeholder="Add track ' + (n + 1) + '" aria-label="Track title" enterkeyhint="done">' +
        '<button type="submit" class="ua-add-go" id="ua-add-go" aria-label="Add track" disabled>Add</button></form>' +
        '<div class="ua-msg" id="ua-msg" role="status"></div>' +
        '<p class="ua-note">Everyone on VINALL can find and rate this album. Only you can add its tracks.</p>';
    } else {
      tools.innerHTML = '<p class="ua-note">An unreleased album added by the VINALL community.' +
        ' <button type="button" class="ua-report" id="ua-report">Report</button></p>';
    }
    host.insertAdjacentElement('afterend', tools);
    var form = $('ua-add');
    if (form) {
      var inp = $('ua-add-t'), go = $('ua-add-go');
      inp.addEventListener('input', function () { go.disabled = !clean(inp.value); say(''); });
      form.addEventListener('submit', function (ev) { ev.preventDefault(); addTrack(m, inp.value); });
    }
    var rep = $('ua-report');
    if (rep) rep.addEventListener('click', function () {
      if (window.openReport) openReport('unreleased_album', m.id, null, '“' + m.name + '” by ' + m.artist);
    });
  }
  function say(t) { var el = $('ua-msg'); if (el) el.textContent = t; }
  var ERR = { not_allowed: 'That title can’t be added.', invalid_text: 'Use plain text, up to 120 characters.', track_limit: 'An album can hold 40 tracks.',
    not_creator: 'Only the person who added this album can add tracks.', sign_in_required: 'Sign in to add tracks.' };
  function errText(e) { var m = String((e && e.message) || e || ''); for (var k in ERR) if (m.indexOf(k) >= 0) return ERR[k]; return 'Couldn’t save that. Try again.'; }
  var _adding = false;
  async function addTrack(m, raw) {
    var t = clean(raw); if (!t || _adding) return;
    if (window.hasSlur && hasSlur(t)) return say(ERR.not_allowed);
    var have = (_albums[m.id] && _albums[m.id].tracks.items) || [];
    if (have.some(function (x) { return fold(x.name) === fold(t); })) return say('That track is already on the album.');
    _adding = true; var go = $('ua-add-go'); if (go) { go.disabled = true; go.textContent = '…'; }
    try {
      var r = await sb().rpc('unreleased_album_add_tracks', { p_album: m.id, p_titles: [t] });
      if (r.error) throw r.error;
      var data = (_albums[m.id] = shape(r.data));
      if (typeof currentAlbum === 'undefined' || !currentAlbum || currentAlbum.id !== m.id) return;
      renderTracks(data.tracks.items, m);
      if (window.paintAlbumMeta) paintAlbumMeta('Unreleased', data.release_date, data.tracks.items.length);
      paint(data, m);
      if (window.buzz) buzz('good');
      var inp = $('ua-add-t'); if (inp) inp.focus({ preventScroll: true });
    } catch (e) {
      say(errText(e)); if (go) { go.disabled = false; go.textContent = 'Add'; }
    } finally { _adding = false; }
  }

  /* ---------- search: public unreleased albums beside the catalogue's ---------- */
  var _q = {};
  function search(q) {
    var k = fold(q); if (k.length < 2 || !sb()) return Promise.resolve([]);
    if (_q[k]) return _q[k];
    var p = Promise.resolve(sb().rpc('unreleased_album_search', { p_query: q })).then(function (r) {
      if (r.error) { delete _q[k]; return []; }
      return (r.data || []).map(function (a) {
        return { id: a.id, name: a.title, artist: a.artist, artistId: a.artist_id || '', art: art(a.id), year: a.year || '', type: 'unreleased', custom: true };
      });
    }, function () { delete _q[k]; return []; });
    _q[k] = p; setTimeout(function () { if (_q[k] === p) delete _q[k]; }, 60000);
    return p;
  }
  function key(s) { return fold(s.name) + '|' + fold(String(s.artist || '').split(',')[0]); }
  /* Unreleased ones the list lacks go to the top: a search that names one is asking for it. */
  function merge(list, ua) {
    var have = {}; list.forEach(function (s) { have[s.id] = 1; have[key(s)] = 1; });
    var add = ua.filter(function (s) { return !have[s.id] && !have[key(s)]; });
    return add.length ? add.concat(list).slice(0, 14) : list;
  }

  /* ---------- create ---------- */
  var modal, st = {};
  function build() {
    if (modal) return modal;
    modal = document.createElement('div');
    modal.className = 'modal cs-modal'; modal.id = 'ua-modal';
    modal.setAttribute('role', 'dialog'); modal.setAttribute('aria-modal', 'true'); modal.setAttribute('aria-labelledby', 'ua-title');
    modal.innerHTML = '<div class="modal-panel cs-panel"><button class="modal-close" type="button" aria-label="Close" data-ua-close>&times;</button><div id="ua-body"></div></div>';
    document.body.appendChild(modal);
    modal.addEventListener('click', function (e) { if (e.target === modal || e.target.closest('[data-ua-close]')) close(); });
    return modal;
  }
  function close() { if (modal) modal.classList.remove('open'); }
  function body() { return $('ua-body'); }
  function msg(t) { var el = $('ua-m'); if (el) el.textContent = t; }

  function stepForm(m) {
    body().innerHTML =
      '<h3 id="ua-title">Add an unreleased album</h3>' +
      '<p class="cs-sub">An album nobody can stream yet. Everyone on VINALL can find and rate it; you add its tracks. Nothing is uploaded.</p>' +
      '<label class="cs-l" for="ua-t">Album title</label><input id="ua-t" class="cs-in" maxlength="' + MAX + '" autocomplete="off" value="' + esc(st.title || '') + '">' +
      '<label class="cs-l" for="ua-a">Artist</label><input id="ua-a" class="cs-in" maxlength="' + MAX + '" autocomplete="off" value="' + esc(st.artist || '') + '">' +
      '<div class="cs-msg" id="ua-m" role="status">' + (m ? esc(m) : '') + '</div>' +
      '<button class="btn-primary cs-go" id="ua-next" type="button">Continue</button>';
    var t = $('ua-t'), a = $('ua-a');
    [t, a].forEach(function (el) { el.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); next(); } }); });
    $('ua-next').addEventListener('click', next);
    setTimeout(function () { (st.title ? a : t).focus(); }, 60);
  }
  function busy(on, label) { var b = $('ua-next'); if (b) { b.disabled = on; b.textContent = on ? label : 'Continue'; } }

  /* The catalogue already has it? Then that is the record: open it instead of making a copy. */
  async function inCatalogue(title, artist) {
    try {
      var d = await spotifyFetch('/search?' + new URLSearchParams({ q: artist + ' ' + title, type: 'album' }).toString(), { priority: true });
      var ft = fold(title), fa = fold(artist);
      var hit = ((d.albums && d.albums.items) || []).filter(function (al) {
        var who = (al.artists && al.artists[0] && al.artists[0].name) || '';
        return fold(al.name) === ft && fold(who) === fa;
      })[0];
      return hit ? { id: String(hit.id), name: hit.name, artist: hit.artists[0].name, artistId: String(hit.artists[0].id || ''),
        art: window.pickImage ? pickImage(hit.images, 300) : '', year: String(hit.release_date || '').slice(0, 4) } : null;
    } catch (e) { return null; }
  }

  async function next() {
    var title = clean($('ua-t').value), artist = clean($('ua-a').value);
    st.title = title; st.artist = artist;
    if (!title || !artist) return msg('Enter both an album title and an artist.');
    if (window.hasSlur && (hasSlur(title) || hasSlur(artist))) return msg('That cannot be added.');
    if (!(window.Cloud && Cloud.isOn && Cloud.isOn())) { close(); if (window.Cloud && Cloud.openAuth) Cloud.openAuth(); return; }
    busy(true, 'Checking the catalogue…');
    var cat = await inCatalogue(title, artist);
    if (!modal.classList.contains('open')) return;
    if (cat) return stepExists(cat);
    busy(true, 'Looking for the artist…');
    var r = window.CustomSong ? await CustomSong.resolveArtist(artist) : { kind: 'unknown' };
    if (!modal.classList.contains('open')) return;
    if (r.kind === 'auto') return create(r.artist);
    if (r.kind === 'choose') return stepChoose(r.options);
    create({ id: '', name: artist });
  }
  function stepExists(cat) {
    body().innerHTML = '<h3 id="ua-title">It’s already on VINALL</h3>' +
      '<div class="ua-hit"><img src="' + esc(cat.art || '') + '" alt="" onerror="this.style.visibility=\'hidden\'"><div><b>' + esc(cat.name) + '</b><span>' + esc(cat.artist) + (cat.year ? ' · ' + esc(cat.year) : '') + '</span></div></div>' +
      '<p class="cs-sub">This album is in the catalogue, so there’s nothing to add: rate it there.</p>' +
      '<button class="btn-primary cs-go" id="ua-open" type="button">Open the album</button>' +
      '<button class="cs-back" type="button" id="ua-back">Back</button>';
    $('ua-open').addEventListener('click', function () { close(); if (window.openAlbum) openAlbum(cat); });
    $('ua-back').addEventListener('click', function () { stepForm(); });
  }
  function stepChoose(opts) {
    body().innerHTML = '<h3 id="ua-title">Which ' + esc(st.artist) + '?</h3><p class="cs-sub">Pick the artist, or keep it as you typed it.</p>' +
      '<div class="cs-opts">' + opts.map(function (o, i) { return '<button type="button" class="cs-opt" data-i="' + i + '">' + esc(o.name) + '</button>'; }).join('') +
      '<button type="button" class="cs-opt cs-none" data-i="-1">None of these &mdash; keep &ldquo;' + esc(st.artist) + '&rdquo;</button></div>' +
      '<div class="cs-msg" id="ua-m" role="status"></div>' +
      '<button class="cs-back" type="button" id="ua-back">Back</button>';
    body().querySelectorAll('.cs-opt').forEach(function (b) {
      b.addEventListener('click', function () { var i = +b.dataset.i; create(i < 0 ? { id: '', name: st.artist } : opts[i]); });
    });
    $('ua-back').addEventListener('click', function () { stepForm(); });
  }
  var CERR = { submission_limit: 'You can add 5 unreleased albums a day. Try again tomorrow.', album_unavailable: 'That album was removed from VINALL.',
    not_allowed: 'That cannot be added.', invalid_text: 'Use plain text, up to 120 characters each.', sign_in_required: 'Sign in to add an album.' };
  async function create(artist) {
    busy(true, 'Adding…');
    body().querySelectorAll('.cs-opt').forEach(function (b) { b.disabled = true; });
    try {
      var r = await sb().rpc('unreleased_album_create', { p_title: st.title, p_artist: artist.name, p_artist_id: String(artist.id || '') });
      if (r.error) throw r.error;
      var row = Array.isArray(r.data) ? r.data[0] : r.data;
      if (!row || !row.id) throw new Error('no id');
      close();
      if (window.buzz) buzz(row.created ? 'big' : 'soft');
      if (!row.created && window.toast) toast('Already on VINALL: opened the album someone added');
      openAlbum({ id: row.id, name: st.title, artist: artist.name, artistId: String(artist.id || ''), year: String(new Date().getFullYear()) });
      st = {};
    } catch (e) {
      var m = String((e && e.message) || e), t = 'Couldn’t add it. Try again.';
      for (var k in CERR) if (m.indexOf(k) >= 0) t = CERR[k];
      if (window.reportIssue && t.indexOf('Try again.') === 0) reportIssue('ua create failed', { e: m });
      stepForm(t);
    }
  }
  function open(prefill) { build(); st = prefill || {}; stepForm(); modal.classList.add('open'); }

  window.UAlbum = { is: is, meta: meta, tint: tint, load: load, paint: paint, search: search, merge: merge, open: open, art: art };
})();
