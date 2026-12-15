/* FAVOURITES (1.01) — your favourite artist, Top 3 albums, Top 5 songs right
   now and Top 10 songs of all time, edited where they are shown.

   The page (UI2, #view-favourites) holds exactly those four and nothing else.
   Lists and Listened moved to Ratings › Lists; liked songs are Ratings › Liked.

   EDITING IS IN PLACE. Tap an empty slot: the catalogue search (openPicker,
   the same one every picker in the app uses) opens and the pick is saved.
   Tap a filled slot: a sheet offers Replace, Move up/down, Remove (and Open
   for an album). Song rows also drag (makeSortable: grip, or hold 300ms).
   Edit profile no longer carries any of this.

   SAVING. One column per edit (fav_artist, top3, top_songs_now,
   top_songs_all), queued per column so two quick edits land in order. The
   screen changes first; a failed save puts the old value back, says so and
   reports it. Cloud.saveProfile clears the profile session cache (index.html
   profWrapCloud), so the cached entry is put back with the new value: going
   back to You paints at once instead of "Loading your profile…".

   ARTWORK. Stored sleeves can be Deezer urls. In the Apple build those are
   swapped to the blank sleeve and resolved to Apple's own artwork by name
   (Rights.rememberArtwork + apple.js hydrate); nothing here rotates, blurs or
   crops a sleeve. Apple has no artist photos, so the favourite artist is a
   monogram there.

   hidden_lists keeps its meaning: 'now' / 'alltime' hide those two from
   visitors; the eye on each section toggles only its own key and keeps the
   rest of the array (list ids, cols:N, liked) as it was. */
(function () {
  'use strict';
  var COLS = {
    top3: { max: 3, kind: 'album', title: 'Top 3 albums' },
    now: { col: 'top_songs_now', max: 5, kind: 'song', title: 'Top 5 right now' },
    all: { col: 'top_songs_all', max: 10, kind: 'song', title: 'Top 10 of all time' }
  };
  COLS.top3.col = 'top3';
  var HIDE = { now: 'now', all: 'alltime' };

  var P = null;          // the profile being shown (your own)
  var host = null;       // #fav-body while it is ours
  var queues = {};       // col -> promise chain
  var lastDrop = 0;

  function $(id) { return document.getElementById(id); }
  function e(s) { return window.esc ? window.esc(s) : String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function th(u, px) { return u ? (window.thumb ? window.thumb(u, px) : u) : ''; }
  function rights() { return !!(window.Rights && Rights.ON); }
  function me() { return window.Cloud && Cloud.getUser && Cloud.getUser(); }
  function toast(m) { if (window.toast) window.toast(m); }
  function buzz(k) { if (window.buzz) try { window.buzz(k); } catch (x) {} }
  function fold(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ''); }
  function same(a, b) { return !!(a && b && ((a.id && a.id === b.id) || (fold(a.name) && fold(a.name) === fold(b.name) && fold(a.artist) === fold(b.artist)))); }
  function list(k) { var c = COLS[k]; return ((P && P[c.col]) || []).filter(Boolean).slice(0, c.max); }
  function remember(it, kind) { if (rights() && it && Rights.rememberArtwork) try { Rights.rememberArtwork(it, kind); } catch (x) {} }
  /* only what a slot needs; never a clip url or anything signed */
  function slim(it, kind) {
    var o = { id: it.id, name: it.name, artist: it.artist || '', art: it.art || '' };
    if (kind === 'song' && it.album) o.album = it.album;
    if (kind === 'album' && it.year) o.year = it.year;
    if (kind === 'album' && it.artistId) o.artistId = it.artistId;
    return o;
  }

  /* ---- saving -------------------------------------------------------- */
  function keepCache(patch) {
    var u = me(); if (!u) return;
    try {
      var pc = window.__favPc;
      if (pc && pc.prof) {
        Object.keys(patch).forEach(function (k) { pc.prof[k] = patch[k]; });
        if (window._profCache) window._profCache[u.id] = pc;
        if (window.profStore) profStore({ u: u.id, prof: pc.prof, jobs: pc.jobs });
      }
    } catch (x) {}
  }
  function grabCache() { var u = me(); try { window.__favPc = (u && window._profCache && window._profCache[u.id]) || window.__favPc || null; } catch (x) {} }
  function save(col, value, before) {
    var patch = {}; patch[col] = value;
    grabCache();
    var q = (queues[col] || Promise.resolve()).then(function () {
      return Cloud.saveProfile(patch).then(function (res) {
        if (res && res.error) {
          if (P) P[col] = before;
          var undo = {}; undo[col] = before; keepCache(undo);
          toast('Could not save that. Nothing changed.');
          if (window.reportIssue) try { reportIssue('favourites save failed', { col: col, e: String(res.error) }); } catch (x) {}
          changed();
          return false;
        }
        keepCache(patch);
        return true;
      });
    });
    queues[col] = q.catch(function () {});
    return q;
  }
  function setCol(k, arr) {
    var c = COLS[k], before = (P[c.col] || []).slice();
    P[c.col] = arr.slice(0, c.max);
    changed();
    return save(c.col, P[c.col].slice(), before);
  }
  /* After an edit: this page repaints itself; anywhere else that shows the
     profile (the classic profile) redraws from the cache put back above. */
  function changed() {
    if (host && host.isConnected && host.offsetParent !== null) paint();
    else if (window.currentMode === 'profile' && window.renderProfile) renderProfile();
  }

  /* Load your profile when a slot is used from somewhere that has not drawn
     this page (the classic profile, addSongToTop). */
  function ensure() {
    var u = me();
    if (!u) { if (window.Cloud && Cloud.openAuth) Cloud.openAuth(); return Promise.resolve(false); }
    if (P && P.id === u.id) return Promise.resolve(true);
    grabCache();
    var pc = window.__favPc;
    if (pc && pc.prof && pc.prof.id === u.id) { P = pc.prof; return Promise.resolve(true); }
    return Cloud.fetchProfile(u.id).then(function (p) { P = p || { id: u.id }; return true; });
  }

  /* ---- actions ------------------------------------------------------- */
  function pick(k, i) {
    var c = COLS[k];
    if (!window.openPicker) return;
    openPicker(c.kind, function (item) {
      if (!item) return;
      var arr = list(k), dupe = -1;
      arr.forEach(function (x, j) { if (j !== i && same(x, item)) dupe = j; });
      if (dupe >= 0) { toast('Already your #' + (dupe + 1)); return; }
      var it = slim(item, c.kind);
      if (i == null || i >= arr.length) arr.push(it); else arr[i] = it;
      buzz('select');
      setCol(k, arr);
    });
  }
  function move(k, i, d) {
    var arr = list(k), j = i + d;
    if (j < 0 || j >= arr.length) return;
    var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    buzz('tap');
    setCol(k, arr);
  }
  function remove(k, i) { var arr = list(k); arr.splice(i, 1); buzz('tap'); setCol(k, arr); }

  function pickArtist() {
    if (!window.openPicker) return;
    openPicker('artist', function (item) {
      if (!item) return;
      var before = P.fav_artist || null;
      var fa = { id: item.id, name: item.name, image: item.art || '' };
      P.fav_artist = fa; changed(); buzz('select');
      /* the row icon is small: the full-size photo is fetched for the record (not used in the Apple build) */
      var hi = (!rights() && window.fetchArtistImage) ? Promise.resolve(fetchArtistImage(item.id, item.name)).catch(function () { return ''; }) : Promise.resolve('');
      hi.then(function (u) { if (u) { fa.image = u; if (P.fav_artist === fa) changed(); } return save('fav_artist', fa, before); })
        .then(function (ok) { if (ok && window.currentMode === 'home' && window.renderArtistHero) renderArtistHero(); });
    });
  }
  function clearArtist() { var before = P.fav_artist || null; P.fav_artist = null; changed(); save('fav_artist', null, before); }

  function toggleHidden(k) {
    var key = HIDE[k], raw = Array.isArray(P.hidden_lists) ? P.hidden_lists.slice() : [], before = raw.slice();
    var at = raw.indexOf(key);
    if (at >= 0) raw.splice(at, 1); else raw.push(key);
    P.hidden_lists = raw; changed(); buzz('tap');
    save('hidden_lists', raw, before).then(function (ok) { if (ok) toast(at >= 0 ? 'Shown on your profile' : 'Hidden from your profile'); });
  }

  /* ---- the slot sheet ------------------------------------------------ */
  function sheet(k, i) {
    var m = $('fav-sheet');
    if (!m) {
      m = document.createElement('div'); m.className = 'modal fv-modal'; m.id = 'fav-sheet';
      m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true');
      m.innerHTML = '<div class="modal-panel fv-sh"></div>';
      document.body.appendChild(m);
      m.addEventListener('click', function (ev) {
        if (ev.target === m) { close(); return; }
        var b = ev.target.closest('[data-fa]'); if (!b) return;
        var a = b.dataset.fa, kk = m.dataset.k, ii = +m.dataset.i;
        close();
        /* the picker opens after this sheet has gone, so Back closes one at a time */
        setTimeout(function () {
          if (a === 'replace') { if (kk === 'artist') pickArtist(); else pick(kk, ii); }
          else if (a === 'up') move(kk, ii, -1);
          else if (a === 'down') move(kk, ii, 1);
          else if (a === 'remove') { if (kk === 'artist') clearArtist(); else remove(kk, ii); }
          else if (a === 'open') { var t = list(kk)[ii]; if (t && window.openAlbum) openAlbum(t); }
        }, 60);
      });
      m.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') { ev.stopPropagation(); close(); } });
    }
    var it, sub, art, n = 0, round = false;
    if (k === 'artist') { it = P.fav_artist; sub = 'Favourite artist'; art = !rights() && it.image; round = true; }
    else { n = list(k).length; it = list(k)[i]; sub = it.artist || ''; art = it.art; remember(it, COLS[k].kind); }
    var noun = k === 'top3' ? 'album' : k === 'artist' ? 'artist' : 'song';
    var acts = [['replace', 'Replace ' + noun]];
    if (k !== 'artist' && i > 0) acts.push(['up', 'Move up to #' + i]);
    if (k !== 'artist' && i < n - 1) acts.push(['down', 'Move down to #' + (i + 2)]);
    if (k === 'top3' && it.id) acts.push(['open', 'Open album']);
    acts.push(['remove', 'Remove']);
    m.dataset.k = k; m.dataset.i = i == null ? '' : i;
    m.querySelector('.fv-sh').innerHTML =
      '<div class="fv-sh-top">' +
        (round ? mono(it, 'fv-sh-art fv-sh-round') : '<span class="fv-sh-art">' + (art ? '<img src="' + e(th(art, 160)) + '" alt="">' : '') + '</span>') +
        '<span class="fv-sh-t"><b>' + e(it.name) + '</b><small>' + (k === 'artist' ? '' : '#' + (i + 1) + ' · ') + e(sub) + '</small></span>' +
      '</div>' +
      '<div class="fv-sh-acts">' + acts.map(function (a) {
        return '<button type="button" class="fv-sh-b' + (a[0] === 'remove' ? ' fv-sh-red' : '') + '" data-fa="' + a[0] + '">' + a[1] + '</button>';
      }).join('') + '</div>' +
      '<button type="button" class="fv-sh-cancel" data-fx>Cancel</button>';
    m.querySelector('[data-fx]').onclick = close;
    m.classList.add('open');
    setTimeout(function () { var f = m.querySelector('.fv-sh-b'); if (f) try { f.focus({ preventScroll: true }); } catch (x) {} }, 60);
    function close() { m.classList.remove('open'); }
  }

  /* ---- drawing ------------------------------------------------------- */
  function mono(a, cls) {
    var name = (a && a.name) || '';
    var ini = name.replace(/^the\s+/i, '').trim().charAt(0).toUpperCase() || '♪';
    var tone = window.Avatar && Avatar.tone ? Avatar.tone(fold(name) || 'x') : null;
    var st = tone ? ' style="--fv-t1:' + e(tone[0]) + ';--fv-t2:' + e(tone[1]) + '"' : '';
    var img = !rights() && a && a.image ? '<img src="' + e(a.image) + '" alt="" decoding="async" onerror="this.remove()">' : '';
    return '<span class="' + cls + ' fv-mono"' + st + '><i>' + e(ini) + '</i>' + img + '</span>';
  }
  function eye(k) {
    var hidden = Array.isArray(P.hidden_lists) && P.hidden_lists.indexOf(HIDE[k]) >= 0;
    return '<button type="button" class="fv-eye' + (hidden ? ' on' : '') + '" data-fv-eye="' + k + '" aria-pressed="' + hidden + '" aria-label="' + (hidden ? 'Hidden from your profile. Show it' : 'Hide from your profile') + '">' +
      (hidden ? 'Hidden' : '') +
      '<svg viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M1.8 10S5 4.2 10 4.2 18.2 10 18.2 10 15 15.8 10 15.8 1.8 10 1.8 10z"/><circle cx="10" cy="10" r="2.6"/>' + (hidden ? '<path d="M3 17L17 3"/>' : '') + '</svg></button>';
  }
  function head(k, extra) {
    var c = COLS[k], n = list(k).length;
    return '<div class="fv-h"><h2>' + c.title + '</h2><span class="fv-n">' + n + '/' + c.max + '</span>' + (extra || '') + '</div>';
  }
  function artistHtml() {
    var a = P.fav_artist;
    if (!a || !a.name) {
      return '<button type="button" class="fv-artist fv-empty" data-fv="artist" id="fav-artist-pick">' +
        '<span class="fv-a-pic fv-a-add"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></span>' +
        '<span class="fv-a-t"><small>Favourite artist</small><b>Choose your artist</b></span></button>';
    }
    return '<button type="button" class="fv-artist" data-fv="artist" id="fav-artist-line" aria-label="Favourite artist: ' + e(a.name) + '. Change">' +
      '<span class="fv-a-t"><small>Favourite artist</small><b>' + e(a.name) + '</b></span>' +
      '<span class="fv-a-edit" id="fav-artist-edit">Change</span></button>';
  }
  function top3Html() {
    var arr = list('top3');
    return '<section class="fv-sec fv-top3">' + head('top3') + '<div class="fv-3">' + [0, 1, 2].map(function (i) {
      var t = arr[i];
      if (!t) {
        var first = i === arr.length;
        return '<button type="button" class="fv-al fv-slot-e' + (first ? '' : ' fv-dim') + '" data-fv="top3" data-i="' + arr.length + '" aria-label="Add album #' + (i + 1) + '">' +
          '<span class="fv-cov"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></span>' +
          '<span class="fv-cap"><i>' + (i + 1) + '</i><b>' + (first ? 'Add album' : ' ') + '</b></span></button>';
      }
      remember(t, 'album');
      return '<button type="button" class="fv-al" data-fv="top3" data-i="' + i + '" aria-label="#' + (i + 1) + ' ' + e(t.name) + ' by ' + e(t.artist) + '">' +
        '<span class="fv-cov">' + (t.art ? '<img src="' + e(th(t.art, 320)) + '" alt="" decoding="async" onerror="this.style.visibility=\'hidden\'">' : '') + '</span>' +
        '<span class="fv-cap"><i>' + (i + 1) + '</i><b>' + e(t.name) + '</b><small>' + e(t.artist) + '</small></span></button>';
    }).join('') + '</div></section>';
  }
  function songsHtml(k) {
    var c = COLS[k], arr = list(k), compact = k === 'all';
    var rows = arr.map(function (s, i) {
      remember(s, 'song');
      return '<div class="fv-row sort-row" role="button" tabindex="0" data-fv="' + k + '" data-i="' + i + '" aria-label="#' + (i + 1) + ' ' + e(s.name) + ' by ' + e(s.artist) + '">' +
        '<span class="fv-rk">' + (i + 1) + '</span>' +
        '<span class="fv-sl">' + (s.art ? '<img src="' + e(th(s.art, 160)) + '" alt="" decoding="async" onerror="this.style.visibility=\'hidden\'">' : '') + '</span>' +
        '<span class="fv-tt"><b>' + e(s.name) + '</b><small>' + e(s.artist || '') + '</small></span>' +
        (arr.length > 1 ? '<span class="drag-grip fv-grip" aria-hidden="true"></span>' : '') + '</div>';
    }).join('');
    if (arr.length < c.max) {
      rows += '<button type="button" class="fv-row fv-add" data-fv="' + k + '" data-i="' + arr.length + '">' +
        '<span class="fv-rk">' + (arr.length + 1) + '</span><span class="fv-sl fv-sl-add"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></span>' +
        '<span class="fv-tt"><b>' + (arr.length ? 'Add a song' : (k === 'now' ? 'What are you playing most?' : 'Start your all-time ten')) + '</b><small>Search any song</small></span></button>';
    }
    return '<section class="fv-sec fv-songs' + (compact ? ' fv-compact' : '') + '" data-k="' + k + '">' + head(k, eye(k)) +
      '<div class="fv-list" id="fv-list-' + k + '">' + rows + '</div></section>';
  }

  function paint() {
    if (!host || !P) return;
    host.innerHTML = '<div class="fv' + (rights() ? ' fv-apple' : '') + '">' +
      artistHtml() + top3Html() + songsHtml('now') + songsHtml('all') +
      '<p class="fv-hint">Tap any slot to change it. Drag songs to reorder.</p></div>';
    ['now', 'all'].forEach(function (k) {
      var l = $('fv-list-' + k); if (!l || !window.makeSortable) return;
      makeSortable(l, { rowSel: '.fv-row.sort-row', onDrop: function (f, t) {
        lastDrop = Date.now();
        if (f === t || f < 0 || t < 0) { paint(); return; }
        var arr = list(k), it = arr.splice(f, 1)[0]; arr.splice(t, 0, it);
        setCol(k, arr);
      } });
    });
  }

  function onClick(ev) {
    /* the click a drag's release can fire on its own row is not a tap */
    if (Date.now() - lastDrop < 450 && ev.target.closest('.fv-row')) return;
    var eb = ev.target.closest('[data-fv-eye]');
    if (eb) { toggleHidden(eb.dataset.fvEye); return; }
    var b = ev.target.closest('[data-fv]'); if (!b || !host.contains(b)) return;
    var k = b.dataset.fv, i = b.dataset.i === undefined ? null : +b.dataset.i;
    buzz('select');
    if (k === 'artist') { if (P.fav_artist && P.fav_artist.name) sheet('artist', null); else pickArtist(); return; }
    if (i != null && list(k)[i]) sheet(k, i); else pick(k, list(k).length);
  }

  /* drawProfile (index.html) hands over the profile and the host */
  function render(h, prof) {
    P = prof; host = h; grabCache();
    if (!h._fvWired) {
      h._fvWired = true;
      h.addEventListener('click', onClick);
      h.addEventListener('keydown', function (ev) { if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches('.fv-row[role="button"]')) { ev.preventDefault(); ev.target.click(); } });
    }
    paint();
  }

  /* From anywhere else (the classic profile's slots): same actions. */
  function edit(k, i) {
    ensure().then(function (ok) {
      if (!ok) return;
      if (k === 'artist') return pickArtist();
      if (i != null && list(k)[i]) sheet(k, i); else pick(k, list(k).length);
    });
  }
  /* addSongToTop and anything else that changed the profile behind our back */
  function adopt(prof) { if (prof && P && prof.id === P.id) { P = prof; if (host && host.isConnected && host.offsetParent !== null) paint(); } }

  /* Replay 1.0.2: add one item to a list from outside the page (signed in, real profile).
     Resolves true when saved, 'dupe' when already there, 'full' at the cap, false otherwise. */
  function addTo(k, item) {
    var c = COLS[k]; if (!c || !item) return Promise.resolve(false);
    return ensure().then(function (ok) {
      if (!ok) return false;
      var arr = list(k);
      if (arr.some(function (x) { return same(x, item); })) return 'dupe';
      if (arr.length >= c.max) return 'full';
      arr.push(slim(item, c.kind));
      return setCol(k, arr).then(function (r) { return r === false ? false : true; });
    }).catch(function () { return false; });
  }
  /* Calendar 1.0.2: put a song at a chosen place (0-based). Insert-and-shift: a song
     already in the list moves; in a full list the last one drops out. place() is pure so
     the calendar's preview and the save are the same sum. */
  function place(arr, item, pos, max) {
    var a = (arr || []).filter(function (x) { return !same(x, item); });
    a.splice(Math.max(0, Math.min(pos, a.length)), 0, item);
    return { arr: a.slice(0, max), out: a[max] || null };
  }
  function placeAt(k, item, pos) {
    var c = COLS[k]; if (!c || !item) return Promise.resolve(false);
    return ensure().then(function (ok) {
      if (!ok) return false;
      var r = place(list(k), slim(item, c.kind), pos, c.max);
      return setCol(k, r.arr).then(function (saved) { return saved === false ? false : r; });
    }).catch(function () { return false; });
  }
  function get(k) { return ensure().then(function (ok) { return ok ? list(k) : null; }).catch(function () { return null; }); }
  window.Fav = { addTo: addTo, place: place, placeAt: placeAt, get: get, render: render, edit: edit, pickArtist: function () { ensure().then(function (ok) { if (ok) pickArtist(); }); }, adopt: adopt, same: same };
})();
