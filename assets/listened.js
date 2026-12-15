/* "Listened to" an album without scoring it.
   listened = rated OR a row in album_listens. Rating writes no row, so the
   total cannot double and Undo only applies to unrated records.
   The table is the truth when signed in; crate_listened_v1 is a cache (the
   crate_ prefix means an account switch wipes it). Matching is by id or by
   folded name+artist (trap 4). Migration: 20261203120000_album_listens.sql. */
(function () {
  var KEY = 'crate_listened_v1', rows = null, loaded = false, off = false;

  function fold(x) {
    return String(x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
      .replace(/\([^)]*\)/g, ' ').replace(/[^a-z0-9]+/g, '');
  }
  function nk(name, artist) { return fold(name) + '|' + fold(artist); }
  function read() {
    if (rows) return rows;
    try { rows = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { rows = {}; }
    return rows;
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(rows)); } catch (e) {} }
  function db() { return (window.Cloud && Cloud.client) ? Cloud.client() : null; }
  function uid() { try { return Cloud.getUser() ? Cloud.getUser().id : null; } catch (e) { return null; } }
  function ping() { try { document.dispatchEvent(new CustomEvent('vinall:listened')); } catch (e) {} }
  function rated() {
    var all = window.loadAlbums ? loadAlbums() : {}, out = [];
    Object.keys(all).forEach(function (k) {
      var a = all[k];
      if (a && typeof a.score === 'number') out.push({ id: a.id || k, name: a.name, artist: a.artist, art: a.art, score: a.score });
    });
    return out;
  }

  /* Every record you have listened to, rated or not, one entry each. */
  function list() {
    var seen = {}, out = [];
    rated().forEach(function (r) { seen[r.id] = seen[nk(r.name, r.artist)] = 1; out.push(r); });
    var r = read();
    Object.keys(r).forEach(function (id) {
      var x = r[id];
      if (seen[id] || seen[nk(x.name, x.artist)]) return;
      out.push({ id: id, name: x.name, artist: x.artist, art: x.art, at: x.at });
    });
    return out;
  }
  function isRated(id, name, artist) {
    var all = window.loadAlbums ? loadAlbums() : {};
    if (all[id] && typeof all[id].score === 'number') return true;
    var k = nk(name, artist);
    return rated().some(function (a) { return nk(a.name, a.artist) === k; });
  }
  function has(id, name, artist) {
    if (isRated(id, name, artist)) return true;
    var r = read();
    if (r[id]) return true;
    var k = nk(name, artist);
    return Object.keys(r).some(function (i) { return nk(r[i].name, r[i].artist) === k; });
  }
  function keyFor(id, name, artist) {
    var r = read();
    if (r[id]) return id;
    var k = nk(name, artist);
    return Object.keys(r).filter(function (i) { return nk(r[i].name, r[i].artist) === k; })[0] || null;
  }

  /* The server keeps catalogue sleeves only (art <= 500 chars): an unreleased album's gradient
     (a data: URI, assets/customsong.js) is derived from its id again on the way back. */
  function srvArt(u) { return u && !/^data:/.test(u) && String(u).length <= 500 ? u : null; }
  function mark(a) {
    if (!a || !a.id || has(a.id, a.name, a.artist)) return;
    read()[a.id] = { name: a.name || 'Unknown', artist: a.artist || '', art: a.art || null, at: Date.now() };
    save(); ping();
    var c = db(), u = uid();
    if (c && u) c.from('album_listens').upsert({ user_id: u, album_id: String(a.id), name: a.name || 'Unknown', artist: a.artist || '', art: srvArt(a.art) },
      { onConflict: 'user_id,album_id', ignoreDuplicates: true }).then(function (res) {
      if (res && res.error) fail(res.error);
    }, fail);
  }
  function unmark(a) {
    var id = a && keyFor(a.id, a.name, a.artist);
    if (!id) return;
    delete read()[id]; save(); ping();
    var c = db(), u = uid();
    if (c && u) c.from('album_listens').delete().eq('user_id', u).eq('album_id', String(id)).then(function (res) {
      if (res && res.error) fail(res.error);
    }, fail);
  }
  var told = false;
  function fail(err) {
    // Migration not applied yet: stay local, say so once.
    off = true;
    if (!told && window.reportIssue) { told = true; try { reportIssue('album_listens: ' + (err && err.message || err)); } catch (e) {} }
  }

  /* Pull the server copy and push anything marked while signed out. */
  async function hydrate() {
    var c = db(), u = uid();
    if (!c || !u || off) return;
    try {
      var res = await c.from('album_listens').select('album_id,name,artist,art,created_at').eq('user_id', u).limit(5000);
      if (res.error) return fail(res.error);
      var local = read(), srv = {}, push = [];
      res.data.forEach(function (x) { srv[x.album_id] = { name: x.name, artist: x.artist, art: x.art || (/^ua-/.test(x.album_id) && window.CustomSong ? CustomSong.art(x.album_id) : null), at: Date.parse(x.created_at) || 0 }; });
      Object.keys(local).forEach(function (id) {
        if (!srv[id]) push.push({ user_id: u, album_id: String(id), name: local[id].name, artist: local[id].artist, art: srvArt(local[id].art) });
      });
      rows = srv; save(); loaded = true;
      if (push.length) {
        var up = await c.from('album_listens').upsert(push, { onConflict: 'user_id,album_id', ignoreDuplicates: true });
        if (!up.error) push.forEach(function (p) { rows[p.album_id] = local[p.album_id]; }), save();
      }
      ping();
    } catch (e) { fail(e); }
  }
  async function fetchFor(userId) {
    var c = db();
    if (!c) return [];
    var res = await c.from('album_listens').select('album_id,name,artist,art,created_at').eq('user_id', userId)
      .order('created_at', { ascending: false }).limit(5000);
    return res.error ? [] : res.data.map(function (x) { return { id: x.album_id, name: x.name, artist: x.artist, art: x.art }; });
  }

  /* ---- album page button, next to Rate ---- */
  function paintButton() {
    var rb = document.getElementById('rate-album-btn');
    if (!rb || !window.currentAlbum && typeof currentAlbum === 'undefined') return;
    var a = (typeof currentAlbum !== 'undefined') ? currentAlbum : null;
    var b = document.getElementById('listened-btn');
    if (!b) {
      b = document.createElement('button');
      b.id = 'listened-btn'; b.type = 'button'; b.className = 'btn-mini ls-btn';
      rb.insertAdjacentElement('afterend', b);
      b.addEventListener('click', function () {
        var cur = (typeof currentAlbum !== 'undefined') ? currentAlbum : null;
        if (!cur || isRated(cur.id, cur.name, cur.artist)) return;
        if (has(cur.id, cur.name, cur.artist)) unmark(cur); else { mark(cur); if (window.buzz) buzz('good'); }
        paintButton();
        b.classList.remove('ls-pop'); void b.offsetWidth; b.classList.add('ls-pop');
      });
    }
    if (!a) { b.hidden = true; return; }
    b.hidden = false;
    var r = isRated(a.id, a.name, a.artist), l = r || has(a.id, a.name, a.artist);
    b.classList.toggle('is-on', l);
    b.disabled = r;
    b.setAttribute('aria-pressed', l ? 'true' : 'false');
    b.title = r ? 'Rated albums count as listened' : (l ? 'Tap to undo' : 'Mark as listened without rating');
    b.innerHTML = '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>' +
      (l ? 'Listened' : 'Mark listened');
  }

  /* ---- profile: total + browsable grid, scores only where they exist ---- */
  function gridHtml(items) {
    var e = window.esc || function (s) { return String(s); }, t = window.thumb || function (s) { return s; };
    return items.map(function (a) {
      return '<div class="card ls-card" data-lid="' + e(a.id) + '"' + (typeof a.score === 'number' ? ' style="--score:' + albumColor(a.score) + ';"' : '') + '>' +
        '<div class="art-wrap"><img class="art" src="' + t(e(a.art || ''), 320) + '" alt="" decoding="async" onerror="this.style.visibility=\'hidden\'">' +
        (typeof a.score === 'number' ? '<div class="art-score">' + a.score + '<span>/100</span></div>' : '<div class="ls-tick" aria-hidden="true"></div>') +
        '</div><div class="card-body"><div class="card-name">' + e(a.name) + '</div><div class="card-artist">' + e(a.artist) + '</div></div></div>';
    }).join('');
  }
  async function paintProfile(host, prof, isOwner, ratedList) {
    var stat = host.querySelector('#prof-listened-stat b'), box = host.querySelector('#prof-listened');
    var items;
    if (isOwner) items = list();
    else {
      var seen = {}, extra = await fetchFor(prof.id);
      items = (ratedList || []).slice();
      items.forEach(function (r) { seen[r.id] = seen[nk(r.name, r.artist)] = 1; });
      extra.forEach(function (x) { if (!seen[x.id] && !seen[nk(x.name, x.artist)]) items.push(x); });
    }
    if (stat) stat.textContent = items.length;
    if (!box) return;
    if (!items.length) { box.hidden = true; return; }
    // Rated first (highest first), then unrated newest first.
    items.sort(function (a, b) {
      var ra = typeof a.score === 'number', rb = typeof b.score === 'number';
      return ra && rb ? b.score - a.score : ra ? -1 : rb ? 1 : 0;
    });
    box.hidden = false;
    box.querySelector('.ls-grid').innerHTML = gridHtml(items);
    box.querySelector('.ls-count').textContent = items.length;
    var byId = {}; items.forEach(function (i) { byId[i.id] = i; });
    box.querySelector('.ls-grid').onclick = function (ev) {
      var c = ev.target.closest('.ls-card'); if (!c) return;
      var a = byId[c.dataset.lid];
      if (a && window.openAlbum) openAlbum({ id: a.id, name: a.name, artist: a.artist, art: a.art });
    };
  }
  function profileHtml() {
    return '<div id="prof-listened" hidden><div class="prof-section-title">Listened to <span class="ls-count"></span></div>' +
      '<div class="grid ls-grid"></div></div>';
  }

  window.Listened = { has: has, isRated: isRated, list: list, mark: mark, unmark: unmark, hydrate: hydrate,
    paintButton: paintButton, paintProfile: paintProfile, profileHtml: profileHtml,
    count: function () { return list().length; } };

  document.addEventListener('vinall:listened', function () { paintButton(); });
  window.addEventListener('vinall:wallet', function () { if (!loaded) hydrate(); });
  // DOM-ready, not 'load': a sleeve that never answers holds 'load' back (1.0.2 final).
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(hydrate, 1500); });
  else setTimeout(hydrate, 1500);
})();
