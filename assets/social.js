/* VINALL Social 1.0.2: one way to get anywhere, and music between friends.
 *
 *   window.Go      the central router. Go.album / song / artist / user / notif.
 *                  Every tappable entity in the app should land here, so a
 *                  destination is decided once and Back always works (each
 *                  push carries its identity in the URL or history state).
 *   window.Social  the send sheet (Recommend / Ask to rate), the inbox that
 *                  renders inside the existing notifications panel, the
 *                  friend actions on a profile, the album page's context strip
 *                  ("Sam wants your verdict"), and the artist page.
 *
 * Rules this file keeps (CLAUDE.md):
 *   - Friends = mutual follows: the rule the ratings "friends" policy uses.
 *   - No free text between people (DMs were removed for child safety): the
 *     optional note is one of NOTES, mirrored in social_send and api/push.js.
 *   - No artwork from a notification payload: sleeves come from the local
 *     crate or the catalogue layer (Rights in the app), never stored rows.
 *   - Sound: none. The five owner sounds have fixed jobs; feedback here is
 *     haptic and visual only.
 *   - Social is free. Nothing here reads Entitlements.
 *   - Games are exempt from the global tap router (tapping is gameplay).
 */
(function () {
  'use strict';
  var APP_STORE = 'https://apps.apple.com/gb/app/vinall-rate-albums-songs/id6829937937';

  var NOTES = {
    love: 'You’ll love this', you: 'Made me think of you', loud: 'Play it loud',
    trust: 'Trust me on this one', night: 'One for late at night', verdict: 'I need your verdict'
  };
  var RECO_NOTES = ['love', 'you', 'loud', 'trust', 'night'];

  function $(id) { return document.getElementById(id); }
  function sb() { return window.Cloud && Cloud.client ? Cloud.client() : null; }
  function me() { return window.Cloud && Cloud.getUser ? Cloud.getUser() : null; }
  function on() { return !!(window.Cloud && Cloud.isOn && Cloud.isOn()); }
  function E(s) { return window.esc ? esc(s) : String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function buzz(k) { try { if (window.buzz) window.buzz(k); } catch (e) {} }
  function report(m, x) { try { if (window.reportIssue) reportIssue(m, x); } catch (e) {} }
  function reduced() { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } }
  function ago(iso) { try { return window.timeAgo ? timeAgo(new Date(iso).getTime()) : ''; } catch (e) { return ''; } }
  function av(p) { return window.avatarSrc ? avatarSrc(p) : (p && p.avatar_url) || ''; }
  // The server's suggestion_key(): accents FOLD (never strip), then a-z0-9 only.
  function fold(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ''); }
  function itemKey(it) { return fold(it && it.name) + '|' + fold(it && it.artist); }
  function sameItem(a, b) {
    if (!a || !b) return false;
    if ((a.kind || 'album') !== (b.kind || 'album')) return false;
    if (a.id && b.id && String(a.id) === String(b.id)) return true;
    return itemKey(a) === itemKey(b);
  }
  function scoreOf(it) {
    try {
      if ((it.kind || 'album') === 'album') {
        var r = window.findAlbumRec ? findAlbumRec(loadAlbums(), { id: it.id, name: it.name, artist: it.artist }) : null;
        return r && r.score != null ? r.score : null;
      }
      var songs = window.loadSongs ? loadSongs() : {};
      var hit = null;
      Object.keys(songs).some(function (k) { var s = songs[k]; if (String(s.id) === String(it.id) || (fold(s.name) === fold(it.name) && fold(s.artist).indexOf(fold(it.artist).slice(0, 6)) === 0)) { hit = s; return true; } return false; });
      return hit && hit.score ? hit.score : null;
    } catch (e) { return null; }
  }
  // currentAlbum is a top-level `let` in index.html: shared by name, not on window.
  function curAlbum() { try { return typeof currentAlbum !== 'undefined' ? currentAlbum : null; } catch (e) { return null; } }
  function outOf(it) { return (it && it.kind === 'song') ? 10 : 100; }
  function color(it, v) { try { return it.kind === 'song' ? (window.songColor ? songColor(v) : '') : (window.albumColor ? albumColor(v) : ''); } catch (e) { return ''; } }

  /* ---- toast ----------------------------------------------------------- */
  var toastT = 0;
  function toast(msg, opts) {
    var t = $('sx-toast');
    if (!t) { t = document.createElement('div'); t.id = 'sx-toast'; t.className = 'sx-toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
    t.innerHTML = (opts && opts.ok ? '<span class="sx-tick" aria-hidden="true"></span>' : '') + '<span>' + E(msg) + '</span>';
    t.classList.remove('on'); void t.offsetWidth; t.classList.add('on');
    clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove('on'); }, 2400);
  }

  /* ================================================================ Go */
  function closeLayers() {
    try { if (window.closeNotifPanel) closeNotifPanel(); } catch (e) {}
    document.querySelectorAll('.modal.open, .activity.open').forEach(function (l) { l.classList.remove('open'); });
    var sx = document.querySelector('.sx-sheet.open'); if (sx) closeSheet();
  }
  var lastGo = { k: '', t: 0 };
  // Two handlers answering one tap (an old per-row listener and the delegated
  // one) must not push the same page twice.
  function once(k) { var now = Date.now(); if (lastGo.k === k && now - lastGo.t < 700) return false; lastGo = { k: k, t: now }; return true; }

  var Go = {
    album: function (m, ctx) {
      if (!m || !(m.id || m.name)) return;
      if (!once('a:' + (m.id || itemKey(m)))) return;
      closeLayers();
      pendingCtx = ctx || null;
      var meta = { id: m.id || m.album_id, name: m.name, artist: m.artist, artistId: m.artistId || '', art: m.art || '', year: m.year || '', genre: m.genre || '' };
      if (!meta.art) { var rec = null; try { rec = window.findAlbumRec ? findAlbumRec(loadAlbums(), meta) : null; } catch (e) {} if (rec) { meta.art = rec.art || ''; meta.id = meta.id || rec.id; } }
      if (!meta.id) return resolveAlbum(meta).then(function (r) { if (r) window.openAlbum(r); else toast('Couldn’t find that record just now'); });
      window.openAlbum(meta);
    },
    // No song page: a song lives on its album, scrolled to and lit.
    song: function (s, ctx) {
      if (!s || !s.name) return;
      if (!once('s:' + (s.id || itemKey(s)))) return;
      closeLayers();
      pendingCtx = ctx || null;
      pendingSong = s;
      var open = function (al) {
        if (!al || !al.id) { toast('Couldn’t find that song’s album just now'); pendingSong = null; return; }
        lastGo.k = ''; window.openAlbum(al); watchSong();
      };
      if (s.album_id || s.albumId) {
        var al = { id: s.album_id || s.albumId, name: s.album || s.albumName || '', artist: s.artist || '', art: s.art || '' };
        try { var songs = window.loadSongs ? loadSongs() : {}; var hit = songs[s.id]; if (hit && !al.art) al.art = hit.art || ''; } catch (e) {}
        return open(al);
      }
      resolveSongAlbum(s).then(open);
    },
    artist: function (a) {
      if (!a || !a.name) return;
      if (!once('r:' + (a.id || fold(a.name)))) return;
      closeLayers();
      var q = new URLSearchParams();
      if (a.id) q.set('artist', a.id); else q.set('artist', '~');
      q.set('an', a.name);
      var url = location.pathname + '?' + q.toString();
      if (window.histPush) histPush({ vinall: 1, view: 'artist' }, url); else history.pushState({ vinall: 1, view: 'artist' }, '', url);
      window.setMode('artist', true);
    },
    user: function (uid) {
      if (!uid) return;
      var cur = new URLSearchParams(location.search).get('u');
      if (window.currentMode === 'profile' && cur === uid) { closeLayers(); return; }
      if (!once('u:' + uid)) return;
      closeLayers();
      var m = me();
      if (m && m.id === uid) { if (window.navTab) navTab('profile'); else setMode('profile'); return; }
      window.viewUserProfile(uid);
    },
    people: function (focus) {
      closeLayers();
      // People 1.0.2: Reach is the Invite tab, so 'reach' selects it rather than scrolling.
      peopleTab(focus === 'reach' ? 'invite' : 'find');
      if (window.currentMode !== 'people') window.setMode('people');
      try { window.scrollTo(0, 0); } catch (e) {}
    },
    notif: function (n) {
      if (!n) return;
      var d = n.data || {}, it = d.item || {}, kind = d.kind || it.kind || 'album';
      var item = Object.assign({ kind: kind }, it);
      switch (n.type) {
        case 'follow': return Go.user(n.actor_id);
        case 'suggestion':
          if (kind === 'list') return Go.user(n.actor_id);
          return (kind === 'song' ? Go.song : Go.album)(item, { type: 'reco', from: who(n), note: d.note, ask: d.ask_id, item: item });
        case 'rate_ask': return (kind === 'song' ? Go.song : Go.album)(item, { type: 'ask', from: who(n), ask: d.ask_id, item: item });
        case 'rate_done': return (kind === 'song' ? Go.song : Go.album)(item, { type: 'verdict', from: who(n), score: d.score, ask: d.ask_id, askKind: d.ask_kind, item: item });
        case 'rated_too': case 'review_like':
          if (window.Reviews) try { Reviews.focusOn('*'); } catch (e) {}
          return Go.album(item);
        case 'groove_invite': closeLayers(); window.setMode('grooves'); if (window.renderGrooves) renderGrooves(); return;
        case 'bid_war_challenge': case 'bid_war_turn': case 'bid_war_result':
          closeLayers(); window.setMode('wars'); if (window.renderWars) renderWars(); if (d.war_id && window.openBidWar) openBidWar(d.war_id); return;
        case 'blitz_challenge': case 'blitz_turn': case 'blitz_result': closeLayers(); if (window.navTab) navTab('games'); return;
        // 1.0.2 friend challenges: the Arcade, with that challenge in front.
        case 'arcade_challenge': case 'arcade_turn': case 'arcade_result':
          closeLayers(); if (window.navTab) navTab('games');
          if (window.Challenge) setTimeout(function () { Challenge.inbox(d.game, d.challenge_id); }, 250);
          return;
        // 1.0.2 (Native/Notifications): the board where it happened.
        case 'score_beaten':
          closeLayers(); if (window.navTab) navTab('games');
          if (window.Boards && Boards.open) setTimeout(function () { Boards.open({ game: d.game, mode: d.mode, artist: d.artist_key || '*', artistLabel: d.artist_label || '' }); }, 250);
          return;
        case 'reach_paid': case 'badge': closeLayers(); if (window.navTab) navTab('profile'); return;
        default:
          // report_new, report_update, content_removed: your own account.
          closeLayers(); if (window.navTab) navTab('profile');
      }
    }
  };
  function who(n) { var d = n.data || {}; return { id: n.actor_id, username: d.username || 'Someone', avatar_url: d.avatar_url || '' }; }
  window.Go = Go;

  /* Resolve a record known only by name through the app's own catalogue layer
     (spotifyGet: Deezer on the web, Apple under Rights). */
  async function resolveAlbum(meta) {
    try {
      var d = await spotifyGet('/search?' + new URLSearchParams({ q: (meta.artist || '') + ' ' + (meta.name || ''), type: 'album' }).toString());
      var items = (d && d.albums && d.albums.items) || [];
      var hit = items.find(function (x) { return fold(x.name) === fold(meta.name); }) || items[0];
      if (!hit) return null;
      return { id: hit.id, name: hit.name, artist: (hit.artists && hit.artists[0] && hit.artists[0].name) || meta.artist, artistId: (hit.artists && hit.artists[0] && hit.artists[0].id) || '', art: window.pickImage ? pickImage(hit.images, 500) : '', year: String(hit.release_date || '').slice(0, 4) };
    } catch (e) { return null; }
  }
  async function resolveSongAlbum(s) {
    try {
      var d = await spotifyGet('/search?' + new URLSearchParams({ q: (s.artist || '') + ' ' + s.name, type: 'track' }).toString());
      var items = (d && d.tracks && d.tracks.items) || [];
      var hit = items.find(function (x) { return fold(x.name) === fold(s.name); }) || items[0];
      var al = hit && hit.album;
      if (!al) return null;
      return { id: al.id, name: al.name, artist: (al.artists && al.artists[0] && al.artists[0].name) || s.artist, art: window.pickImage ? pickImage(al.images, 500) : '' };
    } catch (e) { return null; }
  }

  /* Light the song once its row exists (the tracklist loads after the page). */
  var pendingSong = null, songWatch = 0;
  function watchSong() {
    var tries = 0, tok = ++songWatch;
    (function look() {
      if (tok !== songWatch || !pendingSong) return;
      var rows = document.querySelectorAll('#detail-tracks .song-row');
      var hit = null;
      rows.forEach(function (r) { if (hit) return; var n = r.querySelector('.song-name'); if (n && fold(n.textContent) === fold(pendingSong.name)) hit = r; });
      if (!hit && rows.length) rows.forEach(function (r) { if (hit) return; var n = r.querySelector('.song-name'); if (n && fold(n.textContent).indexOf(fold(pendingSong.name)) === 0) hit = r; });
      if (hit) {
        pendingSong = null;
        hit.classList.remove('sx-lit'); void hit.offsetWidth; hit.classList.add('sx-lit');
        try { hit.scrollIntoView({ block: 'center', behavior: reduced() ? 'auto' : 'smooth' }); } catch (e) {}
        return;
      }
      if (++tries < 40) setTimeout(look, 200); else pendingSong = null;
    })();
  }

  /* ---- the one tap router ---------------------------------------------
     Explicit [data-go] first; then the app's existing person markup
     ([data-uid]) and the album page's artist line. Games are exempt. */
  function exempt(el) { return !!el.closest('#view-games .game-stage, .arcade-stage, .ak-stage, [data-go-off]'); }
  // Calendar (assets/cal/cal.js, another session's file): the day page's
  // song title opens the song. Read from the page, so cal.js is untouched.
  document.addEventListener('click', function (e) {
    var h = e.target && e.target.closest && e.target.closest('#cal .cal-pg-day .cal-dt h2, #cal .cal-pg-day .cal-dt > p');
    if (!h) return;
    var dt = h.closest('.cal-dt'), name = (dt.querySelector('h2') || {}).textContent || '';
    var p = dt.querySelector('p'), sp = p && p.querySelector('span');
    var album = sp ? sp.textContent.replace(/^\s*\u00b7\s*/, '').trim() : '';
    var artist = p ? p.textContent.replace(sp ? sp.textContent : '', '').trim() : '';
    if (!name) return;
    e.stopPropagation();
    try { if (window.Cal && Cal.close) Cal.close(); } catch (x) {}
    Go.song({ name: name.trim(), artist: artist, album: album });
  }, true);
  // The feed card opens its album on any tap; its avatar is the person.
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest && e.target.closest('.cf-card .cf-avatar');
    if (!a) return;
    var u = a.closest('.cf-card').querySelector('.cf-username[data-uid]');
    if (u) { e.stopPropagation(); e.preventDefault(); Go.user(u.dataset.uid); }
  }, true);
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    var g = t.closest('[data-go]');
    if (g && !exempt(g)) {
      var k = g.getAttribute('data-go');
      var d = g.dataset;
      if (k === 'user') { if (d.uid) { e.preventDefault(); Go.user(d.uid); } return; }
      if (k === 'artist' && d.name) { e.preventDefault(); Go.artist({ id: d.id || '', name: d.name }); return; }
      if (k === 'album') { e.preventDefault(); Go.album({ id: d.id, name: d.name, artist: d.artist, art: d.art || '' }); return; }
      if (k === 'song') { e.preventDefault(); Go.song({ id: d.id, name: d.name, artist: d.artist, album: d.album || '', album_id: d.albumId || '' }); return; }
    }
    var u = t.closest('[data-uid]');
    if (u && !exempt(u) && !t.closest('button[data-action], [data-report], .sx-sheet')) {
      // Leaderboard rows (boards.js) carried the id and went nowhere.
      if (u.closest('.gb-pod, .gb-row') || u.matches('.gb-pod, .gb-row')) { Go.user(u.dataset.uid); return; }
    }
    var ar = t.closest('#detail-artist');
    if (ar && curAlbum() && curAlbum().artist) { Go.artist({ id: curAlbum().artistId || '', name: curAlbum().artist }); return; }
    var sub = t.closest('#detail-tracks .song-sub');
    if (sub && sub.textContent.trim()) { e.stopPropagation(); Go.artist({ name: sub.textContent.split(',')[0].trim() }); return; }
    var send = t.closest('#detail-tracks [data-sx-send]');
    if (send) { e.stopPropagation(); var row = send.closest('.song-row'); if (row) openSheet(songFromRow(row)); }
  }, false);

  function songFromRow(row) {
    var sl = row.querySelector('.song-slider');
    var name = (row.querySelector('.song-name') || {}).textContent || '';
    var sub = row.querySelector('.song-sub');
    var al = curAlbum() || {};
    return { kind: 'song', id: sl ? sl.dataset.track : '', name: name.trim(), artist: (sub && sub.textContent.trim()) || al.artist || '', album: al.name || '', album_id: al.id || '', art: al.art || '' };
  }

  /* ================================================================ data */
  // PostgREST answers at most 1000 rows: page every read that can grow.
  async function pageAll(build, cap) {
    var out = [], from = 0, step = 1000; cap = cap || 10000;
    for (;;) {
      var r = await build().range(from, from + step - 1);
      if (r.error) throw r.error;
      var rows = r.data || []; out = out.concat(rows);
      if (rows.length < step || out.length >= cap) return out;
      from += step;
    }
  }
  function followingOf(uid) { return pageAll(function () { return sb().from('follows').select('following_id').eq('follower_id', uid).order('following_id'); }); }
  var friendsCache = { at: 0, uid: null, list: null };
  async function friends(force) {
    var m = me(); if (!m) return [];
    if (!force && friendsCache.uid === m.id && friendsCache.list && Date.now() - friendsCache.at < 60000) return friendsCache.list;
    var r = await sb().rpc('social_friends');
    if (r.error) throw r.error;
    var list = (r.data || []).filter(function (p) { return !(window.isBlocked && isBlocked(p.id)); });
    friendsCache = { at: Date.now(), uid: m.id, list: list };
    return list;
  }
  var asksCache = { at: 0, uid: null, rows: null };
  async function myAsks(force) {
    var m = me(); if (!m) return [];
    if (!force && asksCache.uid === m.id && asksCache.rows && Date.now() - asksCache.at < 20000) return asksCache.rows;
    var r = await sb().from('social_asks').select('id,kind,sender_id,item_kind,item,note,status,score,created_at')
      .eq('recipient_id', m.id).order('created_at', { ascending: false }).limit(200);
    if (r.error) throw r.error;
    asksCache = { at: Date.now(), uid: m.id, rows: r.data || [] };
    return asksCache.rows;
  }
  function invalidate() { asksCache.at = 0; friendsCache.at = 0; }
  window.addEventListener('vinall-viewer-change', function () { invalidate(); friendsCache.list = null; asksCache.rows = null; });

  /* ================================================================ sheet */
  var S = { item: null, mode: 'reco', picked: [], note: null, list: [], q: '', busy: false, preset: null };
  function sheetEl() {
    var el = $('sx-sheet');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'sx-sheet'; el.className = 'modal sx-sheet'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Send to friends');
    el.innerHTML = '<div class="sx-panel"><div class="sx-grab" aria-hidden="true"></div><div id="sx-body"></div></div>';
    document.body.appendChild(el);
    el.addEventListener('click', function (e) { if (e.target === el) closeSheet(); });
    if (window.__watchLayer) __watchLayer(el);
    return el;
  }
  function closeSheet() { var el = $('sx-sheet'); if (el) el.classList.remove('open'); S.busy = false; }

  /* openSheet(item, {mode, to}) — item {kind, id, name, artist, album, album_id, art}. */
  function openSheet(item, opts) {
    if (!on()) { if (window.Cloud && Cloud.openAuth) Cloud.openAuth(); return; }
    opts = opts || {};
    S.item = Object.assign({ kind: 'album' }, item);
    S.mode = opts.mode || 'reco'; S.picked = opts.to ? [opts.to] : []; S.note = null; S.q = ''; S.busy = false; S.preset = opts.to || null;
    sheetEl().classList.add('open');
    buzz('tap');
    paintSheet(true);
    friends().then(function (l) { S.list = l; paintSheet(); }).catch(function (e) { report('social friends', { e: String(e && e.message || e) }); S.list = null; paintSheet(); });
  }

  function paintSheet(loading) {
    var it = S.item; if (!it) return;
    var b = $('sx-body'); if (!b) return;
    var head = '<div class="sx-head">' +
      (it.art ? '<img class="sx-sleeve" src="' + E(it.art) + '" alt="">' : '<div class="sx-sleeve sx-sleeve-none" aria-hidden="true"></div>') +
      '<div class="sx-head-t"><div class="sx-kicker">' + (it.kind === 'song' ? 'Song' : 'Album') + '</div><div class="sx-title">' + E(it.name) + '</div><div class="sx-sub">' + E(it.artist || '') + '</div></div>' +
      '<button class="sx-x" type="button" data-sx="close" aria-label="Close"></button></div>' +
      '<div class="sx-seg" role="tablist">' +
        '<button type="button" role="tab" data-sx="mode" data-m="reco" aria-selected="' + (S.mode === 'reco') + '">Recommend</button>' +
        '<button type="button" role="tab" data-sx="mode" data-m="rate" aria-selected="' + (S.mode === 'rate') + '">Ask to rate</button>' +
        '<i class="sx-seg-pill" style="transform:translateX(' + (S.mode === 'rate' ? '100%' : '0') + ')"></i></div>' +
      '<p class="sx-hint">' + (S.mode === 'rate' ? 'They’ll get a request to score it. You’ll see their verdict next to yours.' : 'It lands in their notifications, ready to play and rate.') + '</p>';
    var body;
    if (loading && !S.list.length) body = '<div class="sx-list"><div class="sx-skel"></div><div class="sx-skel"></div><div class="sx-skel"></div></div>';
    else if (S.list === null) body = '<div class="sx-empty"><p>Couldn’t load your friends. Check your connection and try again.</p><button class="btn-mini" type="button" data-sx="retry">Try again</button></div>';
    else if (!S.list.length) body = '<div class="sx-empty"><div class="sx-empty-ic" aria-hidden="true"></div><h4>Share music with friends</h4><p>Friends are people you follow who follow you back. Find someone you know, or bring a friend to VINALL.</p>' +
      '<div class="sx-empty-row"><button class="btn-mini" type="button" data-sx="people">Find people</button><button class="btn-primary" type="button" data-sx="invite">Invite a friend</button></div></div>';
    else {
      var q = fold(S.q);
      var recent = S.list.filter(function (p) { return p.last_asked; }).slice(0, 6);
      var shown = S.list.filter(function (p) { return !q || fold(p.username).indexOf(q) !== -1; });
      body = (S.list.length > 6 ? '<label class="sx-search"><span class="sx-mag" aria-hidden="true"></span><input id="sx-q" type="search" placeholder="Search friends" autocomplete="off" autocapitalize="off" spellcheck="false" value="' + E(S.q) + '"></label>' : '') +
        (!q && recent.length >= 2 ? '<div class="sx-label">Recent</div><div class="sx-recent">' + recent.map(function (p) {
          var sel = S.picked.indexOf(p.id) !== -1;
          return '<button type="button" class="sx-rc' + (sel ? ' on' : '') + '" data-sx="pick" data-id="' + E(p.id) + '"><span class="sx-av"><img src="' + E(av(p)) + '" alt=""><i class="sx-ck" aria-hidden="true"></i></span><span class="sx-rc-n">' + E(p.username) + '</span></button>';
        }).join('') + '</div>' : '') +
        '<div class="sx-label">' + (q ? 'Results' : 'Friends') + '</div>' +
        '<div class="sx-list">' + (shown.length ? shown.map(function (p) {
          var sel = S.picked.indexOf(p.id) !== -1;
          return '<button type="button" class="sx-row' + (sel ? ' on' : '') + '" data-sx="pick" data-id="' + E(p.id) + '" aria-pressed="' + sel + '"><img class="sx-row-av" src="' + E(av(p)) + '" alt=""><span class="sx-row-n">' + E(p.username) + '</span><i class="sx-check" aria-hidden="true"></i></button>';
        }).join('') : '<p class="sx-none">No friend called “' + E(S.q) + '”.</p>') + '</div>';
    }
    var notes = (S.mode === 'reco' && S.list && S.list.length) ? '<div class="sx-label">Add a note <span>optional</span></div><div class="sx-notes">' + RECO_NOTES.map(function (k) {
      return '<button type="button" class="sx-note' + (S.note === k ? ' on' : '') + '" data-sx="note" data-k="' + k + '">' + E(NOTES[k]) + '</button>';
    }).join('') + '</div>' : '';
    var out = '<button type="button" class="sx-out" data-sx="out"><span class="sx-out-ic" aria-hidden="true"><svg viewBox="0 0 24 24" width="17" height="17"><path d="M12 15V3.5M7.5 8 12 3.5 16.5 8M6 11.5H5a1.5 1.5 0 0 0-1.5 1.5v6A1.5 1.5 0 0 0 5 20.5h14a1.5 1.5 0 0 0 1.5-1.5v-6A1.5 1.5 0 0 0 19 11.5h-1" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></span><span><b>Share a link</b><span>Anyone can open it, with or without VINALL</span></span></button>';
    var n = S.picked.length;
    var names = S.picked.map(function (id) { var p = (S.list || []).find(function (x) { return x.id === id; }); return p ? p.username : ''; }).filter(Boolean);
    var label = !n ? 'Choose friends' : (S.mode === 'rate' ? 'Ask ' : 'Send to ') + (n === 1 ? names[0] : n + ' friends');
    var foot = (S.list && S.list.length) ? '<div class="sx-foot"><button type="button" class="sx-send" data-sx="send"' + (n ? '' : ' disabled') + '><span class="sx-send-l">' + E(label) + '</span><span class="sx-send-ok" aria-hidden="true"></span></button></div>' : '';
    var keepQ = document.activeElement && document.activeElement.id === 'sx-q';
    b.innerHTML = head + '<div class="sx-scroll">' + body + notes + out + '</div>' + foot;
    if (keepQ) { var qi = $('sx-q'); if (qi) { qi.focus(); try { qi.setSelectionRange(qi.value.length, qi.value.length); } catch (e) {} } }
    var qi2 = $('sx-q');
    if (qi2) qi2.addEventListener('input', function () { S.q = qi2.value; paintSheet(); });
  }

  document.addEventListener('click', function (e) {
    var t = e.target.closest && e.target.closest('[data-sx]');
    if (!t || !t.closest('#sx-sheet')) return;
    var a = t.getAttribute('data-sx');
    if (a === 'close') return closeSheet();
    if (a === 'retry') { S.list = []; paintSheet(true); friends(true).then(function (l) { S.list = l; paintSheet(); }).catch(function () { S.list = null; paintSheet(); }); return; }
    if (a === 'people') { closeSheet(); return Go.people(); }
    if (a === 'invite') { closeSheet(); return Social.invite(); }
    if (a === 'mode') { if (S.mode !== t.dataset.m) { S.mode = t.dataset.m; S.note = null; buzz('select'); paintSheet(); } return; }
    if (a === 'note') { S.note = S.note === t.dataset.k ? null : t.dataset.k; buzz('select'); paintSheet(); return; }
    if (a === 'pick') {
      var id = t.dataset.id, i = S.picked.indexOf(id);
      if (i === -1) { if (S.picked.length >= 20) { toast('Up to 20 at a time'); return; } S.picked.push(id); } else S.picked.splice(i, 1);
      buzz('select'); paintSheet(); return;
    }
    if (a === 'send') return send(t);
    if (a === 'out') return shareItem(S.item);
  });

  var SKIP_SAY = { already: 'already has this from you', not_friends: 'isn’t a friend any more', blocked: 'can’t be reached', cap: 'will have to wait: you’ve sent a lot this hour' };
  async function send(btn) {
    if (S.busy || !S.picked.length) return;
    S.busy = true; btn.disabled = true; btn.classList.add('busy');
    var it = S.item;
    var payload = { kind: it.kind, id: String(it.id || ''), name: it.name, artist: it.artist || '' };
    if (it.kind === 'song') { payload.album = it.album || ''; payload.album_id = String(it.album_id || ''); }
    try {
      var r = await sb().rpc('social_send', { p_kind: S.mode, p_to: S.picked.slice(), p_item: payload, p_note: S.mode === 'rate' ? 'verdict' : S.note });
      if (r.error) throw r.error;
      var out = r.data || {}, sent = out.sent || [], skipped = out.skipped || {};
      var nm = function (id) { var p = (S.list || []).find(function (x) { return x.id === id; }); return p ? p.username : 'Someone'; };
      friendsCache.at = 0;
      if (sent.length) {
        btn.classList.remove('busy'); btn.classList.add('done');
        btn.querySelector('.sx-send-l').textContent = S.mode === 'rate' ? 'Asked' : 'Sent';
        buzz('good');
        var ks = Object.keys(skipped);
        setTimeout(function () {
          closeSheet();
          toast((S.mode === 'rate' ? 'Asked ' : 'Sent to ') + (sent.length === 1 ? nm(sent[0]) : sent.length + ' friends') + (ks.length ? ' · ' + nm(ks[0]) + ' ' + (SKIP_SAY[skipped[ks[0]]] || 'was skipped') : ''), { ok: true });
        }, reduced() ? 300 : 820);
        return;
      }
      var k0 = Object.keys(skipped)[0];
      toast(k0 ? nm(k0) + ' ' + (SKIP_SAY[skipped[k0]] || 'was skipped') : 'Nothing was sent');
      buzz('bad');
    } catch (e) {
      report('social send', { e: String(e && e.message || e) });
      toast(/abusive/.test(String(e && e.message)) ? 'That title can’t be sent' : 'Couldn’t send just now. Try again.');
      buzz('bad');
    }
    S.busy = false; btn.disabled = false; btn.classList.remove('busy');
  }

  /* ================================================================ album context strip
     Shown on the album page when you arrive from a notification, and
     whenever there is a live ask for this record. */
  var pendingCtx = null, keptCtx = null, ctxTok = 0;
  function ctxHost() {
    var h = $('sx-ctx');
    if (h) return h;
    var top = document.querySelector('#view-album-detail .detail-top');
    if (!top) return null;
    h = document.createElement('div'); h.id = 'sx-ctx'; h.className = 'sx-ctx';
    top.parentNode.insertBefore(h, top.nextSibling);
    return h;
  }
  async function paintCtx() {
    var h = ctxHost(); if (!h) return;
    var tok = ++ctxTok, al = curAlbum();
    var fresh = !!pendingCtx;
    // The context you arrived with stays for this record (a repaint after
    // rating must not lose the verdict card); a different record drops it.
    var ctx = pendingCtx || (keptCtx && al && keptCtx.id === al.id ? keptCtx.ctx : null);
    pendingCtx = null; keptCtx = ctx && al ? { id: al.id, ctx: ctx } : null;
    h.innerHTML = ''; h.hidden = true;
    if (!al || !on()) return;
    var cards = [];
    if (ctx && ctx.type === 'verdict') cards.push(verdictCard(ctx));
    var asks = [];
    try { asks = (await myAsks(fresh)).filter(function (a) { return a.status === 'pending' && sameItemOnAlbum(a, al); }); } catch (e) {}
    if (tok !== ctxTok) return;
    // A recommendation you came here from, already answered/old: still say who sent it.
    if (ctx && ctx.type === 'reco' && !asks.some(function (a) { return a.id === ctx.ask; })) cards.push(recoCard(ctx, null));
    asks.forEach(function (a) { cards.push(askCard(a)); });
    if (!cards.length) return;
    h.innerHTML = cards.join(''); h.hidden = false;
    var senders = asks.map(function (a) { return a.sender_id; });
    if (senders.length) fillNames(h, senders);
    if (fresh) setTimeout(function () { try { h.scrollIntoView({ block: 'center', behavior: reduced() ? 'auto' : 'smooth' }); } catch (e) {} }, 260);
    if (fresh && ctx && ctx.type === 'verdict') setTimeout(function () { animateVerdict(h); }, reduced() ? 0 : 520);
  }
  function sameItemOnAlbum(a, al) {
    var it = Object.assign({ kind: a.item_kind }, a.item || {});
    if (it.kind === 'album') return sameItem(it, { kind: 'album', id: al.id, name: al.name, artist: al.artist });
    return (it.album_id && String(it.album_id) === String(al.id)) || (fold(it.album) && fold(it.album) === fold(al.name));
  }
  var nameCache = {};
  async function fillNames(h, ids) {
    var need = ids.filter(function (id) { return !nameCache[id]; });
    if (need.length) {
      try { var r = await sb().from('profiles').select('id,username,avatar_url').in('id', need); (r.data || []).forEach(function (p) { nameCache[p.id] = p; }); } catch (e) {}
    }
    h.querySelectorAll('[data-sx-who]').forEach(function (el) {
      var p = nameCache[el.getAttribute('data-sx-who')]; if (!p) return;
      var n = el.querySelector('.sx-who-n'); if (n) n.textContent = p.username || 'A friend';
      var i = el.querySelector('img'); if (i) i.src = av(p);
    });
  }
  function itemLine(it) { return it.kind === 'song' ? '<b>' + E(it.name) + '</b>' : 'this'; }
  function askCard(a) {
    var it = Object.assign({ kind: a.item_kind }, a.item || {});
    var mine = scoreOf(it);
    var isRate = a.kind === 'rate';
    var whoHtml = '<button type="button" class="sx-who" data-go="user" data-uid="' + E(a.sender_id) + '" data-sx-who="' + E(a.sender_id) + '"><img src="" alt=""><span class="sx-who-n">A friend</span></button>';
    var line = isRate ? ' wants your verdict on ' + itemLine(it) : ' recommended ' + itemLine(it) + (a.note && NOTES[a.note] ? '<span class="sx-q">“' + E(NOTES[a.note]) + '”</span>' : '');
    var act;
    if (mine != null) act = '<button type="button" class="sx-btn sx-btn-p" data-sx-answer="' + E(a.id) + '" data-score="' + mine + '" data-kind="' + it.kind + '">Send your ' + mine + '</button>';
    else act = '<button type="button" class="sx-btn sx-btn-p" data-sx-rate="' + E(a.id) + '" data-kind="' + it.kind + '" data-name="' + E(it.name) + '">' + (it.kind === 'song' ? 'Rate the song' : 'Rate it') + '</button>';
    if (isRate) act += '<button type="button" class="sx-btn" data-sx-decline="' + E(a.id) + '">Not for me</button>';
    return '<div class="sx-card' + (isRate ? ' sx-card-ask' : '') + '" data-ask="' + E(a.id) + '"><div class="sx-card-l">' + whoHtml + '<span class="sx-card-t">' + line + '</span></div>' +
      (mine != null ? '<p class="sx-card-s">You gave it ' + mine + '/' + outOf(it) + '. Send it' + (isRate ? '' : ' back') + '? Only they will see it.</p>' : '<p class="sx-card-s">' + (isRate ? 'Score it and your verdict goes straight to them.' : 'Rate it and they’ll see what you thought.') + '</p>') +
      '<div class="sx-card-a">' + act + '</div></div>';
  }
  function recoCard(ctx) {
    var f = ctx.from || {};
    return '<div class="sx-card"><div class="sx-card-l"><button type="button" class="sx-who" data-go="user" data-uid="' + E(f.id) + '"><img src="' + E(av(f)) + '" alt=""><span class="sx-who-n">' + E(f.username) + '</span></button><span class="sx-card-t"> recommended ' + itemLine(ctx.item || {}) +
      (ctx.note && NOTES[ctx.note] ? '<span class="sx-q">“' + E(NOTES[ctx.note]) + '”</span>' : '') + '</span></div></div>';
  }
  function verdictCard(ctx) {
    var f = ctx.from || {}, it = ctx.item || {}, mine = scoreOf(it), max = outOf(it);
    var theirs = Number(ctx.score);
    var gap = mine == null ? null : Math.abs(mine - theirs);
    var tight = max === 10 ? 1 : 3;
    var verdict = mine == null ? 'Rate it to see how close you are.' : gap === 0 ? 'Exactly the same score.' : gap <= tight ? 'Practically the same verdict.' : (theirs > mine ? E(f.username) + ' rates it ' + gap + ' higher.' : 'You rate it ' + gap + ' higher.');
    return '<div class="sx-card sx-verdict"><div class="sx-card-l"><button type="button" class="sx-who" data-go="user" data-uid="' + E(f.id) + '"><img src="' + E(av(f)) + '" alt=""><span class="sx-who-n">' + E(f.username) + '</span></button><span class="sx-card-t sx-card-pos">’s verdict' + (it.kind === 'song' ? ' on <b>' + E(it.name) + '</b>' : '') + '</span></div>' +
      '<div class="sx-vs"><div class="sx-vs-c"><span class="sx-vs-n" data-to="' + theirs + '" style="--c:' + color(it, theirs) + '">' + theirs + '</span><span class="sx-vs-k">' + E(f.username) + '</span></div>' +
      '<div class="sx-vs-mid" aria-hidden="true">vs</div>' +
      '<div class="sx-vs-c">' + (mine == null ? '<span class="sx-vs-n sx-vs-none">–</span>' : '<span class="sx-vs-n" data-to="' + mine + '" style="--c:' + color(it, mine) + '">' + mine + '</span>') + '<span class="sx-vs-k">You</span></div></div>' +
      '<p class="sx-card-s sx-vs-say">' + verdict + '</p></div>';
  }
  function animateVerdict(h) {
    buzz('good');
    if (reduced()) return;
    h.querySelectorAll('.sx-vs-n[data-to]').forEach(function (el, i) {
      var to = +el.dataset.to, t0 = 0, dur = 700 + i * 120;
      el.textContent = '0';
      function step(ts) { if (!t0) t0 = ts; var p = Math.min(1, (ts - t0) / dur); var e = 1 - Math.pow(1 - p, 3); el.textContent = String(Math.round(to * e)); if (p < 1) requestAnimationFrame(step); }
      setTimeout(function () { requestAnimationFrame(step); }, 120 + i * 140);
    });
  }

  document.addEventListener('click', async function (e) {
    var t = e.target.closest && e.target.closest('[data-sx-answer],[data-sx-decline],[data-sx-rate]');
    if (!t) return;
    if (t.hasAttribute('data-sx-rate')) {
      // Into the album's own rating flow; the strip offers "Send" once scored.
      if (t.dataset.kind === 'song') { pendingSong = { name: t.dataset.name }; watchSong(); }
      else { var rb = $('rate-album-btn'); if (rb) rb.click(); }
      return;
    }
    t.disabled = true;
    var card = t.closest('.sx-card');
    try {
      if (t.hasAttribute('data-sx-decline')) {
        var r0 = await sb().rpc('social_decline', { p_id: t.getAttribute('data-sx-decline') });
        if (r0.error) throw r0.error;
        asksCache.at = 0;
        if (card) { card.classList.add('sx-gone'); setTimeout(function () { card.remove(); var h = $('sx-ctx'); if (h && !h.children.length) h.hidden = true; }, reduced() ? 0 : 260); }
        toast('Request dismissed. They won’t be told.');
        return;
      }
      var r = await sb().rpc('social_answer', { p_id: t.getAttribute('data-sx-answer'), p_score: +t.dataset.score });
      if (r.error) throw r.error;
      asksCache.at = 0;
      buzz('good');
      if (card) {
        card.classList.add('sx-card-done');
        card.innerHTML = '<div class="sx-sent"><span class="sx-tick" aria-hidden="true"></span><span>Your ' + E(t.dataset.score) + ' is on its way</span></div>';
      }
    } catch (err) { report('social answer', { e: String(err && err.message || err) }); toast('Couldn’t send that. Try again.'); t.disabled = false; }
  });

  // A rating just landed: any live ask for it turns into a one-tap "Send".
  var ctxSoon = 0;
  function ctxAgain() { if (window.currentMode === 'album-detail' && $('sx-ctx') && !$('sx-ctx').hidden) { clearTimeout(ctxSoon); ctxSoon = setTimeout(paintCtx, 350); } }
  window.addEventListener('vinall:rated', ctxAgain);
  window.addEventListener('vinall:song-rated', ctxAgain);

  /* ================================================================ inbox
     Renders inside the existing notifications panel (#notif-list). */
  var inboxTok = 0;
  function iconFor(t) {
    if (t === 'rate_ask') return 'ask'; if (t === 'rate_done') return 'verdict'; if (t === 'suggestion') return 'reco';
    if (t === 'follow') return 'follow'; return 'other';
  }
  function notifLine(n) {
    var d = n.data || {}, it = d.item || {}, w = '<b>' + E(d.username || 'Someone') + '</b>';
    var kind = d.kind || 'album';
    var nm = function () { return '<b>' + E(it.name || 'a record') + '</b>' + (it.artist ? ' <span class="sx-dim">' + E(it.artist) + '</span>' : ''); };
    switch (n.type) {
      case 'follow': return w + ' followed you';
      case 'suggestion': return kind === 'list' ? w + ' shared a list with you' : w + ' recommended ' + nm() + (d.note && NOTES[d.note] ? '<span class="sx-q">“' + E(NOTES[d.note]) + '”</span>' : '');
      case 'rate_ask': return w + ' wants your verdict on ' + nm();
      case 'rate_done': return w + ' gave ' + nm() + ' <span class="sx-pill">' + E(String(d.score)) + '</span>';
      default: return window.notifText ? notifText(n) : w;
    }
  }
  async function renderInbox(host, list) {
    var tok = ++inboxTok, m = me();
    var asks = [], followsBack = {};
    try {
      var got = await Promise.all([
        myAsks(true).catch(function () { return []; }),
        followingOf(m.id).catch(function () { return []; })
      ]);
      asks = got[0] || [];
      (got[1] || []).forEach(function (r) { followsBack[r.following_id] = 1; });
    } catch (e) {}
    if (tok !== inboxTok) return;
    var askBy = {}; asks.forEach(function (a) { askBy[a.id] = a; });
    // Requests first: rate requests still open, and people who followed you
    // that you haven't followed back (a follow is a friend request here).
    var seenF = {};
    var reqs = list.filter(function (n) {
      if (n.type === 'rate_ask') { var a = askBy[(n.data || {}).ask_id]; return a && a.status === 'pending'; }
      if (n.type === 'follow' && n.actor_id && !followsBack[n.actor_id] && !seenF[n.actor_id]) { seenF[n.actor_id] = 1; return true; }
      return false;
    });
    var reqIds = {}; reqs.forEach(function (n) { reqIds[n.id] = 1; });
    var rest = list.filter(function (n) { return !reqIds[n.id]; });
    var row = function (n, req) {
      var d = n.data || {}, a = askBy[d.ask_id];
      var state = '';
      if (n.type === 'rate_ask' && a && !req) state = a.status === 'done' ? '<span class="sx-state">Answered · ' + E(String(a.score)) + '</span>' : a.status === 'declined' ? '<span class="sx-state">Dismissed</span>' : '';
      var actions = '';
      if (req && n.type === 'follow') actions = '<div class="sx-ib-a"><button type="button" class="sx-btn sx-btn-p" data-sx-fb="' + E(n.actor_id) + '">Follow back</button></div>';
      if (req && n.type === 'rate_ask') actions = '<div class="sx-ib-a"><button type="button" class="sx-btn sx-btn-p" data-sx-open="' + E(n.id) + '">Rate it</button><button type="button" class="sx-btn" data-sx-decline-n="' + E(d.ask_id) + '">Not for me</button></div>';
      return '<div class="sx-ib' + (n.read ? '' : ' unread') + ' sx-ib-' + iconFor(n.type) + '" data-sx-open="' + E(n.id) + '" role="button" tabindex="0">' +
        '<button type="button" class="sx-ib-av" ' + (n.actor_id ? 'data-go="user" data-uid="' + E(n.actor_id) + '"' : 'tabindex="-1"') + ' aria-label="' + E(d.username || '') + '"><img src="' + E(av({ id: n.actor_id, avatar_url: d.avatar_url })) + '" alt=""><i class="sx-ib-ic" aria-hidden="true"></i></button>' +
        '<div class="sx-ib-m"><div class="sx-ib-t">' + notifLine(n) + '</div><div class="sx-ib-time">' + E(ago(n.created_at)) + state + '</div>' + actions + '</div>' +
        (n.read ? '' : '<i class="sx-ib-dot" aria-label="Unread"></i>') + '</div>';
    };
    var html = '';
    if (reqs.length) html += '<div class="sx-ib-h">Requests <span>' + reqs.length + '</span></div>' + reqs.map(function (n) { return row(n, true); }).join('');
    if (rest.length) html += (reqs.length ? '<div class="sx-ib-h">Earlier</div>' : '') + rest.map(function (n) { return row(n, false); }).join('');
    var rb = reachBits();
    var inviteRow = '<button type="button" class="sx-ib-inv" data-sx-invite>' + '<span class="sx-ib-inv-ic">' + shareGlyph() + '</span>' +
      '<span class="sx-ib-inv-t"><b>Invite friends</b><span class="sx-ib-inv-r"' + (rb.award ? '' : ' hidden') + '><i class="rx3-disc" aria-hidden="true"></i><span data-reach-award>' + fmtN(rb.award) + '</span> Discs each</span></span>' +
      '<svg class="sx-ib-chev" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 3 5 5-5 5"/></svg></button>';
    if (!list.length) {
      /* Empty: say what arrives here with the three real kinds (in their own
         badge colours), give the two actions that make something arrive, and
         if the taste match has found people, offer them. Nothing invented. */
      html = '<div class="sx-ib-empty">' +
        '<ul class="sx-ib-kinds">' +
          '<li class="sx-ib-ask"><i class="sx-ib-ic" aria-hidden="true"></i><span><b>Verdicts</b>Friends ask for your score on a record</span></li>' +
          '<li class="sx-ib-reco"><i class="sx-ib-ic" aria-hidden="true"></i><span><b>Recommendations</b>Records friends think you’ll rate</span></li>' +
          '<li class="sx-ib-follow"><i class="sx-ib-ic" aria-hidden="true"></i><span><b>Followers</b>Follow back and you’re friends</span></li>' +
        '</ul>' +
        '<div class="sx-ib-empty-a"><button type="button" class="pz-cta" data-sx-people>Find friends</button>' +
          '<button type="button" class="pz-cta2" data-sx-invite>' + shareGlyph() + '<span>Invite</span></button></div>' +
        '<div class="sx-ib-kin" id="sx-ib-kin" hidden></div>' +
      '</div>';
      host.innerHTML = html;
      host._sxList = list;
      inboxKin(tok);
      return;
    }
    html += inviteRow;
    host.innerHTML = html;
    host._sxList = list;
  }
  /* Real taste matches under the empty inbox (PeopleKin, index.html). */
  async function inboxKin(tok) {
    if (!window.PeopleKin || !PeopleKin.top) return;
    var rows = [];
    try { rows = await PeopleKin.top(3); } catch (e) { rows = []; }
    var k = $('sx-ib-kin');
    if (tok !== inboxTok || !k || !rows.length) return;
    k.innerHTML = '<div class="sx-ib-h">People with your taste</div><div class="pz-list">' + rows.map(function (r) { return r.html; }).join('') + '</div>';
    k.hidden = false;
    // Opening a profile from here leaves the panel first (Follow stays put).
    k.addEventListener('click', function (e) { if (!e.target.closest('[data-follow]')) closeLayers(); }, true);
    if (PeopleKin.wire) PeopleKin.wire(k);
  }
  document.addEventListener('click', async function (e) {
    var host = $('notif-list'); if (!host || !host.contains(e.target)) return;
    var t = e.target;
    var fb = t.closest('[data-sx-fb]');
    if (fb) {
      e.stopPropagation(); fb.disabled = true;
      var r = await Cloud.follow(fb.getAttribute('data-sx-fb'));
      if (r && r.error) { fb.disabled = false; toast('Couldn’t follow just now'); return; }
      buzz('good'); fb.textContent = 'Friends'; fb.classList.add('sx-btn-done'); friendsCache.at = 0;
      return;
    }
    var dn = t.closest('[data-sx-decline-n]');
    if (dn) {
      e.stopPropagation(); dn.disabled = true;
      try { var r2 = await sb().rpc('social_decline', { p_id: dn.getAttribute('data-sx-decline-n') }); if (r2.error) throw r2.error; asksCache.at = 0; var it = dn.closest('.sx-ib'); if (it) { it.classList.add('sx-gone'); } toast('Request dismissed. They won’t be told.'); setTimeout(function () { if (window.renderNotifications) renderNotifications(); }, 300); }
      catch (err) { dn.disabled = false; toast('Couldn’t do that just now'); }
      return;
    }
    if (t.closest('[data-sx-invite]')) { e.stopPropagation(); return Go.people('reach'); }
    if (t.closest('[data-sx-people]')) { e.stopPropagation(); return Go.people(); }
    if (t.closest('[data-go]')) return;   // the avatar: the router has it
    var o = t.closest('[data-sx-open]');
    if (o) {
      var n = (host._sxList || []).find(function (x) { return x.id === o.getAttribute('data-sx-open'); });
      if (n) Go.notif(n);
    }
  });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    var o = e.target && e.target.matches && e.target.matches('.sx-ib[data-sx-open]') ? e.target : null;
    if (!o) return; e.preventDefault(); o.click();
  });

  /* A push or shared link: /?notif=<id> opens that notification's destination. */
  function deepNotif() {
    var q = new URLSearchParams(location.search), id = q.get('notif');
    if (!id) return;
    q.delete('notif');
    try { history.replaceState(history.state, '', location.pathname + (q.toString() ? '?' + q : '')); } catch (e) {}
    var ready = (window.Cloud && Cloud.ready) || Promise.resolve();
    Promise.race([ready, new Promise(function (r) { setTimeout(r, 3000); })]).then(async function () {
      if (!on()) return;
      try {
        var r = await sb().from('notifications').select('*').eq('id', id).maybeSingle();
        if (r.data) { Go.notif(r.data); sb().from('notifications').update({ read: true }).eq('id', id).then(function () {}, function () {}); }
      } catch (e) {}
    });
  }

  /* ================================================================ profile actions */
  function profileActions(prof, following) {
    // One wrapper: UI2's profile header orders its LAST child as the action row.
    return '<div class="sx-pa-wrap"><div class="sx-pa" id="sx-pa" data-uid="' + E(prof.id) + '" data-following="' + (following ? 1 : 0) + '">' +
      '<button type="button" class="' + (following ? 'btn-mini' : 'btn-primary') + ' sx-pa-follow" id="prof-follow">' + (following ? 'Following' : 'Follow') + '</button>' +
      '<button type="button" class="btn-mini sx-pa-send" data-sx-pa="send" hidden>Send music</button>' +
      '</div><div class="sx-pa-sub" id="sx-pa-sub" aria-live="polite"></div></div>';
  }
  async function wireProfile(host, prof, following) {
    var box = $('sx-pa'); if (!box || !on()) return;
    var m = me(); if (!m || m.id === prof.id) return;
    var c = sb();
    var r = await Promise.all([
      c.from('follows').select('follower_id').eq('follower_id', prof.id).eq('following_id', m.id).maybeSingle(),
      followingOf(prof.id),
      followingOf(m.id)
    ]).catch(function () { return null; });
    if (!r || !$('sx-pa') || $('sx-pa').dataset.uid !== prof.id) return;
    var followsMe = !!(r[0] && r[0].data);
    var theirs = {}; (r[1] || []).forEach(function (x) { theirs[x.following_id] = 1; });
    var common = (r[2] || []).map(function (x) { return x.following_id; }).filter(function (id) { return theirs[id] && id !== prof.id; });
    var fb = $('prof-follow');
    if (fb) {
      if (following && followsMe) { fb.textContent = 'Friends'; fb.classList.add('sx-friends'); }
      else if (!following && followsMe) fb.textContent = 'Follow back';
    }
    var friendsNow = following && followsMe;
    var sendB = box.querySelector('[data-sx-pa="send"]');
    if (sendB) sendB.hidden = !friendsNow;
    var sub = $('sx-pa-sub');
    if (sub) {
      var bits = [];
      if (!following && followsMe) bits.push('Follows you. Follow back to be friends.');
      else if (following && !followsMe) bits.push('Friends once they follow you back.');
      if (common.length) {
        var p = await c.from('profiles').select('id,username,avatar_url').in('id', common.slice(0, 3)).then(function (x) { return x.data || []; }, function () { return []; });
        bits.push('<span class="sx-mut">' + p.map(function (q) { return '<img src="' + E(av(q)) + '" alt="">'; }).join('') + '</span>' +
          'Also followed by ' + p.slice(0, 2).map(function (q) { return '<b data-go="user" data-uid="' + E(q.id) + '">' + E(q.username) + '</b>'; }).join(', ') + (common.length > 2 ? ' and ' + (common.length - 2) + ' more you follow' : ''));
      }
      sub.innerHTML = bits.map(function (b) { return '<div>' + b + '</div>'; }).join('');
    }
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-sx-pa]');
    if (!b) return;
    var box = $('sx-pa'); if (!box) return;
    openPicker(box.dataset.uid);
  });

  /* "Send music" from a friend's profile: pick from your own crate. */
  function openPicker(uid) {
    var albums = []; try { albums = Object.values(loadAlbums()); } catch (e) {}
    albums.sort(function (a, b) { return (b.ratedAt || b.savedAt || 0) - (a.ratedAt || a.savedAt || 0); });
    var el = sheetEl(); el.classList.add('open');
    var q = '';
    function paint() {
      var f = fold(q);
      var shown = albums.filter(function (a) { return !f || fold(a.name + a.artist).indexOf(f) !== -1; }).slice(0, 60);
      $('sx-body').innerHTML = '<div class="sx-head"><div class="sx-head-t"><div class="sx-kicker">Send music</div><div class="sx-title">From your ratings</div></div><button class="sx-x" type="button" data-sx="close" aria-label="Close"></button></div>' +
        '<label class="sx-search"><span class="sx-mag" aria-hidden="true"></span><input id="sx-pq" type="search" placeholder="Search your albums" autocomplete="off" value="' + E(q) + '"></label>' +
        '<div class="sx-scroll"><div class="sx-grid">' + (shown.length ? shown.map(function (a) {
          return '<button type="button" class="sx-al" data-sx-pk="' + E(a.id) + '"><img src="' + E(a.art || '') + '" alt="" loading="lazy"><span class="sx-al-n">' + E(a.name) + '</span><span class="sx-al-a">' + E(a.artist) + '</span></button>';
        }).join('') : '<p class="sx-none">' + (albums.length ? 'Nothing matches.' : 'Rate an album first, then you can send it.') + '</p>') + '</div></div>';
      var i = $('sx-pq'); if (i) i.addEventListener('input', function () { q = i.value; var pos = i.selectionStart; paint(); var j = $('sx-pq'); if (j) { j.focus(); try { j.setSelectionRange(pos, pos); } catch (e) {} } });
      $('sx-body').querySelectorAll('[data-sx-pk]').forEach(function (b) {
        b.addEventListener('click', function () { var a = albums.find(function (x) { return String(x.id) === b.dataset.sxPk; }); if (a) openSheet({ kind: 'album', id: a.id, name: a.name, artist: a.artist, art: a.art }, { to: uid }); });
      });
    }
    paint();
  }

  /* ================================================================ artist page */
  var artTok = 0;
  async function renderArtist() {
    var host = $('artist-body'); if (!host) return;
    var q = new URLSearchParams(location.search);
    var id = q.get('artist'); if (id === '~') id = '';
    var name = q.get('an') || '';
    var tok = ++artTok;
    if (host.dataset.key === (id || '') + '|' + name && host.children.length) return;   // Back: keep what was drawn
    host.dataset.key = (id || '') + '|' + name;
    var rated = []; try { rated = Object.values(loadAlbums()).filter(function (a) { return fold(a.artist) === fold(name) || (id && a.artistId && String(a.artistId) === String(id)); }); } catch (e) {}
    rated.sort(function (a, b) { return b.score - a.score; });
    var avg = rated.length ? Math.round(rated.reduce(function (s, a) { return s + (+a.score || 0); }, 0) / rated.length) : null;
    host.innerHTML =
      '<div class="sx-ar-top"><button class="sx-back" type="button" data-sx-back aria-label="Back"></button></div>' +
      '<header class="sx-ar-head"><div class="sx-kicker">Artist</div><h1 class="sx-ar-name">' + E(name) + '</h1>' +
      '<div class="sx-ar-facts">' + (rated.length ? '<span><b>' + rated.length + '</b> rated by you</span><span><b>' + avg + '</b> your average</span>' : '<span>Nothing rated yet</span>') + '</div></header>' +
      (rated.length ? '<section class="sx-ar-sec"><h2>Your ranking</h2><ol class="sx-ar-rank">' + rated.slice(0, 10).map(function (a, i) {
        return '<li><button type="button" data-go="album" data-id="' + E(a.id) + '" data-name="' + E(a.name) + '" data-artist="' + E(a.artist) + '" data-art="' + E(a.art || '') + '"><span class="sx-ar-i">' + (i + 1) + '</span><img src="' + E(a.art || '') + '" alt="" loading="lazy"><span class="sx-ar-t"><b>' + E(a.name) + '</b><span>' + E(a.year || '') + '</span></span><span class="sx-ar-s" style="--c:' + color({ kind: 'album' }, a.score) + '">' + a.score + '</span></button></li>';
      }).join('') + '</ol></section>' : '') +
      '<section class="sx-ar-sec"><h2>Albums</h2><div class="sx-grid" id="sx-ar-albums"><div class="sx-skel sx-skel-sq"></div><div class="sx-skel sx-skel-sq"></div><div class="sx-skel sx-skel-sq"></div><div class="sx-skel sx-skel-sq"></div></div></section>' +
      '<section class="sx-ar-sec" id="sx-ar-friends" hidden></section>';
    try {
      if (!id) {
        var d = await spotifyGet('/search?' + new URLSearchParams({ q: name, type: 'artist' }).toString());
        var items = (d && d.artists && d.artists.items) || [];
        var hit = items.find(function (x) { return fold(x.name) === fold(name); }) || items[0];
        if (hit) id = hit.id;
      }
      if (tok !== artTok) return;
      if (!id) throw new Error('no artist');
      var list = await fetchStudioAlbums(id, true, name);
      if (tok !== artTok) return;
      var g = $('sx-ar-albums');
      if (g) g.innerHTML = list.length ? list.slice().reverse().map(function (a) {
        var mine = null; try { var r = findAlbumRec(loadAlbums(), { id: a.id, name: a.name, artist: name }); mine = r && r.score; } catch (e) {}
        return '<button type="button" class="sx-al" data-go="album" data-id="' + E(a.id) + '" data-name="' + E(a.name) + '" data-artist="' + E(name) + '" data-art="' + E(a.art || '') + '"><img src="' + E(a.art || '') + '" alt="" loading="lazy">' + (mine != null ? '<span class="sx-al-sc" style="--c:' + color({ kind: 'album' }, mine) + '">' + mine + '</span>' : '') + '<span class="sx-al-n">' + E(a.name) + '</span><span class="sx-al-a">' + E(a.year || '') + '</span></button>';
      }).join('') : '<p class="sx-none">No albums found for ' + E(name) + '.</p>';
    } catch (e) {
      var g2 = $('sx-ar-albums'); if (g2 && tok === artTok) g2.innerHTML = '<p class="sx-none">Couldn’t load the discography just now.</p>';
    }
    friendsOnArtist(name, tok);
  }
  // Friends who rated this artist (only rows the server lets you read:
  // crate_feed holds public ratings only).
  async function friendsOnArtist(name, tok) {
    if (!on()) return;
    try {
      var fl = await friends();
      if (!fl.length || tok !== artTok) return;
      var ids = fl.map(function (p) { return p.id; });
      var r = await sb().from('crate_feed').select('user_id,album_id,album_name,album_artist,score').in('user_id', ids).ilike('album_artist', name.replace(/[\\%_]/g, function (c) { return '\\' + c; })).order('score', { ascending: false }).limit(30);
      if (tok !== artTok || !r.data || !r.data.length) return;
      var by = {}; fl.forEach(function (p) { by[p.id] = p; });
      var s = $('sx-ar-friends'); if (!s) return;
      s.hidden = false;
      s.innerHTML = '<h2>Friends on ' + E(name) + '</h2><div class="sx-ar-fr">' + r.data.slice(0, 12).map(function (x) {
        var p = by[x.user_id] || {};
        return '<button type="button" class="sx-ar-fr-r" data-go="album" data-id="' + E(x.album_id) + '" data-name="' + E(x.album_name) + '" data-artist="' + E(x.album_artist) + '"><img src="' + E(av(p)) + '" alt=""><span><b>' + E(p.username || '') + '</b> · ' + E(x.album_name) + '</span><span class="sx-ar-s" style="--c:' + color({ kind: 'album' }, x.score) + '">' + x.score + '</span></button>';
      }).join('') + '</div>';
    } catch (e) {}
  }
  document.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('[data-sx-back]')) { if (window.navBack) navBack('home'); else history.back(); } });

  /* ================================================================ People page
     Friends first (mutual follows), then people who follow you that you have
     not followed back: following back is how a friend request is accepted. */
  /* Tabs: Friends | Invite. Not in the URL (one page, one Back); remembered
     for the session so a trip into a profile and Back lands where you were. */
  var TAB_KEY = 'vinall_people_tab';
  function peopleTab(name) {
    name = name === 'invite' ? 'invite' : 'find';
    try { sessionStorage.setItem(TAB_KEY, name); } catch (e) {}
    document.querySelectorAll('#view-people [data-pz-tab]').forEach(function (b) {
      var on = b.getAttribute('data-pz-tab') === name;
      b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
    });
    var f = $('pz-find'), i = $('pz-invite');
    if (f) f.hidden = name !== 'find';
    if (i) i.hidden = name !== 'invite';
  }
  function savedTab() { try { return sessionStorage.getItem(TAB_KEY) || 'find'; } catch (e) { return 'find'; } }
  document.addEventListener('click', function (e) {
    var t = e.target.closest && e.target.closest('#view-people [data-pz-tab]');
    if (!t) return;
    var name = t.getAttribute('data-pz-tab');
    if (t.classList.contains('on')) return;
    buzz('tap'); peopleTab(name);
    try { window.scrollTo(0, 0); } catch (err) {}
    if (name === 'invite' && window.Reach) try { Reach.render(); } catch (err) {}
  });
  document.addEventListener('keydown', function (e) {
    var t = e.target && e.target.closest && e.target.closest('#view-people [data-pz-tab]');
    if (!t || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
    e.preventDefault();
    var next = t.getAttribute('data-pz-tab') === 'find' ? 'invite' : 'find';
    peopleTab(next); var b = document.querySelector('#view-people [data-pz-tab="' + next + '"]'); if (b) b.focus();
  });
  peopleTab(savedTab());

  var IC_PLUS = '<svg viewBox="0 0 16 16" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M8 3.2v9.6M3.2 8h9.6"/></svg>';
  function shareGlyph() { return (window.Reach && Reach.IC && Reach.IC.share) || ''; }
  function reachBits() {
    var r = window.Reach && Reach.last && Reach.last();
    return { code: (r && r.code) || '', award: (r && r.award) || 0 };
  }
  function fmtN(n) { try { return Number(n || 0).toLocaleString('en-GB'); } catch (e) { return String(n || 0); } }

  /* No friends yet: the card that replaces an empty section. Your own avatar
     and three open seats, the two ways to fill them (share, or your code), and
     the reward from the server once Reach has read it. Nothing invented. */
  function friendsEmpty(mine) {
    var rb = reachBits();
    return '<section class="pz-hero" aria-label="Invite friends">' +
      '<div class="pz-seats" aria-hidden="true"><span class="pz-seat me"><img src="' + E(av(mine || {})) + '" alt=""></span>' +
        '<span class="pz-seat">' + IC_PLUS + '</span><span class="pz-seat">' + IC_PLUS + '</span><span class="pz-seat">' + IC_PLUS + '</span></div>' +
      '<h3 class="pz-hero-t">Bring your friends in</h3>' +
      '<p class="pz-hero-s">Follow each other and you can swap records and ask for each other’s scores.</p>' +
      '<div class="pz-hero-a"><button type="button" class="pz-cta" data-sx-pp-invite>' + shareGlyph() + '<span>Share invite</span></button>' +
        '<button type="button" class="pz-cta2" data-pz-goinvite' + (rb.code ? '' : ' hidden') + '>Code <b data-reach-code>' + E(rb.code) + '</b></button></div>' +
      '<p class="pz-hero-r"' + (rb.award ? '' : ' hidden') + '><i class="rx3-disc" aria-hidden="true"></i><span data-reach-award>' + fmtN(rb.award) + '</span> Discs each when they join</p>' +
    '</section>';
  }
  // Reach reads the code after this card may already be drawn: fill it in.
  window.addEventListener('vinall:reach', function () {
    document.querySelectorAll('#sx-people [data-pz-goinvite], #sx-people .pz-hero-r, #notif-list .sx-ib-inv-r').forEach(function (n) { n.hidden = false; });
  });

  async function renderPeopleTop() {
    var view = $('view-people'); if (!view) return;
    var host = $('sx-people');
    if (!host) {
      host = document.createElement('div'); host.id = 'sx-people'; host.className = 'sx-people';
      var anchor = $('pz-kin-sec') || $('people-kin-h') || $('people-following');
      if (!anchor) return;
      anchor.parentNode.insertBefore(host, anchor);
    }
    var m = me(); if (!m) { host.innerHTML = ''; return; }
    try {
      if (window.loadBlocks) await loadBlocks();
      var got = await Promise.all([friends(true),
        pageAll(function () { return sb().from('follows').select('follower_id,created_at').eq('following_id', m.id).order('created_at', { ascending: false }); }, 3000),
        followingOf(m.id),
        (window.Cloud && Cloud.fetchProfile ? Cloud.fetchProfile(m.id).catch(function () { return null; }) : null)]);
      var fl = got[0] || [], mineF = {};
      (got[2] || []).forEach(function (r) { mineF[r.following_id] = 1; });
      var waiting = (got[1] || []).filter(function (r) { return !mineF[r.follower_id] && !(window.isBlocked && isBlocked(r.follower_id)); }).slice(0, 30);
      var profs = {};
      if (waiting.length) {
        var pr = await sb().from('profiles').select('id,username,avatar_url').in('id', waiting.map(function (r) { return r.follower_id; }));
        ((pr && pr.data) || []).forEach(function (p) { profs[p.id] = p; });
      }
      var html = '';
      if (waiting.length) html += '<div class="pz-sec"><h3 class="pz-h">Follows you <span class="pz-n pz-n-hot">' + waiting.length + '</span></h3><div class="pz-list sx-pp-req">' + waiting.map(function (r) {
        var p = profs[r.follower_id] || { id: r.follower_id, username: 'someone' };
        return '<div class="pz-row sx-pp-row"><button type="button" class="sx-pp-who" data-go="user" data-uid="' + E(p.id) + '"><img class="pz-av" src="' + E(av(p)) + '" alt=""><span class="pz-id"><span class="nm">' + E(p.username) + '</span><span class="ar">Followed you ' + E(ago(r.created_at)) + '</span></span></button><button type="button" class="pz-follow pz-follow-p" data-sx-fb2="' + E(p.id) + '">Follow back</button></div>';
      }).join('') + '</div></div>';
      if (fl.length) {
        html += '<div class="pz-sec"><h3 class="pz-h">Friends <span class="pz-n">' + fl.length + '</span></h3><div class="pz-strip sx-pp-fr">' + fl.map(function (p) {
          return '<button type="button" class="sx-rc pz-fr" data-go="user" data-uid="' + E(p.id) + '"><span class="sx-av"><img src="' + E(av(p)) + '" alt=""></span><span class="sx-rc-n">' + E(p.username) + '</span></button>';
        }).join('') +
          '<button type="button" class="sx-rc pz-fr pz-fr-add" data-sx-pp-invite aria-label="Invite a friend"><span class="sx-av">' + IC_PLUS + '</span><span class="sx-rc-n">Invite</span></button>' +
          '</div></div>';
      } else {
        html += friendsEmpty(got[3]);
      }
      host.innerHTML = html;
    } catch (e) { report('social people', { e: String(e && e.message || e) }); host.innerHTML = ''; }
  }
  document.addEventListener('click', async function (e) {
    var b = e.target.closest && e.target.closest('[data-sx-fb2]'); if (!b) return;
    b.disabled = true;
    var r = await Cloud.follow(b.getAttribute('data-sx-fb2'));
    if (r && r.error) { b.disabled = false; toast('Couldn’t follow just now'); return; }
    buzz('good'); b.textContent = 'Friends'; b.classList.add('done');
    friendsCache.at = 0;
    setTimeout(function () { if (window.renderPeople) window.renderPeople(); }, 900);
  });
  document.addEventListener('click', function (e) {
    if (!e.target.closest) return;
    if (e.target.closest('[data-sx-pp-invite]')) invite();
    if (e.target.closest('[data-pz-goinvite]')) { peopleTab('invite'); try { window.scrollTo(0, 0); } catch (err) {} }
  });
  var _rp = window.renderPeople;
  if (typeof _rp === 'function') window.renderPeople = function () { var p = _rp.apply(this, arguments); renderPeopleTop(); return p; };

  /* ================================================================ invites */
  async function invite() {
    var code = '';
    try { if (on()) { var r = await sb().rpc('referral_my_code'); code = r && r.data || ''; } } catch (e) {}
    // No code (signed out, or the read failed): the App Store listing, not the website.
    var url = code && window.Reach ? Reach.link(code) : APP_STORE;   // /i/<code>: opens the app where installed
    var text = 'Rate albums with me on VINALL.' + (code ? ' My invite code is ' + code + '.' : '');
    shareOut({ title: 'VINALL', text: text, url: url });
  }
  /* Native share sheet where there is one; otherwise copy. */
  async function shareOut(p) {
    try {
      if (window.Native && Native.on && window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.Share) { await Capacitor.Plugins.Share.share({ title: p.title, text: p.text, url: p.url, dialogTitle: p.title }); return; }
      if (navigator.share) { await navigator.share({ title: p.title, text: p.text, url: p.url }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    if (!navigator.clipboard) { toast(p.url); return; }
    navigator.clipboard.writeText(p.url).then(function () { toast('Link copied', { ok: true }); }).catch(function () { toast(p.url); });
  }
  var myCode = null;
  async function refCode() {
    if (myCode !== null || !on()) return myCode || '';
    try { var r = await sb().rpc('referral_my_code'); myCode = (r && r.data) || ''; } catch (e) { myCode = ''; }
    return myCode;
  }
  function withRef(url, code) { return code ? url + (url.indexOf('?') === -1 ? '?' : '&') + 'ref=' + encodeURIComponent(code) : url; }
  async function shareItem(it) {
    var code = await refCode();
    var url = it.kind === 'song' ? songLink(it) : (window.ShareLinks ? ShareLinks.album(it.id, it.name, it.artist) : location.origin + '/?album=' + encodeURIComponent(it.id));
    shareOut({ title: it.name, text: it.name + (it.artist ? ' by ' + it.artist : '') + ', on VINALL', url: withRef(url, code) });
  }
  // Song link: /s/<id> page (api/share.js) with the album as the open target.
  function songLink(s) {
    var base = 'https://' + ((window.Native && Native.host) || location.host);
    var q = new URLSearchParams({ n: s.name || '', ar: s.artist || '' });
    if (s.album_id) q.set('al', s.album_id);
    return base + '/s/' + encodeURIComponent(s.id || '0') + '?' + q.toString();
  }

  /* ================================================================ public */
  var Social = window.Social = {
    NOTES: NOTES,
    openSheet: openSheet, closeSheet: closeSheet,
    renderInbox: renderInbox,
    profileActions: profileActions, wireProfile: wireProfile,
    renderArtist: renderArtist, paintCtx: paintCtx,
    invite: invite, shareOut: shareOut, songLink: songLink, shareItem: shareItem,
    friends: friends, toast: toast,
    litSong: function (name) { pendingSong = { name: name }; watchSong(); },
    peopleTab: peopleTab,
    _fold: fold
  };

  /* The artist page behaves like the album page in the tab bar: it keeps lit
     the place that opened it, never becomes a place's remembered page, and
     never breaks a run of history (assets/shell.js is left untouched). */
  (function () {
    var nt = window.navTabFor;
    if (typeof nt === 'function') window.navTabFor = function (m) { return nt(m === 'artist' ? 'album-detail' : m); };
    var Sh = window.Shell;
    if (Sh && Sh.placeOf) { var po = Sh.placeOf; Sh.placeOf = function (m) { return m === 'artist' ? null : po.call(Sh, m); }; }
    if (Sh && Sh.lastIn) { var li = Sh.lastIn; Sh.lastIn = function (p) { var v = li.call(Sh, p); return v === 'artist' ? p : v; }; }
  })();

  // The album page: paint the strip each time a record opens.
  var _open = window.openAlbum;
  if (typeof _open === 'function') {
    window.openAlbum = function (meta, fromHistory) {
      var p = _open.apply(this, arguments);
      setTimeout(paintCtx, 0);
      return p;
    };
  }
  deepNotif();
})();
