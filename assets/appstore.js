/* ================================================================
   APP STORE (1.0.2): the optional update prompt and the review request.
   iOS app only; on the web and in older binaries this file does nothing.

   UPDATE AVAILABLE. Asks Apple, not us: the on-device iTunes lookup for this
   app's bundle id answers with the version the App Store is actually SELLING
   (never a submitted, processing or TestFlight build, and never Lab's
   deploy). Shown with Apple's own alert (VinallNative.alert), once per
   session at most, when:
     - the store version is newer than the installed one,
     - the device meets its minimumOsVersion,
     - "Not Now" was not tapped for that same version in the last three days.
   Update opens VINALL's App Store page (itms-apps, the trackId from the same
   answer). No network, a bad answer, the sign-in sheet or onboarding up:
   nothing, quietly. The forced minimum-version gate (app-version.json,
   index.html) is separate and wins: when it is showing this stays away.
   The Lab bundle has no store listing, so on Lab nothing is ever offered;
   localStorage 'vx_upd_test' = '{"bundle":"<the store app's bundle id>","have":"1.0"}'
   points the check at the real listing for a device test (docs/handover/NATIVE-1.02.md).

   REVIEWS. StoreKit's own request (VinallNative.review), which Apple may or
   may not show (three times a year at most; never in TestFlight). Candidate
   moments: an Arcade game finished, a personal best, 25/50/100/250 albums
   rated, five songs rated or saved from For You, a song saved, a seven-day
   streak, an achievement (milestone, mission, badge), and coming back on a
   fourth different day. A moment only QUEUES a request; it is made at the
   next calm transition (a tab change, or ten quiet seconds), never in a
   game, never while a preview plays, never in onboarding, sign-in or a sheet,
   never straight after an error. Eligible only after three days installed,
   three active days and ten albums rated; then 120 days between requests,
   three a year, once per app version. No screening question, no reward, no
   "rate us 5 stars": Apple's prompt or nothing.
   ================================================================ */
(function () {
  'use strict';
  var N = window.Native || { on: false };
  function newer(a, b) {
    a = String(a || '').split('.'); b = String(b || '').split('.');
    for (var i = 0; i < Math.max(a.length, b.length); i++) {
      var x = parseInt(a[i], 10) || 0, y = parseInt(b[i], 10) || 0;
      if (x !== y) return x > y;
    }
    return false;
  }
  // Pure decision, testable: what to do with Apple's answer.
  function decide(info, hit, now, dismissed, osv) {
    if (!info || !hit || !hit.version || !hit.trackId) return 'none';
    if (!newer(hit.version, info.version)) return 'current';
    if (hit.minimumOsVersion && newer(hit.minimumOsVersion, osv)) return 'os';
    if (dismissed && dismissed.v === hit.version && now - dismissed.t < 3 * 86400e3) return 'dismissed';
    return 'offer';
  }
  if (!N.on || N.platform !== 'ios') { window.AppStore = { moment: function () {}, checkUpdate: function () {}, _t: { decide: decide, newer: newer } }; return; }

  function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } }
  function lj(k) { try { return JSON.parse(localStorage.getItem(k)) || null; } catch (e) { return null; } }
  function hasMethod(m) {
    var hs = (window.Capacitor && Capacitor.PluginHeaders) || [];
    for (var i = 0; i < hs.length; i++) if (hs[i] && hs[i].name === 'VinallNative') return (hs[i].methods || []).some(function (x) { return x && x.name === m; });
    return false;
  }
  function busyUi() {
    try {
      if (window.vxGateUp && vxGateUp()) return true;
      if (window.Onb2 && Onb2.active && Onb2.active()) return true;
      if (document.documentElement.classList.contains('vx-onb')) return true;
      // Every game, the ask() dialog and every sheet is a `.modal` that gets
      // `.open`; the arcade kit's full-screen games lock <html> with ak-lock.
      if (document.querySelector('.modal.open') || document.documentElement.classList.contains('ak-lock')) return true;
    } catch (e) {}
    return false;
  }
  function iosVersion() { var m = /OS (\d+)[_.](\d+)(?:[_.](\d+))?/.exec(navigator.userAgent || ''); return m ? m[1] + '.' + m[2] + '.' + (m[3] || 0) : '99'; }

  /* ---------------------------------------------------------------- update */
  var shownThisSession = false, checking = false;
  async function checkUpdate() {
    if (shownThisSession || checking || !hasMethod('alert')) return;
    var last = +ls('vx_upd_checked') || 0;
    if (Date.now() - last < 6 * 3600e3 && ls('vx_upd_pending') !== '1') return;
    checking = true;
    try {
      var info = await N.call('App', 'getInfo');
      var test = lj('vx_upd_test');
      if (test && info) info = Object.assign({}, info, { id: test.bundle || info.id, version: test.have || info.version });
      if (!info || !info.id) return;
      var url = 'https://itunes.apple.com/lookup?' + new URLSearchParams({ bundleId: info.id, country: 'gb', _: String(Math.floor(Date.now() / 3600e3)) });
      var res = await fetch(url, { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
      if (!res) return;   // offline or refused: try again next foreground
      ls('vx_upd_checked', String(Date.now()));
      var hit = res.results && res.results[0];
      var verdict = decide(info, hit, Date.now(), lj('vx_upd_no'), iosVersion());
      ls('vx_upd_pending', verdict === 'propagating' ? '1' : '0');
      if (verdict !== 'offer') return;
      // Wait out the sign-in sheet, onboarding or an open sheet (and the forced gate's ask()).
      for (var i = 0; i < 60 && busyUi(); i++) await new Promise(function (r) { setTimeout(r, 1000); });
      if (busyUi() || shownThisSession) return;
      shownThisSession = true;
      var a = await N.call('VinallNative', 'alert', { title: 'Update Available', message: 'A new version of VINALL is available.', ok: 'Update', cancel: 'Not Now' });
      if (a && a.value) await N.call('VinallNative', 'openStore', { id: String(hit.trackId) });
      else if (a && a.shown) ls('vx_upd_no', JSON.stringify({ v: hit.version, t: Date.now() }));
      else shownThisSession = false;   // another alert was up: try again later
    } catch (e) {
      try { if (window.reportIssue) reportIssue('appstore: update check', { e: String(e).slice(0, 80) }); } catch (x) {}
    } finally { checking = false; }
  }
  setTimeout(checkUpdate, 4000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) setTimeout(checkUpdate, 1500); });

  /* ---------------------------------------------------------------- reviews */
  var RK = 'vx_review_v1';
  function rstate() {
    var s = lj(RK) || {};
    s.first = s.first || Date.now(); s.days = Array.isArray(s.days) ? s.days : []; s.asks = Array.isArray(s.asks) ? s.asks : [];
    s.fy = s.fy || 0; s.marks = s.marks || {};
    return s;
  }
  function rsave(s) { ls(RK, JSON.stringify(s)); }
  function dayKey() { var d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
  function noteDay() {
    var s = rstate(), k = dayKey();
    if (s.days.indexOf(k) === -1) { s.days.push(k); s.days = s.days.slice(-30); rsave(s); if (s.days.length === 4) moment('return'); }
    else rsave(s);
  }
  function albumsRated() { try { var A = window.loadAlbums ? loadAlbums() : {}; return Object.keys(A).filter(function (k) { return A[k] && A[k].score > 0; }).length; } catch (e) { return 0; } }
  var lastError = 0;
  window.addEventListener('error', function () { lastError = Date.now(); });
  function eligible(now) {
    var s = rstate(), ver = ls('vx_review_ver_seen') || '';
    if (now - s.first < 3 * 86400e3 || s.days.length < 3 || albumsRated() < 10) return false;
    var yr = s.asks.filter(function (a) { return now - a.t < 365 * 86400e3; });
    if (yr.length >= 3) return false;
    var last = s.asks[s.asks.length - 1];
    if (last && now - last.t < 120 * 86400e3) return false;
    if (last && ver && last.v === ver) return false;
    return true;
  }
  function calm() {
    if (busyUi()) return false;
    if (Date.now() - lastError < 30e3) return false;
    try { if (window.VinalPlayer && VinalPlayer.playing && VinalPlayer.playing()) return false; } catch (e) {}
    if (window.currentMode === 'wars') return false;   // a Bid War is played on its page, not in a modal
    return !document.hidden;
  }
  var pending = null, quietT = 0;
  function moment(kind) {
    if (!eligible(Date.now())) return;
    pending = kind;
    clearTimeout(quietT); quietT = setTimeout(tryAsk, 10000);
  }
  async function tryAsk() {
    if (!pending || !hasMethod('review') || !eligible(Date.now())) return;
    if (!calm()) { clearTimeout(quietT); quietT = setTimeout(tryAsk, 10000); return; }
    var kind = pending; pending = null;
    var info = await N.call('App', 'getInfo');
    var r = await N.call('VinallNative', 'review', {});
    if (!r || !r.asked) return;
    var s = rstate(); s.asks.push({ t: Date.now(), v: (info && info.version) || '', k: kind }); s.asks = s.asks.slice(-10); rsave(s);
  }
  // A tab change is the transition: the request lands between screens.
  var lastMode = window.currentMode;
  setInterval(function () {
    if (window.currentMode !== lastMode) { lastMode = window.currentMode; if (pending) setTimeout(tryAsk, 1200); }
  }, 700);
  N.call('App', 'getInfo').then(function (i) { if (i && i.version) ls('vx_review_ver_seen', i.version); });

  // Candidate moments, from events the app already raises.
  window.addEventListener('vinall:rated', function (e) {
    var n = albumsRated(), s = rstate();
    [25, 50, 100, 250].forEach(function (m) { if (n >= m && !s.marks['a' + m]) { s.marks['a' + m] = 1; rsave(s); moment('rated' + m); } });
  });
  function fy() { var s = rstate(); s.fy++; rsave(s); if (s.fy === 5) moment('foryou'); }
  window.addEventListener('vinall:song-rated', fy);
  window.addEventListener('vinall:liked', function () { fy(); moment('saved'); });
  window.addEventListener('vinall:wallet', function () {
    try { var st = window.Wallet && Wallet.get(); var s = rstate(); if (st && st.login_streak >= 7 && !s.marks.streak7) { s.marks.streak7 = 1; rsave(s); moment('streak7'); } } catch (e) {}
  });
  // Games: Boards.finish resolves with the server's verdict, `pb` included.
  (function wrapBoards(tries) {
    if (!(window.Boards && Boards.finish)) { if (tries < 40) setTimeout(function () { wrapBoards(tries + 1); }, 500); return; }
    if (Boards.finish._vxReview) return;
    var f = Boards.finish;
    Boards.finish = function () {
      var p = f.apply(this, arguments);
      Promise.resolve(p).then(function (r) { if (r && !r.error && r.score != null) moment(r.pb ? 'pb' : 'game'); }, function () {});
      return p;
    };
    Boards.finish._vxReview = true;
  })(0);
  // Achievements: the owner's `discs` and `mission` sounds mark exactly these
  // moments (milestone, ladder, streak goal, mission claimed).
  (function wrapSfx(tries) {
    if (!(window.Sfx && Sfx.play)) { if (tries < 40) setTimeout(function () { wrapSfx(tries + 1); }, 500); return; }
    if (Sfx.play._vxReview) return;
    var play = Sfx.play;
    Sfx.play = function (k) { var r = play.apply(this, arguments); if (k === 'discs' || k === 'mission') moment('achievement'); return r; };
    Sfx.play._vxReview = true;
  })(0);
  noteDay();
  document.addEventListener('visibilitychange', function () { if (!document.hidden) noteDay(); });

  window.AppStore = { checkUpdate: checkUpdate, moment: moment, _t: { decide: decide, newer: newer, eligible: eligible, calm: calm, rstate: rstate } };
})();
