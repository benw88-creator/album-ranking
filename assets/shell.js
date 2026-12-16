/* ================================================================
   SHELL — the redesign's structure layer.

   Five places (Home, Discover, Rate, Arcade, Profile). Every existing view
   still exists, keeps its id, its render function and its data; this file
   only decides which of the five places it belongs to, draws the segmented
   bar or the back bar on top of it, and owns the two new pieces: the Rate
   tab and the rating sheet.

   setMode() calls Shell.onMode(mode) after every switch and asks
   navTabFor(mode) which nav button to light. Nothing here renders a view's
   content; that stays where it was.
   ================================================================ */
(function () {
  'use strict';
  function $(id) { return document.getElementById(id); }
  function e(s) { return window.esc ? window.esc(s) : String(s == null ? '' : s); }
  function th(u, px) { return window.thumb ? window.thumb(u, px) : u; }
  function signedIn() { return !!(window.Cloud && Cloud.isOn && Cloud.isOn()); }
  function viewingOther() {
    try {
      var u = new URLSearchParams(location.search).get('u');
      var me = window.Cloud && Cloud.getUser && Cloud.getUser();
      return !!u && (!me || u !== me.id);
    } catch (x) { return false; }
  }

  /* ---- which place every view belongs to --------------------------------
     A view not listed is its own place (only the five nav modes are). The
     album page has no place of its own: it keeps lit whatever you came from. */
  var NAV_GROUP = {
    home: 'home',
    foryou: 'foryou', crate: 'foryou', choice: 'foryou', people: 'foryou', grooves: 'foryou',
    rate: 'rate',
    games: 'games', wars: 'games',
    profile: 'profile', albums: 'profile', songs: 'profile', liked: 'profile', lists: 'profile',
    collection: 'profile', rewards: 'profile', achievements: 'profile',
    passport: 'profile', about: 'profile', yourmusic: 'profile', pro: 'profile', favourites: 'profile'
  };
  var lastTab = 'home';
  window.navTabFor = function (mode) {
    if (mode === 'album-detail') return lastTab;
    var t = NAV_GROUP[mode] || mode;
    lastTab = t;
    return t;
  };

  /* ---- segmented bars ----------------------------------------------------
     `on` lists the views a segment stays lit for. */
  var BARS = {
    discover: [
      { mode: 'foryou', label: 'For You' },
      /* Community removed from the classic web layout too (1.0.2 build 10, owner). */
      { mode: 'choice', label: 'Moments' },
      { mode: 'people', label: 'People' }
    ],
    /* Account / Ratings / About You / Shop, in that order (Records is no longer a segment: 2026-12-11). Music
       Passport and Achievements are pages INSIDE About You (and Passport is
       offered from the Shop too), not destinations of their own. */
    profile: [
      { mode: 'profile', label: 'Account' },
      { mode: 'albums', label: 'Ratings', on: ['albums', 'songs', 'liked'] },
      { mode: 'about', label: 'About You' },
      { mode: 'rewards', label: 'Shop' }
    ],
    ratings: [
      { mode: 'albums', label: 'Albums' },
      { mode: 'songs', label: 'Songs' },
      { mode: 'liked', label: 'Liked' }
    ]
  };
  var BAR_FOR = {
    foryou: ['discover'], crate: ['discover'], choice: ['discover'], people: ['discover'],
    profile: ['profile'], collection: ['profile'], about: ['profile'], rewards: ['profile'],
    albums: ['profile', 'ratings'], songs: ['profile', 'ratings'], liked: ['profile', 'ratings']
  };

  /* Pushed pages: a back bar, no segmented bar. `parent` is where back goes
     when there is no history to go back through (a deep link, a reload). */
  var PUSHED = {
    achievements: { title: 'Achievements', parent: 'about' },
    passport: { title: 'Music Passport', parent: 'about' },
    pro: { title: 'VINALL Pro', parent: 'about' },
    yourmusic: { title: 'Your music', parent: 'profile' },
    wars: { title: 'Search Snipe', parent: 'games' }
  };

  /* UI2: About You is a pushed page (back circle + large title), not a tab of the Profile bar. */
  if (document.documentElement.classList.contains('u2')) { PUSHED.about = { title: 'About You', parent: 'profile' }; BAR_FOR.about = []; }
  /* UI2 social: Shop and People are pushed pages (back circle + large title), like the draft. */
  if (document.documentElement.classList.contains('u2')) { PUSHED.rewards = { title: 'Shop', parent: 'profile' }; BAR_FOR.rewards = []; PUSHED.people = { title: 'People', parent: 'foryou' }; BAR_FOR.people = []; }
  /* UI2 You: Favourites is a page inside You (Top 3, top songs, lists, favourite artist). */
  if (document.documentElement.classList.contains('u2')) PUSHED.favourites = { title: 'Favourites', parent: 'profile' };
  /* 1.0.2: Music Passport lives inside About You again (the You tile became App Icon),
     so Back from Passport returns to About You. (Replay is off: archive/replay/.) */
  /* UI2 Ratings › Lists (1.01): your lists and Listened, moved off Favourites. */
  if (document.documentElement.classList.contains('u2')) {
    BARS.ratings.push({ mode: 'lists', label: 'Lists' });
    BARS.profile.forEach(function (t) { if (t.mode === 'albums') t.on.push('lists'); });
    BAR_FOR.lists = ['profile', 'ratings'];
  }

  function go(mode) {
    // Your own profile from a segment: drop any ?u= so it is yours, not theirs.
    if (mode === 'profile' && location.search.indexOf('u=') !== -1) {
      try { history.replaceState(history.state, '', location.pathname + location.hash); } catch (x) {}
    }
    if (window.goToView) goToView(mode);
  }

  function segHTML(key, cls) {
    return '<nav class="seg ' + cls + '" data-seg="' + key + '" aria-label="' + key + '">' +
      BARS[key].map(function (t) {
        return '<button type="button" data-seg-go="' + t.mode + '">' + t.label + '</button>';
      }).join('') + '</nav>';
  }

  function ensureBars(mode) {
    var sec = $('view-' + mode);
    if (!sec) return;
    (BAR_FOR[mode] || []).forEach(function (key, i) {
      var bar = sec.querySelector(':scope > .seg[data-seg="' + key + '"]');
      if (!bar) {
        var w = document.createElement('div');
        w.innerHTML = segHTML(key, i ? 'seg-sub' : 'seg-main');
        bar = w.firstChild;
        var anchor = sec.querySelector(':scope > .seg-main');
        if (i && anchor) anchor.after(bar); else sec.insertBefore(bar, sec.firstChild);
      }
      bar.hidden = (mode === 'profile' && viewingOther());
      bar.querySelectorAll('button').forEach(function (b) {
        var t = BARS[key].filter(function (x) { return x.mode === b.dataset.segGo; })[0];
        // Boolean, always: toggle(cls, undefined) FLIPS instead of forcing.
        var lit = t.mode === mode || !!(t.on && t.on.indexOf(mode) !== -1);
        b.classList.toggle('on', lit);
        if (lit) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
      });
    });
    if (PUSHED[mode] && !sec.querySelector(':scope > .back-bar')) {
      var bb = document.createElement('div');
      bb.className = 'back-bar';
      bb.innerHTML = '<button type="button" class="back-btn" aria-label="Back"><svg viewBox="0 0 16 16" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 3 5 8l5 5"/></svg></button>' +
        '<span class="back-title">' + PUSHED[mode].title + '</span>';
      sec.insertBefore(bb, sec.firstChild);
      bb.querySelector('.back-btn').addEventListener('click', function () {
        /* history.back() only when the screen behind this one is in the same
           place (you came here from it). Reopened from the tab bar, or from a
           deep link, the screen behind is somewhere else entirely, and Back
           should go up to the parent rather than across to another tab. */
        /* nav 1.01: always the previous screen when there is one. The tab bar
           no longer leaves a trail of other places behind a page (window.navTab
           in index.html puts the place's root behind a resumed page), so the
           entry behind is the page you came from; with nothing behind (a deep
           link, a reload) navBack replaces this page with its parent. */
        if (window.navBack) navBack(PUSHED[mode].parent); else go(PUSHED[mode].parent);
      });
    }
  }

  document.addEventListener('click', function (ev) {
    var b = ev.target.closest && ev.target.closest('[data-seg-go]');
    if (!b) return;
    if (window.buzz) buzz('tap');
    /* SIBLING TABS SHARE ONE HISTORY ENTRY (nav 1.01). Albums, Songs and Liked
       (and every other segmented bar) swap in place: the entry is replaced, so
       Back leaves Ratings for the page before it instead of stepping back
       through the tabs, and the window stays where it is. */
    var m = b.dataset.segGo, seg = b.closest('[data-seg]'), key = seg && seg.dataset.seg;
    var cur = window.currentMode;
    var same = key && BARS[key] && BARS[key].some(function (t) { return t.mode === cur || (t.on && t.on.indexOf(cur) !== -1); });
    if (same && m !== cur && window.navSibling && !(m === 'profile' && location.search.indexOf('u=') !== -1)) { navSibling(m); return; }
    go(m);
  });

  /* ---- header: one bar on Home only ------------------------------------- */
  function moveSearch() {
    var sb = document.querySelector('.search-block'), slot = $('rate-search-slot');
    if (sb && slot && sb.parentNode !== slot) {
      slot.appendChild(sb);
      var inp = $('search-input');
      if (inp) inp.placeholder = 'Search albums or artists';
    }
  }

  /* ---- profile: what the old avatar menu and Shop tab used to hold ------ */
  var ICON = {
    gear: '<svg viewBox="0 0 16 16" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.99 3.1 7.06 1.37h1.88l.07 1.73A5 5 0 0 1 10.75 3.82l1.27-1.18 1.34 1.34-1.18 1.27A5 5 0 0 1 12.9 6.99l1.73.07v1.88l-1.73.07a5 5 0 0 1-.72 1.74l1.18 1.27-1.34 1.34-1.27-1.18a5 5 0 0 1-1.74.72l-.07 1.73H7.06l-.07-1.73a5 5 0 0 1-1.74-.72l-1.27 1.18-1.34-1.34 1.18-1.27A5 5 0 0 1 3.1 9.01l-1.73-.07V7.06l1.73-.07a5 5 0 0 1 .72-1.74L2.64 3.98l1.34-1.34 1.27 1.18A5 5 0 0 1 6.99 3.1Z"/><circle cx="8" cy="8" r="2.05"/></svg>',
    disc: '<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true"><circle cx="8" cy="8" r="5.9"/><circle cx="8" cy="8" r="1.7"/></svg>',
    chev: '<svg class="rx-chev" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 3 5 5-5 5"/></svg>'
  };
  function profileChrome() {
    var sec = $('view-profile');
    if (!sec) return;
    var tb = sec.querySelector(':scope > .prof-tools');
    if (!tb) {
      tb = document.createElement('div');
      tb.className = 'prof-tools';
      tb.innerHTML = '<h2 class="pg-title">Profile</h2>' +
        '<button type="button" class="chip-btn" id="pt-discs" aria-label="Shop">' + ICON.disc + '<span id="pt-discs-n">Shop</span></button>' +
        '<button type="button" class="icon-btn" id="pt-settings" aria-label="Settings">' + ICON.gear + '</button>';
      sec.insertBefore(tb, sec.firstChild);
      $('pt-discs').addEventListener('click', function () { go('rewards'); });
      $('pt-settings').addEventListener('click', function () { if (window.openSettings) openSettings(); });
    }
    var other = viewingOther();
    tb.hidden = other;
    /* 1.0.2 final: somebody else's profile has a way back. navBack is the previous screen (the search,
       feed, album page or other profile you came from, which keeps its place) and the People page only
       when there is nothing of ours behind (a shared link, a reload). */
    var vb = sec.querySelector(':scope > .pv-back');
    if (other && !vb) {
      vb = document.createElement('div');
      vb.className = 'back-bar pv-back';
      vb.innerHTML = '<button type="button" class="back-btn" aria-label="Back"><svg viewBox="0 0 16 16" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 3 5 8l5 5"/></svg></button>';
      sec.insertBefore(vb, sec.firstChild);
      vb.querySelector('.back-btn').addEventListener('click', function () {
        if (window.buzz) buzz('tap');
        if (window.navBack) navBack('people'); else history.back();
      });
    }
    if (vb) vb.hidden = !other;
    // Logged out, the page is one invitation; the lore heading under it was
    // a second empty state saying the same thing.
    sec.classList.toggle('is-guest', !signedIn() && !other);
    var n = $('shop-open-discs'), d = $('pt-discs');
    if (d) d.style.display = signedIn() ? '' : 'none';
    if (n && $('pt-discs-n')) $('pt-discs-n').textContent = /\d|∞/.test(n.textContent) ? n.textContent : 'Shop';

    Menu.ensure(tb);
    var mb = $('pt-more');
    if (mb) mb.hidden = !signedIn();
    profileList();
  }

  /* Profile, the Apple pass (the canvas's "Profile"): your sections as an iOS
     grouped list under the header, in place of the segmented bar on this page
     (the sub-pages keep the bar). #profile-body is redrawn whenever the profile
     loads, so the list is put back after its header each time that happens. */
  var PF_ROWS = [
    ['albums', 'Ratings', '#ff9f0a', 'star'],
    ['about', 'About You', '#bf5af2', 'person'],
    ['passport', 'Music Passport', '#30b0c7', 'globe'],
    ['rewards', 'Shop', '#30d158', 'coin'],
    ['achievements', 'Achievements', '#b8832e', 'star']
  ];
  var PF_GLOBE = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.4 2.4 3.5 5.2 3.5 8.5s-1.1 6.1-3.5 8.5c-2.4-2.4-3.5-5.2-3.5-8.5s1.1-6.1 3.5-8.5z"/></svg>';
  var PF_CHEV = '<svg class="pf-chev" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>';
  function pfIcon(k) { return k === 'globe' ? PF_GLOBE : ((window.ICONS && window.ICONS[k]) || ''); }
  function profileList() {
    var body = $('profile-body');
    if (!body) return;
    if (!body._pfObs) {
      body._pfObs = new MutationObserver(function () { placeProfileList(); });
      body._pfObs.observe(body, { childList: true });
    }
    placeProfileList();
  }
  function placeProfileList() {
    var body = $('profile-body'), head = body && body.querySelector(':scope > .prof-head');
    var old = body && body.querySelector(':scope > .pf-nav');
    var sec = $('view-profile');
    /* UI2: your own profile is the You dashboard (assets/you-dash.js), whose tiles are this list. */
    var dash = !!(body && body.querySelector(':scope > .yd'));
    if (sec) sec.classList.toggle('has-yd', dash && !viewingOther());
    // the root lock's own flag (ui2-you.css): never a :has() on <html> (WebKit kept it stale)
    document.documentElement.classList.toggle('u2-yd', !!(sec && sec.classList.contains('has-yd')));
    if (!head || dash || viewingOther() || !signedIn()) { if (old) old.remove(); if (sec) sec.classList.remove('has-pf'); return; }
    if (sec) sec.classList.add('has-pf');
    if (old && old.previousElementSibling === head) return;
    if (old) old.remove();
    var n = 0; try { n = Object.keys(window.loadAlbums ? loadAlbums() : {}).length; } catch (x) {}
    var nav = document.createElement('nav');
    nav.className = 'pf-nav'; nav.setAttribute('aria-label', 'Your profile');
    /* UI2: three grouped cards (Your VINALL | insights | shop). The old UI keeps one list. */
    var U2 = document.documentElement.classList.contains('u2'), GAP = { 1: 1, 3: 1 };
    nav.innerHTML = (U2 ? '<div class="pf-gh">Your VINALL</div><div class="pf-grp">' : '') + PF_ROWS.map(function (r, i) {
      return (U2 && GAP[i] ? '</div><div class="pf-grp">' : '') + '<button type="button" class="pf-row" data-pf="' + r[0] + '"><span class="pf-tile" style="background:' + r[2] + '">' + pfIcon(r[3]) + '</span>' +
        '<span class="pf-tx">' + r[1] + '</span>' + (r[0] === 'albums' && n ? '<span class="pf-n">' + n + '</span>' : '') + PF_CHEV + '</button>';
    }).join('') + (U2 ? '</div>' : '') +
      '<button type="button" class="pf-row pf-out" data-out="1"><span class="pf-tx">Log out</span></button>';
    nav.addEventListener('click', function (ev) {
      if (ev.target.closest('[data-out]')) { if (window.Cloud && Cloud.logout) Cloud.logout(); return; }
      var b = ev.target.closest('[data-pf]'); if (b) go(b.dataset.pf);
    });
    head.after(nav);
  }

  /* ---- Profile: the More menu -------------------------------------------
     A dropdown anchored under its own button in the Profile header, so the
     extra pages are one tap away from the top instead of a list you scroll
     past the whole profile to find. role=menu, arrow keys move, Escape and an
     outside tap close it, focus returns to the button. Clamped to the screen:
     it is right-aligned to the button and never wider than the viewport. */
  var MENU_ROWS = [
    ['yourmusic', 'Your music', 'Rate what you brought in'],
    ['achievements', 'Achievements', 'Milestones and discographies'],
    ['passport', 'Music Passport', 'Where your music comes from'],
    ['pro', 'VINALL Pro', 'Music DNA, stats and perks'],
    ['@activity', 'Recent activity', '']
  ];
  var Menu = {
    ensure: function (tb) {
      if ($('pt-more')) return;
      var btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'icon-btn'; btn.id = 'pt-more';
      btn.setAttribute('aria-label', 'More options'); btn.setAttribute('aria-haspopup', 'menu'); btn.setAttribute('aria-expanded', 'false'); btn.setAttribute('aria-controls', 'pt-menu');
      btn.innerHTML = '<svg viewBox="0 0 16 16" width="17" height="17" fill="currentColor" aria-hidden="true"><circle cx="3.6" cy="8" r="1.3"/><circle cx="8" cy="8" r="1.3"/><circle cx="12.4" cy="8" r="1.3"/></svg>';
      tb.insertBefore(btn, $('pt-settings'));
      var m = document.createElement('div');
      m.className = 'pt-menu'; m.id = 'pt-menu'; m.setAttribute('role', 'menu'); m.hidden = true;
      // Pro is only offered where it can be sold: the app (or the Lab), never the website.
      /* UI2: the You dashboard has a tile for each page, so the menu keeps only what has no tile. */
      var U2 = document.documentElement.classList.contains('u2');
      var rows = U2 ? [['people', 'People', 'Find people with your taste'], ['@activity', 'Recent activity', ''], ['@admin', 'Moderation', 'Reports queue and stats'], ['pro', 'VINALL Pro', 'Music DNA, stats and perks'], ['@logout', 'Log out', '']] : MENU_ROWS;
      m.innerHTML = rows.filter(function (r) { return r[0] !== 'pro' || (window.Pro && Pro.surface()); }).map(function (r) {
        return '<button type="button" role="menuitem" class="pt-mi" data-more="' + r[0] + '"><b>' + r[1] + '</b>' + (r[2] ? '<small>' + r[2] + '</small>' : '') + '</button>';
      }).join('');
      tb.appendChild(m);
      btn.addEventListener('click', function (ev) { ev.stopPropagation(); Menu.toggle(); });
      m.addEventListener('click', function (ev) {
        var b = ev.target.closest('[data-more]'); if (!b) return;
        var k = b.dataset.more;
        Menu.close(true);
        if (k === '@activity') { var t = $('activity-toggle'); if (t) t.click(); return; }
        if (k === '@logout') { if (window.Cloud && Cloud.logout) Cloud.logout(); return; }
        /* the admin's reports queue lives at the foot of About You (UI2); this is its door */
        if (k === '@admin') { go('about'); setTimeout(function () { var a = $('ab-admin'); if (a) a.scrollIntoView({ block: 'start', behavior: 'auto' }); }, 700); return; }
        go(k);
      });
      m.addEventListener('keydown', function (ev) {
        var items = Array.prototype.slice.call(m.querySelectorAll('.pt-mi'));
        var i = items.indexOf(document.activeElement);
        if (ev.key === 'ArrowDown') { ev.preventDefault(); items[(i + 1) % items.length].focus(); }
        else if (ev.key === 'ArrowUp') { ev.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
        else if (ev.key === 'Home') { ev.preventDefault(); items[0].focus(); }
        else if (ev.key === 'End') { ev.preventDefault(); items[items.length - 1].focus(); }
        else if (ev.key === 'Tab') Menu.close(false);
      });
      document.addEventListener('pointerdown', function (ev) {
        if (!m.hidden && !m.contains(ev.target) && !btn.contains(ev.target)) Menu.close(false);
      }, true);
      document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && !m.hidden) { ev.stopPropagation(); Menu.close(true); } }, true);
    },
    toggle: function () { var m = $('pt-menu'); if (m && m.hidden) Menu.open(); else Menu.close(true); },
    open: function () {
      var m = $('pt-menu'), btn = $('pt-more'); if (!m || !btn) return;
      var ad = m.querySelector('[data-more="@admin"]');
      if (ad) { var w = window.Wallet && Wallet.get ? Wallet.get() : null; ad.hidden = !(w && w.is_admin); }
      m.hidden = false; m.classList.remove('in');
      btn.setAttribute('aria-expanded', 'true');
      void m.offsetWidth;
      m.classList.add('in');
      if (window.buzz) buzz('select');
      var first = m.querySelector('.pt-mi');
      if (first) first.focus({ preventScroll: true });
    },
    close: function (refocus) {
      var m = $('pt-menu'), btn = $('pt-more'); if (!m || m.hidden) return;
      m.classList.remove('in');
      m.hidden = true;
      if (btn) { btn.setAttribute('aria-expanded', 'false'); if (refocus) btn.focus({ preventScroll: true }); }
    }
  };

  /* About You holds the pages that used to be tabs of their own. */
  function linkRows(cls, rows) {
    return '<div class="rx-list ' + cls + '">' + rows.map(function (r) {
      return '<button type="button" class="rx-row" data-seg-go="' + r[0] + '"><span class="rx-text"><b>' + r[1] + '</b><small>' + r[2] + '</small></span>' + ICON.chev + '</button>';
    }).join('') + '</div>';
  }
  function aboutChrome() {
    var sec = $('view-about');
    if (!sec || sec.querySelector('.about-links')) return;
    var w = document.createElement('div');
    // 1.0.2: Music Passport is part of About You (its You tile became App Icon).
    var rows = [['passport', 'Music Passport', 'Every country your music comes from'], ['achievements', 'Achievements', 'Milestones and finished discographies']];
    w.innerHTML = linkRows('about-links', rows);
    sec.insertBefore(w.firstChild, sec.querySelector('.ab-foot'));   // the privacy line stays last
  }
  // 1.0.2 device fix (owner): no Music Passport row at the foot of the Shop; Passport stays in About You.

  /* Home, the Apple pass (the canvas's "Home"): the date over a large "Home",
     with Missions, notifications and you as round buttons on the right; then
     Today, a "Jump back in" row of your latest records, and
     the Spotify import. The bell and Missions are the REAL controls, moved
     into the row once (their listeners go with them); only the text is
     rewritten on each visit. */
  function homeChrome() {
    var sec = $('view-home');
    if (!sec || sec.querySelector(':scope > .home-greet')) return;
    var g = document.createElement('div');
    g.className = 'home-greet';
    // .brand-mark: Home's own record, beside the large title.
    g.innerHTML = '<div class="brand-mark hg-mark" aria-hidden="true"></div><div class="hg-text"></div><div class="hg-acts"></div>';
    sec.insertBefore(g, sec.firstChild);
    var acts = g.querySelector('.hg-acts');
    var dm = $('dm-wrap'), bell = $('notif-toggle');
    if (dm) acts.appendChild(dm);
    if (bell) acts.appendChild(bell);
    var me = document.createElement('button');
    me.type = 'button'; me.className = 'hg-me'; me.setAttribute('aria-label', 'Your profile');
    me.addEventListener('click', function () { go('profile'); });
    acts.appendChild(me);
    // Order: Today, Jump back in, then the Spotify import.
    var today = $('today-block'), rp = $('rp-home-card'), sp = $('sp-home');
    var jump = document.createElement('section');
    jump.id = 'hg-jump'; jump.className = 'hg-jump'; jump.hidden = true;
    if (today && rp) today.after(rp);
    if (rp) rp.after(jump); else if (today) today.after(jump);
    if (sp) jump.after(sp);
    jump.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-jb]'); if (!b) return;
      var a = (window.loadAlbums ? loadAlbums() : {})[b.dataset.jb];
      if (a && window.openAlbum) openAlbum({ id: a.id, name: a.name, artist: a.artist, artistId: a.artistId, art: a.art, year: a.year });
    });
  }
  function paintJump() {
    var host = $('hg-jump'); if (!host) return;
    var all = window.loadAlbums ? loadAlbums() : {};
    var list = Object.keys(all).map(function (k) { return all[k]; })
      .filter(function (a) { return a && a.id && typeof a.score === 'number'; })
      .sort(function (x, y) { return Math.max(y.ratedAt || 0, y.savedAt || 0) - Math.max(x.ratedAt || 0, x.savedAt || 0); })
      .slice(0, 10);
    host.hidden = list.length < 3;
    if (host.hidden) { host.innerHTML = ''; return; }
    var sig = list.map(function (a) { return a.id + ':' + a.score; }).join(',');
    if (host._sig === sig) return; host._sig = sig;
    host.innerHTML = '<div class="hg-sh"><h2>Jump back in</h2></div><div class="hg-row">' + list.map(function (a) {
      var c = window.albumColor ? albumColor(a.score) : '';
      return '<button type="button" class="jb" data-jb="' + e(a.id) + '" aria-label="' + e(a.name) + ', ' + a.score + '">' +
        '<img src="' + e(th(a.art || '', 320)) + '" alt="" loading="lazy" decoding="async" onerror="this.style.visibility=\'hidden\'">' +
        '<span class="jb-t"><b>' + e(a.name) + '</b><i style="color:' + c + '">' + a.score + '</i></span>' +
        '<span class="jb-a">' + e(a.artist || '') + '</span></button>';
    }).join('') + '</div>';
  }
  function paintGreeting() {
    var g = document.querySelector('#view-home > .home-greet');
    if (!g) return;
    var h = new Date().getHours();
    var part = h < 5 ? 'Late night' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
    var name = '';
    try {
      var u = window.Cloud && Cloud.getUser && Cloud.getUser();
      var un = window.Wallet && Wallet.get && Wallet.get() && Wallet.get().username;
      name = (u && u.user_metadata && u.user_metadata.first_name) || un || (u && u.user_metadata && u.user_metadata.username) || '';
    } catch (x) {}
    var text = g.querySelector('.hg-text') || g;
    text.innerHTML = '<p class="hg-date">' + new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }) + '</p>' +
      '<h2 class="pg-title">Home</h2>' +
      '<p class="hg-hello">' + part + (name ? ', ' + e(name) : '') + '</p>';
    var me = g.querySelector('.hg-me');
    if (me) {
      var av = '', w = window.Wallet && Wallet.get && Wallet.get();
      try { av = (w && w.avatar_url) || ''; } catch (x) {}
      me.innerHTML = av ? '<img src="' + e(av) + '" alt="">' : e((name || '?').charAt(0).toUpperCase());
    }
    paintJump();
  }

  /* ---- the rating sheet --------------------------------------------------- */
  function hue(s) { return 'hsl(' + Math.round(Math.max(0, Math.min(100, s)) * 1.25) + ' 70% 58%)'; }
  function existing(meta) {
    try {
      var all = window.loadAlbums ? loadAlbums() : {};
      var r = window.findAlbumRec ? findAlbumRec(all, meta) : all[meta.id];
      return r && typeof r.score === 'number' ? r : null;
    } catch (x) { return null; }
  }
  /* A song from the Rate search ({kind:'song', id, name, artists, album}).
     Same lookup saveSong writes through, so a re-rate lands on the record it
     already has, whichever catalogue id it was first saved under. */
  function existingSong(meta) {
    try {
      var r = window.findSongRec ? findSongRec(loadSongs(), meta, meta.album || null) : null;
      return r && typeof r.score === 'number' ? r : null;
    } catch (x) { return null; }
  }
  var Sheet = {
    meta: null,
    /* opts (all optional): after(v, note) runs once a save has landed; quiet skips the toast (the album page
       plays its own reveal instead); here = already on this record's album page, so the title is not a link. */
    open: function (meta, opts) {
      if (!meta || !meta.id) return;
      opts = opts || {};
      Sheet.meta = meta;
      /* SONG MODE: the same sheet on VINALL's song scale, 1-10 (0 would delete,
         as on the album page's sliders, so it is not on the range). No note
         (saveSong keeps none, and a typed note that vanished would be a lie)
         and no Save for later (the shortlist holds albums). */
      var song = meta.kind === 'song';
      var MIN = song ? 1 : 0, MAX = song ? 10 : 100;
      var prev = song ? existingSong(meta) : existing(meta);
      var start = prev ? prev.score : (song ? 7 : 70);
      var alb = song ? (meta.album || {}) : null;
      var panel = $('rs-panel');
      var listed = !song && window.shortlistHas && shortlistHas(meta.id);
      /* Unreleased records (assets/customsong.js, assets/ualbum.js) have no audio
         and no store page: no Preview, no badge, and their own gradient sleeve.
         A standalone unreleased song has no album page to open. */
      var custom = !!(meta.custom || (alb && alb.custom) || /^ua-/.test(String(song ? alb.id : meta.id)));
      if (custom && !meta.art && window.CustomSong) meta.art = CustomSong.art(song && alb.id && alb.id !== 'cs_unreleased' ? alb.id : meta.id);
      /* The Apple pass (the canvas's "Rate sheet"): Cancel and Save as round
         buttons either side of the title, the record centred, one big score
         in its colour with where it has come from under it, ± steppers on the
         slider, and a grouped list (Note, Open album, Save for later). */
      var ICO = {
        x: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg>',
        ok: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
        minus: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 12h12"/></svg>',
        plus: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 6v12M6 12h12"/></svg>',
        pen: '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 19l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L9 18z"/></svg>',
        later: '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M7 4h10v16l-5-3.5L7 20z"/></svg>',
        chev: '<svg class="rs-chev" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>'
      };
      panel.innerHTML =
        '<div class="rs-bar">' +
          '<button type="button" class="rs-x" aria-label="Close">' + ICO.x + '</button>' +
          '<span class="rs-h">' + (song ? 'Rate song' : 'Rate') + '</span>' +
          '<button type="button" class="rs-ok" aria-label="Save">' + ICO.ok + '</button>' +
        '</div>' +
        (function () {
          /* The sleeve is the hero; title and artist sit under it, and the whole record is the way to its album page. */
          var canOpen = !opts.here && (!song || (alb.id && alb.id !== 'cs_unreleased'));
          var tag = canOpen ? 'button type="button" id="rs-open" aria-label="Open album: ' + e(song ? (alb.name || '') : meta.name) + '"' : 'div';
          return '<' + tag + ' class="rs-rec' + (canOpen ? ' rs-link' : '') + '"><span class="rs-art-w"><img class="rs-art" src="' + e(th(meta.art, 600)) + '" alt="" onerror="this.style.visibility=\'hidden\'"></span>' +
            (meta.why ? '<span class="rs-why">' + e(meta.why) + '</span>' : '') +
            '<h3 id="rs-title">' + e(meta.name) + '</h3><p>' + e(meta.artist) + (song ? (alb.name ? ' &middot; ' + e(alb.name) : '') : (meta.year ? ' &middot; ' + e(meta.year) : '')) +
            (canOpen ? ICO.chev : '') + '</p></' + (canOpen ? 'button' : 'div') + '>';
        })() +
        /* Preview: the record's opening clip, through the same engine as the album page's rows. Under Apple's
           rights the clip may only promote the record beside the unaltered Apple Music badge, so the badge sits
           next to it; on the web (Deezer) the pill stands alone. */
        (custom ? (!song && !prev && !listed ? '<div class="rs-pv rs-pv-none"><button type="button" class="rs-later" id="rs-later" aria-label="Save for later">' + ICO.later + '</button></div>' : '') :
        '<div class="rs-pv">' +
          '<button type="button" class="rs-play" id="rs-play" aria-pressed="false">' +
            '<span class="rs-play-disc" aria-hidden="true"><svg class="rs-pi" viewBox="0 0 24 24" width="13" height="13"><path d="M8 5.2v13.6c0 .8.9 1.3 1.6.8l10.4-6.8c.6-.4.6-1.2 0-1.6L9.6 4.4C8.9 3.9 8 4.4 8 5.2z" fill="currentColor"/></svg>' +
              '<span class="rs-eq"><i></i><i></i><i></i></span></span>' +
            '<span class="rs-play-l">Preview</span></button>' +
          (window.Rights && Rights.ON
            ? '<a class="am-badge rs-am" target="_blank" rel="noopener" href="https://music.apple.com/gb/search?term=' + encodeURIComponent(((meta.artist || '') + ' ' + (meta.name || '')).trim()) + '" aria-label="Listen on Apple Music"><img src="/assets/apple-music-badge.svg" alt="Listen on Apple Music" height="34" style="height:34px;width:auto;display:block"></a>'
            : '') +
          (!song && !prev && !listed ? '<button type="button" class="rs-later" id="rs-later" aria-label="Save for later">' + ICO.later + '</button>' : '') +
        '</div>') +
        '<div class="rs-sc"><div class="rs-score"><span id="rs-n">' + start + '</span><small>/' + MAX + '</small></div>' +
        '<div class="rs-hist" id="rs-hist"></div></div>' +
        '<div class="rs-slide">' +
          '<button type="button" class="rs-step" data-d="-1" aria-label="One point lower">' + ICO.minus + '</button>' +
          '<input type="range" min="' + MIN + '" max="' + MAX + '" step="1" value="' + start + '" id="rs-range" class="rs-range" aria-label="Score out of ' + MAX + '">' +
          '<button type="button" class="rs-step" data-d="1" aria-label="One point higher">' + ICO.plus + '</button>' +
        '</div>' +
        (song ? '' : '<div class="rs-grp"><label class="rs-row"><span class="rs-tile">' + ICO.pen + '</span><span class="rs-rl">Note</span>' +
            '<input type="text" id="rs-note" maxlength="500" enterkeyhint="done" value="' + e((prev && prev.note) || '') + '" aria-label="Note"></label></div>') +
        '<button type="button" class="btn-primary rs-save" id="rs-save"></button>' +
        /* A public unreleased song (assets/customsong.js) has no page of its own: it is reported from here. */
        (song && /^us-/.test(String(meta.id)) && window.openReport ? '<button type="button" class="rs-report" id="rs-report">Report this song</button>' : '');
      var range = $('rs-range'), note = $('rs-note');
      function month(t) {
        var d = new Date(t), now = new Date();
        return d.toLocaleDateString('en-GB', d.getFullYear() === now.getFullYear() ? { month: 'long' } : { month: 'long', year: 'numeric' });
      }
      function pill(d, text) {
        var h = $('rs-hist'); if (!h) return;
        h.className = 'rs-hist' + (d > 0 ? ' up' : d < 0 ? ' down' : '');
        h.textContent = text;
      }
      function paint() {
        var v = +range.value;
        $('rs-n').textContent = v;
        panel.style.setProperty('--rs-c', song ? (window.songColor ? songColor(v) : hue(v * 10)) : (window.albumColor ? albumColor(v) : hue(v)));
        range.style.setProperty('--fill', ((v - MIN) / (MAX - MIN) * 100) + '%');
        if (range._gs) range._gs.sync();
        $('rs-save').textContent = !prev ? 'Rate ' + v : (v === prev.score ? 'Still ' + v : 'Change to ' + v);
        if (note) note.placeholder = 'What makes it a ' + v + '?';
        if (!prev) pill(0, '');
        else if (v !== prev.score) pill(v - prev.score, (v > prev.score ? '↑ ' : '↓ ') + Math.abs(v - prev.score) + ' from your ' + prev.score);
        else {
          var mv = window.scoreMove ? scoreMove(prev) : null;
          if (mv && mv.delta) pill(mv.delta, (mv.delta > 0 ? '↑ ' : '↓ ') + Math.abs(mv.delta) + ' since you gave it ' + mv.from + ' in ' + month(mv.since));
          else pill(0, 'You gave it ' + prev.score);
        }
      }
      range.addEventListener('input', paint);
      paint();
      /* Return on the note puts the keyboard away; it never submits the sheet half-read */
      if (note) note.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); note.blur(); } });
      panel.querySelectorAll('.rs-step').forEach(function (b) {
        b.addEventListener('click', function () {
          var v = Math.max(MIN, Math.min(MAX, +range.value + (+b.dataset.d)));
          if (v === +range.value) { if (window.buzz) buzz('soft'); return; }
          range.value = v; paint(); if (window.buzz) buzz('select');
        });
      });
      panel.querySelector('.rs-x').addEventListener('click', Sheet.close);
      Sheet.wirePreview(meta);
      panel.querySelector('.rs-ok').addEventListener('click', function () { $('rs-save').click(); });
      $('rs-save').addEventListener('click', function () {
        var v = +range.value;
        if (song) {
          try {
            window.saveSong({ id: meta.id, name: meta.name, artists: meta.artists || [{ name: meta.artist }] }, v,
              { id: alb.id || '', name: alb.name || '', art: alb.art || meta.art || '', artist: alb.artist || meta.artist || '', custom: custom || undefined });
          } catch (x) { if (window.reportIssue) reportIssue('rs-save-song', x); return; }
        } else {
          var m = note ? Object.assign({}, Sheet.meta, { note: note.value.trim() }) : Sheet.meta;
          try { window.saveAlbum(m, v); } catch (x) { if (window.reportIssue) reportIssue('rs-save', x); return; }
        }
        if (window.buzz) buzz('good');
        if (opts.after) try { opts.after(v, note ? note.value.trim() : ''); } catch (x) { if (window.reportIssue) reportIssue('rs-after', x); }
        if (!opts.quiet && window.toast) toast(prev ? 'Updated to ' + v + (song ? '/10' : '') : 'Rated ' + v + (song ? '/10' : '') + ' — ' + Sheet.meta.name);
        Sheet.close();
        if (window.RateTab) RateTab.render();
        if (window.repaintSearchResults) repaintSearchResults();
      });
      var openBtn = $('rs-open');
      if (openBtn) openBtn.addEventListener('click', function () {
        var m = Sheet.meta; Sheet.close();
        if (!window.openAlbum) return;
        if (song) openAlbum({ id: alb.id, name: alb.name, artist: alb.artist || m.artist, artistId: m.artistId || '', art: alb.art || m.art });
        else openAlbum(m);
      });
      var rep = $('rs-report');
      if (rep) rep.addEventListener('click', function () {
        var m = Sheet.meta; Sheet.close();
        openReport('unreleased_single', m.id, null, '“' + m.name + '” by ' + m.artist);
      });
      var later = $('rs-later');
      if (later) later.addEventListener('click', function () {
        if (window.shortlistAdd) shortlistAdd(Sheet.meta, 'Saved from search');
        if (window.toast) toast('Saved for later');
        Sheet.close();
        if (window.RateTab) RateTab.render();
      });
      $('rs-modal').classList.add('open');
    },
    close: function () { Sheet.stopPreview(); $('rs-modal').classList.remove('open'); },
    _pv: 0, _pvOn: false,
    stopPreview: function () {
      Sheet._pv++;
      if (Sheet._pvOn) { Sheet._pvOn = false; try { if (window.VinalAudio) VinalAudio.stop(); } catch (x) {} }
      var b = $('rs-play'); if (b) { b.classList.remove('is-playing', 'is-loading'); b.setAttribute('aria-pressed', 'false'); }
    },
    wirePreview: function (meta) {
      var b = $('rs-play'); if (!b) return;
      var label = b.querySelector('.rs-play-l');
      function say(t, cls) {
        label.textContent = t; if (cls) b.classList.add(cls);
        setTimeout(function () { if ($('rs-play') === b) { label.textContent = 'Preview'; b.classList.remove('no-clip', 'needs-tap'); } }, 2600);
      }
      b.addEventListener('click', function () {
        if (b.classList.contains('is-playing') || b.classList.contains('is-loading')) { Sheet.stopPreview(); label.textContent = 'Preview'; if (window.buzz) buzz('tap'); return; }
        if (!window.VinalAudio) return;
        var mine = ++Sheet._pv, t0 = performance.now();
        b.classList.remove('no-clip', 'needs-tap'); b.classList.add('is-loading'); label.textContent = 'Preview';
        if (window.buzz) buzz('tap');
        /* prime() must run inside the tap (iOS unlocks audio only in a gesture). Asked by album with no title, the
           engine answers with the record's opening track. */
        try { VinalAudio.prime(); } catch (x) {}
        Sheet._pvOn = true;
        /* A song asks for itself (title + its album, so the clip comes off that exact track); an album, by
           album with no title, gets the record's opening track. */
        var ask = meta.kind === 'song'
          ? { artist: (meta.artists && meta.artists[0] && meta.artists[0].name) || meta.artist || '', title: meta.name || '', album: (meta.album && meta.album.name) || '', albumId: (meta.album && meta.album.id) || '',
              dzId: (!(window.Rights && Rights.ON) && /^\d+$/.test(String(meta.id))) ? String(meta.id) : undefined }
          : { artist: meta.artist || '', title: '', album: meta.name || '', albumId: meta.id || '' };
        Promise.resolve(VinalAudio.play(ask, 30)).then(function (ok) {
          if (mine !== Sheet._pv) return;
          b.classList.remove('is-loading');
          if (!ok || ok === 'blocked') {
            Sheet._pvOn = false;
            say(ok === 'blocked' ? 'Tap again' : 'No preview', ok === 'blocked' ? 'needs-tap' : 'no-clip');
            return;
          }
          b.classList.add('is-playing'); b.setAttribute('aria-pressed', 'true'); label.textContent = 'Playing';
          /* Tap-to-audio, kept for measuring on a phone (Web Inspector: JSON.parse(localStorage.vinall_pv_log)).
             ms = tap to the engine reporting play; atS = seconds since this page launched. Last 12 only. */
          try {
            var log = JSON.parse(localStorage.getItem('vinall_pv_log') || '[]');
            log.push({ ms: Math.round(performance.now() - t0), atS: Math.round(t0 / 100) / 10, album: meta.name || '', when: new Date().toISOString() });
            localStorage.setItem('vinall_pv_log', JSON.stringify(log.slice(-12)));
          } catch (x) {}
        }, function () { if (mine === Sheet._pv) { Sheet._pvOn = false; b.classList.remove('is-loading'); say('No preview', 'no-clip'); } });
      });
    }
  };
  /* the clip ending, or another player taking over, puts the pill back */
  try { if (window.VinalAudio) VinalAudio.on('end', function () { if (Sheet._pvOn) { Sheet._pvOn = false; var b = $('rs-play'); if (b) { b.classList.remove('is-playing'); b.setAttribute('aria-pressed', 'false'); var l = b.querySelector('.rs-play-l'); if (l) l.textContent = 'Preview'; } } }); } catch (x) {}
  window.RateSheet = Sheet;
  document.addEventListener('DOMContentLoaded', function () {
    var m = $('rs-modal');
    if (m) m.addEventListener('click', function (ev) { if (ev.target === m) Sheet.close(); });
  });

  /* Search results open the sheet, not the album page. Capture phase, so the
     row's own listener (openAlbum) never runs. Keyboard Enter still opens the
     album page, which is what a desktop keyboard user expects. */
  document.addEventListener('click', function (ev) {
    var row = ev.target.closest && ev.target.closest('#suggestions .suggestion');
    if (!row) return;
    var list;
    try { list = suggestions; } catch (x) { return; } // the search module's own array
    var meta = list && list[+row.dataset.i];
    if (!meta) return;
    ev.stopPropagation(); ev.preventDefault();
    Sheet.open(meta);
  }, true);

  /* ---- the Rate tab ---------------------------------------------------------- */
  function rowHTML(m, sub, right) {
    return '<button type="button" class="rx-row rx-album" data-rate=\'' + e(JSON.stringify(m)) + '\'>' +
      '<img src="' + e(th(m.art, 160)) + '" alt="" loading="lazy" onerror="this.style.visibility=\'hidden\'">' +
      '<span class="rx-text"><b>' + e(m.name) + '</b><small>' + e(sub) + '</small></span>' + (right || ICON.chev) + '</button>';
  }
  function scorePill(s) { return '<span class="score-pill" style="--sc:' + hue(s) + '">' + s + '</span>'; }
  function isU2() { return document.documentElement.classList.contains('u2'); }

  /* UI2 (1.01 final polish): Rate is a one-screen dashboard. Search with its Albums | Songs
     switch at the top, then Up next and the unrated shelf as sleeve rails, then Recently rated
     as one grouped card that shows as many rows as the screen holds (fitRate). Every list keeps
     a way to all of it: "See all" opens the whole queue or shelf in a sheet; "All N" opens
     Ratings. Classic keeps the stacked rows below. */
  function tileHTML(m, sub) {
    return '<button type="button" class="rx-tile" data-rate=\'' + e(JSON.stringify(m)) + '\'>' +
      '<img src="' + e(th(m.art, 160)) + '" alt="" loading="lazy" onerror="this.style.visibility=\'hidden\'">' +
      '<b>' + e(m.name) + '</b><small>' + e(sub) + '</small></button>';
  }
  function secHead(title, n, act) {
    return '<div class="rx-h"><h3 class="grp-title">' + title + (n ? ' <span>' + n + '</span>' : '') + '</h3>' + (act || '') + '</div>';
  }
  var _rxLists = { queue: [], shelf: [] };
  var RxAll = (function () {
    var modal, list, head;
    function ensure() {
      if (modal) return;
      modal = document.createElement('div');
      modal.className = 'modal'; modal.id = 'rx-all';
      modal.setAttribute('role', 'dialog'); modal.setAttribute('aria-modal', 'true');
      modal.innerHTML = '<div class="modal-panel rx-all-panel"><button type="button" class="rs-x modal-close" aria-label="Close">&times;</button>' +
        '<h2 class="rx-all-h"></h2><div class="rx-list rx-card rx-all-list"></div></div>';
      document.body.appendChild(modal);
      head = modal.querySelector('.rx-all-h'); list = modal.querySelector('.rx-all-list');
      modal.querySelector('.modal-close').addEventListener('click', close);
      modal.addEventListener('click', function (ev) {
        if (ev.target === modal) { close(); return; }
        var r = ev.target.closest('[data-rate]');
        if (r) { close(); try { Sheet.open(JSON.parse(r.dataset.rate)); } catch (x) {} }
      });
      document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && modal.classList.contains('open')) close(); });
      if (window.__watchLayer) window.__watchLayer(modal);
    }
    function open(kind) {
      ensure();
      var rows = _rxLists[kind] || [];
      head.textContent = kind === 'shelf' ? 'On your shelf, unrated' : 'Up next';
      modal.setAttribute('aria-label', head.textContent);
      list.innerHTML = rows.map(function (r) { return rowHTML(r.m, r.sub); }).join('');
      list.scrollTop = 0;
      modal.classList.add('open');
      if (window.buzz) buzz('select');
    }
    function close() { if (modal) modal.classList.remove('open'); }
    return { open: open, close: close };
  })();
  /* Recently rated shows only the rows that fit above the island: the page itself never scrolls
     (search results scroll in their own list). Measured, never guessed: the nav at rest. */
  function fitRate() {
    if (!isU2() || window.currentMode !== 'rate') return;
    var body = $('rate-body'), card = body && body.querySelector('.rx-rec .rx-card');
    if (!card) return;
    var rows = card.querySelectorAll('.rx-row');
    // While search results are open they sit above the dashboard and push it down: measuring
    // then would cut the card to nothing. Keep the last fit; re-fit when the results close.
    var sug = $('suggestions');
    if (sug && sug.classList.contains('open') && sug.children.length) return;
    rows.forEach(function (r) { r.classList.remove('rx-cut'); });
    // Only the phone layout is a one-screen dashboard; wider screens show every row.
    if (!window.matchMedia('(max-width: 699px)').matches) return;
    var nav = document.querySelector('nav.modes');
    var floor = (nav && nav.offsetHeight ? nav.offsetTop : innerHeight - 90) - 14 + (window.scrollY || 0);
    for (var i = rows.length - 1; i >= 0; i--) {
      if (card.getBoundingClientRect().bottom + (window.scrollY || 0) <= floor &&
          document.documentElement.scrollHeight <= innerHeight + 1) break;
      rows[i].classList.add('rx-cut');
    }
  }
  window.addEventListener('resize', function () { requestAnimationFrame(fitRate); });
  function watchSug() {
    var sug = $('suggestions');
    if (sug) new MutationObserver(function () { requestAnimationFrame(fitRate); })
      .observe(sug, { attributes: true, attributeFilter: ['class'], childList: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watchSug); else watchSug();

  var RateTab = {
    render: function () {
      moveSearch();
      var body = $('rate-body');
      if (!body) return;
      var albums = window.loadAlbums ? loadAlbums() : {};
      var html = '';
      if (isU2()) { RateTab.renderU2(body, albums); return; }

      var sl = window.loadShortlist ? loadShortlist() : {};
      var queue = Object.keys(sl).map(function (k) { return sl[k]; })
        .sort(function (a, b) { return (b.savedAt || 0) - (a.savedAt || 0); });
      if (queue.length) {
        html += '<h3 class="grp-title">Up next <span>' + queue.length + '</span></h3><div class="rx-list">' +
          queue.slice(0, 12).map(function (r) {
            return rowHTML({ id: r.id, name: r.name, artist: r.artist, art: r.art }, r.artist + (r.why ? ' · ' + r.why : ''));
          }).join('') + '</div>';
      }

      // Records you own and have never had an opinion about.
      var owned = (window.CollectionWorth && CollectionWorth.mine) ? CollectionWorth.mine() : [];
      var unrated = owned.filter(function (r) {
        var m = { id: r.album_id, name: r.album_name || r.name, artist: r.album_artist || r.artist };
        return m.id && !existing(m);
      });
      if (unrated.length) {
        html += '<h3 class="grp-title">On your shelf, unrated</h3><div class="rx-list">' +
          unrated.slice(0, 8).map(function (r) {
            return rowHTML({ id: r.album_id, name: r.album_name || r.name, artist: r.album_artist || r.artist, art: r.album_art || r.art }, (r.album_artist || r.artist) + ' · you own it');
          }).join('') + '</div>';
      }

      var recent = Object.keys(albums).map(function (k) { return albums[k]; })
        .filter(function (a) { return typeof a.score === 'number'; })
        .sort(function (a, b) { return (b.ratedAt || b.savedAt || 0) - (a.ratedAt || a.savedAt || 0); });
      if (recent.length) {
        html += '<h3 class="grp-title">Recently rated</h3><div class="rx-list">' +
          recent.slice(0, 6).map(function (a) {
            return rowHTML({ id: a.id, name: a.name, artist: a.artist, artistId: a.artistId, art: a.art, year: a.year }, a.artist, scorePill(a.score));
          }).join('') + '</div>' +
          (recent.length > 6 ? '<button type="button" class="link-btn" data-seg-go="albums">All ' + recent.length + ' ratings</button>' : '');
      }

      if (!html) {
        html = '<div class="empty-quiet"><p><b>Start with a record you know by heart.</b></p>' +
          '<p>Search for it above. Your first three ratings unlock the first games in the Arcade.</p></div>';
      }
      // Same rows as last time: leave them (1.1). Replacing them re-decoded
      // every sleeve on each visit to Rate.
      if (body._html !== html) { body.innerHTML = html; body._html = html; }
    },
    renderU2: function (body, albums) {
      // The Albums | Songs switch sits on the title row, the field right under it.
      var seg = $('search-seg'), head = document.querySelector('#view-rate .pg-head');
      if (seg && head && seg.parentNode !== head) head.appendChild(seg);
      var html = '';
      var sl = window.loadShortlist ? loadShortlist() : {};
      var queue = Object.keys(sl).map(function (k) { return sl[k]; })
        .sort(function (a, b) { return (b.savedAt || 0) - (a.savedAt || 0); });
      _rxLists.queue = queue.map(function (r) { return { m: { id: r.id, name: r.name, artist: r.artist, art: r.art }, sub: r.artist + (r.why ? ' · ' + r.why : '') }; });
      if (queue.length) {
        html += '<section class="rx-sec rx-q">' + secHead('Up next', queue.length, queue.length > 3 ? '<button type="button" class="rx-all-btn" data-rx-all="queue">See all</button>' : '') +
          '<div class="rx-rail">' + queue.slice(0, 12).map(function (r) { return tileHTML({ id: r.id, name: r.name, artist: r.artist, art: r.art }, r.artist); }).join('') + '</div></section>';
      }
      var owned = (window.CollectionWorth && CollectionWorth.mine) ? CollectionWorth.mine() : [];
      var unrated = owned.filter(function (r) {
        var m = { id: r.album_id, name: r.album_name || r.name, artist: r.album_artist || r.artist };
        return m.id && !existing(m);
      });
      _rxLists.shelf = unrated.map(function (r) { return { m: { id: r.album_id, name: r.album_name || r.name, artist: r.album_artist || r.artist, art: r.album_art || r.art }, sub: (r.album_artist || r.artist) + ' · you own it' }; });
      if (unrated.length) {
        // One compact row, not a second rail: the screen has room for one rail and the card.
        html += '<section class="rx-sec rx-shelf"><button type="button" class="rx-shelf-row" data-rx-all="shelf">' +
          '<span class="rx-stack">' + _rxLists.shelf.slice(0, 3).map(function (r) { return '<img src="' + e(th(r.m.art, 160)) + '" alt="" loading="lazy" onerror="this.style.visibility=\'hidden\'">'; }).join('') + '</span>' +
          '<span class="rx-text"><b>On your shelf, unrated</b><small>' + unrated.length + (unrated.length === 1 ? ' record you own' : ' records you own') + ' and have not rated</small></span>' + ICON.chev + '</button></section>';
      }
      var recent = Object.keys(albums).map(function (k) { return albums[k]; })
        .filter(function (a) { return typeof a.score === 'number'; })
        .sort(function (a, b) { return (b.ratedAt || b.savedAt || 0) - (a.ratedAt || a.savedAt || 0); });
      if (recent.length) {
        html += '<section class="rx-sec rx-rec">' + secHead('Recently rated', 0,
            '<button type="button" class="rx-all-btn rx-more" data-seg-go="albums" data-total="' + recent.length + '">All ' + recent.length + '</button>') +
          '<div class="rx-list rx-card">' + recent.slice(0, 8).map(function (a) {
            return rowHTML({ id: a.id, name: a.name, artist: a.artist, artistId: a.artistId, art: a.art, year: a.year }, a.artist, scorePill(a.score));
          }).join('') + '</div></section>';
      }
      if (!html) {
        html = '<div class="empty-quiet rx-empty"><p><b>Start with a record you know by heart.</b></p>' +
          '<p>Search for it above. Your first three ratings unlock the first games in the Arcade.</p></div>';
      }
      if (body._html !== html) { body.innerHTML = html; body._html = html; }
      fitRate();
      requestAnimationFrame(fitRate);
      [450, 1300].forEach(function (t) { setTimeout(fitRate, t); });
    }
  };
  window.RateTab = RateTab;
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest && ev.target.closest('#rate-body [data-rx-all]');
    if (b) RxAll.open(b.dataset.rxAll);
  });
  document.addEventListener('click', function (ev) {
    var r = ev.target.closest && ev.target.closest('#rate-body [data-rate]');
    if (!r) return;
    try { Sheet.open(JSON.parse(r.dataset.rate)); } catch (x) {}
  });
  window.addEventListener('vinall:rated', function () { if (window.currentMode === 'rate') RateTab.render(); });

  /* ---- Community: tap a tile, the full card opens in a sheet -------------
     The card node itself moves into the sheet (a placeholder holds its grid
     cell) and moves back on close, however the sheet is closed — X, backdrop,
     Escape, or Back via the modal history layer. Nothing is rebuilt, so the
     spread, your answer, Not heard and the comments link work exactly as on
     the old full-size feed. */
  var CfSheet = (function () {
    var modal, panel, card, ph;
    function ensure() {
      if (modal) return;
      modal = document.createElement('div');
      modal.className = 'modal'; modal.id = 'cf-sheet';
      modal.setAttribute('role', 'dialog'); modal.setAttribute('aria-modal', 'true'); modal.setAttribute('aria-label', 'Post');
      modal.innerHTML = '<div class="modal-panel cf-sheet-panel"><button type="button" class="rs-x modal-close" aria-label="Close">&times;</button></div>';
      document.body.appendChild(modal);
      panel = modal.firstChild;
      panel.firstChild.addEventListener('click', close);
      modal.addEventListener('click', function (ev) {
        if (ev.target === modal) { close(); return; }
        // Anything on the card that leaves it (the album page, a profile)
        // closes the sheet behind it; the card's own controls do not.
        if (card && card.contains(ev.target) && !ev.target.closest('.cf-foot,[data-action]')) setTimeout(close, 0);
      });
      new MutationObserver(function () { if (!modal.classList.contains('open')) restore(); })
        .observe(modal, { attributes: true, attributeFilter: ['class'] });
      document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && modal.classList.contains('open')) close(); });
      // The history layer watches .modal elements it found at load; tell it about this one.
      if (window.__watchLayer) window.__watchLayer(modal);
    }
    function restore() {
      if (!card) return;
      if (ph && ph.parentNode) ph.parentNode.replaceChild(card, ph);
      card = null; ph = null;
    }
    function open(c) {
      ensure();
      restore();
      card = c;
      ph = document.createElement('div');
      ph.className = 'cf-ph'; ph.setAttribute('aria-hidden', 'true');
      c.parentNode.replaceChild(ph, c);
      panel.appendChild(c);
      modal.classList.add('open');
      var f = c.querySelector('.cf-foot');
      if (f) requestAnimationFrame(function () { c.style.setProperty('--cf-foot', Math.round(f.offsetHeight) + 'px'); });
      if (window.buzz) buzz('select');
    }
    function close() { if (modal) modal.classList.remove('open'); restore(); }
    document.addEventListener('click', function (ev) {
      var c = ev.target.closest && ev.target.closest('#crate-feed .cf-card');
      if (!c) return;
      ev.stopPropagation(); ev.preventDefault();
      open(c);
    }, true);
    return { open: open, close: close };
  })();
  window.CfSheet = CfSheet;

  /* ---- nav badges --------------------------------------------------------------
     Small counts on three tabs, each read from state the app already keeps —
     never a number held here. Zero hides the badge.
       Home     missions finished and not yet claimed (daily_missions_status,
                reported by the Missions module after every render)
       Arcade   today's daily games still to play: Earworm, Cover Fire's
                Today's Ten, Music Crossword, Search Snipe's daily — each only once
                its unlock gate is passed. window.ArcadeToday is this count, so the
                Home tile and the Arcade pill say the same number (1.0.2)
       Profile  achievements reached and not claimed: album milestones, plus
                discographies whose tracklist is already known locally (no
                request is made to count one) */
  var NavBadges = (function () {
    var counts = {};
    function paint(tab, n) {
      var b = document.querySelector('#modes button[data-mode="' + tab + '"] .nav-badge');
      if (!b) return;
      n = Math.max(0, n | 0);
      var was = counts[tab];
      counts[tab] = n;
      if (!n) { b.hidden = true; b.textContent = ''; return; }
      b.textContent = n > 9 ? '9+' : String(n);
      b.hidden = false;
      var btn = b.parentNode;
      btn.setAttribute('aria-label', (btn.querySelector('.nl') || {}).textContent + ', ' + n + ' waiting');
      if (was !== n) { b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump'); }
    }
    function rated() {
      try { var al = window.loadAlbums ? loadAlbums() : {}; return Object.keys(al).filter(function (k) { return al[k] && al[k].score != null; }).length; } catch (e) { return 0; }
    }
    function open(gate) {
      var G = window.UnlockGates || {};
      return !G[gate] || rated() >= (G[gate].need || 0);
    }
    function arcade() {
      var n = 0;
      try { if (open('ew-card') && window.EarwormDaily && !EarwormDaily.done()) n++; } catch (e) {}
      try { if (open('blitz-card') && window.Blitz && Blitz.dailyDone && !Blitz.dailyDone()) n++; } catch (e) {}
      try { if (open('cw-card') && window.CrosswordDaily && !CrosswordDaily.done()) n++; } catch (e) {}
      try { if (open('war-card') && window.SnipeDaily && !SnipeDaily.done()) n++; } catch (e) {}
      return n;
    }
    window.ArcadeToday = arcade;
    function profile() {
      if (!signedIn() || !window.Wallet || !Wallet.claimedMilestone || !window.__achClaimsLoaded) return 0;
      var n = 0;
      try {
        var all = window.loadAlbums ? loadAlbums() : {}, count = Object.keys(all).length;
        [1, 5, 10, 25, 50, 100, 250, 500].forEach(function (m) { if (count >= m && !Wallet.claimedMilestone('albums:' + m)) n++; });
        // Completionists: the Achievements page's own grouping (compClaimableCount
        // in index.html), so the badge and the cards cannot disagree. This used
        // to be a second copy whose digit test had lost its backslash, so it picked another id.
        if (window.compClaimableCount) n += compClaimableCount();
      } catch (e) {}
      return n;
    }
    function refresh() {
      paint('games', arcade());
      paint('profile', profile());
      if (!signedIn()) paint('home', 0);
    }
    var t = 0;
    function soon() { clearTimeout(t); t = setTimeout(refresh, 120); }
    // Claims are read from the server once a session, then kept by Wallet.
    function loadClaims() {
      if (!signedIn() || !window.Wallet || !Wallet.loadClaims) return;
      Wallet.loadClaims().then(function () { window.__achClaimsLoaded = true; refresh(); }).catch(function () {});
    }
    var lastMissions = 0;
    function missions(force) {
      if (!signedIn() || !window.renderMissionsDot) return;
      if (!force && Date.now() - lastMissions < 60000) return;
      lastMissions = Date.now();
      try { renderMissionsDot(); } catch (e) {}
    }
    // The wallet loading is also the first sign that somebody signed in.
    window.addEventListener('vinall:wallet', function () { if (!window.__achClaimsLoaded) loadClaims(); missions(false); soon(); });
    window.addEventListener('vinall:rated', soon);
    window.addEventListener('vinall:badges', soon);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) { refresh(); missions(false); } });
    // A game sheet closing is when a daily gets finished.
    document.addEventListener('DOMContentLoaded', function () {
      var mo = new MutationObserver(soon);
      document.querySelectorAll('.modal').forEach(function (m) { mo.observe(m, { attributes: true, attributeFilter: ['class'] }); });
    });
    // The day rolls over at midnight; a minute's lag is fine for a count.
    setInterval(function () { if (!document.hidden) refresh(); }, 60000);
    if (window.Cloud && Cloud.ready) Cloud.ready.then(function () { loadClaims(); missions(true); refresh(); });
    return { set: paint, refresh: refresh, soon: soon, missions: missions, loadClaims: loadClaims, get: function (k) { return counts[k] || 0; } };
  })();
  window.NavBadges = NavBadges;

  /* ---- per-switch hook from setMode ------------------------------------------- */
  /* The last view you were on inside each place, so a tab-bar tap returns to
     it. Somebody else's profile and an album page are never remembered: one
     belongs to another person, the other needs the record it was opened for. */
  var LAST = {};
  var Shell = {
    _pushedFrom: null,
    lastIn: function (place) { return LAST[place] || place; },
    placeOf: function (mode) { return NAV_GROUP[mode] || mode; },
    onMode: function (mode) {
      var place = window.navTabFor ? navTabFor(mode) : mode;
      document.body.dataset.place = place;
      if (mode !== 'album-detail' && !(mode === 'profile' && viewingOther())) LAST[place] = mode;
      // Debounced (1.1): the profile count walks the whole crate and could
      // force a layout, synchronously inside every tab switch.
      NavBadges.soon();
      ensureBars(mode);
      if (PUSHED[mode]) Shell._pushedFrom = Shell._prev; else Shell._pushedFrom = null;
      Shell._prev = mode;
      if (mode === 'profile') profileChrome();
      if (mode === 'about') aboutChrome();
      if (mode !== 'profile') Menu.close(false);
      if (mode === 'home') paintGreeting();
      if (mode === 'rate') setTimeout(function () {
        // Focus only when nothing is queued: a keyboard popping over the queue
        // on every visit hides the thing the page is offering.
        var body = $('rate-body');
        if (window.currentMode === 'rate' && body && !body.querySelector('.rx-row') && window.matchMedia('(hover: hover)').matches) { var i = $('search-input'); if (i && !i.disabled) i.focus(); }
      }, 60);
    }
  };
  window.Shell = Shell;

  function boot() {
    moveSearch();
    homeChrome();
    paintGreeting();
    var m = window.currentMode || 'home';
    document.body.dataset.place = window.navTabFor ? navTabFor(m) : m;
    ensureBars(m);
    if (window.positionNavIndicator) positionNavIndicator();
    // The pill springs between tabs from now on; on first paint it just appears.
    requestAnimationFrame(function () { requestAnimationFrame(function () { var n = $('modes'); if (n) n.classList.add('nav-ready'); }); });
    NavBadges.refresh();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
  if (window.Cloud && Cloud.ready) Cloud.ready.then(function () { paintGreeting(); if (window.currentMode === 'profile') profileChrome(); });
})();

/* 1.0.2 device fix: the tab bar no longer minimises on scroll (is-min). It
   shrank, dropped and re-blurred mid-scroll on every page but the Arcade and
   read as a glitching bar on the iPhone; it now stays put everywhere. */

/* 1.0.2 device fix 3 (owner: artwork flashes when you change page): a page re-render builds new <img>s,
   and `decoding="async"` / `loading="lazy"` / fade-in classes made even a sleeve shown a second ago
   paint blank for a frame or fade back in. An image already loaded once this session is drawn
   synchronously and at full opacity ('ld') the moment it is inserted. Memory only; capped. */
(function () {
  'use strict';
  if (!window.MutationObserver || !window.Set) return;
  var seen = new Set();
  function key(s) { try { return new URL(s, location.href).href; } catch (e) { return ''; } }
  document.addEventListener('load', function (e) {
    var t = e.target;
    if (!t || t.tagName !== 'IMG' || !t.naturalWidth) return;
    var k = key(t.currentSrc || t.src);
    if (k && !/^data:/.test(k)) { if (seen.size > 4000) seen.clear(); seen.add(k); }
  }, true);
  function fix(img) {
    var s = img.getAttribute('src');
    if (!s || !seen.has(key(s))) return;
    if (img.getAttribute('decoding') !== 'sync') img.setAttribute('decoding', 'sync');
    if (img.getAttribute('loading') === 'lazy') img.removeAttribute('loading');
    img.classList.add('ld');
  }
  new MutationObserver(function (list) {
    if (!seen.size) return;
    for (var i = 0; i < list.length; i++) {
      var r = list[i];
      if (r.type === 'attributes') { if (r.target.tagName === 'IMG') fix(r.target); continue; }
      for (var j = 0; j < r.addedNodes.length; j++) {
        var n = r.addedNodes[j];
        if (n.nodeType !== 1) continue;
        if (n.tagName === 'IMG') fix(n);
        else if (n.firstElementChild) { var im = n.getElementsByTagName('img'); for (var k = 0; k < im.length; k++) fix(im[k]); }
      }
    }
  }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] });
})();
