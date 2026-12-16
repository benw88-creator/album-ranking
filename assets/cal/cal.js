/* VINALL CALENDAR 1.0.2 (window.Cal): your life, remembered through music.

   One song a day (prompted from 20:00 local), one song a week (Sunday evening),
   kept as a diary you browse by month, week and day.

   DATA. One synced key, crate_calendar_v1 (rides app_state through SYNC_KEYS,
   so account deletion already covers it; no migration):
     { v:1,
       d: { 'YYYY-MM-DD': { s:{id,name,artist,album,art}, mood, note, at, late } },
       w: { '<monday YYYY-MM-DD>': { s, from:'YYYY-MM-DD'|null, at } },
       m: { 'YYYY-MM': { s, from, at } },          // Song of the Month (∞)
       r: { 'YYYY-MM-DD:now|all': { from:[slim], to:[slim], at } } }   // Top 5 / Top 10 changes (noteTops)
   A removal is a tombstone { x:1, at } so a merge cannot bring it back.
   Cal.merge(a, b) keeps the newer `at` per entry; index.html pullAndMerge calls it.
   Prompt state (what was shown today) is local only: crate_cal_local_v1, wiped
   on an account switch like every crate_ key, never synced.

   DATES are local calendar days built from date parts, never toISOString (UTC
   would put a 00:30 BST pick on the wrong day). Weeks run Monday to Sunday.

   EDIT RULES. Today and yesterday: choose or change freely. Two to six days
   back: allowed, marked "added later". Older: closed, shown as a quiet missed
   day. Mood and note can be changed on any day that has a song. Never future.

   RIGHTS. Only the slim item is stored (never a clip url). Sleeves appear unaltered,
   through the same pipeline Favourites uses (Rights.rememberArtwork + apple.js
   hydrate; knownArt for one already found), and the intro shows the person's own
   records the same way. Share cards: since build 10 every exported card is VINALL-drawn,
   with no sleeve (CARD_ART off: exporting Apple artwork is not granted). Before that, under Rights the day and month
   cards carried the Apple sleeves, resolved before export, fetched as CORS blobs (no
   tainted canvas), drawn whole with nothing over them, credited "Artwork provided
   courtesy of iTunes" with Apple's unaltered badge; Deezer sleeves (web) never go on a card (Deezer terms III.2), so web
   cards and the week/year cards stay VINALL-drawn. Monetisation is off in 1.0.2, so
   no sleeve sits on a paid surface; a paid tier must revisit this.

   TIERS. Basic: the whole diary (daily + weekly picks, all history, day
   detail, share a day). VINALL ∞ (window.Entitlements, owned by assets/inf/):
   Memory Mosaic year view, month recap + Song of the Month, week/month/year
   share cards. With Entitlements absent or teasers() false (13-17), ∞
   surfaces are not shown at all: no lock without a way in.

   NOTIFICATIONS. Cal.notify.plan(now) gives the next daily (20:00) and weekly
   (Sunday 18:00) prompts with their copy. Cal.notify.sync() schedules them
   through Capacitor LocalNotifications when that plugin exists; the Lab app
   does not bundle it yet, so it reports {ok:false, why:'plugin-absent'} and
   the in-app prompt (maybePrompt) carries the habit. Sound: none (five owner
   sfx only); haptics through buzz(). */
(function () {
  'use strict';
  var KEY = 'crate_calendar_v1', LKEY = 'crate_cal_local_v1';
  var DAY_HOUR = 20, WEEK_HOUR = 18;
  /* Emotions (owner 2026-12-11). Stored keys never change, so every saved day keeps its
     emotion on every build: tender is shown as Romantic, calm as Peaceful, blue as Sad,
     fired as Energised; angry and reflective are new. Order = the two-column grid. */
  var MOODS = [
    ['euphoric', 'Euphoric', '#FFC233'], ['nostalgic', 'Nostalgic', '#A974FF'],
    ['blue', 'Sad', '#4A8BFF'], ['calm', 'Peaceful', '#2FD3C0'],
    ['tender', 'Romantic', '#FF6AA8'], ['fired', 'Energised', '#FF8A2A'],
    ['angry', 'Angry', '#FF453A'], ['reflective', 'Reflective', '#C9CED8']
  ];
  var MOOD = {}; MOODS.forEach(function (m) { MOOD[m[0]] = m; });
  var WD = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  var MN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  /* ---------------------------------------------------------------- utils */
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function buzz(k) { if (window.buzz) try { window.buzz(k); } catch (x) {} }
  function toast(m) { if (window.toast) try { window.toast(m); } catch (x) {} }
  function report(m, x) { try { if (window.reportIssue) reportIssue('cal: ' + m, x); } catch (e) {} }
  function th(u, px) { return u ? (window.thumb ? window.thumb(u, px) : u) : ''; }
  function rights() { return !!(window.Rights && Rights.ON); }
  function remember(s) { if (rights() && s && Rights.rememberArtwork) try { Rights.rememberArtwork(s, 'song'); } catch (x) {} }
  /* THE RECORDING ITSELF, BY ITS OWN ID (1.0.2 final). A kept song carries the catalogue id it
     was picked under: `am<digits>` under Rights (Apple), a bare number on the web (Deezer).
     /api/catalogue?path=track answers it with the preview, the album id and the sleeve: on the
     device from Apple's lookup (apple.js, never a search, so "All That" by Mac Miller is found
     where a search by name returns 25 other songs), on the web from the server. An id from the
     other catalogue is never sent (an Apple id never goes to Deezer, a bare number never to
     Apple). Memory only, four minutes: the preview url is a signed credential, never stored. */
  var recs = {};
  function ownId(s) {
    var id = String((s && s.id) || '');
    return rights() ? (/^am\d+$/.test(id) ? id : '') : (/^\d+$/.test(id) ? id : '');
  }
  // An album id of the catalogue in use, or ''.
  function ownAlbum(s) { var id = String((s && s.albumId) || ''); return rights() ? (/^am\d+$/.test(id) ? id : '') : (/^\d+$/.test(id) ? id : ''); }
  function recording(s, fresh) {
    var id = ownId(s); if (!id) return Promise.resolve(null);
    var c = recs[id];
    if (c && !fresh && Date.now() - c.at < 240000) return c.p;
    var base = (window.Native && Native.api) || '';
    var p = fetch(base + '/api/catalogue?path=track&id=' + encodeURIComponent(id) + (fresh ? '&t=' + Date.now() : ''), { priority: 'high' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        if (!j || j.error) return null;
        var al = j.album || (j.track && j.track.album) || null, im = al && al.images && al.images[0];
        return { preview: j.preview_url || null, ms: j.duration_ms ? Math.min(30000, j.duration_ms) : 30000,
          albumId: al && al.id ? String(al.id) : '', album: al ? (al.name || al.title || '') : '', art: (im && im.url) || '' };
      })
      .catch(function () { delete recs[id]; return null; });
    recs[id] = { at: Date.now(), p: p };
    return p;
  }
  function fold(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ''); }
  function reduced() { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } }

  /* ---------------------------------------------------------------- dates */
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function now() { return new Date(); }
  function dk(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function mk(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1); }
  function pd(k) { var p = String(k).split('-'); return new Date(+p[0], +p[1] - 1, +(p[2] || 1), 12); }
  function add(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 12); }
  function monday(d) { return add(d, -((d.getDay() + 6) % 7)); }
  function wk(d) { return dk(monday(d)); }
  function between(a, b) { return Math.round((pd(dk(b)) - pd(dk(a))) / 864e5); }   // whole days a → b
  function today() { return dk(now()); }
  function longDate(k) { var d = pd(k); return d.getDate() + ' ' + MN[d.getMonth()]; }
  function shortDate(k) { var d = pd(k); return WD[(d.getDay() + 6) % 7].slice(0, 3) + ' ' + d.getDate() + ' ' + MN[d.getMonth()].slice(0, 3); }
  function wdName(k) { return WD[(pd(k).getDay() + 6) % 7]; }
  function weekLabel(mon) {
    var a = pd(mon), b = add(a, 6);
    return a.getMonth() === b.getMonth() ? a.getDate() + ' – ' + b.getDate() + ' ' + MN[b.getMonth()].slice(0, 3)
      : a.getDate() + ' ' + MN[a.getMonth()].slice(0, 3) + ' – ' + b.getDate() + ' ' + MN[b.getMonth()].slice(0, 3);
  }
  function monthName(m) { var d = pd(m + '-01'); return MN[d.getMonth()]; }

  /* ---------------------------------------------------------------- store */
  /* One parse per change, not per read: a month page asks day() for every cell and streak()
     walks back day by day, and each used to re-parse the whole diary. Keyed on the stored
     string, so a cloud merge or another tab's write (both land in localStorage) is seen at
     once. Callers that change the doc always save() it, which rewrites the string. */
  var memoRaw = null, memoDoc = null;
  function rawDoc() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function load() {
    var raw = rawDoc();
    if (memoDoc && raw === memoRaw) return memoDoc;
    var o = null; try { o = JSON.parse(raw); } catch (e) {}
    if (!o || typeof o !== 'object') o = {};
    o.v = 1; o.d = o.d || {}; o.w = o.w || {}; o.m = o.m || {}; o.r = o.r || {};
    memoRaw = raw; memoDoc = o;
    return o;
  }
  function save(o) {
    memoDoc = null;
    try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) { report('save failed', { e: String(e) }); toast('Could not save that'); return false; }
    if (window.Cloud && Cloud.push) try { Cloud.push(KEY); } catch (e) {}
    changed();
    return true;
  }
  function liveE(e) { return e && !e.x && e.s ? e : null; }
  function day(k) { return liveE(load().d[k]); }
  function week(mon) { return liveE(load().w[mon]); }
  function month(m) { return liveE(load().m[m]); }
  function merge(a, b) {
    var A = a || {}, B = b || {}, out = { v: 1, d: {}, w: {}, m: {}, r: {} };
    ['d', 'w', 'm', 'r'].forEach(function (s) {
      var x = A[s] || {}, y = B[s] || {};
      Object.keys(y).forEach(function (k) { out[s][k] = y[k]; });
      Object.keys(x).forEach(function (k) { if (!out[s][k] || ((x[k] && x[k].at) || 0) >= ((out[s][k] && out[s][k].at) || 0)) out[s][k] = x[k]; });
    });
    return out;
  }
  function local() { try { return JSON.parse(localStorage.getItem(LKEY)) || {}; } catch (e) { return {}; } }
  function setLocal(p) { var o = local(); Object.keys(p).forEach(function (k) { o[k] = p[k]; }); try { localStorage.setItem(LKEY, JSON.stringify(o)); } catch (e) {} }

  function slim(it) {
    if (!it) return null;
    var name = it.name || it.title || '', artist = it.artist || (it.artists && it.artists[0] && it.artists[0].name) || '';
    var album = it.album ? (typeof it.album === 'string' ? it.album : (it.album.name || it.album.title || '')) : (it.albumName || '');
    var art = it.art || (it.album && it.album.images && it.album.images[0] && it.album.images[0].url) || '';
    // The record the song is on, by id, so its album page opens without a search (picker 1.0.2 final).
    var albumId = it.albumId || it.album_id || (it.album && typeof it.album === 'object' && it.album.id) || '';
    if (art && !/^(https?:)?\/\//.test(art) && art.charAt(0) !== '/') art = '';
    var o = { id: it.id != null ? String(it.id) : '', name: String(name).slice(0, 200), artist: String(artist).slice(0, 200) };
    if (album) o.album = String(album).slice(0, 200);
    if (art) o.art = art;
    if (albumId) o.albumId = String(albumId).slice(0, 64);
    return o.name ? o : null;
  }

  /* ---------------------------------------------------------------- charts
     Ranking history: every committed change to Top 5 right now (top_songs_now) and
     Top 10 of all time (top_songs_all), wherever it was made. Cloud.saveProfile reads
     what the server held just before the write and calls noteTops(before, fields) only
     after the upsert succeeds, so a failed save, a row still under the finger or a save
     that changes nothing is never recorded, and "before" is the server's truth.
       r: { 'YYYY-MM-DD:now'|'YYYY-MM-DD:all': { from:[slim], to:[slim], at } }
     One entry per list per local day: a second change keeps the day's first `from`; a
     day that ends where it began becomes a tombstone. Nothing is shown before the first
     recorded day: earlier lists were never seen, so they are never drawn. */
  var LISTS = { now: ['top_songs_now', 5, 'Top 5 right now', 'Top 5', 'Top 5 Songs ATM'], all: ['top_songs_all', 10, 'Top 10 of all time', 'Top 10', 'Top 10 Songs OAT'] };
  function sameSong(a, b) { return !!(a && b && ((a.id && a.id === b.id) || (fold(a.name) && fold(a.name) === fold(b.name) && fold(a.artist) === fold(b.artist)))); }
  function slimList(arr, max) { return (Array.isArray(arr) ? arr : []).map(slim).filter(Boolean).slice(0, max); }
  function sameList(a, b) { return a.length === b.length && a.every(function (x, i) { return sameSong(x, b[i]); }); }
  // ponytail: every change lives in the one synced doc (≤2 entries a day, ≤10 slim songs each);
  // split by year if app_state rows ever get heavy. Two devices changing one list on the same
  // day: the later write's `from` wins; the day's final list is always right.
  function noteTops(before, fields) {
    if (!before || !fields) return false;
    var o = load(), t = today(), hit = false;
    Object.keys(LISTS).forEach(function (k) {
      var L = LISTS[k]; if (!(L[0] in fields) || !(L[0] in before)) return;
      var from = slimList(before[L[0]], L[1]), to = slimList(fields[L[0]], L[1]);
      if (sameList(from, to)) return;
      var key = t + ':' + k, e = rkE(o.r[key]), f0 = e ? e.from : from;
      o.r[key] = sameList(f0, to) ? { x: 1, at: Date.now() } : { from: f0, to: to, at: Date.now() };
      hit = true;
    });
    if (hit && save(o) && root) rerender();
    return hit;
  }
  function rkE(e) { return e && !e.x && e.to ? e : null; }
  function rkOn(k, l) { return rkE(load().r[k + ':' + l]); }
  function rkDays() { var r = load().r, out = {}; Object.keys(r).forEach(function (x) { if (rkE(r[x])) out[x.slice(0, 10)] = 1; }); return out; }
  // The list as it stood at the end of day k: the latest change on or before it.
  function rkAsOf(k, l) {
    var r = load().r, best = null;
    Object.keys(r).forEach(function (x) { if (x.slice(11) === l && x.slice(0, 10) <= k && rkE(r[x]) && (!best || x > best)) best = x; });
    return best ? r[best].to : null;
  }
  function diff(e) {
    var rows = e.to.map(function (s, i) { var j = -1; e.from.forEach(function (x, n) { if (sameSong(x, s)) j = n; }); return { s: s, i: i, mv: j < 0 ? 'new' : j - i }; });
    return { rows: rows, out: e.from.filter(function (x) { return !e.to.some(function (y) { return sameSong(x, y); }); }) };
  }
  function summary(e) {
    var d = diff(e), n = 0, m = 0, p = [];
    d.rows.forEach(function (r) { if (r.mv === 'new') n++; else if (r.mv) m++; });
    if (n) p.push(n + ' new'); if (m) p.push(m + ' moved'); if (d.out.length) p.push(d.out.length + ' out');
    return p.join(' · ');
  }
  function chartHtml(l, list, e) {
    var d = e ? diff(e) : null, rows = d ? d.rows : list.map(function (s, i) { return { s: s, i: i, mv: 0 }; });
    var html = rows.map(function (r) {
      var mv = !d ? '' : r.mv === 'new' ? '<i class="cal-rk-mv cal-rk-new">New</i>' : r.mv > 0 ? '<i class="cal-rk-mv cal-rk-up" aria-label="Up ' + r.mv + '">↑' + r.mv + '</i>'
        : r.mv < 0 ? '<i class="cal-rk-mv cal-rk-dn" aria-label="Down ' + (-r.mv) + '">↓' + (-r.mv) + '</i>' : '<i class="cal-rk-mv" aria-label="No change">–</i>';
      return '<li class="cal-rk-r"><b class="cal-rk-n">' + (r.i + 1) + '</b>' + sleeve(r.s, 120) + '<span class="cal-rk-t"><b>' + esc(r.s.name) + '</b><em>' + esc(r.s.artist) + '</em></span>' + mv + '</li>';
    }).join('');
    var out = d && d.out.length ? '<p class="cal-rk-out"><span>Dropped out</span>' + d.out.map(function (s) { return '<b>' + esc(s.name) + '</b>'; }).join(', ') + '</p>' : '';
    return '<div class="cal-rk"><div class="cal-rk-h"><b>' + LISTS[l][2] + '</b>' + (d ? '<em>' + summary(e) + '</em>' : '') + '</div>' +
      (html ? '<ol>' + html + '</ol>' : '<p class="cal-muted">Empty at the end of this day.</p>') + out + '</div>';
  }
  // The day page's section: what changed that day, and the way into both lists as they stood.
  function chartsSec(k) {
    if (!rkAsOf(k, 'now') && !rkAsOf(k, 'all')) return '';
    var ch = ['now', 'all'].filter(function (l) { return rkOn(k, l); });
    return '<section class="cal-sec"><h3>Your charts</h3>' + ch.map(function (l) { return chartHtml(l, null, rkOn(k, l)); }).join('') +
      (ch.length < 2 ? '<button type="button" class="cal-rk-link" data-cal="charts" data-v="' + k + '"><span>' + (ch.length ? 'Both lists at the end of this day' : 'Your Top 5 and Top 10 on ' + esc(longDate(k))) + '</span>' + ICON.next + '</button>' : '') + '</section>';
  }

  /* ---------------------------------------------------------------- rules */
  function dayState(k) {
    var age = between(pd(k), now());
    if (age < 0) return 'future';
    if (age <= 1) return 'open';
    if (age <= 6) return 'late';
    return 'closed';
  }
  // A week opens on its Sunday and stays open for the following week.
  function weekState(mon) {
    var sun = add(pd(mon), 6), age = between(sun, now());
    if (age < 0) return between(pd(mon), now()) < 0 ? 'future' : 'soon';
    return age <= 7 ? 'open' : 'closed';
  }
  // Song of the Month (∞): the month's last week, and through the next month.
  function monthState(m) {
    var n = now(), cur = mk(n), first = pd(m + '-01'), next = mk(new Date(first.getFullYear(), first.getMonth() + 1, 1, 12));
    if (m === cur) return n.getDate() >= 22 ? 'open' : 'soon';
    if (next === cur) return 'open';
    return m > cur ? 'future' : 'closed';
  }
  function setDay(k, s, extra) {
    var st = dayState(k); if (st === 'future' || st === 'closed') return false;
    var o = load(), prev = liveE(o.d[k]) || {}, e = { s: s, at: Date.now() };
    if (prev.mood) e.mood = prev.mood; if (prev.note) e.note = prev.note;
    if (extra) Object.keys(extra).forEach(function (x) { if (extra[x] == null || extra[x] === '') delete e[x]; else e[x] = extra[x]; });
    if (st === 'late' || prev.late) e.late = 1;
    o.d[k] = e; return save(o);
  }
  function patchDay(k, p) {
    var o = load(), e = liveE(o.d[k]); if (!e) return false;
    e = Object.assign({}, e, p, { at: Date.now() });
    Object.keys(p).forEach(function (x) { if (p[x] == null || p[x] === '') delete e[x]; });
    o.d[k] = e; return save(o);
  }
  function clearDay(k) { var o = load(); o.d[k] = { x: 1, at: Date.now() }; return save(o); }
  function setWeek(mon, s, from) { var o = load(); o.w[mon] = { s: s, from: from || null, at: Date.now() }; return save(o); }
  function setMonth(m, s, from) { var o = load(); o.m[m] = { s: s, from: from || null, at: Date.now() }; return save(o); }

  /* ---------------------------------------------------------------- facts */
  function daysIn(prefix) {
    var o = load(), out = [];
    Object.keys(o.d).forEach(function (k) { if (k.indexOf(prefix) === 0 && liveE(o.d[k])) out.push(k); });
    return out.sort();
  }
  function allDays() { return daysIn(''); }
  function streak() {
    var d = now(), n = 0;
    if (!day(dk(d))) d = add(d, -1);
    while (day(dk(d))) { n++; d = add(d, -1); }
    return n;
  }
  function longestRun(keys) {
    var best = 0, run = 0, prev = null;
    keys.forEach(function (k) { run = prev && between(pd(prev), pd(k)) === 1 ? run + 1 : 1; best = Math.max(best, run); prev = k; });
    return best;
  }
  function hueOf(s) { var h = 0, t = fold((s && s.name) + '|' + (s && s.artist)); for (var i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) % 360; return h; }
  function colourOf(e) { return e && e.mood && MOOD[e.mood] ? MOOD[e.mood][2] : 'hsl(' + hueOf(e && e.s) + ' 62% 58%)'; }
  function quickPicks(exclude) {
    var seen = {}, out = [];
    if (exclude) seen[fold(exclude.name + exclude.artist)] = 1;
    var pool = [];
    try { var L = window.loadLikedSongs ? loadLikedSongs() : {}; Object.keys(L || {}).forEach(function (k) { pool.push([L[k], (L[k] && L[k].savedAt) || 0]); }); } catch (e) {}
    try { var S = window.loadSongs ? loadSongs() : {}; Object.keys(S || {}).forEach(function (k) { var x = S[k]; pool.push([x, Math.max((x && x.ratedAt) || 0, (x && x.savedAt) || 0)]); }); } catch (e) {}
    var o = load(); Object.keys(o.d).forEach(function (k) { var e = liveE(o.d[k]); if (e) pool.push([e.s, e.at || 0]); });
    pool.sort(function (a, b) { return b[1] - a[1]; });
    for (var i = 0; i < pool.length && out.length < 6; i++) {
      var s = slim(pool[i][0]); if (!s) continue;
      var f = fold(s.name + s.artist); if (seen[f]) continue; seen[f] = 1; out.push(s);
    }
    return out;
  }

  /* ---------------------------------------------------------------- tiers */
  function plus() { try { return !!(window.Entitlements && Entitlements.has && Entitlements.has('unlimited')); } catch (e) { return false; } }
  function teasers() {
    var E = window.Entitlements; if (!E) return false;
    if (E.teasers) try { return !!E.teasers(); } catch (e) { return false; }
    return true;
  }
  function showPlus() { return plus() || teasers(); }
  // ∞ marks only while a paid tier exists (assets/inf/inf.js MONETISATION; the free source says paid() false).
  function paid() { try { return !!(window.Entitlements && Entitlements.paid && Entitlements.paid()); } catch (e) { return false; } }
  function unlock(then) {
    if (plus()) { then && then(); return; }
    var E = window.Entitlements; if (!E) return;
    buzz('press');
    try {
      if (E.require) { if (E.require('unlimited', { from: 'calendar', onUnlock: function () { if (then) setTimeout(then, 60); } })) then && then(); }
      else if (E.open) E.open('calendar');
    } catch (e) { report('unlock failed', { e: String(e) }); }
  }

  /* ---------------------------------------------------------------- glyphs */
  var ICON = {
    cal: '<svg viewBox="0 0 26 26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="3.5" y="5" width="19" height="17.5" rx="4.5"/><path d="M3.5 10.5h19M9 2.8v4M17 2.8v4"/><circle cx="13" cy="16.4" r="2.3" fill="currentColor" stroke="none"/></svg>',
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
    next: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>',
    star: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.8l2.7 5.9 6.4.7-4.8 4.3 1.4 6.3L12 16.8 6.3 20l1.4-6.3L2.9 9.4l6.4-.7z"/></svg>',
    share: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V3.5M7.5 8L12 3.5 16.5 8"/><path d="M5 12.5v6a2 2 0 002 2h10a2 2 0 002-2v-6"/></svg>',
    chart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M5 19V11M12 19V5M19 19v-5"/></svg>',
    pen: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15.5 4.5l4 4L8.5 19.5H4.5v-4z"/><path d="M13 7l4 4"/></svg>',
    x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg>',
    more: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5.5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="18.5" cy="12" r="2"/></svg>',
    flame: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21.5c-4.1 0-7-2.8-7-6.6 0-2.9 1.7-5 3.4-6.8.3 1.9 1.3 3.1 2.6 3.6-.4-3.6 1.1-6.9 4.2-9.2-.1 3 1.3 4.8 2.8 6.6 1.3 1.6 2 3.3 2 5.6 0 4-3.3 6.8-8 6.8z"/></svg>',
    days: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><rect x="3" y="4.8" width="18" height="16.4" rx="3.6"/><path d="M3 9.8h18M8 2.6v4.2M16 2.6v4.2"/></svg>',
    swap: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 7h3.3c2.2 0 3.4.9 4.6 2.9l2.2 4.2c1.1 2 2.3 2.9 4.6 2.9h2.3M17.8 14.5l2.7 2.5-2.7 2.5"/><path d="M3.5 17h3.3c1.6 0 2.7-.5 3.6-1.5M13.6 8.5c.9-1 2-1.5 3.6-1.5h3.3M17.8 4.5L20.5 7l-2.7 2.5"/></svg>',
    play: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.2v13.6c0 .8.9 1.3 1.6.8l10.3-6.8c.6-.4.6-1.2 0-1.6L9.6 4.4C8.9 3.9 8 4.4 8 5.2z"/></svg>',
    pause: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6.5" y="5" width="3.8" height="14" rx="1.2"/><rect x="13.7" y="5" width="3.8" height="14" rx="1.2"/></svg>',
    inf: '<svg viewBox="0 0 32 16" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M16 8c-2.6-3.6-4.6-5.4-7.4-5.4a5.4 5.4 0 000 10.8c2.8 0 4.8-1.8 7.4-5.4zm0 0c2.6 3.6 4.6 5.4 7.4 5.4a5.4 5.4 0 000-10.8c-2.8 0-4.8 1.8-7.4 5.4z"/></svg>'
  };
  // The VINALL ∞ lockup from assets/inf (the real wordmark + the mark), drawn at render
  // time: inf.js loads after this file and is absent off the Lab, where no ∞ surface renders.
  function infChip() {
    var lk = '';
    try { if (window.InfinityLab && InfinityLab.lockup) lk = InfinityLab.lockup('cal-inf-lk'); } catch (e) {}
    return '<span class="cal-inf">' + (lk || '<b>VINALL ∞</b>') + '</span>';
  }
  // e (a kept day or week) gives the sleeve its emotion's glowing rim: a box-shadow around
  // the frame, never anything over the artwork itself.
  function sleeve(s, px, cls, e) {
    remember(s);
    var mc = e && e.mood && MOOD[e.mood] ? MOOD[e.mood][2] : '';
    // A song kept without a sleeve url is looked up by name under Rights (apple.js hydrates
    // data-cover-key, the key rememberArtwork just filed). A failed load hides, never removes:
    // index.html's sleeve retry needs the element, so a cold-start miss comes back.
    // Under Rights only an Apple sleeve (or the app's own file) is drawn: a Deezer or legacy Spotify url kept
    // with a song (a web pick, an old rating) counts as no sleeve and is looked up on Apple, never requested.
    var own = s && s.art && (!rights() || /^\/(?!\/)/.test(s.art) || (Rights.isAppleArt && Rights.isAppleArt(s.art))) ? s.art : '';
    var ck = !own && rights() && window.Covers && s && s.name && s.artist ? Covers.key(s.artist, s.album || s.name) : '';
    // Already found this launch or before (apple.js's cache): drawn at once, never a blank that
    // waits for the hydrator again, so a page drawn twice does not flash.
    var known = ck ? knownArt(s) : '';
    if (known) ck = '';
    var src = known || own || '';
    return '<span class="cal-sl' + (cls ? ' ' + cls : '') + (mc ? ' cal-gl' : '') + '" style="--h:' + hueOf(s) + (mc ? ';--c:' + mc : '') + '">' +
      (src || ck ? '<img src="' + (ck ? '/assets/sleeve-blank.svg" data-cover-key="' + esc(ck) : esc(th(src, px || 320))) + '" alt="" decoding="async" loading="lazy" onerror="this.style.visibility=\'hidden\'">' : '<i class="cal-sl-mono">' + esc((s && s.name || '?').charAt(0)) + '</i>') + '</span>';
  }
  function knownArt(s) {
    try { var u = window.Covers && Covers.get ? Covers.get(s.artist, s.album || s.name) : null; return u && (!rights() || !Rights.isDeezerArt(u)) ? u : ''; } catch (e) { return ''; }
  }
  // The memory box asks one quiet question about the song itself: Why “Teardrop”?
  function whyQ(s) {
    var n = String((s && s.name) || '').trim();
    if (n.length > 34) n = n.slice(0, 32).replace(/\s+\S*$/, '') + '…';
    return n ? 'Why “' + n + '”?' : 'Why this song?';
  }
  function disc(e, cls) {
    return '<span class="cal-disc' + (cls ? ' ' + cls : '') + '" style="--c:' + colourOf(e) + '" aria-hidden="true"><i></i></span>';
  }

  /* ================================================================
     OVERLAY + NAVIGATION
     ================================================================ */
  var root = null, stack = [], cur = null, away = null;
  function isOpen() { return !!root && !away; }
  function open(screen, arg) {
    // Left for an album page and never came back (another tab, a deep link): start afresh.
    if (root && away) dispose();
    if (!root) {
      root = document.createElement('div'); root.className = 'cal'; root.id = 'cal';
      root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', 'VINALL Calendar');
      root.innerHTML = '<div class="cal-bar"><button type="button" class="cal-back" aria-label="Back">' + ICON.back + '</button><div class="cal-bar-t"></div><button type="button" class="cal-done">Done</button></div><div class="cal-body"></div>';
      document.body.appendChild(root);
      document.documentElement.classList.add('cal-on');
      root.querySelector('.cal-back').addEventListener('click', back);
      root.querySelector('.cal-done').addEventListener('click', function (ev) { if (!ev.currentTarget.dataset.cal) close(); });
      root.addEventListener('click', onClick);
      root.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && !$('.cal-sheet.open')) { ev.stopPropagation(); if ($('.cal-menu', root)) menu(false); else back(); } });
      root.querySelector('.cal-body').addEventListener('scroll', function () { if (root && $('.cal-menu.in', root)) menu(false); }, { passive: true });
      requestAnimationFrame(function () { if (root) root.classList.add('in'); });
      stack = [];
      buzz('soft');
    }
    if (!screen) screen = local().intro ? 'month' : 'intro';
    go(screen, arg);
  }
  function close() {
    if (!root) return;
    stopPlay();
    var r = root; root = null; stack = []; cur = null; away = null;
    document.documentElement.classList.remove('cal-on');
    r.classList.remove('in'); r.classList.add('out');
    setTimeout(function () { r.remove(); }, reduced() ? 0 : 320);
    paintEntries();
  }
  function dispose() { var r = root; root = null; stack = []; cur = null; away = null; if (r) r.remove(); document.documentElement.classList.remove('cal-on'); }

  /* PAGES ARE KEPT, NOT REBUILT (1.0.2 final). Opening a day from the month used to throw the
     month away and Back drew it again from nothing: scroll back at the top, every sleeve a
     blank waiting for its artwork again, every tile's entrance replayed, and the leaving page
     jumped to the top as it faded. That was the flash and the lag. Now each screen on the stack
     keeps its page and its scroll offset. Going forward parks the page (hidden, still laid out,
     so nothing replays); Back shows it again exactly as it was. A page is drawn again only if
     the diary changed underneath it (its stored string differs), and then in place at the same
     offset. */
  function body() { return root && root.querySelector('.cal-body'); }
  function park(e) {
    if (!e || !e.el) return;
    e.y = body().scrollTop;
    e.el.classList.add('parked'); e.el.setAttribute('aria-hidden', 'true'); e.el.inert = true;
    // Only the nearest few are kept (stepping day after day would otherwise keep every page);
    // an older one is drawn again if Back ever reaches it.
    for (var i = 0; i < stack.length - KEEP; i++) if (stack[i].el) { stack[i].el.remove(); stack[i].el = null; }
  }
  var KEEP = 5;
  // The page going away fades where it stands (not from the top of its scroll).
  function leave(pg, y) {
    if (!pg) return;
    pg.classList.remove('parked'); pg.classList.add('gone'); pg.style.top = -(y || 0) + 'px';
    pg.setAttribute('aria-hidden', 'true'); pg.inert = true;
    setTimeout(function () { pg.remove(); }, reduced() ? 0 : 180);
  }
  function bar(e) {
    root.querySelector('.cal-bar-t').textContent = e.title || '';
    root.querySelector('.cal-back').setAttribute('aria-label', stack.length > 1 ? 'Back' : 'Close');
    root.classList.toggle('cal-root', stack.length <= 1);
    root.dataset.s = e.s;
    var dn = root.querySelector('.cal-done');
    if (e.el && e.el.dataset.edit) { dn.textContent = 'Edit'; dn.dataset.cal = 'edit'; dn.dataset.v = e.el.dataset.edit; }
    else { dn.textContent = 'Done'; delete dn.dataset.cal; delete dn.dataset.v; }
  }
  function go(screen, arg, replace) {
    if (!root) return open(screen, arg);
    var top = stack[stack.length - 1];
    if (replace && top) { stack.pop(); leave(top.el, body().scrollTop); }
    else if (top) park(top);
    stack.push({ s: screen, a: arg });
    render();
  }
  function back() {
    buzz('tap');
    if (stack.length <= 1) { close(); return; }
    var gone = stack.pop(), b = body(), y = b.scrollTop;
    var e = stack[stack.length - 1];
    menu(false);
    if (e.el && e.el.isConnected && e.raw === rawDoc()) {
      e.el.classList.remove('parked'); e.el.removeAttribute('aria-hidden'); e.el.inert = false;
      e.el.classList.add('still');
      leave(gone.el, y);
      b.scrollTop = e.y || 0;
      bar(e); cur = e;
      repaintPlay(e.el);
      return;
    }
    leave(gone.el, y);
    if (e.el) e.el.remove();
    render(-1, e.y || 0);
  }
  function render(dir, keepY) {
    if (!root) return;
    var top = stack[stack.length - 1], fn = SCREENS[top.s];
    if (!fn) return;
    var b = body();
    var pg = document.createElement('div'); pg.className = 'cal-pg cal-pg-' + top.s + (dir === -1 ? ' rev' : '') + (keepY != null ? ' still' : '');
    var title = '';
    try { title = fn(pg, top.a) || ''; } catch (e) { report('render ' + top.s, { e: String(e && e.stack || e).slice(0, 400) }); pg.innerHTML = '<div class="cal-empty"><b>Something went wrong here.</b><p>Your calendar is safe. Try again in a moment.</p></div>'; }
    var old = top.el;
    top.el = pg; top.title = title; top.raw = rawDoc();
    menu(false);
    if (old && old.isConnected) { if (keepY != null) old.remove(); else leave(old, b.scrollTop); }
    b.appendChild(pg);
    b.scrollTop = keepY != null ? keepY : 0;
    bar(top);
    repaintPlay(pg);
    cur = top;
  }
  function repaintPlay(pg) { if (playing) { var pb = pg.querySelector('[data-cal="play"][data-v="' + playing.k + '"]'); if (pb) { playing.btn = pb; paintPlay(pb, true); } } }
  // The diary changed under the page on screen: draw it again where it stands.
  function rerender() { if (root && stack.length) { var y = body().scrollTop; render(0, y); } }

  /* AN ALBUM FROM THE CALENDAR (1.0.2 final). Tapping a day's sleeve, title or album opens
     the song on its album page, as everywhere else in VINALL, and Back from that page comes
     back to this day. The record is found first, by the album id the song was kept with or
     by the recording's own id (recording()); only then does the Calendar step aside. Before,
     a listener in social.js closed the Calendar and then searched by name: when the search
     missed (Apple's search does not find every song), nothing opened and you were on Home.
     The Calendar is hidden, not closed, with its pages and scroll: when history comes back to
     the entry it was opened over, it is shown again; any other way out closes it. */
  function openAlbumOf(k, btn) {
    var e = day(k); if (!e || !window.Go || !Go.song) return;
    if (btn) { if (btn.dataset.busy) return; btn.dataset.busy = '1'; }
    buzz('select');
    var s = e.s;
    Promise.resolve(ownAlbum(s) ? null : recording(s)).then(function (r) {
      if (!root || away) { if (btn) delete btn.dataset.busy; return undefined; }
      var aid = ownAlbum(s) || (r && r.albumId) || '';
      if (aid) return { album_id: aid, album: s.album || (r && r.album) || '', art: s.art || (r && r.art) || '' };
      // No id of this catalogue (an older pick): the catalogue's search by name, but only an exact
      // title and artist count. A nearest guess would open somebody else's record.
      return byName(s);
    }).then(function (hit) {
      if (btn) delete btn.dataset.busy;
      if (!root || away || hit === undefined) return;
      if (!hit || !hit.album_id) { toast('Couldn’t find that song’s album just now'); return; }
      goSong({ id: s.id, name: s.name, artist: s.artist, album: hit.album, album_id: hit.album_id, art: hit.art || s.art || '' });
    });
  }
  function byName(s) {
    if (typeof window.spotifyGet !== 'function') return Promise.resolve(null);
    var want = fold(s.name), wa = fold(s.artist);
    return spotifyGet('/search?' + new URLSearchParams({ q: (s.artist || '') + ' ' + s.name, type: 'track' }).toString()).then(function (d) {
      var items = (d && d.tracks && d.tracks.items) || [];
      var hit = items.filter(function (t) {
        var an = fold((t.artists || []).map(function (a) { return a.name; }).join(' '));
        return t && t.album && t.album.id && fold(t.name) === want && wa && an.indexOf(wa) >= 0;
      })[0];
      return hit ? { album_id: String(hit.album.id), album: hit.album.name || s.album || '', art: (window.pickImage ? pickImage(hit.album.images, 500) : '') } : null;
    }, function () { return null; });
  }
  function goSong(meta) {
    var st = history.state, idx = st && st.vinall ? (st.idx || 0) : -1;
    var mode0 = window.currentMode;
    stopPlay();
    away = { idx: idx, mode: mode0 };
    root.classList.add('away');
    document.documentElement.classList.remove('cal-on');
    Go.song(meta);
  }
  function unhide() {
    if (!root || !away) return;
    away = null;
    root.classList.remove('away');
    document.documentElement.classList.add('cal-on');
  }
  // A tab tap from the album page is a new place, even when the tab bar gets there by going back through
  // history (Home is reached by popping to it): the Calendar is closed for good, never shown over that tab.
  document.addEventListener('click', function (ev) { if (root && away && ev.target && ev.target.closest && ev.target.closest('#modes')) dispose(); }, true);
  window.addEventListener('popstate', function () {
    if (!root || !away) return;
    var st = history.state, idx = st && st.vinall ? (st.idx || 0) : -1;
    // setMode('…','pop') runs in the app's own popstate listener first; show the Calendar over it.
    if (idx === away.idx) setTimeout(unhide, 0);
    else if (idx < away.idx) dispose();
  });

  function onClick(ev) {
    var t = ev.target.closest('[data-cal]');
    if (!t || !root || !root.contains(t)) { if (root && !ev.target.closest('.cal-menu')) menu(false); return; }
    var a = t.dataset.cal, v = t.dataset.v;
    if (a !== 'menu') menu(false);
    if (a === 'menu') { buzz('select'); menu(); }
    else if (a === 'close') { buzz('tap'); close(); }
    else if (a === 'edit') { buzz('select'); editDay(v); }
    else if (a === 'play') { playDay(v, t); }
    else if (a === 'album') { openAlbumOf(v, t); }
    else if (a === 'changes') { buzz('select'); go('changes'); }
    else if (a === 'change') { buzz('select'); go('change', v, cur && cur.s === 'change'); }
    else if (a === 'soon') { buzz('soft'); toast(wdName(v) + '’s page opens on the day.'); }
    else if (a === 'day') { buzz('select'); go('day', v); }
    else if (a === 'pickday') { buzz('select'); pickDay(v); }
    else if (a === 'week') { buzz('select'); go('week', v, cur && cur.s === 'week'); }
    else if (a === 'month') { buzz('select'); go('month', v, cur && cur.s === 'month'); }
    else if (a === 'recap') { unlock(function () { go('recap', v); }); }
    // MOSAIC_RETIRED (1.0.2): the year view (Memory Mosaic) has no way in; ?cal=mosaic opens the calendar.
    else if (a === 'pickweek') { buzz('select'); pickWeek(v); }
    else if (a === 'pickmonth') { unlock(function () { pickMonth(v); }); }
    else if (a === 'share') { var k = v.split(':'); if (k[0] === 'day') shareCard(k[0], k[1]); else unlock(function () { shareCard(k[0], k[1]); }); }
    else if (a === 'charts') { buzz('select'); go('charts', v, cur && cur.s === 'charts'); }
    else if (a === 'place') { var pv = v.split(':'), pe = pv[0] === 'sotw' ? week(pv[1]) : day(pv[1]); if (pe) { buzz('select'); placeSheet(pe.s); } }
    else if (a === 'missed') { buzz('soft'); toast('That day can no longer be filled.'); }
    else if (a === 'start') { setLocal({ intro: 1 }); buzz('press'); go('month', mk(now()), true); if (!day(today())) setTimeout(function () { pickDay(today()); }, reduced() ? 0 : 420); }
    else if (a === 'look') { setLocal({ intro: 1 }); go('month', mk(now()), true); }
  }

  /* ================================================================
     SCREENS
     ================================================================ */
  var SCREENS = {};

  /* The intro's showcase is your own records: your five highest-rated albums, their real
     sleeves through the same pipeline as every other sleeve here (square, unaltered, the
     record's own catalogue). Nothing is bundled. An empty crate keeps the five discs. */
  function introRecs() {
    var out = [], seen = {};
    try {
      var A = window.loadAlbums ? loadAlbums() : {};
      Object.keys(A || {}).map(function (k) { return A[k]; })
        .filter(function (a) { return a && a.name && a.artist && !a.custom && !/^ua-/.test(String(a.id || '')) && (a.art || rights()); })
        .sort(function (a, b) { return (+b.score || 0) - (+a.score || 0) || ((b.savedAt || 0) - (a.savedAt || 0)); })
        .forEach(function (a) { var f = fold(a.artist + '|' + a.name); if (out.length < 5 && !seen[f]) { seen[f] = 1; out.push({ id: '', name: a.name, artist: a.artist, album: a.name, art: a.art || '' }); } });
    } catch (e) {}
    return out;
  }
  function introStack() {
    var recs0 = introRecs();
    if (recs0.length >= 3) return recs0.map(function (s, i) { return '<span class="cal-intro-it" style="--i:' + i + '">' + sleeve(s, 320, 'cal-intro-sl') + '</span>'; }).join('');
    return [0, 1, 2, 3, 4].map(function (i) { return '<span class="cal-intro-disc" style="--i:' + i + ';--c:' + MOODS[i][2] + '"></span>'; }).join('');
  }
  SCREENS.intro = function (pg) {
    pg.innerHTML =
      '<div class="cal-intro">' +
        '<div class="cal-intro-stack" aria-hidden="true">' + introStack() + '</div>' +
        '<p class="cal-kick">VINALL Calendar</p>' +
        '<h1 class="cal-intro-h">One song<br>for every day.</h1>' +
        '<ol class="cal-intro-l">' +
          '<li style="--i:0"><b>Every day</b><span>Pick a song for the day.</span></li>' +
          '<li style="--i:1"><b>Every Sunday</b><span>Pick your Song of the Week.</span></li>' +
        '</ol>' +
        '<div class="cal-intro-cta"><button type="button" class="cal-btn cal-btn-gold" data-cal="start">Start with today</button>' +
        '<button type="button" class="cal-btn cal-btn-ghost" data-cal="look">Not now</button></div>' +
      '</div>';
    return '';
  };

  /* The month (owner reference 2026-12-11): wordmark + title, month row, the grid as
     bare tiles (a kept day is its sleeve in its emotion's glow), Song of the Day, three
     figures, Recently Changed (Top 5 / Top 10 history) and This Week. */
  SCREENS.month = function (pg, m) {
    var n = now(), curM = mk(n), t = today();
    m = m && /^\d{4}-\d{2}$/.test(m) && m <= curM ? m : curM;
    var first = pd(m + '-01'), lead = (first.getDay() + 6) % 7, dim = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    var keys = daysIn(m + '-'), all = allDays(), earliest = all[0] ? all[0].slice(0, 7) : curM;
    var prevM = mk(new Date(first.getFullYear(), first.getMonth() - 1, 1, 12)), nextM = mk(new Date(first.getFullYear(), first.getMonth() + 1, 1, 12));
    var canPrev = prevM >= earliest && prevM >= mk(new Date(n.getFullYear() - 5, 0, 1, 12)), canNext = nextM <= curM;
    var isCur = m === curM, o = load();

    var cells = '';
    for (var i = 0; i < lead; i++) cells += '<span class="cal-c cal-c-pad" aria-hidden="true"></span>';
    for (var d = 1; d <= dim; d++) {
      var k = m + '-' + pad(d), e = liveE(o.d[k]), st = dayState(k), isT = k === t, wkE = liveE(o.w[wk(pd(k))]);
      var sotw = !!(e && wkE && wkE.from === k), lbl = wdName(k) + ' ' + longDate(k), cls = 'cal-c' + (isT ? ' cal-c-today' : '');
      if (e) {
        cells += '<button type="button" class="' + cls + ' cal-c-on' + (sotw ? ' cal-c-sotw' : '') + '" style="--i:' + d + '" data-cal="day" data-v="' + k + '" aria-label="' + esc(lbl + ': ' + e.s.name + ' by ' + e.s.artist + (e.mood && MOOD[e.mood] ? ', ' + MOOD[e.mood][1] : '') + (sotw ? ', Song of the Week' : '')) + '">' +
          sleeve(e.s, 160, 'cal-c-sl', e) + '<b class="cal-c-n">' + d + '</b>' + (sotw ? '<i class="cal-c-star">' + ICON.star + '</i>' : '') + '</button>';
      } else if (st === 'future') {
        cells += '<span class="' + cls + ' cal-c-fut" aria-hidden="true"><b class="cal-c-n">' + d + '</b></span>';
      } else if (st === 'open' || st === 'late') {
        cells += '<button type="button" class="' + cls + ' cal-c-open" data-cal="pickday" data-v="' + k + '" aria-label="' + esc(lbl + ': choose a song') + '"><b class="cal-c-n">' + d + '</b></button>';
      } else {
        cells += '<button type="button" class="' + cls + ' cal-c-miss" data-cal="day" data-v="' + k + '" aria-label="' + esc(lbl + ': no song') + '"><b class="cal-c-n">' + d + '</b></button>';
      }
    }

    // Song of the Day: today's, on the current month. Blank, it is the way in.
    var sotd = '';
    if (isCur) {
      var te = day(t), hour = n.getHours(), y = dk(add(n, -1));
      sotd = te
        ? '<div class="cal-sotd" style="--c:' + (te.mood && MOOD[te.mood] ? MOOD[te.mood][2] : 'var(--cal-gold)') + '">' +
            '<button type="button" class="cal-sotd-main" data-cal="day" data-v="' + t + '" aria-label="' + esc('Today’s song: ' + te.s.name + ' by ' + te.s.artist) + '">' + sleeve(te.s, 320, 'cal-sotd-sl', te) +
            '<span class="cal-sotd-t"><small>Song of the Day</small><b>' + esc(te.s.name) + '</b><em>' + esc(te.s.artist) + '</em></span></button>' +
            '<button type="button" class="cal-sotd-play" data-cal="play" data-v="' + t + '" aria-label="Play a preview of ' + esc(te.s.name) + '">' + ICON.play + '</button></div>'
        : '<div class="cal-sotd cal-sotd-ask" style="--c:var(--cal-gold)">' +
            '<button type="button" class="cal-sotd-main" data-cal="pickday" data-v="' + t + '"><span class="cal-sl cal-sotd-sl cal-sotd-blank">' + ICON.plus + '</span>' +
            '<span class="cal-sotd-t"><small>Song of the Day</small><b>' + 'Add today’s song' + '</b></span></button>' +
            '</div>' +
          (!day(y) ? '<button type="button" class="cal-link cal-sotd-y" data-cal="pickday" data-v="' + y + '">Or add yesterday’s song</button>' : '');
    }

    var run = streak(), span = isCur ? n.getDate() : dim, pct = Math.round(keys.length / span * 100), P = Math.min(100, pct);
    // The percentage is honest about what it divides by: this month counts the days so far.
    var stats = '<div class="cal-stats">' +
      '<span class="cal-st"><i class="cal-st-ic">' + ICON.flame + '</i><span><b>' + (isCur ? run : longestRun(keys)) + '</b>' + (isCur ? 'day streak' : 'longest run') + '</span></span>' +
      '<span class="cal-st"><i class="cal-st-ic">' + ICON.days + '</i><span><b>' + keys.length + '</b>' + (keys.length === 1 ? 'day kept' : 'days kept') + '</span></span>' +
      '<span class="cal-st"><i class="cal-st-ic cal-ring" aria-hidden="true"><svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="15" pathLength="100"/><circle class="cal-ring-v" cx="18" cy="18" r="15" pathLength="100" style="stroke-dasharray:' + P + ' 100"/></svg></i><span><b>' + pct + '%</b>' + (isCur ? 'of days' : 'of the month') + '</span></span></div>';

    // The latest change of each list, newest first (See All has every change).
    var R = o.r, ks = changes(R);
    var ch = ['now', 'all'].map(function (l) { return ks.filter(function (x) { return x.slice(11) === l; })[0]; }).filter(Boolean).sort().reverse().map(function (x) { return changeRow(x, ks, R); }).join('');
    var recent = ch ? '<div class="cal-sh2"><h2>Recently Changed</h2><button type="button" class="cal-all" data-cal="changes">See All' + ICON.next + '</button></div><div class="cal-chg-l">' + ch + '</div>' : '';

    var empty = !keys.length && !isCur ? '<div class="cal-empty cal-empty-m"><b>No songs in ' + esc(monthName(m)) + '.</b>' + (all[0] && all[0] > m ? '<p>Your first song is on ' + esc(longDate(all[0])) + '.</p>' : '') + '</div>' : '';

    pg.innerHTML =
      '<header class="cal-top"><div><p class="cal-brand">VINALL</p><h1 class="cal-title"><span class="cal-title-t">Calendar</span>' + (showPlus() && paid() ? '<i class="cal-title-inf" aria-hidden="true">' + ICON.inf + '</i>' : '') + '</h1></div>' +
        '<span class="cal-tacts"><button type="button" class="cal-more" data-cal="menu" aria-label="More" aria-haspopup="menu">' + ICON.more + '</button>' +
        '<button type="button" class="cal-more cal-x" data-cal="close" aria-label="Close Calendar">' + ICON.x + '</button></span></header>' +
      '<div class="cal-mnav"><button type="button" class="cal-ico" data-cal="month" data-v="' + prevM + '" aria-label="Previous month"' + (canPrev ? '' : ' disabled') + '>' + ICON.back + '</button>' +
        '<h2 class="cal-mname"><b>' + esc(monthName(m)) + '</b> ' + m.slice(0, 4) + '</h2>' +
        '<button type="button" class="cal-ico" data-cal="month" data-v="' + nextM + '" aria-label="Next month"' + (canNext ? '' : ' disabled') + '>' + ICON.next + '</button></div>' +
      '<div class="cal-wd" aria-hidden="true">' + ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(function (x) { return '<span>' + x + '</span>'; }).join('') + '</div>' +
      '<div class="cal-grid">' + cells + '</div>' +
      sotd + stats + empty + recent + weekStrip() + weekAsks();
    return isCur ? '' : monthName(m) + ' ' + m.slice(0, 4);
  };

  // This Week: Monday to Sunday of the current week, seven tiles.
  function weekStrip() {
    var n = now(), mon = wk(n), t = today(), o = load(), wE = liveE(o.w[mon]), h = '';
    for (var i = 0; i < 7; i++) {
      var k = dk(add(pd(mon), i)), e = liveE(o.d[k]), st = dayState(k), lb = WD[i].slice(0, 3) + ' ' + pd(k).getDate();
      var star = e && wE && wE.from === k, cls = 'cal-wt' + (k === t ? ' cal-wt-today' : '');
      h += e ? '<button type="button" class="' + cls + ' cal-wt-on" data-cal="day" data-v="' + k + '" aria-label="' + esc(wdName(k) + ': ' + e.s.name) + '">' + sleeve(e.s, 160, 'cal-wt-sl', e) + (star ? '<i class="cal-c-star">' + ICON.star + '</i>' : '') + '<small>' + lb + '</small></button>'
        : st === 'future' ? '<button type="button" class="' + cls + ' cal-wt-fut" data-cal="soon" data-v="' + k + '" aria-label="' + esc(wdName(k) + ': not yet') + '"><span class="cal-wt-sl">' + ICON.plus + '</span><small>' + lb + '</small></button>'
        : st === 'closed' ? '<button type="button" class="' + cls + ' cal-wt-miss" data-cal="day" data-v="' + k + '" aria-label="' + esc(wdName(k) + ': no song') + '"><span class="cal-wt-sl"></span><small>' + lb + '</small></button>'
        : '<button type="button" class="' + cls + ' cal-wt-open" data-cal="pickday" data-v="' + k + '" aria-label="' + esc(wdName(k) + ': choose a song') + '"><span class="cal-wt-sl">' + ICON.plus + '</span><small>' + lb + '</small></button>';
    }
    return '<div class="cal-sh2"><h2>This Week</h2><button type="button" class="cal-all" data-cal="week" data-v="' + mon + '">See All' + ICON.next + '</button></div><div class="cal-wts">' + h + '</div>';
  }
  // Song of the Week: offered from Sunday evening, and last week's on Monday and Tuesday.
  function weekAsks() {
    var n = now(), mon = wk(n), h = '', lm = wk(add(n, -7));
    if (weekState(mon) === 'open' && !week(mon)) h += '<button type="button" class="cal-chg cal-wkask" data-cal="pickweek" data-v="' + mon + '"><span class="cal-chg-ic cal-wkask-ic">' + ICON.star + '</span><span class="cal-chg-t"><b>Pick your Song of the Week</b><em>' + esc(weekLabel(mon)) + '</em></span>' + ICON.next + '</button>';
    if ((n.getDay() + 6) % 7 < 2 && weekState(lm) === 'open' && !week(lm) && daysIn('').some(function (k) { return k >= lm && k <= dk(add(pd(lm), 6)); }))
      h += '<button type="button" class="cal-chg cal-wkask" data-cal="pickweek" data-v="' + lm + '"><span class="cal-chg-ic cal-wkask-ic">' + ICON.star + '</span><span class="cal-chg-t"><b>Last week still needs its song</b><em>' + esc(weekLabel(lm)) + '</em></span>' + ICON.next + '</button>';
    var we = week(mon);
    if (we) h += '<button type="button" class="cal-chg cal-wkask" data-cal="week" data-v="' + mon + '"><span class="cal-chg-ic cal-wkask-ic">' + ICON.star + '</span><span class="cal-chg-t"><b>' + esc(we.s.name) + '</b><em>Song of the Week · ' + esc(we.s.artist) + '</em></span>' + sleeve(we.s, 120, 'cal-chg-th', we) + '</button>';
    return h ? '<div class="cal-chg-l cal-wkasks">' + h + '</div>' : '';
  }

  /* Recently Changed: one row per recorded change (a list on a day), newest first. The
     range runs from that list's previous change to this one; the sleeves are the songs
     that came in or moved, then a +N for the rest. */
  // One parse per render: callers pass the doc's r and the sorted keys down.
  function changes(r) {
    r = r || load().r;
    return Object.keys(r).filter(function (x) { return rkE(r[x]); }).sort().reverse();
  }
  function prevChange(key, ks) {
    var l = key.slice(11), d = key.slice(0, 10);
    return ks.filter(function (x) { return x.slice(11) === l && x.slice(0, 10) < d; })[0] || null;
  }
  function changeRow(key, ks, R) {
    var e = rkE(R[key]); if (!e) return '';
    var l = key.slice(11), d = key.slice(0, 10), p = prevChange(key, ks), df = diff(e);
    var moved = df.rows.filter(function (x) { return x.mv; }).map(function (x) { return x.s; });
    if (!moved.length) moved = e.to.slice();
    var th3 = moved.slice(0, 3).map(function (s) { return sleeve(s, 120, 'cal-chg-th'); }).join('');
    var more = moved.length > 3 ? '<i class="cal-chg-more">+' + (moved.length - 3) + '</i>' : '';
    var when = (p ? esc(shortD(p.slice(0, 10))) + '<span class="cal-arr" aria-label="to">' + ARROW + '</span>' : '') + esc(shortD(d));
    return '<button type="button" class="cal-chg" data-cal="change" data-v="' + key + '" aria-label="' + esc(LISTS[l][4] + ', changed ' + longDate(d) + ': ' + summary(e)) + '"><span class="cal-chg-ic">' + ICON.swap + '</span>' +
      '<span class="cal-chg-t"><b>' + LISTS[l][4] + '</b><em>' + when + '</em></span><span class="cal-chg-ths">' + th3 + more + '</span></button>';
  }
  var ARROW = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12h15M14 7l5 5-5 5"/></svg>';
  function shortD(k) { var x = pd(k); return x.getDate() + ' ' + MN[x.getMonth()].slice(0, 3); }

  // The ••• menu: the rest of the Calendar, and the way out.
  function menu(show) {
    if (!root) return;
    var m = root.querySelector('.cal-menu');
    if (show === false || (show === undefined && m)) { if (m) { m.classList.remove('in'); setTimeout(function () { m.remove(); }, reduced() ? 0 : 160); } return; }
    var items = [
      day(today()) ? ['edit', today(), ICON.pen, 'Edit Today’s Song'] : ['pickday', today(), ICON.plus, 'Add Today’s Song'],
      ['week', wk(now()), ICON.star, 'Song of the Week'],
      ['changes', '', ICON.swap, 'Ranking History']
    ];
    if (showPlus()) { items.push(['recap', mk(now()), ICON.chart, 'Month Recap' + (plus() ? '' : ' ∞')]); }   // Memory Mosaic removed (1.0.2, MOSAIC_RETIRED)
    m = document.createElement('div'); m.className = 'cal-menu'; m.setAttribute('role', 'menu');
    m.innerHTML = items.map(function (x) { return '<button type="button" role="menuitem" data-cal="' + x[0] + '"' + (x[1] ? ' data-v="' + x[1] + '"' : '') + '><span>' + x[3] + '</span>' + x[2] + '</button>'; }).join('');
    root.appendChild(m);
    requestAnimationFrame(function () { m.classList.add('in'); });
    var f = m.querySelector('button'); if (f) try { f.focus({ preventScroll: true }); } catch (e) {}
  }

  /* Preview of a day's song: the app's one audio seam (VinalAudio), started inside the tap.
     Under Rights the clip is Apple's and apple.js shows its courtesy pill while it plays
     (lifted above the Calendar in cal.css). Stops when the Calendar closes or the app hides. */
  var playing = null;
  function paintPlay(b, on) {
    if (!b || !b.isConnected) return;
    b.classList.toggle('is-playing', on); b.classList.remove('is-loading'); b.setAttribute('aria-pressed', String(on));
    var ic = b.querySelector('svg'); if (ic) ic.outerHTML = on ? ICON.pause : ICON.play;
  }
  function stopPlay() {
    if (!playing) return;
    var p = playing; playing = null;
    try { if (window.VinalAudio) VinalAudio.stop(); } catch (e) {}
    paintPlay(p.btn, false);
  }
  function playDay(k, b) {
    var e = day(k); if (!e || !window.VinalAudio) return;
    if (playing && playing.k === k) { buzz('tap'); stopPlay(); return; }
    stopPlay();
    try { if (window.CratePreview) CratePreview.stop(); if (window.VinalPlayer && VinalPlayer.playing()) VinalPlayer.stop(); } catch (x) {}
    var me = playing = { k: k, btn: b };
    buzz('tap'); b.classList.add('is-loading');
    try { VinalAudio.prime(); } catch (x) {}
    var tr = { artist: e.s.artist || '', title: e.s.name || '', album: e.s.album || '' };
    /* The day's own recording first (its id), the way For You plays a card's own clip; a
       stale signed url gets one fresh lookup by the same id. Only a song kept without an id
       of this catalogue (an older pick, a web pick opened in the app) is looked up by name. */
    function byId(fresh) {
      return recording(e.s, fresh).then(function (r) {
        if (playing !== me) return false;
        if (!r || !r.preview) return null;
        return VinalAudio.play(tr, 30, { clip: { url: r.preview, ms: r.ms } });
      });
    }
    var hasId = !!ownId(e.s);
    Promise.resolve(hasId ? byId(false) : null).then(function (ok) {
      if (playing !== me || ok === true || ok === 'blocked') return ok;
      if (ok === false && hasId) return byId(true).then(function (k) { return k == null ? VinalAudio.play(tr, 30) : k; });
      return VinalAudio.play(tr, 30);
    }).then(function (ok) {
      if (playing !== me) return;
      if (!ok || ok === 'blocked') { playing = null; paintPlay(me.btn, false); toast(ok === 'blocked' ? 'Tap play again to listen' : 'No preview for this song'); return; }
      paintPlay(me.btn, true);
    }).catch(function (x) { if (playing === me) { playing = null; paintPlay(me.btn, false); } report('preview', { e: String(x) }); });
  }

  /* A kept day is a memory: the sleeve in its emotion's glow, the song, how it felt and
     what you wrote. Read-only and calm; Edit (top right) opens the one editor sheet. */
  SCREENS.day = function (pg, k) {
    var e = day(k), st = dayState(k), wE = week(wk(pd(k))), sotw = !!(e && wE && wE.from === k);
    var prevK = dk(add(pd(k), -1)), nextK = dk(add(pd(k), 1)), canNext = dayState(nextK) !== 'future';
    var head = '<header class="cal-dh cal-dh-c"><p class="cal-kick">' + esc(wdName(k)) + '</p><h1>' + esc(longDate(k)) + ' <small>' + k.slice(0, 4) + '</small></h1></header>';
    var nav = '<div class="cal-dnav"><button type="button" class="cal-ico" data-cal="day" data-v="' + prevK + '" aria-label="Previous day">' + ICON.back + '</button>' +
      '<button type="button" class="cal-link" data-cal="month" data-v="' + k.slice(0, 7) + '">' + esc(monthName(k.slice(0, 7))) + '</button>' +
      '<button type="button" class="cal-ico" data-cal="day" data-v="' + nextK + '" aria-label="Next day"' + (canNext ? '' : ' disabled') + '>' + ICON.next + '</button></div>';
    if (!e) {
      pg.innerHTML = head + '<div class="cal-empty cal-empty-d"><span class="cal-empty-sl" aria-hidden="true"></span>' +
        (st === 'closed' ? '<b>No song for this day.</b>'
          : '<b>No song for this day yet.</b>' + (st === 'late' ? '<p>It will be marked as added later.</p>' : '') +
            '<button type="button" class="cal-btn cal-btn-gold" data-cal="pickday" data-v="' + k + '">Choose a song</button>') +
        '</div>' + chartsSec(k) + nav;
      return '';
    }
    var M = e.mood && MOOD[e.mood];
    pg.dataset.edit = k;
    pg.innerHTML = head +
      '<button type="button" class="cal-rec" data-cal="album" data-v="' + k + '" aria-label="' + esc('Open ' + (e.s.album || e.s.name) + ' by ' + e.s.artist) + '">' + sleeve(e.s, 600, 'cal-rec-sl', e) + '</button>' +
      '<div class="cal-dt"><h2><button type="button" class="cal-dt-a" data-cal="album" data-v="' + k + '">' + esc(e.s.name) + '</button></h2><p><button type="button" class="cal-dt-a" data-cal="album" data-v="' + k + '">' + esc(e.s.artist) + '</button>' + (e.s.album ? ' <button type="button" class="cal-dt-a cal-dt-al" data-cal="album" data-v="' + k + '">· ' + esc(e.s.album) + '</button>' : '') + '</p>' +
        '<div class="cal-tags">' + (M ? '<span class="cal-tag cal-tag-m" style="--c:' + M[2] + '"><i></i>' + M[1] + '</span>' : '') + (sotw ? '<span class="cal-tag cal-tag-gold">' + ICON.star + 'Song of the Week</span>' : '') + (e.late ? '<span class="cal-tag">Added later</span>' : '') + '</div></div>' +
      (e.note ? '<blockquote class="cal-memo">' + esc(e.note) + '</blockquote>'
        : '<button type="button" class="cal-memo cal-memo-add" data-cal="edit" data-v="' + k + '" aria-label="Add a memory">' + esc(whyQ(e.s)) + '</button>') +
      '<div class="cal-acts cal-acts-2">' +
        '<button type="button" class="cal-btn cal-btn-ghost" data-cal="play" data-v="' + k + '">' + ICON.play + 'Preview</button>' +
        '<button type="button" class="cal-btn cal-btn-ghost" data-cal="share" data-v="day:' + k + '">' + ICON.share + 'Share</button>' +
        (canPlace() ? '<button type="button" class="cal-btn cal-btn-ghost cal-btn-wide" data-cal="place" data-v="sotd:' + k + '">' + ICON.chart + 'Add to Top 5 or Top 10</button>' : '') +
      '</div>' +
      '<button type="button" class="cal-link cal-del">Remove from this day</button>' + chartsSec(k) + nav;
    $('.cal-del', pg).addEventListener('click', function () {
      var ok = window.ask ? ask({ title: 'Remove ' + e.s.name + '?', body: (st === 'closed' ? 'This day is more than a week old, so it cannot be filled again.' : 'You can choose another song for ' + wdName(k) + ' afterwards.'), confirm: 'Remove', danger: true }) : Promise.resolve(confirm('Remove this song?'));
      ok.then(function (yes) { if (!yes) return; clearDay(k); buzz('warn'); rerender(); });
    });
    return '';
  };
  // The emotion picker: a two-column grid of eight, one choice or none.
  function moodChips(sel) {
    return MOODS.map(function (m) { return '<button type="button" class="cal-mood" role="radio" aria-checked="' + (m[0] === sel) + '" data-m="' + m[0] + '" style="--c:' + m[2] + '"><i></i><span>' + m[1] + '</span></button>'; }).join('');
  }

  SCREENS.week = function (pg, mon) {
    var o = load(), wE = liveE(o.w[mon]), ws = weekState(mon), rows = '';
    for (var i = 0; i < 7; i++) {
      var k = dk(add(pd(mon), i)), e = liveE(o.d[k]), st = dayState(k);
      var star = e && wE && wE.from === k;
      rows += e ? '<button type="button" class="cal-wr' + (star ? ' cal-wr-star' : '') + '" data-cal="day" data-v="' + k + '" style="--c:' + colourOf(e) + '"><span class="cal-wr-d"><b>' + WD[i].slice(0, 3) + '</b><em>' + pd(k).getDate() + '</em></span>' + sleeve(e.s, 160, '', e) + '<span class="cal-wr-t"><b>' + esc(e.s.name) + '</b><em>' + esc(e.s.artist) + '</em></span>' + (star ? '<i class="cal-wr-crown">' + ICON.star + '</i>' : '<i></i>') + '</button>'
        : st === 'future' ? '<div class="cal-wr cal-wr-fut"><span class="cal-wr-d"><b>' + WD[i].slice(0, 3) + '</b><em>' + pd(k).getDate() + '</em></span><span class="cal-wr-t"><em>Still to come</em></span></div>'
        : (st === 'closed' ? '<div class="cal-wr cal-wr-miss"><span class="cal-wr-d"><b>' + WD[i].slice(0, 3) + '</b><em>' + pd(k).getDate() + '</em></span><span class="cal-wr-t"><em>A quiet day</em></span></div>'
          : '<button type="button" class="cal-wr cal-wr-open" data-cal="pickday" data-v="' + k + '"><span class="cal-wr-d"><b>' + WD[i].slice(0, 3) + '</b><em>' + pd(k).getDate() + '</em></span><span class="cal-wr-t"><em>Add a song</em></span><i class="cal-wr-add">' + ICON.plus + '</i></button>');
    }
    var hero = wE ? '<div class="cal-crown" style="--c:' + colourOf(wE) + '">' + sleeve(wE.s, 600, 'cal-crown-sl', wE) + '<div><small>' + ICON.star + 'Song of the Week</small><b>' + esc(wE.s.name) + '</b><em>' + esc(wE.s.artist) + '</em><span class="cal-crown-acts">' + (ws === 'open' ? '<button type="button" class="cal-link" data-cal="pickweek" data-v="' + mon + '">Change</button>' : '') + (canPlace() ? '<button type="button" class="cal-link" data-cal="place" data-v="sotw:' + mon + '">Add to Top 5 or Top 10</button>' : '') + '</span></div></div>'
      : ws === 'open' ? '<div class="cal-crown cal-crown-ask"><small>' + ICON.star + 'Song of the Week</small><b>Not chosen yet.</b><button type="button" class="cal-btn cal-btn-gold" data-cal="pickweek" data-v="' + mon + '">Choose a song</button></div>'
      : ws === 'soon' ? '<div class="cal-crown cal-crown-ask"><small>' + ICON.star + 'Song of the Week</small><b>Opens Sunday evening.</b></div>'
      : '<div class="cal-crown cal-crown-ask"><small>' + ICON.star + 'Song of the Week</small><b>Not chosen.</b></div>';
    var share = showPlus() ? '<div class="cal-acts"><button type="button" class="cal-btn cal-btn-ghost' + (plus() ? '' : ' locked') + '" data-cal="share" data-v="week:' + mon + '">' + ICON.share + 'Share this week' + (plus() ? '' : infChip()) + '</button></div>' : '';
    pg.innerHTML = '<header class="cal-dh"><p class="cal-kick">Week of</p><h1>' + esc(weekLabel(mon)) + ' <small>' + mon.slice(0, 4) + '</small></h1></header>' + hero + '<div class="cal-wrs">' + rows + '</div>' + share +
      '<div class="cal-dnav"><button type="button" class="cal-ico" data-cal="week" data-v="' + dk(add(pd(mon), -7)) + '" aria-label="Previous week">' + ICON.back + '</button>' +
      '<button type="button" class="cal-link" data-cal="month" data-v="' + mk(pd(mon)) + '">' + esc(monthName(mk(pd(mon)))) + '</button>' +
      '<button type="button" class="cal-ico" data-cal="week" data-v="' + dk(add(pd(mon), 7)) + '" aria-label="Next week"' + (weekState(dk(add(pd(mon), 7))) === 'future' ? ' disabled' : '') + '>' + ICON.next + '</button></div>';
    return '';
  };

  // Ranking History: every recorded change, newest first, by month.
  SCREENS.changes = function (pg) {
    var R = load().r, ks = changes(R), by = {}, order = [];
    ks.forEach(function (x) { var m = x.slice(0, 7); if (!by[m]) { by[m] = []; order.push(m); } by[m].push(x); });
    pg.innerHTML = '<header class="cal-dh"><p class="cal-kick">Your charts</p><h1>Ranking History</h1></header>' +
      (ks.length ? order.map(function (m) { return '<h2 class="cal-h2">' + esc(monthName(m)) + ' <small>' + m.slice(0, 4) + '</small></h2><div class="cal-chg-l">' + by[m].map(function (x) { return changeRow(x, ks, R); }).join('') + '</div>'; }).join('')
        : '<div class="cal-empty"><b>No changes yet.</b><p>Changes to your Top 5 and Top 10 show here.</p></div>');
    return 'Ranking History';
  };
  // One change: the list after it (with each song's move) and the list before it.
  SCREENS.change = function (pg, key) {
    var e = rkE(load().r[key]), l = key.slice(11), d = key.slice(0, 10);
    if (!e) { pg.innerHTML = '<div class="cal-empty"><b>That change is no longer kept.</b></div>'; return ''; }
    var same = changes().filter(function (x) { return x.slice(11) === l; }), i = same.indexOf(key), older = same[i + 1], newer = same[i - 1];
    var before = e.from.length ? '<div class="cal-rk cal-rk-before"><div class="cal-rk-h"><b>Before</b><em>' + (older ? 'Since ' + esc(shortD(older.slice(0, 10))) : 'As first kept') + '</em></div><ol>' +
      e.from.map(function (s, n) { var gone = !e.to.some(function (y) { return sameSong(s, y); }); return '<li class="cal-rk-r' + (gone ? ' cal-pl-out' : '') + '"><b class="cal-rk-n">' + (n + 1) + '</b>' + sleeve(s, 120) + '<span class="cal-rk-t"><b>' + esc(s.name) + '</b><em>' + esc(s.artist) + '</em></span>' + (gone ? '<i class="cal-rk-mv">Out</i>' : '<i></i>') + '</li>'; }).join('') + '</ol></div>' : '';
    pg.innerHTML = '<header class="cal-dh"><p class="cal-kick">' + esc(LISTS[l][4]) + '</p><h1>' + esc(longDate(d)) + ' <small>' + d.slice(0, 4) + '</small></h1></header>' +
      chartHtml(l, null, e).replace('<b>' + LISTS[l][2] + '</b>', '<b>After</b>') + before +
      '<button type="button" class="cal-rk-link" data-cal="charts" data-v="' + d + '"><span>Both charts at the end of ' + esc(longDate(d)) + '</span>' + ICON.next + '</button>' +
      '<div class="cal-dnav"><button type="button" class="cal-ico" data-cal="change" data-v="' + (older || '') + '" aria-label="Earlier change"' + (older ? '' : ' disabled') + '>' + ICON.back + '</button>' +
      '<button type="button" class="cal-link" data-cal="day" data-v="' + d + '">' + esc(wdName(d)) + '’s page</button>' +
      '<button type="button" class="cal-ico" data-cal="change" data-v="' + (newer || '') + '" aria-label="Later change"' + (newer ? '' : ' disabled') + '>' + ICON.next + '</button></div>';
    return LISTS[l][3];
  };

  // Both lists as they stood at the end of day k, stepping change to change.
  SCREENS.charts = function (pg, k) {
    var days = Object.keys(rkDays()).sort(), first = days[0];
    var prevC = days.filter(function (x) { return x < k; }).pop(), nextC = days.filter(function (x) { return x > k; })[0];
    var body = !first || k < first
      ? '<div class="cal-empty"><b>No chart history ' + (first ? 'this far back.' : 'yet.') + '</b><p>' + (first ? 'Your charts were first kept on ' + esc(longDate(first)) + ' ' + first.slice(0, 4) + '.' : 'Changes to your Top 5 and Top 10 show here.') + '</p></div>'
      : ['now', 'all'].map(function (l) { var list = rkAsOf(k, l); return list ? chartHtml(l, list, rkOn(k, l)) : ''; }).join('');
    pg.innerHTML = '<header class="cal-dh"><p class="cal-kick">Your charts</p><h1>' + esc(longDate(k)) + ' <small>' + k.slice(0, 4) + '</small></h1></header>' + body +
      '<div class="cal-dnav"><button type="button" class="cal-ico" data-cal="charts" data-v="' + (prevC || '') + '" aria-label="Previous change"' + (prevC ? '' : ' disabled') + '>' + ICON.back + '</button>' +
      '<button type="button" class="cal-link" data-cal="day" data-v="' + k + '">' + esc(wdName(k)) + '’s page</button>' +
      '<button type="button" class="cal-ico" data-cal="charts" data-v="' + (nextC || '') + '" aria-label="Next change"' + (nextC ? '' : ' disabled') + '>' + ICON.next + '</button></div>';
    return '';
  };

  SCREENS.recap = function (pg, m) {
    if (!plus()) { pg.innerHTML = '<div class="cal-empty"><b>Part of VINALL ∞.</b></div>'; return ''; }
    var o = load(), keys = daysIn(m + '-'), first = pd(m + '-01'), dim = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    var isCur = m === mk(now()), span = isCur ? now().getDate() : dim;
    var moods = {}, artists = {}, mc = 0;
    keys.forEach(function (k) { var e = liveE(o.d[k]); if (e.mood) { moods[e.mood] = (moods[e.mood] || 0) + 1; mc++; } var a = e.s.artist; if (a) artists[a] = (artists[a] || 0) + 1; });
    var topA = Object.keys(artists).sort(function (a, b) { return artists[b] - artists[a]; })[0];
    var bar = mc ? MOODS.filter(function (x) { return moods[x[0]]; }).map(function (x) { return '<i style="flex:' + moods[x[0]] + ';--c:' + x[2] + '" title="' + x[1] + '"></i>'; }).join('') : '';
    var legend = MOODS.filter(function (x) { return moods[x[0]]; }).sort(function (a, b) { return moods[b[0]] - moods[a[0]]; }).map(function (x) { return '<span style="--c:' + x[2] + '"><i></i>' + x[1] + ' <b>' + moods[x[0]] + '</b></span>'; }).join('');
    var sm = month(m), ms = monthState(m);
    var crown = sm ? '<div class="cal-crown" style="--c:' + colourOf(sm) + '">' + disc(sm, 'cal-crown-disc') + '<div><small>' + ICON.star + 'Song of the Month</small><b>' + esc(sm.s.name) + '</b><em>' + esc(sm.s.artist) + '</em>' + (ms === 'open' ? '<button type="button" class="cal-link" data-cal="pickmonth" data-v="' + m + '">Change</button>' : '') + '</div></div>'
      : ms === 'open' && keys.length ? '<div class="cal-crown cal-crown-ask"><small>' + ICON.star + 'Song of the Month</small><b>Not chosen yet.</b><button type="button" class="cal-btn cal-btn-gold" data-cal="pickmonth" data-v="' + m + '">Choose the Song of the Month</button></div>'
      : '<div class="cal-crown cal-crown-ask"><small>' + ICON.star + 'Song of the Month</small><b>' + (ms === 'soon' ? 'Opens in the last days of the month.' : keys.length ? 'Not chosen.' : 'Nothing to choose from yet.') + '</b></div>';
    var mosaic = '';
    for (var i = 0; i < (first.getDay() + 6) % 7; i++) mosaic += '<i class="pad"></i>';
    // A kept day is its sleeve in its emotion's glow, as on the month grid; a blank day is its number.
    for (var d = 1; d <= dim; d++) { var e = liveE(o.d[m + '-' + pad(d)]); mosaic += e ? '<i class="cal-mos-on" style="--c:' + colourOf(e) + '">' + sleeve(e.s, 160, 'cal-mos-sl', e) + '<b>' + d + '</b></i>' : '<i><b>' + d + '</b></i>'; }
    pg.innerHTML = '<header class="cal-dh"><p class="cal-kick">Month recap</p><h1>' + esc(monthName(m)) + ', <span class="cal-gold">in songs</span></h1></header>' +
      '<div class="cal-mos">' + mosaic + '</div>' +
      '<div class="cal-big"><span><b>' + keys.length + '</b>of ' + span + ' days kept</span><span><b>' + longestRun(keys) + '</b>longest run</span><span><b>' + Object.keys(artists).length + '</b>artists</span></div>' +
      crown +
      (bar ? '<section class="cal-sec"><h3>How it felt</h3><div class="cal-bar-m">' + bar + '</div><div class="cal-legend">' + legend + '</div></section>' : '<section class="cal-sec"><h3>How it felt</h3><p class="cal-muted">Tag a mood on any day and this month gets its colours.</p></section>') +
      (topA && artists[topA] > 1 ? '<section class="cal-sec"><h3>On repeat</h3><p class="cal-rep"><b>' + esc(topA) + '</b> soundtracked ' + artists[topA] + ' days.</p></section>' : '') +
      '<div class="cal-acts"><button type="button" class="cal-btn cal-btn-gold" data-cal="share" data-v="month:' + m + '">' + ICON.share + 'Share ' + esc(monthName(m)) + '</button></div>';
    return '';
  };

  SCREENS.year = function (pg, y) {
    if (!plus()) { pg.innerHTML = '<div class="cal-empty"><b>Part of VINALL ∞.</b></div>'; return ''; }
    y = String(y || now().getFullYear());
    var o = load(), total = 0, blocks = '', curM = mk(now());
    for (var mo = 1; mo <= 12; mo++) {
      var m = y + '-' + pad(mo), first = pd(m + '-01'), dim = new Date(+y, mo, 0).getDate(), dots = '';
      for (var i = 0; i < (first.getDay() + 6) % 7; i++) dots += '<i class="pad"></i>';
      for (var d = 1; d <= dim; d++) { var e = liveE(o.d[m + '-' + pad(d)]); if (e) total++; dots += '<i' + (e ? ' style="--c:' + colourOf(e) + '"' : '') + '></i>'; }
      blocks += (m <= curM ? '<button type="button" class="cal-ym" data-cal="month" data-v="' + m + '">' : '<div class="cal-ym cal-ym-fut">') + '<b>' + MN[mo - 1].slice(0, 3) + '</b><span>' + dots + '</span>' + (m <= curM ? '</button>' : '</div>');
    }
    var ys = Object.keys(o.d).map(function (k) { return k.slice(0, 4); }).filter(function (v, i, a) { return a.indexOf(v) === i; }).sort();
    var yNav = ys.length > 1 ? '<div class="cal-ynav">' + ys.map(function (v) { return '<button type="button" class="cal-chip' + (v === y ? ' on' : '') + '" data-cal="year" data-v="' + v + '">' + v + '</button>'; }).join('') + '</div>' : '';
    pg.innerHTML = '<header class="cal-dh"><p class="cal-kick">Memory Mosaic</p><h1>' + y + ' <span class="cal-gold">in songs</span></h1><p class="cal-sub">' + total + (total === 1 ? ' day' : ' days') + ' remembered. Each dot is a day, coloured by its mood.</p></header>' + yNav +
      '<div class="cal-year">' + blocks + '</div>' +
      '<div class="cal-acts"><button type="button" class="cal-btn cal-btn-gold" data-cal="share" data-v="year:' + y + '">' + ICON.share + 'Share my mosaic</button></div>';
    return '';
  };

  /* ================================================================
     THE PICK SHEET: daily prompt, backfill, weekly and monthly crowns
     ================================================================ */
  var sheet = null;
  function sheetEl() {
    if (sheet && sheet.isConnected) return sheet;
    sheet = document.createElement('div'); sheet.className = 'cal-sheet'; sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-modal', 'true');
    sheet.innerHTML = '<div class="cal-sheet-bg"></div><div class="cal-sheet-p"><span class="cal-grab" aria-hidden="true"></span><div class="cal-sheet-c"></div></div>';
    document.body.appendChild(sheet);
    sheet.querySelector('.cal-sheet-bg').addEventListener('click', function () { closeSheet(); });
    sheet.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') { ev.stopPropagation(); closeSheet(); } });
    return sheet;
  }
  function openSheet(html, label) {
    var s = sheetEl(); s.setAttribute('aria-label', label || 'VINALL Calendar');
    s.querySelector('.cal-sheet-c').innerHTML = html;
    document.documentElement.classList.add('cal-sheet-on');
    requestAnimationFrame(function () { s.classList.add('open'); });
    return s.querySelector('.cal-sheet-c');
  }
  function closeSheet(after) {
    if (!sheet) return;
    sheet.classList.remove('open');
    document.documentElement.classList.remove('cal-sheet-on');
    if (window.closePicker && $('#ptop-modal.open')) try { closePicker(); } catch (e) {}
    paintEntries();
    if (after) setTimeout(after, reduced() ? 0 : 280);
  }
  function choiceRows(list) {
    return list.map(function (s, i) { return '<button type="button" class="cal-ch" data-i="' + i + '">' + sleeve(s, 160) + '<span><b>' + esc(s.name) + '</b><em>' + esc(s.artist) + '</em></span></button>'; }).join('');
  }
  function search(cb) {
    if (!window.openPicker) { toast('Search is not available right now'); return; }
    buzz('select');
    openPicker('song', function (item) { var s = slim(item); if (s) cb(s); });
  }

  function pickDay(k, prompted) {
    var st = dayState(k); if (st === 'future' || st === 'closed') return;
    var t = today(), isT = k === t, cur0 = day(k), hour = now().getHours();
    var head = isT ? 'Today’s song'
      : k === dk(add(now(), -1)) ? 'Yesterday’s song' : wdName(k) + '’s song';
    var sub = cur0 ? 'Changing ' + esc(cur0.s.name) + '.' : st === 'late' ? 'It will be marked as added later.' : '';
    var qp = quickPicks(cur0 && cur0.s);
    var c = openSheet(
      '<p class="cal-kick">Song of the Day · ' + esc(shortDate(k)) + '</p>' +
      '<h2 class="cal-sh-h">' + head + '</h2>' + (sub ? '<p class="cal-sh-sub">' + sub + '</p>' : '') +
      '<button type="button" class="cal-srch">' + ICON.search + '<span>Search any song</span></button>' +
      (qp.length ? '<p class="cal-sh-lbl">From your recent music</p><div class="cal-chs">' + choiceRows(qp) + '</div>' : '') +
      '<button type="button" class="cal-link cal-sh-later">' + (prompted ? 'Not tonight' : 'Cancel') + '</button>', 'Choose a song for ' + wdName(k));
    $('.cal-srch', c).addEventListener('click', function () { search(function (s) { confirmDay(k, s); }); });
    $$('.cal-ch', c).forEach(function (b) { b.addEventListener('click', function () { buzz('select'); confirmDay(k, qp[+b.dataset.i]); }); });
    $('.cal-sh-later', c).addEventListener('click', function () { buzz('tap'); closeSheet(); });
  }
  /* The one editor for a day: a fresh pick (s given) or an edit of the kept song (s
     omitted). The sleeve glows in the chosen emotion; the memory box is a plain field in
     the sheet's own scroller, and the sheet rides on the keyboard (--kb) rather than iOS
     scrolling the page to it. A day past its week keeps its song but its emotion and
     memory can still change (patchDay); only an open day can change the song (setDay). */
  function editDay(k) { var e = day(k); if (e) confirmDay(k, null); }
  function confirmDay(k, s) {
    var prev = day(k) || {}, fresh = !!s, mood = prev.mood || null, st = dayState(k);
    if (!s) s = prev.s;
    if (!s) return;
    var canSong = st === 'open' || st === 'late';
    var c = openSheet(
      '<p class="cal-kick">Song of the Day · ' + esc(shortDate(k)) + '</p>' +
      '<div class="cal-press">' + sleeve(s, 600, 'cal-press-sl', { mood: mood }) +
        '<div class="cal-press-t"><b>' + esc(s.name) + '</b><em>' + esc(s.artist) + '</em>' +
        (canSong ? '<button type="button" class="cal-link cal-press-back">' + (fresh ? 'Choose another' : 'Change song') + '</button>' : '') + '</div></div>' +
      '<p class="cal-sh-lbl">How did it feel?</p><div class="cal-moods" role="radiogroup" aria-label="Emotion">' + moodChips(mood) + '</div>' +
      '<textarea class="cal-note" maxlength="140" rows="3" placeholder="' + esc(whyQ(s)) + '" aria-label="Memory" enterkeyhint="done">' + esc(prev.note || '') + '</textarea>' +
      '<span class="cal-note-n" aria-live="polite"></span>' +
      '<button type="button" class="cal-btn cal-btn-gold cal-press-go">Save song</button>', (fresh ? 'Keep ' : 'Edit ') + s.name);
    var p = $('.cal-press', c), sl = $('.cal-press-sl', c), ta = $('.cal-note', c), cnt = $('.cal-note-n', c);
    function count() { var l = ta.value.length; cnt.textContent = l > 100 ? (140 - l) + ' left' : ''; }
    count(); ta.addEventListener('input', count);
    // Return on the phone keyboard ends the memory (it is one line of thought), it never adds a line break.
    ta.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); ta.blur(); } });
    $$('.cal-mood', c).forEach(function (b) {
      b.addEventListener('click', function () {
        mood = b.dataset.m === mood ? null : b.dataset.m; buzz('select');
        $$('.cal-mood', c).forEach(function (x) { x.setAttribute('aria-checked', String(x.dataset.m === mood)); });
        if (mood) { sl.classList.add('cal-gl'); sl.style.setProperty('--c', MOOD[mood][2]); } else sl.classList.remove('cal-gl');
      });
    });
    var bk = $('.cal-press-back', c); if (bk) bk.addEventListener('click', function () { buzz('tap'); pickDay(k); });
    $('.cal-press-go', c).addEventListener('click', function () {
      var go = this, note = ta.value.trim().slice(0, 140);
      var ok = fresh || !prev.s || !sameSong(prev.s, s) ? setDay(k, s, { mood: mood, note: note }) : patchDay(k, { mood: mood, note: note });
      if (!ok) return;
      buzz('good');
      try { ta.blur(); } catch (e) {}
      p.classList.add('kept');
      go.textContent = 'Saved'; go.disabled = true;
      var isSun = pd(k).getDay() === 0, mon = wk(pd(k));
      setTimeout(function () {
        closeSheet(function () {
          toast('Saved');
          if (root) rerender();
          // Sunday evening: straight on to the week's crown.
          if (fresh && isSun && k === today() && !week(mon) && now().getHours() >= WEEK_HOUR) pickWeek(mon, true);
        });
      }, reduced() ? 200 : 700);
    });
  }

  function pickWeek(mon, prompted) {
    var ws = weekState(mon); if (ws !== 'open') return;
    var o = load(), list = [], from = [];
    for (var i = 0; i < 7; i++) { var k = dk(add(pd(mon), i)), e = liveE(o.d[k]); if (e) { list.push(e.s); from.push(k); } }
    var cur0 = week(mon);
    var c = openSheet(
      '<p class="cal-kick">Song of the Week · ' + esc(weekLabel(mon)) + '</p>' +
      '<h2 class="cal-sh-h">Song of the Week</h2>' + (cur0 ? '<p class="cal-sh-sub">Currently ' + esc(cur0.s.name) + '.</p>' : '') +
      (list.length ? '<div class="cal-chs cal-chs-wk">' + list.map(function (s, i) { return '<button type="button" class="cal-ch" data-i="' + i + '">' + sleeve(s, 160) + '<span><b>' + esc(s.name) + '</b><em>' + esc(wdName(from[i])) + ' · ' + esc(s.artist) + '</em></span><i class="cal-ch-star">' + ICON.star + '</i></button>'; }).join('') + '</div>' : '') +
      '<button type="button" class="cal-srch">' + ICON.search + '<span>' + (list.length ? 'Or search any song' : 'Search any song') + '</span></button>' +
      '<button type="button" class="cal-link cal-sh-later">' + (prompted ? 'Later' : 'Cancel') + '</button>', 'Song of the Week');
    function done(s, f) {
      if (!setWeek(mon, s, f)) return; buzz('good');
      closeSheet(function () { toast('Song of the Week: ' + s.name); if (root) rerender(); });
    }
    $$('.cal-ch', c).forEach(function (b) { b.addEventListener('click', function () { b.classList.add('on'); done(list[+b.dataset.i], from[+b.dataset.i]); }); });
    $('.cal-srch', c).addEventListener('click', function () { search(function (s) { done(s, null); }); });
    $('.cal-sh-later', c).addEventListener('click', function () { buzz('tap'); closeSheet(); });
  }

  function pickMonth(m) {
    if (!plus() || monthState(m) !== 'open') return;
    var o = load(), keys = daysIn(m + '-'), list = keys.map(function (k) { return liveE(o.d[k]).s; });
    var seen = {}, idx = [];
    list.forEach(function (s, i) { var f = fold(s.name + s.artist); if (!seen[f]) { seen[f] = 1; idx.push(i); } });
    var c = openSheet('<p class="cal-kick">Song of the Month · ' + esc(monthName(m)) + '</p><h2 class="cal-sh-h">Song of the Month</h2>' +
      '<div class="cal-chs cal-chs-wk">' + idx.map(function (i) { return '<button type="button" class="cal-ch" data-i="' + i + '">' + sleeve(list[i], 160) + '<span><b>' + esc(list[i].name) + '</b><em>' + esc(longDate(keys[i])) + ' · ' + esc(list[i].artist) + '</em></span><i class="cal-ch-star">' + ICON.star + '</i></button>'; }).join('') + '</div>' +
      '<button type="button" class="cal-link cal-sh-later">Cancel</button>', 'Song of the Month');
    $$('.cal-ch', c).forEach(function (b) { b.addEventListener('click', function () { var i = +b.dataset.i; if (!setMonth(m, list[i], keys[i])) return; buzz('good'); closeSheet(function () { toast('Song of the Month: ' + list[i].name); if (root) rerender(); }); }); });
    $('.cal-sh-later', c).addEventListener('click', function () { closeSheet(); });
  }

  /* Song of the Day / Week into Top 5 or Top 10: choose the list and the place, see the
     list as it will be (and what drops out) before anything is saved. Saved through
     Fav.placeAt, so the change reaches Favourites, the profile and these charts the same way
     an edit on the Favourites page does. Signed out, Fav opens sign-in and the sheet closes. */
  function canPlace() { return !!(window.Fav && Fav.placeAt && Fav.get && Fav.place); }
  function placeSheet(s, l) {
    if (!canPlace()) return;
    l = l || 'now';
    var list = null, pos = 0, seq = 0;
    var c = openSheet('<p class="cal-kick">Your charts</p>' +
      '<div class="cal-pl-song">' + sleeve(s, 160) + '<span><b>' + esc(s.name) + '</b><em>' + esc(s.artist) + '</em></span></div>' +
      '<div class="cal-seg" role="tablist" aria-label="Which list">' + ['now', 'all'].map(function (x) { return '<button type="button" role="tab" data-l="' + x + '">' + LISTS[x][2] + '</button>'; }).join('') + '</div>' +
      '<div class="cal-pl-b"></div>', 'Add ' + s.name + ' to your charts');
    var b = $('.cal-pl-b', c);
    function at() { var j = -1; (list || []).forEach(function (x, i) { if (sameSong(x, s)) j = i; }); return j; }
    function draw() {
      var L = LISTS[l], j = at(), n = j >= 0 ? list.length : Math.min(list.length + 1, L[1]), r = Fav.place(list, s, pos, L[1]);
      var note = j >= 0 ? (j === pos ? 'Already #' + (j + 1) + ' in your ' + L[3] + '.' : 'Moves from #' + (j + 1) + ' to #' + (pos + 1) + '.')
        : r.out ? '<b>' + esc(r.out.name) + '</b> drops out of your ' + L[3] + '.' : list.length ? 'Nothing drops out.' : 'The first song in your ' + L[3] + '.';
      b.innerHTML = '<p class="cal-sh-lbl">Place it at</p><div class="cal-pl-pos" role="radiogroup" aria-label="Position">' +
        Array.apply(null, Array(n)).map(function (_, i) { return '<button type="button" role="radio" class="cal-chip' + (i === pos ? ' on' : '') + '" aria-checked="' + (i === pos) + '" data-p="' + i + '">#' + (i + 1) + '</button>'; }).join('') + '</div>' +
        '<ol class="cal-pl-l">' + r.arr.map(function (x, i) { var me = sameSong(x, s); return '<li class="cal-rk-r' + (me ? ' cal-pl-me' : '') + '"><b class="cal-rk-n">' + (i + 1) + '</b>' + sleeve(x, 120) + '<span class="cal-rk-t"><b>' + esc(x.name) + '</b><em>' + esc(x.artist) + '</em></span></li>'; }).join('') +
          (r.out ? '<li class="cal-rk-r cal-pl-out"><b class="cal-rk-n">–</b>' + sleeve(r.out, 120) + '<span class="cal-rk-t"><b>' + esc(r.out.name) + '</b><em>Drops out</em></span></li>' : '') + '</ol>' +
        '<div class="cal-pl-f"><p class="cal-pl-note">' + note + '</p>' +
        '<button type="button" class="cal-btn cal-btn-gold cal-pl-go"' + (j === pos ? ' disabled' : '') + '>' + (j === pos ? 'Already #' + (j + 1) : (j >= 0 ? 'Move to #' : 'Place at #') + (pos + 1)) + '</button>' +
        '<button type="button" class="cal-link cal-pl-x">Cancel</button></div>';
      $$('[data-p]', b).forEach(function (x) { x.addEventListener('click', function () { pos = +x.dataset.p; buzz('select'); draw(); }); });
      $('.cal-pl-x', b).addEventListener('click', function () { buzz('tap'); closeSheet(); });
      var go = $('.cal-pl-go', b);
      go.addEventListener('click', function () {
        if (go.disabled) return;
        go.disabled = true; go.textContent = 'Saving…';
        var p0 = pos, L0 = L;
        Fav.placeAt(l, s, p0).then(function (res) {
          if (!res) { draw(); return; }
          buzz('good');
          closeSheet(function () { toast('#' + (p0 + 1) + ' in your ' + L0[3]); if (root) rerender(); });
        });
      });
    }
    function show(x) {
      l = x; var my = ++seq;
      $$('.cal-seg [data-l]', c).forEach(function (t) { t.setAttribute('aria-selected', String(t.dataset.l === l)); });
      b.innerHTML = '<p class="cal-muted cal-pl-wait">Loading your list…</p>';
      Fav.get(l).then(function (got) {
        if (my !== seq) return;
        if (got == null) { closeSheet(); return; }
        list = got; var j = at(), max = LISTS[l][1];
        pos = j >= 0 ? j : Math.min(list.length, max - 1);
        draw();
      });
    }
    $$('.cal-seg [data-l]', c).forEach(function (t) { t.addEventListener('click', function () { if (t.dataset.l !== l) { buzz('select'); show(t.dataset.l); } }); });
    show(l);
  }

  /* ================================================================
     SHARE CARDS (1080 × 1920, VINALL-drawn, never a sleeve)
     ================================================================ */
  var FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Display", system-ui, sans-serif';
  function cv() { var c = document.createElement('canvas'); c.width = 1080; c.height = 1920; return c; }
  function wrap(g, text, maxW, maxLines) {
    var words = String(text).split(/\s+/), lines = [], line = '';
    words.forEach(function (w) { var t = line ? line + ' ' + w : w; if (g.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t; });
    if (line) lines.push(line);
    if (lines.length > maxLines) { lines = lines.slice(0, maxLines); var l = lines[maxLines - 1]; while (g.measureText(l + '…').width > maxW && l.length) l = l.slice(0, -1); lines[maxLines - 1] = l.replace(/\s+$/, '') + '…'; }
    return lines;
  }
  function fit(g, text, maxW, weight, size, min) {
    while (size > min) { g.font = weight + ' ' + size + 'px ' + FONT; if (g.measureText(text).width <= maxW) break; size -= 4; }
    return size;
  }
  function bg(g, col) {
    g.fillStyle = '#000'; g.fillRect(0, 0, 1080, 1920);
    var r = g.createRadialGradient(540, 520, 40, 540, 520, 1100); r.addColorStop(0, hexA(col, .34)); r.addColorStop(.55, hexA(col, .08)); r.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = r; g.fillRect(0, 0, 1080, 1920);
    // fine grain so it reads as print, not a gradient
    g.globalAlpha = .05; for (var i = 0; i < 2600; i++) { g.fillStyle = i % 2 ? '#fff' : '#000'; g.fillRect((i * 7919) % 1080, (i * 104729) % 1920, 2, 2); } g.globalAlpha = 1;
  }
  function hexA(c, a) {
    var ctx = hexA.c || (hexA.c = document.createElement('canvas').getContext('2d'));
    ctx.fillStyle = '#000'; ctx.fillStyle = c; var v = ctx.fillStyle;
    if (v.charAt(0) === '#') { var n = parseInt(v.slice(1), 16); return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + a + ')'; }
    return v.replace(/rgba?\(([^)]+)\)/, function (_, x) { var p = x.split(','); return 'rgba(' + p[0] + ',' + p[1] + ',' + p[2] + ',' + a + ')'; });
  }
  function brand(g, right) {
    g.fillStyle = '#fff'; g.font = '700 34px ' + FONT; g.textAlign = 'left';
    if (g.letterSpacing !== undefined) g.letterSpacing = '14px';
    g.fillText('VINALL', 88, 150);
    g.textAlign = 'right'; g.fillStyle = '#FFB340'; g.font = '700 26px ' + FONT; if (g.letterSpacing !== undefined) g.letterSpacing = '6px';
    g.fillText(right.toUpperCase(), 992, 148);
    if (g.letterSpacing !== undefined) g.letterSpacing = '0px';
  }
  function footer(g) {
    g.textAlign = 'center'; g.fillStyle = 'rgba(255,255,255,.5)'; g.font = '500 30px ' + FONT;
    g.fillStyle = 'rgba(255,255,255,.85)'; g.font = '700 26px ' + FONT; if (g.letterSpacing !== undefined) g.letterSpacing = '8px';
    g.fillText('VINALL CALENDAR', 540, 1748); if (g.letterSpacing !== undefined) g.letterSpacing = '0px';
  }
  function vinyl(g, x, y, r, col) {
    g.save();
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = '#0c0c0e'; g.fill();
    for (var i = r - 10; i > r * .38; i -= 7) { g.beginPath(); g.arc(x, y, i, 0, Math.PI * 2); g.strokeStyle = 'rgba(255,255,255,' + (i % 3 ? .035 : .06) + ')'; g.lineWidth = 2; g.stroke(); }
    var sh = g.createLinearGradient(x - r, y - r, x + r, y + r); sh.addColorStop(.3, 'rgba(255,255,255,0)'); sh.addColorStop(.5, 'rgba(255,255,255,.10)'); sh.addColorStop(.7, 'rgba(255,255,255,0)');
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = sh; g.fill();
    var lr = r * .36, lg = g.createRadialGradient(x - lr * .3, y - lr * .3, 4, x, y, lr); lg.addColorStop(0, hexA(col, 1)); lg.addColorStop(1, hexA(col, .7));
    g.beginPath(); g.arc(x, y, lr, 0, Math.PI * 2); g.fillStyle = lg; g.fill();
    g.beginPath(); g.arc(x, y, 12, 0, Math.PI * 2); g.fillStyle = '#000'; g.fill();
    g.restore();
  }
  function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }

  /* ARTWORK ON A SHARED CARD (1.0.2 final). Under Rights (the App Store app) the card carries
     the record's real Apple sleeve: resolved first through the same cache and lookup the
     screens use (knownArt, the recording's own id), fetched as a CORS blob (mzstatic answers
     Access-Control-Allow-Origin: *, and a blob url is same-origin, so the canvas is never
     tainted by a cached non-CORS copy), drawn square and unaltered (the emotion's light only
     outside the frame, nothing over the art), and credited on the card. Only an Apple url is
     ever drawn under Rights. On the web the catalogue is Deezer, whose terms (III.2) forbid
     combining its content with other images, so web cards stay VINALL-drawn. A sleeve that
     cannot be had within the deadline leaves that card, or that day, drawn as before. */
  // Apple's own words (as the app's credits) and Apple's unaltered badge, on every card that carries a sleeve.
  var ART_CREDIT = 'Artwork provided courtesy of iTunes';
  var BADGE_SRC = '/assets/apple-music-badge.svg', badgeP = null;
  function badgeImg() {
    if (!badgeP) badgeP = new Promise(function (res) { var im = new Image(); im.onload = function () { res(im); }; im.onerror = function () { badgeP = null; res(null); }; im.src = BADGE_SRC; });
    return badgeP;
  }
  /* OFF (1.0.2 build 10, owner: "only if the usage rights permit it"). Apple's artwork terms let
     the app show a sleeve to promote the record, beside the unaltered badge, linked to it; an
     exported PNG leaves the app, carries no link and is composited with our own drawing, and
     nothing on record grants that (link previews already never use Apple sleeves: api/share.js).
     So every exported card is the VINALL-drawn design, on the web and in the app alike; the
     sleeve path below is kept for a future written permission. In-app sleeves are unchanged. */
  var CARD_ART = false;
  function cardArtOK() { return CARD_ART && rights() && !!(window.Rights && Rights.isAppleArt); }
  function bigArt(u) { return String(u).replace(/\/(\d+)x(\d+)(bb|cc|sr)?(\.\w+)$/, '/1000x1000bb$4'); }
  function artUrl(s) {
    if (!cardArtOK() || !s) return Promise.resolve('');
    var ok = function (u) { return u && Rights.isAppleArt(u) ? u : ''; };
    var u = ok(s.art) || ok(knownArt(s));
    if (u) return Promise.resolve(u);
    return recording(s).then(function (r) { return ok(r && r.art); }, function () { return ''; });
  }
  function loadArt(u) {
    if (!u) return Promise.resolve(null);
    return fetch(bigArt(u), { mode: 'cors', credentials: 'omit' }).then(function (r) { if (!r.ok) throw new Error('art ' + r.status); return r.blob(); }).then(function (b) {
      return new Promise(function (res) {
        var url = URL.createObjectURL(b), im = new Image();
        im.onload = function () { res(im); setTimeout(function () { URL.revokeObjectURL(url); }, 0); };
        im.onerror = function () { URL.revokeObjectURL(url); res(null); };
        im.src = url;
      });
    }).catch(function () { return null; });
  }
  // Every sleeve a card needs, or null for each one not in hand by the deadline.
  function cardArts(list, ms) {
    var out = list.map(function () { return null; });
    var all = Promise.all(list.map(function (s, i) { return artUrl(s).then(loadArt).then(function (im) { out[i] = im; }); }));
    return Promise.race([all, new Promise(function (r) { setTimeout(r, ms || 4500); })]).then(function () { return out.slice(); });
  }
  function artFrame(g, im, x, y, w, col, blur) {
    g.save();
    if (col) { g.shadowColor = hexA(col, .55); g.shadowBlur = blur || 0; g.fillStyle = col; g.fillRect(x - 3, y - 3, w + 6, w + 6); }
    g.restore();
    g.drawImage(im, x, y, w, w);
  }
  function artCredit(g, badge) {
    g.textAlign = 'center'; g.fillStyle = 'rgba(255,255,255,.55)'; g.font = '500 24px ' + FONT;
    if (g.letterSpacing !== undefined) g.letterSpacing = '0px';
    g.fillText(ART_CREDIT, 540, 1800);
    // The badge at its own proportions (140.62 × 41), nothing drawn over or around it.
    if (badge) { var h = 52, w = h * 140.62 / 41; g.drawImage(badge, 540 - w / 2, 1826, w, h); }
  }
  function drawDay(k, arts) {
    var e = day(k); if (!e) return null;
    var c = cv(), g = c.getContext('2d'), col = colourOf(e), im = arts && arts[0];
    bg(g, col); brand(g, 'Song of the Day');
    g.textAlign = 'left'; g.fillStyle = 'rgba(255,255,255,.55)'; g.font = '600 34px ' + FONT; g.fillText(wdName(k).toUpperCase(), 88, 300);
    g.fillStyle = '#fff'; g.font = '800 96px ' + FONT; g.fillText(longDate(k), 88, 400);
    g.fillStyle = 'rgba(255,255,255,.4)'; g.font = '600 44px ' + FONT; g.fillText(k.slice(0, 4), 88, 462);
    if (im) artFrame(g, im, 230, 590, 620, col, 90); else vinyl(g, 540, 900, 330, col);
    g.textAlign = 'center'; g.fillStyle = '#fff';
    var size = fit(g, e.s.name, 900, '800', 92, 56); g.font = '800 ' + size + 'px ' + FONT;
    var lines = wrap(g, e.s.name, 900, 2), y = 1360;
    lines.forEach(function (l, i) { g.fillText(l, 540, y + i * (size + 12)); });
    y += (lines.length - 1) * (size + 12) + 70;
    g.fillStyle = 'rgba(255,255,255,.7)'; g.font = '600 46px ' + FONT; g.fillText(wrap(g, e.s.artist, 900, 1)[0] || '', 540, y);
    if (e.mood && MOOD[e.mood]) { y += 76; g.font = '700 30px ' + FONT; var t = MOOD[e.mood][1].toUpperCase(), w = g.measureText(t).width + 64; rr(g, 540 - w / 2, y - 40, w, 58, 29); g.fillStyle = hexA(col, .2); g.fill(); g.fillStyle = col; g.fillText(t, 540, y); }
    if (e.note) { y += 96; g.fillStyle = 'rgba(255,255,255,.82)'; g.font = 'italic 500 38px ' + FONT; wrap(g, '“' + e.note + '”', 860, 3).forEach(function (l, i) { if (y + i * 50 < 1700) g.fillText(l, 540, y + i * 50); }); }
    footer(g);
    if (im) artCredit(g, arts.badge);
    return c;
  }
  function drawWeek(mon) {
    var o = load(), wE = liveE(o.w[mon]), c = cv(), g = c.getContext('2d'), col = wE ? colourOf(wE) : '#FFB340';
    bg(g, col); brand(g, 'My week in songs');
    g.textAlign = 'left'; g.fillStyle = 'rgba(255,255,255,.55)'; g.font = '600 34px ' + FONT; g.fillText('WEEK OF', 88, 300);
    g.fillStyle = '#fff'; g.font = '800 92px ' + FONT; g.fillText(weekLabel(mon), 88, 400);
    var y = 520;
    for (var i = 0; i < 7; i++) {
      var k = dk(add(pd(mon), i)), e = liveE(o.d[k]), star = e && wE && wE.from === k;
      if (star) { rr(g, 64, y - 18, 952, 152, 34); g.fillStyle = hexA(colourOf(e), .16); g.fill(); g.strokeStyle = '#FFB340'; g.lineWidth = 3; g.stroke(); }
      g.textAlign = 'left'; g.fillStyle = 'rgba(255,255,255,.45)'; g.font = '700 30px ' + FONT; g.fillText(WD[i].slice(0, 3).toUpperCase(), 100, y + 72);
      if (e) {
        g.beginPath(); g.arc(250, y + 60, 40, 0, Math.PI * 2); g.fillStyle = colourOf(e); g.fill(); g.beginPath(); g.arc(250, y + 60, 7, 0, Math.PI * 2); g.fillStyle = '#000'; g.fill();
        g.fillStyle = '#fff'; g.font = '700 46px ' + FONT; g.fillText(wrap(g, e.s.name, star ? 600 : 700, 1)[0], 320, y + 56);
        g.fillStyle = 'rgba(255,255,255,.6)'; g.font = '500 32px ' + FONT; g.fillText(wrap(g, e.s.artist, 700, 1)[0], 320, y + 100);
        if (star) { g.textAlign = 'right'; g.fillStyle = '#FFB340'; g.font = '800 24px ' + FONT; g.fillText('SONG OF THE WEEK', 992, y + 34); }
      } else { g.fillStyle = 'rgba(255,255,255,.22)'; g.font = '500 36px ' + FONT; g.fillText('—', 320, y + 72); }
      y += 168;
    }
    if (wE && !wE.from) { g.textAlign = 'center'; g.fillStyle = '#FFB340'; g.font = '800 26px ' + FONT; g.fillText('SONG OF THE WEEK', 540, 1700 - 60); g.fillStyle = '#fff'; g.font = '700 40px ' + FONT; g.fillText(wrap(g, wE.s.name + ' · ' + wE.s.artist, 900, 1)[0], 540, 1700 - 10); }
    footer(g);
    return c;
  }
  function drawMonth(m, arts) {
    var o = load(), keys = daysIn(m + '-'), sm = month(m), c = cv(), g = c.getContext('2d'), drew = false;
    var first = pd(m + '-01'), dim = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate(), lead = (first.getDay() + 6) % 7;
    bg(g, sm ? colourOf(sm) : '#FFB340'); brand(g, 'My month in songs');
    g.textAlign = 'left'; g.fillStyle = '#fff'; g.font = '800 120px ' + FONT; g.fillText(monthName(m), 88, 360);
    g.fillStyle = 'rgba(255,255,255,.4)'; g.font = '600 48px ' + FONT; g.fillText(m.slice(0, 4) + '  ·  ' + keys.length + (keys.length === 1 ? ' day' : ' days'), 92, 432);
    var cell = 122, gap = 12, x0 = (1080 - (cell * 7 + gap * 6)) / 2, y0 = 540;
    g.font = '700 26px ' + FONT; g.textAlign = 'center';
    ['M', 'T', 'W', 'T', 'F', 'S', 'S'].forEach(function (d, i) { g.fillStyle = 'rgba(255,255,255,.35)'; g.fillText(d, x0 + i * (cell + gap) + cell / 2, y0 - 22); });
    for (var d = 1; d <= dim; d++) {
      var p = lead + d - 1, x = x0 + (p % 7) * (cell + gap), y = y0 + Math.floor(p / 7) * (cell + gap), e = liveE(o.d[m + '-' + pad(d)]);
      var im = e && arts && arts[keys.indexOf(m + '-' + pad(d))];
      // A kept day with its sleeve: the sleeve, square and whole, in a hairline of its emotion; no number over the art.
      if (im) { artFrame(g, im, x + 3, y + 3, cell - 6, colourOf(e), 0); drew = true; continue; }
      rr(g, x, y, cell, cell, 26);
      if (e) { var gr = g.createLinearGradient(x, y, x + cell, y + cell); gr.addColorStop(0, colourOf(e)); gr.addColorStop(1, hexA(colourOf(e), .55)); g.fillStyle = gr; } else g.fillStyle = 'rgba(255,255,255,.06)';
      g.fill();
      g.fillStyle = e ? 'rgba(0,0,0,.6)' : 'rgba(255,255,255,.3)'; g.font = '700 28px ' + FONT; g.textAlign = 'left'; g.fillText(String(d), x + 16, y + 40);
    }
    var y2 = y0 + Math.ceil((lead + dim) / 7) * (cell + gap) + 90;
    if (sm) {
      g.textAlign = 'left'; g.fillStyle = '#FFB340'; g.font = '800 28px ' + FONT; g.fillText('SONG OF THE MONTH', 88, y2);
      g.fillStyle = '#fff'; var sz = fit(g, sm.s.name, 900, '800', 76, 48); g.font = '800 ' + sz + 'px ' + FONT; g.fillText(wrap(g, sm.s.name, 900, 1)[0], 88, y2 + sz + 14);
      g.fillStyle = 'rgba(255,255,255,.65)'; g.font = '600 40px ' + FONT; g.fillText(wrap(g, sm.s.artist, 900, 1)[0], 88, y2 + sz + 72);
    }
    footer(g);
    if (drew) artCredit(g, arts.badge);
    return c;
  }
  function drawYear(y) {
    var o = load(), c = cv(), g = c.getContext('2d'), total = 0;
    bg(g, '#FFB340'); brand(g, 'Memory Mosaic');
    g.textAlign = 'left'; g.fillStyle = '#fff'; g.font = '800 140px ' + FONT; g.fillText(y, 88, 380);
    var bw = 270, bh = 280, gx = 40, x0 = (1080 - bw * 3 - gx * 2) / 2, y0 = 500;
    for (var mo = 0; mo < 12; mo++) {
      var bx = x0 + (mo % 3) * (bw + gx), by = y0 + Math.floor(mo / 3) * (bh + 14), m = y + '-' + pad(mo + 1);
      var first = pd(m + '-01'), lead = (first.getDay() + 6) % 7, dim = new Date(+y, mo + 1, 0).getDate(), s = 30, r = 12;
      g.fillStyle = 'rgba(255,255,255,.55)'; g.font = '700 26px ' + FONT; g.textAlign = 'left'; g.fillText(MN[mo].slice(0, 3).toUpperCase(), bx + 4, by + 30);
      for (var d = 1; d <= dim; d++) {
        var p = lead + d - 1, cx = bx + (p % 7) * (s + 6) + r + 4, cy = by + 56 + Math.floor(p / 7) * (s + 6) + r, e = liveE(o.d[m + '-' + pad(d)]);
        if (e) total++;
        g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fillStyle = e ? colourOf(e) : 'rgba(255,255,255,.07)'; g.fill();
      }
    }
    g.fillStyle = 'rgba(255,255,255,.6)'; g.font = '600 44px ' + FONT; g.fillText(total + (total === 1 ? ' day' : ' days') + ', in songs', 92, 440);
    footer(g);
    return c;
  }
  function toBlob(c) { return new Promise(function (res, rej) { try { c.toBlob(function (b) { b ? res(b) : rej(new Error('empty')); }, 'image/png'); } catch (e) { rej(e); } }); }
  // The card with its sleeves resolved first (day and month under Rights), else drawn as before.
  function makeCard(kind, v) {
    var draw = function (arts) { return kind === 'day' ? drawDay(v, arts) : kind === 'week' ? drawWeek(v) : kind === 'month' ? drawMonth(v, arts) : drawYear(v); };
    var list = !cardArtOK() ? [] : kind === 'day' ? (day(v) ? [day(v).s] : []) : kind === 'month' ? daysIn(v + '-').map(function (k) { return day(k).s; }) : [];
    return (list.length ? Promise.all([cardArts(list), badgeImg()]).then(function (x) { var a = x[0]; if (a.some(Boolean)) a.badge = x[1]; else a = null; return a; }) : Promise.resolve(null)).then(function (arts) {
      var c = draw(arts);
      if (!c || !arts) return c;
      // A canvas the browser will not export (it should never happen with blob sleeves): the drawn card instead.
      try { c.getContext('2d').getImageData(0, 0, 1, 1); return c; } catch (e) { report('card tainted', { k: kind }); return draw(null); }
    });
  }
  var making = false;
  function shareCard(kind, v) {
    if (making) return;
    making = true; buzz('press');
    var slow = setTimeout(function () { toast('Getting the artwork…'); }, 600);
    makeCard(kind, v).then(function (c) { clearTimeout(slow); making = false; shareCanvas(kind, v, c); }, function (e) { clearTimeout(slow); making = false; report('draw ' + kind, { e: String(e && e.stack || e).slice(0, 400) }); shareCanvas(kind, v, null); });
  }
  function shareCanvas(kind, v, c) {
    if (!c) { toast('Could not make the card'); return; }
    toBlob(c).then(function (b) {
      var name = 'vinall-calendar-' + kind + '-' + v + '.png', url = URL.createObjectURL(b), file = null;
      try { file = new File([b], name, { type: 'image/png' }); } catch (e) {}
      var lbl = kind === 'day' ? 'Share this day' : kind === 'week' ? 'Share this week' : kind === 'month' ? 'Share this month' : 'Share my mosaic';
      var sc = openSheet('<p class="cal-kick">' + esc(lbl) + '</p><div class="cal-card"><img src="' + url + '" alt="Your VINALL Calendar card" style="-webkit-touch-callout:default;user-select:auto"></div>' +
        '<button type="button" class="cal-btn cal-btn-gold cal-card-go">' + ICON.share + 'Share</button><button type="button" class="cal-link cal-card-save">Save image</button>', lbl);
      sc.parentNode.classList.add('cal-sheet-card');
      $('.cal-card-go', sc).addEventListener('click', function () {
        if (file && navigator.canShare && navigator.canShare({ files: [file] })) navigator.share({ files: [file], title: 'My VINALL Calendar' }).then(function () { buzz('good'); }, function () {});
        else saveImg();
      });
      $('.cal-card-save', sc).addEventListener('click', saveImg);
      function saveImg() {
        var a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
        toast(window.Native && Native.on ? 'Press and hold the card to save it' : 'Saved');
      }
    }).catch(function (e) { report('card blob', { e: String(e) }); toast('Could not make the card'); });
  }

  /* ================================================================
     PROMPTS + NOTIFICATIONS
     ================================================================ */
  function busy() {
    var h = document.documentElement;
    return !!(document.hidden || (window.vxGateUp && vxGateUp()) || h.classList.contains('vx-gate') || h.classList.contains('vx-onb') || h.classList.contains('rx-open') ||
      $('#onb.open, #onb2.open, #age-gate, .modal.open, .cal-sheet.open, #inf-paywall.is-open') || isOpen() || h.classList.contains('cal-sheet-on') || h.classList.contains('inf-lock'));
  }
  function signedIn() { try { return !!(window.Cloud && Cloud.getUser && Cloud.getUser()) || !!window.__vinallTest; } catch (e) { return false; } }
  function dueNow(n) {
    n = n || now();
    var t = dk(n), L = local(), out = [];
    if (!day(t) && n.getHours() >= DAY_HOUR && L.pd !== t) out.push(['day', t]);
    var mon = wk(n);
    if (n.getDay() === 0 && n.getHours() >= WEEK_HOUR && !week(mon) && L.pw !== mon && (day(t) || L.pd === t || n.getHours() < DAY_HOUR)) out.push(['week', mon]);
    var lm = wk(add(n, -7));
    if (n.getDay() === 1 && n.getHours() >= 9 && !week(lm) && L.pw !== lm && weekState(lm) === 'open' && daysIn('').some(function (k) { return k >= lm && k <= dk(add(pd(lm), 6)); })) out.push(['week', lm]);
    return out;
  }
  // Automatic triggers (timer, foreground, sign-in). The browser suites run at
  // any hour, so under test they stay off unless a test opts in; an explicit
  // Cal.maybePrompt() call always runs.
  function autoPrompt() { if (window.__vinallTest && !window.__calAuto) return; maybePrompt(); }
  function maybePrompt() {
    if (!signedIn() || busy()) return false;
    var d = dueNow(); if (!d.length) return false;
    var p = d[0];
    if (p[0] === 'day') { setLocal({ pd: p[1] }); pickDay(p[1], true); }
    else { setLocal({ pw: p[1] }); pickWeek(p[1], true); }
    return true;
  }
  var COPY = {
    day: [['Song of the Day', 'Add a song for ' + '{d}' + '.']],
    week: [['Song of the Week', 'Pick your Song of the Week.']]
  };
  var notify = {
    plan: function (n) {
      n = n || now();
      var d = new Date(n.getFullYear(), n.getMonth(), n.getDate(), DAY_HOUR, 0, 0);
      if (n >= d || day(dk(n))) d = new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1, DAY_HOUR, 0, 0);
      var dc = COPY.day[d.getDate() % COPY.day.length];
      var w = new Date(n.getFullYear(), n.getMonth(), n.getDate() + ((7 - n.getDay()) % 7), WEEK_HOUR, 30, 0);
      if (n >= w || week(wk(n))) w = new Date(w.getFullYear(), w.getMonth(), w.getDate() + 7, WEEK_HOUR, 30, 0);
      var wc = COPY.week[w.getDate() % COPY.week.length];
      return [
        { id: 7201, kind: 'day', at: d, title: dc[0], body: dc[1].replace('{d}', WD[(d.getDay() + 6) % 7]), link: '/?cal=today' },
        { id: 7202, kind: 'week', at: w, title: wc[0], body: wc[1], link: '/?cal=week' }
      ];
    },
    sync: function () {
      var P = window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.LocalNotifications;
      if (!P || !P.schedule) return Promise.resolve({ ok: false, why: 'plugin-absent', plan: notify.plan() });
      var plan = notify.plan();
      return Promise.resolve(P.cancel ? P.cancel({ notifications: plan.map(function (x) { return { id: x.id }; }) }) : null).then(function () {
        return P.schedule({ notifications: plan.map(function (x) { return { id: x.id, title: x.title, body: x.body, schedule: { at: x.at, allowWhileIdle: true }, extra: { link: x.link } }; }) });
      }).then(function () { return { ok: true, plan: plan }; }, function (e) { report('notify sync', { e: String(e) }); return { ok: false, why: 'error' }; });
    }
  };

  /* ================================================================
     ENTRY POINTS: Home top bar, Home card, You page
     ================================================================ */
  function changed() { paintEntries(); try { window.dispatchEvent(new CustomEvent('vinall:calendar')); } catch (e) {} if (notify.sync) notify.sync().catch(function () {}); }
  function paintEntries() {
    var due = !day(today());
    // Home top bar (UI2): the day pill beside the wordmark. Its themed rim is full strength
    // while today is blank and faint once it is kept. Home has no Calendar card (owner 2026-12-10): the pill
    // and the You row are the entry points. The face is rewritten only when the day changes.
    var wm = $('#u2-home .u2-top .u2-wm');
    if (wm) {
      var b = wm.parentNode.querySelector('.cal-hb');
      if (!b) {
        b = document.createElement('button'); b.type = 'button'; b.className = 'cal-hb';
        b.innerHTML = '<span class="cal-hb-p" aria-hidden="true"><span class="cal-hb-f"><span class="cal-hb-d"></span></span></span>';
        b.addEventListener('click', function () { buzz('select'); open(); });
        wm.parentNode.insertBefore(b, wm.nextSibling);
      }
      var wd = WD[(now().getDay() + 6) % 7], d = b.querySelector('.cal-hb-d');
      if (d._d !== wd) { d._d = wd; d.style.setProperty('--n', wd.length); d.innerHTML = wd.toUpperCase().split('').map(function (c) { return '<span>' + c + '</span>'; }).join(''); }
      b.classList.toggle('due', due);
      b.setAttribute('aria-label', 'VINALL Calendar, ' + wd + (due ? ', today’s song not chosen' : ', today’s song kept'));
    }
    // You page: one row, outside #profile-body (which re-renders).
    var prof = $('#view-profile'), body = $('#profile-body');
    if (prof && body) {
      // The card: the Calendar itself, then today's and this week's song one tap away.
      var row = prof.querySelector('.cal-you');
      if (!row) {
        row = document.createElement('div'); row.className = 'cal-you';
        row.addEventListener('click', function (ev) {
          var b = ev.target.closest('[data-cy]'); if (!b) return;
          var a = b.dataset.cy, v = b.dataset.v; buzz('select');
          if (a === 'open') open();
          else if (a === 'day' || a === 'sday') { if (day(v)) editDay(v); else pickDay(v); }
          else if (a === 'crown') pickWeek(v);
          else if (a === 'week') open('week', v);
        });
        body.parentNode.insertBefore(row, body.nextSibling);
      }
      var all = allDays().length, t = today(), te = day(t), n = now(), mon = wk(n), lm = wk(add(n, -7));
      // The week tile follows what can be done: this week's crown from Sunday evening, last
      // week's on Monday and Tuesday while it is still open and uncrowned, else this week.
      var wm = weekState(mon) === 'open' || week(mon) || !(weekState(lm) === 'open' && !week(lm) && (n.getDay() + 6) % 7 < 2) ? mon : lm, we = week(wm), ws = weekState(wm);
      var dayT = '<button type="button" class="cal-you-q" data-cy="day" data-v="' + t + '">' + (te ? sleeve(te.s, 160, 'cal-you-sl', te) : '<span class="cal-sl cal-you-sl cal-you-add">' + ICON.plus + '</span>') +
        '<span class="cal-you-qt"><small>Today</small><b>' + esc(te ? te.s.name : 'Add today’s song') + '</b><em>' + esc(te ? (te.note ? 'Edit memory' : 'Add a memory') : 'Song of the Day') + '</em></span></button>';
      var wkT = '<button type="button" class="cal-you-q" data-cy="' + (ws === 'open' && !we ? 'crown' : 'week') + '" data-v="' + wm + '">' + (we ? sleeve(we.s, 160, 'cal-you-sl', we) : '<span class="cal-sl cal-you-sl cal-you-add">' + (ws === 'open' ? ICON.star : ICON.plus) + '</span>') +
        '<span class="cal-you-qt"><small>' + (wm === mon ? 'This week' : 'Last week') + '</small><b>' + esc(we ? we.s.name : ws === 'open' ? 'Pick a song' : 'Song of the Week') + '</b><em>' + esc(we ? we.s.artist : ws === 'open' ? 'Song of the Week' : 'Opens Sunday') + '</em></span></button>';
      // This week at a glance (You redesign 2026-12-11): a kept day shows its sleeve, today is the open slot,
      // a day still in the six-day window can be added late, a closed or future day cannot be tapped.
      var strip = '<div class="cal-you-wk" role="group" aria-label="This week">' + [0, 1, 2, 3, 4, 5, 6].map(function (i) {
        var k = dk(add(pd(mon), i)), de = day(k), ds = dayState(k), dead = !de && (ds === 'future' || ds === 'closed');
        return '<button type="button" class="cal-you-d' + (k === t ? ' is-today' : '') + (de ? ' is-kept' : '') + ' is-' + ds + '" data-cy="sday" data-v="' + k + '"' + (dead ? ' disabled' : '') +
          ' aria-label="' + WD[i] + (de ? ', ' + esc(de.s.name) : k === t ? ', today' : '') + '"><small>' + WD[i].charAt(0) + '</small>' +
          (de ? sleeve(de.s, 120, 'cal-you-ds', de) : '<span class="cal-you-de">' + (ds === 'open' || ds === 'late' ? ICON.plus : '') + '</span>') + '</button>';
      }).join('') + '</div>';
      var rh = '<button type="button" class="cal-you-h" data-cy="open"><span class="cal-you-ic">' + ICON.cal + '</span><span class="cal-you-t"><b>Calendar</b><em>' + (all ? all + ' ' + (all === 1 ? 'day' : 'days') + ' kept' : 'One song a day') + '</em></span>' + ICON.next + '</button>' +
        strip + '<div class="cal-you-qs">' + dayT + wkT + '</div>';
      if (row._h !== rh) { row._h = rh; row.innerHTML = rh; }
      // Someone else's profile (?u=) never shows your diary.
      var other = false; try { var qu = new URLSearchParams(location.search).get('u'), me = window.Cloud && Cloud.getUser && Cloud.getUser(); other = !!(qu && (!me || me.id !== qu)); } catch (x) {}
      row.hidden = other;
    }
  }

  var tick = 0;
  function soon() { clearTimeout(tick); tick = setTimeout(function () { paintEntries(); if (root && cur && (cur.s === 'month' || cur.s === 'week')) {} }, 80); }
  function boot() {
    paintEntries();
    var home = $('#view-home'), prof = $('#view-profile');
    var mo = new MutationObserver(soon);
    if (home) mo.observe(home, { attributes: true, attributeFilter: ['style', 'class'], childList: true });
    if (prof) mo.observe(prof, { attributes: true, attributeFilter: ['style'] });
    window.addEventListener('storage', function (e) { if (!e.key || e.key === KEY) { soon(); if (root) rerender(); } });
    ['vinall:entitlement', 'vinall:entitlements'].forEach(function (ev) { window.addEventListener(ev, function () { soon(); if (root) rerender(); }); });
    document.addEventListener('vinall:gate-closed', function () { soon(); setTimeout(autoPrompt, 2500); });
    document.addEventListener('visibilitychange', function () { if (document.hidden) stopPlay(); else { soon(); setTimeout(autoPrompt, 1200); } });
    try { if (window.VinalAudio) VinalAudio.on('end', function () { if (playing) { var p = playing; playing = null; paintPlay(p.btn, false); } }); } catch (e) {}
    if (window.Cloud && Cloud.ready) Cloud.ready.then(function () { soon(); if (root) rerender(); });
    setInterval(function () { if (!document.hidden) { soon(); autoPrompt(); } }, 5 * 60 * 1000);
    // Deep links: ?cal=open|today|week (notifications land here too; an old ?cal=mosaic opens the calendar)
    var q = null; try { q = new URLSearchParams(location.search).get('cal'); } catch (e) {}
    var tries = 0;
    (function when() {
      var h = document.documentElement;
      var gate = (window.vxGateUp && vxGateUp()) || h.classList.contains('vx-gate') || h.classList.contains('vx-onb') || $('#onb.open, #onb2.open, #age-gate');
      if (gate) { if (++tries < 300) setTimeout(when, 1000); return; }
      if (q) {
        if (q === 'today') { open('month'); if (!day(today())) setTimeout(function () { pickDay(today()); }, 400); }
        else if (q === 'week') { open('week', wk(now())); }
        else open();
        return;
      }
      setTimeout(autoPrompt, 3000);
    })();
  }
  if (document.readyState === 'complete') setTimeout(boot, 0); else window.addEventListener('load', boot);

  window.Cal = {
    KEY: KEY, open: open, close: close, isOpen: isOpen, merge: merge, maybePrompt: maybePrompt, dueNow: dueNow,
    pickDay: pickDay, pickWeek: pickWeek, edit: editDay, notify: notify, paint: paintEntries, noteTops: noteTops, place: placeSheet,
    _t: { load: load, dayState: dayState, weekState: weekState, monthState: monthState, setDay: setDay, setWeek: setWeek, clearDay: clearDay, wk: wk, dk: dk, streak: streak, local: local, setLocal: setLocal, draw: function (k, v) { return k === 'day' ? drawDay(v) : k === 'week' ? drawWeek(v) : k === 'month' ? drawMonth(v) : drawYear(v); }, card: makeCard, stack: function () { return stack.map(function (x) { return x.s; }); }, rkAsOf: rkAsOf }
  };
})();
