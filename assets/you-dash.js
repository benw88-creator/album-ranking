/* YOU — the personal dashboard (UI2, your own profile only; 2026-12-06).

   The You page is one screen that never scrolls: who you are (photo, name,
   badges, tag, bio), four numbers, one way in to your favourites, and a tile
   for every place inside You. Everything that used to stack under the header
   moved one tap away instead of being deleted:

     Favourites (#view-favourites, pushed page, assets/favourites.js) — favourite
       artist, Top 3 albums, Top 5 right now, Top 10 of all time, nothing else
     Ratings › Lists (#view-lists) — your lists and Listened to (liked songs
       are Ratings › Liked)
     About You — your Statistics (lifetime Discs, net worth, best streak,
       arcade numbers, completionist, lists) under the insights, and the admin
       panel for the admin
     Your music — Your listening (the Spotify import)
     Settings — Delete my account (it was duplicated at the foot of Profile)

   drawProfile() in index.html still builds every block and wires it; this
   file only decides where each one lands. Somebody else's profile, and the
   classic UI, are untouched. */
(function () {
  'use strict';
  function $(id) { return document.getElementById(id); }
  function u2() { return document.documentElement.classList.contains('u2'); }
  function e(s) { return window.esc ? window.esc(s) : String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function th(u, px) { return window.thumb ? window.thumb(u, px) : u; }
  function nf(v) { v = Number(v) || 0; return v >= 100000 ? Math.round(v / 1000) + 'k' : v >= 10000 ? (Math.round(v / 100) / 10) + 'k' : v.toLocaleString('en-GB'); }
  function viewingOther() { try { var u = new URLSearchParams(location.search).get('u'); var me = window.Cloud && Cloud.getUser && Cloud.getUser(); return !!(u && (!me || me.id !== u)); } catch (x) { return false; } }

  /* Glyphs drawn for this page, one weight (1.8) and one box (24), so eight
     tiles read as one set. */
  var G = {
    albums: '<path d="M4 6.5h16M4 12h16M4 17.5h9"/><path d="m16.8 15.4 1.1 2.2 2.4.35-1.75 1.7.41 2.4-2.16-1.13-2.16 1.13.41-2.4-1.75-1.7 2.42-.35z" fill="currentColor" stroke="none"/>',
    collection: '<circle cx="12" cy="12" r="8.6"/><circle cx="12" cy="12" r="2.4"/><path d="M12 5.6a6.4 6.4 0 0 1 6.4 6.4" opacity=".55"/>',
    about: '<circle cx="12" cy="8.4" r="3.6"/><path d="M4.8 20.2c.9-3.6 3.7-5.6 7.2-5.6s6.3 2 7.2 5.6"/>',
    replay: '<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3"/><path d="M4.2 4.4v3.1h3.1"/><path d="M10.4 9.4v5.2l4.3-2.6z" fill="currentColor" stroke="none"/>',
    achievements: '<path d="M7.5 4.5h9v4.2a4.5 4.5 0 0 1-9 0z"/><path d="M7.5 6.2H5a2.5 2.5 0 0 0 2.6 3.2M16.5 6.2H19a2.5 2.5 0 0 1-2.6 3.2"/><path d="M12 13.2v3.3M8.8 19.6h6.4M9.8 16.5h4.4v3.1H9.8z"/>',
    passport: '<circle cx="12" cy="12" r="8.4"/><path d="M3.6 12h16.8M12 3.6c2.3 2.4 3.4 5.2 3.4 8.4s-1.1 6-3.4 8.4c-2.3-2.4-3.4-5.2-3.4-8.4s1.1-6 3.4-8.4z"/>',
    yourmusic: '<path d="M9 17.6V6.8l10-2.2v10.8"/><circle cx="6.6" cy="17.6" r="2.4"/><circle cx="16.6" cy="15.4" r="2.4"/>',
    rewards: '<path d="M5 9.2h14l-1.1 10.3H6.1z"/><path d="M8.8 9.2V7.6a3.2 3.2 0 0 1 6.4 0v1.6"/>',
    share: '<path d="M12 3.8v11M8.2 7.4 12 3.6l3.8 3.8"/><path d="M7.4 11H6v8.8h12V11h-1.4"/>',
    chev: '<path d="m9.5 5.5 6.5 6.5-6.5 6.5"/>'
  };
  function ico(k, cls) { return '<svg class="' + (cls || 'yd-g') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + G[k] + '</svg>'; }

  function on() { return u2() && !viewingOther(); }

  function claimable() {
    try { var n = document.querySelector('nav.modes button[data-mode="profile"] .nav-badge, nav.modes button[data-mode="profile"] [data-badge]'); var t = n && parseInt(n.textContent, 10); return t > 0 ? t : 0; } catch (x) { return 0; }
  }
  function discs() {
    try { var w = window.Wallet && Wallet.get && Wallet.get(); return w && w.discs != null ? Number(w.discs) : null; } catch (x) { return null; }
  }

  /* d: everything drawProfile already has in hand. */
  function html(d) {
    var p = d.prof || {};
    var tiles = [
      ['albums', 'Ratings', d.nAlbums || d.nSongs ? d.nAlbums + (d.nAlbums === 1 ? ' album' : ' albums') + ' · ' + d.nSongs + (d.nSongs === 1 ? ' song' : ' songs') : 'Rate your first album', '#ff9f0a'],
      ['collection', 'Records', d.netWorth ? 'Worth ' + nf(d.netWorth) + ' Discs' : 'Start your collection', '#64d2ff'],
      ['about', 'About You', d.nAlbums >= 15 ? 'Taste and numbers' : 'Your numbers', '#bf5af2'],
      ['replay', 'Replay', 'Your year', '#ff375f'],
      ['achievements', 'Achievements', claimable() ? claimable() + ' ready to claim' : 'Your milestones', '#ffb340'],
      ['passport', 'Music Passport', 'Your countries', '#40c8e0'],
      ['yourmusic', 'Your music', 'Rate your imports', '#30d158'],
      ['rewards', 'Shop', discs() != null ? nf(discs()) + ' Discs' : 'Themes and tags', '#ffd60a']
    ];
    /* One plain line saying what is inside (never a joined list of counts,
       which ran out of room), and the Top 3 as three flat sleeves side by
       side: no overlap, no rotation, the same in both catalogues. */
    var top = (p.top3 || []).filter(Boolean).slice(0, 3);
    var any = top.length || (d.topNow || []).length || (d.topAll || []).length || (p.fav_artist && p.fav_artist.name);
    var favSub = any ? 'Your artist, albums and songs' : 'Pick your artist, albums and songs';
    var sleeves = [0, 1, 2].map(function (i) {
      var t = top[i];
      if (t && window.Rights && Rights.ON && Rights.rememberArtwork) try { Rights.rememberArtwork(t, 'album'); } catch (x) {}
      return t && t.art ? '<span class="yd-sl"><img src="' + e(th(t.art, 160)) + '" alt="" decoding="async" onerror="this.style.visibility=\'hidden\'"></span>' : '<span class="yd-sl yd-sl-e"></span>';
    }).join('');
    var bio = p.bio ? '<div class="yd-bio">' + e(p.bio) + '</div>' : '';
    var who = { id: p.id, username: p.username, avatar_url: p.avatar_url };
    var tone = window.Avatar && Avatar.tone ? Avatar.tone(p.id) : null;
    /* the last measured height goes in with the markup, so a redraw never has a frame with a collapsed grid */
    var st = (lastRoom ? 'height:' + lastRoom + 'px;' : '') + (tone ? '--yd-tone:' + tone[0] + ';--yd-tone2:' + tone[1] + ';' : '') + (d.bannerGradient ? '--yd-banner:' + e(d.bannerGradient) + ';' : '');
    var flat = window.Rights && Rights.ON;   // Apple artwork is shown unaltered: no rotated sleeves in the Apple build
    return '<div class="yd' + (d.bannerGradient ? ' yd-has-banner' : '') + (lastRoom && lastRoom < 540 ? ' yd-tight' : '') + (flat ? ' yd-flat' : '') + '"' + (st ? ' style="' + st + '"' : '') + '>' +
      '<div class="yd-head">' +
        '<span class="pa-wrap yd-av' + e(d.frameCls || '') + '">' + (window.Avatar ? Avatar.html(who, { cls: 'prof-avatar' }) : '<img class="prof-avatar" src="' + e(p.avatar_url || '') + '" alt="">') + '</span>' +
        '<div class="yd-id">' +
          '<div class="prof-name yd-name' + (String(p.username || '').length > 15 ? ' yd-long' : '') + '"><span class="' + e((d.flairCls || '').trim()) + '">' + e(p.username || 'you') + '</span></div>' +
          (d.badgesHtml || d.tagHtml ? '<div class="yd-marks">' + (d.badgesHtml || '') + (d.tagHtml || '') + '</div>' : '') +
          bio +
        '</div>' +
      '</div>' +
      '<div class="yd-stats">' +
        '<button type="button" class="yd-st" data-yd-go="albums"><b>' + nf(d.nAlbums) + '</b><span>' + (d.nAlbums === 1 ? 'Album' : 'Albums') + '</span></button>' +
        '<button type="button" class="yd-st" data-yd-go="songs"><b>' + nf(d.nSongs) + '</b><span>' + (d.nSongs === 1 ? 'Song' : 'Songs') + '</span></button>' +
        '<button type="button" class="yd-st" id="stat-followers"><b>' + nf(d.followers) + '</b><span>Followers</span></button>' +
        '<button type="button" class="yd-st" id="stat-following"><b>' + nf(d.following) + '</b><span>Following</span></button>' +
      '</div>' +
      '<div class="yd-acts">' +
        '<button type="button" class="yd-pill" id="prof-edit">Edit profile</button>' +
        '<button type="button" class="yd-pill" id="prof-share" aria-label="' + (window.Native && Native.on ? 'Share profile' : 'Copy share link') + '">' + (window.Native && Native.on ? 'Share' : 'Copy link') + '</button>' +
      '</div>' +
      '<button type="button" class="yd-fav" data-yd-go="favourites">' +
        '<span class="yd-fav-t"><b>Favourites</b><small>' + e(favSub) + '</small></span>' +
        '<span class="yd-trio" aria-hidden="true">' + sleeves + '</span>' + ico('chev', 'yd-chev') +
      '</button>' +
      '<nav class="yd-grid" aria-label="Your VINALL">' + tiles.map(function (t) {
        return '<button type="button" class="yd-t" data-yd-go="' + t[0] + '" style="--h:' + t[3] + '">' + ico(t[0]) +
          '<span class="yd-tt"><b>' + t[1] + '</b><small>' + e(t[2]) + '</small></span></button>';
      }).join('') + '</nav>' +
    '</div>';
  }

  /* Fit: the dashboard takes exactly the height between its own top and the
     nav island (measured, so any island geometry and any iPhone works), and
     the tile grid shares out whatever that leaves. Nothing is clipped: the
     tiles have a floor, and the type steps down before they reach it. */
  function fit() {
    var yd = document.querySelector('#view-profile.has-yd .yd');
    if (!yd || !yd.offsetParent) return;
    var nav = document.querySelector('nav.modes');
    var top = yd.getBoundingClientRect().top;
    var vh = window.innerHeight || document.documentElement.clientHeight;
    /* offsetTop is the island's resting place, unaffected by its minimise/entrance transforms */
    var floor = nav && getComputedStyle(nav).display !== 'none' ? (nav.offsetTop || nav.getBoundingClientRect().top) : vh - 90;
    if (floor <= top || floor > vh + 1) floor = vh - 90;
    var room = Math.max(320, Math.floor(floor - top - 14));
    yd.style.height = room + 'px';
    lastRoom = room;
    yd.classList.toggle('yd-tight', room < 540);
  }
  var fq = 0, lastRoom = 0;
  var ft1 = 0, ft2 = 0, ft3 = 0;
  /* now, after layout, and again once the island has finished arriving (it
     animates in, and its resting place depends on the safe area) */
  function fitSoon() {
    cancelAnimationFrame(fq); fq = requestAnimationFrame(function () { requestAnimationFrame(fit); });
    clearTimeout(ft1); clearTimeout(ft2); clearTimeout(ft3); ft1 = setTimeout(fit, 450); ft2 = setTimeout(fit, 1300); ft3 = setTimeout(fit, 3000);
  }
  function watchNav() {
    var nav = document.querySelector('nav.modes');
    if (!nav || nav._ydFit) return;
    nav._ydFit = true;
    nav.addEventListener('transitionend', fitSoon);
    if (window.ResizeObserver) new ResizeObserver(fitSoon).observe(nav);
    new MutationObserver(function () { setTimeout(fit, 0); setTimeout(fit, 400); }).observe(nav, { attributes: true, attributeFilter: ['class', 'style'] });
  }
  window.addEventListener('resize', fitSoon);
  if (window.visualViewport) visualViewport.addEventListener('resize', fitSoon);
  document.addEventListener('vinall:avatar', fitSoon);

  /* One click handler for the page: the destinations go through the same
     goToView every segmented bar uses, so history and Back behave the same. */
  function wire(host) {
    watchNav(); fit(); fitSoon();
    if (host._ydWired) return;
    host._ydWired = true;
    if (window.ResizeObserver) new ResizeObserver(fitSoon).observe(host);
    host.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-yd-go]'); if (!b || !host.contains(b)) return;
      if (window.buzz) try { buzz('select'); } catch (x) {}
      var m = b.dataset.ydGo;
      if (window.goToView) goToView(m); else if (window.setMode) setMode(m);
      // Replay (1.01): the tile opens the yearly Replay itself, over its page.
      if (m === 'replay' && window.Replay && Replay.openYear) try { Promise.resolve(Replay.openYear()).catch(function (e) { if (window.reportIssue) reportIssue('Replay: open from You failed', { e: String(e) }); }); } catch (e) {}
    });
  }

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
    if (shown('view-profile')) fitSoon();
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

  window.YouDash = { on: on, html: html, wire: wire, relocate: relocate, fit: fitSoon };
})();
