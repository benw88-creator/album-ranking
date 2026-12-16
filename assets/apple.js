/* RIGHTS — where the catalogue, artwork and previews come from.

   App Review rejected 1.0 under 5.2.3: VINALL could show no permission for
   the Deezer catalogue it was built on. Apple publishes terms that DO cover a
   rating and discovery app (iTunes Search API, "Legal"; DPLA §3.3.6(F)):
   metadata, artwork and 30-second previews may be used to promote the record,
   next to a badge linking to it, with previews attributed and streamed only,
   and never for "independent entertainment value". So in the iOS app the
   catalogue is Apple's, and the games that would use sleeves or clips as game
   content are held back. See APPLE_REVIEW_FIXES/ for the evidence pack.

   ONE SWITCH. `Rights.ON` is true in the native app and false on the web,
   which is untouched until the owner decides otherwise. `?rights=apple` /
   `?rights=deezer` overrides it on this device (kept in localStorage), so the
   Apple build can be tested in a browser. Same arrangement as Cert.ON.

   ONE SEAM. Rather than teach forty call sites a second provider, this answers
   the app's own /api/catalogue and /api/preview requests on the device, in the
   exact shapes those routes return. Nothing above it knows which service
   replied — the same trick _toCatalogue played when Spotify became Deezer.

   ON THE DEVICE, NOT ON VERCEL, because Apple limits the Search API to
   "approximately 20 calls per minute" per IP; a shared server IP would hit it
   for everybody at once. Metadata is cached a day (Apple's own doc asks large
   users to cache search and lookup); preview AUDIO is never cached — the url
   string is kept, the file is streamed by the <audio> element like any page.

   IDS. Apple collection/track/artist ids are numeric, and so are Deezer's, so
   an Apple id is written `am<digits>` — a Deezer id in somebody's crate must
   never be looked up as an Apple one (trap 4: two keys for one record). Any id
   that is not `am…` is resolved by name + artist, the legacy path every caller
   already feeds. Nothing stored is re-keyed. */
(function () {
  var q = new URLSearchParams(location.search);
  var force = q.get('rights');
  try { if (force === 'apple' || force === 'deezer') localStorage.setItem('vinall_rights', force); } catch (e) {}
  var stored = null; try { stored = localStorage.getItem('vinall_rights'); } catch (e) {}
  /* The native app is ALWAYS the Apple build. The override exists only so the
     website can preview it: a `?rights=deezer` once visited inside the app
     (a test link, a shared URL) must never put the Deezer build back in the App Store
     app, so it is ignored there. */
  var ON = (window.Native && Native.on) ? true : stored ? stored === 'apple' : false;

  var BADGE = '/assets/apple-music-badge.svg';
  var COURTESY = 'Preview provided courtesy of iTunes';   // the Search API terms' own words, (iii)

  /* The badge is Apple's own file from tools.applemediaservices.com, unaltered.
     Apple's guidelines allow one per layout; callers place it on the screen
     that promotes the record, linking to that record. */
  function badge(href, size) {
    var h = size === 's' ? 30 : 40;
    return '<a class="am-badge" href="' + String(href || 'https://music.apple.com/gb/').replace(/"/g, '&quot;') +
      '" target="_blank" rel="noopener" aria-label="Listen on Apple Music"><img src="' + BADGE +
      '" alt="Listen on Apple Music" height="' + h + '" style="height:' + h + 'px;width:auto;display:block"></a>';
  }
  function isApple(u) { return /^https:\/\/(is\d-ssl\.mzstatic\.com|[a-z0-9-]+\.mzstatic\.com)\//.test(String(u || '')); }
  function isDeezerArt(u) { return /dzcdn\.net|cdn-images\.deezer|api\.deezer\.com/.test(String(u || '')); }
  // Covers the app must not show under Rights and resolves to Apple's: Deezer's, and legacy Spotify (i.scdn.co) ratings.
  function isForeignArt(u) { return isDeezerArt(u) || /\bi\.scdn\.co\//.test(String(u || '')); }

  window.Rights = {
    ON: ON, badge: badge, courtesy: COURTESY, isAppleArt: isApple, isDeezerArt: isDeezerArt
  };
  if (!ON) return;
  document.documentElement.classList.add('rights-apple');

  /* No Deezer marks in this build: Deezer supplies nothing here, and a mark
     with nothing behind it is the "Powered by Deezer" that drew the 5.2.3
     question. The credits say where the catalogue now comes from. */
  var css = document.createElement('style');
  css.textContent =
    'img[src*="deezer-mark"],img[src*="deezer-logo"]{display:none!important}' +
    '.am-badge{display:inline-flex;align-items:center;text-decoration:none;flex-shrink:0}' +
    // Apple's badge is its own outline: never inside a second capsule (the album page's link chrome).
    '#detail-spotify.am-badge{border:0;border-radius:0;background:none;box-shadow:none;min-height:0;height:auto;padding:0}' +
    '.am-credit{font-size:11px;opacity:.75}' +
    /* The footer's credit slot is pushed right (.foot-note margin-left:auto)
       for a short Deezer wordmark; this sentence wrapped into the bottom-right
       corner under Privacy · Terms. It gets its own centred line instead. */
    '.site-foot{flex-wrap:wrap;justify-content:center;text-align:center}' +
    '.site-foot .am-credit{margin-left:0;flex-basis:100%;text-align:center}' +
    '.site-foot span:has(+ .am-credit){display:none}' +
    '.fy-am{display:flex;align-items:center;gap:8px;margin-top:8px;font-size:10.5px;line-height:1.25;color:rgba(255,255,255,.78)}' +
    '.am-pill{position:fixed;left:50%;bottom:calc(var(--nav-h,64px) + env(safe-area-inset-bottom,0px) + 18px);transform:translate(-50%,12px);z-index:170;display:flex;align-items:center;gap:8px;padding:6px 12px 6px 6px;border-radius:999px;background:rgba(10,9,12,.92);color:#fff;font-size:11px;text-decoration:none;opacity:0;pointer-events:none;transition:opacity .2s,transform .2s;white-space:nowrap}' +
    '.am-pill.on{opacity:1;transform:translate(-50%,0);pointer-events:auto}' +
    '.am-pill img{height:26px;width:auto;display:block}';
  document.head.appendChild(css);
  function credits() {
    document.querySelectorAll('a.dz-credit[href="https://www.deezer.com"]').forEach(function (a) {
      var s = document.createElement('span');
      s.className = (a.className.replace('dz-credit', '') + ' am-credit').trim();
      s.textContent = 'Catalogue, artwork and previews provided courtesy of iTunes';
      a.replaceWith(s);
    });
    // Cover Fire's answers are names in this build, not sleeves.
    document.querySelectorAll('#blitz-card p, #blitz-modal p').forEach(function (p) {
      p.textContent = p.textContent.replace(/^Ten sleeves/, 'Ten records');
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', credits); else credits();

  var _fetch0 = window.fetch.bind(window);
  /* APPLE'S SEARCH REFUSES AN iPHONE (found on the device, 2026-12-06). With
     an iOS User-Agent (iPhone or iPad, Safari or WKWebView) itunes.apple.com
     answers /search with a 301 to `musics://…`, a link into the Music app.
     fetch cannot follow that scheme, so every search from the phone failed
     as a TypeError in ~200 ms: name resolution, Rate search, topSongs by name
     (lookup is unaffected; a Mac UA or none gets 200). A page cannot change
     its own User-Agent, so in the native app searches go through Capacitor's
     built-in native HTTP plugin (URLSession, our own User-Agent). Same Apple
     API, same device, same per-IP limit and lanes; only the transport. The
     web build, and lookups everywhere, still use fetch. */
  function nativeSearch(url) {
    var C = window.Capacitor;
    return !!(typeof url === 'string' && /^https:\/\/itunes\.apple\.com\/search\?/.test(url) && window.Native && Native.on && Native.has && Native.has('CapacitorHttp') && C && C.nativePromise);
  }
  function _fetch(url, opts) {
    if (!nativeSearch(url)) return _fetch0(url, opts);
    return window.Capacitor.nativePromise('CapacitorHttp', 'request', {
      url: url, method: 'GET', headers: { Accept: 'application/json', 'User-Agent': 'VINALL/1.01' },
      responseType: 'json', connectTimeout: 12000, readTimeout: 12000
    }).then(function (r) {
      var st = +(r && r.status) || 0, d = r && r.data;
      var hd = (r && r.headers) || {};
      return { ok: st >= 200 && st < 300, status: st, headers: { get: function (k) { k = String(k).toLowerCase(); for (var x in hd) if (x.toLowerCase() === k) return hd[x]; return null; } },
        json: function () { return Promise.resolve(typeof d === 'string' ? JSON.parse(d) : d); } };
    }, function (e) { throw new TypeError('native: ' + ((e && e.message) || e)); });
  }
  var COUNTRY = 'gb';

  /* ---- Apple, rate-held ------------------------------------------------ */
  // ponytail: one rolling window per device; if Apple tightens the limit or
  // For You needs more, move lookups to Apple's batch `lookup?id=a,b,c`.
  /* THREE LANES, ONE WINDOW (2026-12-06). Every request used to be "urgent"
     unless its caller said otherwise, and almost none did, so the lane for
     taps was empty in name only: right after launch For You's warm-up and
     the Home sleeves spent the whole 20, and a Preview tap waited 59.7 s for
     the minute to roll over (measured, desktop WebKit, live Apple).
       high   - somebody is waiting on it (a tap: Preview, a track, an album
                page, search). Goes first and may use the whole window.
       normal - visible work nobody tapped for (the default).  At most MAX-4.
       low    - warm-up and prefetch.                          At most MAX-8.
     So background work can never take the last four (normal) or eight (low)
     places in a minute, and a tap always finds room unless taps used it.
     Callers name the lane with fetch's own `priority` field ('high' | 'low'),
     which the shim below reads; legacy booleans: false = low. */
  var WINDOW = 60000, MAX = 20, stamps = [], pauseUntil = 0, refusals = 0;
  /* A REFUSAL (403/429) PAUSES SHORT, THEN LONGER (1.0.2 final). It paused 30 s flat:
     one refusal left every search with no rows for 25-30 s ("in rainbows", live
     benchmark). Measured from one IP on 2026-12-15: 40 calls at 1.2 s spacing never
     refused; back-to-back bursts were refused after 6-29 calls (the allowance is
     per IP and shared, so a phone behind carrier NAT can be refused having sent
     few) and answered again 1.3-5.3 s later. So: Apple's Retry-After when it is
     readable (capped 15 s), else 2, 4, 8, 15 s for refusals in a row; the first
     answer resets it. MAX stays at Apple's documented ~20 a minute. */
  function refused(r) {
    var ra = 0; try { ra = parseFloat(r && r.headers && r.headers.get && r.headers.get('retry-after')) || 0; } catch (e) {}
    if (!(ra > 0) && Date.now() < pauseUntil) return;   // calls refused together are one refusal, not a streak
    refusals++;
    var ms = ra > 0 ? Math.min(ra, 15) * 1000 : Math.min(2000 * Math.pow(2, refusals - 1), 15000);
    pauseUntil = Math.max(pauseUntil, Date.now() + ms);
  }
  // build 6: background keeps fewer places (14 / 10) so a typed search finds room; sleeves now cost one call per 40.
  var RANK = { high: 2, normal: 1, low: 0 }, CAP = { high: MAX, normal: MAX - 6, low: MAX - 10 };
  var slots = [], slotTimer = 0;
  function lane(x) { if (x && typeof x === 'object') x = x.l; return x === 'high' || x === 'low' ? x : x === false ? 'low' : 'normal'; }
  function tagOf(x) { return x && typeof x === 'object' ? x.t || null : null; }
  function deadOf(x) { return x && typeof x === 'object' && typeof x.d === 'function' ? x.d : null; }
  // Places left in this minute for a request queued now (search decides whether Apple's own search is affordable).
  function freeSlots() { var now = Date.now(); while (stamps.length && now - stamps[0] >= WINDOW) stamps.shift(); return Math.max(0, MAX - stamps.length - slots.length); }
  function drainSlots() {
    clearTimeout(slotTimer);
    var now = Date.now(), soonest = Infinity;
    while (stamps.length && now - stamps[0] >= WINDOW) stamps.shift();
    // Highest lane first, oldest first within it; a lane that is at its cap
    // does not block a lower-cap ticket behind it from being considered, but
    // nothing lower ever overtakes a higher ticket that can go.
    /* On-screen sleeves (tag 'art') go first within their lane and newest
       first: what is on screen now beats what was scrolled past. */
    var order = slots.map(function (t, i) { return i; }).sort(function (a, b) {
      var A = slots[a], B = slots[b], fa = A.tag === 'art' ? 1 : 0, fb = B.tag === 'art' ? 1 : 0;
      return (RANK[B.lane] - RANK[A.lane]) || (fb - fa) || (fa ? b - a : a - b);
    });
    var gone = [];
    for (var k = 0; k < order.length; k++) {
      var i = order[k], ticket = slots[i], cap = ticket.lane === 'low' ? lowCap() : ticket.upc && ticket.lane === 'normal' ? MAX - 2 : CAP[ticket.lane];
      // A search the person has typed past: dropped before it spends a place in the minute.
      if (ticket.dead && ticket.dead()) { gone.push(i); if (ticket.reject) ticket.reject(Object.assign(new Error('stale'), { stale: true })); continue; }
      var wait = Math.max(pauseUntil - now, stamps.length >= cap ? WINDOW - (now - stamps[stamps.length - cap]) + 50 : 0);
      if (wait > 0) { soonest = Math.min(soonest, wait); if (ticket.lane === 'high') break; continue; }
      stamps.push(now); gone.push(i); ticket.resolve();
    }
    slots = slots.filter(function (t, i) { return gone.indexOf(i) < 0; });
    if (slots.length && soonest < Infinity) slotTimer = setTimeout(drainSlots, soonest);
  }
  /* While sleeves are waiting on screen, background work (low) gets 8 calls a
     minute instead of 12: the rest is kept for what the person is looking at. */
  var lowCap = function () { return CAP.low; };
  function slot(ticket) {
    return new Promise(function (resolve, reject) { ticket.resolve = resolve; ticket.reject = reject; slots.push(ticket); drainSlots(); });
  }
  // Raise a waiting request (deduplicated by url) when a more urgent caller wants the same answer.
  function raise(ticket, l) { if (RANK[l] > RANK[ticket.lane]) { ticket.lane = l; drainSlots(); } }
  /* Work queued as background can become the thing somebody is waiting for:
     For You's warm-up, queued low from Home, is exactly what the person sees
     the moment they open For You. Rights.raise('fy', 'high') lifts every
     waiting ticket carrying that tag. */
  function raiseTag(tag, l) {
    var moved = false;
    slots.forEach(function (t) { if ((t.tag === tag || (t.tags && t.tags[tag])) && RANK[l] > RANK[t.lane]) { t.lane = l; moved = true; } });
    if (moved) drainSlots();
  }
  /* The other way (1.0.2 final): For You's section switch leaves the old
     section's queued, unsent lookups behind the new one's. Only waiting
     tickets move; nothing already sent is touched, and a later raise lifts
     them again. */
  function lowerTag(tag, l) {
    var moved = false;
    slots.forEach(function (t) { if ((t.tag === tag || (t.tags && t.tags[tag])) && RANK[l] < RANK[t.lane]) { t.lane = l; moved = true; } });
    if (moved) drainSlots();
  }
  var mem = {}, inflight = {}, TTL = 86400000, CK = 'am1:', _st = { sent: 0, hits: 0, wipes: 0, batched: 0, idb: 0 };
  /* ---- THE CACHE (2026-12-06, Zero Latency) ---------------------------
     Apple's answers lived in localStorage for a day, whole. One minute of For
     You wrote 2 MB there (measured), WebKit gives an origin about 5 MB, and
     the same 5 MB holds the crate, so a few sessions in, the app's own writes
     were the ones at risk, and the fallback wiped every Apple answer at once.
     Now:
       - Apple's answers (the http-url keys) go to IndexedDB, behind the same
         in-memory map. Reads stay asynchronous where they already were
         (itunes() returns a promise either way); the two synchronous readers
         (topSongs, cachedArtwork) only ever needed small or optional entries.
       - Small entries (artwork picks, `pick:` matches) stay in localStorage.
       - Fields no reader uses (prices, 30/60 px art, censored names...) are
         not stored: about 40% of every answer.
       - A tracklist (album lookup with songs) keeps a week: an album's songs
         and preview urls do not change by the day. Everything else a day,
         as before. Expired entries are swept once a launch, when idle.
       - Old localStorage entries move across once, then leave localStorage.
     This is public catalogue data, not account data (no owner stamp; the
     keep-list in claimLocalState already treated it so). */
  var _rlog = [];   // last Apple fetches (Lab readout): kind, ids, status or error, ms
  function rlog(u, t0, res) { try { var up = /[?&]upc=/.test(u); _rlog.push((u.indexOf('/search') > 0 ? 's' + ((u.match(/entity=([a-z])/i) || ['', ''])[1]) : up ? 'u' : 'l') + (u.match(/(?:id|upc)=([^&]*)/) || ['', ''])[1].split('%2C').length + ' ' + res + ' ' + Math.round(Date.now() - t0)); if (_rlog.length > 20) _rlog.shift(); } catch (e) {} }
  var DROP = { artworkUrl30: 1, artworkUrl60: 1, collectionCensoredName: 1, trackCensoredName: 1, collectionPrice: 1, trackPrice: 1,
    collectionHdPrice: 1, trackHdPrice: 1, trackRentalPrice: 1, trackHdRentalPrice: 1, currency: 1, country: 1, amgArtistId: 1, isStreamable: 1, artistViewUrl: 1 };
  function trim(d) {
    if (!d || !Array.isArray(d.results)) return d;
    return { resultCount: d.resultCount, results: d.results.map(function (r) {
      var o = {}; for (var k in r) if (!DROP[k]) o[k] = r[k]; return o;
    }) };
  }
  /* Tracklists a week. A name resolved to an Apple id (artist search, album
     pick) a month: which record "Back to Black" by Amy Winehouse is does not
     change, and those are searches, the one call that cannot be batched. */
  function ttlFor(k) {
    if (/\/lookup\?/.test(k) && /entity=song/.test(k) && /limit=200/.test(k)) return 7 * TTL;
    if (/\/lookup\?/.test(k) && /entity=song/.test(k) && /limit=100/.test(k)) return 3 * TTL;   // an artist's popular songs
    if (/^art2:/.test(k)) return 30 * TTL;   // a matched sleeve url is as stable as the pick: behind it
    if (/^pick:/.test(k) || (/\/search\?/.test(k) && /entity=musicArtist/.test(k) && /attribute=artistTerm/.test(k))) return 30 * TTL;
    return TTL;
  }
  var big = function (k) { return /^https:\/\//.test(k); };
  var db = null, dbP = null;
  function idb() {
    if (dbP) return dbP;
    dbP = new Promise(function (res) {
      /* Never wait on storage longer than a lookup would take: an open that
         neither succeeds nor fails (seen in WebKit after a delete) is a miss. */
      var tmo = setTimeout(function () { _st.idbSlow = (_st.idbSlow || 0) + 1; res(null); }, 1500);
      var done = function (v) { clearTimeout(tmo); res(v); };
      try {
        var rq = indexedDB.open('vinall-apple', 1);
        rq.onupgradeneeded = function () { rq.result.createObjectStore('c'); };
        rq.onsuccess = function () { db = rq.result; done(db); };
        rq.onerror = rq.onblocked = function () { done(null); };
      } catch (e) { done(null); }
    });
    return dbP;
  }
  function idbGet(k) {
    return idb().then(function (d) {
      if (!d) return null;
      return new Promise(function (res0) {
        var tmo = setTimeout(function () { res0(null); }, 800), res = function (v) { clearTimeout(tmo); res0(v); };
        try { var rq = d.transaction('c', 'readonly').objectStore('c').get(k); rq.onsuccess = function () { res(rq.result || null); }; rq.onerror = function () { res(null); }; }
        catch (e) { res(null); }
      });
    });
  }
  function idbPut(k, o) {
    idb().then(function (d) { if (d) try { d.transaction('c', 'readwrite').objectStore('c').put(o, k); } catch (e) {} });
  }
  /* A FOUND SLEEVE STAYS FOUND (1.0.2 artwork). art2 entries kept 30 days, and a
     library is resolved in one sitting, so every sleeve would have expired on the
     same day and the whole library re-resolved at 20 Apple calls a minute (blank
     grids for minutes). An Apple artwork url does not move: art2 is read past its date. */
  function live(k, o) { return !!o && (o.x > Date.now() || k.lastIndexOf('art2:', 0) === 0); }
  function cacheGet(k) {
    var h = mem[k]; if (live(k, h)) return h.d;
    try { var o = JSON.parse(localStorage.getItem(CK + k)); if (live(k, o)) { mem[k] = o; return o.d; } } catch (e) {}
    return null;
  }
  // The asynchronous half: memory and localStorage first, then IndexedDB.
  function cacheGetP(k) {
    var h = cacheGet(k); if (h || !big(k)) return Promise.resolve(h);
    return idbGet(k).then(function (o) { if (o && o.x > Date.now()) { mem[k] = o; _st.idb++; return o.d; } return null; });
  }
  /* ARTIST IDS ARE FREE (1.0.2 perf). Every collection Apple returns names its
     artist's id. For You's seeds are the crate's own artists, and it used to
     resolve each by a separate artist SEARCH at launch (unbatchable, 7-8 of the
     minute's 20, measured), right as the barcode lookups that had just named the
     same artists were waiting for room. A solo artist name seen on a collection
     or track answers resolveArtist without a search; joint credits are skipped
     (Apple files them under the first artist). */
  var artistIds = Object.create(null), firstPassDone, firstPass = new Promise(function (r) { firstPassDone = r; setTimeout(r, 8000); });
  function learnArtists(d) {
    try { ((d && d.results) || []).forEach(function (r) {
      var n = r.wrapperType === 'artist' ? null : r.artistName, id = r.artistId;
      if (!n || !id || /[&,]| (x|feat\.?|ft\.?|with|and) /i.test(n)) return;
      var k = mk(n); if (k && !artistIds[k]) artistIds[k] = String(id);
    }); } catch (e) {}
  }
  function cacheSet(k, d, ttl) {
    if (big(k)) learnArtists(d);
    var o = { d: big(k) ? trim(d) : d, x: Date.now() + (ttl || ttlFor(k)) }; mem[k] = o;
    if (big(k)) { idbPut(k, o); return; }
    try { localStorage.setItem(CK + k, JSON.stringify(o)); } catch (e) {
      /* Storage full. This used to delete EVERY Apple answer, sleeves
         included, so a whole library re-resolved against 20 calls a minute.
         Expired entries and misses go first, then everything but the
         resolved sleeves (art2:/pick:); then one retry. */
      _st.wipes++;
      try {
        var now = Date.now();
        Object.keys(localStorage).forEach(function (x) {
          if (x.indexOf(CK) !== 0) return;
          var keep = /^(art2|pick):/.test(x.slice(CK.length));
          if (!keep) { localStorage.removeItem(x); return; }
          try { var v = JSON.parse(localStorage.getItem(x)); if (!v || !(v.x > now)) localStorage.removeItem(x); } catch (e3) { localStorage.removeItem(x); }
        });
        localStorage.setItem(CK + k, JSON.stringify(o));
      } catch (e2) {}
    }
  }
  // Once a launch, when idle: old localStorage answers move to IndexedDB, expired entries go.
  setTimeout(function () {
    (window.requestIdleCallback || setTimeout)(function () {
      idb().then(function (d) {
        if (!d) return;
        try {
          var now = Date.now(), move = [];
          for (var i = 0; i < localStorage.length; i++) { var key = localStorage.key(i); if (key && key.indexOf(CK + 'https://') === 0) move.push(key); }
          move.forEach(function (key) {
            try { var o = JSON.parse(localStorage.getItem(key)); if (o && o.x > now) idbPut(key.slice(CK.length), { d: trim(o.d), x: o.x }); } catch (e) {}
            localStorage.removeItem(key);
          });
          var cur = d.transaction('c', 'readwrite').objectStore('c').openCursor();
          cur.onsuccess = function () { var c = cur.result; if (!c) return; if (!c.value || !(c.value.x > now)) c.delete(); c.continue(); };
        } catch (e) {}
      });
    }, { timeout: 4000 });
  }, 6000);
  /* ---- BATCHED LOOKUPS (2026-12-06, Zero Latency) ----------------------
     Apple's lookup takes several ids at once (`lookup?id=a,b,c&entity=song`)
     and answers each id's wrapper followed by its own children, with `limit`
     applied PER ID (checked live: six albums' full tracklists in one call;
     Taylor Swift's 199 albums inside a four-artist call). One window slot
     therefore buys up to BMAX[entity] answers instead of one: For You's
     tracklists, discographies and artists' top songs were one call each,
     which at 20 a minute is where the minute-long waits came from.
     - Only single-id lookups with entity song|album and nothing else in the
       query join; everything else (search, plain lookups) is unchanged.
     - Each id's answer is cut back out and cached under ITS OWN single-id url,
       byte-for-byte the shape a single lookup returns, so every reader and
       every cached entry stays valid.
     - Ids queue for a moment (high lane: one frame; others 60 ms) and while
       they wait for a slot, so a burst becomes one call. The group's ticket
       takes the most urgent lane and every tag of its members.
     - Apple sometimes answers a batch with the wrappers only (reproduced:
       one four-artist call came back with 4 results). An id whose segment has
       its wrapper but no children is asked again ON ITS OWN, so a batch can
       never return less than single lookups would. */
  var BMAX = { song: 10, album: 6 }, groups = {};
  function bmax(params) { return params.entity === 'song' && params.limit === '100' ? 3 : BMAX[params.entity]; }   // artists' song lists: slow to build, three a call
  function batchable(kind, params) {
    if (kind !== 'lookup' || !/^\d+$/.test(String(params.id || '')) || !BMAX[params.entity]) return false;
    for (var k in params) if (k !== 'id' && k !== 'entity' && k !== 'limit' && k !== 'country') return false;
    return true;
  }
  function single(params) { return 'https://itunes.apple.com/lookup?' + new URLSearchParams(params).toString(); }
  function viaBatch(url, params, l, tag) {
    var gk = params.entity + '|' + (params.limit || '');
    var g = groups[gk];
    /* GATHERING: a group leaves once nobody has joined it for 30 ms, and at
       the latest 120 ms (high) / 250 ms (others) after it opened. A fixed
       16 ms window looked fine on the desktop, but on the phone the requests
       arrive staggered (each one reads IndexedDB first) and For You's
       prefetch of five albums went out as five calls of one (diag-7 log). */
    if (!g || g.sent) {
      g = groups[gk] = { ids: [], cbs: {}, params: params, sent: false, t0: Date.now(), ticket: { lane: l, tag: tag, tags: {} } };
    }
    var go = function () { if (g.queued) return; g.queued = true; clearTimeout(g.timer); slot(g.ticket).then(function () { fire(gk, g); }); };
    if (!g.queued) {
      clearTimeout(g.timer);
      var cap = (g.ticket.lane === 'high' || l === 'high' ? 120 : 250) - (Date.now() - g.t0);
      g.timer = setTimeout(go, Math.max(0, Math.min(30, cap)));
    }
    if (tag) g.ticket.tags[tag] = 1;
    if (RANK[l] > RANK[g.ticket.lane]) { g.ticket.lane = l; if (g.queued) drainSlots(); }
    var p = new Promise(function (res, rej) {
      var id = String(params.id);
      if (g.ids.indexOf(id) < 0) g.ids.push(id);
      (g.cbs[id] = g.cbs[id] || []).push({ res: res, rej: rej, url: url });
    });
    p.ticket = g.ticket;
    return p;
  }
  function fire(gk, g, again) {
    g.sent = true;
    if (groups[gk] === g) delete groups[gk];
    // More ids than one call takes: the rest start a new group at the head of the queue.
    var now = g.ids.slice(0, bmax(g.params)), rest = g.ids.slice(now.length);
    if (rest.length) {
      var ng = { ids: rest, cbs: {}, params: g.params, sent: false, queued: true, ticket: { lane: g.ticket.lane, tag: g.ticket.tag, tags: g.ticket.tags } };
      rest.forEach(function (id) { ng.cbs[id] = g.cbs[id]; delete g.cbs[id]; });
      slot(ng.ticket).then(function () { fire(gk + '#' + Math.random(), ng); });
    }
    var bparams = Object.assign({}, g.params, { id: now.join(',') });
    var burl = single(bparams);
    _st.sent++; _st.batched += now.length;
    var ctrl = new AbortController(), to = setTimeout(function () { ctrl.abort(); }, 12000);
    var bt0 = Date.now();
    _fetch(burl, { signal: ctrl.signal }).finally(function () { clearTimeout(to); }).then(function (r) {
      rlog(burl, bt0, r.status);
      if (r.status === 403 || r.status === 429) refused(r); else if (r.ok) refusals = 0;
      if (!r.ok) { var e = new Error('apple ' + r.status); e.status = r.status; throw e; }
      return r.json();
    }).then(function (j) {
      var seg = split(j, now, g.params.entity);
      /* The wrappers-only answer is the whole batch at once. When any id came
         back with children the batch is sound, and an id with only its wrapper
         really has nothing (checked: albums with no songs in this storefront
         answer the same alone), so it is not asked again. */
      var sound = now.some(function (id) { return seg[id] && seg[id].length > 1; });
      now.forEach(function (id) {
        var cbs = g.cbs[id] || [], s = seg[id];
        cbs.forEach(function (cb) { delete inflight[cb.url]; });
        if (s && (s.length > 1 || sound)) {
          var one = { resultCount: s.length, results: s };
          /* Wrapper only, beside ids that had children: what a single lookup
             answers too (albums with no songs in this storefront still report
             a trackCount, so that cannot tell). Held an hour, not a week, in
             case a batch was ever cut short; an artist's, not at all. */
          var thin = s.length === 1, ttl = thin ? 3600000 : 0;
          var done = {}; if (!(thin && s[0].wrapperType === 'artist')) cbs.forEach(function (cb) { if (!done[cb.url]) { done[cb.url] = 1; cacheSet(cb.url, one, ttl); } });
          cbs.forEach(function (cb) { cb.res(one); });
        } else if (!s && sound) {
          // Not in the answer at all, beside ids that were: Apple has no such id here.
          cbs.forEach(function (cb) { cb.res({ resultCount: 0, results: [] }); });
        } else retryAlone(id, g, cbs);
      });
    }, function (err) {
      rlog(burl, bt0, 'E:' + String(err && (err.name || err.message) || err).slice(0, 18));
      /* A refused call (Apple's 403 carries no CORS header, so it surfaces as a
         network error) must not turn into one call per id straight away: the
         batch goes once more, as a batch, after a pause; then each id alone. */
      if (!again) {
        pauseUntil = Math.max(pauseUntil, Date.now() + 3000);
        var rg = { ids: now, cbs: {}, params: g.params, sent: false, queued: true, ticket: { lane: g.ticket.lane, tag: g.ticket.tag, tags: g.ticket.tags } };
        now.forEach(function (id) { rg.cbs[id] = g.cbs[id]; });
        slot(rg.ticket).then(function () { fire(gk + '#r', rg, true); });
        return;
      }
      now.forEach(function (id) { var cbs = g.cbs[id] || []; cbs.forEach(function (cb) { delete inflight[cb.url]; }); retryAlone(id, g, cbs); });
    });
  }
  function retryAlone(id, g, cbs) {
    if (!cbs.length) return;
    var prm = Object.assign({}, g.params, { id: id });
    var lane0 = g.ticket.lane;
    itunes('lookup', prm, { l: lane0, t: g.ticket.tag }, true).then(function (j) { cbs.forEach(function (cb) { cb.res(j); }); },
      function (e) { cbs.forEach(function (cb) { cb.rej(e); }); });
  }
  // Apple answers id by id: the wrapper of a requested id opens its segment.
  function split(j, ids, entity) {
    var out = {}, cur = null, want = {};
    ids.forEach(function (id) { want[id] = 1; });
    ((j && j.results) || []).forEach(function (r) {
      var wid = entity === 'song' && r.wrapperType === 'collection' ? String(r.collectionId)
        : r.wrapperType === 'artist' ? String(r.artistId)
        : (entity === 'album' || entity === 'song') && r.wrapperType === 'collection' && want[String(r.collectionId)] ? String(r.collectionId) : null;
      if (wid && want[wid] && !out[wid]) { cur = wid; out[cur] = [r]; return; }
      if (cur) out[cur].push(r);
    });
    return out;
  }
  function itunes(kind, params, priority, alone) {
    params.country = COUNTRY;
    var url = 'https://itunes.apple.com/' + kind + '?' + new URLSearchParams(params).toString();
    var hit = cacheGet(url); if (hit) { _st.hits++; return Promise.resolve(hit); }
    var l = lane(priority), tag = tagOf(priority);
    if (inflight[url]) {
      var it0 = inflight[url].ticket;
      if (tag && !it0.tag) it0.tag = tag;
      if (!it0.tags) it0.dead = deadOf(priority);   // the newest caller decides (never a batch's shared ticket: its members must all be answered)
      raise(it0, l); return inflight[url];
    }
    /* Not in memory: IndexedDB before the network. The holder stands in for
       the ticket meanwhile, so a raise while reading still reaches the slot. */
    if (alone === undefined || alone === true) {
      var hold = { lane: l, tag: tag, dead: deadOf(priority) };
      var ip = cacheGetP(url).then(function (d) {
        if (inflight[url] === ip) delete inflight[url];
        if (d) { _st.hits++; return d; }
        return itunes(kind, params, { l: hold.lane, t: hold.tag, d: hold.dead }, alone ? 'net' : 'netb');
      });
      ip.ticket = hold; inflight[url] = ip;
      return ip;
    }
    if (alone === 'netb' && batchable(kind, params)) { var bp = viaBatch(url, params, l, tag); inflight[url] = bp; return bp; }
    /* A barcode lookup holding an on-screen sleeve fills up to forty in one call: it may use the
       taps' reserve down to the last two places (1.0.2 perf; measured: on-screen
       sleeves sat blank for a minute while six reserved places went unused). */
    var ticket = { lane: l, tag: tag, dead: deadOf(priority), upc: kind === 'lookup' && !!params.upc && !!(priority && priority.v) };
    var p = (function attempt(n) {
      return slot(ticket).then(function () {
        var ctrl = new AbortController(), to = setTimeout(function () { ctrl.abort(); }, 12000);
        _st.sent++; var st0 = Date.now();
        return _fetch(url, { signal: ctrl.signal }).finally(function () { clearTimeout(to); }).then(function (r) { rlog(url, st0, r.status); return r; }, function (e) { rlog(url, st0, 'E:' + String(e && (e.name || e.message) || e).slice(0, 18)); throw e; });
      }).then(function (r) {
        // Apple answers an exceeded limit with 403 (sometimes 429).
        if (r.status === 403 || r.status === 429) { refused(r); if (n < 2) return attempt(n + 1); }
        else if (r.ok) refusals = 0;
        if (r.status >= 500 && n < 2) return new Promise(function (ok) { setTimeout(ok, 800 * (n + 1)); }).then(function () { return attempt(n + 1); });
        if (!r.ok) { var e = new Error('apple ' + r.status); e.status = r.status; throw e; }
        return r.json();
      }, function (err) {
        if (err && err.stale) throw err;
        if (n < 2) return new Promise(function (ok) { setTimeout(ok, 600 * (n + 1)); }).then(function () { return attempt(n + 1); });
        throw err;
      });
    })(0).then(function (j) { delete inflight[url]; if (j && j.resultCount) cacheSet(url, j); return j; },
               function (e) { delete inflight[url]; throw e; });
    p.ticket = ticket; inflight[url] = p;
    return p;
  }

  /* ---- matching (same discipline as api/catalogue.js pickAlbum) -------- */
  function loose(s) {
    return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
      .toLowerCase().replace(/\([^)]*\)|\[[^\]]*\]/g, '').replace(/ - (single|ep)$/i, '')
      .replace(/[^a-z0-9]+/g, '');
  }
  /* MATCH KEY (1.0.1 build 5): for comparing names only, never for cache
     keys (loose() keys stay, so nothing already resolved re-resolves).
     Folds what loose() lost: & = and, $ = s, " - Remastered 2011"-style dash
     suffixes, Vol./Pt. spellings. Empty means "cannot compare". */
  var DASH_ED = / - ([^-]*\b(remaster(ed)?|deluxe|edition|version|anniversary|expanded|bonus|live|mono|stereo|single|ep)\b[^-]*)$/i;
  function mk(s) {
    var x = String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    x = x.replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').replace(DASH_ED, '').replace(/&/g, ' and ').replace(/\$/g, 's')
      .replace(/\bvol(ume)?\.?\s*/g, 'vol ').replace(/\b(pt|part)\.?\s*/g, 'pt ');
    return x.replace(/[^a-z0-9]+/g, '');
  }
  // What to type into Apple's search: the title without edition noise.
  function termOf(artist, name) {
    var n = String(name || '').replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').replace(DASH_ED, '').replace(/\s+/g, ' ').trim() || String(name || '');
    var a = String(artist || '').split(/\s*,\s*|\s+(?:feat\.?|ft\.?|featuring)\s+/i)[0];
    return ((a ? a + ' ' : '') + n).trim();
  }
  var BAD = /\b(karaoke|tribute|made popular|originally performed|in the style of|backing track|parody|8-bit|lullaby renditions?)\b/i;
  function amId(id) { var m = /^am(\d+)$/.exec(String(id || '')); return m ? m[1] : null; }

  /* Apple names singles and EPs in the title ("Moon River - Single"). That
     suffix is the evidence; the track count settles the rest on the Official
     Charts Company's lines (single <=3, EP 4-6, album 7+), as _artists.js does. */
  function kindOf(c) {
    var n = c.collectionName || '';
    if (/ - Single$/i.test(n)) return 'single';
    if (/ - EP$/i.test(n)) return 'ep';
    var t = c.trackCount || 0;
    return t && t <= 3 ? 'single' : t && t <= 6 ? 'ep' : 'album';
  }
  function cleanName(n) { return String(n || '').replace(/ - (Single|EP)$/i, ''); }
  function art(u, px) { return u ? String(u).replace(/\/\d+x\d+bb\.(jpg|png)$/, '/' + px + 'x' + px + 'bb.jpg') : null; }
  function images(u) {
    if (!u) return [];
    return [{ url: art(u, 1000), width: 1000, height: 1000 }, { url: art(u, 600), width: 600, height: 600 }, { url: art(u, 300), width: 300, height: 300 }];
  }
  function albumLite(c) {
    var k = kindOf(c);
    return {
      id: 'am' + c.collectionId, name: cleanName(c.collectionName),
      album_type: k === 'single' ? 'single' : (c.collectionType === 'Compilation' ? 'compilation' : 'album'),
      kind: k, kind_confident: true, total_tracks: c.trackCount || 0, fans: 0,
      release_date: String(c.releaseDate || '').slice(0, 10), images: images(c.artworkUrl100),
      artists: [{ id: 'am' + c.artistId, name: c.artistName }],
      external_urls: { spotify: c.collectionViewUrl || '' }, link: c.collectionViewUrl || '',
      uri: 'apple:album:' + c.collectionId, source: 'apple',
      genres: c.primaryGenreName ? [c.primaryGenreName] : [], label: String(c.copyright || '').replace(/^[℗©]\s*\d*\s*/, '')
    };
  }
  function trackItem(t, i) {
    note(t.previewUrl, t.trackViewUrl);
    return {
      id: 'am' + t.trackId, name: t.trackName, duration_ms: t.trackTimeMillis || 0,
      track_number: t.trackNumber || (i + 1), disc_number: t.discNumber || 1,
      preview_url: t.previewUrl || null,
      artists: [{ id: 'am' + t.artistId, name: t.artistName }],
      uri: 'apple:track:' + t.trackId, link: t.trackViewUrl || '', source: 'apple'
    };
  }

  /* APPLE'S ALBUM INDEX IS WEAK ON MIXED TEXT. Measured: "frank ocean blonde"
     as an album search returns seven singles and no Blonde, while the same
     words as a SONG search return Blonde's tracks first. So albums are
     gathered from both: the collections the matching songs belong to (in the
     order they first appear), then whatever the album index adds. */
  /* SEARCH RANKING (assets/search-rank.js). Apple gives no popularity number,
     so its own order stands in for one, plus one real signal already on the
     device: the artist's place on Apple's UK most-played chart (For You's
     cached copy, fy_chart_am1; never fetched for this). Returns the wrapped
     objects (`a`) in ranked order. */
  function chartBoost() {
    var pos = {};
    try {
      var c = JSON.parse(localStorage.getItem('fy_chart_am1') || 'null');
      ((c && c.a) || []).forEach(function (x, i) { var k = loose(x && x.name); if (k && pos[k] == null) pos[k] = 1 - i / 50; });
    } catch (e) {}
    return function (it) { return pos[loose(it.artist)] || 0; };
  }
  function searchRank(list, term, kind, complete) {
    if (!window.SearchRank) return list.map(function (x) { return x.a; });
    return window.SearchRank.rank(list, term, { kind: kind, boost: chartBoost(), complete: complete, albumTier: kind === 'song' }).map(function (x) { return x.a; });
  }
  /* ARTIST COMPLETION (search-rank.js completion/needsExpansion). The song
     search also asks for artists (entity=musicArtist,song: the same request,
     the same 50 songs, plus up to a few artist answers, measured). Apple's
     artist index completes a partial name its song index cannot ("radioh",
     "frank oc"); when the answer lacks what that artist completion points at,
     ONE lookup adds the artist's own best-known records: popular songs
     (song|100, batched x3, kept 3 days) or discography (album|200, batched
     x6, shared with artist pages). It waits at most EXPAND_MS; a slow lookup
     still lands in the cache for the next keystroke. */
  var EXPAND_MS = 2500;   // an artist's 100 popular songs measured 0.3-1.3 s live (desktop WebKit)
  function artistsOf(res) {
    return (res || []).filter(function (r) { return r.wrapperType === 'artist' && /^\d+$/.test(String(r.artistId || '')); })
      .map(function (r) { return { id: String(r.artistId), name: r.artistName }; });
  }
  function expansion(term, artists, have, entity, pr) {
    var c = window.SearchRank && SearchRank.completion(term, artists), none = []; none.c = c;
    if (!c || !SearchRank.needsExpansion(c, have)) return Promise.resolve(none);
    _st.expand = (_st.expand || 0) + 1;
    var look = itunes('lookup', entity === 'song' ? { id: c.id, entity: 'song', limit: '100' } : { id: c.id, entity: 'album', limit: '200' }, pr)
      .then(function (j) {
        return ((j && j.results) || []).filter(function (r) {
          return String(r.artistId) === c.id && (entity === 'song' ? r.wrapperType === 'track' && r.kind === 'song' && r.trackId : r.wrapperType === 'collection');
        });
      }, function () { return []; });
    return Promise.race([look, new Promise(function (ok) { setTimeout(function () { ok([]); }, EXPAND_MS); })])
      .then(function (x) { x = x.slice(); x.c = c; return x; });
  }
  // The artist's own order is best-known first: the same steep curve the ranker gives a provider's order.
  function prior(j) { return 0.6 / (1 + j / 4); }
  /* SEARCH SUGGESTIONS (1.0.1 build 6; api/_suggest.js). Apple's Search API
     matches whole words only, misses some releases its lookup has, gives no
     popularity and allows ~20 calls a minute here. Build 5 spent up to eight
     of those on one album query, so a few quick queries emptied the minute and
     the next search waited for it to roll over (the "unresponsive" search).
     Now our server does candidate retrieval and ranking: Apple's own charts
     (Apple ids + sleeves: no Apple call at all) and Deezer's popularity-ranked
     NAMES and BARCODES (text only: nothing from Deezer is shown). The barcodes
     become Apple records through ONE batched `lookup?upc=` call. Apple's own
     search runs beside it only when the minute can afford it. */
  var hintMem = {}, HINT_MS = 2500;
  function hints(term, type) {
    var k = type + '|' + term.toLowerCase();
    if (hintMem[k]) return hintMem[k];
    var u = ((window.Native && Native.api) || '') + '/api/catalogue?path=hints&v=2&type=' + type + '&q=' + encodeURIComponent(term);
    var ctl = typeof AbortController === 'function' ? new AbortController() : null;
    var t = ctl && setTimeout(function () { ctl.abort(); }, HINT_MS);
    // null = the route failed (Apple's own search answers alone); [] = it answered with nothing.
    hintMem[k] = _fetch0(u, ctl ? { signal: ctl.signal } : {}).then(function (r) { clearTimeout(t); return r.ok ? r.json() : null; })
      .then(function (j) { return j && Array.isArray(j.items) ? j.items.filter(function (h) { return h && h.name && h.artist; }) : null; },
            function () { clearTimeout(t); return null; })
      .then(function (v) { if (v === null) delete hintMem[k]; return v; });
    return hintMem[k];
  }
  // The server's popularity (Deezer track-rank scale, chart #1 = 1,000,000) as the ranker's prior; its order breaks ties.
  function popPrior(pop, j) { return Math.max(0.05, Math.min(1, (+pop || 0) / 1000000)) * (1 - j * 0.01); }
  function numId(am) { var m = /^am(\d+)$/.exec(String(am || '')); return m ? +m[1] : 0; }
  // A chart entry already is Apple's record: shaped as a lookup answer, no call needed.
  function chartAlbum(h) {
    return { wrapperType: 'collection', collectionType: 'Album', collectionId: numId(h.am), collectionName: h.name,
      artistId: numId(h.artistAm) || undefined, artistName: h.artist, artworkUrl100: h.art, releaseDate: h.date || '' };
  }
  function chartTrack(h, p) {
    return { wrapperType: 'track', kind: 'song', trackId: numId(h.am), trackName: h.name, artistId: numId(h.artistAm) || undefined,
      artistName: h.artist, collectionId: numId(h.albumAm) || undefined, collectionName: h.album || '', artworkUrl100: h.art, _prior: p };
  }
  /* Barcodes to Apple records in one call. A batch answer does not say which
     barcode each record came from (one barcode can return several editions),
     so records are matched back by folded title + artist, never by position. */
  function byBarcode(want, song, pr) {
    var codes = [];
    /* Songs: the first barcode of each suggestion only (1.0.2 final). Every barcode returns
       every track of that edition; measured cold at Apple, one per suggestion resolved the same
       songs in 7/7 queries in about half the time ("blinding lig" 5.8 s -> 3.0 s). */
    want.forEach(function (w) { (w.h.upcs || []).slice(0, song ? 1 : 3).forEach(function (u) { if (/^\d{8,14}$/.test(u) && codes.indexOf(u) < 0) codes.push(u); }); });
    if (!codes.length) return Promise.resolve([]);
    var params = song ? { upc: codes.slice(0, 30).join(','), entity: 'song', limit: '200' } : { upc: codes.slice(0, 40).join(',') };
    return itunes('lookup', params, pr).then(function (j) {
      var rs = (j && j.results) || [];
      return want.map(function (w) {
        var t = mk(w.h.name), a = mk(String(w.h.artist).split(/\s*,\s*/)[0]);
        if (!t) return null;
        var same = function (x, y) { return !!x && !!y && (x === y || x.indexOf(y) >= 0 || y.indexOf(x) >= 0); };
        if (song) {
          var tr = rs.filter(function (r) { return r.wrapperType === 'track' && r.kind === 'song' && r.trackId && mk(r.trackName) === t && same(mk(r.artistName), a); })[0];
          return tr ? Object.assign({}, tr, { _prior: w.p }) : null;
        }
        var cs = rs.filter(function (r) { return r.wrapperType === 'collection' && (mk(r.collectionName) === t || mk(r.collectionName).indexOf(t) === 0 || t.indexOf(mk(r.collectionName)) === 0); });
        var c = cs.filter(function (r) { return same(mk(r.artistName), a); })[0] || (cs.length === 1 ? cs[0] : null);
        return c ? { c: c, p: w.p } : null;
      }).filter(Boolean);
    }, function () { return []; });
  }
  // -> { direct: records with no call, more: Promise of the barcode-resolved rest }
  function hintRecords(hs, song, pr) {
    var direct = [], want = [];
    hs.forEach(function (h, j) {
      var p = popPrior(h.pop, j);
      if (numId(h.am)) direct.push(song ? chartTrack(h, p) : { c: chartAlbum(h), p: p });
      else if (h.upcs && h.upcs.length) want.push({ h: h, p: p });
    });
    return { direct: direct, more: byBarcode(want, song, pr) };
  }
  // title|lead artist (match keys) -> the suggestion's popularity prior
  function hintKeys(hs) { var k = {}; hs.forEach(function (h, j) { var key = mk(h.name) + '|' + mk(String(h.artist).split(/\s*,\s*/)[0]); if (k[key] == null) k[key] = popPrior(h.pop, j); if (!j) k._top = key; }); return k; }
  function partial(type, term, o) {
    try { if (Rights.onSearch) { o.partial = true; Rights.onSearch(term, type, o); } } catch (e) {}
  }
  function wait(ms, v) { return new Promise(function (ok) { setTimeout(function () { ok(v); }, ms); }); }
  var APPLE_GRACE = 900;   // after the suggestions are in, Apple's own answer gets this long to join the first full list
  function albumSearch(term, pr) {
    return Promise.all([
      itunes('search', { media: 'music', entity: 'musicArtist,song', limit: '50', term: term }, pr).catch(function () { return null; }),
      itunes('search', { media: 'music', entity: 'album', limit: '25', term: term }, pr).catch(function () { return null; })
    ]).then(function (both) {
      if (!both[0] && !both[1]) throw new Error('apple search failed');
      var seen = {}, out = [];
      ((both[0] && both[0].results) || []).forEach(function (t) {
        if (t.wrapperType === 'artist' || !t.collectionId || seen[t.collectionId]) return;
        seen[t.collectionId] = 1;
        out.push({ wrapperType: 'collection', collectionId: t.collectionId, collectionName: t.collectionName,
          artistId: t.artistId, artistName: t.collectionArtistName || t.artistName, artworkUrl100: t.artworkUrl100,
          trackCount: t.trackCount, releaseDate: t.releaseDate, collectionViewUrl: String(t.collectionViewUrl || '').replace(/[?&]i=\d+/, ''),
          primaryGenreName: t.primaryGenreName, collectionType: t.collectionArtistName === 'Various Artists' ? 'Compilation' : 'Album' });
      });
      ((both[1] && both[1].results) || []).forEach(function (c) { if (!seen[c.collectionId]) { seen[c.collectionId] = 1; out.push(c); } });
      out.artists = artistsOf(both[0] && both[0].results);
      return out;
    });
  }
  function bestAlbum(rs, name, artist) {
      var wa = mk(name), war = mk(artist), best = null, bs = 0;
      if (!wa) return { c: null, score: 0 };                 // a title that folds to nothing matches nothing
      rs.forEach(function (r) {
        if (BAD.test(r.collectionName || '') || BAD.test(r.artistName || '')) return;
        var t = mk(r.collectionName), a = mk(r.artistName), s = 0;
        if (!t) return;
        if (t === wa) s += 5; else if (t.indexOf(wa) === 0 || wa.indexOf(t) === 0) s += 3; else return;
        if (!war) s += 1; else if (a === war) s += 3; else if (a.indexOf(war) >= 0 || war.indexOf(a) >= 0) s += 2; else return;
        if (kindOf(r) === 'album') s += 1;                     // the album over its title-track single
        if (!/deluxe|edition|remaster|anniversary|expanded/i.test(r.collectionName || '')) s += 0.5;
        if (s > bs) { bs = s; best = r; }
      });
      return { c: best, score: bs };
  }
  function pickAlbum(name, artist, priority) {
    var key = 'pick:' + loose(artist) + '|' + loose(name);
    // Old versions cached null after partial failures. A miss is not a permanent fact.
    var known = cacheGet(key); if (known && known.c) return Promise.resolve(known.c);
    if (!loose(name)) return Promise.resolve(null);
    /* A MISS IS REMEMBERED, briefly. Apple answered (no error) and nothing
       matched: asking again every few seconds while the tile is on screen
       spent the minute that other sleeves needed. 1 day, then it tries again. */
    if (cacheGet('miss:' + key.slice(5))) return Promise.resolve(null);
    var term = termOf(artist, name), songError = null, answered = 0;
    /* THE ARTIST'S DISCOGRAPHY FIRST (2026-12-06). A crate rated on the website
       holds several records per artist, each known only by name; one search
       each was most of the phone's twenty a minute. The artist is resolved
       once (search, kept 30 days, shared with For You's seeds) and their
       discography is one BATCHED lookup (shared with artist-albums), and every
       record of theirs is matched against it. Only an exact title + artist
       (the same score 8 the song search needs) counts; anything else, and
       compound names the artist search cannot resolve, go the old way. */
    var viaArtist = artist && !/\b(feat|ft|featuring)\b\.?/i.test(artist)
      ? resolveArtist(null, artist, priority).then(function (aid) {
          if (!aid) return null;
          return itunes('lookup', { id: aid, entity: 'album', limit: '200' }, priority).then(function (j) {
            var b = bestAlbum(((j && j.results) || []).filter(function (r) { return r.wrapperType === 'collection'; }), name, artist);
            return b.c && b.score >= 8 ? b.c : null;
          });
        }).catch(function () { return null; })
      : Promise.resolve(null);
    return viaArtist.then(function (hit) { if (hit) { cacheSet(key, { c: hit }); return hit; } return songFirst(); });
    function songFirst() {
    // Most legacy covers need ONE search, not two searches plus a tracklist.
    return itunes('search', { media: 'music', entity: 'song', limit: '50', term: term }, priority)
      .catch(function (e) { songError = e; return null; }).then(function (j) {
        answered += (j && j.resultCount) || 0;
        var songs = ((j && j.results) || []).filter(function (t) { return t.collectionId; }).map(function (t) {
          return Object.assign({}, t, { artistName: t.collectionArtistName || t.artistName,
            collectionViewUrl: String(t.collectionViewUrl || '').replace(/[?&]i=\d+/, '') });
        });
        var first = bestAlbum(songs, name, artist);
        if (first.c && first.score >= 8) return first.c;
        return itunes('search', { media: 'music', entity: 'album', limit: '25', term: term }, priority).then(function (a) {
          answered += (a && a.resultCount) || 0;
          var best = bestAlbum(songs.concat((a && a.results) || []), name, artist).c;
          if (!best && songError) throw songError;
          return best;
        });
      }).then(function (best) {
        if (best) cacheSet(key, { c: best });
        // Results but no match: a day. Nothing at all can be a passing empty answer: two minutes.
        else if (!songError) cacheSet('miss:' + key.slice(5), { at: Date.now() }, answered ? TTL : 120000);
        return best;
      });
    }
  }
  function albumWithTracks(collectionId, pr) {
    return itunes('lookup', { id: collectionId, entity: 'song', limit: '200' }, pr).then(function (j) {
      var rs = (j && j.results) || [];
      var c = rs.filter(function (r) { return r.wrapperType === 'collection'; })[0];
      if (!c) return null;
      /* Only this album's own songs. A batched lookup is cut back into albums
         by position (split()), and a song filed under the wrong wrapper would
         play under another record's sleeve: its own collectionId decides. */
      var tracks = rs.filter(function (r) { return r.wrapperType === 'track' && r.kind === 'song' && String(r.collectionId) === String(c.collectionId); })
        .sort(function (a, b) { return (a.discNumber - b.discNumber) || (a.trackNumber - b.trackNumber); });
      return { c: c, tracks: tracks };
    });
  }
  /* An artist's own full albums in Apple's order, which is best-known first:
     not singles, not EPs, not records they only feature on. */
  function ownAlbums(rs, aid) {
    return rs.filter(function (r) {
      return r.wrapperType === 'collection' && String(r.artistId) === String(aid) && kindOf(r) === 'album' &&
        r.collectionType !== 'Compilation' && !NOT_STUDIO.test(r.collectionName || '');
    });
  }
  /* Apple has no artist photographs. Where an artist needs a picture (search
     results, the pickers, Replay), it gets the sleeve of its best-known album:
     one batch lookup for a whole list. */
  function leadAlbums(ids, pr) {
    if (!ids.length) return Promise.resolve({});
    return itunes('lookup', { id: ids.join(','), entity: 'album', limit: '25' }, pr).then(function (j) {
      var rs = (j && j.results) || [], out = {};
      ids.forEach(function (id) { var a = ownAlbums(rs, id)[0]; if (a) out[id] = a.artworkUrl100; });
      return out;
    }, function () { return {}; });
  }
  function resolveArtist(id, name, pr) {
    var n = amId(id); if (n) return Promise.resolve(n);
    if (!name) return Promise.resolve(null);
    var seen = artistIds[mk(name)]; if (seen) return Promise.resolve(seen);
    // Background callers (For You's warm-up) wait for the crate's first barcode pass, which names most of their artists.
    if (lane(pr) === 'low' && !resolveArtist.waited) return firstPass.then(function () { resolveArtist.waited = 1; return resolveArtist(id, name, pr); });
    return itunes('search', { media: 'music', entity: 'musicArtist', attribute: 'artistTerm', limit: '10', term: name }, pr).then(function (j) {
      var want = mk(name), rs = (j && j.results) || [];
      var hit = want ? rs.filter(function (r) { return mk(r.artistName) === want; })[0] || null : null;
      return hit && /^\d+$/.test(String(hit.artistId || '')) ? String(hit.artistId) : null;
    });
  }

  var searchGen = {};
  function appleAlbums(rs) { return (rs || []).map(function (c, i) { return { c: c, p: 0.45 / (1 + i / 4) }; }); }
  function appleSongs(j) {
    return ((j && j.results) || []).filter(function (t) { return t.wrapperType !== 'artist' && t.trackId; })
      .map(function (t, i) { return Object.assign({}, t, { _prior: 0.45 / (1 + i / 4) }); });
  }
  function albumsOut(all, term, limit, complete) {
    var seen = {};
    var items = all.filter(function (x) {
      if (!x || !x.c || !x.c.collectionId || seen[x.c.collectionId] || BAD.test(x.c.collectionName || '')) return false;
      seen[x.c.collectionId] = 1; return true;
    }).map(function (x) {
      var a = albumLite(x.c);
      if (x.p != null) a._prior = x.p;   // the Rate list's second ranking keeps it (index.html cleanResults)
      return { a: a, title: a.name, artist: (a.artists && a.artists[0] && a.artists[0].name) || '', kind: a.album_type, prior: x.p };
    });
    items = searchRank(items, term, 'album', complete).slice(0, Math.max(limit, 15));
    var o = { items: items, total: items.length };
    // The Rate list ranks again (index.html cleanResults): the completion goes with the answer.
    if (complete) o.complete = { name: complete.name, partial: complete.partial, rest: complete.rest };
    return o;
  }
  function songsOut(raw, term, limit, complete) {
    var seen = {}, items = [], plain = {};
    // Copies per recording, counted before duplicates go (search-rank.js: Apple's only popularity signal).
    var cps = window.SearchRank ? SearchRank.copies(raw.map(function (t) { return { title: t.trackName, artist: t.artistName }; })) : {};
    raw.forEach(function (t) {
      if (!t.trackId || BAD.test(t.trackName || '') || BAD.test(t.collectionName || '')) return;
      var k = loose(t.artistName) + '|' + loose(t.trackName);
      /* One row per recording, and it is the plain one: "Espresso" over
         "Espresso (On Vacation Version)", whichever came first. The row keeps
         the better popularity of the two. */
      var isPlain = !/[(\[]| - /.test(t.trackName || '');
      if (seen[k]) {
        var was0 = items[seen[k] - 1];
        if (!isPlain || plain[k]) { if (was0 && t._prior != null && !(was0._prior >= t._prior)) was0._prior = t._prior; return; }
        var at = seen[k] - 1, was = items[at];
        t = Object.assign({}, t, { _prior: Math.max(t._prior || 0, (was && was._prior) || 0) || undefined });
        if (t._prior === undefined) delete t._prior;
        items.splice(at, 1, null);
      }
      plain[k] = isPlain;
      var it = trackItem(t, 0);
      it.album = { id: t.collectionId ? 'am' + t.collectionId : '', name: cleanName(t.collectionName), images: images(t.artworkUrl100) };
      it.external_urls = { spotify: t.trackViewUrl || '' };
      if (!t.artistId) it.artists = [{ id: '', name: t.artistName }];
      if (t._prior != null) it._prior = t._prior;
      if (seen[k]) items[seen[k] - 1] = it; else { items.push(it); seen[k] = items.length; }
    });
    items = items.filter(Boolean);
    items = searchRank(items.map(function (it) {
      var ar = (it.artists && it.artists[0] && it.artists[0].name) || '';
      var x = { a: it, title: it.name, artist: ar, album: it.album && it.album.name, copies: window.SearchRank ? cps[SearchRank.songKey(it.name, ar)] : 1 };
      if (it._prior != null) { x.prior = it._prior; delete it._prior; }
      return x;
    }), term, 'song', complete);
    return { items: items.slice(0, limit), total: items.length };
  }
  /* Albums: suggestions first (chart records at once, the rest through one
     barcode lookup), Apple's own search beside them when the minute can
     afford it (two calls), and Apple alone (the build-5 road, with artist
     completion) when the suggestion route is down or has nothing. */
  function searchAlbums(term, limit, pr, out, type) {
    var ap = freeSlots() >= 12 ? albumSearch(term, pr).catch(function () { return null; }) : null;
    function alone(p) {
      return p.then(function (rs) {
        if (!rs) throw new Error('apple search failed');
        return expansion(term, rs.artists, rs.map(function (c) { return { title: c.collectionName, artist: c.artistName }; }), 'album', pr).then(function (extra) {
          var have = {}; rs.forEach(function (c) { have[c.collectionId] = 1; });
          var all = appleAlbums(rs).concat(extra.filter(function (c) { return !have[c.collectionId]; }).map(function (c, j) { return { c: c, p: prior(j) }; }));
          out.albums = albumsOut(all, term, limit, extra.c);
        });
      });
    }
    return hints(term, 'album').then(function (hs) {
      if (!hs || !hs.length) return alone(ap || albumSearch(term, pr));
      var r = hintRecords(hs, false, pr);
      if (r.direct.length) partial(type, term, { albums: albumsOut(r.direct, term, limit) });
      // Apple's own search, when it is already running (searchSongs), paints first if the barcode lookup is slow.
      // No extra call for albums: their barcode lookup is small (24 KB) and Apple's album search costs two.
      var hk = hintKeys(hs), moreIn = false, early = function (rs) {
        if (moreIn || !rs) return;
        var m = appleAlbums(rs).filter(function (x) { var p = hk[mk(x.c.collectionName) + '|' + mk(x.c.artistName)]; if (p == null) return false; x.p = p; return true; });
        if (m.length && m.some(function (x) { return mk(x.c.collectionName) + '|' + mk(x.c.artistName) === hk._top; })) partial(type, term, { albums: albumsOut(r.direct.concat(m), term, limit) });
      };
      if (ap) ap.then(early);
      return r.more.then(function (more) {
        moreIn = true;
        var hl = r.direct.concat(more);
        if (!ap && hl.length < 4 && freeSlots() >= 4) ap = albumSearch(term, pr).catch(function () { return null; });   // thin: Apple's own search after all
        if (!ap) { if (hl.length) { out.albums = albumsOut(hl, term, limit); return; } return alone(albumSearch(term, pr)); }
        if (!hl.length) return alone(ap);
        partial(type, term, { albums: albumsOut(hl, term, limit) });
        return Promise.race([ap, wait(APPLE_GRACE, 'late')]).then(function (rs) {
          if (rs === 'late') {
            out.partial = true;   // shown, not kept: Apple's answer joins when it lands
            ap.then(function (rs2) { if (rs2) partial(type, term, { albums: albumsOut(hl.concat(appleAlbums(rs2)), term, limit) }); });
            rs = null;
          }
          out.albums = albumsOut(hl.concat(appleAlbums(rs)), term, limit);
        });
      });
    });
  }
  function searchSongs(term, limit, pr, out, type) {
    var ask = function () { return itunes('search', { media: 'music', entity: 'musicArtist,song', limit: '50', term: term }, pr); };
    var ap = freeSlots() >= 12 ? ask().catch(function () { return null; }) : null;
    function alone(p) {
      return p.then(function (j) {
        if (!j) throw new Error('apple search failed');
        var res = (j && j.results) || [], hit = appleSongs(j);
        return expansion(term, artistsOf(res), hit.map(function (t) { return { title: t.trackName, artist: t.artistName }; }), 'song', pr).then(function (extra) {
          var all = hit.concat(extra.map(function (t, k) { return Object.assign({}, t, { _prior: prior(k) }); }));
          out.tracks = songsOut(all, term, limit, extra.c);
        });
      });
    }
    return hints(term, 'track').then(function (hs) {
      if (!hs || !hs.length) return alone(ap || ask());
      var r = hintRecords(hs, true, pr);
      if (r.direct.length) partial(type, term, { tracks: songsOut(r.direct, term, limit) });
      /* 1.0.2 QA: the barcode lookup for songs returns every track of every
         candidate album (355 KB for "blinding lig"), 5.6 s when Apple's edge
         is cold. It no longer holds the first rows: Apple's own search paints
         as soon as it lands, and is asked after 1.5 s if it was not and eight
         places of the minute are free (a 700 ms / six-place trial spent the
         minute and starved later searches: measured live). */
      /* Only rows the suggestions name, at the suggestions' popularity: Apple matches whole words, so with
         a half-typed last word ("bohemian rh") its own order would put a cover first until the full list. */
      var hk = hintKeys(hs), moreIn = false, early = function (j) {
        if (moreIn || !j) return;
        var m = appleSongs(j).filter(function (t) { var p = hk[mk(t.trackName) + '|' + mk(t.artistName)]; if (p == null) return false; t._prior = p; return true; });
        // ...and only when the suggestions' own #1 is among them: never a list that reshuffles under the finger.
        if (m.length && m.some(function (t) { return mk(t.trackName) + '|' + mk(t.artistName) === hk._top; })) partial(type, term, { tracks: songsOut(r.direct.concat(m), term, limit) });
      };
      if (ap) ap.then(early);
      else setTimeout(function () { if (!moreIn && !ap && freeSlots() >= 8) { ap = ask().catch(function () { return null; }); ap.then(early); } }, 1500);
      return r.more.then(function (more) {
        moreIn = true;
        var hl = r.direct.concat(more);
        if (!ap && hl.length < 4 && freeSlots() >= 3) ap = ask().catch(function () { return null; });
        if (!ap) { if (hl.length) { out.tracks = songsOut(hl, term, limit); return; } return alone(ask()); }
        if (!hl.length) return alone(ap);
        partial(type, term, { tracks: songsOut(hl, term, limit) });
        return Promise.race([ap, wait(APPLE_GRACE, 'late')]).then(function (j) {
          if (j === 'late') {
            out.partial = true;
            ap.then(function (j2) { if (j2) partial(type, term, { tracks: songsOut(hl.concat(appleSongs(j2)), term, limit) }); });
            j = null;
          }
          out.tracks = songsOut(hl.concat(appleSongs(j)), term, limit);
        });
      });
    });
  }

  /* ---- the routes, answered here --------------------------------------- */
  var NOT_STUDIO = /\b(live|unplugged|in concert|at the|karaoke|tribute|instrumental|remix(es|ed)?|commentary|b-?sides|rarities|greatest hits|best of|the collection|anthology|box ?set)\b|\((demos?|sessions?)\)|\b(demos?|sessions?)\s*$/i;
  var EDITION = /\s*[([]?[^()[\]]*\b(deluxe|edition|remaster(ed)?|anniversary|expanded|bonus|version)\b[^()[\]]*[)\]]?\s*$/i;

  function catalogue(p, pr) {
    var path = p.get('path');
    if (path === 'album') {
      var id = p.get('id') || '', n = amId(id);
      var find = n ? Promise.resolve(n) : (p.get('name') ? pickAlbum(p.get('name'), p.get('artist') || '', pr).then(function (c) { return c ? String(c.collectionId) : null; }) : Promise.resolve(null));
      return find.then(function (cid) {
        if (!cid) return [404, { error: { status: 404, message: 'not found' } }];
        return albumWithTracks(cid, pr).then(function (x) {
          if (!x) return [404, { error: { status: 404, message: 'not found' } }];
          var out = albumLite(x.c);
          out.tracks = { items: x.tracks.map(trackItem), total: x.c.trackCount || x.tracks.length };
          out.legacy_id = n ? null : id;
          return [200, out];
        });
      });
    }
    if (path === 'search') {
      var term = (p.get('q') || '').slice(0, 200), type = p.get('type') || 'album', limit = Math.min(parseInt(p.get('limit'), 10) || 10, 25);
      if (!term) return Promise.resolve([400, { error: { status: 400, message: 'q required' } }]);
      var out = {}, jobs = [];
      /* The Rate search (tag 'q') is the one somebody types into: a query they
         have typed past gives up its queued Apple calls instead of spending them. */
      var live = tagOf(pr) === 'q', gen = live ? (searchGen[type] = (searchGen[type] || 0) + 1) : 0;
      var prs = live ? { l: lane(pr), t: 'q', d: function () { return searchGen[type] !== gen; } } : pr;
      if (/album/.test(type)) jobs.push(searchAlbums(term, limit, prs, out, type));
      if (/track/.test(type)) jobs.push(searchSongs(term, limit, prs, out, type));
      if (/artist/.test(type)) jobs.push(itunes('search', { media: 'music', entity: 'musicArtist', limit: String(Math.max(limit, 10)), term: term }, pr).then(function (j) {
        var want = loose(term);
        var rs = ((j && j.results) || []).map(function (a, i) {
          var l = loose(a.artistName);
          return { a: a, r: (l === want ? 0 : l.indexOf(want) === 0 ? 1 : l.indexOf(want) >= 0 ? 2 : 3) * 100 + i };
        }).sort(function (x, y) { return x.r - y.r; });
        rs = rs.slice(0, limit);
        return leadAlbums(rs.map(function (x) { return String(x.a.artistId); }), pr).then(function (lead) {
          out.artists = { items: rs.map(function (x) {
            return { id: 'am' + x.a.artistId, name: x.a.artistName, source: 'apple', fans: 0,
              images: lead[x.a.artistId] ? images(lead[x.a.artistId]) : [], image_kind: 'album', external_urls: { spotify: x.a.artistLinkUrl || '' } };
          }), total: rs.length };
        });
      }));
      return Promise.all(jobs).then(function () { return [200, out]; });
    }
    if (path === 'track') {
      var tn = amId(p.get('id'));
      if (!tn) return Promise.resolve([404, { error: { status: 404, message: 'not an Apple id' } }]);
      return itunes('lookup', { id: tn }, pr).then(function (j) {
        var t = ((j && j.results) || [])[0];
        if (!t) return [404, { error: { status: 404, message: 'not found' } }];
        var it = trackItem(t, 0);
        it.title = t.trackName;
        it.artists = [{ id: 'am' + t.artistId, name: t.artistName, role: 'Main' }];
        it.album = { id: 'am' + t.collectionId, name: cleanName(t.collectionName), images: images(t.artworkUrl100) };
        return [200, it];
      });
    }
    if (path === 'artist') {
      return resolveArtist(p.get('id'), p.get('name'), pr).then(function (aid) {
        if (!aid) return [200, { id: p.get('id'), name: p.get('name') || '', source: 'apple', images: [], external_urls: { spotify: '' } }];
        return itunes('lookup', { id: aid, entity: 'album', limit: '25' }, pr).then(function (j) {
          var rs = (j && j.results) || [];
          var a = rs.filter(function (r) { return r.wrapperType === 'artist'; })[0] || {};
          var lead = ownAlbums(rs, aid)[0];
          return [200, { id: 'am' + aid, name: a.artistName || p.get('name') || '', source: 'apple',
            images: lead ? images(lead.artworkUrl100) : [], image_kind: 'album', external_urls: { spotify: a.artistLinkUrl || '' } }];
        });
      });
    }
    if (path === 'artist-albums') {
      return resolveArtist(p.get('id'), p.get('name'), pr).then(function (aid) {
        if (!aid) return [200, { items: [], total: 0 }];
        return itunes('lookup', { id: aid, entity: 'album', limit: '200' }, pr).then(function (j) {
          var items = ((j && j.results) || []).filter(function (r) { return r.wrapperType === 'collection' && String(r.artistId) === aid; }).map(albumLite);
          // Apple lists an artist's records best-known first (Blonde before
          // channel ORANGE). That order is carried as `fans`, a rank, so the
          // hero's "most popular records" ordering works on Apple too.
          items.forEach(function (a, i) { a.fans = 1000 - i; a._ord = i; });
          if ((p.get('include_groups') || 'album') === 'album') {
            items = items.filter(function (a) { return (a.kind === 'album' || a.kind === 'ep') && a.album_type !== 'compilation' && !NOT_STUDIO.test(a.name); });
            // Editions fold into the plain record, earliest release kept.
            var by = {};
            items.sort(function (a, b) { return a.release_date < b.release_date ? -1 : 1; }).forEach(function (a) {
              var k = loose(a.name.replace(EDITION, '')); if (!by[k]) by[k] = a;
            });
            items = Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) { return a._ord - b._ord; });
          }
          return [200, { items: items, total: items.length }];
        });
      });
    }
    return null;   // anything else (chart-artists, spotify-match) goes to the server
  }

  // /api/preview — the clip list for one album, or one track.
  function preview(p, pr) {
    var artist = p.get('artist') || '', album = p.get('album') || '', track = p.get('track') || '';
    /* An Apple album id the caller already holds (a search result, a crate
       record, the album page) skips the name search entirely: one lookup,
       usually already cached, instead of one to three searches. */
    var known = amId(p.get('id'));
    if (known && !track) return albumClips(known, pr);
    if (!artist || (!album && !track)) return Promise.resolve([400, { error: 'artist plus album or track is required' }]);
    if (track) {
      return itunes('search', { media: 'music', entity: 'song', limit: '25', term: artist + ' ' + track }, pr).then(function (j) {
        /* A non-Latin name folds to '' under loose(), and '' matched every
           other non-Latin song and was inside every artist: such names
           compare by their own letters, and an empty want matches nothing. */
        var lu = function (x) { return loose(x) || String(x || '').normalize('NFKC').toLowerCase().replace(/\([^)]*\)|\[[^\]]*\]/g, '').replace(/[\s\p{P}]+/gu, ''); };
        var wt = lu(track), wa = lu(artist), best = null, bs = -1;
        ((j && j.results) || []).forEach(function (t) {
          if (!wt || !wa || !t.previewUrl || lu(t.trackName) !== wt) return;
          var ta = lu(t.artistName);
          if (!ta || (ta !== wa && ta.indexOf(wa) < 0 && wa.indexOf(ta) < 0)) return;
          if (BAD.test(t.trackName) || BAD.test(t.collectionName || '') || BAD.test(t.artistName)) return;
          var s = (ta === wa ? 4 : 0) + (/[([]/.test(t.trackName) ? 0 : 3) + (/\b(live|remix|sped up|slowed|acoustic|demo)\b/i.test(t.trackName + ' ' + t.collectionName) ? 0 : 3);
          if (s > bs) { bs = s; best = t; }
        });
        if (best) note(best.previewUrl, best.trackViewUrl);
        return [200, best ? { source: 'apple', mode: 'track', album: cleanName(best.collectionName), artist: best.artistName,
          cover: art(best.artworkUrl100, 1000), link: best.trackViewUrl,
          tracks: [{ id: best.trackId ? 'am' + best.trackId : '', title: best.trackName, preview: best.previewUrl, ms: best.trackTimeMillis || 0, link: best.trackViewUrl }] }
          : { source: 'apple', mode: 'track', album: null, tracks: [] }];
      });
    }
    return pickAlbum(album, artist, pr).then(function (c) {
      if (!c) return [200, { source: 'apple', album: null, tracks: [] }];
      return albumClips(c.collectionId, pr);
    });
  }
  function albumClips(collectionId, pr) {
    return albumWithTracks(collectionId, pr).then(function (x) {
      if (!x) return [200, { source: 'apple', album: null, tracks: [] }];
      return [200, { source: 'apple', album: cleanName(x.c.collectionName), artist: x.c.artistName, artistId: x.c.artistId ? 'am' + x.c.artistId : '', link: x.c.collectionViewUrl,
        cover: art(x.c.artworkUrl100, 1000),
        tracks: x.tracks.filter(function (t) { return t.previewUrl; }).map(function (t) { note(t.previewUrl, t.trackViewUrl); return { id: t.trackId ? 'am' + t.trackId : '', title: t.trackName, preview: t.previewUrl, ms: t.trackTimeMillis || 0, link: t.trackViewUrl, n: t.trackNumber || 0 }; }) }];
    });
  }

  /* An artist's songs in Apple's popularity order, for For You's "best song
     first". Answers only from what is already cached (synchronously, or null)
     and asks Apple in the background at low priority, so it can never hold a
     card back or crowd the 20-a-minute window. A day's cache, like the rest. */
  var tops = {};
  window.Rights.raise = raiseTag;
  window.Rights.lower = lowerTag;
  /* A record known only by name (a Deezer-era rating) costs one or two
     searches to find on Apple, the one call that cannot be batched. For You
     asks whether that is already done (pickCached) and, if not, has it done
     in the background on the low lane (resolve) instead of paying for it in
     front of the next card. The answer is the same pickAlbum cache /api/preview
     reads, kept 30 days. */
  window.Rights.pickCached = function (name, artist) { var k = cacheGet('pick:' + loose(artist) + '|' + loose(name)); return !!(k && k.c); };
  window.Rights.resolve = function (name, artist) { return pickAlbum(name, artist, { l: 'low', t: 'fyr' }).then(function (c) { return !!c; }, function () { return false; }); };
  // Read-only state of the Apple window, for the Lab readout (lab-diag `perf`).
  // How long a tap's Apple call would wait now (a refusal's pause, or a full minute): search says "busy" instead of nothing.
  window.Rights.busyMs = function () {
    var now = Date.now(); while (stamps.length && now - stamps[0] >= WINDOW) stamps.shift();
    return Math.max(0, pauseUntil - now, stamps.length >= MAX ? WINDOW - (now - stamps[stamps.length - MAX]) : 0);
  };
  window.Rights._q = function () {
    var now = Date.now(), c = { high: 0, normal: 0, low: 0 };
    slots.forEach(function (t) { c[t.lane]++; });
    return { used: stamps.filter(function (t) { return now - t < WINDOW; }).length, wait: slots.length,
      lanes: 'h' + c.high + ' n' + c.normal + ' l' + c.low, sent: _st.sent, batched: _st.batched, expand: _st.expand || 0, hits: _st.hits, idb: _st.idb, wipes: _st.wipes, log: _rlog.slice(), db: db ? 'open' : dbP ? 'opening' : 'none' };
  };
  /* With the artist's Apple id (2026-12-06) it is a LOOKUP, not a search:
     `lookup?id=<artist>&entity=song` lists the artist's songs in the same
     popularity order (checked: Creep, No Surprises, Karma Police...) and rides
     the batcher, ten artists to one window slot instead of one each. The
     name search stays for callers without an id. Same filter either way: the
     artist's own songs, no live/remix/karaoke. */
  window.Rights.topSongs = function (artist, artistId, lane, tag) {
    var k = loose(artist); if (!k) return null;
    if (tops[k] && (tops[k].list || tops[k].busy)) return tops[k].list;
    var aid = amId(artistId);   // Apple ids only: a bare number here is a Deezer id
    /* limit 100 (per id): own songs, lookup 200 vs the old search's 50 measured
       Kendrick 87/21, Drake 104/26, Travis Scott 74/9, so 100 still beats the
       search. Not 200: Apple builds these slowly (one artist at 200 ~2.2 s,
       at 100 ~1.5 s; four at 200 took 8 s), and 100 also keeps artists out of
       the album-tracklist batch (limit 200), which they held up by 8.7 s. */
    var params = aid ? { id: aid, entity: 'song', limit: '100' } : { media: 'music', entity: 'song', attribute: 'artistTerm', limit: '50', term: artist };
    var kind = aid ? 'lookup' : 'search';
    var url = 'https://itunes.apple.com/' + kind + '?' + new URLSearchParams(Object.assign({}, params, { country: COUNTRY })).toString();
    function read(j) {
      return ((j && j.results) || []).filter(function (t) { return t.wrapperType === 'track' && loose(t.artistName) === k && !BAD.test(t.trackName); })
        .map(function (t) { return loose(t.trackName); });
    }
    var hit = cacheGet(url);
    if (hit) { tops[k] = { list: read(hit) }; return tops[k].list; }
    // Without an id, wait for one: a name search costs a whole slot.
    if (!aid) return null;
    var pr = itunes(kind, params, { l: lane || 'low', t: tag || null }).then(function (j) { tops[k] = { list: read(j) }; return tops[k].list; }, function () { delete tops[k]; return null; });
    tops[k] = { list: null, busy: true, p: pr };
    return null;
  };
  // The same list as a promise, for a caller that can afford a short wait.
  window.Rights.topSongsP = function (artist, artistId, lane, tag) {
    var l = Rights.topSongs(artist, artistId, lane, tag), t = tops[loose(artist)];
    return l ? Promise.resolve(l) : (t && t.p) || Promise.resolve(null);
  };

  /* ---- the credit beside every preview -------------------------------- */
  /* Apple's terms: a preview is attributed "provided courtesy of" and sits by
     a link to the record. The album page's player bar and every For You card
     carry their own; anything else that plays a clip (a song row, a Today
     card, Your music) gets this pill for as long as the clip plays. It listens
     to the media elements themselves, so no caller has to remember it. */
  var linkOf = {};
  function note(preview, link) { if (preview && link) linkOf[preview] = link; }
  var pill = null, hideT = 0;
  function showPill(src) {
    if (document.body.dataset.section === 'foryou' || document.querySelector('#player-bar.up')) return;
    if (!pill) {
      pill = document.createElement('a');
      pill.className = 'am-pill'; pill.target = '_blank'; pill.rel = 'noopener';
      pill.innerHTML = '<img src="' + BADGE + '" alt="Listen on Apple Music" height="26"><span>' + COURTESY + '</span>';
      document.body.appendChild(pill);
    }
    pill.href = linkOf[src] || 'https://music.apple.com/gb/';
    clearTimeout(hideT);
    pill.classList.add('on');
  }
  function hidePill() { clearTimeout(hideT); hideT = setTimeout(function () { if (pill) pill.classList.remove('on'); }, 1200); }
  document.addEventListener('play', function (ev) {
    var s = ev.target && ev.target.currentSrc || '';
    if (/itunes\.apple\.com|apple\.com\/itunes-assets/.test(s)) showPill(s);
  }, true);
  document.addEventListener('pause', hidePill, true);
  document.addEventListener('ended', hidePill, true);

  function respond(pair) {
    return new Response(JSON.stringify(pair[1]), { status: pair[0], headers: { 'Content-Type': 'application/json' } });
  }
  function fail(e) { return respond([502, { error: { status: 502, message: String((e && e.message) || e) } }]); }

  // fetch's own `priority` ('high' | 'low' | 'auto'), from init or a Request.
  // Plus VINALL's own `vinallTag` (fetch ignores unknown fields), so a whole caller's queue can be raised at once.
  /* POPULAR ARTISTS NEVER COME BACK EMPTY (1.0.1). The server reads Apple's
     marketing RSS chart; when that feed is down (it 504'd for 30 s on
     2026-12-07) and the CDN copy has expired, onboarding showed "Artists are
     not loading" and an empty crate's For You had no seeds. Now: 6 s cap,
     one retry, then the last good chart this device saw, then a bundled list
     of well-known artists (Apple ids resolved by exact name on 2026-12-07). */
  var CHART_FALLBACK = [['am159260351', "Taylor Swift"], ['am271256', "Drake"], ['am479756766', "The Weeknd"], ['am1065981054', "Billie Eilish"], ['am183313439', "Ed Sheeran"], ['am1031397873', "Dua Lipa"], ['am471260289', "Harry Styles"], ['am262836961', "Adele"], ['am368183298', "Kendrick Lamar"], ['am605800394', "SZA"], ['am979458609', "Olivia Rodrigo"], ['am390647681', "Sabrina Carpenter"], ['am471744', "Coldplay"], ['am62820413', "Arctic Monkeys"], ['am512633', "Oasis"], ['am657515', "Radiohead"], ['am136975', "The Beatles"], ['am3296287', "Queen"], ['am158038', "Fleetwood Mac"], ['am32940', "Michael Jackson"], ['am1419227', "Beyoncé"], ['am63346553', "Rihanna"], ['am442122051', "Frank Ocean"], ['am420368335', "Tyler, The Creator"], ['am549236696', "Travis Scott"], ['am1126808565', "Bad Bunny"], ['am412778295', "Ariana Grande"], ['am277293880', "Lady Gaga"], ['am464296584', "Lana Del Rey"], ['am432942256', "Charli xcx"], ['am1264818718', "Chappell Roan"], ['am1455262408', "Fred again.."], ['am1085149646', "Central Cee"], ['am394865154', "Stormzy"], ['am627674564', "Little Simz"], ['am13125609', "Amy Winehouse"], ['am551695', "David Bowie"], ['am54657', "Elton John"], ['am201955086', "Calvin Harris"]];
  var CHART_LAST = 'amc:chart-artists-last';
  function chartArtists(u, init) {
    var limit = Math.min(parseInt(u.searchParams.get('limit'), 10) || 24, 50);
    function once() {
      var ctl = typeof AbortController === 'function' ? new AbortController() : null;
      var t = ctl && setTimeout(function () { ctl.abort(); }, 6000);
      return _fetch(u.toString(), Object.assign({}, init || {}, ctl ? { signal: ctl.signal } : {})).then(function (r) {
        clearTimeout(t); if (!r.ok) throw new Error('chart ' + r.status);
        return r.json();
      }).then(function (j) {
        var items = ((j && j.items) || []).filter(function (a) { return a && /^am\d+$/.test(String(a.id)) && a.name; });
        if (!items.length) throw new Error('chart empty');
        try { localStorage.setItem(CHART_LAST, JSON.stringify(items.slice(0, 50))); } catch (e) {}
        return items;
      }, function (e) { clearTimeout(t); throw e; });
    }
    function wait(ms) { return new Promise(function (res) { setTimeout(res, ms); }); }
    // A hung feed hangs again: after a timeout go straight to the fallback (6 s at most, not 13).
    return once().catch(function (e) { if (e && e.name === 'AbortError') throw e; return wait(800).then(once); }).catch(function (e) {
      var last = null; try { last = JSON.parse(localStorage.getItem(CHART_LAST) || 'null'); } catch (x) {}
      var items = (last && last.length) ? last : CHART_FALLBACK.map(function (r) { return { id: r[0], name: r[1], fans: 0, images: [] }; });
      try { if (window.reportIssue) reportIssue('chart-artists fallback', { why: String((e && e.message) || e), last: !!(last && last.length) }); } catch (x) {}
      return items;
    }).then(function (items) {
      return new Response(JSON.stringify({ items: items.slice(0, limit), source: 'apple' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });
  }
  function laneOf(input, init) { return { l: lane((init && init.priority) || (input && typeof input === 'object' && input.priority) || 'normal'), t: (init && init.vinallTag) || null }; }
  window.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : (input && input.url) || '';
    var u; try { u = new URL(url, location.href); } catch (e) { return _fetch(input, init); }
    var method = String((init && init.method) || (input && input.method) || 'GET').toUpperCase();
    if (method === 'GET' && /\/api\/catalogue$/.test(u.pathname)) {
      if (u.searchParams.get('path') === 'chart-artists') {
        u.searchParams.set('source', 'apple');
        return chartArtists(u, init);
      }
      var r = catalogue(u.searchParams, laneOf(input, init));
      if (r) return r.then(respond, fail);
    }
    if (method === 'GET' && /\/api\/preview$/.test(u.pathname)) return preview(u.searchParams, laneOf(input, init)).then(respond, fail);
    if (/\/api\/catalogue$/.test(u.pathname) && u.searchParams.get('path') === 'spotify-match') {
      var body = {}; try { body = JSON.parse((init && init.body) || '{}'); } catch (e) {}
      return spotifyMatch(body).then(respond, fail);
    }
    return _fetch(input, init).then(function (response) {
      // Index only public catalogue fields from records the UI already reads.
      // Neither the response nor the saved records are rewritten.
      if ((method === 'GET' || /\/rest\/v1\/rpc\//.test(u.pathname)) && /\/rest\/v1\//.test(u.pathname) && response.ok) {
        return response.clone().json().then(function (data) {
          /* A SERVER ANSWER'S RECORDS, AS ONE GROUP (1.0.2 perf). Somebody's
             profile or a feed names thirty records at once; they were resolved
             a screenful at a time as they scrolled in, each screen its own
             small Apple lookup (measured: eight calls of 1-4 barcodes, then a
             blank minute). Every legacy record an answer names is now asked as
             one barcode group, on-screen priority, before it is drawn. */
          rememberArtwork.fresh = [];
          rememberTree(data, 0);
          var fresh = rememberArtwork.fresh.slice(0, 80); rememberArtwork.fresh = null;
          // Albums only: a song with no album is a name search each, and eighty of them spent Apple's minute; those wait until on screen.
          fresh.forEach(function (item) { if (item.kind === 'album' && !cachedArtwork(item)) resolveArtwork(item, GROUP, true).catch(function () {}); });
          soonRetry(); return response;
        }, function () { rememberArtwork.fresh = null; return response; });
      }
      return response;
    });
  };

  /* ---- a Spotify export, matched against Apple ------------------------ */
  /* The server matches against Deezer, which this build does not use, so the
     same rules (assets/match.js, which api/_match.js re-exports: one copy) run
     here against Apple's search, through the same limiter. Apple's results are
     put in the candidate shape those rules read. Slower than the server for a
     big library (the limit is ~20 searches a minute); the import job already
     survives closing the sheet. */
  var matchLib = null;
  function lib() { return matchLib || (matchLib = import('/assets/match.js')); }
  function asTrack(t) {
    return { id: 'am' + t.trackId, title: t.trackName, artist: { name: t.artistName },
      album: { id: 'am' + t.collectionId, title: cleanName(t.collectionName), cover_medium: art(t.artworkUrl100, 300) } };
  }
  function asAlbum(c) {
    return { id: 'am' + c.collectionId, title: cleanName(c.collectionName), artist: { name: c.artistName }, cover_medium: art(c.artworkUrl100, 300) };
  }
  /* A song: the ALBUM's own tracklist first when the export names one.
     Apple's song search can miss the obvious ("Frank Ocean Nikes" returns
     eight other Frank Ocean songs and a piano tribute), while its album lookup
     is reliable — and is cached, so every track on one record costs one
     lookup between them. Song search is the fallback. */
  function matchTrack(M, want) {
    var best = { status: 'none', best: null, alts: [] };
    function take(cands) {
      var d = M.decide(cands.map(function (c) { return { c: c, s: M.scoreTrack(want, c) }; }));
      if (d.status === 'ok' || (best.status === 'none' && d.status === 'check')) best = d;
      return best.status === 'ok';
    }
    var viaAlbum = want.b ? pickAlbum(M.base(want.b), want.a).then(function (c) {
      return c ? albumWithTracks(c.collectionId).then(function (x) { return x ? take(x.tracks.map(asTrack)) : false; }) : false;
    }) : Promise.resolve(false);
    return viaAlbum.then(function (done) {
      if (done) return;
      return itunes('search', { media: 'music', entity: 'song', limit: '50', term: (want.a + ' ' + M.base(want.t)).trim() })
        .then(function (j) { take(((j && j.results) || []).filter(function (t) { return t.trackId; }).map(asTrack)); });
    }).then(function () {
      return { status: best.status, m: M.trackOut(best.best), alts: best.status === 'check' ? best.alts.map(M.trackOut) : [] };
    });
  }
  function spotifyMatch(body) {
    var kind = body.kind === 'album' ? 'album' : 'track';
    var items = (Array.isArray(body.items) ? body.items : []).slice(0, 10);
    return lib().then(function (M) {
      return Promise.all(items.map(function (it) {
        var want = { a: String(it.a || ''), t: String(it.t || ''), b: String(it.b || '') };
        var job = kind === 'album'
          ? albumSearch((want.a + ' ' + M.base(want.b)).trim()).then(function (rs) {
              var d = M.decide(rs.map(asAlbum).map(function (c) { return { c: c, s: M.scoreAlbum(want, c) }; }));
              return { status: d.status, m: M.albumOut(d.best), alts: d.status === 'check' ? d.alts.map(M.albumOut) : [] };
            })
          : matchTrack(M, want);
        return job.then(function (r) { r.u = it.u; return r; },
                        function () { return { u: it.u, status: 'retry', m: null, alts: [] }; });
      }));
    }).then(function (results) { return [200, { results: results }]; });
  }

  /* ---- artwork that is not Apple's ------------------------------------ */
  /* Ratings, feed posts and game pools made before this carry Deezer sleeve
     urls. In this build no Deezer image is requested: a Deezer src is swapped
     for VINALL's own blank sleeve before the browser fetches it (a
     MutationObserver runs before an <img> starts loading), and where the
     record is named on the element the Apple sleeve is looked up. */
  var BLANK = '/assets/sleeve-blank.svg';
  /* Games show the record's Apple sleeve with its name and artist, as the
     approved 1.00 build did (owner decision 2026-12-07: what 1.00 shipped is
     approved for 1.01). The old blanking of every sleeve inside a game sheet
     is gone; Deezer urls are still never requested, they resolve to Apple's. */

  var records = Object.create(null), named = Object.create(null), artworkJobs = Object.create(null);
  var localVersions = Object.create(null), retryAfter = Object.create(null);
  function artworkKey(artist, name) {
    function n(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\([^)]*\)/g, '').replace(/[^a-z0-9]+/g, ''); }
    return n(artist) + '|' + n(name);
  }
  function sourceKey(src) {
    var s0 = String(src || ''), at = s0.indexOf('#dz=');
    if (at >= 0) { try { s0 = decodeURIComponent(s0.slice(at + 4)); } catch (e) {} }
    var hash = s0.match(/\/cover\/([^/]+)/);
    if (hash) return hash[1];
    // A Spotify image id is a size code (16) + the image: thumb() changes the size, never the image.
    var sp = s0.match(/i\.scdn\.co\/image\/ab67616d[0-9a-f]{8}([0-9a-f]{16,})/);
    return sp ? 'sp:' + sp[1] : String(src || '');
  }
  function rememberArtwork(r, kind) {
    if (!r || typeof r !== 'object') return;
    var album = r.album_name || r.albumName || (typeof r.album === 'string' ? r.album : '');
    var name = album || r.name, artist = r.album_artist || r.artist;
    var src = r.album_art || r.art;
    if (!name || typeof name !== 'string' || typeof artist !== 'string' || !artist) return;
    // An unreleased song or album (cs_, us-, ua-, ut-; gradient sleeve): no catalogue sleeve to look up.
    if (r.custom || /^(cs_|ua-|ut-|us-)/.test(String(r.albumId || r.album_id || r.id || '')) || /^data:/.test(String(src || ''))) return;
    var item = { name: name, artist: artist, kind: album ? 'album' : (kind || 'album') };
    // The record's Deezer album id, when it has one: its barcode is one cached server call (viaBarcode).
    var dzid = String((album ? (r.albumId || r.album_id) : (r.id || r.album_id)) || '');
    if (/^\d{1,12}$/.test(dzid) && item.kind === 'album') item.dz = dzid;
    var prev = named[artworkKey(artist, name)];
    if (prev && prev.dz && !item.dz) item.dz = prev.dz;
    named[artworkKey(artist, name)] = item;
    if (src && isForeignArt(src)) {
      var key = sourceKey(src);
      if (!records[key] && rememberArtwork.fresh) rememberArtwork.fresh.push(item);
      if (!records[key] || item.kind === 'album') records[key] = item;
    }
  }
  /* A song list's items ({id, name, artist, art}: a playlist brought in from
     Spotify, a song list made here) carry no album field, and were read as
     ALBUMS named after the song: a barcode and album search for a record that
     does not exist, so every sleeve in Lists stayed blank (1.0.2 final). Items
     under a `kind: 'song'` list are songs; the album, when the import knew it,
     comes from songAlbum (crate_spotify_v1). */
  function rememberTree(value, depth, hint) {
    if (!value || typeof value !== 'object' || depth > 5) return;
    if (Array.isArray(value)) { value.forEach(function (r) { rememberTree(r, depth + 1, hint); }); return; }
    // liked_songs rows are {track_key, name, artist, art}: songs too.
    var kind = hint || (value.albumId || value.albumName || value.track_id || value.track_key ? 'song' : 'album');
    rememberArtwork(kind === 'song' ? withAlbum(value) : value, kind);
    var sub = value.kind === 'song' ? 'song' : null;
    Object.keys(value).forEach(function (k) { if (value[k] && typeof value[k] === 'object') rememberTree(value[k], depth + 1, sub); });
  }
  // A song's album as the Spotify import matched it, by catalogue id or by name.
  var songAlbum = Object.create(null), songAlbumRaw = null;
  function loadSongAlbums() {
    var raw = null; try { raw = localStorage.getItem('crate_spotify_v1'); } catch (e) {}
    if (raw === songAlbumRaw) return; songAlbumRaw = raw;
    try {
      var imp = (JSON.parse(raw || '{}') || {}).imported || {};
      Object.keys(imp).forEach(function (u) {
        var m = imp[u];
        if (!m || !m.album || !/^spotify:track:/.test(u)) return;
        var a = { album: m.album, albumId: m.albumId || '' };
        if (m.id) songAlbum['id:' + m.id] = a;
        songAlbum[artworkKey(m.artist, m.name)] = a;
      });
    } catch (e) {}
  }
  function withAlbum(r) {
    if (!r || r.album_name || r.albumName || (typeof r.album === 'string' && r.album) || !r.name || !r.artist) return r;
    loadSongAlbums();
    var a = songAlbum['id:' + (r.id || r.track_key || '')] || songAlbum[artworkKey(r.artist, r.name)];
    return a ? { name: r.name, artist: r.artist, art: r.art, album: a.album, albumId: a.albumId } : r;
  }
  function rememberLocal() {
    ['crate_albums_v1', 'crate_songs_v1', 'crate_liked_songs_v1', 'crate_spotify_v1'].forEach(function (key, i) {
      try {
        var raw = localStorage.getItem(key);
        if (localVersions[key] === raw) return;
        localVersions[key] = raw;
        var saved = JSON.parse(raw || '{}');
        // The Spotify import's matches (Your music, liked songs and playlists brought in): each with its album.
        if (i === 3) { saved = saved.imported || {}; Object.keys(saved).forEach(function (u) { rememberArtwork(saved[u], /^spotify:album:/.test(u) ? 'album' : 'song'); }); return; }
        Object.keys(saved).forEach(function (id) { rememberArtwork(i ? withAlbum(saved[id]) : saved[id], i ? 'song' : 'album'); });
      } catch (e) {}
    });
  }
  /* SLEEVES BY BARCODE (1.0.1 build 6). Nearly every rating made before the
     Apple build carries a Deezer or Spotify sleeve (97% in the production
     data, 2026-12-07), and each was matched to Apple by name: an artist search
     plus a discography lookup, from a budget of ~20 a minute, per device. A
     library of a few hundred records took the better part of an hour, so
     sleeves stayed empty until opened. Now the record's barcode comes from our
     server (api/_suggest.js upcs: the Deezer album id, or the name for
     Spotify-era ratings; edge-cached) and Apple answers 40 barcodes in ONE
     lookup. Records are matched back by title + artist. A record with no
     barcode match falls back to the name search, on screen only. */
  /* 100 A CALL (1.0.2 artwork, 2026-12-15). Measured live: Apple answers a
     lookup of 40 / 80 / 120 barcodes with ~1.4 collections each and stops at 200
     results (199 codes -> exactly 200). At 40 a 587-record library needed ~25 of
     the minute's 20 calls and sat at 21-46% of its sleeves after a minute; 100
     codes (~145 results) is the same library in ~10 calls. A batch that comes
     back at the cap leaves its unmatched records "could not ask" (retried), not misses.
     A tap or a game's deal (high lane, waited on behind a 0.9-1.5 s cap) stays at
     40 (UPC_HIGH): Apple takes ~0.6 s for 40 codes, ~1.1 s for 100. On-screen
     sleeves take 100 too: they are what spends the minute (measured: at 40 another
     user's profile stayed at 7% behind the Ratings grid; at 100, 88%). */
  var UPC_N = 100, UPC_HIGH = 40, UPC_CAP = 200, UPC_CONC = 6, upcWait = [], upcActive = 0, upcMem = {};
  function chunks(a, n) { var o = []; for (var i = 0; i < a.length; i += n) o.push(a.slice(i, i + n)); return o; }
  /* One record's barcodes from our server: one small GET per record, so the
     edge cache is shared by every device that holds the same record. Three in
     flight (the server's Deezer allowance is per IP); on-screen records first.
     -> [upc...] ([] = genuinely none), or null = could not ask (not remembered). */
  var upcDown = Object.create(null);
  function barcodesOf(item, pr) {
    var k = item.dz ? 'dz:' + item.dz : 'na:' + artworkKey(item.artist, item.name);
    if (upcMem[k]) return upcMem[k];
    if (upcDown[k] > Date.now()) return Promise.resolve(null);   // asked twice just now and not answered
    upcMem[k] = new Promise(function (res) {
      upcWait.push({ k: k, item: item, res: res, r: RANK[lane(pr)] || 0, at: upcWait.length });
      pumpUpc();
    }).then(function (v) { if (v === null) { delete upcMem[k]; upcDown[k] = Date.now() + 8000; } return v; });
    return upcMem[k];
  }
  function pumpUpc() {
    while (upcActive < UPC_CONC && upcWait.length) {
      upcWait.sort(function (x, y) { return (y.r - x.r) || (x.at - y.at); });
      var w = upcWait.shift(); upcActive++;
      (function (w) {
        // Could not ask (our route met Deezer's quota): once more after 2.5 s, before any caller hears null.
        function again(v) { if (v === null && !w.retried) { w.retried = 1; setTimeout(function () { upcWait.push(w); pumpUpc(); }, 2500); } else w.res(v); }
        var it = w.item, qs = it.dz ? 'dz=' + it.dz : 'na=' + encodeURIComponent(JSON.stringify([[it.name, String(it.artist).split(/\s*,\s*/)[0]]]));
        var u = ((window.Native && Native.api) || '') + '/api/catalogue?path=upc&' + qs;
        var ctl = typeof AbortController === 'function' ? new AbortController() : null, t = ctl && setTimeout(function () { ctl.abort(); }, 10000);
        _fetch0(u, ctl ? { signal: ctl.signal } : {}).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
          var v = !j ? null : it.dz ? (j.dz && j.dz[it.dz]) : (j.na && j.na[0]);
          again(Array.isArray(v) ? v : null);
        }, function () { again(null); }).then(function () { clearTimeout(t); upcActive--; pumpUpc(); });
      })(w);
    }
  }
  // Barcodes -> Apple records, 40 to one lookup. Visible work leaves after a frame or two; background gathers longer.
  var appleQ = [], appleTimer = 0, appleDue = 0, GROUP = { l: 'normal', t: 'art' };   // a server answer's records: on-screen lane, gathered 0.8 s
  function viaBarcode(item, pr) {
    return barcodesOf(item, pr).then(function (upcs) {
      if (!upcs) return undefined;            // could not ask: try again later
      if (!upcs.length) return null;          // no barcode: a genuine miss for this road
      return new Promise(function (res) {
        appleQ.push({ item: item, upcs: upcs, res: res, pr: pr });
        var codes = 0; appleQ.forEach(function (b) { codes += b.upcs.length; });
        if (codes >= UPC_N) { clearTimeout(appleTimer); appleTimer = 0; flushApple(); }
        // Background gathers 1.5 s: barcodes trickle in six at a time, and a fuller batch is one fewer of Apple's twenty.
        else { var due = Date.now() + (pr === GROUP ? 800 : RANK[lane(pr)] >= 1 ? 120 : 1500);   // an on-screen sleeve shortens a background wait
          if (!appleTimer || due < appleDue) { clearTimeout(appleTimer); appleDue = due; appleTimer = setTimeout(flushApple, due - Date.now()); } }
      });
    });
  }
  /* TWO OUT AT A TIME (1.0.2 perf). A fast scroll hydrated a screenful every
     120 ms and each became its own lookup of a few barcodes: a minute's
     twenty went on small batches (measured: 14 calls in 5 s) and the rest of
     the crate waited for the next minute. Now at most two barcode lookups are
     waiting or in flight; everything else gathers into the next one, up to
     forty codes, on-screen records first. */
  // Counted apart: background batches parked on the limiter must never hold an on-screen one behind them.
  var appleOut = { v: 0, b: 0 };
  function flushApple() {
    appleTimer = 0;
    appleQ.sort(function (x, y) { return RANK[lane(y.pr)] - RANK[lane(x.pr)]; });
    var vis = appleQ.length && RANK[lane(appleQ[0].pr)] >= 1;
    if (appleOut[vis ? 'v' : 'b'] >= 2) return;
    var batch = [], codes = [], room = appleQ.length && lane(appleQ[0].pr) === 'high' ? UPC_HIGH : UPC_N;
    while (appleQ.length && codes.length + appleQ[0].upcs.length <= room) {
      var b0 = appleQ.shift(); batch.push(b0);
      b0.upcs.forEach(function (u) { if (/^\d{8,14}$/.test(u) && codes.indexOf(u) < 0) codes.push(u); });
    }
    if (!batch.length && appleQ.length) { batch.push(appleQ.shift()); codes = batch[0].upcs.slice(0, room); }
    if (appleQ.length) appleTimer = setTimeout(flushApple, 120);
    if (!batch.length) return;
    if (!codes.length) { batch.forEach(function (b) { b.res(null); }); return; }
    // The batch goes in the most urgent lane any of its records asked for.
    // At least the normal lane: one call fills up to forty sleeves, worth more than any other background request.
    var best = 'normal', seen = false; batch.forEach(function (b) { var l = lane(b.pr); if (RANK[l] > RANK[best]) best = l; if (RANK[l] >= 1) seen = true; });
    var side = seen ? 'v' : 'b'; appleOut[side]++;
    var done = function () { appleOut[side]--; if (appleQ.length && !appleTimer) flushApple(); };
    itunes('lookup', { upc: codes.join(',') }, { l: best, t: 'art', v: seen }).then(function (j) {
      done();
      var full = !!j && (j.resultCount || 0) >= UPC_CAP;
      var rs = ((j && j.results) || []).filter(function (r) { return r.wrapperType === 'collection' && r.artworkUrl100; });
      var same = function (x, y) { return !!x && !!y && (x === y || x.indexOf(y) >= 0 || y.indexOf(x) >= 0); };
      batch.forEach(function (b) {
        var t = mk(b.item.name), a = mk(String(b.item.artist).split(/\s*,\s*/)[0]);
        if (!t) { b.res(null); return; }
        var cs = rs.filter(function (r) { var n = mk(r.collectionName); return n === t || n.indexOf(t) === 0 || t.indexOf(n) === 0; });
        /* A lone title match with a different artist is accepted only when the
           title is exact and not short: forty barcodes share one answer, and
           "AM" or "Ctrl" as a mere prefix of another record is somebody else's sleeve. */
        var hit = cs.filter(function (r) { return mk(r.collectionName) === t && same(mk(r.artistName), a); })[0] ||
          cs.filter(function (r) { return same(mk(r.artistName), a); })[0] ||
          (cs.length === 1 && mk(cs[0].collectionName) === t && t.length >= 6 ? cs[0] : null);
        b.res(hit || (full ? undefined : null));
      });
    }, function () { done(); batch.forEach(function (b) { b.res(undefined); }); });
  }
  function cachedArtwork(item) { var hit = cacheGet('art2:' + item.kind + ':' + artworkKey(item.artist, item.name)); return hit && hit.url; }
  function resolveArtwork(item, priority, barcodeOnly) {
    var key = item.kind + ':' + artworkKey(item.artist, item.name), hit = cachedArtwork(item);
    if (hit) return Promise.resolve(hit);
    // A barcode-only warm-up in flight: if it could not ask, an on-screen caller goes on (a genuine miss is held 10 s by retryAfter).
    if (artworkJobs[key]) return artworkJobs[key].bo && !barcodeOnly ? artworkJobs[key].then(function (u) { return u || resolveArtwork(item, priority); }) : artworkJobs[key];
    if (retryAfter[key] > Date.now()) return Promise.resolve(null);
    // Barcode first (a share of one batched call); the name search only for what is on screen and had no barcode match.
    var noCode = cacheGet('bm:' + key);
    if (noCode && barcodeOnly) return Promise.resolve(null);
    // pumpUpc already asks an unanswered barcode twice before undefined reaches here.
    var job = item.kind === 'album' ? (noCode ? Promise.resolve(null) : viaBarcode(item, priority)).then(function (c) {
      if (c) return c;
      if (c === null && !noCode) cacheSet('bm:' + key, 1, TTL);   // undefined = could not ask: not remembered
      return barcodeOnly ? c : pickAlbum(item.name, item.artist, priority || false);
    }) :
      itunes('search', { media: 'music', entity: 'song', limit: '50', term: termOf(item.artist, item.name) }, priority || false).then(function (j) {
        /* Featured artists are joined into the stored artist ("A, B") where
           Apple credits the main one: the first artist and the folded title. */
        var wa = mk(String(item.artist || '').split(/\s*,\s*/)[0]), wt = mk(item.name);
        if (!wt) return null;
        return ((j && j.results) || []).find(function (t) { return mk(t.trackName) === wt && (!wa || mk(t.artistName).indexOf(wa) >= 0); });
      });
    artworkJobs[key] = job.then(function (c) {
      var url = c && c.artworkUrl100;
      if (isApple(url)) { cacheSet('art2:' + key, { url: url }); return url; }
      if (c !== undefined) retryAfter[key] = Date.now() + 10000;   // could not ask: the next pass may ask at once
      return null;
    }, function () { retryAfter[key] = Date.now() + 10000; return null; }).then(function (url) { delete artworkJobs[key]; return url; });
    artworkJobs[key].bo = !!barcodeOnly;
    return artworkJobs[key];
  }
  Rights.rememberArtwork = rememberArtwork;
  /* Games know their whole deal up front: name every record now so its Apple
     sleeve is looked up before the round that shows it. */
  /* Returns a promise of the lookups (Kit.ready waits on it; others ignore it). */
  Rights.warmArtwork = function (list, priority) {
    var jobs = [];
    (list || []).forEach(function (r) {
      if (!r) return;
      // A song with no album named is looked up as the song (its sleeve is its album's).
      var song = r.kind === 'song' && !r.album, name = r.album || r.name || r.title;
      if (!name || !r.artist) return;
      var item = { name: name, artist: r.artist, art: r.art, kind: song ? 'song' : 'album' };
      rememberArtwork(item, item.kind);
      jobs.push(resolveArtwork(item, priority).catch(function () { return null; }));
    });
    return Promise.all(jobs);
  };
  Rights.cachedArtwork = function (artist, name) { return cachedArtwork({artist: artist, name: name, kind: 'album'}); };
  var pendingImages = new Set(), activeImages = new WeakMap();
  /* A sleeve whose record is not in the crate (Up next, the shelf, a rating
     made on another device and not yet merged): the row it sits in carries the
     record as data-rate JSON, so the name and artist come from there. */
  function fromRow(img) {
    try {
      var host = img.closest && img.closest('[data-rate]');
      if (!host) return null;
      var m = JSON.parse(host.getAttribute('data-rate'));
      rememberArtwork(m);   // same reading of album/song fields as everywhere else
      var album = m && (m.album_name || m.albumName || (typeof m.album === 'string' ? m.album : ''));
      return (m && named[artworkKey(m.album_artist || m.artist, album || m.name)]) || null;
    } catch (e) { return null; }
  }
  function hydrate(img) {
    if (!img.isConnected) return;
    rememberLocal();
    var source = img.getAttribute('data-dz'), coverKey = img.getAttribute('data-cover-key');
    var item = records[sourceKey(source)] || named[coverKey] || fromRow(img);
    if (!item) return;
    var token = source || coverKey;
    if (activeImages.get(img) === token) return;
    activeImages.set(img, token);
    // On screen (the observer's 200px margin): the normal lane, ahead of background warm-ups.
    resolveArtwork(item, { l: 'normal', t: 'art' }).then(function (url) {
      if (activeImages.get(img) !== token) return;
      activeImages.delete(img);
      if (!url || !img.isConnected || (img.getAttribute('data-dz') || img.getAttribute('data-cover-key')) !== token) return;
      pendingImages.delete(img);
      if (visibility) visibility.unobserve(img);
      img.removeAttribute('srcset'); img.removeAttribute('data-dz'); img.removeAttribute('data-cover-key');
      img.src = art(url, img.id === 'detail-cover' ? 1000 : 320);
      img.style.visibility = ''; img.style.opacity = '';
    });
  }
  var visibility = typeof IntersectionObserver === 'function' ? new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) { if (entry.isIntersecting) hydrate(entry.target); });
  }, { rootMargin: '900px 0px' }) : null;   // a screen ahead: the next sleeves are asked before the thumb gets there
  function scheduleImage(img) {
    pendingImages.add(img);
    if (visibility) visibility.observe(img); else hydrate(img);
  }
  function retryImages() {
    pendingImages.forEach(function (img) {
      if (!img.isConnected) { pendingImages.delete(img); if (visibility) visibility.unobserve(img); return; }
      var box = img.getBoundingClientRect();
      if (box.width && box.height && box.bottom > -900 && box.top < innerHeight + 900) hydrate(img);
    });
  }
  /* Records named by a server answer (somebody's profile, a feed) after their
     sleeves were drawn: on-screen blanks are asked again on the next frame, not 10 s later. */
  var soonT = 0;
  function soonRetry() { if (!soonT && pendingImages.size) soonT = setTimeout(function () { soonT = 0; retryImages(); }, 60); }
  // 1.0.1: every 10 s, not 30: a cover missed in the first minute came back a minute later.
  // Only on-screen pending sleeves are asked again, and a repeat search is a URL-cache hit.
  setInterval(function () { if (pendingImages.size && !document.hidden) retryImages(); }, 10000);
  /* AT LAUNCH, QUIETLY (build 6): every record in the crate (albums, and the
     albums of rated and liked songs), newest first, through the barcode
     batches in the background lane: a few hundred records is a handful of
     Apple calls, so Ratings, Records, Home and Favourites draw from the cache.
     Barcode only: the name searches stay for sleeves actually on screen. */
  /* 1.0.2 perf: the warm-up now starts at 1.2 s (it waited 3 s, behind For
     You's own warm-up, which then had the minute), goes best-scored first (the
     Ratings grid's first screen) then newest, and comes back: a pass whose
     barcode route could not answer (a cold edge under Deezer's quota) is asked
     again 3 s later, then passes follow 12, 28 and 60 s apart; records with no barcode at all get Apple's name
     search in the background lane, a few at a time, so a sleeve scrolled to
     later is already there. While it runs, background work keeps out of the
     way (lowCap): one barcode lookup fills forty sleeves. */
  var warming = 0, namedOnce = Object.create(null);
  function crateItems() {
    var all = [], seen = {};
    try {
      ['crate_albums_v1', 'crate_songs_v1', 'crate_liked_songs_v1'].forEach(function (k, i) {
        var saved = JSON.parse(localStorage.getItem(k) || '{}');
        Object.keys(saved).forEach(function (id) {
          var r = saved[id]; if (!r || r.custom || isApple(r.art) || /^data:/.test(String(r.art || '')) || /^(cs_|ua-|ut-|us-)/.test(String(r.albumId || id))) return;
          var name = i ? (r.albumName || r.album_name || (typeof r.album === 'string' ? r.album : '') || (r.album && r.album.name)) : r.name;
          var artist = String(r.album_artist || r.artist || '');
          if (!name || !artist) return;
          var item = { kind: 'album', name: name, artist: artist }, dzid = String(i ? (r.albumId || (r.album && r.album.id) || '') : (r.id || id));
          if (/^\d{1,12}$/.test(dzid)) item.dz = dzid;
          var k2 = artworkKey(artist, name); if (seen[k2]) return; seen[k2] = 1;
          var t = r.ratedAt || r.savedAt || r.date; item.t = typeof t === 'number' ? t : (Date.parse(t) || 0);
          item.s = i ? 0 : +r.score || 0;
          all.push(item);
        });
      });
    } catch (e) {}
    all.sort(function (a, b) { return b.t - a.t; });
    // The 24 best-scored first (what the Ratings grid opens on), then newest first.
    var top = all.slice().sort(function (a, b) { return b.s - a.s; }).slice(0, 24);
    return top.concat(all.filter(function (x) { return top.indexOf(x) < 0; }));
  }
  function warmCrate(pass) {
    var left = crateItems().filter(function (item) { return !cachedArtwork(item); });
    if (!left.length) { if (pass === 1) firstPassDone(); return; }
    var named = 0;
    warming++;
    var asked = 0;
    Promise.all(left.map(function (item) {
      var noCode = cacheGet('bm:album:' + artworkKey(item.artist, item.name));
      // From the second pass, records with no barcode: Apple's name search, background lane, eight a pass.
      /* Once per record per launch (1.0.2 artwork): the passes went on only to 4 (~100 s), so a
         record whose barcode Apple files under another edition (38 of 65 still blank at 60 s in a
         587-record library; Apple has them by name) stayed blank until scrolled to. Passes now go on
         a minute apart while they still name something: at most one search per such record. */
      var nk = artworkKey(item.artist, item.name);
      if (noCode && pass >= 2 && named < 8 && !namedOnce[nk]) { namedOnce[nk] = 1; named++; return resolveArtwork(item, 'low', false); }
      return resolveArtwork(item, 'low', true).then(function (u) { if (!u && !cacheGet('bm:album:' + artworkKey(item.artist, item.name))) asked++; return u; });
    }).map(function (p) { return p.catch(function () {}); })).then(function () {
      warming--;
      // Barcodes our route could not answer (a cold edge): the next pass in 3 s, not 12.
      if (pass === 1 && asked) { firstPassDone(); setTimeout(function () { warmCrate(2); }, 3000); return; }
      if (pass === 1) firstPassDone();
      if (pass < 4) setTimeout(function () { warmCrate(pass + 1); }, [0, 12000, 28000, 60000][pass]);
      else if (named) setTimeout(function () { warmCrate(pass + 1); }, 60000);
    });
  }
  setTimeout(function () { warmCrate(1); }, 1200);
  // While sleeves wait on screen or the crate warm-up is out, background work gets 6 (not 10) of the minute.
  lowCap = function () { return pendingImages.size || warming ? MAX - 14 : CAP.low; };
  window.addEventListener('online', retryImages);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) retryImages(); });

  /* BEFORE THE DOM, NOT AFTER IT. The observer below cannot promise the swap
     happens before the fetch: an <img> whose src is set before it is attached
     starts loading at once, and parser timing varies by engine (the rights test
     caught a real request). So a Deezer image url is rewritten on its way in:
     every innerHTML / outerHTML / insertAdjacentHTML string, every img.src and
     every setAttribute('src'). The blank keeps the original in its fragment
     (#dz=…), which costs no request and lets fixImg still find the record. */
  /* Stops at & and \ as well: inside HTML-escaped JSON (data-rate='{"art":
     "…&quot;,…}') the url ended at &quot; and the match ate the fields after
     it, so the row's JSON no longer parsed (taps did nothing) or lost its artist. */
  var DZ_IMG = /https?:\/\/(?:[a-z0-9-]+\.)?dzcdn\.net\/[^"'\s)<>&\\]*|https?:\/\/cdn-images\.deezer\.com\/[^"'\s)<>&\\]*|https?:\/\/i\.scdn\.co\/image\/[^"'\s)<>&\\]*/g;
  /* A SLEEVE ALREADY FOUND IS DRAWN AT ONCE (1.0.2 perf). Every legacy sleeve
     went in as the blank, waited for the IntersectionObserver, then swapped:
     a warm start showed blank tiles for a beat even with every Apple url in
     the cache (measured: 0-56% of the Ratings grid at 1.5 s). Now a Deezer or
     Spotify url whose record's Apple sleeve is known goes in as that sleeve,
     at the size the caller asked for. Only as an image source (src=, img.src,
     setAttribute src): a url inside data-rate JSON is the record's own data
     and is left to the blank-and-fragment path. */
  var lastLocal = 0;
  function appleFor(u) {
    var now = Date.now(); if (now - lastLocal > 1000) { lastLocal = now; rememberLocal(); }
    var item = records[sourceKey(u)], a = item && cachedArtwork(item);
    if (!a) return null;
    var m = u.match(/\/(\d+)x\1-/), px = m ? +m[1] : /ab67616d00001e02/.test(u) ? 300 : /ab67616d00004851/.test(u) ? 64 : /ab67616d0000b273/.test(u) ? 640 : 320;
    return art(a, Math.max(64, Math.min(px, 1000)));
  }
  function scrub(v, direct) {
    if (typeof v !== 'string' || (v.indexOf('dzcdn') < 0 && v.indexOf('cdn-images.deezer') < 0 && v.indexOf('i.scdn.co') < 0)) return v;
    return v.replace(DZ_IMG, function (u, at, all) {
      var asSrc = direct || /\bsrc=["']$/.test(all.slice(Math.max(0, at - 6), at));
      return (asSrc && appleFor(u)) || BLANK + '#dz=' + encodeURIComponent(u);
    });
  }
  (function patch() {
    function wrapSetter(proto, prop) {
      var d = Object.getOwnPropertyDescriptor(proto, prop);
      if (!d || !d.set) return;
      Object.defineProperty(proto, prop, { configurable: true, enumerable: d.enumerable, get: d.get,
        set: function (v) { d.set.call(this, scrub(v)); } });
    }
    wrapSetter(Element.prototype, 'innerHTML');
    wrapSetter(Element.prototype, 'outerHTML');
    var d0 = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
    if (d0 && d0.set) Object.defineProperty(HTMLImageElement.prototype, 'src', { configurable: true, enumerable: d0.enumerable, get: d0.get,
      set: function (v) { d0.set.call(this, scrub(v, true)); } });
    var iah = Element.prototype.insertAdjacentHTML;
    Element.prototype.insertAdjacentHTML = function (pos, html) { return iah.call(this, pos, scrub(html)); };
    var sa = Element.prototype.setAttribute;
    Element.prototype.setAttribute = function (name, value) {
      return sa.call(this, name, (name === 'src' || name === 'style' || name === 'srcset') ? scrub(String(value), name === 'src') : value);
    };
  })();

  function fixImg(img) {
    var s = img.getAttribute('src') || '';
    var fragment = s.indexOf(BLANK + '#dz=');
    if (fragment >= 0) {
      // Already blank (scrubbed on the way in): keep the original for the lookup.
      try { img.setAttribute('data-dz', decodeURIComponent(s.slice(fragment + BLANK.length + 4))); } catch (e) {}
      img.removeAttribute('srcset');
      img.setAttribute('src', BLANK);
      scheduleImage(img);
      return;
    }
    if (!isForeignArt(s)) {
      if (s === BLANK || (!s && (img.hasAttribute('data-cover-key') || (img.closest && img.closest('[data-rate]'))))) scheduleImage(img);
      else { activeImages.delete(img); img.removeAttribute('data-dz'); img.removeAttribute('data-cover-key'); }
      return;
    }
    img.setAttribute('data-dz', s);
    img.setAttribute('src', BLANK);
    if (img.srcset) img.removeAttribute('srcset');
    scheduleImage(img);
  }
  function sweep(root) {
    if (!root || root.nodeType !== 1) return;
    if (root.tagName === 'IMG') fixImg(root);
    var list = root.querySelectorAll ? root.querySelectorAll('img[src*="dzcdn"],img[src*="deezer"],img[src*="sleeve-blank"],img[data-cover-key]') : [];
    for (var i = 0; i < list.length; i++) fixImg(list[i]);
    if (root.style && isDeezerArt(root.style.backgroundImage)) root.style.backgroundImage = 'url("' + BLANK + '")';
  }
  new MutationObserver(function (muts) {
    muts.forEach(function (m) {
      if (m.type !== 'attributes') { for (var i = 0; i < m.addedNodes.length; i++) sweep(m.addedNodes[i]); return; }
      // An attribute change is checked on that element only: style changes on
      // every animated frame, and a subtree query per frame would cost.
      var t = m.target;
      if (t.tagName === 'IMG') fixImg(t);
      else if (t.style && t.style.backgroundImage && isDeezerArt(t.style.backgroundImage)) t.style.backgroundImage = 'url("' + BLANK + '")';
    });
  }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['src', 'style'] });
})();
