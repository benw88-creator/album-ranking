/* ================================================================
   VINALL PRO — everything a person sees of Pro. The arithmetic is in
   pro-core.js; this file draws it and threads it through the app.

   WHERE PRO SHOWS UP (and nowhere else — no popups, no banners):
     * view-pro          free: a landing built from the person's OWN data
                         (their Taste Type name, their record counts, their
                         profile wearing the looks); member: their Pro space
                         (Music DNA · Stats · Looks) and their membership.
     * #pro-pay          the subscription sheet, and the welcome after it.
     * Profile           the PRO badge on members' names (anyone's profile).
     * Settings          a membership row: status, manage, restore.
     * About You         the Music DNA entry (a preview for free accounts).
     * Shop              a Pro looks shelf beside the other cosmetics.
     * Discover          at most two prompts, inside Discover's own caps:
                         "your Taste Type is ready" once ever (free), and
                         "your Pressing is out" in the first week of a month
                         (members).
   A member is never shown an upgrade prompt: every placement switches to
   the member version.

   LICENCE RULES (strategy §2.2, §6.3), held by scripts/tests/pro.spec.mjs:
     * No album artwork and no previews on any Pro surface or the sheet.
       Records are named in text; every image here is drawn.
     * Analysis reads first-party ratings and CC0 Wikidata only.
     * `surface()` is the app or the Lab. Production web renders nothing.
     * No promotion to 13-17 accounts (they can still open Pro themselves).
     * Pro grants no Discs, spins, picks or multipliers.
   Only shipped features are offered. Pro minigames are NOT built yet and
   are deliberately absent from every benefit list.

   Entitlement: `pro_state()`. In the Lab the sheet's button calls
   `pro_mock_set()` (supabase/lab/pro-mock.sql) — no payment.
   ================================================================ */
(function () {
  'use strict';
  var C = window.ProCore;
  if (!C) return;

  var LAB = /(^|\.)vinall-lab[.-]|^localhost$|^127\.0\.0\.1$|\.localhost$/.test(location.hostname);
  var PRICE = { year: '£14.99', month: '£1.99', yearPerMonth: '£1.25', trialDays: 7 };
  /* Pro is hidden until 1.02 (owner, 2026-12-05): no surface shows unless a tester opts in with ?pro=1
     (remembered; ?pro=0 clears). Production already ships surface() off. */
  var PREVIEW = (function () { try { var q = new URLSearchParams(location.search).get('pro'); if (q === '1') localStorage.setItem('vinall_pro', '1'); if (q === '0') localStorage.removeItem('vinall_pro'); return localStorage.getItem('vinall_pro') === '1'; } catch (e) { return false; } })();
  // Production: Pro is OFF everywhere, native included (it ships in a later release). Lab host and localhost only.
  function surface() { return !!LAB && !(window.Native && Native.on); } // capacitor://localhost also matches LAB, hence the Native check
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function calm() { return !!(window.motionReduced && motionReduced()); }
  function signedIn() { return !!(window.Cloud && Cloud.isOn && Cloud.isOn()); }
  function user() { return window.Cloud && Cloud.getUser && Cloud.getUser(); }
  function minor() { var u = user(); return !!(u && u.user_metadata && u.user_metadata.age_band === '13-17'); }
  function albums() { return typeof loadAlbums === 'function' ? loadAlbums() : {}; }
  function songs() { return typeof loadSongs === 'function' ? loadSongs() : {}; }
  function rpc(name, args) { return Cloud.client().rpc(name, args || {}); }
  function day(t) { return t ? new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : ''; }
  function col(s) { var r = ['#e24b4a', '#e0603c', '#e08a3c', '#efb927', '#c8c344', '#a8c24a', '#6bbf68', '#4fb477']; return r[Math.max(0, Math.min(7, Math.floor((s - 30) / 9)))]; }
  function sign(d) { return d > 0 ? '+' + d : String(d); }
  function plural(n, w, p) { return n + ' ' + (n === 1 ? w : (p || w + 's')); }
  function go(v) { if (window.goToView) goToView(v); }
  function buzz(k) { if (window.buzz) window.buzz(k); }

  /* ---- entitlement -------------------------------------------------------- */
  var state = { pro: false, loaded: false };
  var _load = null;
  function load(force) {
    if (!signedIn()) { state = { pro: false, loaded: true }; return Promise.resolve(state); }
    if (_load && !force) return _load;
    _load = Promise.resolve(rpc('pro_state')).then(function (r) {
      if (r.error) throw r.error;
      state = Object.assign({ loaded: true }, r.data || {}); state.pro = !!state.pro;
      return state;
    }).catch(function (e) {
      if (!load._told && window.reportIssue) { load._told = 1; reportIssue('pro_state failed: ' + (e && e.message || e)); }
      state = { pro: false, loaded: true, off: true };
      return state;
    }).then(function (s) { paintMarks(); return s; });
    return _load;
  }
  function isPro() { return !!state.pro; }
  // Somebody who has been a member and is not now.
  function lapsed() { return !state.pro && !!state.status && state.status !== 'active'; }

  /* ---- data ----------------------------------------------------------------- */
  var _ix = null;
  function artistIndex() {
    return _ix || (_ix = fetch('/assets/pro-artists.json?v=1').then(function (r) { if (!r.ok) throw new Error('artists ' + r.status); return r.json(); })
      .then(C.index).catch(function () { _ix = null; return null; }));
  }
  function community(ids) {
    return window.YouUI && YouUI.community ? Promise.resolve(YouUI.community(ids)).catch(function () { return null; }) : Promise.resolve(null);
  }
  /* ONE Taste Type for every surface. About You, Discover and the Pro page
     must name the same type, so all of them read this, computed with the
     same inputs (the Wikidata set and community scores) and cached until
     the crate changes. quickType() is the synchronous read of the cache. */
  var _tt = null, _ttKey = '', _ttP = null;
  function crateKey(A) { var ks = Object.keys(A), t = 0; ks.forEach(function (k) { t = Math.max(t, A[k].ratedAt || A[k].savedAt || 0); }); return ks.length + ':' + t; }
  function typeNow() {
    var A = albums(), key = crateKey(A);
    if (_tt && _ttKey === key) return Promise.resolve(_tt);
    if (_ttP && _ttP.key === key) return _ttP;
    _ttP = Promise.all([artistIndex(), community(Object.keys(A))]).then(function (r) {
      _tt = C.tasteType(A, { index: r[0], community: r[1] }); _ttKey = key; _ttP = null; return _tt;
    });
    _ttP.key = key;
    return _ttP;
  }
  function quickType() { return _ttKey === crateKey(albums()) ? _tt : null; }

  /* ---- the drawn identity ---------------------------------------------------
     The signature is a silk ribbon: thin lines woven between two crossing
     curves, stroked with the one Pro spectrum. Drawn, never an image. */
  var _sid = 0;
  var SPECTRUM = [['0', '#6f98ff'], ['.3', '#9a88ff'], ['.55', '#d79bff'], ['.8', '#8fdcff'], ['1', '#6f98ff']];
  function grad(id, x2) {
    return '<linearGradient id="' + id + '" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="' + (x2 || 400) + '" y2="0">' +
      SPECTRUM.map(function (s) { return '<stop offset="' + s[0] + '" stop-color="' + s[1] + '"/>'; }).join('') + '</linearGradient>';
  }
  function ribbon(cls, n) {
    var id = 'prb' + (++_sid); n = n || 18;
    var A = [[-20, 150], [92, 24], [232, 236], [420, 58]], B = [[-20, 58], [128, 206], [272, -6], [420, 142]];
    function curve(t) {
      var p = A.map(function (a, i) { return (a[0] + (B[i][0] - a[0]) * t).toFixed(1) + ' ' + (a[1] + (B[i][1] - a[1]) * t).toFixed(1); });
      return 'M' + p[0] + ' C' + p[1] + ', ' + p[2] + ', ' + p[3];
    }
    var lines = '', glints = '';
    for (var i = 0; i < n; i++) {
      var t = i / (n - 1), d = curve(t), mid = Math.abs(i - (n - 1) / 2);
      // --i: lines draw in from the middle of the bundle outwards (pro.css).
      lines += '<path class="rb-l" pathLength="1" style="--i:' + mid.toFixed(1) + '" d="' + d + '" stroke="url(#' + id + ')" stroke-opacity="' + (0.22 + 0.6 * Math.sin(Math.PI * t)).toFixed(2) + '"/>';
      // Every third thread carries a bead of light along it, each on its own clock.
      if (i % 3 === 1) glints += '<path class="rb-g" pathLength="1" style="--i:' + i + '" d="' + d + '"/>';
    }
    return '<svg class="px-ribbon' + (cls ? ' ' + cls : '') + '" viewBox="0 0 400 200" preserveAspectRatio="none" aria-hidden="true"><defs>' + grad(id) + '</defs>' +
      '<g class="rb-drift">' + lines + glints + '</g></svg>';
  }
  function lockup(cls) { return '<span class="px-lock' + (cls ? ' ' + cls : '') + '"><b>VINALL</b><i>PRO</i></span>'; }
  // The loading state.
  function record(cls) { return '<div class="pro-rec' + (cls ? ' ' + cls : '') + '" aria-hidden="true"></div>'; }
  function badge(extra) { return '<span class="pro-badge' + (extra ? ' ' + extra : '') + '" title="VINALL Pro member">PRO</span>'; }

  /* The shape of how you rate. Eight spokes, one per pole of the four axes;
     each axis pushes its leaning pole out and pulls the other in, so a
     balanced account is a near-circle and a strong one has a real shape.
     Drawn from tt.axes and nothing else. */
  var PRINT_AX = [['range', 0], ['compass', -45], ['signal', -90], ['scale', -135]];
  function print(tt, mode) {
    var id = 'ppg' + (++_sid), cx = 170, cy = 128, R = 78, mini = mode === 'mini';
    var pts = [], labels = '';
    PRINT_AX.forEach(function (ax) {
      var a = tt && tt.axes && tt.axes[ax[0]], lean = a ? (a.pos - 50) / 50 : 0, P = C.POLES[ax[0]];
      [[ax[1], lean, P[1]], [ax[1] + 180, -lean, P[0]]].forEach(function (s) {
        var ang = s[0] * Math.PI / 180, l = s[1], r = R * (0.46 + 0.5 * Math.max(0, l) - 0.12 * Math.max(0, -l));
        pts.push({ ang: Math.atan2(Math.sin(ang), Math.cos(ang)), x: cx + r * Math.cos(ang), y: cy + r * Math.sin(ang), lean: l });
        if (!mini) {
          var c = Math.cos(ang), sn = Math.sin(ang), lx = cx + (R + 14) * c, ly = cy + (R + 14) * sn + 4 + (sn > .5 ? 6 : sn < -.5 ? -2 : 0);
          labels += '<text x="' + lx.toFixed(1) + '" y="' + ly.toFixed(1) + '" text-anchor="' + (c > .3 ? 'start' : c < -.3 ? 'end' : 'middle') + '"' + (a && a.clear && l > 0.08 && mode !== 'frost' ? ' class="on"' : '') + '>' + esc(s[2]) + '</text>';
        }
      });
    });
    pts.sort(function (p, q) { return p.ang - q.ang; });
    // A closed Catmull-Rom through the eight points, as cubic Béziers.
    var d = 'M' + pts[0].x.toFixed(1) + ' ' + pts[0].y.toFixed(1), N = pts.length;
    for (var i = 0; i < N; i++) {
      var p0 = pts[(i - 1 + N) % N], p1 = pts[i], p2 = pts[(i + 1) % N], p3 = pts[(i + 2) % N];
      d += ' C' + (p1.x + (p2.x - p0.x) / 6).toFixed(1) + ' ' + (p1.y + (p2.y - p0.y) / 6).toFixed(1) + ', ' + (p2.x - (p3.x - p1.x) / 6).toFixed(1) + ' ' + (p2.y - (p3.y - p1.y) / 6).toFixed(1) + ', ' + p2.x.toFixed(1) + ' ' + p2.y.toFixed(1);
    }
    var rings = [.46, .72, 1].map(function (k) { return '<circle class="pp-ring" cx="' + cx + '" cy="' + cy + '" r="' + (R * k).toFixed(1) + '"/>'; }).join('');
    var spokes = mini ? '' : PRINT_AX.map(function (ax) { var a = ax[1] * Math.PI / 180, c = Math.cos(a) * R, s = Math.sin(a) * R; return '<line class="pp-spoke" x1="' + (cx - c).toFixed(1) + '" y1="' + (cy - s).toFixed(1) + '" x2="' + (cx + c).toFixed(1) + '" y2="' + (cy + s).toFixed(1) + '"/>'; }).join('');
    var dots = pts.filter(function (p) { return p.lean > 0.08; }).map(function (p) { return '<circle class="pp-dot" cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="2.6"/>'; }).join('');
    var vb = mini ? (cx - R - 4) + ' ' + (cy - R - 4) + ' ' + (2 * R + 8) + ' ' + (2 * R + 8) : '0 22 340 222';
    return '<svg class="px-print' + (mode ? ' ' + mode : '') + (mini ? ' de-print' : '') + '" viewBox="' + vb + '" role="img" aria-label="The shape of how you rate">' +
      '<defs>' + grad(id, 340) + '</defs>' + rings + spokes +
      '<g class="pp-g"><path class="pp-fill" d="' + d + '" fill="url(#' + id + ')"/><path class="pp-edge" d="' + d + '" stroke="url(#' + id + ')"/>' + (mode === 'frost' ? '' : dots) + '</g>' + labels + '</svg>';
  }
  // Twenty ticks round a ring, one per album, toward a Taste Type.
  function progress(n, of) {
    var id = 'ptg' + (++_sid), t = '';
    for (var i = 0; i < of; i++) {
      var a = (i / of) * 2 * Math.PI - Math.PI / 2, c = Math.cos(a), s = Math.sin(a);
      t += '<line class="tk' + (i < n ? ' on' : '') + '"' + (i < n ? ' stroke="url(#' + id + ')"' : '') + ' x1="' + (c * 62).toFixed(1) + '" y1="' + (s * 62).toFixed(1) + '" x2="' + (c * 74).toFixed(1) + '" y2="' + (s * 74).toFixed(1) + '"/>';
    }
    return '<svg viewBox="-84 -84 168 168" aria-hidden="true"><defs><linearGradient id="' + id + '" gradientUnits="userSpaceOnUse" x1="-80" y1="-80" x2="80" y2="80">' +
      SPECTRUM.slice(0, 4).map(function (s) { return '<stop offset="' + s[0] + '" stop-color="' + s[1] + '"/>'; }).join('') + '</linearGradient></defs>' + t +
      '<text class="pg-n" x="0" y="10" text-anchor="middle">' + Math.min(n, of) + '</text><text class="pg-of" x="0" y="30" text-anchor="middle">OF ' + of + ' ALBUMS</text></svg>';
  }
  /* The membership card: the member's object. The same card the
     activation flies into the top of the Pro page. */
  function planName(s) { return /month/.test((s || state).product || '') ? 'Monthly' : 'Yearly'; }
  function mcard(o) {
    o = o || {};
    var s = state;
    return '<div class="px-mcard' + (o.cls ? ' ' + o.cls : '') + '" role="group" aria-label="Your VINALL Pro membership">' + ribbon() +
      '<i class="mc-foil" aria-hidden="true"></i><i class="mc-glare" aria-hidden="true"></i>' +
      '<div class="mc-top">' + lockup() + '<small>Member</small></div>' +
      '<p class="mc-name">' + esc(o.name || me().name) + '</p>' +
      '<div class="mc-meta"><span>Member since<b>' + esc(o.since || day(s.since || s.updated_at) || 'today') + '</b></span>' +
      '<span>' + planName() + ' plan<b>' + (s.will_renew === false ? 'Ends ' : 'Renews ') + esc(day(s.expires_at)) + '</b></span></div></div>';
  }
  /* The card answers a finger. At rest it floats on its own (pro.css,
     mcFloat). Pressed, or under a mouse, it tilts toward the pointer and the
     foil and glare follow; let go and it springs back flat, then floats again.
     The tilt is four registered custom properties, so the spring is a CSS
     transition, not a loop. The activation's card belongs to the activation.
     touch-action: pan-y keeps vertical scrolling on a phone: a sideways drag
     tilts, a vertical one scrolls (and cancels the tilt). */
  var _held = null;
  function cardAt(e) {
    var c = e.target && e.target.closest && e.target.closest('.px-mcard');
    return c && !c.closest('#pro-act') && !calm() ? c : null;
  }
  function aim(c, e) {
    // A rough rect is fine here: it only turns the pointer into a 0..1 position.
    var r = c.getBoundingClientRect();
    var x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    c.style.setProperty('--rx', ((0.5 - y) * 16).toFixed(2) + 'deg');
    c.style.setProperty('--ry', ((x - 0.5) * 20).toFixed(2) + 'deg');
    c.style.setProperty('--gx', (x * 100).toFixed(1) + '%');
    c.style.setProperty('--gy', (y * 100).toFixed(1) + '%');
  }
  function hold(c, e) { if (_held && _held !== c) letGo(_held); _held = c; c.classList.remove('back'); c.classList.add('held'); aim(c, e); }
  function letGo(c) {
    if (!c) return;
    if (_held === c) _held = null;
    c.classList.remove('held'); c.classList.add('back');
    ['--rx', '--ry', '--gx', '--gy'].forEach(function (p) { c.style.removeProperty(p); });
    clearTimeout(c._back); c._back = setTimeout(function () { c.classList.remove('back'); }, 950);
  }
  document.addEventListener('pointerdown', function (e) {
    var c = cardAt(e); if (!c) return;
    hold(c, e); buzz('select');
  }, { passive: true });
  document.addEventListener('pointermove', function (e) {
    if (_held) { if (e.pointerType !== 'mouse' || e.buttons || _held._hover) aim(_held, e); return; }
    if (e.pointerType !== 'mouse') return;
    var c = cardAt(e); if (c) { hold(c, e); c._hover = true; }
  }, { passive: true });
  ['pointerup', 'pointercancel'].forEach(function (t) {
    document.addEventListener(t, function (e) { if (_held && !(e.pointerType === 'mouse' && _held._hover)) letGo(_held); }, { passive: true });
  });
  document.addEventListener('pointerout', function (e) {
    var c = _held; if (!c || e.pointerType !== 'mouse') return;
    if (!e.relatedTarget || !c.contains(e.relatedTarget)) { c._hover = false; letGo(c); }
  }, { passive: true });

  var ICON = {
    dna: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.4"/><path d="M12 3v3.2M21 12h-3.2M12 21v-3.2M3 12h3.2"/></svg>',
    stats: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 16.5l4.8-5 3.8 3.2 5.6-7.4 2.8 2.8"/><path d="M3 20.5h18"/></svg>',
    look: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="10" r="3"/><path d="M6.6 17.8c1.3-2.1 3.2-3.2 5.4-3.2s4.1 1.1 5.4 3.2"/></svg>',
    lock: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5.5" y="10.5" width="13" height="9.5" rx="2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/></svg>',
    check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.2 4.2L19 7"/></svg>',
    arrow: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>'
  };
  // The three benefits, said once, used everywhere (sheet, landing, Settings).
  // Short lines for the sheet, where every line costs a scroll.
  var SHORT = { dna: 'Your Taste Type and the artist you rate like.', stats: 'Every change of mind, and a report each month.', look: 'Backgrounds, vinyl rings and name finishes.' };
  var BENEFITS = [
    { k: 'dna', title: 'Music DNA', line: 'Your Taste Type on four measured axes, and the artist you rate like. Every claim shows its working.' },
    { k: 'stats', title: 'Deeper stats', line: 'Every change of mind on one timeline, and a new Monthly Pressing on the 1st.' },
    { k: 'look', title: 'Profile perks', line: 'Moving backgrounds, vinyl rings and name finishes. Drawn by VINALL, for members only.' }
  ];

  /* ---- Music DNA: Taste Type ------------------------------------------------ */
  var AXIS = { range: 'Range', compass: 'Compass', signal: 'Signal', scale: 'Scale' };
  function fader(a, key, mode) {
    var P = C.POLES[key];
    if (!a) return '<div class="pf off"><div class="pf-h"><b>' + AXIS[key] + '</b><em>Not enough yet</em></div><div class="pf-t"><span>' + P[0] + '</span><i></i><span>' + P[1] + '</span></div></div>';
    var frost = mode === 'frost';
    var left = Math.min(a.pos, 50), width = Math.abs(a.pos - 50);
    return '<div class="pf' + (a.clear ? ' clear' : '') + (frost ? ' frost' : '') + '" style="--x:' + a.pos + '%;--l:' + left + '%;--w:' + width + '%">' +
      '<div class="pf-h"><b>' + AXIS[key] + '</b><em>' + (frost ? '' : esc(a.label)) + '</em></div>' +
      '<div class="pf-t"><span' + (!frost && a.clear && !a.lean ? ' class="on"' : '') + '>' + P[0] + '</span><i><s></s><u></u></i><span' + (!frost && a.clear && a.lean ? ' class="on"' : '') + '>' + P[1] + '</span></div>' +
      (frost ? '' : '<p>' + esc(a.evidence) + (a.source ? '<small>' + esc(a.source) + '</small>' : '') + '</p>') + '</div>';
  }
  function typeNotReady(tt) {
    var bits = [];
    if (tt.need) bits.push(plural(tt.need, 'more album'));
    if (tt.needArtists) bits.push(plural(tt.needArtists, 'more artist'));
    return 'Rate ' + bits.join(' and ') + ' and your Taste Type presses.';
  }
  function pending(tt) {
    return '<div class="px-prog">' + progress(tt.albums, 20) + '<p class="px-lede">' + esc(typeNotReady(tt)) + '</p></div>';
  }
  function typeCard(tt) {
    if (!tt.ready) return '<section class="px-card px-pending pro-rv"><div class="px-eyebrow">Taste Type</div>' + pending(tt) + '</section>';
    var t = tt.type, conf = Math.round(tt.confidence * 100);
    return '<section class="px-card px-type pro-rv">' +
      '<div class="px-type-top"><div><div class="px-eyebrow">' + (t.pressing ? 'Taste Type' : 'You press as') + '</div><h3 class="px-type-name">' + esc(t.name) + '</h3>' +
      '<p class="px-type-line">' + esc(t.line) + '</p></div></div>' + print(tt) +
      '<div class="px-faders">' + ['range', 'compass', 'signal', 'scale'].map(function (k) { return fader(tt.axes[k], k); }).join('') + '</div>' +
      '<p class="px-note">' + tt.albums + ' albums · ' + (conf >= 90 ? 'a solid read' : conf >= 70 ? 'a good read' : 'an early read') +
      '. A portrait of how you rate, not who you are. Each axis is measured against a typical VINALL account; within half a step of typical it reads Balanced.</p></section>';
  }

  /* ---- Music DNA: Which artist ------------------------------------------------ */
  function monogram(name) {
    var w = String(name || '').replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(function (x) { return x && !/^(the|a|an|and|of)$/i.test(x); });
    return ((w[0] || '?')[0] + (w.length > 1 ? w[w.length - 1][0] : '')).toUpperCase();
  }
  function artistCard(wa) {
    if (!wa) return '<section class="px-card px-pending pro-rv"><div class="px-eyebrow">You rate like</div><p class="px-lede">The artist reference set did not load. Pull to refresh in a moment.</p></section>';
    if (!wa.ready) {
      var bits = [];
      if (wa.need) bits.push(plural(wa.need, 'more album'));
      if (wa.needArtists) bits.push(plural(wa.needArtists, 'more artist'));
      if (!bits.length && wa.needMatched) bits.push(wa.needMatched + ' more by better-known artists');
      return '<section class="px-card px-pending pro-rv"><div class="px-eyebrow">You rate like</div><p class="px-lede">Rate ' + esc(bits.join(' and ')) + ' and VINALL names the artist your taste resembles.</p></section>';
    }
    var a = wa.top[0];
    return '<section class="px-card px-artist pro-rv">' +
      '<div class="px-eyebrow">You rate like</div>' +
      '<div class="px-artist-top"><span class="px-mono">' + esc(monogram(a.name)) + '</span><h3>' + esc(a.name) + '</h3></div>' +
      '<ol class="px-why">' + a.receipts.map(function (r) { return '<li><small>' + esc(r.k) + '</small><span>' + esc(r.t) + '</span></li>'; }).join('') + '</ol>' +
      (wa.star ? '<p class="px-pair"><span>You love</span><b>' + esc(wa.star.name) + '</b><span>You rate like</span><b>' + esc(a.name) + '</b></p>' : '') +
      '<div class="px-also"><small>Close behind</small>' + wa.top.slice(1).map(function (r) { return '<b>' + esc(r.name) + '</b>'; }).join('<i>·</i>') + '</div>' +
      '<p class="px-note">Read from ' + wa.matched + ' of your ' + wa.albums + ' albums, using genre, era, reach and origin from Wikidata. Artists you have rated three or more records by are left out: you already know you like them.</p></section>';
  }

  /* ---- Stats: Taste Timeline ------------------------------------------------- */
  function spark(steps) {
    if (!steps || steps.length < 2) return '';
    var W = 60, H = 20, pts = steps.map(function (s, i) { return (i * W / (steps.length - 1)).toFixed(1) + ',' + (H - (s / 100) * H).toFixed(1); }).join(' ');
    return '<svg class="px-spark" viewBox="-2 -2 ' + (W + 4) + ' ' + (H + 4) + '" aria-hidden="true"><polyline points="' + pts + '"/></svg>';
  }
  function moveRow(m) {
    return '<li><span class="mv-t"><b>' + esc(m.name) + '</b><small>' + esc(m.artist) + ' · ' + (m.days > 60 ? Math.round(m.days / 30) + ' months' : m.days + ' days') + '</small></span>' +
      spark(m.steps) + '<span class="mv-n"><i>' + m.from + '</i><b style="color:' + col(m.to) + '">' + m.to + '</b><s class="' + (m.d > 0 ? 'up' : 'down') + '">' + sign(m.d) + '</s></span></li>';
  }
  function timelineCard(tl) {
    if (!tl.moved) return '<section class="px-card px-pending pro-rv"><div class="px-eyebrow">Taste Timeline</div><p class="px-lede">Every re-rate keeps the old score. Change your mind about a few records and this becomes the story of how your taste moved.</p></section>';
    var st = tl.secondThoughts, lines = [];
    if (tl.inflation) lines.push('Your first marks went from <b>' + tl.inflation.from + '</b> (' + esc(tl.inflation.fromQ) + ') to <b>' + tl.inflation.to + '</b> (' + esc(tl.inflation.toQ) + ')' + (Math.abs(tl.inflation.d) < 3 ? ', so your scale has held.' : tl.inflation.d < 0 ? ': you are marking harder.' : ': you are marking more generously.'));
    if (tl.drift && Math.abs(tl.drift.to - tl.drift.from) >= 3) lines.push('The median record you meet moved from <b>' + tl.drift.from + '</b> to <b>' + tl.drift.to + '</b>.');
    return '<section class="px-card px-tl pro-rv"><div class="px-eyebrow">Taste Timeline</div>' +
      (st ? '<div class="px-figs"><div><b data-count="' + st.rate + '">' + st.rate + '</b><i>%</i><small>of older records re-rated</small></div><div><b>' + st.up + '<em class="up">↑</em> ' + st.down + '<em class="down">↓</em></b><small>grew on you · cooled</small></div><div><b>' + (st.avgMove || '–') + '</b><small>points per change of mind</small></div></div>' : '') +
      (lines.length ? '<p class="px-lede">' + lines.join(' ') + '</p>' : '') +
      (tl.climbers.length ? '<h4 class="px-h">Grew on you</h4><ul class="px-moves">' + tl.climbers.map(moveRow).join('') + '</ul>' : '') +
      (tl.fallers.length ? '<h4 class="px-h">Cooled on</h4><ul class="px-moves">' + tl.fallers.map(moveRow).join('') + '</ul>' : '') +
      (tl.anniversaries.length ? '<h4 class="px-h">A year on</h4><ul class="px-anniv">' + tl.anniversaries.map(function (a) {
        return '<li><b>' + esc(a.name) + '</b> <small>' + esc(a.artist) + '</small><span>' + plural(a.years, 'year') + ' ago you gave it ' + a.then + (a.now !== a.then ? '. It is ' + a.now + ' now.' : '. Still ' + a.now + '.') + '</span></li>';
      }).join('') + '</ul>' : '') +
      (!tl.ready ? '<p class="px-note">' + tl.considered + ' of your changes of mind came 30 or more days apart. From 10, the long-run reads settle.</p>' : '') + '</section>';
  }

  /* ---- Stats: The Monthly Pressing ------------------------------------------- */
  var _sel = null;
  function issue(p, live) {
    var N = p.numbers, out = [], n = 0;
    function part(t, b) { n++; out.push('<div class="mp-part"><span>' + String(n).padStart(2, '0') + '</span><div><h5>' + esc(t) + '</h5>' + b + '</div></div>'); }
    if (p.quiet) part('A quiet month', '<p>Fewer than five ratings. Quiet months are part of the record too.</p>');
    if (p.top.length) part('Top of the month', '<ol class="mp-list">' + p.top.map(function (r) { return '<li><b>' + esc(r.name) + '</b><small>' + esc(r.artist) + '</small><i>' + r.s + '</i></li>'; }).join('') + '</ol>');
    if (p.moves.length) part('Minds changed', '<ol class="mp-list">' + p.moves.map(function (r) { return '<li><b>' + esc(r.name) + '</b><small>' + esc(r.artist) + '</small><i>' + r.from + '→' + r.s + '</i></li>'; }).join('') + '</ol>');
    if (p.type && p.type.ready && p.type.type) part('Taste Type at month end', '<p><b>' + esc(p.type.type.name) + '</b>' + (p.typeChanged ? ', moving on from ' + esc(p.typeChanged.from) + '.' : '.') + '</p>');
    if (p.artist && p.artist.ready) part('You rated like', '<p><b>' + esc(p.artist.top[0].name) + '</b>, with ' + p.artist.top.slice(1).map(function (r) { return esc(r.name); }).join(' and ') + ' close behind.</p>');
    if (p.contrarian) part('Your hot take', '<p><b>' + esc(p.contrarian.name) + '</b>: you gave it ' + p.contrarian.s + ', the room averages ' + p.contrarian.room + ' across ' + p.contrarian.n + ' people.</p>');
    if (p.only) part('You might be the only one', '<p>Nobody else on VINALL has rated <b>' + esc(p.only.name) + '</b>. You gave it ' + p.only.s + '.</p>');
    part(live ? 'Before the month closes' : 'For next month', '<p>' + esc(p.nudge) + '</p>');
    return '<article class="mp-sleeve' + (live ? ' live' : '') + '"><i class="mp-cut" aria-hidden="true"></i>' +
      '<header><small>The Monthly Pressing · No. ' + String(p.issue).padStart(2, '0') + '</small><h4>' + esc(p.label) + '</h4><code>' + esc(p.matrix) + (live ? ' · still pressing' : '') + '</code></header>' +
      '<div class="mp-nums"><div><b>' + N.albums + '</b><small>albums</small></div><div><b>' + N.songs + '</b><small>songs</small></div><div><b>' + N.changed + '</b><small>re-rated</small></div><div><b>' + (N.avg == null ? '–' : N.avg) + '</b><small>avg mark</small></div></div>' +
      out.join('') + '</article>';
  }
  function pressingCard(list) {
    if (!list.length) return '<section class="px-card px-pending pro-rv"><div class="px-eyebrow">The Monthly Pressing</div><p class="px-lede">Your first issue presses at the end of a month you rate in.</p></section>';
    var now = new Date(), curKey = now.getFullYear() * 12 + now.getMonth();
    var cur = list.filter(function (p) { return p.key === _sel; })[0] || list[0];
    return '<section class="px-card px-mp pro-rv"><div class="px-eyebrow">The Monthly Pressing</div>' +
      '<div class="mp-spines" role="tablist" aria-label="Issues">' + list.map(function (p) {
        return '<button type="button" role="tab" aria-selected="' + (p.key === cur.key) + '" data-mp="' + p.key + '"><b>' + esc(p.label.split(' ')[0].slice(0, 3)) + '</b><small>' + p.y + '</small></button>';
      }).join('') + '</div>' + issue(cur, cur.key === curKey) + '</section>';
  }

  /* ---- Profile perks ---------------------------------------------------------- */
  // Keys are stored on profiles.pro_look: rename the label, never the key.
  var LOOKS = {
    bg: { title: 'Background', items: { grooves: 'Groove rings', lacquer: 'Lacquer', leak: 'Light leak' } },
    vinyl: { title: 'Vinyl ring', items: { marbled: 'Oxblood marble', splatter: 'Splatter', glow: 'Glow', test: 'Test pressing' } },
    name: { title: 'Name finish', items: { foil: 'Gold leaf', riso: 'Risograph', neon: 'Neon', emboss: 'Embossed' } }
  };
  var DEMO = [{ bg: 'grooves', vinyl: 'marbled', name: 'foil' }, { bg: 'lacquer', vinyl: 'test', name: 'emboss' }, { bg: 'leak', vinyl: 'splatter', name: 'neon' }];
  function cleanLook(l) {
    var o = {};
    if (l && typeof l === 'object') Object.keys(LOOKS).forEach(function (k) { if (l[k] && LOOKS[k].items[l[k]]) o[k] = l[k]; });
    return o;
  }
  var _look = {};
  function me() { var w = window.Wallet && Wallet.get ? Wallet.get() : {}; return { name: w.username || 'you', av: w.avatar_url || '' }; }
  function profilePreview(L, withBadge, cls) {
    var m = me();
    return '<div class="px-prof prolook-bg-' + (L.bg || 'none') + (cls ? ' ' + cls : '') + '"><span class="pa-wrap' + (L.vinyl ? ' pro-vinyl pro-vinyl-' + L.vinyl : '') + '">' +
      (m.av ? '<img class="prof-avatar" src="' + esc(m.av) + '" alt="">' : '<span class="px-init">' + esc(String(m.name)[0].toUpperCase()) + '</span>') + '</span>' +
      '<span class="px-prof-n"><b class="' + (L.name ? 'pro-name-' + L.name : '') + '">' + esc(m.name) + '</b>' + (withBadge ? badge() : '') + '</span></div>';
  }
  function looksCard() {
    var L = _look;
    return '<section class="px-card px-looks pro-rv"><div class="px-eyebrow">Your look</div>' + profilePreview(L, true) +
      Object.keys(LOOKS).map(function (k) {
        return '<div class="lk-group"><h5>' + LOOKS[k].title + '</h5><div class="lk-row" role="radiogroup" aria-label="' + LOOKS[k].title + '">' +
          '<button type="button" role="radio" aria-checked="' + !L[k] + '" class="lk' + (!L[k] ? ' on' : '') + '" data-look="' + k + '" data-v=""><i class="lk-none"></i><span>None</span></button>' +
          Object.keys(LOOKS[k].items).map(function (v) {
            return '<button type="button" role="radio" aria-checked="' + (L[k] === v) + '" class="lk' + (L[k] === v ? ' on' : '') + '" data-look="' + k + '" data-v="' + v + '"><i class="lk-' + k + ' lk-' + k + '-' + v + '"></i><span>' + esc(LOOKS[k].items[v]) + '</span></button>';
          }).join('') + '</div></div>';
      }).join('') +
      '<p class="px-note">Shown on your profile wherever people see it in the app. If your membership ends they come off and your usual look returns.</p></section>';
  }

  /* ---- membership ------------------------------------------------------------- */
  function membershipCard() {
    var s = state;
    return '<section class="px-card px-member pro-rv" id="pro-membership"><div class="px-eyebrow">Your membership</div>' +
      '<dl class="px-dl"><div><dt>Plan</dt><dd>' + (/month/.test(s.product || '') ? 'Monthly · ' + PRICE.month + ' a month' : 'Yearly · ' + PRICE.year + ' a year') + '</dd></div>' +
      '<div><dt>' + (s.will_renew ? 'Renews' : 'Ends') + '</dt><dd>' + esc(day(s.expires_at)) + '</dd></div>' +
      (s.since ? '<div><dt>Member since</dt><dd>' + esc(day(s.since)) + '</dd></div>' : '') + '</dl>' +
      '<div class="px-actions"><button type="button" class="px-btn" data-pro-manage>Manage subscription</button><button type="button" class="px-link" data-pro-restore>Restore purchases</button></div>' +
      '<p class="px-note">Pro includes no Discs, spins or album picks, and nothing free in VINALL is ever moved behind it.</p></section>';
  }

  /* ---- free: the landing ----------------------------------------------------- */
  function priceLine() { return PRICE.trialDays + ' days free, then ' + PRICE.year + ' a year. Or ' + PRICE.month + ' a month.'; }
  function ctaLabel() { return lapsed() ? 'Rejoin Pro' : 'Try ' + PRICE.trialDays + ' days free'; }
  function chapter(eyebrow, title, line, body, cls) {
    return '<section class="pl-ch pro-rv' + (cls ? ' ' + cls : '') + '"><div class="pl-ch-h"><p class="px-eyebrow">' + eyebrow + '</p><h3>' + title + '</h3><p>' + esc(line) + '</p></div>' + body + '</section>';
  }
  function landing(tt, tl, months) {
    var named = tt.ready && tt.type && !tt.type.pressing ? tt.type : null;
    var head = lapsed()
      ? '<p class="pl-kicker">Your membership ended ' + esc(day(state.expires_at)) + '</p><h2 class="pl-h">Pick up where you left off.</h2><p class="pl-sub">Your Pressings and your look are waiting.</p>'
      : '<h2 class="pl-h">Go deeper into your music.</h2><p class="pl-sub">The shape of your taste, every change of mind on one timeline, and looks only members wear.</p>';
    var hero = '<div class="pl-hero pro-rv">' + ribbon() + lockup() + head +
      '<button type="button" class="px-cta" data-pro-pay>' + ctaLabel() + '</button><p class="pl-price">' + priceLine() + '</p></div>';

    // Music DNA: their real (free) type name and their real shape, quiet.
    // The working behind it is what membership opens.
    var dnaPanel = '<div class="pl-panel">' + (tt.ready
      ? '<div><p class="px-eyebrow">' + (named ? 'You press as' : 'Taste Type') + '</p><p class="pl-type">' + esc(named ? named.name : 'Still pressing') + '</p></div>' +
        print(tt, 'frost') + '<p class="pl-type-line">' + esc(tt.type.line) + '</p>' +
        '<div class="pl-art"><span>You rate like</span><b class="pl-redact" aria-label="Hidden"></b></div>' +
        '<p class="pl-lockline">' + ICON.lock + 'Your type is free. The working behind it is for members.</p>'
      : '<p class="px-eyebrow">Taste Type</p>' + pending(tt) + '<p class="pl-lockline">' + ICON.lock + 'Your type’s name is free once it presses.</p>') + '</div>';
    var dna = chapter('Music DNA', 'The shape of how you rate.', BENEFITS[0].line, dnaPanel, 'pl-split');

    // Deeper stats: counts from their own history, and the issues as sleeves.
    var sleeves = months.slice(0, 3).map(function (m, i) { return '<span class="pl-sleeve" style="--i:' + i + '"><small>No. ' + String(m.issue).padStart(2, '0') + '</small><b>' + esc(m.label.split(' ')[0]) + '</b></span>'; }).join('');
    var stats = chapter('Deeper stats', 'Every change of mind, kept.', BENEFITS[1].line,
      '<div class="pl-panel pl-prev-stats"><div class="pl-stack">' + (sleeves || '<span class="pl-sleeve" style="--i:0"><small>No. 01</small><b>Soon</b></span>') + '</div>' +
      '<div class="pl-counts"><div><b>' + tl.moved + '</b><small>' + (tl.moved === 1 ? 'change of mind' : 'changes of mind') + ' on record</small></div><div><b>' + months.length + '</b><small>' + (months.length === 1 ? 'Pressing' : 'Pressings') + ' ready to read</small></div></div></div>', 'pl-split');

    var perks = chapter('Profile perks', 'Looks only members wear.', BENEFITS[2].line,
      '<div class="pl-panel pl-perks">' + DEMO.map(function (L, i) { return profilePreview(L, true, 'pl-demo' + (i ? '' : ' on')); }).join('') + '</div>', 'pl-split');

    var close = '<section class="pl-close pro-rv"><h3>Try it on your own records.</h3><button type="button" class="px-cta" data-pro-pay>' + ctaLabel() + '</button><p class="pl-price">' + priceLine() + '</p>' +
      '<button type="button" class="px-link" data-pro-restore>Restore purchases</button></section>';
    return '<div class="pl">' + hero + dna + stats + perks + close + '</div>';
  }

  /* ---- member: the Pro space ------------------------------------------------- */
  var TABS = [['dna', 'Music DNA'], ['stats', 'Stats'], ['looks', 'Looks']];
  var _tab = 'dna';
  function memberHead() {
    return '<div class="pm-top">' + mcard() +
      '<nav class="px-tabs" role="tablist" aria-label="Pro">' + TABS.map(function (t) {
        return '<button type="button" role="tab" class="' + (t[0] === _tab ? 'on' : '') + '" aria-selected="' + (t[0] === _tab) + '" data-pro-tab="' + t[0] + '">' + t[1] + '</button>';
      }).join('') + '</nav></div>';
  }

  /* ---- the page --------------------------------------------------------------- */
  var _tok = 0, _demoT = 0, _io = null;
  async function render() {
    var host = $('pro-body'); if (!host) return;
    var tok = ++_tok;
    clearInterval(_demoT);
    if (!surface()) { host.innerHTML = ''; return; }
    if (!signedIn()) {
      host.innerHTML = '<div class="pl"><div class="pl-hero pro-rv">' + ribbon() + lockup() + '<h2 class="pl-h">Go deeper into your music.</h2><p class="pl-sub">Pro reads your own ratings, so it needs your account.</p><button type="button" class="px-cta" data-pro-signin>Sign in</button></div></div>';
      reveal(host); return;
    }
    if (!host.firstChild) host.innerHTML = '<div class="px-wait">' + record('px-wait-rec') + '</div>';
    var A = albums(), S = songs();
    var res = await Promise.all([load(), artistIndex(), community(Object.keys(A))]);
    if (tok !== _tok) return;
    var st = res[0], ix = res[1], comm = res[2];
    if (st.off) { host.innerHTML = '<div class="pl"><section class="px-card"><div class="px-eyebrow">VINALL Pro</div><p class="px-lede">Pro is not switched on for this server yet.</p></section></div>'; return; }
    if (st.pro) { try { var p = await Cloud.fetchProfile(user().id); _look = cleanLook(p && p.pro_look); } catch (e) {} if (tok !== _tok) return; }
    var tt = C.tasteType(A, { index: ix, community: comm });
    _tt = tt; _ttKey = crateKey(A);
    var tl = C.timeline(A);
    var ms = C.months(A, S).slice(0, 12).reverse(), prev = null;
    var list = ms.map(function (m) { var p = C.pressing(A, S, m.y, m.m, { community: comm, index: ix, prevType: prev }); prev = p.type; p.key = m.y * 12 + m.m; return p; }).reverse();
    if (!st.pro) {
      host.innerHTML = landing(tt, tl, list);
      startDemo(host);
    } else {
      var body = _tab === 'stats' ? timelineCard(tl) + pressingCard(list)
        : _tab === 'looks' ? looksCard()
        : typeCard(tt) + artistCard(ix ? C.whichArtist(A, ix) : null);
      host.innerHTML = '<div class="pm">' + memberHead() + '<div class="pm-body" data-tab="' + _tab + '">' + body + '</div>' + membershipCard() + endMock() + '</div>';
    }
    reveal(host);
    if (window.track) track('pro_view', { pro: !!st.pro, tab: st.pro ? _tab : 'landing' });
  }
  function endMock() { return LABQ && state.environment === 'lab-mock' ? '<p class="px-labline">Lab test membership. <button type="button" class="px-link" data-pro-end>End it</button></p>' : ''; }

  // Sections rise in as they arrive on screen; the dials settle from centre.
  function reveal(host) {
    var els = host.querySelectorAll('.pro-rv');
    if (calm() || !('IntersectionObserver' in window)) { els.forEach(function (e) { e.classList.add('in'); }); return; }
    if (_io) _io.disconnect();
    _io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); _io.unobserve(e.target); } });
    }, { rootMargin: '0px 0px -8% 0px' });
    els.forEach(function (e, i) { e.style.setProperty('--d', Math.min(i, 4) * 70 + 'ms'); _io.observe(e); });
  }
  // The perks preview turns through three finished looks while it is on screen.
  function startDemo(host) {
    var demos = host.querySelectorAll('.pl-demo'); if (demos.length < 2 || calm()) return;
    var i = 0;
    _demoT = setInterval(function () {
      if (!host.isConnected || document.hidden || window.currentMode !== 'pro') return;
      demos[i].classList.remove('on'); i = (i + 1) % demos.length; demos[i].classList.add('on');
    }, 3200);
  }

  /* ---- the subscription sheet --------------------------------------------------
     §9.1: name, length, what is included, the renewal price as the clearest
     price, Restore, Terms, Privacy. Yearly first. No artwork. In the Lab the
     button grants a test membership; nothing is charged. */
  var _plan = 'year';
  // Test controls (the Lab notice, ending a mock membership) only with ?lab=1.
  var LABQ = LAB && /[?&]lab=1\b/.test(location.search);
  function sheetBody() {
    var trial = _plan === 'year';
    return lockup() +
      '<h2 id="pro-pay-h" class="ps-h">Go deeper into your music.</h2>' +
      '<ul class="ps-list">' + BENEFITS.map(function (b) { return '<li><i>' + ICON[b.k] + '</i><div><b>' + b.title + '</b><p>' + esc(SHORT[b.k]) + '</p></div></li>'; }).join('') + '</ul>' +
      '<div class="ps-plans" role="radiogroup" aria-label="Plan">' +
      '<button type="button" role="radio" class="ps-plan' + (trial ? ' on' : '') + '" aria-checked="' + trial + '" data-plan="year"><small>Yearly</small><b>' + PRICE.year + '<i>/year</i></b><span>' + PRICE.yearPerMonth + ' a month · ' + PRICE.trialDays + ' days free</span></button>' +
      '<button type="button" role="radio" class="ps-plan' + (!trial ? ' on' : '') + '" aria-checked="' + !trial + '" data-plan="month"><small>Monthly</small><b>' + PRICE.month + '<i>/month</i></b><span>Cancel any time</span></button></div>' +
      '<button type="button" class="px-cta ps-buy" data-pro-buy>' + (trial ? 'Start free trial' : 'Subscribe for ' + PRICE.month + ' a month') + '</button>' +
      '<p class="ps-err" role="alert" hidden></p>' +
      '<p class="ps-fine">' + (trial ? PRICE.trialDays + ' days free, then ' + PRICE.year + ' a year.' : PRICE.month + ' a month.') + ' Renews until you cancel in your Apple ID settings, at least a day before it renews.' +
      (LABQ ? ' <b>Lab: no payment is taken.</b>' : '') + '</p>' +
      '<div class="ps-links"><button type="button" class="px-link" data-pro-restore>Restore</button><a class="px-link" href="/terms.html">Terms</a><a class="px-link" href="/privacy.html">Privacy</a></div>';
  }
  function sheet() {
    var m = $('pro-pay');
    if (!m) {
      m = document.createElement('div'); m.className = 'modal pro-sheet'; m.id = 'pro-pay';
      m.innerHTML = '<div class="modal-panel ps-panel" role="dialog" aria-modal="true" aria-labelledby="pro-pay-h">' + ribbon() + '<button class="modal-close" aria-label="Close">&times;</button><div class="ps-body"></div></div>';
      document.body.appendChild(m);
      m.addEventListener('click', function (ev) {
        if (ev.target === m || ev.target.closest('.modal-close')) { if (!_buying) closeSheet(); return; }
        var pl = ev.target.closest('[data-plan]');
        if (pl && pl.dataset.plan !== _plan && !_buying) { _plan = pl.dataset.plan; m.querySelector('.ps-body').innerHTML = sheetBody(); buzz('select'); }
      });
    }
    return m;
  }
  function openPay() {
    if (!surface()) return;
    if (isPro()) { open(); return; }
    var m = sheet(); _plan = 'year';
    m.querySelector('.ps-body').innerHTML = sheetBody();
    m.classList.add('open');
    if (window.track) track('pro_sheet', { from: window.currentMode || '' });
  }
  function closeSheet() { var m = $('pro-pay'); if (m) m.classList.remove('open'); }

  /* The purchase. In the app this is where StoreKit (via RevenueCat) goes:
     resolve { ok } only after Apple says the transaction succeeded,
     { cancelled } when the person backs out of Apple's sheet, { error }
     otherwise. VINALL never draws its own payment confirmation. */
  function purchase(plan) {
    if (!LAB) return Promise.resolve({ unavailable: true });
    return Promise.resolve(rpc('pro_mock_set', { p_on: true, p_days: plan === 'year' ? 365 : 31 }))
      .then(function (r) { return r.error ? { error: r.error } : { ok: true }; }, function (e) { return { error: e }; });
  }
  var _buying = false;
  async function buy(btn) {
    if (!signedIn()) { closeSheet(); if (window.Cloud && Cloud.openAuth) Cloud.openAuth(); return; }
    if (_buying) return;
    var err = btn.parentNode.querySelector('.ps-err');
    var label = btn.textContent;
    function back(msg) { _buying = false; btn.disabled = false; btn.classList.remove('busy', 'go'); btn.textContent = label; if (msg) { err.textContent = msg; err.hidden = false; } }
    err.hidden = true;
    // Stage 1: the press answers at once; a light crosses the button.
    btn.classList.remove('go'); void btn.offsetWidth; btn.classList.add('go'); buzz('tap');
    if (!LAB) { back('Purchases open in a future version of the app.'); return; }
    _buying = true; btn.disabled = true;
    await new Promise(function (r) { setTimeout(r, calm() ? 0 : 260); });
    btn.classList.add('busy'); btn.textContent = 'Confirming…';
    // Stage 2: the real purchase. Nothing celebrates until it has succeeded…
    var res = await purchase(_plan);
    if (res.cancelled) { back(''); return; }
    if (res.unavailable) { back('Purchases open in a future version of the app.'); return; }
    if (res.error) { back('That didn’t go through. Nothing was charged. Try again in a moment.'); return; }
    // …and the account's entitlement says Pro. pro_state() is the authority.
    var s = await load(true);
    if (!s.pro) { back('We couldn’t confirm your membership yet. Try Restore in a moment; you won’t be charged twice.'); return; }
    _buying = false;
    if (window.track) track('pro_join', { plan: _plan });
    activate();
  }

  /* ---- the activation ------------------------------------------------------
     Stages 3-5, once, after the membership is confirmed. A point of light
     opens into the ribbon, the lockup and the line arrive, the membership
     card rises, then flies into its place at the top of the Pro page, which
     has been drawn underneath the whole time. Web Animations only; every
     step is a transform or an opacity (one short blur on the lockup).
     Skip, Escape or Continue settle it early. If anything throws, the
     overlay goes and the page is there. */
  var _act = null;
  function activate() {
    _tab = 'dna';
    // The member space is drawn underneath, but only once the screen is
    // dark: swapping it while the landing is still visible reads as a cut.
    function swap() { if (window.currentMode !== 'pro') go('pro'); var r = Promise.resolve(render()); try { window.scrollTo(0, 0); } catch (e) {} return r; }
    if (document.hidden || !document.body.animate) { closeSheet(); return swap(); }
    var ready;
    if (_act) _act.remove();
    var el = document.createElement('div'); el.id = 'pro-act'; _act = el;
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'VINALL Pro is active');
    el.innerHTML = '<div class="pa-dim"></div><div class="pa-light"></div><div class="pa-ribw">' + ribbon('pa-rib', 22) + '</div>' +
      '<div class="pa-stack">' + lockup('pa-lock') + '<p class="pa-line">Go deeper into your music.</p>' +
      '<p class="pa-state" aria-live="polite"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.2 4.2L19 7"/></svg>Your membership is active</p>' +
      mcard() + '</div>' +
      '<button type="button" class="pa-skip">Skip</button><div class="pa-foot"><button type="button" class="px-cta pa-go">See your Music DNA</button></div>';
    document.body.appendChild(el);
    closeSheet();
    var still = calm(), K = 0.86, anims = [], timers = [], done = false;
    var readyGo; ready = new Promise(function (r) { readyGo = r; });
    var swapped = false;
    function doSwap() { if (swapped) return; swapped = true; readyGo(swap()); }
    setTimeout(doSwap, still ? 320 : Math.round(700 * K));
    var q = function (s) { return el.querySelector(s); };
    var card = q('.px-mcard');
    function A(node, kf, o) { var a = node.animate(kf, Object.assign({ fill: 'both', easing: 'cubic-bezier(.16,1,.3,1)' }, o)); anims.push(a); return a; }
    function at(ms, fn) { timers.push(setTimeout(fn, ms)); }
    function T(ms) { return Math.round(ms * K); }
    var fade = [{ opacity: 0 }, { opacity: 1 }];
    if (still) {
      // Reduced motion: the same reveal, as fades in place.
      A(q('.pa-dim'), fade, { duration: 300 });
      [q('.pa-lock'), q('.pa-line'), q('.pa-state'), card, q('.pa-foot')].forEach(function (n, i) { A(n, fade, { duration: 300, delay: 150 + i * 120 }); });
      q('.pa-rib').querySelectorAll('.rb-l').forEach(function (p) { p.style.strokeDashoffset = '0'; });
      A(q('.pa-ribw'), [{ opacity: 0 }, { opacity: .5 }], { duration: 400 });
      at(0, function () { el.classList.add('lit'); });
      at(3400, function () { settle(false); });
    } else {
      A(q('.pa-dim'), fade, { duration: T(650), easing: 'cubic-bezier(.3,0,.2,1)' });
      A(q('.pa-light'), [
        { opacity: 0, transform: 'scale(.08)' },
        { opacity: 1, transform: 'scale(1)', offset: .42 },
        { opacity: .9, transform: 'scale(3.4, .42)', offset: .72 },
        { opacity: 0, transform: 'scale(8, .16)' }
      ], { duration: T(1500), delay: T(250), easing: 'cubic-bezier(.5,0,.2,1)' });
      A(q('.pa-rib'), [{ opacity: 0, transform: 'scale(.35, .5)' }, { opacity: 1, transform: 'none' }], { duration: T(1500), delay: T(880) });
      q('.pa-rib').querySelectorAll('.rb-l').forEach(function (p, i, all) {
        // Lines draw from the middle of the bundle outwards.
        var off = Math.abs(i - (all.length - 1) / 2);
        A(p, [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: T(1500), delay: T(900 + off * 34), easing: 'cubic-bezier(.65,0,.25,1)' });
      });
      A(q('.pa-ribw'), [{ opacity: 1, transform: 'none' }, { opacity: .42, transform: 'translateY(-6%)' }], { duration: T(1000), delay: T(2700), easing: 'cubic-bezier(.4,0,.2,1)' });
      A(q('.pa-lock'), [{ opacity: 0, transform: 'translateY(26px)', filter: 'blur(8px)' }, { opacity: 1, transform: 'none', filter: 'blur(0px)' }], { duration: T(1000), delay: T(1500) });
      A(q('.pa-lock i'), [{ transform: 'scale(.3)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], { duration: T(820), delay: T(1800), easing: 'cubic-bezier(.34,1.56,.64,1)' });
      A(q('.pa-line'), [{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: T(900), delay: T(2150) });
      A(q('.pa-state'), fade, { duration: T(600), delay: T(2450) });
      A(card, [{ opacity: 0, transform: 'perspective(900px) translateY(90px) rotateX(24deg) scale(.92)' }, { opacity: 1, transform: 'perspective(900px) translateY(0) rotateX(0) scale(1)' }], { duration: T(1200), delay: T(2650) });
      A(q('.pa-foot'), [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: T(700), delay: T(3500) });
      at(T(1900), function () { el.classList.add('lit'); buzz('big'); });
      at(T(3500), function () { card.classList.add('shine'); });
      at(T(4500), function () { settle(false); });
    }
    at((still ? 900 : T(3500)) + 200, function () { var b = q('.pa-go'); if (b && !done) try { b.focus({ preventScroll: true }); } catch (e) {} });

    function cleanup() {
      doSwap();
      timers.forEach(clearTimeout); document.removeEventListener('keydown', onKey, true);
      if (el.isConnected) el.remove(); if (_act === el) _act = null;
      var t = document.querySelector('#view-pro .pm-top .px-mcard'); if (t) t.style.visibility = '';
    }
    // Stage 5: the card flies to its place on the page; everything else lets go.
    async function settle(skip) {
      if (done) return; done = true; doSwap();
      timers.forEach(clearTimeout); el.classList.add('leaving');
      try {
        await Promise.race([ready, new Promise(function (r) { setTimeout(r, 1500); })]);
        var target = document.querySelector('#view-pro .pm-top .px-mcard');
        var flyable = !skip && !still && target && card.getAnimations().every(function (a) { return a.playState === 'finished'; });
        el.querySelectorAll('.pa-lock, .pa-line, .pa-state, .pa-foot, .pa-skip, .pa-ribw, .pa-light').forEach(function (n) {
          n.animate([{ opacity: getComputedStyle(n).opacity }, { opacity: 0 }], { duration: 260, fill: 'forwards' });
        });
        if (flyable) {
          window.scrollTo(0, 0);
          var a = card.getBoundingClientRect(), b = target.getBoundingClientRect();
          target.style.visibility = 'hidden';
          card.style.transformOrigin = '0 0';
          var fly = card.animate([{ transform: 'translate(0,0) scale(1)' }, { transform: 'translate(' + (b.left - a.left) + 'px,' + (b.top - a.top) + 'px) scale(' + (b.width / a.width) + ')' }],
            { duration: 760, easing: 'cubic-bezier(.65,0,.2,1)', fill: 'forwards' });
          el.querySelector('.pa-dim').animate([{ opacity: 1 }, { opacity: 0 }], { duration: 640, delay: 180, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' });
          await fly.finished;
          target.style.visibility = '';
          target.classList.add('shine');
        } else {
          await el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: still ? 250 : 380, easing: 'ease-out', fill: 'forwards' }).finished;
        }
      } catch (e) { /* the page is already there; only the flourish is lost */ }
      cleanup();
    }
    function onKey(e) { if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); settle(e.key === 'Escape'); } }
    document.addEventListener('keydown', onKey, true);
    el.addEventListener('click', function (e) {
      if (e.target.closest('.pa-skip')) settle(true);
      else if (e.target.closest('.pa-go')) settle(false);
    });
    // Whatever happens, the overlay never outlives nine seconds.
    setTimeout(function () { if (el.isConnected) cleanup(); }, 9000);
    return ready;
  }
  async function restore() {
    var s = await load(true);
    if (window.toast) toast(s.pro ? 'Your Pro membership is active on this account.' : 'No Pro membership found for this Apple ID.');
    if (s.pro) { closeSheet(); if (window.currentMode !== 'pro') go('pro'); }
    if (window.currentMode === 'pro') render();
  }
  async function end() {
    var ok = !window.ask || await ask({ title: 'End the Lab test membership?', body: 'Your Pro look comes off and the Pro space locks again. Nothing else changes.', confirm: 'End membership', danger: true });
    if (!ok) return;
    await rpc('pro_mock_set', { p_on: false });
    _look = {}; await load(true); render();
  }
  function manage() {
    // The real thing opens Apple's subscription settings (showManageSubscriptions).
    if (window.Native && Native.on) { try { window.open('https://apps.apple.com/account/subscriptions', '_blank'); return; } catch (e) {} }
    if (window.toast) toast(LAB ? 'In the app this opens your Apple subscription settings.' : 'Manage your subscription in your Apple ID settings.');
  }
  async function equip(k, v, btn) {
    if (!isPro()) return openPay();
    var next = Object.assign({}, _look); if (v) next[k] = v; else delete next[k];
    var prev = _look; _look = next;
    // Repaint in place: the preview and the chosen swatch, not the whole page.
    var card = btn.closest('.px-looks');
    if (card) {
      card.querySelector('.px-prof').outerHTML = profilePreview(next, true);
      card.querySelectorAll('[data-look="' + k + '"]').forEach(function (b) { var on = b.dataset.v === (v || ''); b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); });
    }
    buzz('select');
    var r = await Cloud.saveProfile({ pro_look: Object.keys(next).length ? next : null });
    var saved = cleanLook(r && r.data && r.data.pro_look);
    if ((r && r.error) || JSON.stringify(saved) !== JSON.stringify(cleanLook(next))) { _look = (r && r.error) ? prev : saved; render(); if (window.toast) toast('That look didn’t save. Try again.'); }
  }
  function open(tab) { if (tab) _tab = tab; closeSheet(); if (window.currentMode === 'pro') render(); else go('pro'); }

  document.addEventListener('click', function (ev) {
    var t = ev.target;
    if (t.closest('[data-pro-pay]')) { ev.preventDefault(); openPay(); return; }
    var b = t.closest('[data-pro-buy]'); if (b) { if (!b.disabled) buy(b); return; }
    if (t.closest('[data-pro-restore]')) { restore(); return; }
    if (t.closest('[data-pro-end]')) { end(); return; }
    if (t.closest('[data-pro-manage]')) { manage(); return; }
    if (t.closest('[data-pro-signin]')) { if (Cloud.openAuth) Cloud.openAuth(); return; }
    var o = t.closest('[data-pro-open]'); if (o) { ev.preventDefault(); open(o.dataset.proOpen); return; }
    var tb = t.closest('[data-pro-tab]'); if (tb) { if (tb.dataset.proTab !== _tab) { _tab = tb.dataset.proTab; buzz('select'); render(); } return; }
    var lk = t.closest('[data-look]'); if (lk) { equip(lk.dataset.look, lk.dataset.v, lk); return; }
    var mp = t.closest('[data-mp]'); if (mp) { _sel = +mp.dataset.mp; buzz('select'); render(); }
  });

  /* ---- across the app ------------------------------------------------------- */
  // Profile: anyone's, in the app. Looks only while that account's pro_until
  // is in the future, and only keys this build knows.
  function decorateProfile(host, prof) {
    if (!surface() || !prof || !prof.pro_until || new Date(prof.pro_until) <= new Date()) return;
    var L = cleanLook(prof.pro_look);
    var head = host.querySelector('.prof-head, .yd-head'), nameEl = host.querySelector('.prof-name > span'), wrap = host.querySelector('.prof-head > .pa-wrap, .yd-head > .pa-wrap');   // .yd-head: the UI2 You dashboard
    if (head && L.bg) head.classList.add('prolook-bg-' + L.bg);
    if (wrap && L.vinyl) wrap.className = 'pa-wrap pro-vinyl pro-vinyl-' + L.vinyl;
    // A member with no vinyl ring and no Shop frame still wears the spectrum.
    else if (wrap && !/\bfr-/.test(wrap.className)) wrap.classList.add('pro-ring');
    if (nameEl && L.name) nameEl.className = 'pro-name-' + L.name;
    var nm = host.querySelector('.prof-name');
    if (nm && !nm.querySelector('.pro-badge')) nm.insertAdjacentHTML('beforeend', badge());
  }

  // About You: the way into Music DNA. Free accounts see their own type's
  // name (it is free) and what membership adds; members go straight in.
  function paintAbout() {
    var about = $('view-about'); if (!about) return;
    var old = about.querySelector('.pro-dna-entry');
    if (!surface() || !signedIn() || (!isPro() && minor())) { if (old) old.remove(); return; }
    var tt = quickType();
    if (!tt) { typeNow().then(function () { if (window.currentMode === 'about') paintAbout(); }).catch(function () {}); }
    var named = tt && tt.ready && tt.type && !tt.type.pressing ? tt.type.name : '';
    var html = print(tt && tt.ready ? tt : null, 'mini' ) + '<span class="de-t"><small>Music DNA ' + badge('sm') + '</small><b>' +
      (named ? 'You press as ' + esc(named) : 'Your Taste Type') + '</b><em>' +
      (isPro() ? 'Your four axes, your artist, your working' : tt && !tt.ready ? esc(typeNotReady(tt)) : 'Your type is free. See the working behind it with Pro') + '</em></span>' + ICON.arrow;
    // Updated in place: a repaint must not swap the node under a finger.
    var b = old;
    if (!b) {
      b = document.createElement('button'); b.type = 'button'; b.className = 'pro-dna-entry pro-tile';
      // Members open their Music DNA; everyone else lands on the Pro page.
      b.addEventListener('click', function () { if (isPro()) open('dna'); else go('pro'); });
    }
    if (b.innerHTML !== html) b.innerHTML = html;
    var links = about.querySelector('.about-links');
    if (!b.isConnected) { if (links) links.before(b); else about.appendChild(b); }
  }

  // Shop: Pro looks sit with the other cosmetics. Not sold for Discs, so
  // the shelf says "included", never a price.
  function paintShop() {
    var store = $('store'); if (!store) return;
    var old = $('pro-shelf'); if (old) old.remove();
    if (!surface() || !signedIn() || (!isPro() && minor())) return;
    var d = document.createElement('div'); d.id = 'pro-shelf'; d.className = 'pro-shelf pro-tile';
    var L = isPro() ? cleanLook(_look) : DEMO[0];
    d.innerHTML = ribbon() + '<div class="psh-t"><small>Profile perks ' + badge('sm') + '</small><b>' + (isPro() ? 'Your Pro look' : 'Looks you can’t buy') + '</b>' +
      '<em>' + (isPro() ? 'Included with your membership.' : 'Moving backgrounds, vinyl rings and name finishes. Included with Pro, never sold for Discs.') + '</em>' +
      '<button type="button" class="px-btn" ' + (isPro() ? 'data-pro-open="looks">Change your look' : 'data-pro-pay>See Pro') + '</button></div>' + profilePreview(L, true, 'psh-prev');
    var label = store.querySelector('.st-label'); if (label) label.before(d); else store.prepend(d);
  }

  // Settings: membership status, and Restore (Apple wants it reachable here too).
  function paintSettings() {
    var panel = document.querySelector('#settings-modal .modal-panel'); if (!panel) return;
    var old = $('set-pro'); if (old) old.remove();
    if (!surface() || !signedIn()) return;
    var g = document.createElement('div'); g.className = 'set-group'; g.id = 'set-pro';
    var pro = isPro();
    var note = pro ? planName() + ' plan · ' + (state.will_renew ? 'renews ' : 'ends ') + '<b>' + esc(day(state.expires_at)) + '</b>'
      : lapsed() ? 'Your membership ended ' + esc(day(state.expires_at)) + '.'
      : minor() ? 'Music DNA, deeper stats and profile perks.' : PRICE.trialDays + ' days free, then ' + PRICE.year + ' a year.';
    g.innerHTML = '<div class="shop-section-title">Membership</div><div class="sp-card pro-tile">' + ribbon() +
      '<div class="sp-head">' + lockup() + '<span class="sp-state">' + (pro ? 'Member' : lapsed() ? 'Ended' : 'Not a member') + '</span></div>' +
      '<p class="sp-note">' + note + '</p><div class="sp-row">' +
      (pro ? '<button type="button" class="px-btn" data-pro-open="dna">Your Pro space</button><button type="button" class="px-btn" data-pro-manage>Manage</button>'
        : minor() ? '<button type="button" class="px-btn" data-pro-pay>See Pro</button>' : '<button type="button" class="px-cta" data-pro-pay>' + ctaLabel() + '</button>') +
      '<button type="button" class="px-btn" data-pro-restore>Restore</button></div></div>';
    var first = panel.querySelector('.set-group'); if (first) first.before(g); else panel.appendChild(g);
  }
  var _os = window.openSettings;
  if (typeof _os === 'function') window.openSettings = function () { var r = _os.apply(this, arguments); try { paintSettings(); } catch (e) {} return r; };

  // Discover: two prompts, inside Discover's own once-a-session caps.
  if (window.Discover && Discover.sources) Discover.sources.push(function pro() {
    if (!surface() || !state.loaded || state.off) return [];
    if (isPro()) {
      var d = new Date(); if (d.getDate() > 7) return [];
      var last = new Date(d.getFullYear(), d.getMonth() - 1, 1);
      var has = C.months(albums(), songs()).some(function (m) { return m.y === last.getFullYear() && m.m === last.getMonth(); });
      if (!has) return [];
      return [{ id: 'pressing:' + last.getFullYear() + '-' + last.getMonth(), ctx: 1, hue: '#a9a6ff', ico: 'disc', where: ['home', 'profile', 'about'],
        kicker: 'The Monthly Pressing', title: 'Your ' + last.toLocaleDateString('en-GB', { month: 'long' }) + ' issue is out', cta: 'Read it', act: function () { open('stats'); } }];
    }
    if (minor()) return [];
    var tt = quickType();
    if (!tt || !tt.ready || !tt.type || tt.type.pressing) return [];
    return [{ id: 'tastetype', ctx: 1, hue: '#a9a6ff', ico: 'disc', where: ['home', 'profile', 'about', 'albums'],
      kicker: 'Your Taste Type', title: 'You press as ' + tt.type.name, cta: 'See it', act: function () { go('pro'); } }];
  });

  function paintBrand() {
    var p = document.querySelector('header .brand-text p'); if (!p) return;
    if (p.dataset.tag == null) p.dataset.tag = p.textContent;
    var on = isPro() && surface();
    var html = on ? '<span class="brand-pro">PRO</span>Member' : esc(p.dataset.tag);
    if (p.innerHTML !== html) p.innerHTML = html;
    p.classList.toggle('brand-member', on);
  }
  function paintMarks() {
    document.body.classList.toggle('is-pro', isPro());
    paintBrand();
    var mode = window.currentMode;
    if (mode === 'about') paintAbout();
    if (mode === 'rewards') paintShop();
    if ($('settings-modal') && $('settings-modal').classList.contains('open')) paintSettings();
    // The More menu row says what it is for this person.
    var row = document.querySelector('.pt-mi[data-more="pro"] small');
    if (row) row.textContent = isPro() ? 'Member · your Music DNA' : 'Music DNA, stats and perks';
  }
  function onView(mode) {
    if (!surface() || !signedIn()) return;
    if (mode === 'about') { paintAbout(); load(); }
    if (mode === 'rewards') { paintShop(); load(); if (isPro()) Cloud.fetchProfile(user().id).then(function (p) { _look = cleanLook(p && p.pro_look); paintShop(); }).catch(function () {}); }
  }
  window.addEventListener('vinall:rated', function () { if (window.currentMode === 'pro') render(); });
  // Warm the shared type once the app is idle, so Discover can name it.
  if (window.Cloud && Cloud.ready) Cloud.ready.then(function () {
    if (!signedIn() || !surface()) return;
    load();
    setTimeout(function () { if (signedIn()) typeNow().catch(function () {}); }, 3000);
  });

  window.Pro = { surface: surface, load: load, isPro: isPro, render: render, openPay: openPay, open: open, decorateProfile: decorateProfile,
    paintMarks: paintMarks, onView: onView, activate: activate, _endLab: end, minor: minor, typeNow: typeNow, LOOKS: LOOKS, BENEFITS: BENEFITS };
})();
