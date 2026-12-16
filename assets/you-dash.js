/* YOU — your own profile under UI2 (redesign 2026-12-11).

   One scrolling page, top to bottom:
     identity (photo + frame, name + flair, badges, tag, bio)
     numbers: Albums, Songs, Followers/Following (VX_QUIET: only when not zero), Day streak
     Edit profile / Share
     Favourites: a shelf of your Top 3 albums and top songs (#view-favourites)
     Calendar: drawn by assets/cal/cal.js (.cal-you, outside #profile-body)
     Your Music (Ratings), About You (with its three figures), Achievements, App Icon
       (Music Passport now lives inside About You)
     Friends (mutual follows, Social.friends), Spotify (the export import, crate_spotify_v1)
     Shop banner, then the ∞ card (assets/inf/inf.js, #inf-profile)

   Calendar and the ∞ card belong to their own modules and live outside #profile-body,
   so nothing here moves them: ui2-you.css lays #view-profile out as one column and
   places every block with `order`. Replay (off for this release) and purchased
   records / net worth are not on this page.

   drawProfile() in index.html still builds the blocks for the pages inside You
   (Favourites, Lists, About You numbers) and wires #prof-edit, #prof-share and the
   follower counts by id; this file draws the page and routes its taps. Somebody
   else's profile and the classic UI are untouched. */
(function () {
  'use strict';
  function $(id) { return document.getElementById(id); }
  function u2() { return document.documentElement.classList.contains('u2'); }
  function e(s) { return window.esc ? window.esc(s) : String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function th(u, px) { return window.thumb ? window.thumb(u, px) : u; }
  function nf(v) { v = Number(v) || 0; return v >= 1e6 ? (Math.round(v / 1e5) / 10) + 'M' : v >= 100000 ? Math.round(v / 1000) + 'k' : v >= 10000 ? (Math.round(v / 100) / 10) + 'k' : v.toLocaleString('en-GB'); }
  function plural(n, a, b) { return nf(n) + ' ' + (n === 1 ? a : (b || a + 's')); }
  function ls(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (x) { return null; } }
  function viewingOther() { try { var u = new URLSearchParams(location.search).get('u'); var me = window.Cloud && Cloud.getUser && Cloud.getUser(); return !!(u && (!me || me.id !== u)); } catch (x) { return false; } }
  function report(m, d) { if (window.reportIssue) try { reportIssue(m, d); } catch (x) {} }

  /* One weight (1.8), one box (24). */
  var G = {
    albums: '<path d="M4 6.5h16M4 12h16M4 17.5h9"/><path d="m16.8 15.4 1.1 2.2 2.4.35-1.75 1.7.41 2.4-2.16-1.13-2.16 1.13.41-2.4-1.75-1.7 2.42-.35z" fill="currentColor" stroke="none"/>',
    about: '<circle cx="12" cy="8.4" r="3.6"/><path d="M4.8 20.2c.9-3.6 3.7-5.6 7.2-5.6s6.3 2 7.2 5.6"/>',
    achievements: '<path d="M12 3.4l2.2 1.7 2.7-.2.9 2.6 2.3 1.5-.8 2.6.8 2.6-2.3 1.5-.9 2.6-2.7-.2L12 20.6l-2.2-1.7-2.7.2-.9-2.6-2.3-1.5.8-2.6-.8-2.6 2.3-1.5.9-2.6 2.7.2z"/><path d="m8.9 12.1 2.1 2.1 4.1-4.3"/>',
    rewards: '<path d="M5 9.2h14l-1.1 10.3H6.1z"/><path d="M8.8 9.2V7.6a3.2 3.2 0 0 1 6.4 0v1.6"/>',
    friends: '<circle cx="9" cy="8.6" r="3.2"/><path d="M3.4 19.4c.7-3.2 2.9-5 5.6-5s4.9 1.8 5.6 5"/><path d="M15.6 5.6a3.1 3.1 0 0 1 0 6M17.4 14.6c1.8.6 3 2.2 3.4 4.8"/>',
    ok: '<path d="M5 12.5l4.3 4.3L19 7"/>',
    imp: '<path d="M12 3.8v10.4M7.8 10l4.2 4.2 4.2-4.2"/><path d="M4.6 15.2v2.6a2.4 2.4 0 0 0 2.4 2.4h10a2.4 2.4 0 0 0 2.4-2.4v-2.6"/>',
    edit: '<path d="M14.8 5.2l4 4L8.6 19.4H4.6v-4z"/><path d="M12.8 7.2l4 4"/>',
    share: '<path d="M12 3.8v11M8.2 7.4 12 3.6l3.8 3.8"/><path d="M7.4 11H6v8.8h12V11h-1.4"/>',
    flame: '<path d="M12.2 3.2c.4 3-1.6 4.6-3.1 6.4C7.8 11.1 7 12.6 7 14.6A5 5 0 0 0 12 19.8a5 5 0 0 0 5-5.1c0-2.3-1.2-3.7-2-4.9-.2 1.3-.8 2.2-1.7 2.6.4-2.8-.2-6.2-1.1-9.2z" fill="currentColor" stroke="none"/>',
    plus: '<path d="M12 6v12M6 12h12"/>',
    disc: '<circle cx="12" cy="12" r="8.2"/><circle cx="12" cy="12" r="2.3"/>',
    chev: '<path d="m9.5 5.5 6.5 6.5-6.5 6.5"/>'
  };
  function ico(k, cls) { return '<svg class="' + (cls || 'yd-g') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + G[k] + '</svg>'; }
  var CHEV = ico('chev', 'yd-chev');

  function on() { return u2() && !viewingOther(); }

  function claimable() {
    try { var n = document.querySelector('nav.modes button[data-mode="profile"] .nav-badge, nav.modes button[data-mode="profile"] [data-badge]'); var t = n && parseInt(n.textContent, 10); return t > 0 ? t : 0; } catch (x) { return 0; }
  }
  function wallet() { try { return (window.Wallet && Wallet.get && Wallet.get()) || null; } catch (x) { return null; } }

  /* ---- Favourites: one shelf, Top 3 albums first, then your top songs ---- */
  function shelf(p, d) {
    var seen = {}, items = [];
    function add(t, kind) {
      var k = t && (kind + ':' + (t.id || (t.name + '|' + t.artist)));
      if (!t || !t.art || seen[k]) return;
      seen[k] = 1; items.push(t);
      if (window.Rights && Rights.ON && Rights.rememberArtwork) try { Rights.rememberArtwork(t, kind); } catch (x) {}
    }
    (p.top3 || []).forEach(function (t) { add(t, 'album'); });
    (d.topNow || []).forEach(function (t) { add(t, 'song'); });
    (d.topAll || []).forEach(function (t) { add(t, 'song'); });
    items = items.slice(0, 10);
    var body = items.length
      ? items.map(function (t) {
          return '<span class="yd-sl"><img src="' + e(th(t.art, 320)) + '" alt="" decoding="async" loading="lazy" onerror="this.style.visibility=\'hidden\'"></span>';
        }).join('') + (items.length < 3 ? '<span class="yd-sl yd-sl-add">' + ico('plus', 'yd-plus') + '</span>' : '')
      : '<span class="yd-sl yd-sl-add">' + ico('plus', 'yd-plus') + '</span><span class="yd-fav-empty">Your top albums and songs live here.</span>';
    return '<section class="yd-favs">' +
      '<button type="button" class="yd-fav yd-sh" data-yd-go="favourites"><b>Favourites</b><small>' + (items.length ? 'See all' : 'Add') + CHEV + '</small></button>' +
      '<button type="button" class="yd-shelf' + (items.length ? '' : ' is-empty') + '" data-yd-go="favourites" aria-label="Open Favourites">' + body + '</button>' +
    '</section>';
  }

  /* ---- Your Music: the four records you rated last, flat and unaltered (an empty square holds a place) ---- */
  function recent() {
    var A = {}; try { A = window.loadAlbums ? loadAlbums() : {}; } catch (x) {}
    var l = Object.keys(A).map(function (k) { return A[k]; }).filter(function (a) { return a && a.art && typeof a.score === 'number'; })
      .sort(function (x, y) { return Math.max(y.ratedAt || 0, y.savedAt || 0) - Math.max(x.ratedAt || 0, x.savedAt || 0); }).slice(0, 4);
    var cells = [0, 1, 2, 3].map(function (i) {
      var a = l[i]; if (!a) return '<i></i>';
      if (window.Rights && Rights.ON && Rights.rememberArtwork) try { Rights.rememberArtwork(a, 'album'); } catch (x) {}
      return '<i><img src="' + e(th(a.art, 160)) + '" alt="" decoding="async" loading="lazy" onerror="this.style.visibility=\'hidden\'"></i>';
    }).join('');
    return '<span class="yd-mosaic' + (l.length ? '' : ' is-empty') + '" aria-hidden="true">' + cells + '</span>';
  }

  /* ---- Friends (mutual follows). Drawn from the last answer, refreshed behind it. ---- */
  var fr = { list: null, at: 0, busy: false, uid: null };
  function friendsHtml() {
    var l = fr.list;
    if (l === null) return '<button type="button" class="yd-card yd-friends is-loading" data-yd-go="people" aria-label="Friends">' + ico('friends', 'yd-ci') + '<span class="yd-ct"><b>Friends</b></span><span class="yd-stack" aria-hidden="true"><i></i><i></i><i></i></span></button>';
    if (!l.length) return '<div class="yd-card yd-friends is-empty">' + ico('friends', 'yd-ci') +
      '<span class="yd-ct"><b>Friends</b><small>Follow each other to send music.</small></span>' +
      '<span class="yd-btns"><button type="button" class="yd-btn" data-yd-go="people">Find people</button><button type="button" class="yd-btn is-q" data-yd-act="invite">Invite</button></span></div>';
    var show = l.slice(0, 3), more = l.length - show.length;
    var faces = show.map(function (p) { return '<i>' + (window.Avatar ? Avatar.html(p, { cls: 'yd-face' }) : '<img class="yd-face" src="' + e(p.avatar_url || '') + '" alt="">') + '</i>'; }).join('') + (more > 0 ? '<i class="yd-more">+' + nf(more) + '</i>' : '');
    var line = l.map(function (p) { return p.username; }).join(', ');
    return '<button type="button" class="yd-card yd-friends" data-yd-go="people">' + ico('friends', 'yd-ci') +
      '<span class="yd-ct"><b>Friends <em>' + nf(l.length) + '</em></b><small>' + e(line) + '</small></span>' +
      '<span class="yd-stack" aria-hidden="true">' + faces + '</span></button>';
  }
  function loadFriends(host) {
    var me = window.Cloud && Cloud.getUser && Cloud.getUser();
    if (!me || !window.Social || !Social.friends || fr.busy) return;
    if (fr.uid !== me.id) { fr.list = null; fr.uid = me.id; }
    if (fr.list && Date.now() - fr.at < 60000) return;
    fr.busy = true;
    Promise.resolve(window.loadBlocks ? loadBlocks() : null).catch(function () {})
      .then(function () { return Social.friends(); })
      .then(function (l) { fr.list = l || []; fr.at = Date.now(); })
      .catch(function (x) { report('You: friends failed', { e: String(x && x.message || x) }); if (fr.list === null) fr.list = []; })
      .then(function () {
        fr.busy = false;
        var cur = document.querySelector('#view-profile .yd .yd-friends');
        if (cur) cur.outerHTML = friendsHtml();
      });
  }

  /* ---- Spotify: the data-export import (not an account link) ---- */
  function spotifyHtml() {
    var st = ls('crate_spotify_v1') || {}, imp = st.imported || {};
    var keys = Object.keys(imp), albums = keys.filter(function (k) { return /^spotify:album:/.test(k); }).length, songs = keys.length - albums;
    var liked = 0; try { var L = window.loadLikedSongs ? loadLikedSongs() : {}; Object.keys(L || {}).forEach(function (k) { if (L[k] && L[k].from === 'spotify') liked++; }); } catch (x) {}
    var paused = !!(st.job && st.job.items && st.job.items.length);
    var mark = '<span class="yd-sp-ic" aria-hidden="true">' + ico('imp', 'yd-g') + '</span>';
    if (st.importedAt && (keys.length || liked)) {
      mark = '<span class="yd-sp-ic" aria-hidden="true">' + ico('ok', 'yd-g') + '</span>';
      var bits = [];
      if (songs + liked) bits.push(plural(Math.max(songs, liked), 'song'));
      if (albums) bits.push(plural(albums, 'album'));
      /* Imported: the songs are rated on For You's Spotify section (1.0.2 final, owner).
         An import of albums only still goes to Your music, where albums are rated. */
      var toFy = songs + liked > 0;
      return '<button type="button" class="yd-card yd-sp is-on" ' + (toFy ? 'data-yd-act="fyspotify"' : 'data-yd-go="yourmusic"') + '>' + mark +
        '<span class="yd-ct"><b>Spotify imported</b><small>' + e(bits.join(' · ')) + '</small></span>' +
        '<span class="yd-pill-s">' + (toFy ? 'Rate songs' : 'Rate them') + '</span></button>';
    }
    var waiting = st.requestedAt && !st.importedAt;
    var s = paused ? 'Your import is paused.' : waiting ? 'Your Spotify file is on its way.' : 'Liked songs, saved albums and playlists';
    return '<button type="button" class="yd-card yd-sp" data-yd-act="spotify">' + mark +
      '<span class="yd-ct"><b>' + (paused || waiting ? 'Spotify' : 'Bring in your Spotify') + '</b><small>' + s + '</small></span>' +
      '<span class="yd-pill-s">' + (paused ? 'Resume' : waiting ? 'Drop it in' : 'Import') + '</span></button>';
  }

  /* ---- App Icon: the icon on this device, opening the existing App Icon page ----
     Shown only where that page is offered (AppIcons.offered(): the entitlement seam's rule,
     so 13-17 non-members and builds without Entitlements get no tile and no hole). */
  function aicOn() { try { return !!(window.AppIcons && AppIcons.offered && AppIcons.offered()); } catch (x) { return false; } }
  function aicHtml() {
    var st = {}; try { st = AppIcons.state(); } catch (x) {}
    var cur = (AppIcons.ICONS || []).filter(function (i) { return i.id === st.id; })[0] || (AppIcons.ICONS || [])[0] || { id: 'default', name: 'VINALL' };
    return '<button type="button" class="yd-t yd-t-aic" data-aic-open="you" style="--h:#ff375f" aria-label="App Icon: ' + e(cur.name) + '">' +
      '<img class="yd-aic" src="' + e(AppIcons.src(cur.id)) + '" width="34" height="34" alt="" decoding="async"><b>App Icon</b></button>';
  }
  function repaintAic() {
    var g = document.querySelector('#view-profile .yd .yd-grid'); if (!g) return;
    var t = g.querySelector('.yd-t-aic'), want = aicOn();
    if (want && t) { var n = aicHtml(); if (t.outerHTML !== n) t.outerHTML = n; }
    else if (want !== !!t && shown('view-profile')) draw();   // tile appears or goes: one serialised redraw
  }
  window.addEventListener('vinall:appicon', repaintAic);
  window.addEventListener('vinall:entitlement', function () { setTimeout(repaintAic, 0); });

  /* Distinct artists across rated albums and songs: StatsCore's count, so the You tile and About You always agree. */
  function artistCount() {
    try { return window.StatsCore ? StatsCore.all(window.loadAlbums ? loadAlbums() : {}, window.loadSongs ? loadSongs() : {}).counts.artists : 0; } catch (x) { return 0; }
  }

  /* The identity block (photo + frame, name + flair, badges + tag, bio). Shared with somebody else's profile
     (visit, below) so the two read as the same page: 1.0.2 device fix, profile consistency. */
  function headHtml(d, p) {
    var who = { id: p.id, username: p.username, avatar_url: p.avatar_url };
    return '<div class="yd-head">' +
        '<span class="pa-wrap yd-av' + e(d.frameCls || '') + '">' + (window.Avatar ? Avatar.html(who, { cls: 'prof-avatar' }) : '<img class="prof-avatar" src="' + e(p.avatar_url || '') + '" alt="">') + '</span>' +
        '<div class="yd-id">' +
          '<div class="prof-name yd-name' + (String(p.username || '').length > 15 ? ' yd-long' : '') + '"><span class="' + e((d.flairCls || '').trim()) + '">' + e(p.username || 'you') + '</span></div>' +
          (d.badgesHtml || d.tagHtml ? '<div class="yd-marks">' + (d.badgesHtml || '') + (d.tagHtml || '') + '</div>' : '') +
          (p.bio ? '<div class="yd-bio">' + e(p.bio) + '</div>' : '') +
        '</div>' +
      '</div>';
  }
  function visit(d) {
    var p = d.prof || {};
    var tone = window.Avatar && Avatar.tone ? Avatar.tone(p.id) : null;
    var st = (tone ? '--yd-tone:' + tone[0] + ';--yd-tone2:' + tone[1] + ';' : '') + (d.bannerGradient ? '--yd-banner:' + e(d.bannerGradient) + ';' : '');
    return '<div class="yd yd-visit' + (d.bannerGradient ? ' yd-has-banner' : '') + '"' + (st ? ' style="' + st + '"' : '') + '>' + headHtml(d, p) + '</div>';
  }

  /* d: everything drawProfile already has in hand. */
  function html(d) {
    var p = d.prof || {};
    var w = wallet() || {};
    var streak = Number(w.login_streak != null ? w.login_streak : p.login_streak) || 0;
    var discs = w.discs != null ? Number(w.discs) : null;
    var claim = claimable();
    var who = { id: p.id, username: p.username, avatar_url: p.avatar_url };
    var tone = window.Avatar && Avatar.tone ? Avatar.tone(p.id) : null;
    var st = (tone ? '--yd-tone:' + tone[0] + ';--yd-tone2:' + tone[1] + ';' : '') + (d.bannerGradient ? '--yd-banner:' + e(d.bannerGradient) + ';' : '');
    var Q = !!window.VX_QUIET;
    // VX_QUIET (1.0.2): a zero follower/following count is left out; non-zero is shown and opens the list.
    var stats = [
      '<button type="button" class="yd-st" data-yd-go="albums"><b>' + nf(d.nAlbums) + '</b><span>' + (d.nAlbums === 1 ? 'Album' : 'Albums') + '</span></button>',
      '<button type="button" class="yd-st" data-yd-go="songs"><b>' + nf(d.nSongs) + '</b><span>' + (d.nSongs === 1 ? 'Song' : 'Songs') + '</span></button>'
    ];
    if (d.followers || !Q) stats.push('<button type="button" class="yd-st" id="stat-followers"><b>' + nf(d.followers) + '</b><span>' + (d.followers === 1 ? 'Follower' : 'Followers') + '</span></button>');
    if (d.following || !Q) stats.push('<button type="button" class="yd-st" id="stat-following"><b>' + nf(d.following) + '</b><span>Following</span></button>');
    stats.push('<div class="yd-st yd-streak' + (streak ? ' is-lit' : '') + '"><b>' + nf(streak) + (streak ? ico('flame', 'yd-fl') : '') + '</b><span>Day streak</span></div>');
    var flat = window.Rights && Rights.ON;
    var native = window.Native && Native.on;
    var aic = aicOn(), nArtists = artistCount();
    return '<div class="yd' + (d.bannerGradient ? ' yd-has-banner' : '') + (flat ? ' yd-flat' : '') + '"' + (st ? ' style="' + st + '"' : '') + '>' +
      headHtml(d, p) +
      '<div class="yd-stats" data-n="' + stats.length + '">' + stats.join('') + '</div>' +
      '<div class="yd-acts">' +
        '<button type="button" class="yd-pill" id="prof-edit">' + ico('edit', 'yd-gs') + 'Edit profile</button>' +
        '<button type="button" class="yd-pill" id="prof-share" aria-label="' + (native ? 'Share profile' : 'Copy share link') + '">' + ico('share', 'yd-gs') + (native ? 'Share' : 'Copy link') + '</button>' +
      '</div>' +
      spotifyHtml() +
      shelf(p, d) +
      '<nav class="yd-grid' + (aic ? '' : ' yd-grid-3') + '" aria-label="Your VINALL">' +
        '<button type="button" class="yd-t yd-t-music" data-yd-go="albums" style="--h:#ff9f0a">' + recent() + '<span class="yd-tl">' + ico('albums') + '<b>Your Music</b></span></button>' +
        '<button type="button" class="yd-t yd-t-about" data-yd-go="about" style="--h:#bf5af2"><span class="yd-tl">' + ico('about') + '<b>About You</b></span>' +
          '<span class="yd-abn"><span><b>' + nf(d.nAlbums) + '</b>' + (d.nAlbums === 1 ? 'Album' : 'Albums') + '</span><span><b>' + nf(d.nSongs) + '</b>' + (d.nSongs === 1 ? 'Song' : 'Songs') + '</span><span><b>' + nf(nArtists) + '</b>' + (nArtists === 1 ? 'Artist' : 'Artists') + '</span></span></button>' +
        '<button type="button" class="yd-t" data-yd-go="achievements" style="--h:#ffb340"><span class="yd-gi">' + ico('achievements') +
          (claim ? '<em class="yd-badge" aria-label="' + claim + ' ready to claim">' + claim + '</em>' : '') + '</span><b>Achievements</b></button>' +
        (aic ? aicHtml() : '') +
      '</nav>' +
      friendsHtml() +
      '<button type="button" class="yd-shop" data-yd-go="rewards">' +
        '<span class="yd-shop-ic">' + ico('rewards', 'yd-g') + '</span><b>Shop</b>' +
        (discs != null ? '<span class="yd-shop-n">' + ico('disc', 'yd-gd') + nf(discs) + '</span>' : '') + CHEV +
      '</button>' +
    '</div>';
  }

  /* One click handler for the page: destinations go through goToView, like every segmented bar. */
  function wire(host) {
    loadFriends(host);
    if (host._ydWired) return;
    host._ydWired = true;
    host.addEventListener('click', function (ev) {
      var a = ev.target.closest('[data-yd-act]');
      if (a && host.contains(a)) {
        if (window.buzz) try { buzz('select'); } catch (x) {}
        if (a.dataset.ydAct === 'spotify') { if (window.SpotifyBridge && SpotifyBridge.open) SpotifyBridge.open(); else if (window.goToView) goToView('yourmusic'); }
        else if (a.dataset.ydAct === 'fyspotify') {
          if (window.ForYou && ForYou.openSection) ForYou.openSection('import');
          else if (window.goToView) goToView('foryou');
        }
        else if (a.dataset.ydAct === 'invite' && window.Social && Social.invite) Promise.resolve(Social.invite()).catch(function (x) { report('You: invite failed', { e: String(x) }); });
        return;
      }
      var b = ev.target.closest('[data-yd-go]'); if (!b || !host.contains(b)) return;
      if (window.buzz) try { buzz('select'); } catch (x) {}
      var m = b.dataset.ydGo;
      if (window.goToView) goToView(m); else if (window.setMode) setMode(m);
    });
  }
  // A Spotify import finishing in another tab repaints its card.
  function repaintLive() {
    var sp = document.querySelector('#view-profile .yd .yd-sp'); if (!sp) return;
    var n = spotifyHtml(); if (sp.outerHTML !== n) sp.outerHTML = n;
  }
  window.addEventListener('storage', function (ev) { if (!ev.key || ev.key === 'crate_spotify_v1') repaintLive(); });

  /* Where the panels that used to sit under the profile go. Moved once; their
     renderers find them by id wherever they are. */
  function relocate() {
    if (!u2()) return;
    var li = $('listening-import'), ym = $('view-yourmusic');
    if (li && ym && li.parentNode !== ym) ym.appendChild(li);
    var ad = $('admin-stats'), ab = $('view-about'), slot = $('ab-admin');
    if (ad && slot && ad.parentNode !== slot) slot.appendChild(ad);
    else if (ad && ab && !slot && ad.parentNode !== ab) ab.appendChild(ad);
  }

  /* A child page reached directly (a reload, a link) fills itself from the
     profile, which renders from the session copy. */
  function shown(id) { var v = $(id); return !!(v && v.style.display !== 'none' && v.offsetParent !== null); }
  /* One profile draw at a time from here: each renderProfile() cancels the one
     before it, so asking again while one is in flight would never finish. */
  var drawing = null;
  function draw() {
    if (drawing || !window.renderProfile) return;
    drawing = Promise.resolve(renderProfile()).catch(function () {}).then(function () { drawing = null; });
  }
  function onShow() {
    if (!u2()) return;
    relocate();
    var signed = window.Cloud && Cloud.getUser && Cloud.getUser();
    if (!signed) return;
    var needFav = (shown('view-favourites') && !($('fav-body') && $('fav-body').firstChild)) ||
      (shown('view-lists') && !($('lists-body') && $('lists-body').firstChild));
    var needNum = shown('view-about') && !($('ab-numbers') && $('ab-numbers').firstChild);
    if (needFav || needNum) draw();
    if (shown('view-profile')) {
      repaintLive(); var h = document.querySelector('#view-profile .yd'); if (h) loadFriends(h);
      // The tile shows the icon iOS reports, not the default: ask once, the vinall:appicon answer repaints it.
      if (aicOn()) try { if (!AppIcons.state().known) AppIcons.refresh(); } catch (x) {}
    }
    if (shown('view-yourmusic') && window.renderListeningImport) { try { renderListeningImport(); } catch (x) {} }
    if (shown('view-about') && window.renderAdminStats && !($('admin-stats') && $('admin-stats').firstChild)) { try { renderAdminStats(); } catch (x) {} }
  }
  function boot() {
    relocate();
    ['view-favourites', 'view-lists', 'view-about', 'view-yourmusic', 'view-profile'].forEach(function (id) {
      var v = $(id); if (v) new MutationObserver(function () { setTimeout(onShow, 0); }).observe(v, { attributes: true, attributeFilter: ['style'] });
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();

  // fit() went with the fixed-height dashboard; a no-op for any caller that still asks.
  window.YouDash = { on: on, html: html, visit: visit, wire: wire, relocate: relocate, fit: function () {} };
})();
