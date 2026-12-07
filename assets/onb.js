/* VINALL onboarding v3 (Lab). One persistent shell (backdrop, flame canvas, wordmark, progress)
   with a step drawn inside it, so the screens read as one continuous experience.

   Steps: name, age, artists, album, ignite, streak, welcome. The widget/PiP screen is cut from 1.01
   (no widget extension ships yet; it returns in 1.02) and nothing here claims one.

   State rides `crate_onboard_v1` (a SYNC_KEY: done beats not-done, then the higher step), so
   progress is per account and resumes after an app close. v:3 marks this flow. It keeps only
   what resuming needs: the first name, the age BAND (never the finer range, matching the
   privacy policy), the chosen streak goal and a flag. Artists live in crate_taste_artists_v1.

   Gated while it is reviewed: `?onb=2` (or localStorage vinall_onb2=1). Not a .modal on
   purpose: Back/Escape must not dismiss a flow somebody is halfway through. */
(function () {
  'use strict';
  var KEY = 'crate_onboard_v1', TASTE = 'crate_taste_artists_v1';
  /* On by default on the Lab host only (same rule as UI2's flag in <head>), so a Lab build in remote mode
     never depends on a stored flag (2026-12-06: the owner's iPhone, remote mode, had no vinall_onb2 in the
     vinall-lab.vercel.app origin; phone.sh --flags had written its keys into capacitor://localhost, a
     different storage, so every sign-up got the old tutorial).
     Everywhere else (the production site, the bundled app at capacitor://localhost) it stays opt-in until the owner
     signs it off (D1): flip DEFAULT_ON then. ?onb=2 stores 1, ?onb=0 stores 0 (an explicit opt-out that
     beats the default), and both are read here at load, from <head>, before anything can rewrite the URL. */
  var LAB_HOST = (function () { try { return /(^|\.)vinall-lab\.vercel\.app$/.test(location.hostname); } catch (e) { return false; } })();
  /* 1.0.1 (owner, 2026-12-07): v3 is the release default in the bundled iOS app (capacitor://localhost) too.
     Not keyed on the hostname "localhost": the Playwright suites serve from it. The production website stays opt-in. */
  var NATIVE_BUNDLE = (function () { try { return location.protocol === 'capacitor:'; } catch (e) { return false; } })();
  var DEFAULT_ON = LAB_HOST || NATIVE_BUNDLE;
  (function () {
    try {
      if (/[?&]onb=2\b/.test(location.search)) localStorage.setItem('vinall_onb2', '1');
      if (/[?&]onb=0\b/.test(location.search)) localStorage.setItem('vinall_onb2', '0');
    } catch (e) {}
  })();
  var STEPS = ['name', 'age', 'artists', 'album', 'ignite', 'streak', 'welcome'];
  var root, stage, rail, backBtn, skipBtn, S = null, cur = null, fx = null, fxLoading = null;
  var el = function (id) { return document.getElementById(id); };
  var reduced = function () { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } };

  /* ---- state --------------------------------------------------------------- */
  function read() { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch (e) { return null; } }
  function save() {
    S.at = Date.now();
    try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {}
    if (window.Cloud && Cloud.push) try { Cloud.push(KEY); } catch (e) {}
  }
  function on() {
    try {
      var v = localStorage.getItem('vinall_onb2');
      return v === '1' ? true : v === '0' ? false : DEFAULT_ON;
    } catch (e) { return DEFAULT_ON; }
  }
  function vis() { return STEPS; }
  function stepAfter(i, dir) {
    var v = vis(), n = STEPS[i], k = v.indexOf(n);
    if (k < 0) k = dir > 0 ? 0 : v.length;
    var t = v[Math.max(0, Math.min(v.length - 1, k + dir))];
    return STEPS.indexOf(t);
  }
  function buzz(k) { try { if (window.buzz) window.buzz(k); } catch (e) {} }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function report(what, e) { if (window.reportIssue) try { reportIssue(what, { err: String(e && e.message || e) }); } catch (x) {} }
  function fmt(n) { return Number(n || 0).toLocaleString('en-GB'); }
  function sb() { return window.Cloud && Cloud.client ? Cloud.client() : null; }

  /* ---- shell --------------------------------------------------------------- */
  var I = {
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
    next: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>',
    chev: '<svg viewBox="0 0 24 14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12l9-8 9 8"/></svg>',
    disc: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10.5" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="12" cy="12" r="6.6" fill="none" stroke="currentColor" stroke-width=".8" opacity=".6"/><circle cx="12" cy="12" r="2.4" fill="currentColor"/></svg>',
    flame: '<svg viewBox="0 0 24 32" aria-hidden="true"><defs><linearGradient id="onbfl" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#ff5a1f"/><stop offset=".55" stop-color="#ff9f1a"/><stop offset="1" stop-color="#ffe08a"/></linearGradient></defs><path fill="url(#onbfl)" d="M12 1c1 5 7 8.5 7 16.2A7 7 0 0 1 12 24.5 7 7 0 0 1 5 17.200c0-3 1.600-5 3-6.800.4 2 1.500 3 2.600 3.200C10 9 10 5 12 1z"/></svg>'
  };
  // The sign-in wordmark's own polygons, so the mark is the same object on both screens.
  var MARK = '<svg viewBox="-6 -6 456 52" aria-hidden="true" focusable="false">' +
    '<polygon points="0,0 7,0 20,31 33,0 40,0 23.5,40 16.5,40"/><polygon points="92,0 99,0 99,40 92,40"/>' +
    '<polygon points="151,0 158,0 181,29 181,0 188,0 188,40 181,40 158,11 158,40 151,40"/>' +
    '<polygon points="240,40 256.5,0 263.5,0 280,40 273,40 260,9 247,40"/>' +
    '<polygon points="332,0 339,0 339,33 362,33 362,40 332,40"/><polygon points="414,0 421,0 421,33 444,33 444,40 414,40"/></svg>';

  function build() {
    if (el('onb2')) root = el('onb2');
    else {
      root = document.createElement('div');
      root.id = 'onb2'; root.className = 'onb2';
      root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', 'Welcome to VINALL');
      root.innerHTML =
        '<div class="onb2-bg" aria-hidden="true"><div class="onb2-rec"></div></div>' +
        '<canvas class="onb2-fx" id="onb2-fx" aria-hidden="true"></canvas>' +
        '<div class="onb2-top"><button class="onb2-back" id="onb2-back" type="button" aria-label="Back">' + I.back + '</button>' +
          '<div class="onb2-mark" role="img" aria-label="VINALL">' + MARK + '</div>' +
          '<button class="onb2-skip" id="onb2-skip" type="button" hidden>Skip</button></div>' +
        '<div class="onb2-rail" id="onb2-rail" role="progressbar" aria-valuemin="1"></div>' +
        '<div class="onb2-stage" id="onb2-stage"></div>';
      document.body.appendChild(root);
    }
    stage = el('onb2-stage'); rail = el('onb2-rail'); backBtn = el('onb2-back'); skipBtn = el('onb2-skip');
    backBtn.onclick = function () { if (S.step > 0 && !go._busy) go(stepAfter(S.step, -1), -1); };
  }

  function paintRail() {
    var v = vis(), k = v.indexOf(STEPS[S.step]);
    if (rail.children.length !== v.length) rail.innerHTML = v.map(function () { return '<i></i>'; }).join('');
    for (var i = 0; i < rail.children.length; i++) rail.children[i].className = i < k ? 'on' : i === k ? 'now' : '';
    rail.setAttribute('aria-valuemax', String(v.length));
    rail.setAttribute('aria-valuenow', String(k + 1));
    rail.setAttribute('aria-valuetext', 'Step ' + (k + 1) + ' of ' + v.length);
    backBtn.hidden = k === 0 || STEPS[S.step] === 'welcome';
  }

  /* One step out, the next in. The shell never redraws, so nothing flashes between them. */
  function go(n, dir) {
    var old = stage.firstElementChild, token = (go._t = (go._t || 0) + 1);
    go._busy = true;
    S.step = n; save(); paintRail();
    function enter() {
      if (token !== go._t) return;
      if (cur && cur.destroy) try { cur.destroy(); } catch (e) {}
      cur = null; stage.innerHTML = '';
      draw();
      go._busy = false;
    }
    if (old && !reduced()) { old.classList.add('out'); setTimeout(enter, 230); } else enter();
  }
  function advance() { go(stepAfter(S.step, 1), 1); }

  function draw() {
    var name = STEPS[S.step], fn = DRAW[name] || placeholder;
    root.dataset.step = name;
    skipBtn.hidden = true; skipBtn.onclick = null;
    // The flame lives on through ignite, streak and welcome; anywhere else it is torn down.
    if (name !== 'ignite' && name !== 'streak' && name !== 'welcome') fxDown();
    try { cur = fn(stage) || null; } catch (e) { report('onboarding step failed: ' + name, e); placeholder(stage); }
  }
  function placeholder(host) {
    host.innerHTML = '<div class="onb2-step"><h2 class="onb2-h" style="margin-top:20vh">' + esc(STEPS[S.step]) + '</h2></div>';
  }

  /* ---- the flame (assets/onb-flame.js, loaded on demand) ---------------------- */
  function loadFlame() {
    if (window.OnbFlame) return Promise.resolve(true);
    if (fxLoading) return fxLoading;
    fxLoading = new Promise(function (res) {
      var s = document.createElement('script');
      s.src = '/assets/onb-flame.js?v=4'; s.onload = function () { res(!!window.OnbFlame); }; s.onerror = function () { res(false); };
      document.head.appendChild(s);
    });
    return fxLoading;
  }
  function fxUp() {
    if (fx) { try { fx.resume && fx.resume(); } catch (e) {} root.classList.add('fx-on'); return fx; }
    if (!window.OnbFlame || window.__onbNoFx) return null;   // __onbNoFx: tests that do not need a GPU
    try { fx = OnbFlame.create(el('onb2-fx'), { centerY: 0.62, reduced: reduced() }); } catch (e) { fx = null; report('flame create failed', e); }
    root.classList.toggle('fx-on', !!fx);
    return fx;
  }
  function fxDown() {
    // The flame's sound goes with the flame: settled out, never cut.
    try { if (window.Sfx && Sfx.stop) Sfx.stop('fire', 0.6); } catch (e) {}
    if (fx) { try { fx.destroy(); } catch (e) {} fx = null; }
    if (root) root.classList.remove('fx-on');
  }

  /* ---- shared bits ------------------------------------------------------------- */
  function btn(label, id, icon) { return '<button class="onb2-btn" id="' + id + '" type="button" disabled>' + label + (icon === false ? '' : I.next) + '</button>'; }
  function setLabel(b, label) { b.firstChild.nodeValue = label; }
  function cleanName(v) { return String(v || '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24).trim(); }
  function nameOk(v) { return !!v && /\p{L}/u.test(v); }
  function currentName() {
    try {
      var u = window.Cloud && Cloud.getUser && Cloud.getUser();
      return (S && S.name) || (u && u.user_metadata && u.user_metadata.first_name) || '';
    } catch (e) { return (S && S.name) || ''; }
  }

  /* ---- 1. what should we call you ----------------------------------------------- */
  function greeting(name) {
    var h = new Date().getHours();
    return (h < 5 ? 'Late night' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening') + ', ' + name + '.';
  }
  function saveName(n) {
    S.name = n; save();
    try {   // account-level, like age_band: survives a new device and is readable at once from the session
      var c = sb();
      if (c) c.auth.updateUser({ data: { first_name: n } }).catch(function (e) { report('onboarding name not saved', e); });
    } catch (e) {}
    try { window.dispatchEvent(new CustomEvent('vinall:name', { detail: n })); } catch (e) {}
  }
  function nameStep(host) {
    host.innerHTML =
      '<div class="onb2-step onb2-name">' +
        '<h1 class="onb2-h" id="onb2-h1">What should we call you?</h1>' +
        '<div><div class="onb2-field"><input id="onb2-name" type="text" inputmode="text" maxlength="40" placeholder="Your name" ' +
          'autocomplete="given-name" autocapitalize="words" autocorrect="off" spellcheck="false" enterkeyhint="continue" aria-labelledby="onb2-h1"></div>' +
          '<p class="onb2-note" id="onb2-note" aria-live="polite"></p>' +
          '<p class="onb2-sub" id="onb2-pub" style="font-size:13px">Your public username is made from this. Change it any time in Edit profile.</p></div>' +
        '<div class="onb2-foot">' + btn('Continue', 'onb2-go') + '</div>' +
      '</div>';
    var inp = el('onb2-name'), b = el('onb2-go'), note = el('onb2-note'), wasOk = false, last = '';
    inp.value = currentName();
    function paint() {
      var n = cleanName(inp.value), ok = nameOk(n);
      b.disabled = !ok;
      if (ok && !wasOk) buzz('soft');
      wasOk = ok;
      if (ok) { if (n !== last || note.dataset.k === 'err') note.textContent = greeting(n); last = n; }
      note.dataset.k = ok ? 'hi' : '';
      note.classList.toggle('on', ok);
    }
    function submit() {
      var n = cleanName(inp.value);
      if (!nameOk(n)) return;
      if (window.hasSlur && hasSlur(n)) { note.textContent = 'Pick another one.'; note.dataset.k = 'err'; note.classList.add('on'); buzz('warn'); return; }
      buzz('press'); b.disabled = true; saveName(n);
      try { inp.blur(); } catch (e) {}
      advance();
    }
    inp.addEventListener('input', paint);
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
    b.addEventListener('click', submit);
    paint();
    setTimeout(function () { try { if (STEPS[S.step] === 'name') inp.focus({ preventScroll: true }); } catch (e) {} }, 520);
  }

  /* ---- 2. how old are you --------------------------------------------------------- */
  var AGES = [['under13', 'Under 13'], ['13-17', '13–17'], ['18-25', '18–25'], ['26-35', '26–35'], ['36-45', '36–45'], ['46+', '46+']];
  function bandOf(r) { return r === 'under13' ? 'under13' : r === '13-17' ? '13-17' : 'adult'; }
  var _ageRange = null;   // the finer range stays in memory only: the app keeps a band, never an age
  function ageStep(host) {
    host.innerHTML =
      '<div class="onb2-step onb2-age">' +
        '<h1 class="onb2-h">How old are you?</h1>' +
        '<div class="onb2-opts" role="radiogroup" aria-label="Your age"><i class="lens" aria-hidden="true"></i>' + AGES.map(function (a) {
          return '<button class="onb2-opt" type="button" role="radio" aria-checked="false" data-r="' + a[0] + '"><span>' + a[1] + '</span></button>';
        }).join('') + '</div>' +
        '<div class="onb2-foot"><p class="onb2-fine" id="onb2-fine">VINALL is for ages 13 and up.</p>' + btn('Continue', 'onb2-go') + '</div>' +
      '</div>';
    var b = el('onb2-go'), fine = el('onb2-fine'), opts = host.querySelectorAll('.onb2-opt'), lens = host.querySelector('.lens');
    function pick(r) {
      _ageRange = r;
      opts.forEach(function (o) { var on = o.dataset.r === r; o.classList.toggle('on', on); o.setAttribute('aria-checked', on ? 'true' : 'false'); });
      b.disabled = false;
      var sel = host.querySelector('.onb2-opt.on');
      if (sel && lens) { lens.style.height = sel.offsetHeight + 'px'; lens.style.transform = 'translateY(' + sel.offsetTop + 'px)'; lens.classList.add('on'); }
      var band = bandOf(r);
      fine.textContent = band === 'under13' ? 'You need to be 13 or older to use VINALL.'
        : band === '13-17' ? 'Your ratings start friends-only. You can change that later.' : 'VINALL is for ages 13 and up.';
    }
    opts.forEach(function (o) { o.addEventListener('click', function () { buzz('select'); pick(o.dataset.r); }); });
    b.addEventListener('click', async function () {
      if (!_ageRange) return;
      b.disabled = true; buzz('press');
      var band = bandOf(_ageRange), ok = true;
      try { ok = window.AgeCheck && AgeCheck.answer ? await AgeCheck.answer(band) : true; } catch (e) { report('age answer failed', e); }
      if (!ok) return;                     // under 13: signed out by the age check, which says why
      S.band = band; save(); advance();
    });
  }

  /* ---- 3. favourite artists --------------------------------------------------------- */
  var GENRES = [0, 132, 116, 152, 165, 85, 113, 129, 169, 84, 464, 98];   // Deezer chart ids: overall, pop, rap, rock, r&b, alt, dance, jazz, soul/funk, country, metal, classical
  var _artP = null, ART_KEY = 'dzc:onb-artists-v1';
  function foldKey(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ''); }
  function apiBase() { return (window.Native && Native.api) || ''; }
  function chartFor(g, n) {
    return fetch(apiBase() + '/api/catalogue?path=chart-artists&limit=' + n + (g ? '&genre=' + g : ''))
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { return ((j && (j.items || j.artists)) || []).map(function (a) {
        return { id: String(a.id), name: a.name, img: (a.images && a.images[0] && a.images[0].url) || '' }; }); })
      .catch(function () { return []; });
  }
  function artistPool() {
    if (_artP) return _artP;
    try {
      var c = JSON.parse(localStorage.getItem(ART_KEY) || 'null');
      if (c && c.x > Date.now() && c.a && c.a.length) return (_artP = Promise.resolve(c.a));
    } catch (e) {}
    var multi = !(window.Rights && Rights.ON);   // Apple's chart has no genre cut and no photographs
    var tries = 0;
    function stale() { try { var c = JSON.parse(localStorage.getItem(ART_KEY) || 'null'); return (c && c.a) || []; } catch (e) { return []; } }
    function load() { return Promise.all(multi ? GENRES.map(function (g) { return chartFor(g, 8); }) : [chartFor(0, 36)]).then(function (lists) {
      var out = [], seen = {}, depth = 0, more = true;
      while (more && out.length < 36) {         // round-robin so no single genre owns the top rows
        more = false;
        lists.forEach(function (l) {
          var a = l[depth]; if (!a) return; more = true;
          var k = foldKey(a.name); if (!a.id || !k || seen[k] || out.length >= 36) return;
          seen[k] = 1; out.push(a);
        });
        depth++;
      }
      if (out.length) { try { localStorage.setItem(ART_KEY, JSON.stringify({ x: Date.now() + 6 * 3600 * 1000, a: out })); } catch (e) {} return out; }
      // 1.0.1: never an empty screen on a passing failure: one retry, then the last list this device had.
      if (++tries < 2) return new Promise(function (r) { setTimeout(r, 1200); }).then(load);
      var old = stale(); if (!old.length) _artP = null;
      return old;
    }); }
    _artP = load();
    return _artP;
  }
  function preloadImgs(urls) { urls.forEach(function (u) { if (u) { var i = new Image(); i.decoding = 'async'; i.src = u; } }); }
  function readTaste() { try { return (JSON.parse(localStorage.getItem(TASTE) || 'null') || {}).artists || []; } catch (e) { return []; } }
  function writeTaste(list) {
    try { localStorage.setItem(TASTE, JSON.stringify({ v: 1, at: Date.now(), artists: list })); } catch (e) {}
    if (window.Cloud && Cloud.push) try { Cloud.push(TASTE); } catch (e) {}
  }
  /* A name is the tile (1.01 final: no photos, no initials). Its colour comes from the name, so an artist keeps
     the same colour wherever it appears; twelve hues chosen to sit together on black. */
  var HUES = [8, 24, 40, 52, 150, 172, 192, 212, 232, 262, 292, 334];
  function hueOf(name) { var h = 0, k = foldKey(name); for (var c = 0; c < k.length; c++) h = (h * 31 + k.charCodeAt(c)) >>> 0; return HUES[h % HUES.length]; }
  function artTile(a, on, i) {
    return '<button class="onb2-art' + (on ? ' on' : '') + '" type="button" data-id="' + esc(a.id) + '" aria-pressed="' + (on ? 'true' : 'false') +
      '" style="--i:' + Math.min(i, 30) + ';--h:' + hueOf(a.name) + '"><s aria-hidden="true">' + I.check + '</s><b>' + esc(a.name) + '</b></button>';
  }
  function artistsStep(host) {
    var sel = {}, order = [], base = [], showing = [];
    readTaste().forEach(function (a) { sel[a.id] = a; order.push(a.id); });
    host.innerHTML =
      '<div class="onb2-step onb2-arts">' +
        '<div><h1 class="onb2-h">Who do you love listening to?</h1><p class="onb2-sub">Pick at least 3 artists to make VINALL yours.</p></div>' +
        '<label class="onb2-search">' + I.search + '<input id="onb2-q" type="search" placeholder="Search artists" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="search" aria-label="Search artists"></label>' +
        '<div class="onb2-grid-wrap"><div class="onb2-grid" id="onb2-grid" aria-live="polite"></div></div>' +
        '<div class="onb2-foot">' + btn('Continue (0/3)', 'onb2-go') + '</div>' +
      '</div>';
    skipBtn.hidden = false;
    skipBtn.onclick = function () { writeTaste(readTaste()); advance(); };
    var grid = el('onb2-grid'), q = el('onb2-q'), b = el('onb2-go'), timer = 0, tok = 0;
    function count() {
      var n = order.length;
      b.disabled = n < 3;
      setLabel(b, n < 3 ? 'Continue (' + n + '/3)' : 'Continue');
    }
    // Picks stay on screen: ones found by search are pinned above the chart when the search is cleared.
    function baseList() { var ids = {}; base.forEach(function (a) { ids[a.id] = 1; }); return order.filter(function (id) { return !ids[id]; }).map(function (id) { return sel[id]; }).concat(base); }
    function paint(list, empty) {
      showing = list;
      grid.innerHTML = list.length ? list.map(function (a, i) { return artTile(a, !!sel[a.id], i); }).join('')
        : '<p class="onb2-empty">' + esc(empty || 'Loading…') + '</p>';
      grid.scrollTop = 0;
    }
    function credit() { return ''; }   // no artist photographs, so nothing to credit
    artistPool().then(function (list) {
      base = list;
      if (!q.value.trim()) { paint(baseList(), 'Artists are not loading right now. Try the search.'); if (base.length && credit()) grid.insertAdjacentHTML('beforeend', credit()); }
    });
    grid.addEventListener('click', function (e) {
      var t = e.target.closest && e.target.closest('.onb2-art'); if (!t) return;
      var id = t.dataset.id, a = showing.filter(function (x) { return x.id === id; })[0] || sel[id];
      if (!a) return;
      if (sel[id]) { delete sel[id]; order = order.filter(function (x) { return x !== id; }); }
      else { sel[id] = a; order.push(id); }
      var on = !!sel[id];
      t.classList.toggle('on', on); t.setAttribute('aria-pressed', on ? 'true' : 'false');
      buzz(on ? 'select' : 'tap'); count();
    });
    q.addEventListener('input', function () {
      clearTimeout(timer);
      var v = q.value.trim(), my = ++tok;
      if (v.length < 2) { paint(baseList(), 'Artists are not loading right now.'); if (base.length) grid.insertAdjacentHTML('beforeend', credit()); return; }
      timer = setTimeout(async function () {
        var res = [];
        try { res = window.searchItems ? await searchItems(v, 'artist') : []; } catch (e) {}
        if (my !== tok) return;
        var seen = {}, list = [];
        (res || []).forEach(function (r) { var k = foldKey(r.name); if (!r.id || seen[k]) return; seen[k] = 1; list.push({ id: String(r.id), name: r.name, img: r.art || '' }); });
        paint(list, 'No artists found.');
        if (list.length) grid.insertAdjacentHTML('beforeend', credit());
      }, 220);
    });
    q.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); q.blur(); } });
    b.addEventListener('click', function () {
      if (order.length < 3) return;
      buzz('press');
      var list = order.map(function (id) { var a = sel[id]; return { id: a.id, name: a.name, img: a.img || '' }; });
      writeTaste(list); S.picks = list.length; save();
      albumsPrefetch(list);
      advance();
    });
    count();
  }

  /* ---- 4. rate an album -------------------------------------------------------------- */
  var _albP = null;
  function famous(n) {
    var rows = [];
    try { rows = ((window.VinalPool && VinalPool.albums) || []).slice(0, 24); } catch (e) {}
    var out = [], used = {};
    while (out.length < n && rows.length) {
      var r = rows.splice(Math.floor(Math.random() * rows.length), 1)[0];
      if (!r || used[r[0]]) continue; used[r[0]] = 1;
      out.push({ name: r[0], artist: r[1], year: String(r[2] || ''), art: r[6] || '' });
    }
    return out;
  }
  async function resolveFamous(p) {
    try {
      var hits = await searchItems(p.name + ' ' + p.artist, 'album'), want = foldKey(p.name);
      var hit = (hits || []).filter(function (a) { return foldKey(a.name) === want; })[0] || (hits || [])[0];
      if (hit) return { id: hit.id, name: hit.name, artist: hit.artist || p.artist, art: hit.art || p.art, year: hit.year || p.year, artistId: hit.artistId || '' };
    } catch (e) {}
    return { id: 'x' + foldKey(p.artist + p.name), name: p.name, artist: p.artist, art: p.art, year: p.year, artistId: '' };
  }
  /* One recognisable record per picked artist: prefer one that is in the app's own famous pool,
     else the first with a sleeve. Falls back to famous records so there are always three. */
  // Not the record someone means by an artist: live, compilations, remixes, deluxe reissues, tributes, karaoke.
  var NOT_STUDIO = /\b(live|greatest hits|best of|the very best|essential|collection|compilation|anthology|remix(es|ed)?|karaoke|tribute|covers?|instrumentals?|unplugged|sessions?|demos?|b-?sides|rarities|soundtrack|ost|deluxe|expanded|anniversary|remaster(ed)?|box set|hits)\b/i;
  async function albumsFor(picks) {
    var pool = []; try { pool = (window.VinalPool && VinalPool.albums) || []; } catch (e) {}
    var famousKeys = {}; pool.forEach(function (r) { famousKeys[foldKey(r[1]) + '|' + foldKey(r[0])] = 1; });
    var order = picks.slice().sort(function () { return Math.random() - .5; }).slice(0, 6), out = [], seen = {};
    var got = await Promise.all(order.map(function (a) {
      if (!window.spotifyGet) return Promise.resolve(null);
      return spotifyGet('/artists/' + encodeURIComponent(a.id) + '/albums?' + new URLSearchParams({ include_groups: 'album', name: a.name }).toString()).catch(function () { return null; });
    }));
    got.forEach(function (res, i) {
      var items = ((res && res.items) || []).filter(function (x) { return x && x.id && x.images && x.images[0]; });
      if (!items.length) return;
      // famous pool first, then a plain studio album (the first the catalogue lists is often a compilation), else anything
      var studio = items.filter(function (x) { return !NOT_STUDIO.test(x.name || ''); });
      var best = items.filter(function (x) { return famousKeys[foldKey(order[i].name) + '|' + foldKey(x.name)]; })[0] || studio[0] || items[0];
      if (seen[best.id]) return; seen[best.id] = 1;
      out.push({ id: best.id, name: best.name, artist: order[i].name, art: best.images[0].url, year: String(best.release_date || '').slice(0, 4), artistId: order[i].id });
    });
    out = out.slice(0, 3);
    if (out.length < 3) {
      var more = await Promise.all(famous(3 - out.length + 2).map(resolveFamous));
      more.forEach(function (m) { if (out.length < 3 && !seen[m.id]) { seen[m.id] = 1; out.push(m); } });
    }
    return out;
  }
  function albumsPrefetch(picks) {
    _albP = albumsFor(picks).then(function (list) { preloadImgs(list.map(function (a) { return a.art; })); return list; }).catch(function () { return []; });
    loadFlame();
    return _albP;
  }
  function scoreColour(v) {
    try { if (window.albumColor) return albumColor(v); } catch (e) {}
    return 'hsl(' + Math.round(v * 1.25) + ' 70% 58%)';
  }
  /* The three records sit on a ring, 120 degrees apart, and the whole ring is ONE angle (th). The record
     at the front is big and bright; the other two stand behind it, left and right, smaller, darker and
     tilted in. A drag turns the ring 1:1 under the finger; letting go throws it with the finger's speed and a
     spring settles it on the nearest record (never more than one record per flick). Every card is placed
     with its own perspective() so they share one vanishing point and stack by z-index: no preserve-3d
     (WebKit sorts and hit-tests it differently). Darkening is a sibling layer, never a filter on the sleeve. */
  function albumStep(host) {
    host.innerHTML =
      '<div class="onb2-step onb2-album">' +
        '<div><h1 class="onb2-h">Rate an album</h1><p class="onb2-sub" id="onb2-asub">Turn the records. Score the ones you know.</p></div>' +
        '<div class="onb2-car" id="onb2-car" role="group" aria-roledescription="carousel" aria-label="Albums to rate" tabindex="0"><i class="onb2-floor" aria-hidden="true"></i></div>' +
        '<div class="onb2-meta" id="onb2-meta" aria-live="polite"><h3></h3><p></p></div>' +
        '<div class="onb2-dots" id="onb2-dots" aria-hidden="true"></div>' +
        '<div class="onb2-rate"><div class="onb2-score unset" id="onb2-sc" aria-live="polite">Drag to rate</div>' +
          '<div class="onb2-trk unset" id="onb2-trk" role="slider" tabindex="0" aria-label="Your score out of 100" aria-valuemin="0" aria-valuemax="100"><i class="knob"></i></div></div>' +
        '<p class="onb2-swipe" id="onb2-swipe" aria-live="polite"></p>' +
        '<div class="onb2-foot">' + btn('Continue', 'onb2-go') + '</div>' +
      '</div>';
    var swipeT = el('onb2-swipe'), car = el('onb2-car'), meta = el('onb2-meta'), dots = el('onb2-dots'), sc = el('onb2-sc'), trk = el('onb2-trk'), b = el('onb2-go');
    var albums = [], vals = [], cards = [], N = 0, active = 0, dead = false, lastTick = -1;
    var th = 0, thT = 0, thV = 0, raf = 0, last = 0, dragging = false, touched = false, hintT = 0, hinted = false;
    var CW = 0, R = 0, STEP = 120, wrap = false;

    function ratedN() { return vals.filter(function (v) { return v != null; }).length; }
    function mod(a, m) { return ((a % m) + m) % m; }
    function paintDots() { dots.innerHTML = albums.map(function (_, i) { return '<i class="' + (i === active ? 'now ' : '') + (vals[i] != null ? 'done' : '') + '"></i>'; }).join(''); }
    function paintRate() {
      var v = vals[active], unset = v == null;
      trk.classList.toggle('unset', unset); sc.classList.toggle('unset', unset);
      trk.style.setProperty('--v', unset ? 50 : v);
      sc.textContent = unset ? 'Drag to rate' : String(v);
      sc.style.color = unset ? '' : scoreColour(v);
      trk.setAttribute('aria-valuenow', unset ? '' : String(v)); trk.setAttribute('aria-valuetext', unset ? 'Not rated' : v + ' out of 100');
      b.disabled = ratedN() < 1;
      paintDots();
      // the way to the other records, said in words under the score (1.01 final)
      if (N > 1) {
        var left = N - ratedN(), t = !left ? 'All ' + N + ' rated. Nice.' : vals[active] != null ? 'Swipe the record for the next one' : 'Swipe sideways to rate more albums';
        if (swipeT.textContent !== t) swipeT.textContent = t;
        swipeT.classList.toggle('done', !left);
      }
    }
    function paintCard(i) {
      var c = cards[i]; if (!c) return;
      var v = vals[i], chip = c.querySelector('.chip'), has = v != null;
      c.classList.toggle('rated', has);
      if (has) { var col = scoreColour(v); c.style.setProperty('--sc', col); chip.textContent = String(v); }
    }
    function setMeta() {
      var a = albums[active]; if (!a) return;
      meta.classList.add('swap');
      setTimeout(function () {
        meta.querySelector('h3').textContent = a.name;
        meta.querySelector('p').textContent = a.artist + (a.year ? ' · ' + a.year : '');
        meta.classList.remove('swap');
      }, 110);
    }
    function measure() { var c = cards[0]; CW = (c && c.offsetWidth) || 240; R = CW * .82; }
    /* One pose per card from the one angle. phi 0 = front; the ring turns about a vertical axis behind the front card. */
    function place() {
      for (var i = 0; i < N; i++) {
        var phi = mod(i * STEP - th + 180, 360) - 180, rad = phi * Math.PI / 180, c = Math.cos(rad), s = Math.sin(rad);
        var x = CW * 1.2 * s, z = R * (c - 1) * 1.25, y = -(1 - c) * CW * .14;
        var tilt = -s * 30, depth = (1 - c) / 2;
        var el = cards[i];
        el.style.transform = 'perspective(1050px) translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,' + z.toFixed(1) + 'px) rotateY(' + tilt.toFixed(2) + 'deg)';
        el.style.zIndex = String(10 + Math.round(c * 10));
        el.style.setProperty('--gx', (phi / 2).toFixed(1));   // the sleeve's gloss slides as it turns
        el.firstElementChild.nextElementSibling.style.opacity = Math.min(.7, depth * .98).toFixed(3);   // .shade
        el.style.pointerEvents = Math.abs(phi) < 40 ? 'auto' : 'none';
      }
      var idx = mod(Math.round(th / STEP), N);
      if (idx !== active) { active = idx; buzz('select'); setMeta(); paintRate(); }
    }
    function frame(now) {
      raf = 0; if (dead) return;
      var dt = Math.min((now - (last || now)) / 1000, .04); last = now;
      if (!dragging) {
        /* 1.01 final: slower and deliberate. A softer spring, damped just short of critical, so a record glides
           in and settles without a bounce; the throw it inherits is capped (see release). */
        var k = 62, zeta = .94, c = 2 * Math.sqrt(k) * zeta;
        thV += (k * (thT - th) - c * thV) * dt; th += thV * dt;
        if (Math.abs(thT - th) < .06 && Math.abs(thV) < .6) { th = thT; thV = 0; place(); if (settleFrom != null && mod(Math.round(th / STEP), N) !== settleFrom) buzz('soft'); settleFrom = null; return; }
      }
      place(); raf = requestAnimationFrame(frame);
    }
    var settleFrom = null;
    function kick() { if (!raf && !dead) { last = 0; raf = requestAnimationFrame(frame); } }
    function to(i) { if (!wrap) i = Math.max(0, Math.min(N - 1, i)); thT = i * STEP; settleFrom = mod(Math.round(th / STEP), N); if (reduced()) { th = thT; thV = 0; place(); } else kick(); }
    function bound(v) { return wrap ? v : Math.max(-STEP * .35, Math.min((N - 1) * STEP + STEP * .35, v)); }

    var down = null;
    car.addEventListener('pointerdown', function (e) {
      if (N < 2) return;
      touched = true; clearTimeout(hintT);
      var card = e.target.closest && e.target.closest('.onb2-card');
      down = { x: e.clientX, t: e.timeStamp, th0: th, i0: Math.round(th / STEP), card: card ? +card.dataset.i : -1, v: 0, lx: e.clientX, lt: e.timeStamp, moved: 0 };
      dragging = true; thV = 0;
      try { car.setPointerCapture(e.pointerId); } catch (x) {}
      kick();
    });
    car.addEventListener('pointermove', function (e) {
      if (!down) return;
      var dx = e.clientX - down.x; down.moved = Math.max(down.moved, Math.abs(dx));
      var degPerPx = STEP / (CW * .9);
      th = bound(down.th0 - dx * degPerPx);
      var dt = Math.max(1, e.timeStamp - down.lt);
      down.v = ((e.clientX - down.lx) / dt) * 1000 * degPerPx * -.55 + down.v * .45; down.lx = e.clientX; down.lt = e.timeStamp;
    });
    function release(e) {
      if (!down) return;
      var d = down; down = null; dragging = false;
      if (d.moved < 7 && d.card >= 0) {            // a tap on a record behind the front one brings it forward
        var phi = mod(d.card * STEP - th + 180, 360) - 180;
        if (Math.abs(phi) > 40) { buzz('select'); var t = Math.round(th / STEP) + Math.round(phi / STEP); to(t); return; }
      }
      /* One record per gesture, whatever the speed: a quarter-turn of drag or a real flick moves on, less springs back. */
      var cur = th / STEP, moved = cur - d.i0, fling = Math.abs(d.v) > 160 ? (d.v > 0 ? 1 : -1) : 0;
      var tgt = Math.abs(moved) > .26 ? d.i0 + (moved > 0 ? 1 : -1) : fling && Math.sign(moved || fling) === fling ? d.i0 + fling : d.i0;
      tgt = Math.max(d.i0 - 1, Math.min(d.i0 + 1, tgt));
      thV = Math.max(-150, Math.min(150, d.v * .4)); to(tgt);
    }
    car.addEventListener('pointerup', release); car.addEventListener('pointercancel', release);
    car.addEventListener('keydown', function (e) {
      var d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!d || N < 2) return;
      e.preventDefault(); touched = true; to(Math.round(thT / STEP) - d);
    });

    function set(v) {
      v = Math.max(0, Math.min(100, Math.round(v)));
      var first = vals[active] == null;
      vals[active] = v;
      if (first) buzz('select'); else if (Math.floor(v / 10) !== lastTick) buzz('tap');
      lastTick = Math.floor(v / 10);
      paintRate(); paintCard(active);
    }
    function fromX(e) { var r = trk.getBoundingClientRect(); return ((e.clientX - r.left) / r.width) * 100; }
    trk.addEventListener('pointerdown', function (e) { trk.setPointerCapture(e.pointerId); trk._d = 1; touched = true; set(fromX(e)); e.preventDefault(); });
    trk.addEventListener('pointermove', function (e) { if (trk._d) set(fromX(e)); });
    ['pointerup', 'pointercancel'].forEach(function (n) { trk.addEventListener(n, function () { trk._d = 0; }); });
    trk.addEventListener('keydown', function (e) {
      var d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0;
      if (!d) return; e.preventDefault(); set((vals[active] == null ? 50 : vals[active]) + d * (e.shiftKey ? 10 : 1));
    });
    b.addEventListener('click', function () {
      if (ratedN() < 1) return;
      b.disabled = true; buzz('press');
      var saved = 0, names = [];
      albums.forEach(function (a, i) {
        if (vals[i] == null) return;      // an untouched slider is not a rating
        try { saveAlbum(a, vals[i]); saved++; names.push(a.name); } catch (e) { report('onboarding rating not saved', e); }
        try { if (window.logActivity && window.ICONS) logActivity(ICONS.star, 'Rated', a.name, vals[i]); } catch (e) {}
      });
      S.rated = saved; S.ratedNames = names.slice(0, 3); save(); advance();
    });
    // a quiet nudge so the ring is discoverable: a short turn and back, once, if nobody has touched it
    function hint() {
      if (dead || touched || hinted || N < 2 || reduced()) return; hinted = true;
      var base = thT; thT = base + 15; settleFrom = null; kick();
      setTimeout(function () { if (!dead && !touched) { thT = base; kick(); } }, 620);
    }
    (_albP || (_albP = albumsFor(readTaste()))).then(function (list) {
      if (dead) return;
      albums = list; vals = list.map(function () { return null; }); N = list.length; wrap = N === 3; STEP = 120;
      car.insertAdjacentHTML('beforeend', list.map(function (a, i) {
        return '<div class="onb2-card" data-i="' + i + '"><div class="face"><img src="' + esc(a.art) + '" alt="' + esc(a.name + ' by ' + a.artist) + '" decoding="async" draggable="false" ' + (i ? '' : 'fetchpriority="high"') + '></div>' +
          '<i class="shade" aria-hidden="true"></i><i class="halo" aria-hidden="true"></i><b class="chip" aria-hidden="true"></b></div>';
      }).join(''));
      if (!list.length) car.insertAdjacentHTML('beforeend', '<p class="onb2-empty">No albums to show right now.</p>');
      cards = [].slice.call(car.querySelectorAll('.onb2-card'));
      meta.querySelector('h3').textContent = (list[0] || {}).name || '';
      meta.querySelector('p').textContent = list[0] ? list[0].artist + (list[0].year ? ' · ' + list[0].year : '') : '';
      measure(); place(); paintRate();
      car.classList.add('ready');
      if (N > 1) hintT = setTimeout(hint, 2200);
    });
    var ro = window.ResizeObserver ? new ResizeObserver(function () { if (cards.length) { measure(); place(); } }) : null;
    if (ro) ro.observe(car);
    // Look-check and tests: turn the ring to a record (or an exact angle) without a gesture.
    window.__onbRing = function (i, deg) { touched = true; clearTimeout(hintT); if (deg != null) { th = thT = deg; thV = 0; place(); } else to(i); };
    return { destroy: function () { dead = true; clearTimeout(hintT); if (raf) cancelAnimationFrame(raf); if (ro) ro.disconnect(); try { delete window.__onbRing; } catch (e) { window.__onbRing = null; } } };
  }

  /* ---- 5. ignite your streak ---------------------------------------------------------- */
  /* The flame has three states and the screen leads you through them: an ember on black that breathes;
     a flame that grows as the finger climbs (haptics rise with it); and, past the threshold, the ignition
     itself: a surge, a flash on the room, a shower of sparks, then a flame that keeps burning. */
  /* The streak this person will be on once today is claimed (wallet_daily_login: +1 after yesterday, else 1),
     from the wallet the app already holds (UTC days, as the server and the reminder at index.html ~9347 count them). */
  function streakDay() {
    try {
      var w = window.Wallet && Wallet.get && Wallet.get(), n = (w && w.login_streak) || 0, last = w && w.login_last_date && String(w.login_last_date).slice(0, 10);
      var day = function (k) { return new Date(Date.now() - k * 864e5).toISOString().slice(0, 10); };
      return last === day(0) ? Math.max(1, n) : last === day(1) ? n + 1 : 1;
    } catch (e) { return 1; }
  }
  function igniteStep(host) {
    host.innerHTML =
      '<div class="onb2-step onb2-ign" id="onb2-ign">' +
        '<div class="onb2-igtop"><h1 class="onb2-h" id="onb2-igh">Ignite your streak</h1><p class="onb2-sub" id="onb2-igsub">Open VINALL every day. The flame keeps count.</p></div>' +
        '<div class="onb2-day" id="onb2-day" aria-hidden="true"><b>' + streakDay() + '</b><small>day streak</small></div>' +
        '<div class="onb2-hint" id="onb2-hint"><span class="chev">' + I.chev + I.chev + '</span><span class="t">Swipe up to ignite</span>' +
          '<button class="onb2-alt" id="onb2-tap" type="button">Or tap here to ignite</button></div>' +
        '<div class="onb2-foot onb2-after" id="onb2-after">' + btn('Continue', 'onb2-go') + '</div>' +
      '</div>';
    var zone = el('onb2-ign'), hint = el('onb2-hint'), sub = el('onb2-igsub'), head = el('onb2-igh'), tap = el('onb2-tap'), after = el('onb2-after'), cont = el('onb2-go');
    var f = null, lit = !!S.lit && fx && fx.isIgnited && fx.isIgnited(), dead = false, down = null, level = 0, ticked = 0, last = null, auto = 0;
    cont.disabled = false;
    try { if (window.Sfx && Sfx.preload) Sfx.preload('fire'); } catch (e) {}
    loadFlame().then(function () { if (dead) return; f = fxUp(); if (f) { f.base(.62, true); if (!lit) f.set(0); else f.settle(1); } });
    function pulse(list) { list.forEach(function (p) { setTimeout(function () { if (!dead) buzz(p[1]); }, p[0]); }); }
    function ignite() {
      if (lit) return; lit = true; down = null;
      hint.classList.add('gone');
      /* The ignition's sound, started on the same frame as the surge and the first haptic. Once: `lit`
         guards it, and Back onto a lit screen does not ignite again. It plays out its own settle
         (assets/sound.js, SOUNDS.fire.env) and is faded early by fxDown, the cover lifting, or the app hiding. */
      try { if (window.Sfx) Sfx.play('fire'); } catch (e) {}
      // the ignition: a thump, a second beat as the surge peaks, then the settle
      pulse([[0, 'big'], [150, 'press'], [300, 'tap'], [520, 'soft'], [900, 'good']]);
      try { if (!f) f = fxUp(); if (f) f.ignite(); } catch (e) { report('flame ignite failed', e); }
      S.lit = true; save();
      setTimeout(function () { if (dead) return; head.textContent = 'It’s lit.'; sub.textContent = 'Day one starts now.'; zone.classList.add('lit'); }, reduced() ? 0 : 700);
      setTimeout(function () { if (!dead) { after.classList.add('on'); } }, reduced() ? 0 : 1700);
      if (!window.__onbHold) auto = setTimeout(function () { if (!dead && STEPS[S.step] === 'ignite') advance(); }, 9000);
    }
    zone.addEventListener('pointerdown', function (e) {
      if (lit || e.target.closest('.onb2-alt')) return;
      down = { y: e.clientY, t: e.timeStamp, id: e.pointerId }; last = { y: e.clientY, t: e.timeStamp, v: 0 };
      try { zone.setPointerCapture(e.pointerId); } catch (x) {}
    });
    zone.addEventListener('pointermove', function (e) {
      if (!down || lit) return;
      var span = Math.max(240, zone.clientHeight * .4);
      level = Math.max(0, Math.min(1, (down.y - e.clientY) / span));
      var dt = Math.max(1, e.timeStamp - last.t); last.v = (last.y - e.clientY) / dt * .6 + last.v * .4; last.y = e.clientY; last.t = e.timeStamp;
      if (f) f.set(level);
      // haptics climb with the flame: light ticks low down, firmer ones as it nears the threshold
      var band = Math.floor(level * 6); if (band > ticked) { ticked = band; buzz(band < 3 ? 'soft' : band < 5 ? 'tap' : 'select'); } else if (band < ticked) ticked = band;
      hint.style.opacity = String(Math.max(0, 1 - level * 1.7));
      if (level >= .98) { down = null; ignite(); }
    });
    function up() {
      if (!down) return; down = null;
      if (lit) return;
      if (level >= .72 || (last && last.v > .8 && level > .4)) { ignite(); return; }
      level = 0; ticked = 0; if (f) f.set(0); hint.style.opacity = '';
    }
    zone.addEventListener('pointerup', up); zone.addEventListener('pointercancel', up);
    tap.addEventListener('click', ignite);
    cont.addEventListener('click', function () { if (!lit) return; clearTimeout(auto); cont.disabled = true; buzz('press'); advance(); });
    zone.tabIndex = 0; zone.setAttribute('aria-label', 'Ignite your streak. Swipe up, or press Enter.');
    zone.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { if (e.target === zone) { e.preventDefault(); ignite(); } } });
    if (lit) { hint.classList.add('gone'); head.textContent = 'It’s lit.'; sub.textContent = 'Day one starts now.'; zone.classList.add('lit'); after.classList.add('on'); }
    return { destroy: function () { dead = true; clearTimeout(auto); } };
  }

  /* ---- 6. commit to a streak ------------------------------------------------------------ */
  var GOALS = [
    { d: 3, r: 3000, f: .34 }, { d: 7, r: 10000, f: .52 }, { d: 14, r: 25000, f: .76 }, { d: 30, r: 75000, f: 1 }
  ];   // rewards are printed from the server's answer once committed; these are only the preview
  function streakStep(host) {
    host.innerHTML =
      '<div class="onb2-step onb2-streak">' +
        '<div><h1 class="onb2-h">Commit to a streak</h1><p class="onb2-sub">Open VINALL every day. Miss one and it starts again from day one.</p></div>' +
        '<div class="onb2-goalbox"><div class="onb2-days" aria-live="polite"><span id="onb2-n">7</span><small id="onb2-u">days</small></div>' +
          '<p class="onb2-reward">' + I.disc + '<span><b id="onb2-r">10,000</b> Discs when you get there</span></p></div>' +
        '<div class="onb2-dial" id="onb2-dial" role="slider" tabindex="0" aria-label="Streak goal in days" aria-valuemin="3" aria-valuemax="30">' +
          '<div class="rail"></div><div class="fill" id="onb2-fill"></div>' +
          GOALS.map(function (g, i) { return '<button class="stop" type="button" data-i="' + i + '" style="--p:' + (i / 3) + '" aria-label="' + g.d + ' days"><i></i><span>' + g.d + '</span></button>'; }).join('') +
          '<div class="knob" id="onb2-knob"></div></div>' +
        '<div class="onb2-foot">' + btn('Commit to 7 days', 'onb2-go') + '</div>' +
      '</div>';
    var dial = el('onb2-dial'), knob = el('onb2-knob'), fill = el('onb2-fill'), n = el('onb2-n'), u = el('onb2-u'), r = el('onb2-r'), b = el('onb2-go');
    var idx = Math.max(0, GOALS.map(function (g) { return g.d; }).indexOf(S.goal || 7)), f = null, dead = false, dragging = false;
    loadFlame().then(function () { if (!dead) { f = fxUp(); if (f) { f.base(.71); if (f.settle) f.settle(GOALS[idx].f); else f.set(GOALS[idx].f); } } });
    function paint(pos, snap) {
      var p = pos == null ? idx / 3 : pos;
      knob.style.setProperty('--p', p); fill.style.setProperty('--p', p);
      dial.querySelectorAll('.stop').forEach(function (s, i) { s.classList.toggle('on', i <= Math.round(p * 3 - .0001) && p > 0 || i === 0 && p === 0); s.classList.toggle('now', i === idx); });
      if (snap) {
        var g = GOALS[idx];
        n.textContent = g.d; u.textContent = g.d === 1 ? 'day' : 'days'; r.textContent = fmt(g.r);
        setLabel(b, 'Commit to ' + g.d + ' days'); b.disabled = false;
        dial.setAttribute('aria-valuenow', String(g.d)); dial.setAttribute('aria-valuetext', g.d + ' days, ' + fmt(g.r) + ' Discs');
        if (f) { try { if (f.settle) f.settle(g.f); else f.set(g.f); } catch (e) {} }
      }
    }
    /* 1.01 final: the knob, the number, the reward, the flame and the button move as ONE. While a finger drags, the knob
       follows the finger (pos) and only the readout changes stop; before, every change of stop also snapped the knob
       back to the stop for a frame (the flicker), and a finger resting near a midpoint flipped the stop back and
       forth. Now a stop changes only once the finger is clearly past the midpoint (hysteresis), and release glides. */
    function choose(i, pos) { if (i === idx) return; idx = i; buzz('select'); paint(pos, true); var nn = n; nn.classList.remove('pop'); void nn.offsetWidth; nn.classList.add('pop'); }
    function posFrom(e) { var rc = dial.getBoundingClientRect(), pad = 18; return Math.max(0, Math.min(1, (e.clientX - rc.left - pad) / (rc.width - pad * 2))); }
    function stopAt(p) { var x = p * 3, w = Math.round(x); return w !== idx && Math.abs(x - idx) < .62 ? idx : w; }
    var downAt = null;
    dial.addEventListener('pointerdown', function (e) {
      if (e.button > 0) return;
      dragging = true; dial.classList.add('drag'); try { dial.setPointerCapture(e.pointerId); } catch (x) {}
      var p = posFrom(e); downAt = p; paint(p, false); choose(Math.round(p * 3), p);   // a press lands on the nearest stop at once
    });
    dial.addEventListener('pointermove', function (e) { if (!dragging) return; var p = posFrom(e); paint(p, false); choose(stopAt(p), p); });
    function release() { if (!dragging) return; dragging = false; downAt = null; dial.classList.remove('drag'); paint(null, true); }
    dial.addEventListener('pointerup', release); dial.addEventListener('pointercancel', release); dial.addEventListener('lostpointercapture', release);
    dial.addEventListener('keydown', function (e) {
      var d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0;
      if (!d) return; e.preventDefault(); idx = Math.max(0, Math.min(3, idx + d)); buzz('select'); paint(null, true);
    });
    b.addEventListener('click', async function () {
      b.disabled = true; buzz('press');
      var g = GOALS[idx]; S.goal = g.d; S.goalSet = false; save();
      try {
        var c = sb(), res = c && await c.rpc('streak_goal_set', { p_days: g.d });
        if (res && !res.error) { S.goalSet = true; save(); } else if (res && res.error) report('streak goal not saved', res.error);
      } catch (e) { report('streak goal not saved', e); }
      advance();
    });
    paint(null, true);
    return { destroy: function () { dead = true; } };
  }

  /* Claimed server-side, once. Called after the daily login and at the end of onboarding; a
     goal that is not reached yet, or already paid, simply answers no. */
  async function goalCheck() {
    var c = sb(); if (!c || !(window.Cloud && Cloud.isOn && Cloud.isOn())) return null;
    try {
      var st = await c.rpc('streak_goal_state');
      if (!st.data || !st.data.ready) return null;
      var res = await c.rpc('streak_goal_claim');
      var d = res.data;
      if (d && d.claimed) {
        try { if (window.Wallet && Wallet.refresh) await Wallet.refresh(); } catch (e) {}
        try { if (window.Sfx) Sfx.play('discs'); if (window.buzz) buzz('good'); } catch (e) {}
        try { if (window.toast) toast(d.goal + '-day streak. +' + fmt(d.earned) + ' Discs'); } catch (e) {}
        return d;
      }
    } catch (e) { report('streak goal claim failed', e); }
    return null;
  }

  /* ---- 8. the finale: the app being made for you ------------------------------------------- */
  /* Not a spinner and not a timer. Four real jobs run (the profile, the streak, the For You build and the
     hand-over to Home); the counter climbs 0 to 99 one whole number at a time, quick at first and easing,
     then waits at 99 for the jobs. It reads 100 only if they all finished. If one is slow the screen says
     so; if one fails it says what will finish in the background. It never claims more than is true. */
  var HOLD_MIN = 2200, HOLD_MAX = 10000, COUNT_MS = 6800;
  function listNames(a) {
    var n = a.map(function (x) { return x.name; }).filter(Boolean);
    if (!n.length) return '';
    if (n.length === 1) return n[0];
    if (n.length === 2) return n[0] + ' and ' + n[1];
    return n[0] + ', ' + n[1] + ' and ' + (n.length - 2 === 1 ? n[2] : (n.length - 2) + ' more');
  }
  function withTimeout(p, ms) {
    return new Promise(function (res) {
      var t = setTimeout(function () { res({ ok: false, slow: true }); }, ms);
      Promise.resolve(p).then(function (v) { clearTimeout(t); res(v && typeof v === 'object' && 'ok' in v ? v : { ok: v !== false }); },
        function (e) { clearTimeout(t); report('finale job failed', e); res({ ok: false }); });
    });
  }
  function goalJob() {
    if (!S.goal) return Promise.resolve({ ok: true });
    if (S.goalSet) return Promise.resolve({ ok: true });
    var c = sb(); if (!c) return Promise.resolve({ ok: false });
    return c.rpc('streak_goal_set', { p_days: S.goal }).then(function (r) { if (r && !r.error) { S.goalSet = true; save(); return { ok: true }; } return { ok: false }; });
  }
  function feedJob() {
    if (!window.ForYou || !ForYou.build) return Promise.resolve({ ok: true });
    return Promise.resolve(ForYou.build(true)).then(function () { return { ok: !!document.querySelector('#fy-feed .fy-card') }; });
  }

  function welcomeStep(host) {
    var name = currentName(), picks = readTaste(), goal = S.goal, rated = S.rated | 0, rm = reduced();
    var who = listNames(picks.slice(0, 3));
    var jobs = [
      { k: 'rate', show: rated > 0, pend: 'Adding your ' + (rated === 1 ? 'rating' : rated + ' ratings') + ' to your collection', done: (rated === 1 ? 'Your rating is' : 'Your ' + rated + ' ratings are') + ' in your collection', fail: '' },
      { k: 'feed', show: true, pend: who ? 'Building For You around ' + who : 'Building your For You', done: who ? 'For You is built around ' + who : 'For You is built', fail: 'For You will finish building in the background' },
      { k: 'goal', show: !!goal, pend: 'Setting your ' + goal + '-day streak', done: goal + '-day streak set', fail: 'Your streak will sync in the background' },
      { k: 'me', show: true, pend: 'Setting up your profile', done: 'Profile ready', fail: 'Your profile will finish setting up in the background' }
    ].filter(function (j) { return j.show; });
    var first = picks[0] && picks[0].name;
    var HEAD = [
      [0, name ? 'Reading your taste, ' + name + '.' : 'Reading your taste.'],
      [20, first ? 'Starting from ' + first + '.' : (rated ? 'Starting from what you rated.' : 'Starting from a clean slate.')],
      [42, 'Looking for records you haven’t met yet.'],
      [66, 'Lining up your first discoveries.'],
      [84, 'Making VINALL yours.']
    ];
    host.innerHTML =
      '<div class="onb2-step onb2-fin' + (rm ? ' calm' : '') + '">' +
        '<div class="onb2-fin-top"><h1 class="onb2-h" id="onb2-fh" aria-live="polite">' + esc(HEAD[0][1]) + '</h1><p class="onb2-sub" id="onb2-fs">Getting everything ready.</p></div>' +
        '<div class="onb2-fin-bot">' +
          (rm ? '' : '<div class="onb2-pct" aria-hidden="true"><b id="onb2-n">0</b><span>%</span></div>' +
            '<div class="onb2-bar" id="onb2-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" aria-label="Setting up VINALL"><i id="onb2-fill"></i><s id="onb2-head"></s></div>') +
          '<ul class="onb2-jobs" id="onb2-jobs">' + jobs.map(function (j) { return '<li data-k="' + j.k + '"><span class="tick" aria-hidden="true">' + I.check + '</span><span class="tx">' + esc(j.pend) + '</span></li>'; }).join('') + '</ul>' +
        '</div>' +
      '</div>';
    var fh = el('onb2-fh'), fs2 = el('onb2-fs'), nEl = el('onb2-n'), fill = el('onb2-fill'), bar = el('onb2-bar'), jobsEl = el('onb2-jobs');
    var dead = false, f = null, state = {}, shown = 0, t0 = 0, holdAt = 0, raf = 0, headI = -1, finished = false, lastBeat = 0, milestone = 0;
    S.step = STEPS.indexOf('welcome'); save();
    loadFlame().then(function () { if (dead) return; f = fxUp(); if (f) { f.base(.58, true); f.settle(.42); } });

    function mark(k, res) {
      state[k] = res;
      var li = jobsEl.querySelector('[data-k="' + k + '"]'), j = jobs.filter(function (x) { return x.k === k; })[0];
      if (!li || !j) return;
      li.classList.add(res.ok ? 'ok' : 'bad');
      li.querySelector('.tx').textContent = res.ok ? j.done : (res.slow ? 'Still working on ' + j.pend.charAt(0).toLowerCase() + j.pend.slice(1) : j.fail || j.done);
      if (res.ok) buzz('tap');
    }
    function settled() { return jobs.every(function (j) { return state[j.k]; }); }
    function allOk() { return jobs.every(function (j) { return state[j.k] && state[j.k].ok; }); }

    // the real work
    jobs.forEach(function (j, i) {
      var p = j.k === 'rate' ? new Promise(function (r) { setTimeout(function () { r({ ok: true }); }, rm ? 0 : 500); })
        : j.k === 'feed' ? withTimeout(feedJob(), 9000)
        : j.k === 'goal' ? withTimeout(goalJob(), 8000)
        : withTimeout(ensureUsername(), 8000);
      p.then(function (r) { if (!dead) mark(j.k, r); });
    });
    try { if (window.renderStats) { renderStats(); renderAlbums(); renderSongs(); if (window.renderProfile) renderProfile(); } } catch (e) {}

    function setHead(txt) { if (fh.textContent === txt) return; fh.classList.add('swap'); setTimeout(function () { if (dead) return; fh.textContent = txt; fh.classList.remove('swap'); }, 170); }
    function paint() {
      if (nEl) nEl.textContent = String(shown);
      if (fill) { fill.style.transform = 'scaleX(' + (shown / 100).toFixed(4) + ')'; el('onb2-head').style.left = shown + '%'; bar.setAttribute('aria-valuenow', String(shown)); }
      var hi = 0; for (var q = 0; q < HEAD.length; q++) if (shown >= HEAD[q][0]) hi = q;
      if (hi !== headI && shown < 99) { headI = hi; setHead(HEAD[hi][1]); }
      if (f && shown < 99) f.settle(.42 + .5 * (shown / 99));
      var m = Math.floor(shown / 20); if (m > milestone && shown < 99) { milestone = m; buzz('soft'); }
    }
    function done100() {
      if (finished) return; finished = true;
      shown = 100; paint(); if (nEl) nEl.classList.add('full');
      setHead(name ? 'You’re in, ' + name + '.' : 'You’re in.'); fs2.textContent = 'Your VINALL is ready.';
      host.firstElementChild.classList.add('full');
      try { if (f) f.flare(1); } catch (e) {}
      buzz('big'); setTimeout(function () { buzz('good'); }, 220);
      setTimeout(function () { if (!dead) finish(); }, rm ? 200 : 1500);
    }
    function early() {   // a job is slow or failed: say so, never a false 100, then carry on into Home
      if (finished) return; finished = true;
      var slow = jobs.some(function (j) { return !state[j.k] || state[j.k].slow; });
      setHead(slow ? 'Taking a little longer than usual.' : 'Nearly there.');
      fs2.textContent = slow ? 'VINALL will finish setting up in the background.' : 'A few things will finish in the background.';
      host.firstElementChild.classList.add('soft');
      buzz('warn');
      setTimeout(function () { if (!dead) finish(); }, rm ? 400 : 2400);
    }
    function loop(now) {
      raf = 0; if (dead || finished) return;
      if (!t0) t0 = now;
      var t = now - t0;
      if (shown < 99) {
        // quick at first, easing into 99: the target is a curve, the display moves one whole number per frame at most
        var tgt = Math.round(99 * (1 - Math.pow(1 - Math.min(1, t / COUNT_MS), 2.7)));
        if (tgt > shown) { shown++; paint(); }
      } else {
        if (!holdAt) { holdAt = now; fs2.textContent = 'Almost there.'; setHead(name ? 'Almost there, ' + name + '.' : 'Almost there.'); }
        var h = now - holdAt;
        if (f) { var beat = Math.floor(h / 820); if (beat !== lastBeat) { lastBeat = beat; f.flare(.45 + Math.min(.4, beat * .1)); buzz('soft'); } }
        if (settled() && h >= HOLD_MIN) { if (allOk()) { done100(); return; } early(); return; }
        if (h >= HOLD_MAX) { early(); return; }
      }
      raf = requestAnimationFrame(loop);
    }
    if (rm) {   // no counting for reduced motion: the jobs still run, and Home follows when they are done or slow
      fs2.textContent = 'Getting everything ready.';
      var wait = setInterval(function () { if (dead) { clearInterval(wait); return; } if (settled()) { clearInterval(wait); allOk() ? done100() : early(); } }, 120);
      setTimeout(function () { if (!dead && !finished) { clearInterval(wait); early(); } }, HOLD_MAX);
    } else raf = requestAnimationFrame(loop);
    // Look-check hook: freeze the counter at a number (never touches the jobs)
    window.__onbFinale = { show: function (n) { shown = Math.max(0, Math.min(99, n | 0)); t0 = 0; finished = false; paint(); }, stop: function () { dead = true; if (raf) cancelAnimationFrame(raf); } };
    return { destroy: function () { dead = true; if (raf) cancelAnimationFrame(raf); try { delete window.__onbFinale; } catch (e) {} } };
  }

  /* ---- finishing ------------------------------------------------------------------------------ */
  /* The old flow asked for a username; this one asks for a name. Everything else in the app
     still keys on a unique username, so one is made from the name (editable in Edit profile).
     Answers true when a username exists (or was made), false when it could not be saved. */
  async function ensureUsername() {
    try {
      if (!window.Cloud || !Cloud.isOn || !Cloud.isOn() || !Cloud.saveProfile) return { ok: true };
      var p = Cloud.getProfile && Cloud.getProfile();
      if (p && p.username && !/^user_[0-9a-f]{8}$/.test(p.username)) return { ok: true };
      var base = String(S.name || 'listener').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9_]+/g, '').slice(0, 14);
      if (base.length < 3) base = (base + 'vinall').slice(0, 8);
      for (var i = 0; i < 6; i++) {
        var cand = i === 0 ? base : base + '_' + String(Math.floor(1000 + Math.random() * 9000));
        if (window.validUsername && !validUsername(cand)) continue;
        if (window.hasSlur && hasSlur(cand)) continue;
        var res = await Cloud.saveProfile({ username: cand });
        if (!res || !res.error) return { ok: true };
        if (!/duplicate|unique/i.test(String(res.error))) { report('onboarding username failed', res.error); return { ok: false }; }
      }
      return { ok: false };
    } catch (e) { report('onboarding username failed', e); return { ok: false }; }
  }
  /* The hand-over. Home is built and painted underneath first; then the cover lifts. */
  async function finish() {
    if (finish._done) return; finish._done = true;
    S.done = true; S.v = 3; save();
    try {   // a goal whose commit did not reach the server is sent again here, in the background
      if (S.goal && !S.goalSet) { var c = sb(); if (c) c.rpc('streak_goal_set', { p_days: S.goal }).then(function (r) { if (r && !r.error) { S.goalSet = true; save(); } }); }
    } catch (e) {}
    try { if (window.renderStats) { renderStats(); renderAlbums(); renderSongs(); if (window.renderProfile) renderProfile(); } } catch (e) {}
    try { if (window.goToView) goToView('home'); } catch (e) {}   // Home is ready underneath before the cover lifts
    setTimeout(function () { root.classList.add('leaving'); try { if (window.Sfx && Sfx.stop) Sfx.stop('fire', 0.9); } catch (e) {} }, reduced() ? 0 : 300);
    setTimeout(function () {
      fxDown(); root.classList.remove('open', 'leaving'); document.body.style.overflow = '';
      if (!(window.vxGateUp && vxGateUp())) document.documentElement.classList.remove('vx-lock');
      finish._done = false;
      try { window.dispatchEvent(new Event('vinall:onboarded')); } catch (e) {}
      try { goalCheck(); } catch (e) {}
    }, reduced() ? 60 : 1500);
  }

  var DRAW = { name: nameStep, age: ageStep, artists: artistsStep, album: albumStep, ignite: igniteStep, streak: streakStep, welcome: welcomeStep };

  /* ---- lifecycle ------------------------------------------------------------------------------- */
  function open(under) {
    if (el('onb2') && el('onb2').classList.contains('open')) return;
    build();
    root.classList.toggle('onb2-under', under === true);
    root.classList.add('open');
    document.documentElement.classList.add('vx-lock');   // nothing under the tutorial can scroll (assets/auth.css)
    document.body.style.overflow = 'hidden';
    paintRail(); stage.innerHTML = '';
    draw();
    // 1.0.1: the popular artists are asked for now, behind the name and age steps, not on arrival.
    setTimeout(function () { try { artistPool(); } catch (e) {} }, 0);
  }

  /* Called from Onboard.maybeStart (after sign-in, state merged). */
  function start() {
    var s = read();
    /* The old tutorial ALSO writes crate_onboard_v1 as v:3, with its own step numbers (2 = its Thriller card,
       4 = its finale). Adopting that state here opened this flow at artists or ignite, past the name and the
       age question. Only state this flow wrote (f:2, or the name/band only it stores) resumes; an unfinished
       old-tutorial state starts this flow from the beginning. A finished one stays finished. */
    var mine = s && s.v === 3 && (s.f === 2 || 'name' in s || 'band' in s);
    S = mine ? s : { v: 3, f: 2, step: 0, done: !!(s && s.done) };
    S.f = 2;
    if (S.done) return true;
    // The ignition sound is fetched now, screens before it is needed.
    try { if (window.Sfx && Sfx.preload) Sfx.preload('fire'); } catch (e) {}
    // An account that has been used (3+ rated albums) and never started this flow is not new.
    if (!S.at && (function () { try { return Object.keys(loadAlbums() || {}).length >= 3; } catch (e) { return false; } })()) {
      S.done = true; save(); return true;
    }
    if (!(window.Cloud && Cloud.isOn && Cloud.isOn())) return true;
    if (S.step >= STEPS.length) S.step = STEPS.length - 1;   // saved before the widget step was cut: 6 and 7 both mean the finale
    /* The age question is a precondition (AgeCheck's own overlay is off while this flow is on): never resume
       past it without a band, from this flow or already on the account. */
    var AGE = STEPS.indexOf('age');
    if (S.step > AGE && !S.band) {
      var u = null; try { u = Cloud.getUser && Cloud.getUser(); } catch (e) {}
      var b = u && u.user_metadata && u.user_metadata.age_band;
      if (b === 'adult' || b === '13-17') S.band = b; else S.step = AGE;
    }
    save();
    /* Under the sign-in screen (or the boot cover for a resumed tutorial) it opens at once and without its fade, so
       what dissolves away reveals the tutorial, never Home (1.01 auth/onb final). Otherwise one frame for Home. */
    var cover = (window.vxGateUp && vxGateUp()) || document.documentElement.classList.contains('vx-onb');
    if (cover) open(true); else setTimeout(open, 240);
    return true;
  }

  window.loadTasteArtists = readTaste;
  window.StreakGoal = { check: goalCheck };
  window.Onb2 = {
    on: on, start: start, STEPS: STEPS, finish: finish,
    active: function () { var o = el('onb2'); return !!(o && o.classList.contains('open')); },
    name: currentName,
    _fx: function () { return fx; },   // look-check: the live flame, so a capture can step it on a fixed clock
    // Look-check hook: open straight onto a step with fresh state (never touches the backend).
    _preview: function (step, o) {
      o = o || {};
      S = { v: 3, f: 2, step: Math.max(0, STEPS.indexOf(step || 'name')), done: false, name: o.name !== undefined ? o.name : 'Ben', rated: o.rated || 0, goal: o.goal };
      if (o.picks) writeTaste(o.picks);
      open();
    }
  };
})();
