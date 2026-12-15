/* ================================================================
   FOR YOU: THE SLEEVE'S LIGHT (window.FyFx)

   While a song plays, a thin line of light runs round the sleeve's own
   rounded edge and tiny motes drift off it, in the colours the sleeve
   has at that part of its edge. Rating a song releases one surge of them
   at the top of the existing press (fyPress), in step with it.

   Rules this keeps:
     * NEVER ON THE ARTWORK. One canvas sits over the sleeve, clipped to
       everything OUTSIDE its rounded rect, so not one pixel of the record
       is covered, tinted or altered (Apple: no altered sleeve).
     * THE AUDIO DECIDES. The card's is-playing / is-loading classes and
       the real <audio> element (paused, buffering) set the level every
       frame. Nothing is beat-synced: the previews are cross-origin streams
       we may not decode (Apple), and routing them through Web Audio would
       go silent without CORS. The life in it is the state plus slow noise.
     * THE POP IS THE SAME ANIMATION. The canvas runs fyPress itself, from
       the same class flip as the sleeve, so the light sits on the moving
       edge on the compositor; the sleeve's scale is only READ, to time the
       surge to its real peak.
     * NOTHING LEFT RUNNING. One rAF loop for every engine, stopped when all
       light has faded; leaving For You or hiding the app destroys the
       canvases (width 0, removed) at once. Two engines at most: the song
       you swiped to and the one still dissolving behind it.
     * Reduced motion: the line only, no motes, no surge, no loop at 60 Hz.

   Hooks (index.html): FyFx.wake(card) where a card starts loading or
   playing, FyFx.burst(card) beside the fy-commit restart. Classes are the
   truth; the hooks only say "look now".
   ================================================================ */
(function () {
  'use strict';
  if (window.FyFx) return;

  var PAD = 80;            // CSS px of light around the sleeve (the card clips it)
  var CAP = 720;           // particle pool
  var SEG = 24;            // colour regions round the edge
  var F = 16;              // floats per particle
  var CELL = 64;           // sprite cell, device px
  var HB = 18;             // hue bins per region
  var engines = [];
  var raf = 0, tmo = 0, last = 0;
  var palettes = new Map();          // sample url -> palette | 'pending' | null (failed)
  var PAL_MAX = 80;
  var glOff = false;                 // a GPU context was lost or refused once: 2D from then on
  var scrolled = -1e9;               // last scroll of the feed (performance.now)

  function reduced() { return !!(window.motionReduced && motionReduced()); }
  function onFeed() { return !document.hidden && document.body && document.body.dataset.section === 'foryou'; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function smooth(a, b, v) { var t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }

  /* ---- colour ---------------------------------------------------------- */
  function rgb2hsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    var mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, h = 0, s = 0, d = mx - mn;
    if (d > 1e-6) {
      s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn);
      h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
      h /= 6;
    }
    return [h, s, l];
  }
  function hsl2rgb(h, s, l) {
    function f(n) { var k = (n + h * 12) % 12, a = s * Math.min(l, 1 - l); return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); }
    return [f(0), f(8), f(4)];
  }
  function mixW(c, t) { return [c[0] + (255 - c[0]) * t, c[1] + (255 - c[1]) * t, c[2] + (255 - c[2]) * t]; }
  function css(c, a) { return 'rgba(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ',' + (+a).toFixed(3) + ')'; }
  // Two lights meeting add up: the midpoint keeps the brighter one's intensity
  // instead of sinking to the grey an RGB average of opposite hues gives.
  function meet(a, b, t) {
    var m = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    var want = Math.max(a[0], a[1], a[2]) * (1 - t) + Math.max(b[0], b[1], b[2]) * t, have = Math.max(m[0], m[1], m[2]) || 1;
    var k = Math.min(255 / have, want / have);
    return [m[0] * k, m[1] * k, m[2] * k];
  }

  /* Where the sleeve's colour lives at each part of its edge.
     Per region: a hue histogram over a thin band inside the edge, every pixel
     weighted by how much colour it really carries (relative chroma, so a dark
     teal sky or blue-white snow still counts) and how close to the edge it
     sits. The region takes the hue that wins, not the RGB average (red beside
     cyan averages to grey). Regions with little colour of their own borrow
     from strong neighbours, so each colour keeps its identity and spreads
     only where nothing else claims the edge. A truly achromatic sleeve
     (Scorpion) stays silver: nothing is invented. */
  function sample(img) {
    var N = 64, cv = document.createElement('canvas');
    cv.width = cv.height = N;
    var x = cv.getContext('2d', { willReadFrequently: true });
    x.drawImage(img, 0, 0, N, N);
    var d = x.getImageData(0, 0, N, N).data;      // throws on a tainted canvas: caller falls back
    cv.width = cv.height = 0;
    var BAND = 10, hc = (N - 1) / 2;
    var hist = new Float64Array(SEG * HB * 4), tot = new Float64Array(SEG * 2), vivid = 0;
    for (var y = 0; y < N; y++) for (var xx = 0; xx < N; xx++) {
      var edge = Math.min(xx, y, N - 1 - xx, N - 1 - y);
      var i = (y * N + xx) * 4, r = d[i], g = d[i + 1], b = d[i + 2];
      var mx = Math.max(r, g, b), mn = Math.min(r, g, b), ch = mx - mn, rs = mx ? ch / mx : 0;
      if (rs > .28 && mx > 40) vivid++;
      if (edge >= BAND) continue;
      var dw = Math.pow(1 - edge / BAND, 1.4) * .85 + .15;
      var s = (((Math.atan2(y - hc, xx - hc) / (2 * Math.PI)) + 1) % 1) * SEG | 0;
      tot[s * 2] += dw; tot[s * 2 + 1] += dw * mx;
      if (ch < 6 || mx < 16) continue;                         // no hue to speak of
      var h = rgb2hsl(r, g, b)[0];
      var w = dw * rs * rs * (.5 + .5 * Math.sqrt(mx / 255)) * (1 + smooth(.45, .9, rs) * smooth(90, 200, mx));
      var o = (s * HB + ((h * HB + .5) | 0) % HB) * 4;
      hist[o] += r * w; hist[o + 1] += g * w; hist[o + 2] += b * w; hist[o + 3] += w;
    }
    var mono = vivid < N * N * .02;
    var SIL = [226, 230, 238];
    var cols = [], str = [], val = [];
    for (var k = 0; k < SEG; k++) {
      var best = -1, bw = 0;
      for (var hb = 0; hb < HB; hb++) {
        var o0 = (k * HB + hb) * 4, wsum = hist[o0 + 3] * 1 + .5 * (hist[(k * HB + (hb + HB - 1) % HB) * 4 + 3] + hist[(k * HB + (hb + 1) % HB) * 4 + 3]);
        if (wsum > bw) { bw = wsum; best = hb; }
      }
      var T = tot[k * 2] || 1e-6;
      val.push(tot[k * 2 + 1] / T);
      var strength = mono || best < 0 ? 0 : bw / T;                 // share of this edge that is this colour
      if (strength < .004) { cols.push(SIL); str.push(0); continue; }
      var rr = 0, gg = 0, bb2 = 0, ww = 0;
      for (var q = -1; q <= 1; q++) { var o1 = (k * HB + (best + q + HB) % HB) * 4, f = q ? .5 : 1; rr += hist[o1] * f; gg += hist[o1 + 1] * f; bb2 += hist[o1 + 2] * f; ww += hist[o1 + 3] * f; }
      var hs = rgb2hsl(rr / ww, gg / ww, bb2 / ww);
      var cmx = Math.max(rr, gg, bb2) / ww, crs = cmx ? (cmx - Math.min(rr, gg, bb2) / ww) / cmx : 0;
      // a light, not a swatch: the hue kept, saturation from how much colour is really there
      var sat = .5 + .42 * smooth(.06, .4, crs), lit = clamp(.55 + .12 * hs[2], .57, .66);
      var c = hsl2rgb(hs[0], sat, lit), t = smooth(.002, .03, strength);
      cols.push([SIL[0] + (c[0] - SIL[0]) * t, SIL[1] + (c[1] - SIL[1]) * t, SIL[2] + (c[2] - SIL[2]) * t]);
      str.push(strength);
    }
    // weak regions borrow from strong neighbours; strong ones keep their own
    for (var pass = 0; pass < 3; pass++) {
      var nc = [], ns = [];
      for (var j = 0; j < SEG; j++) {
        var a = (j + SEG - 1) % SEG, z = (j + 1) % SEG;
        var sj = str[j] + .002, sa = str[a] * .45, sz = str[z] * .45, W2 = sj + sa + sz;
        var m = [(cols[j][0] * sj + cols[a][0] * sa + cols[z][0] * sz) / W2, (cols[j][1] * sj + cols[a][1] * sa + cols[z][1] * sz) / W2, (cols[j][2] * sj + cols[a][2] * sa + cols[z][2] * sz) / W2];
        var lm = Math.max(cols[j][0], cols[j][1], cols[j][2]), mm = Math.max(m[0], m[1], m[2]) || 1, kk = Math.min(255 / mm, Math.max(lm, mm) / mm);
        nc.push([m[0] * kk, m[1] * kk, m[2] * kk]);
        ns.push(Math.max(str[j], (sa + sz) * .6));
      }
      cols = nc; str = ns;
    }
    // how strongly each part of the edge glows and emits: colour and light there
    var en = [];
    for (var e2 = 0; e2 < SEG; e2++) en.push(mono ? .55 + .45 * clamp(val[e2] / 170, 0, 1) : clamp(.38 + .5 * smooth(0, .09, str[e2]) + .22 * clamp(val[e2] / 200, 0, 1), .35, 1));
    return makePalette(cols, en);
  }

  // The fallback when the sleeve cannot be read (no art, CORS, decode error):
  // the same quiet silver a monochrome sleeve gets.
  function neutral() {
    var cols = [], en = [];
    for (var k = 0; k < SEG; k++) { cols.push([226, 230, 238]); en.push(.6); }
    return makePalette(cols, en);
  }

  /* Two sprites per region in one atlas, built once per palette (drawImage of
     a ready-made light is the cheapest light there is: no shadowBlur, no
     ctx.filter). Row 0, dust: a hard pinpoint with a hair of falloff, drawn a
     couple of px across. Row 1, a spark: a white-hot sub-pixel core in the
     region's colour with its own faint halo, drawn larger so the halo shows
     while the core stays a point. */
  function makePalette(cols, en) {
    var at = document.createElement('canvas');
    at.width = CELL * SEG; at.height = CELL * 2;
    var g = at.getContext('2d'), h = CELL / 2;
    for (var k = 0; k < SEG; k++) for (var row = 0; row < 2; row++) {
      var c = cols[k], cx = k * CELL + h, cy = row * CELL + h, gr = g.createRadialGradient(cx, cy, 0, cx, cy, h);
      if (row) {
        gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.045, css(mixW(c, .7), 1));
        gr.addColorStop(.085, css(mixW(c, .2), .62)); gr.addColorStop(.15, css(c, .22));
        gr.addColorStop(.3, css(c, .07)); gr.addColorStop(.55, css(c, .018)); gr.addColorStop(1, css(c, 0));
      } else {
        gr.addColorStop(0, css(mixW(c, .6), 1)); gr.addColorStop(.36, css(mixW(c, .25), 1));
        gr.addColorStop(.56, css(c, .5)); gr.addColorStop(.78, css(c, .12)); gr.addColorStop(1, css(c, 0));
      }
      g.fillStyle = gr; g.fillRect(k * CELL, row * CELL, CELL, CELL);
    }
    return { cols: cols, en: en, atlas: at };
  }

  function sampleUrl(card) {
    var im = card.querySelector('.fy-art .fy-main');
    var u = im && (im.currentSrc || im.src);
    if (!u) return '';
    return window.thumb ? thumb(u, 100) : u;
  }
  function loadPalette(url, done) {
    if (!url) { done(neutral()); return; }
    var p = palettes.get(url);
    if (p && p !== 'pending') { palettes.delete(url); palettes.set(url, p); done(p); return; }   // LRU touch
    if (p === 'pending') { (loadPalette.wait[url] = loadPalette.wait[url] || []).push(done); return; }
    palettes.set(url, 'pending');
    (loadPalette.wait[url] = loadPalette.wait[url] || []).push(done);
    var im = new Image(), fin = false;
    im.crossOrigin = 'anonymous';
    im.decoding = 'async';
    function finish(pal, keep) {
      if (fin) return; fin = true;
      if (keep) palettes.set(url, pal); else palettes.delete(url);
      while (palettes.size > PAL_MAX) palettes.delete(palettes.keys().next().value);
      var w = loadPalette.wait[url] || []; delete loadPalette.wait[url];
      w.forEach(function (f) { try { f(pal); } catch (e) {} });
    }
    im.onload = function () { var pal = null; try { pal = sample(im); } catch (e) { pal = null; } finish(pal || neutral(), !!pal); };
    im.onerror = function () { finish(neutral(), false); };
    setTimeout(function () { finish(neutral(), false); }, 4000);
    im.src = url;
  }
  loadPalette.wait = {};

  /* ---- geometry -------------------------------------------------------- */
  function rrPath(p, x, y, w, h, r) {
    p.moveTo(x + r, y); p.lineTo(x + w - r, y); p.arc(x + w - r, y + r, r, -Math.PI / 2, 0);
    p.lineTo(x + w, y + h - r); p.arc(x + w - r, y + h - r, r, 0, Math.PI / 2);
    p.lineTo(x + r, y + h); p.arc(x + r, y + h - r, r, Math.PI / 2, Math.PI);
    p.lineTo(x, y + r); p.arc(x + r, y + r, r, Math.PI, Math.PI * 1.5); p.closePath();
  }

  // 480 evenly spaced points round the edge (by arc length), with outward
  // normals and the colour region each falls in. Emission picks from these.
  function edgeTable(e) {
    var A = e.A, R = e.R, L = A - 2 * R, Q = Math.PI * R / 2, P = 4 * L + 4 * Q, n = 480;
    var t = new Float32Array(n * 5), x0 = PAD, y0 = PAD, cx = PAD + A / 2;
    for (var i = 0; i < n; i++) {
      var s = (i + .5) / n * P, x, y, nx, ny, a;
      // top edge left->right, then TR corner, right edge, BR, bottom, BL, left, TL
      if (s < L) { x = x0 + R + s; y = y0; nx = 0; ny = -1; }
      else if ((s -= L) < Q) { a = -Math.PI / 2 + s / R; nx = Math.cos(a); ny = Math.sin(a); x = x0 + A - R + R * nx; y = y0 + R + R * ny; }
      else if ((s -= Q) < L) { x = x0 + A; y = y0 + R + s; nx = 1; ny = 0; }
      else if ((s -= L) < Q) { a = s / R; nx = Math.cos(a); ny = Math.sin(a); x = x0 + A - R + R * nx; y = y0 + A - R + R * ny; }
      else if ((s -= Q) < L) { x = x0 + A - R - s; y = y0 + A; nx = 0; ny = 1; }
      else if ((s -= L) < Q) { a = Math.PI / 2 + s / R; nx = Math.cos(a); ny = Math.sin(a); x = x0 + R + R * nx; y = y0 + A - R + R * ny; }
      else if ((s -= Q) < L) { x = x0; y = y0 + A - R - s; nx = -1; ny = 0; }
      else { s -= L; a = Math.PI + s / R; nx = Math.cos(a); ny = Math.sin(a); x = x0 + R + R * nx; y = y0 + R + R * ny; }
      var seg = (((Math.atan2(y - cx, x - cx) / (2 * Math.PI)) + 1) % 1) * SEG | 0;
      t[i * 5] = x; t[i * 5 + 1] = y; t[i * 5 + 2] = nx; t[i * 5 + 3] = ny; t[i * 5 + 4] = seg;
    }
    e.tab = t; e.tabN = n; e.P = P;
  }

  /* The filament, baked once per sleeve size and palette. A coloured hairline
     (drawn over, not added, so cyan stays cyan instead of summing to white)
     with a sub-pixel hot centre, a narrow glow, and a short bloom built on a
     half-size canvas (scaling up is a blur for free) that falls off steeply,
     so the black a few px away stays black. Colour follows the sleeve's edge
     through a conic gradient; each region's brightness follows how much light
     the sleeve has there. */
  function bakeRing(e) {
    var W = e.W, dpr = e.dpr, A = e.A, R = e.R, pal = e.pal, cxy = W / 2;
    var cv = e.ring || (e.ring = document.createElement('canvas'));
    cv.width = cv.height = Math.round(W * dpr);
    var g = cv.getContext('2d');
    function grad(ctx, lift, lo) {
      if (!ctx.createConicGradient) return css(mixW(pal.cols[0], lift), 1);
      var gr = ctx.createConicGradient(0, cxy, cxy), n = SEG;
      function stop(at, c, en) { gr.addColorStop(at, css(mixW(c, lift), lo + (1 - lo) * en)); }
      var c0 = meet(pal.cols[n - 1], pal.cols[0], .5), e0 = (pal.en[n - 1] + pal.en[0]) / 2;
      stop(0, c0, e0);
      for (var k = 0; k < n; k++) {
        var z = (k + 1) % n;
        stop((k + .5) / n, pal.cols[k], pal.en[k]);
        if (k < n - 1) stop((k + 1) / n, meet(pal.cols[k], pal.cols[z], .5), (pal.en[k] + pal.en[z]) / 2);
      }
      stop(1, c0, e0);
      return gr;
    }
    function ring(ctx, off, lw, alpha, style) {
      var p = new Path2D();
      rrPath(p, PAD - off, PAD - off, A + 2 * off, A + 2 * off, R + off);
      ctx.globalAlpha = alpha; ctx.lineWidth = lw; ctx.strokeStyle = style; ctx.stroke(p);
    }
    // bloom: half size, then scaled up (bilinear = soft); steep, short falloff
    var q = document.createElement('canvas'), qs = .5;
    q.width = q.height = Math.ceil(W * qs);
    var qg = q.getContext('2d');
    qg.setTransform(qs, 0, 0, qs, 0, 0);
    qg.globalCompositeOperation = 'lighter';
    var gq = grad(qg, 0, .25);
    [[34, .024], [24, .055], [15, .11], [9, .18], [4.5, .26]].forEach(function (s) { ring(qg, 1, s[0], s[1], gq); });
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, cv.width, cv.height);
    g.imageSmoothingEnabled = true;
    g.drawImage(q, 0, 0, cv.width, cv.height);
    q.width = q.height = 0;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.globalCompositeOperation = 'lighter';
    ring(g, 1.1, 3.4, .5, grad(g, 0, .3));                   // glow hugging the line
    g.globalCompositeOperation = 'source-over';
    ring(g, .8, 1.5, 1, grad(g, .12, .55));                   // the filament, in its colour
    g.globalCompositeOperation = 'lighter';
    ring(g, .75, .55, .55, grad(g, .6, .4));                  // its hot centre, under a device px
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    // what the frame clips to: everything outside the sleeve
    var cp = new Path2D();
    cp.rect(0, 0, W, W);
    rrPath(cp, PAD, PAD, A, A, R);
    e.clip = cp;
    /* The ring as the frame shows it, clipped ONCE per size and palette.
       Every frame used to blit the whole square (~0.9M device px, 'lighter',
       twice during a flash) through the clip; this copy needs no clip and is
       drawn only over the band round the sleeve where it has any light
       (ringBand), which is under 60% of the square. Same pixels. */
    var rc = e.rc || (e.rc = document.createElement('canvas')), rg = rc.getContext('2d');
    rc.width = rc.height = cv.width;
    rg.setTransform(dpr, 0, 0, dpr, 0, 0);
    rg.save(); rg.clip(cp, 'evenodd');
    rg.setTransform(1, 0, 0, 1, 0, 0);
    rg.drawImage(cv, 0, 0);
    rg.restore();
  }

  /* ---- drawing on the GPU ------------------------------------------------
     WHY: on the phone the light ran at ~10 fps and took the page with it. A
     2D canvas on iOS is rasterised by CoreGraphics on the CPU: every frame
     cleared ~1M device px, blitted the ring band (~0.6M px, 'lighter', twice
     in a flash), rebuilt an even-odd clip mask and drew ~500 sprites, and the
     page's rendering update waited for it. That stalled everything painted on
     the main thread: the motes, the text of the card scrolling in, the slider.
     (Reproduced in WebKit: 85-100 ms a frame with the light on, 16 ms off.)
     WebGL draws the same pixels in three draw calls on the GPU:
       * the sprites, the clipped ring and the full ring are the SAME canvases
         the 2D path draws from, uploaded as textures (premultiplied);
       * 'lighter' is additive on premultiplied colour: blend ONE, ONE;
       * the clip (everything outside the sleeve's rounded rect) is the exact
         distance to that rect in device px, antialiased over one pixel as
         CoreGraphics antialiases a clip.
     The 2D path below stays: a context that cannot be had, fails to build or
     is lost later switches this session back to it. */
  var VS = 'attribute vec2 a_p;attribute vec2 a_t;attribute float a_a;uniform vec2 u_r;varying vec2 v_t;varying float v_a;varying vec2 v_p;' +
    'void main(){v_t=a_t;v_a=a_a;v_p=a_p;gl_Position=vec4(a_p.x/u_r.x*2.-1.,1.-a_p.y/u_r.y*2.,0.,1.);}';
  var FS = 'precision highp float;uniform sampler2D u_s;uniform vec3 u_c;uniform float u_k;varying vec2 v_t;varying float v_a;varying vec2 v_p;' +
    'void main(){vec4 c=texture2D(u_s,v_t)*v_a;' +
    'if(u_k>.5){vec2 q=abs(v_p-u_c.xx)-u_c.yy;float d=length(max(q,0.))+min(max(q.x,q.y),0.)-u_c.z;c*=clamp(d+.5,0.,1.);}' +
    'gl_FragColor=c;}';

  function glBuild(e) {
    var gl = e.gl;
    function sh(t, s) { var x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); return x; }
    var p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return false;
    gl.useProgram(p);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    e.vb = new Float32Array((CAP + 2) * 30);                 // 6 vertices x (x, y, u, v, alpha) per quad
    gl.bufferData(gl.ARRAY_BUFFER, e.vb.byteLength, gl.DYNAMIC_DRAW);
    [['a_p', 2, 0], ['a_t', 2, 8], ['a_a', 1, 16]].forEach(function (a) {
      var l = gl.getAttribLocation(p, a[0]);
      gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, a[1], gl.FLOAT, false, 20, a[2]);
    });
    e.uR = gl.getUniformLocation(p, 'u_r'); e.uC = gl.getUniformLocation(p, 'u_c'); e.uK = gl.getUniformLocation(p, 'u_k');
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    e.tex = {};
    return true;
  }
  function upload(e, name, src) {
    var gl = e.gl, t = e.tex[name] || (e.tex[name] = gl.createTexture());
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
  function quad(v, n, x0, y0, x1, y1, u0, v0, u1, v1, a) {
    var o = n * 30;
    v[o] = x0; v[o + 1] = y0; v[o + 2] = u0; v[o + 3] = v0; v[o + 4] = a;
    v[o + 5] = x1; v[o + 6] = y0; v[o + 7] = u1; v[o + 8] = v0; v[o + 9] = a;
    v[o + 10] = x0; v[o + 11] = y1; v[o + 12] = u0; v[o + 13] = v1; v[o + 14] = a;
    v[o + 15] = x0; v[o + 16] = y1; v[o + 17] = u0; v[o + 18] = v1; v[o + 19] = a;
    v[o + 20] = x1; v[o + 21] = y0; v[o + 22] = u1; v[o + 23] = v0; v[o + 24] = a;
    v[o + 25] = x1; v[o + 26] = y1; v[o + 27] = u1; v[o + 28] = v1; v[o + 29] = a;
    return n + 1;
  }

  /* ---- engine ------------------------------------------------------------ */
  function find(card) { for (var i = 0; i < engines.length; i++) if (engines[i].card === card) return engines[i]; return null; }

  // The light's canvas: WebGL when the GPU will have it, else 2D (see above).
  /* GPU canvases are handed on to the next card, never thrown away: WebKit
     counts a context until GC even after loseContext(), and past 16 it drops
     the oldest, which can be a live light (90 swipes made ~45). Two live
     lights + two spares = four contexts for the whole session. */
  var spare = [], GL_KEYS = ['gl', 'vb', 'uR', 'uC', 'uK', 'tex'];
  function surface(e) {
    var s = !glOff && spare.pop();
    if (s && !s.gl.isContextLost()) {
      GL_KEYS.forEach(function (k) { e[k] = s[k]; });
      s.cv.__fx = e;
      return s.cv;
    }
    var cv = document.createElement('canvas'), gl = null;
    cv.className = 'fyx-cv';
    cv.setAttribute('aria-hidden', 'true');
    if (!glOff) {
      try { gl = cv.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false }); } catch (x) { gl = null; }
      e.gl = gl;
      if (gl && !glBuild(e)) { gl = e.gl = null; glOff = true; cv = surface(e); return cv; }   // a canvas that had a GL context cannot become 2D: a fresh one
      if (!gl) glOff = true;
    }
    if (gl) {
      cv.__fx = e;
      cv.addEventListener('webglcontextlost', function (ev) {
        ev.preventDefault();
        var o = cv.__fx;
        spare = spare.filter(function (x) { return x.cv !== cv; });
        if (!o || engines.indexOf(o) < 0) return;            // a spare, or our own loseContext()
        glOff = true;
        var c = o.card; destroy(o); wake(c);                 // the same light, redrawn in 2D
      });
    } else e.ctx = cv.getContext('2d');
    return cv;
  }

  function create(card) {
    var wrap = card.querySelector('.fy-art-wrap'), art = wrap && wrap.querySelector('.fy-art');
    if (!art) return null;
    // Two at most: the one arriving and the one dissolving behind it.
    while (engines.length >= 2) destroy(engines[0]);
    var R6 = function () { return Math.random() * 6.283; };
    var e = {
      card: card, wrap: wrap, art: art, rc: null, cv: null, ctx: null, gl: null, clean: true, stall: 0,
      pal: null, ring: null, W: 0, A: 0, R: 0, dpr: Math.min(2, window.devicePixelRatio || 1),
      p: new Float32Array(CAP * F), n: 0, acc: 0, level: 0, born: performance.now(),
      t: Math.random() * 100, swell: 0, swellAt: 3 + Math.random() * 4, swellLen: 2, swellAmp: 0,
      pop: null, flash: 0, surge: 0, surgeRate: 0, waiting: true, lit: false,
      // the flow the motes ride: phases unique to this engine, so no two songs move alike
      ph: [R6(), R6(), R6(), R6(), R6(), R6()],
      // where along the edge the light gathers: slow, uneven plumes that wander
      mw: new Float32Array(SEG), mph: new Float32Array(SEG).map(R6), msp: new Float32Array(SEG).map(function () { return .17 + Math.random() * .4; })
    };
    e.cv = surface(e);
    wrap.insertBefore(e.cv, art.nextSibling);
    // Measured where layout is already done, in the observer's own callback
    // (after layout, before paint): never forced from the frame loop.
    e.ro = window.ResizeObserver ? new ResizeObserver(function () {
      e.reobs = false; e.geo = false;
      if (e.pal && performance.now() - scrolled >= 180) measure(e);
      kick();
    }) : null;
    if (e.ro) { e.ro.observe(art); e.ro.observe(wrap); }
    engines.push(e);
    loadPalette(sampleUrl(card), function (pal) {
      if (engines.indexOf(e) < 0) return;
      e.pal = pal; e.waiting = false; e.geo = false; kick();
    });
    return e;
  }

  function destroy(e) {
    var i = engines.indexOf(e);
    if (i >= 0) engines.splice(i, 1);
    if (e.ro) e.ro.disconnect();
    try { e.cv.width = e.cv.height = 0; } catch (x) {}
    // A GPU canvas goes back to the spares (see surface); past two it is freed now, not at GC.
    if (e.gl) {
      e.cv.__fx = null;
      if (!glOff && spare.length < 2 && !e.gl.isContextLost()) { var s = { cv: e.cv }; GL_KEYS.forEach(function (k) { s[k] = e[k]; }); spare.push(s); }
      else { try { var lc = e.gl.getExtension('WEBGL_lose_context'); if (lc) lc.loseContext(); } catch (x) {} }
      e.gl = null;
    }
    if (e.ring) e.ring.width = e.ring.height = 0;
    if (e.rc) e.rc.width = e.rc.height = 0;
    if (e.cv.parentNode) e.cv.parentNode.removeChild(e.cv);
    if (e.card) e.card.classList.remove('fyx-lit');
    e.card = null;
  }
  function destroyAll() { while (engines.length) destroy(engines[0]); }

  /* WHERE THE LIGHT SITS: LAYOUT ONLY, NEVER A SCREEN BOX. The wrap carries
     the scroll-driven depth scale (.84 -> 1 -> .84 across a swipe) and the
     sleeve its press/drag/pop transforms; the light is a sibling of the sleeve
     inside the wrap, so it takes every one of those itself. Its own left/top
     must therefore be the sleeve's UNtransformed place. The old version took
     the centre from getBoundingClientRect, which includes the depth scale:
     measured mid-swipe (where a flick wakes it) the ring sat up and to the
     left of the record, the uneven black gap on the left and top edges.
     Horizontally it is centred exactly as the sleeve is (both centred in the
     wrap: no rounding); vertically it follows offsetTop (0 in every layout). */
  function place(e) {
    var art = e.art, st = e.cv.style, W = e.W;
    var cx = art.offsetLeft + art.offsetWidth / 2, ww = e.wrap.clientWidth;
    st.left = (Math.abs(cx - ww / 2) <= 1 ? 'calc(50% - ' + (W / 2) + 'px)' : (cx - W / 2) + 'px');
    st.top = (art.offsetTop + e.A / 2 - W / 2) + 'px';
    st.width = st.height = W + 'px';
  }

  function measure(e) {
    // Width and radius from layout (transforms never touch them), sub-pixel exact.
    var art = e.art, cs = getComputedStyle(art), A = parseFloat(cs.width) || art.offsetWidth;
    if (!A || !e.pal) return false;
    var R = clamp(parseFloat(cs.borderTopLeftRadius) || 0, 0, A / 2);
    var W = A + 2 * PAD, bk = Math.round(W * Math.min(2, window.devicePixelRatio || 1)), dpr = bk / W;   // exact device scale for the backing
    if (W !== e.W || A !== e.A || R !== e.R || dpr !== e.dpr || !e.ring || e.ringPal !== e.pal) {
      var sx = e.A ? A / e.A : 1;
      e.W = W; e.A = A; e.R = R; e.dpr = dpr;
      e.cv.width = e.cv.height = bk;
      bakeRing(e); e.ringPal = e.pal; edgeTable(e);
      // On the GPU the baked ring lives as two textures; the canvases are freed (~7 MB).
      if (e.gl) { upload(e, 'rc', e.rc); upload(e, 'ring', e.ring); e.rc.width = e.rc.height = e.ring.width = e.ring.height = 0; }
      e.clean = false;
      // live motes keep their place relative to the sleeve's centre
      if (sx !== 1) for (var i = 0; i < e.n; i++) { var o = i * F; e.p[o] = W / 2 + (e.p[o] - W / 2) * sx; e.p[o + 1] = W / 2 + (e.p[o + 1] - W / 2) * sx; }
    }
    place(e);
    e.geo = true;
    return true;
  }

  // What the playback wants from the light right now: 1 playing, a low glow
  // while it loads or stalls, 0 paused / stopped / no clip.
  // A network hiccup shorter than STALL keeps the light up: a 100 ms buffer
  // refill used to dip it to the loading glow and back, a flicker the music
  // did not have.
  var STALL = 400;
  function wantOf(e, now) {
    var cl = e.card.classList;
    if (!e.card.isConnected || !e.card.closest('#view-foryou')) return -1;
    if (cl.contains('is-playing')) {
      var m = window.VinalAudio && VinalAudio.element && VinalAudio.element();
      if (!m) return 1;
      if (m.paused) { e.stall = 0; return m.ended ? .3 : 0; }     // ended = the clip about to loop round
      if (m.readyState < 3 || m.seeking) { if (!e.stall) e.stall = now; return now - e.stall > STALL ? .3 : 1; }
      e.stall = 0;
      return 1;
    }
    e.stall = 0;
    return cl.contains('is-loading') ? .3 : 0;
  }

  /* Particle layout (F floats): 0 x, 1 y, 2 vx, 3 vy, 4 age, 5 life, 6 size,
     7 brightness, 8 drag, 9 shimmer phase, 10 shimmer speed, 11 shimmer depth,
     12 depth (0 far .. 1 near), 13 fade-in, 14 wander phase, 15 sprite. */
  function spawn(e, burst) {
    if (e.n >= CAP) return;
    var tab = e.tab, k, tries = 0, en = e.pal.en, mw = e.mw;
    do { k = (Math.random() * e.tabN | 0) * 5; } while (Math.random() > en[tab[k + 4]] * (burst ? 1 : mw[tab[k + 4]]) && ++tries < 7);
    var nx = tab[k + 2], ny = tab[k + 3], tx = -ny, ty = nx, seg = tab[k + 4];
    var o = e.n++ * F, p = e.p, z = Math.random(), spark = Math.random() < (burst ? .4 : .12);
    var off = burst ? Math.random() * 3 : Math.random() * 1.2;   // born on the filament
    p[o] = tab[k] + nx * off + tx * (Math.random() - .5) * 2; p[o + 1] = tab[k + 1] + ny * off + ty * (Math.random() - .5) * 2;
    var sp, tv;
    p[o + 12] = z; p[o + 4] = 0;
    if (burst) {
      sp = (70 + Math.pow(Math.random(), .6) * 190) * (.55 + .6 * z); tv = (Math.random() - .5) * 46;
      p[o + 5] = (spark ? .7 : .55) + Math.random() * (spark ? 1 : .8);
      p[o + 8] = 3.6 + Math.random() * 1.4;
      p[o + 13] = .02;
    } else {
      sp = (8 + Math.pow(Math.random(), 1.5) * 28) * (.5 + .7 * z); tv = (Math.random() - .5) * 12;
      p[o + 5] = (spark ? 1.3 + Math.random() * 1.8 : 2 + Math.pow(Math.random(), .8) * 3.2) * (.8 + .4 * (1 - z));
      p[o + 8] = .5 + Math.random() * .35;
      p[o + 13] = .18 + Math.random() * .35;
    }
    if (spark) {
      p[o + 6] = (13 + Math.random() * 9) * (.75 + .4 * z);        // the drawn halo; the core stays a point
      p[o + 7] = .75 + .25 * Math.random();
      p[o + 10] = 7 + Math.random() * 11; p[o + 11] = .25 + Math.random() * .4;
    } else {
      p[o + 6] = (1.9 + Math.pow(Math.random(), 2) * 2.4) * (.7 + .45 * z);
      p[o + 7] = (.55 + .45 * Math.random()) * (.6 + .4 * z);
      p[o + 10] = 1.5 + Math.random() * 4.5; p[o + 11] = .1 + Math.random() * .35;
    }
    p[o + 2] = nx * sp + tx * tv; p[o + 3] = ny * sp + ty * tv;
    p[o + 9] = Math.random() * 6.283;
    p[o + 14] = Math.random() * 6.283;
    p[o + 15] = seg + (spark ? SEG : 0);
  }

  // Slow, non-repeating life: three incommensurate drifts, an occasional swell
  // every few seconds of uneven length, and the plumes along the edge, each
  // region breathing at its own rate. Not tied to the beat (see top).
  function alive(e, dt) {
    var t = (e.t += dt);
    var n = .5 * Math.sin(t * .53 + 1.3) + .3 * Math.sin(t * 1.37 + .4) + .2 * Math.sin(t * .211 + 4.1);
    if ((e.swellAt -= dt) <= 0) { e.swell = 1e-3; e.swellLen = 1.6 + Math.random() * 1.2; e.swellAmp = .2 + Math.random() * .25; e.swellAt = 5 + Math.random() * 7; }
    var sw = 0;
    if (e.swell > 0) { e.swell += dt; var u = e.swell / e.swellLen; if (u >= 1) e.swell = 0; else sw = e.swellAmp * .5 * (1 - Math.cos(u * 6.283)); }
    for (var k = 0; k < SEG; k++) {
      var a = .5 + .5 * Math.sin(t * e.msp[k] + e.mph[k]), b = .5 + .5 * Math.sin(t * e.msp[k] * 2.31 + e.mph[k] * 1.7);
      e.mw[k] = .18 + .82 * Math.pow(a * .7 + b * .3, 1.8);
    }
    return .86 + .14 * n + sw;
  }

  // The clipped ring, drawn as four strips round the sleeve: the square's
  // middle (the sleeve, where the clipped ring is empty) is never touched.
  // The strips reach in by the corner radius, so the light inside each
  // rounded corner's square (outside its arc) is kept.
  function ringBand(e, c) {
    var rc = e.rc, S = rc.width, B = Math.min(S >> 1, Math.ceil((PAD + e.R + 1) * e.dpr)), M = S - 2 * B;
    if (M <= 0) { c.drawImage(rc, 0, 0); return; }
    c.drawImage(rc, 0, 0, S, B, 0, 0, S, B);
    c.drawImage(rc, 0, S - B, S, B, 0, S - B, S, B);
    c.drawImage(rc, 0, B, B, M, 0, B, B, M);
    c.drawImage(rc, S - B, B, B, M, S - B, B, B, M);
  }

  function step(e, dt, now, calm) {
    var want = wantOf(e, now);
    if (want < 0) return false;                              // the card left the feed
    if (e.waiting) return now - e.born < 4500;               // palette on its way
    /* Never measured mid-swipe: measuring forces style and layout, and a new
       sleeve's first measure bakes its ring (~1M px of strokes and a clip).
       A card arriving under a finger waits until the feed has been still for
       a moment; its light only eases up from nothing anyway. */
    if (!e.geo) {
      if (now - scrolled < 180) return want > 0 || e.n > 0;
      // ask the observer for a fresh look (observing again reports at once, after layout)
      if (e.ro) { if (!e.reobs) { e.reobs = true; e.ro.unobserve(e.art); e.ro.observe(e.art); } return want > 0 || e.n > 0; }
      if (!measure(e)) return want > 0 || e.n > 0;
    }
    if (calm) { e.n = 0; e.pop = null; e.surge = 0; e.flash = 0; }
    var W = e.W, A = e.A, R = e.R;

    // level eases: up gently, down a little quicker
    var target = want;
    if (calm) e.level = target;
    else e.level += (target - e.level) * (1 - Math.exp(-dt * (target > e.level ? 2.6 : 3.4)));
    if (Math.abs(target - e.level) < .002) e.level = target;
    var life = calm ? 1 : alive(e, dt);

    /* The pop, timed off fyPress's own clock: 560 ms, down to .955 at 28%, up
       to 1.03 at 70% (the peak, where the surge leaves). It used to read the
       sleeve's screen box every frame of the pop to find that peak, a forced
       layout in exactly the frames the rating animation needs most. */
    if (e.pop) {
      var pp = e.pop, el = (now - pp.t0) / 1000, ms = now - pp.t0;
      if (!pp.peak) {
        var s = .955 + .075 * smooth(157, 392, ms);
        pp.pre = ms < 157 ? 0 : clamp((s - 1) / .03, 0, 1);
        if (el > .7) e.pop = null;                         // the palette came too late for this pop
        else if (ms >= 392) {
          pp.peak = now;
          e.surge = Math.round(e.P / 1150 * 200); e.surgeRate = e.surge / .07;
        }
        e.flash = Math.max(e.flash * Math.exp(-dt * 6), pp.pre * .8);
      } else {
        e.flash = Math.max(0, Math.exp(-(now - pp.peak) / 300));
        if (now - pp.peak > 1800) e.pop = null;
      }
    } else e.flash *= Math.exp(-dt * 5);
    if (e.flash < .003) e.flash = 0;

    // emission
    if (!calm) {
      var rate = e.P / 1150 * 135 * Math.pow(e.level, 1.5) * life;
      e.acc += rate * dt;
      while (e.acc >= 1) { e.acc -= 1; spawn(e, false); }
      if (e.surge > 0) {
        var m = Math.min(e.surge, Math.max(1, Math.round(e.surgeRate * dt)));
        e.surge -= m;
        while (m--) spawn(e, true);
      }
    }

    // move, age, cull (swap-remove: no allocation). The motes ride one slowly
    // turning flow, so neighbours move together like air, each with its own
    // small wander, nearer ones faster (parallax), and a faint push outward so
    // none sinks back onto the sleeve.
    var p = e.p, cx = W / 2, hw = A / 2 - R, T = e.t, ph = e.ph;
    for (var i = 0; i < e.n; i++) {
      var o = i * F;
      p[o + 4] += dt;
      if (p[o + 4] >= p[o + 5]) { e.n--; if (i < e.n) p.copyWithin(o, e.n * F, e.n * F + F); i--; continue; }
      var x = p[o], y = p[o + 1], ag = p[o + 4], z = p[o + 12], fs = 9 * (.55 + .7 * z);
      var fx = Math.sin(y * .047 + T * .41 + ph[0]) + .55 * Math.sin((x * .031 - y * .052) + T * .83 + ph[1]);
      var fy = Math.cos(x * .044 - T * .37 + ph[2]) + .55 * Math.cos((x * .049 + y * .027) - T * .71 + ph[3]);
      fx += .35 * Math.sin(p[o + 14] + ag * 1.9); fy += .35 * Math.cos(p[o + 14] * 1.3 + ag * 1.6);
      var dx = x - cx, dy = y - cx, ax = Math.abs(dx) - hw, ay = Math.abs(dy) - hw;
      var ox = ax > 0 ? (dx > 0 ? ax : -ax) : 0, oy = ay > 0 ? (dy > 0 ? ay : -ay) : 0, ol = Math.sqrt(ox * ox + oy * oy) || 1;
      p[o + 2] += (fx * fs + ox / ol * 7) * dt;
      p[o + 3] += (fy * fs + oy / ol * 7 - 1.4) * dt;
      var dr = Math.exp(-p[o + 8] * dt);
      p[o + 2] *= dr; p[o + 3] *= dr;
      p[o] += p[o + 2] * dt; p[o + 1] += p[o + 3] * dt;
    }

    var ringA = e.level * (.82 + .18 * life);
    var dead = !e.n && e.level === 0 && !e.flash && !e.surge && !e.pop && target === 0;
    if (dead) return false;

    // the outlined record keeps its rated ring only while the light is off
    var lit = ringA > .05;
    if (lit !== e.lit) { e.lit = lit; e.card.classList.toggle('fyx-lit', lit); }

    var ra = clamp(Math.max(ringA, e.flash * .9), 0, 1), fl = e.flash && ringA > .002, rel = e.pop && e.pop.peak && now - e.pop.peak < 560;
    // Nothing lit and nothing to light: the canvas is cleared once, then left alone.
    if (ra <= .002 && !e.n && !rel) {
      if (!e.clean) { clearCv(e); e.clean = true; }
      return true;
    }
    e.clean = false;
    // the release: one copy of the line breathes outward and thins away
    var ru = rel ? (now - e.pop.peak) / 560 : 0;
    if (e.gl) drawGL(e, ra > .002 ? ra : 0, fl ? clamp(e.flash * .55, 0, 1) : 0, rel, ru);
    else draw2d(e, ra, fl, rel, ru);
    return true;
  }

  function clearCv(e) {
    if (e.gl) { e.gl.clearColor(0, 0, 0, 0); e.gl.clear(e.gl.COLOR_BUFFER_BIT); return; }
    e.ctx.setTransform(1, 0, 0, 1, 0, 0); e.ctx.clearRect(0, 0, e.cv.width, e.cv.height);
  }

  // Every mote that shows this frame, in CSS px of the canvas: one rule for both paths.
  function motes(e, fn) {
    var p = e.p, cx = e.W / 2, R = e.R, hw = e.A / 2 - R, f0 = PAD * .42, f1 = PAD * .94;
    for (var j = 0; j < e.n; j++) {
      var q = j * F, px = p[q], py = p[q + 1], a = p[q + 4], lf = p[q + 5], uu = a / lf;
      // distance outside the sleeve's rounded rect (an exact SDF), so motes
      // dissolve before the light runs out of canvas
      var ddx = Math.max(Math.abs(px - cx) - hw, 0), ddy = Math.max(Math.abs(py - cx) - hw, 0);
      var dist = Math.sqrt(ddx * ddx + ddy * ddy) - R;
      var al = p[q + 7] * smooth(0, p[q + 13], a) * (1 - smooth(.45, 1, uu)) *
        (1 - p[q + 11] * (.5 + .5 * Math.sin(p[q + 9] + a * p[q + 10]))) * (1 - smooth(f0, f1, dist));
      if (al < .015) continue;
      var sp = p[q + 15] | 0, sz = p[q + 6] * (1 - .3 * uu * uu);
      fn(px, py, sz, (sp % SEG) * CELL, sp >= SEG ? CELL : 0, al > 1 ? 1 : al);
    }
  }

  // ra/fl: the ring band and the flash over it; rel/ru: the release and its progress.
  function draw2d(e, ra, fl, rel, ru) {
    var c = e.ctx, dpr = e.dpr;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    c.clearRect(0, 0, e.cv.width, e.cv.height);
    c.globalCompositeOperation = 'lighter';
    if (ra > .002) { c.globalAlpha = ra; ringBand(e, c); }
    if (fl) { c.globalAlpha = clamp(e.flash * .55, 0, 1); ringBand(e, c); }
    // the release and the motes can cross the edge: they go through the clip
    if (!rel && !e.n) return;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.save();
    c.clip(e.clip, 'evenodd');
    c.setTransform(1, 0, 0, 1, 0, 0);
    if (rel) {
      var sc = 1 + .075 * (1 - Math.pow(1 - ru, 3)), bw = e.ring.width, off = bw * (1 - sc) / 2;
      c.globalAlpha = .5 * Math.pow(1 - ru, 2.2);
      c.drawImage(e.ring, off, off, bw * sc, bw * sc);
    }
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    var at = e.pal.atlas;
    motes(e, function (px, py, sz, sx, sy, al) {
      c.globalAlpha = al;
      c.drawImage(at, sx, sy, CELL, CELL, px - sz / 2, py - sz / 2, sz, sz);
    });
    c.restore();
  }

  // The same frame on the GPU, pass for pass: ring and flash are the band at their two alphas.
  function drawGL(e, ring, flash, rel, ru) {
    var gl = e.gl, S = e.cv.width, dpr = e.dpr, v = e.vb, n = 0, nr = 0, nl = 0;
    if (gl.isContextLost()) return;
    if (e.gpal !== e.pal) { upload(e, 'at', e.pal.atlas); e.gpal = e.pal; }
    gl.viewport(0, 0, S, S);
    clearCv(e);
    if (ring > 0) n = quad(v, n, 0, 0, S, S, 0, 0, 1, 1, ring);
    if (flash > 0) n = quad(v, n, 0, 0, S, S, 0, 0, 1, 1, flash);
    nr = n;
    if (rel) {
      var sc = 1 + .075 * (1 - Math.pow(1 - ru, 3)), off = S * (1 - sc) / 2;
      n = quad(v, n, off, off, off + S * sc, off + S * sc, 0, 0, 1, 1, .5 * Math.pow(1 - ru, 2.2)); nl = 1;
    }
    var atl = e.pal.atlas, iw = 1 / atl.width, ih = 1 / atl.height;
    motes(e, function (px, py, sz, sx, sy, al) {
      var x0 = (px - sz / 2) * dpr, y0 = (py - sz / 2) * dpr, s = sz * dpr;
      n = quad(v, n, x0, y0, x0 + s, y0 + s, sx * iw, sy * ih, (sx + CELL) * iw, (sy + CELL) * ih, al);
    });
    if (!n) return;
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, v.subarray(0, n * 30));
    gl.uniform2f(e.uR, S, S);
    gl.uniform3f(e.uC, S / 2, (e.A / 2 - e.R) * dpr, e.R * dpr);
    var k = 0;
    if (nr) { gl.bindTexture(gl.TEXTURE_2D, e.tex.rc); gl.uniform1f(e.uK, 0); gl.drawArrays(gl.TRIANGLES, 0, nr * 6); k = nr * 6; }
    gl.uniform1f(e.uK, 1);                                   // the release and the motes go through the clip
    if (nl) { gl.bindTexture(gl.TEXTURE_2D, e.tex.ring); gl.drawArrays(gl.TRIANGLES, k, 6); k += 6; }
    if (n * 6 > k) { gl.bindTexture(gl.TEXTURE_2D, e.tex.at); gl.drawArrays(gl.TRIANGLES, k, n * 6 - k); }
  }


  function frame(now) {
    raf = 0; tmo = 0;
    if (!onFeed()) { destroyAll(); return; }
    var dt = clamp((now - last) / 1000, 0, .05), calm = reduced();
    last = now;
    for (var i = engines.length - 1; i >= 0; i--) {
      var e = engines[i], keep = false;
      /* The pop's clock starts with this frame, not at the tap: fyPress starts
         in the rendering update after the class flip, the one this callback
         belongs to (same timestamp), however long the rating handler took. */
      if (e.pop && !e.pop.t0) e.pop.t0 = now;
      try { keep = step(e, dt, now, calm); } catch (x) { keep = false; report(x); }
      if (!keep) destroy(e);
    }
    if (engines.length) schedule(calm);
  }
  function schedule(calm) {
    if (raf || tmo) return;
    // reduced motion: a static line needs a look four times a second, not 60
    if (calm == null ? reduced() : calm) tmo = setTimeout(function () { frame(performance.now()); }, 250);
    else raf = requestAnimationFrame(frame);
  }
  function kick() { if (!engines.length) return; if (!raf && !tmo) last = performance.now(); schedule(); }

  // Warm the next card's palette while this one plays: the swipe then
  // starts in the right colours with nothing to wait for.
  function prewarm(card) {
    var nx = card.nextElementSibling;
    if (nx && nx.classList.contains('fy-card')) { var u = sampleUrl(nx); if (u && !palettes.has(u)) loadPalette(u, function () {}); }
  }

  // The hooks sit inside playCard and the rating handler: whatever happens
  // in here, it must never throw into them.
  function wake(card) {
    try {
      if (!card || !card.closest || !card.closest('#view-foryou') || !onFeed()) return;
      if (!find(card)) create(card);
      prewarm(card);
      kick();
    } catch (x) { report(x); }
  }
  function report(x) { try { if (window.reportIssue) reportIssue('fyfx', x); } catch (y) {} }

  function burst(card) {
    try {
      if (!card || !card.closest || !card.closest('#view-foryou') || !onFeed() || reduced()) return;
      var e = find(card) || create(card);
      if (!e) return;
      // A re-rate restarts the one pop; it never stacks a second surge on it.
      e.pop = { t0: 0, max: 1, pre: 0, peak: 0 };               // t0: the next frame (see frame())
      e.surge = 0;
      kick();
    } catch (x) { report(x); }
  }

  document.addEventListener('visibilitychange', function () { if (document.hidden) destroyAll(); });
  window.addEventListener('pagehide', destroyAll);
  window.addEventListener('resize', function () { engines.forEach(function (e) { e.geo = false; }); kick(); }, { passive: true });
  document.addEventListener('scroll', function (ev) { if (ev.target && ev.target.id === 'fy-feed') scrolled = performance.now(); }, { capture: true, passive: true });

  var st = document.createElement('style');
  st.textContent =
    // Every transform the sleeve takes, the light takes too, with the sleeve's
    // own transition (foryou.css): press, desktop hover, the score drag, the pop.
    '.fyx-cv{position:absolute;z-index:3;pointer-events:none;transform-origin:50% 50%;transition:transform 520ms var(--gs-spring,var(--ease,ease))}' +
    '.fy-art-wrap:has(>.fy-art:active)>.fyx-cv{transform:scale(.985)}' +
    '@media (hover:hover) and (pointer:fine){.fy-art-wrap:has(>.fy-art:hover)>.fyx-cv{transform:translateY(-4px) scale(1.012)}}' +
    '.fy-card:has(.gs-drag) .fy-art-wrap>.fyx-cv{transform:scale(calc(.985 + var(--fy-v,.7) * .045))}' +
    '.fy-card.fy-commit .fyx-cv{animation:fyPress 560ms var(--gs-spring,ease)}' +
    '.fy-card.fyx-lit.is-rated .fy-art{outline-color:transparent}' +
    '@media (prefers-reduced-motion:reduce){html:not([data-motion="full"]) .fy-card.fy-commit .fyx-cv{animation:none}html:not([data-motion="full"]) .fyx-cv{transform:none!important}}' +
    'html[data-motion="none"] .fy-card.fy-commit .fyx-cv{animation:none}html[data-motion="none"] .fyx-cv{transform:none!important}';
  document.head.appendChild(st);

  // _paint: the two renderers, for the pixel check that they draw the same light (scripts/fyfx-shots.mjs)
  window.FyFx = { wake: wake, burst: burst, stop: destroyAll, _engines: engines, _palettes: palettes, _paint: { bake: bakeRing, d2: draw2d, gl: drawGL } };
})();
