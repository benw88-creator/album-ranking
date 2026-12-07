/* UI2 — the VINALL 1.01 redesign layer (behind html.u2, see assets/ui2.css).
   Presentation only: nothing here changes a rating, a price, a score scale or a
   stored key. Songs stay /10, albums /100. It reads the same data the old Home
   read (loadAlbums, CollectionWorth, the arcade dailies) and moves the real
   bell / Missions controls instead of re-implementing them. */
(function () {
  'use strict';
  var on = document.documentElement.classList.contains('u2');
  window.U2 = { on: on };
  if (!on) return;
  function $(id) { return document.getElementById(id); }
  function e(s) { return window.esc ? window.esc(s) : String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function th(u, px) { return window.thumb ? window.thumb(u, px) : u; }
  function rights() { return !!(window.Rights && Rights.ON); }
  function albums() { try { return window.loadAlbums ? loadAlbums() : {}; } catch (x) { return {}; } }
  function rated() {
    var all = albums();
    return Object.keys(all).map(function (k) { return all[k]; }).filter(function (a) { return a && a.id && typeof a.score === 'number' && a.art; });
  }
  /* one sleeve per artist, so the stack is not five records by the same act */
  function distinct(list, n) {
    var seen = {}, out = [];
    for (var i = 0; i < list.length && out.length < n; i++) {
      var k = String(list[i].artist || list[i].id).toLowerCase();
      if (seen[k]) continue; seen[k] = 1; out.push(list[i]);
    }
    return out;
  }
  function hue(s) { var h = 0; s = String(s || ''); for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360; return h; }
  /* Records for the decorative sleeves when a crate is empty or short. Both
     providers' urls are stored (the Apple build shows no Deezer image, see
     apple.js), plus each sleeve's average colour, painted under the image so a
     slot is never blank while it decodes. No lookup: zero catalogue calls. */
  /* Genre-diverse, recognisable records (hip-hop, R&B, rock, electronic, alt,
     prog, pop, jazz, soul, grunge, latin...), checked 2026-12-06 against both
     catalogues: title, artist, the sleeve's average colour, the Apple artwork
     path and the Deezer cover id. The first four fan out in For You (front to
     back, as in the reference) and the next two stand in the Arcade. */
  var POP = [
    ['Random Access Memories', 'Daft Punk', '#272929', 'Music115/v4/e8/43/5f/e8435ffa-b6b9-b171-40ab-4ff3959ab661/886443919266.jpg', '311bba0fc112d15f72c8b5a65f0456c1'],
    ['Rumours', 'Fleetwood Mac', '#cfcdc1', 'Music124/v4/4d/13/ba/4d13bac3-d3d5-7581-2c74-034219eadf2b/081227970949.jpg', '9732751ce91d786dcf30069853697078'],
    ['Starboy', 'The Weeknd', '#5a1f25', 'Music115/v4/b5/92/bb/b592bb72-52e3-e756-9b26-9f56d08f47ab/16UMGIM67864.rgb.jpg', '134778e4c4f19ea71c82408300925a9a'],
    ['DAMN.', 'Kendrick Lamar', '#97727e', 'Music112/v4/86/c9/bb/86c9bb30-fe3d-442e-33c1-c106c4d23705/17UMGIM88776.rgb.jpg', '7ce6b8452fae425557067db6e6a1cad5'],
    ['OK Computer', 'Radiohead', '#d2dfe6', 'Music116/v4/07/60/ba/0760ba0f-148c-b18f-d0ff-169ee96f3af5/634904078164.png', '05a186e0a859a36f9cd51cdae2158fe1'],
    ['The Dark Side of the Moon', 'Pink Floyd', '#090806', 'Music221/v4/3e/76/b0/3e76b0e3-762b-2286-a019-8afb19cee541/886445635829.jpg', 'e635a8510c1a74bc089b3566ebbb9cb8'],
    ['Blonde', 'Frank Ocean', '#aca5a3', 'Music115/v4/bb/45/68/bb4568f3-68cd-619d-fbcb-4e179916545d/BlondCover-Final.jpg', 'aa7e6de00b0810f5051aa60b489f58d8'],
    ['Lemonade', 'Beyoncé', '#425249', 'Music123/v4/1d/1f/f1/1d1ff1ea-1720-ae29-9886-0ea89720615c/886447691144.jpg', 'bb119e6869e38e386abf276eef6fe1c2'],
    ['IGOR', 'Tyler, The Creator', '#9d7c85', 'Music125/v4/0c/06/05/0c060581-6242-6a2a-a677-20170f2cf8da/886447710180.jpg', '041ab5ceb6fb6ebf9512966835be9e1b'],
    ['Nevermind', 'Nirvana', '#1178a7', 'Music115/v4/95/fd/b9/95fdb9b2-6d2b-92a6-97f2-51c1a6d77f1a/00602527874609.rgb.jpg', 'f0282817b697279e56df13909962a54a'],
    ['Kind of Blue', 'Miles Davis', '#2b2c2b', 'Music/v4/f0/6e/fe/f06efe3c-af10-e37d-4018-287a7795378a/886444350747.jpg', '88aec77a2c4a8ed8dd3c709a9fe418bc'],
    ['Back to Black', 'Amy Winehouse', '#333a42', 'Music112/v4/cf/3f/09/cf3f0994-980d-d8ed-088d-ae89af256b73/15UMGIM24224.rgb.jpg', '5772b495f0dcdf660d0fc88c4c38a3fa'],
    ['Thriller', 'Michael Jackson', '#76756f', 'Music115/v4/32/4f/fd/324ffda2-9e51-8f6a-0c2d-c6fd2b41ac55/074643811224.jpg', 'f01e09ceb8ad1e96707c1b4aadb5911b'],
    ['Abbey Road', 'The Beatles', '#5c655f', 'Music112/v4/df/db/61/dfdb615d-47f8-06e9-9533-b96daccc029f/18UMGIM31076.rgb.jpg', 'ab08841286faed60be3836909d386917'],
    ['Future Nostalgia', 'Dua Lipa', '#52494b', 'Music116/v4/6c/11/d6/6c11d681-aa3a-d59e-4c2e-f77e181026ab/190295092665.jpg', 'f8364f090ba04f1b19b381ec0390f3e4'],
    ['AM', 'Arctic Monkeys', '#202729', 'Music211/v4/69/9c/b5/699cb5d6-115c-ff73-9d26-e57ea4350d72/887828031795.png', '64e54e307bd5e2bdb27ffeb662fd910d'],
    ['Born to Die', 'Lana Del Rey', '#9e9cab', 'Music211/v4/59/10/66/591066ea-3c85-3dfe-ef82-ffdbbcdfc8b9/12UMGIM00033.rgb.jpg', '4c2c6143c3e83a01ea73517c57d1d138'],
    ['Back in Black', 'AC/DC', '#131418', 'Music115/v4/1e/14/58/1e145814-281a-58e0-3ab1-145f5d1af421/886443673441.jpg', '41041b14873956eff0459c8ea2c296a8'],
    ['The Miseducation of Lauryn Hill', 'Ms. Lauryn Hill', '#b67d5f', 'Music125/v4/09/6b/55/096b55c4-ee8f-23bd-df8f-0ca0821f3028/886446727189.jpg', '79ea9d5f45c41d82e511c59f0bd8fc5a'],
    ['SOS', 'SZA', '#1c3d5b', 'Music122/v4/62/93/13/6293132e-20ff-67ab-3d1f-96bb6797a6ba/196589564955.jpg', '328d68300e654b21831b261e413780e0'],
    ['Buena Vista Social Club', 'Buena Vista Social Club', '#625d4c', 'Music116/v4/5a/93/8b/5a938b3e-a74d-9c8b-dcf1-c9c1f83498da/4050538455618.jpg', 'f1c80ecded74da97fb95413acb79d7c8'],
    ['good kid, m.A.A.d city', 'Kendrick Lamar', '#969884', 'Music122/v4/36/86/ec/3686ec99-dec4-0a01-8b74-2d8a9a0263a7/12UMGIM52988.rgb.jpg', 'beaffccb372735044f4b8252b0cd9c2b']
  ].map(function (r) {
    return { id: 'pop:' + r[1] + ':' + r[0], name: r[0], artist: r[1], c: r[2], pop: 1,
      am: 'https://is1-ssl.mzstatic.com/image/thumb/' + r[3] + '/320x320bb.jpg',
      dz: 'https://cdn-images.dzcdn.net/images/cover/' + r[4] + '/320x320-000000-80-0-0.jpg' };
  });
  /* the provider is read at paint time, never frozen when this file runs */
  function popAt(p) { return { id: p.id, name: p.name, artist: p.artist, c: p.c, pop: 1, art: rights() ? p.am : p.dz }; }
  /* the checked popular sleeves, shared (the Arcade landing reads them) */
  window.U2.pop = function (i) { return popAt(POP[((i % POP.length) + POP.length) % POP.length]); };
  /* A stored sleeve that will actually draw: in the Apple build a Deezer-era
     url would be swapped for the blank sleeve, so it is skipped and the slot
     is topped up instead. */
  function drawable(a) { return a && a.art && (!rights() || /mzstatic\.com/.test(a.art)); }
  function topUp(list, n, from) {
    var out = distinct(list.filter(drawable), n), seen = {};
    out.forEach(function (a) { seen[String(a.artist || a.id).toLowerCase()] = 1; });
    for (var i = 0; out.length < n && i < POP.length; i++) {
      var p = POP[(from + i) % POP.length];
      if (!seen[p.artist.toLowerCase()]) { seen[p.artist.toLowerCase()] = 1; out.push(popAt(p)); }
    }
    return out;
  }
  function tint(a) { return a.c || 'hsl(' + hue(a.id) + ' 30% 22%)'; }
  /* The frame carries position, shadow and the colour; the image fades in over
     it once decoded (and is shown at once if it was already cached). */
  function sleeve(a, style, px) {
    return '<div class="hm-sl" style="' + (style ? style + ';' : '') + 'background:' + tint(a) + '"><img alt="" decoding="async" src="' + e(th(a.art, px || 320)) +
      '" onload="this.classList.add(\'ld\')" onerror="this.remove()"></div>';
  }

  /* ---- the four entrances ------------------------------------------------ */
  /* Moments: a ring of light that moves like an equaliser. HTML bars
     (composited transforms; an SVG child's transform repaints the whole SVG
     every frame in WebKit), each a capsule sliding along its own radius under a
     mask that hides the inner part, so the caps stay round at every length.
     The colour runs round the ring through the reference's spectrum. The rest
     pose is the reduced-motion picture and every loop's first and last frame,
     so starting or stopping never jumps. */
  var RING = [[0, '#ffd60a'], [50, '#64d2ff'], [86, '#5e5ce6'], [115, '#bf5af2'], [150, '#ff2d92'], [180, '#ff375f'], [208, '#4cd2ff'], [245, '#c6f24e'], [288, '#ff9f0a'], [360, '#ffd60a']];
  function ringColour(deg) {
    for (var k = 1; k < RING.length; k++) if (deg <= RING[k][0]) break;
    var a = RING[k - 1], b = RING[k], t = (deg - a[0]) / (b[0] - a[0]);
    var x = parseInt(a[1].slice(1), 16), y = parseInt(b[1].slice(1), 16);
    var c = [16, 8, 0].map(function (sh) { var p = (x >> sh) & 255, q = (y >> sh) & 255; return Math.round(p + (q - p) * t); });
    return 'rgb(' + c.join(',') + ')';
  }
  function equaliser() {
    var n = 56, s = 3 * 977, o = '', L = 14.5;
    function rnd() { s = (s * 16807) % 2147483647; return s / 2147483647; }
    for (var i = 0; i < n; i++) {
      var deg = i / n * 360, len = 3 + (Math.abs(Math.sin(i * .41 + 3)) * .6 + rnd() * .4) * 10.5;
      /* three more poses from slow waves across the ring, so neighbours move
         together like a spectrum rather than as noise */
      var p = [1.3, 2.9, 4.6].map(function (ph, k) {
        var v = .5 + .5 * Math.sin(i * (.31 + k * .13) + ph) * Math.cos(i * .09 - ph * .7);
        return 3 + Math.min(1, Math.max(0, v * .85 + rnd() * .3)) * 11;
      });
      var y = function (l) { return (L - l).toFixed(2); };
      o += '<i style="--a:' + deg.toFixed(2) + 'deg;--c:' + ringColour(deg) + ';--y0:' + y(len) + ';--y1:' + y(p[0]) + ';--y2:' + y(p[1]) + ';--y3:' + y(p[2]) +
        ';--t:' + (1.1 + rnd() * .9).toFixed(2) + 's;--w:' + (i * 14) + 'ms"><b></b></i>';
    }
    return '<div class="hm-glow" aria-hidden="true"></div><div class="hm-core" aria-hidden="true"></div><div class="hm-eq" aria-hidden="true">' + o + '</div>';
  }
  /* The surviving dailies, read the same way NavBadges reads them: done = filled. */
  function dailies() {
    var list = [];
    function add(done) { list.push(!!done); }
    try { if (window.DropDaily) add(DropDaily.done()); } catch (x) {}
    try { if (window.EarwormDaily) add(EarwormDaily.done()); } catch (x) {}
    try { if (window.Blitz && Blitz.dailyDone) add(Blitz.dailyDone()); } catch (x) {}
    return list;
  }
  function stash() {
    try {
      var raw = localStorage.getItem(rights() ? 'crate_fy_stash_am1' : 'crate_fy_stash_v1'), j = raw && JSON.parse(raw);
      var arr = Array.isArray(j) ? j : (j && (j.items || j.list || j.cards)) || [];
      return arr.filter(function (c) { return c && c.art; }).map(function (c) { return { id: c.albumId || c.id || c.art, art: c.art, artist: c.artist || c.artists || '' }; });
    } catch (x) { return []; }
  }
  function crateSub(n, recs) {
    if (!n) return 'Rate your first album';
    return n + (n === 1 ? ' album' : ' albums') + (recs ? ' · ' + recs + (recs === 1 ? ' record' : ' records') : '');
  }
  /* Each entrance as {label, inner}. paint() swaps a tile's inside only when
     its own markup changed, so Moments (which never changes) is never rebuilt
     and its animation never restarts. */
  var PAD = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7.5 7h9a4.5 4.5 0 0 1 4.4 5.5l-1 4.3a2.4 2.4 0 0 1-4.2.9L14 16h-4l-1.7 1.7a2.4 2.4 0 0 1-4.2-.9l-1-4.3A4.5 4.5 0 0 1 7.5 7Z"/><path d="M8 10v3M6.5 11.5h3"/><circle cx="15.5" cy="10.6" r=".6" fill="currentColor"/><circle cx="17" cy="12.4" r=".6" fill="currentColor"/></svg>';
  var NOTE = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M9 17.5V6.6l10-2.1v10.9a2.6 2.6 0 1 1-1.8-2.5V8.1L10.8 9.4v8.1A2.6 2.6 0 1 1 9 15Z"/></svg>';
  var INV = '<svg class="hm-inv" viewBox="0 0 11 8" fill="currentColor" aria-hidden="true" shape-rendering="crispEdges"><path d="M2 0h1v1H2zM8 0h1v1H8zM3 1h5v1H3zM2 2h7v1H2zM1 3h2v1H1zM4 3h3v1H4zM8 3h2v1H8zM0 4h11v1H0zM0 5h1v2H0zM2 5h7v1H2zM10 5h1v2h-1zM2 6h1v1H2zM8 6h1v1H8zM3 7h2v1H3zM6 7h2v1H6z"/></svg>';
  function pct(q) { return 'left:' + q[0] + '%;top:' + q[1] + '%;width:' + q[2] + '%;transform:rotate(' + q[3] + 'deg)'; }
  function tileParts() {
    var all = albums(), rows = rated();
    var r = rows.slice().sort(function (x, y) { return Math.max(y.ratedAt || 0, y.savedAt || 0) - Math.max(x.ratedAt || 0, x.savedAt || 0); });
    var top = rows.slice().sort(function (x, y) { return y.score - x.score; });

    /* For You: the records it is dealing from (the stash), then what you rated
       last, topped up with popular records; front to back */
    var fy = topUp(stash().concat(r), 4, 0);
    var fyAt = [[9, 55, 72, -5], [43, 36, 57, 7], [0, 27, 56, -7], [26, 0, 66, 5]];
    var fyIn = '<div class="hm-beam"></div><div class="hm-stage"><div class="hm-box">' +
      fy.map(function (a, i) { return { a: a, i: i }; }).reverse().map(function (x) { return sleeve(x.a, pct(fyAt[x.i]) + ';z-index:' + (4 - x.i)); }).join('') +
      '</div></div><div class="hm-ttl">For You<small>Songs picked for you</small><i></i></div><div class="hm-rim"></div>';

    /* Arcade: two records stood behind a turntable on a lit deck */
    var dl = dailies(), todo = dl.filter(function (d) { return !d; }).length;
    var ar = topUp([], 2, 4);
    var arIn = '<div class="hm-stage"><div class="hm-box">' +
      sleeve(ar[0], pct([3, 13, 48, -6]) + ';z-index:1') + sleeve(ar[1], pct([50, 1, 46, 5]) + ';z-index:1') +
      '<div class="hm-plat"></div><div class="hm-disc"></div><div class="hm-note">' + NOTE + '</div></div></div>' +
      (todo ? '<div class="hm-pill">' + PAD + todo + ' to play</div>' : '') +
      '<div class="hm-ttl"><span>' + INV + 'Arcade' + INV + '</span><i></i></div><div class="hm-rim"></div>';

    /* Your Crate: your best-rated records as a wall, topped up so it is never bare */
    var n = Object.keys(all).filter(function (k) { var a = all[k]; return a && typeof a.score === 'number'; }).length;
    var recs = 0; try { recs = (window.CollectionWorth && CollectionWorth.mine && CollectionWorth.mine() || []).length; } catch (x) {}
    var sub = crateSub(n, recs);
    /* The wall is 7 columns x 3 rows, filled by column. Column 1 sits under the
       dark fade behind the title and the top row is cut by the tile's edge, so
       the person's own records take the lit slots first (rows 2-3 of columns
       2-5, then column 1) and the popular fillers take what is left. */
    var mine = top.filter(drawable).slice(0, 21), have = {}, fill = [];
    mine.forEach(function (a) { have[String(a.artist || '').toLowerCase()] = 1; });
    for (var j = 0; j < POP.length && mine.length + fill.length < 21; j++) {
      var pp = POP[(6 + j) % POP.length];
      if (!have[pp.artist.toLowerCase()]) { have[pp.artist.toLowerCase()] = 1; fill.push(popAt(pp)); }
    }
    var LIT = [4, 5, 7, 8, 10, 11, 13, 14, 1, 2, 16, 17, 19, 20, 3, 6, 9, 12, 0, 15, 18], slots = new Array(21);
    mine.forEach(function (a, k) { slots[LIT[k]] = a; });
    for (var k = 0, f = 0; k < 21; k++) if (!slots[k] && fill[f]) slots[k] = fill[f++];
    var crIn = '<div class="hm-wall">' + slots.map(function (a, k) {
      return a ? sleeve(a, '', LIT.indexOf(k) < 8 ? 320 : 160) : '<div class="hm-sl" aria-hidden="true"></div>';
    }).join('') + '</div>' +
      '<div class="hm-fade"></div><div class="hm-ttl">Your Crate<small>' + e(sub) + '</small><i></i></div><div class="hm-rim"></div>';

    return {
      foryou: { label: 'For You. Songs picked for you', inner: fyIn },
      choice: { label: 'Moments. Best in songs', inner: null },
      games: { label: 'Arcade' + (todo ? ', ' + todo + ' to play' : ''), inner: arIn },
      albums: { label: 'Your Crate. ' + sub, inner: crIn }
    };
  }
  var TILES = [['foryou', 'hm-fy'], ['choice', 'hm-mo'], ['games', 'hm-ar'], ['albums', 'hm-cr']];
  function buildTiles(box) {
    box.innerHTML = TILES.map(function (t) {
      return '<button type="button" class="u2-t ' + t[1] + '" data-u2="' + t[0] + '"><div class="u2-in">' +
        (t[0] === 'choice' ? equaliser() + '<div class="hm-ttl">Moments<small>Best in songs</small></div>' : '') + '</div></button>';
    }).join('');
  }
  /* an image already in the cache is shown at once, with no fade */
  function settleImages(el) {
    var im = el.querySelectorAll('.hm-sl img');
    for (var i = 0; i < im.length; i++) if (im[i].complete && im[i].naturalWidth) im[i].classList.add('ld');
  }

  /* The equaliser starts only once the page has settled: after load, fonts,
     two frames and an idle moment, while Home is on screen and nothing covers
     it. It pauses with the page and is never forced: until then the rest pose
     is the picture. */
  var eqState = 0;
  function eqTry() {
    var mo = host && host.querySelector('.hm-mo');
    if (!mo || eqState) return;
    if (document.readyState !== 'complete' || document.hidden || document.body.dataset.section !== 'home' || (window.vxGateUp && vxGateUp())) return;
    eqState = 1;
    var go = function () {
      requestAnimationFrame(function () { requestAnimationFrame(function () {
        if (document.hidden || document.body.dataset.section !== 'home') { eqState = 0; return; }
        mo.classList.add('eq-on'); eqState = 2;
      }); });
    };
    var idle = function () { (window.requestIdleCallback || function (f) { setTimeout(f, 300); })(go, { timeout: 1500 }); };
    (document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve()).then(function () { setTimeout(idle, 250); }, idle);
  }
  function eqPause() {
    var mo = host && host.querySelector('.hm-mo');
    if (mo) mo.classList.toggle('eq-pause', document.hidden);
  }

  var WORDMARK = '<svg class="u2-wm" viewBox="-6 -6 456 52" role="img" aria-label="VINALL"><polygon points="0,0 7,0 20,31 33,0 40,0 23.5,40 16.5,40"/>' +
    '<polygon points="92,0 99,0 99,40 92,40"/><polygon points="151,0 158,0 181,29 181,0 188,0 188,40 181,40 158,11 158,40 151,40"/>' +
    '<polygon points="240,40 256.5,0 263.5,0 280,40 273,40 260,9 247,40"/><polygon points="332,0 339,0 339,33 362,33 362,40 332,40"/>' +
    '<polygon points="414,0 421,0 421,33 444,33 444,40 414,40"/></svg>';

  /* The signed-in person's picture: their photo or their own gradient, from the
     one source every screen uses (assets/avatar.js). The same markup goes in the
     Home avatar and the nav's You tab. */
  function meHtml() {
    if (window.Avatar) return Avatar.html(Avatar.me());
    return '';
  }

  var host, avatarMarkup;
  function build() {
    var sec = $('view-home');
    if (!sec || sec.querySelector(':scope > #u2-home')) return;
    host = document.createElement('div'); host.id = 'u2-home';
    host.innerHTML = '<div class="u2-top">' + WORDMARK + '<div class="u2-acts"></div></div><div class="u2-tiles"></div>';
    sec.insertBefore(host, sec.firstChild);
    var acts = host.querySelector('.u2-acts');
    var dm = $('dm-wrap'), bell = $('notif-toggle');
    if (dm) acts.appendChild(dm);
    if (bell) acts.appendChild(bell);
    var me = document.createElement('button'); me.type = 'button'; me.className = 'u2-me'; me.setAttribute('aria-label', 'Your profile');
    me.addEventListener('click', function () { if (window.setMode) setMode('profile'); });
    acts.appendChild(me);
    host.querySelector('.u2-tiles').addEventListener('click', function (ev) {
      var t = ev.target.closest('[data-u2]'); if (!t || !window.setMode) return;
      if (window.buzz) try { buzz('select'); } catch (x) {}
      setMode(t.dataset.u2);
    });
    // Today, Replay, the Spotify import and Jump back in stay on Home, under the entrances.
    var rest = document.createElement('div'); rest.className = 'u2-rest';
    while (host.nextSibling) rest.appendChild(host.nextSibling);
    sec.appendChild(rest);
  }
  function paint() {
    build(); if (!host) return;
    var avatar = meHtml();
    var me = host.querySelector('.u2-me'); if (me && avatar !== avatarMarkup) me.innerHTML = avatar;
    var hb = document.querySelector('nav.modes button[data-mode="home"]');
    if (hb && !hb.querySelector('.u2-nav-home')) hb.insertAdjacentHTML('afterbegin', '<svg class="u2-nav-home" viewBox="0 0 26 26" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><circle cx="13" cy="13" r="10"/><circle cx="13" cy="13" r="4.2"/></svg>');
    var nav = document.querySelector('nav.modes button[data-mode="profile"]');
    if (nav) {
      var av = nav.querySelector('.u2-nav-av');
      if (!av) { av = document.createElement('span'); av.className = 'u2-nav-av'; nav.insertBefore(av, nav.firstChild); }
      if (avatar !== avatarMarkup) av.innerHTML = avatar;
    }
    avatarMarkup = avatar;
    if (document.body.dataset.section !== 'home') return;
    var box = host.querySelector('.u2-tiles');
    if (!box.firstChild) buildTiles(box);
    var parts = tileParts();
    TILES.forEach(function (t) {
      var b = box.querySelector('[data-u2="' + t[0] + '"]'), p = parts[t[0]];
      if (b.getAttribute('aria-label') !== p.label) b.setAttribute('aria-label', p.label);
      if (p.inner == null || b._h === p.inner) return;
      b._h = p.inner;
      var inn = b.querySelector('.u2-in'); inn.innerHTML = p.inner; settleImages(inn);
    });
    eqTry();
  }
  var q = 0;
  function soon() { clearTimeout(q); q = setTimeout(paint, 60); }
  function boot() {
    paint();
    // Bid Wars reads title, line, then the call to action (draft 08/15); the old UI keeps its order
    var wn = document.querySelector('#view-wars > .reco-note'), wh = document.querySelector('#view-wars > .section-head');
    if (wn && wh) wh.before(wn);
    var sec = $('view-home');
    if (sec) new MutationObserver(soon).observe(sec, { attributes: true, attributeFilter: ['style', 'class'] });
    window.addEventListener('storage', soon);
    document.addEventListener('visibilitychange', function () { eqPause(); soon(); });
    window.addEventListener('load', soon);
    document.addEventListener('vinall:gate-closed', soon);
    document.addEventListener('vinall:avatar', soon);   // a new photo or name, from any save
    window.addEventListener('vinall:wallet', soon);      // the profile row (name, photo) has loaded
    if (window.Cloud && Cloud.ready) Cloud.ready.then(soon);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 0); }); else setTimeout(boot, 0);
  window.U2.paint = soon;
})();
