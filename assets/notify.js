/* ================================================================
   NOTIFY (1.0.2): every notification VINALL sends a phone, in one place.

   Two kinds, deliberately split by where the facts live:

   SOCIAL (server, APNs). Somebody did something: followed you, challenged
   you, beat your score, answered your recommendation, liked your review; a
   badge or a Reach reward landed. Each is already a `notifications` row; the
   database wakes /api/push, which sends it to this phone through APNs
   (api/_apns.js) under the person's notify_prefs. This file registers the
   device token (push_device_register) and routes the tap.

   ROUTINE (local, on the device). Streak about to lapse, Song of the Day,
   the weekly summary, the next free spin (every six hours), Discs waiting in Missions, and
   the For You nudge after a few days away. All of these are known HERE, in
   the person's own time zone, so they are scheduled as local notifications
   and re-laid on every launch, foreground, background and state change: a
   reminder for something already done is cancelled before it can fire.
   At most ONE routine reminder a day (the most useful one wins), never in
   quiet hours, never within two hours of using the app.

   Replaces `Reminders` (index.html, ids 8801-8803) and takes over
   Cal.notify.sync (assets/cal/cal.js, ids 7201/7202, Calendar copy kept):
   one permission, one set of switches, one daily cap. window.Reminders keeps
   its old API for discover.js.

   Taps open the destination INSIDE the app, cold start included: Capacitor
   keeps the launch tap until a listener is attached, and the listeners are
   attached as this file runs. A push carries `/?notif=<id>`; the row is read
   under RLS, so a phone now signed in to another account opens nothing.
   Local reminders carry the owner's uid and are cancelled on sign-out.
   Nothing here claims a push was delivered: the server reports what APNs
   accepted, and that is all anybody can know.
   ================================================================ */
(function () {
  'use strict';
  var N = window.Native || { on: false, call: function () { return Promise.resolve(null); }, has: function () { return false; } };
  var C = window.Capacitor;
  var LK = 'vx_notify_v1', TK = 'vx_push_token';

  // Routine (local) and social (server) switches, in Settings order.
  var LOCAL = [
    ['streak', 'Streak', 'Before it runs out'],
    ['sotd', 'Song of the Day', 'While today is still blank'],
    ['weekly', 'Weekly summary', 'Sunday evening'],
    ['spin', 'Free spin', 'When it’s ready again'],
    ['missions', 'Missions', 'Discs waiting to be claimed'],
    ['foryou', 'For You', 'After a few days away']
  ];
  var SERVER = [
    ['friends', 'Friends', 'New followers'],
    ['challenges', 'Challenges', 'Friend challenges, turns and results'],
    ['scores', 'Scores', 'A friend beats your best'],
    ['ratings', 'Ratings', 'Recommendations and likes'],
    ['achievements', 'Achievements', 'Badges and Reach rewards']
  ];
  var IDS = { streak: 8801, gone: 8802, foryou: 8803, spin: 8804, missions: 8805, sotd: 7201, weekly: 7202 };
  var PRIO = ['streak', 'missions', 'weekly', 'sotd', 'spin', 'foryou'];
  var RECENT_MS = 2 * 3600e3;

  function report(m, x) { try { if (window.reportIssue) reportIssue('notify: ' + m, x); } catch (e) {} }
  function sb() { try { return window.Cloud && Cloud.client && Cloud.client(); } catch (e) { return null; } }
  function me() { try { var u = window.Cloud && Cloud.getUser && Cloud.getUser(); return (u && u.id) || ''; } catch (e) { return ''; } }
  function signedIn() { try { return !!(window.Cloud && Cloud.isOn && Cloud.isOn() && me()); } catch (e) { return false; } }

  /* ---------------------------------------------------------------- prefs */
  // Local copy: { on, off:[...], quiet:{on,from,to} }. `off` holds BOTH kinds
  // of switch; the server-side ones are mirrored to notify_prefs.
  function prefs() {
    var p = null; try { p = JSON.parse(localStorage.getItem(LK)); } catch (e) {}
    if (!p || typeof p !== 'object') {
      p = { on: false, off: [], quiet: { on: true, from: 22, to: 8 } };
      // Somebody who switched on the old "Streak nudges" agreed to those two
      // reminders (streak, For You) and nothing else: everything new starts
      // off for them until they choose it in Settings.
      try {
        if (localStorage.getItem('crate_reminders_on') === '1') {
          p.on = true;
          p.off = SERVER.map(function (x) { return x[0]; }).concat(['sotd', 'weekly', 'spin', 'missions']);
          localStorage.setItem(LK, JSON.stringify(p));
        }
      } catch (e) {}
    }
    if (!Array.isArray(p.off)) p.off = [];
    if (!p.quiet) p.quiet = { on: true, from: 22, to: 8 };
    return p;
  }
  function savePrefs(p) { try { localStorage.setItem(LK, JSON.stringify(p)); } catch (e) {} }
  function allows(cat) { var p = prefs(); return p.on && p.off.indexOf(cat) === -1; }
  function quietAt(d, p) {
    p = p || prefs(); var q = p.quiet; if (!q || !q.on || q.from === q.to) return false;
    var h = d.getHours();
    return q.from < q.to ? (h >= q.from && h < q.to) : (h >= q.from || h < q.to);
  }
  function pushServerPrefs() {
    var c = sb(), id = me(); if (!c || !id) return Promise.resolve();
    var p = prefs(), keys = SERVER.map(function (s) { return s[0]; });
    return Promise.resolve(c.from('notify_prefs').upsert({
      user_id: id, off: p.off.filter(function (k) { return keys.indexOf(k) !== -1; }),
      quiet_on: !!p.quiet.on, quiet_from: p.quiet.from, quiet_to: p.quiet.to, updated_at: new Date().toISOString()
    })).then(function (r) { if (r && r.error) report('prefs save', { code: r.error.code }); }, function () {});
  }
  // A second phone, or a reinstall, picks up the switches already chosen.
  function pullServerPrefs() {
    var c = sb(), id = me(); if (!c || !id) return Promise.resolve();
    return Promise.resolve(c.from('notify_prefs').select('off,quiet_on,quiet_from,quiet_to').eq('user_id', id).maybeSingle()).then(function (r) {
      var row = r && r.data; if (!row) return;
      var p = prefs(), keys = SERVER.map(function (s) { return s[0]; });
      p.off = p.off.filter(function (k) { return keys.indexOf(k) === -1; }).concat(row.off || []);
      p.quiet = { on: row.quiet_on !== false, from: row.quiet_from, to: row.quiet_to };
      savePrefs(p);
    }, function () {});
  }

  /* ---------------------------------------------------------------- permission */
  // iOS only: on Android the plugin needs Firebase (google-services.json), and
  // register() without it crashes the app.
  function canPush() { return N.on && N.platform === 'ios' && N.has && N.has('PushNotifications'); }
  function canLocal() { return N.on && N.has && N.has('LocalNotifications'); }
  async function permission() {
    if (!N.on) return 'unsupported';
    var r = await N.call(canPush() ? 'PushNotifications' : 'LocalNotifications', 'checkPermissions', {});
    return (r && (r.receive || r.display)) || 'prompt';
  }
  // One system prompt covers both kinds (iOS authorises the app, not a plugin).
  async function requestPermission() {
    if (!N.on) return false;
    var cur = await permission();
    if (cur === 'granted') return true;
    if (cur === 'denied') return false;
    var r = await N.call(canPush() ? 'PushNotifications' : 'LocalNotifications', 'requestPermissions', {});
    return !!(r && (r.receive || r.display) === 'granted');
  }

  /* ---------------------------------------------------------------- APNs token */
  var registering = false, adopting = false;
  /* Somebody who already allowed VINALL in iOS (an earlier build asked, or
     iPhone Settings) but has never touched 1.0.2's own switch: iOS says yes, so
     the switch is on and the phone registers. Measured 2026-12-16: the switch
     started off, nothing called register(), and no push ever reached the phone.
     An explicit no is kept: a stored switch (on or off) or 1.0.1's reminders
     turned off ('crate_reminders_on' = '0') is never overridden. */
  async function adopt() {
    if (adopting || !canPush() || !signedIn()) return false;
    try {
      if (localStorage.getItem(LK) !== null || localStorage.getItem('crate_reminders_on') === '0') return false;
    } catch (e) { return false; }
    adopting = true;
    try {
      if ((await permission()) !== 'granted') return false;
      var p = prefs(); p.on = true; savePrefs(p);
      await pushServerPrefs();
      return true;
    } finally { adopting = false; }
  }
  async function register() {
    if (!canPush() || !signedIn() || registering) return;
    if (!prefs().on && !(await adopt())) return;
    if ((await permission()) !== 'granted') return;
    registering = true;
    await N.call('PushNotifications', 'register', {});   // answer arrives on 'registration'
    setTimeout(function () { registering = false; }, 4000);
  }
  async function saveToken(token) {
    registering = false;
    var c = sb(); if (!c || !signedIn() || !token) return;
    var env = await N.call('VinallNative', 'pushEnv', {});
    var tz = ''; try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) {}
    var r = await c.rpc('push_device_register', { p_token: token, p_env: (env && env.env) || 'production', p_bundle: (env && env.bundle) || '', p_tz: tz });
    if (r && r.error) { report('push_device_register failed', { code: r.error.code, msg: String(r.error.message || '').slice(0, 80) }); return; }
    try { localStorage.setItem(TK, JSON.stringify({ t: token, u: me() })); } catch (e) {}
  }
  // Before sign-out (the rpc needs the session) and when switched off.
  async function forget(opts) {
    var held = null; try { held = JSON.parse(localStorage.getItem(TK)); } catch (e) {}
    var c = sb();
    if (held && held.t && c && signedIn()) { try { await c.rpc('push_device_forget', { p_token: held.t }); } catch (e) {} }
    try { localStorage.removeItem(TK); } catch (e) {}
    if (!(opts && opts.keepLocal)) await cancelLocal();
  }

  /* ---------------------------------------------------------------- taps */
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  async function ready() {
    var r = (window.Cloud && Cloud.ready) || Promise.resolve();
    await Promise.race([r, wait(6000)]);
    // The sign-in sheet or onboarding sits over everything: never route under it.
    for (var i = 0; i < 40 && ((window.vxGateUp && vxGateUp()) || !window.Go); i++) await wait(250);
  }
  function tab(t) { try { if (window.navTab) navTab(t); else if (window.setMode) setMode(t); } catch (e) {} }
  function todayKey() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  var routing = '';
  async function open(link, uid) {
    link = String(link || '');
    if (!link || routing === link) return;
    routing = link; setTimeout(function () { if (routing === link) routing = ''; }, 1500);
    await ready();
    if (!signedIn() || (uid && uid !== me())) { tab('home'); return; }
    var m = /[?&]notif=([\w-]{1,64})/.exec(link);
    try {
      if (m) {
        var r = await sb().from('notifications').select('*').eq('id', m[1]).maybeSingle();
        if (r && r.data && window.Go) {
          Go.notif(r.data);
          sb().from('notifications').update({ read: true }).eq('id', m[1]).then(function () { if (window.refreshNotifDot) refreshNotifDot(); }, function () {});
        } else tab('home');
        return;
      }
      switch (link) {
        case 'streak': tab('home'); return;
        case 'missions':
          tab('home');
          setTimeout(function () { var t = document.getElementById('dm-toggle'); if (t && t.getAttribute('aria-expanded') !== 'true') t.click(); }, 450);
          return;
        case 'sotd': if (window.Cal) { if (Cal.pickDay) Cal.pickDay(todayKey()); else Cal.open(); } return;
        case 'weekly': if (window.Cal) Cal.open('week', Cal._t && Cal._t.wk ? Cal._t.wk(new Date()) : undefined); return;
        case 'spin': if (window.openDraw) openDraw(); else tab('home'); return;
        case 'foryou': if (window.setMode) setMode('foryou'); return;
        default: tab('home');
      }
    } catch (e) { report('route', { link: link.slice(0, 40), e: String(e).slice(0, 80) }); }
  }

  // Attached now, as the page runs: a cold-start tap is held by Capacitor
  // until somebody listens, then delivered once.
  if (N.on && C && C.addListener) {
    try {
      C.addListener('PushNotifications', 'registration', function (t) { saveToken(t && t.value); });
      C.addListener('PushNotifications', 'registrationError', function (e) { registering = false; report('APNs registration failed', { e: String(e && e.error).slice(0, 120) }); });
      // In the foreground nothing is shown by iOS (presentationOptions: []):
      // the in-app bell updates instead of a banner over what you are doing.
      C.addListener('PushNotifications', 'pushNotificationReceived', function () { if (window.refreshNotifDot) try { refreshNotifDot(); } catch (e) {} });
      C.addListener('PushNotifications', 'pushNotificationActionPerformed', function (a) {
        var d = (a && a.notification && a.notification.data) || {};
        open(d.url || (d.nid ? '/?notif=' + d.nid : 'home'));
      });
      C.addListener('LocalNotifications', 'localNotificationActionPerformed', function (a) {
        var x = (a && a.notification && a.notification.extra) || {};
        open(x.link || 'home', x.uid || '');
      });
    } catch (e) {}
  }

  /* ---------------------------------------------------------------- routine schedule */
  function atLocal(base, plusDays, h, m) { var d = new Date(base); d.setDate(d.getDate() + (plusDays || 0)); d.setHours(h, m || 0, 0, 0); return d; }
  function utcDay(d) { return new Date(d).toISOString().slice(0, 10); }
  function nextUtcMidnight(from) { var d = new Date(from); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1)); }
  // Move a time out of quiet hours: earlier the same evening if it falls late,
  // to the end of quiet hours if it falls early. Null if it cannot be placed
  // before `limit`.
  function placeable(d, p, limit) {
    var t = new Date(d);
    for (var i = 0; i < 24 && quietAt(t, p); i++) t = new Date(t.getTime() - 3600e3);
    if (quietAt(t, p)) return null;
    if (limit && t >= limit) return null;
    return t;
  }
  function lastActive() { var v = 0; try { v = +localStorage.getItem('vx_notify_seen') || 0; } catch (e) {} return v; }
  function touch() { try { localStorage.setItem('vx_notify_seen', String(Date.now())); } catch (e) {} }

  function weekSummary(now) {
    var mon = new Date(now); mon.setHours(0, 0, 0, 0); mon.setDate(mon.getDate() - ((mon.getDay() + 6) % 7));
    var albums = {}; try { albums = (window.loadAlbums && loadAlbums()) || {}; } catch (e) {}
    var week = Object.keys(albums).map(function (k) { return albums[k]; })
      .filter(function (a) { return a && a.score > 0 && +a.ratedAt >= mon.getTime(); })
      .sort(function (a, b) { return b.score - a.score; });
    return { n: week.length, top: week[0] || null };
  }

  // Candidates for the coming days, before the one-a-day cap.
  // When the next free spin is ready: the server decides (spin_status, one
  // free spin every six hours; the Draw's own SpinClock when it has asked
  // already). `next` is that instant on THIS device's clock (server skew
  // removed). Asked at most every ten minutes; a spin resets the cache.
  var spinAsk = { t: 0, used: false, next: 0, uid: '' };
  function noteSpin(st, uid) {
    var next = st && st.next_at ? Date.parse(st.next_at) : 0;
    if (next && st.server_now) next += Date.now() - Date.parse(st.server_now);
    spinAsk = { t: Date.now(), used: !!st && !st.available && !!next, next: next || 0, uid: uid };
  }
  async function refreshSpin() {
    var c = sb(), uid = me(); if (!c || !uid) return;
    if (spinAsk.uid === uid && Date.now() - spinAsk.t < 600e3) return;
    try { var r = await c.rpc('spin_status'); if (!r.error && r.data) noteSpin(r.data, uid); } catch (e) {}
  }
  // Quiet hours: a spin reminder can only move LATER (earlier it isn't ready).
  function afterQuiet(d, p) {
    var t = new Date(d);
    for (var i = 0; i < 24 && quietAt(t, p); i++) t = new Date(Math.floor(t.getTime() / 3600e3) * 3600e3 + 3600e3);
    return quietAt(t, p) ? null : t;
  }
  function plan(now, opts) {
    now = now || new Date(); opts = opts || {};
    var p = prefs(), out = [], st = null, soon = new Date(Math.max(now.getTime(), lastActive()) + RECENT_MS);
    try { st = window.Wallet && Wallet.get ? Wallet.get() : null; } catch (e) {}
    function add(cat, at, title, body, link) {
      if (!at || p.off.indexOf(cat) !== -1 || at < soon) return;
      out.push({ cat: cat, id: IDS[cat], at: at, title: title, body: body, link: link });
    }
    // Streak: the login day is a UTC day, so the streak lapses at UTC midnight
    // after the first unclaimed day. Four hours before, moved out of quiet hours.
    var last = st && st.login_last_date ? String(st.login_last_date).slice(0, 10) : '';
    var claimed = last === utcDay(now), alive = claimed || last === utcDay(now.getTime() - 86400e3);
    if (st && (st.login_streak || 0) >= 2 && alive) {
      var lapse = nextUtcMidnight(claimed ? nextUtcMidnight(now) : now);
      var s = st.login_streak;
      add('streak', placeable(new Date(lapse.getTime() - 4 * 3600e3), p, lapse),
        'Keep your ' + s + '-day streak', 'Open VINALL before it resets to make it ' + (s + 1) + '.', 'streak');
    }
    // Missions: Discs earned and not claimed, three hours on, before the day resets.
    var dm = document.getElementById('dm-toggle');
    if (dm && dm.classList.contains('ready')) {
      var reset = nextUtcMidnight(now);
      add('missions', placeable(new Date(now.getTime() + 3 * 3600e3), p, reset), 'Discs waiting', 'You finished a mission. Claim your Discs before the day resets.', 'missions');
    }
    // Calendar: the Calendar's own times and copy, only for somebody who keeps one.
    var calUsed = false;
    try { calUsed = !!(window.Cal && Cal._t && Object.keys(Cal._t.load().d || {}).length); } catch (e) {}
    if (calUsed && Cal.notify && Cal.notify.plan) {
      Cal.notify.plan(now).forEach(function (x) {
        if (x.kind === 'day') add('sotd', placeable(x.at, p), x.title, x.body, 'sotd');
        if (x.kind === 'week') {
          var w = weekSummary(now);
          add('weekly', placeable(x.at, p), 'Your week in music',
            (w.n ? w.n + (w.n === 1 ? ' record' : ' records') + ' rated' + (w.top ? '. Top of the week: ' + w.top.name + '.' : '.') + ' ' : '') + 'Crown your Song of the Week.', 'weekly');
        }
      });
    } else {
      // No Calendar: the summary still comes, when there is something to sum up.
      var w2 = weekSummary(now);
      if (w2.n >= 3) {
        var sun = atLocal(now, (7 - now.getDay()) % 7, 18, 30);
        if (sun <= now) sun = atLocal(sun, 7, 18, 30);
        add('weekly', placeable(sun, p), 'Your week in music', w2.n + ' records rated' + (w2.top ? '. Top of the week: ' + w2.top.name + ' by ' + w2.top.artist : '') + '.', 'foryou');
      }
    }
    // Free spin: after one is used, when the next is ready (six hours on).
    var spinNext = opts.spinNext != null ? opts.spinNext : (spinAsk.uid === me() && spinAsk.used ? spinAsk.next : 0);
    if (spinNext && spinNext > now.getTime()) {
      add('spin', afterQuiet(new Date(spinNext), p), 'Your free spin is ready', 'A free turn of the Draw is waiting in the Shop.', 'spin');
    }
    // For You: one quiet invitation back after three days away.
    add('foryou', placeable(atLocal(now, 3, 19, 0), p), 'New songs in For You', 'Thirty-second previews picked from your ratings.', 'foryou');
    return out;
  }
  // One a day: the most useful candidate on each local day.
  function capped(list) {
    var byDay = {};
    list.forEach(function (x) {
      var k = x.at.toDateString(), cur = byDay[k];
      if (!cur || PRIO.indexOf(x.cat) < PRIO.indexOf(cur.cat)) byDay[k] = x;
    });
    return Object.keys(byDay).map(function (k) { return byDay[k]; }).sort(function (a, b) { return a.at - b.at; });
  }
  function cancelLocal() {
    if (!canLocal()) return Promise.resolve();
    return N.call('LocalNotifications', 'cancel', { notifications: Object.keys(IDS).map(function (k) { return { id: IDS[k] }; }) });
  }
  var syncing = null;
  function sync() {
    if (syncing) return syncing;
    syncing = (async function () {
      try {
        if (!canLocal()) return { ok: false, why: 'plugin-absent' };
        await cancelLocal();
        if (!prefs().on || !signedIn()) return { ok: true, scheduled: 0 };
        if ((await permission()) !== 'granted') return { ok: false, why: 'permission' };
        await refreshSpin();
        var uid = me(), list = capped(plan(new Date()));
        if (list.length) {
          await N.call('LocalNotifications', 'schedule', { notifications: list.map(function (x) {
            return { id: x.id, title: x.title, body: x.body, schedule: { at: x.at, allowWhileIdle: true }, extra: { link: x.link, uid: uid, cat: x.cat } };
          }) });
        }
        return { ok: true, scheduled: list.length, plan: list };
      } catch (e) { report('sync', { e: String(e).slice(0, 80) }); return { ok: false, why: 'error' }; }
      finally { setTimeout(function () { syncing = null; }, 0); }
    })();
    return syncing;
  }
  var soonT = 0;
  function syncSoon() { clearTimeout(soonT); soonT = setTimeout(sync, 800); }

  /* ---------------------------------------------------------------- switching on */
  async function enable() {
    var ok = await requestPermission();
    var p = prefs(); p.on = ok; savePrefs(p);
    try { localStorage.setItem('crate_reminders_on', ok ? '1' : '0'); } catch (e) {}
    if (ok) { await pushServerPrefs(); register(); }
    sync();
    return ok;
  }
  async function disable() {
    var p = prefs(); p.on = false; savePrefs(p);
    try { localStorage.setItem('crate_reminders_on', '0'); } catch (e) {}
    await forget();
  }
  function setCat(cat, on) {
    var p = prefs(), i = p.off.indexOf(cat);
    if (on && i !== -1) p.off.splice(i, 1);
    if (!on && i === -1) p.off.push(cat);
    savePrefs(p);
    if (SERVER.some(function (s) { return s[0] === cat; })) pushServerPrefs();
    else syncSoon();
  }
  function setQuiet(on) { var p = prefs(); p.quiet.on = !!on; savePrefs(p); pushServerPrefs(); syncSoon(); }

  /* A gentle ask at a moment that makes the point, once a month at most, only
     while iOS would still show its prompt. Never on first launch. */
  var ASKS = {
    follow: ['Know when they follow back?', 'VINALL can tell you about follows, challenges and replies. Only the things you choose.'],
    challenge: ['Know when it’s your turn?', 'Get a notification when they play their turn or the result is in.'],
    streak: ['Keep your streak safe?', 'One reminder before it resets, at a sensible hour. Nothing else unless you ask for it.']
  };
  async function suggest(why) {
    if (!N.on || prefs().on || !signedIn() || !window.ask || !ASKS[why]) return;
    var last = 0; try { last = +localStorage.getItem('vx_notify_asked') || 0; } catch (e) {}
    if (Date.now() - last < 30 * 86400e3) return;
    if ((await permission()) !== 'prompt') return;
    try { localStorage.setItem('vx_notify_asked', String(Date.now())); } catch (e) {}
    var go = await ask({ title: ASKS[why][0], body: ASKS[why][1], confirm: 'Turn on', cancel: 'Not now' });
    if (go) enable();
  }

  /* ---------------------------------------------------------------- Settings */
  function E(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function row(id, name, note, on, dis) {
    return '<div class="set-row nfy-row"><div class="set-copy"><div class="set-name">' + E(name) + '</div>' + (note ? '<div class="set-note">' + E(note) + '</div>' : '') +
      '</div><input type="checkbox" data-nfy="' + id + '"' + (on ? ' checked' : '') + (dis ? ' disabled' : '') + '></div>';
  }
  async function paintSettings() {
    var host = document.getElementById('nfy-settings'); if (!host) return;
    var p = prefs(), perm = await permission(), live = p.on && perm === 'granted';
    // iOS Settings shape: one inset list per section, hairlines between rows.
    function list(rows) { return '<div class="nfy-list">' + rows.join('') + '</div>'; }
    var h = list([row('on', 'Allow notifications', perm === 'denied' ? 'Turned off in iPhone Settings › VINALL.' : '', live, perm === 'denied')]);
    if (live) {
      h += '<div class="nfy-sub">From people</div>' + list(SERVER.map(function (s) { return row(s[0], s[1], s[2], p.off.indexOf(s[0]) === -1); }));
      h += '<div class="nfy-sub">Reminders</div>' + list(LOCAL.map(function (s) { return row(s[0], s[1], s[2], p.off.indexOf(s[0]) === -1); }));
      h += list([row('quiet', 'Quiet hours', '10pm to 8am. People’s notifications arrive silently.', p.quiet.on)]);
      h += '<p class="nfy-foot">At most one reminder a day, and never one for something you’ve already done.</p>';
    }
    host.innerHTML = h;
  }
  document.addEventListener('change', async function (e) {
    var t = e.target; if (!t || !t.matches || !t.matches('#nfy-settings [data-nfy]')) return;
    var k = t.getAttribute('data-nfy');
    if (k === 'on') { if (t.checked) { t.disabled = true; await enable(); } else await disable(); paintSettings(); return; }
    if (k === 'quiet') { setQuiet(t.checked); return; }
    setCat(k, t.checked);
  });

  /* ---------------------------------------------------------------- life cycle */
  function boot() {
    // Cal schedules through this from now on (its changed() calls notify.sync).
    if (window.Cal && Cal.notify && Cal.notify.sync !== sync) Cal.notify.sync = sync;
  }
  var tries = 0;
  (function waitCal() { boot(); if (!(window.Cal && Cal.notify) && tries++ < 40) setTimeout(waitCal, 500); })();
  var lastUid = null;
  function onViewer() {
    var uid = me();
    if (uid === lastUid) return;
    var was = lastUid; lastUid = uid;
    if (!uid) { cancelLocal(); return; }
    if (was === null) { pullServerPrefs().then(function () { register(); syncSoon(); }); return; }
    // A different account on this phone: its own token row, its own reminders.
    pullServerPrefs().then(function () { register(); syncSoon(); });
  }
  window.addEventListener('vinall-viewer-change', function () { setTimeout(onViewer, 0); });
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { touch(); sync(); return; }   // leaving: re-laid from what was just done
    touch(); register(); syncSoon();
  });
  window.addEventListener('vinall:calendar', syncSoon);
  window.addEventListener('vinall:spin', function (e) {
    var d = e && e.detail; if (!d || !me()) return;
    noteSpin({ available: d.available, next_at: d.next_at }, me()); syncSoon();
  });
  setTimeout(function () { touch(); onViewer(); }, 1500);

  window.Notify = {
    allows: allows, prefs: prefs, permission: permission, enable: enable, disable: disable, setCat: setCat, setQuiet: setQuiet,
    sync: sync, syncSoon: syncSoon, register: register, forget: forget, open: open, suggest: suggest, paintSettings: paintSettings,
    _t: { plan: plan, capped: capped, placeable: placeable, quietAt: quietAt, weekSummary: weekSummary, IDS: IDS }
  };
  // The old API (discover.js): a switch, a permission ask, a re-lay.
  window.Reminders = {
    isOn: function () { return prefs().on; },
    setOn: function (v) { if (v) enable(); else disable(); },
    sync: syncSoon,
    requestPermission: requestPermission
  };
})();
