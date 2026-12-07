/* Restored from lab-premium (0906ffa, 2026-11-24) for UI2 by nav 1.01: the bar
   may draw its ground on the nav itself (UI2) rather than ::before, and a tab's
   glyph may be a stroked SVG (UI2 Home) or the person's avatar image (You).

   Repaint the small strip beneath the mobile tab bar into a canvas, then
   bend its pixels through each shoulder of the selection lens. No DOM
   capture API, image readback, duplicate tab glyphs or new image requests. */
(function () {
  'use strict';
  // Device resolution and 2px cells: at 1.25x and 4px the magnified glyphs were visibly blocky.
  // 2x, not the screen's 3x: refracted glass reads the same and costs under half (measured).
  var SCALE = Math.min(2, Math.max(1.5, window.devicePixelRatio || 1)), GUTTER = 24, CELL = 2;

  function intersection(box, area) {
    return box.width > 0 && box.height > 0 && box.right > area.left && box.bottom > area.top &&
      box.left < area.right && box.top < area.bottom;
  }
  function alpha(color) {
    return color && color !== 'transparent' && !/rgba\([^)]*,\s*0\s*\)$/.test(color);
  }
  /* NEVER A TAINTED SNAPSHOT (2026-11-24). The lens is refracted in WebGL, and
     WebGL refuses a canvas holding a cross-origin image drawn without CORS:
     the first live build threw on every frame and froze the bar mid-flight
     over a shelf of Apple sleeves. So a cross-origin image is drawn from a
     CORS copy (mzstatic sends Access-Control-Allow-Origin: *); until that copy
     has loaded the image is left out and the snapshot is retaken on load. */
  var corsCopies = new Map(), onCopy = null;
  function drawable(img) {
    var src = img.currentSrc || img.src;
    if (!src || /^(data|blob):/.test(src) || new URL(src, location.href).origin === location.origin) return img;
    var copy = corsCopies.get(src);
    if (!copy) {
      if (corsCopies.size > 120) corsCopies.delete(corsCopies.keys().next().value);
      copy = new Image();
      copy.crossOrigin = 'anonymous';
      copy.decoding = 'async';
      copy.onload = function () { if (onCopy) onCopy(); };
      copy.src = src;
      corsCopies.set(src, copy);
    }
    return copy.complete && copy.naturalWidth ? copy : null;
  }
  function renderImage(ctx, img, rect, style) {
    if (!img.complete || !img.naturalWidth) return;
    img = drawable(img);
    if (!img) return;
    var w = img.naturalWidth, h = img.naturalHeight;
    if (style.objectFit === 'cover' || style.objectFit === 'contain') {
      var cover = style.objectFit === 'cover';
      var scale = (cover ? Math.max : Math.min)(rect.width / w, rect.height / h);
      w *= scale; h *= scale;
      ctx.drawImage(img, rect.left + (rect.width - w) / 2, rect.top + (rect.height - h) / 2, w, h);
    } else ctx.drawImage(img, rect.left, rect.top, rect.width, rect.height);
  }
  function renderText(ctx, node, style, area) {
    if (!alpha(style.color) || !parseFloat(style.fontSize)) return;
    var font = style.fontStyle + ' ' + style.fontWeight + ' ' + style.fontSize + ' ' + style.fontFamily;
    ctx.font = font;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = style.color;
    for (var text = node.firstChild; text; text = text.nextSibling) {
      if (text.nodeType !== 3 || !text.data.trim()) continue;
      var range = document.createRange();
      range.selectNodeContents(text);
      var box = range.getBoundingClientRect();
      if (range.getClientRects().length === 1 && intersection(box, area)) {
        ctx.fillText(text.data.trim(), box.left, box.top + box.height / 2, box.width);
      }
    }
  }

  window.NavOptics = function (nav, mount, update) {
    var scene = document.createElement('canvas'), lens = document.createElement('canvas');
    var src = scene.getContext('2d', { alpha: false }), out = lens.getContext('2d');
    if (!src || !out) return null;
    lens.className = 'nav-optic-pixels';
    lens.setAttribute('aria-hidden', 'true');
    mount.appendChild(lens);
    var lastSig = '', bounds, at, currentRect, navW = 1, navH = 1, dirty = true, lastCapture = 0, resting = true, frost = document.createElement('canvas');

    function invalidate() {
      dirty = true;
      if (nav.classList.contains('nav-glass-held')) update();
    }
    document.addEventListener('scroll', invalidate, { passive: true, capture: true });
    document.addEventListener('load', function (event) {
      if (event.target && event.target.tagName === 'IMG' && !nav.contains(event.target)) invalidate();
    }, true);
    window.addEventListener('resize', invalidate, { passive: true });
    onCopy = invalidate;   // a CORS copy has arrived: the next snapshot includes it
    // Compact/expanded is the only bar change the lens must re-snapshot for;
    // watching every class change re-snapshotted on each animation frame.
    var wasMin = nav.classList.contains('is-min');
    new MutationObserver(function () { var m = nav.classList.contains('is-min'); if (m !== wasMin) { wasMin = m; invalidate(); } })
      .observe(nav, { attributes: true, attributeFilter: ['class'] });

    /* THE LENS SITS OVER THE TABS (2026-11-23), as in the App Store bar: what
       is under a lifted lens is the bar itself, its glyphs drawn in the accent
       colour and magnified, while the white glyphs outside the lens stay put.
       The bar's ground and each tab's icon (Path2D from its own path data,
       synchronous, no image) and label are painted into the scene here. */
    function drawTabs() {
      var bar = getComputedStyle(nav, '::before');
      var own = bar.display === 'none' || bar.content === 'none' || bar.content === 'normal';
      if (own) bar = getComputedStyle(nav);   // UI2: the nav box itself is the capsule
      var ground = alpha(bar.backgroundColor) ? bar.backgroundColor : 'rgba(40,40,44,.9)';
      // The visible bar is the ::before, inset inside the nav box (or the box).
      var n = nav.getBoundingClientRect(), k = n.width / (nav.clientWidth || n.width);
      function inset(v) { return own ? 0 : (parseFloat(v) || 0) * k; }
      var r = { left: n.left + inset(bar.left), top: n.top + inset(bar.top) };
      r.width = n.right - inset(bar.right) - r.left; r.height = n.bottom - inset(bar.bottom) - r.top;
      var radius = Math.min(r.height / 2, (parseFloat(bar.borderTopLeftRadius) || 0) * k || r.height / 2);
      src.save();
      src.beginPath();
      if (src.roundRect) src.roundRect(r.left, r.top, r.width, r.height, radius);
      else src.rect(r.left, r.top, r.width, r.height);
      src.clip();
      /* FROSTED, AS THE BAR IS (Bug26): the bar blurs what is behind it, and
         the lens showed that content sharp and magnified (IGOR, Tyler, The…).
         A downscale-and-upscale pass is the blur (canvas filter is missing on
         older Safari), then the bar's own tint goes over it. */
      var bw = Math.max(1, Math.round(r.width / 14)), bh = Math.max(1, Math.round(r.height / 14));
      frost.width = bw; frost.height = bh;
      var fx = frost.getContext('2d');
      fx.imageSmoothingEnabled = true;
      fx.drawImage(scene, (r.left - bounds.left) * SCALE, (r.top - bounds.top) * SCALE, r.width * SCALE, r.height * SCALE, 0, 0, bw, bh);
      src.imageSmoothingEnabled = true;
      src.drawImage(frost, 0, 0, bw, bh, r.left, r.top, r.width, r.height);
      src.fillStyle = ground;
      src.fillRect(r.left, r.top, r.width, r.height);
      src.restore();
      src.save();
      var accent = getComputedStyle(nav).getPropertyValue('--nav-glass-blue').trim() || '#58b5ff';
      nav.querySelectorAll('button[data-mode]:not(.nav-rate)').forEach(function (button) {
        if (getComputedStyle(button).display === 'none') return;
        // The visible glyph: the classic svg.nav-icon, UI2's own svg, or the avatar.
        var icon = Array.prototype.filter.call(button.querySelectorAll(':scope > svg'), function (s) { return getComputedStyle(s).display !== 'none'; })[0];
        var av = button.querySelector('.u2-nav-av');
        if (av && getComputedStyle(av).display !== 'none') {
          var ab = av.getBoundingClientRect(), img = av.querySelector('img');
          src.save();
          src.beginPath(); src.arc(ab.left + ab.width / 2, ab.top + ab.height / 2, ab.width / 2, 0, Math.PI * 2); src.clip();
          if (img && img.complete && img.naturalWidth) renderImage(src, img, ab, { objectFit: 'cover' });
          else {
            // The generated avatar: its gradient's colours, then its initial.
            var avs = getComputedStyle(av), cols = (avs.backgroundImage.match(/(rgba?\([^)]*\)|#[0-9a-f]{3,8})/gi) || []);
            var g = src.createRadialGradient(ab.left + ab.width * .3, ab.top + ab.height * .25, 0, ab.left + ab.width / 2, ab.top + ab.height / 2, ab.width * .7);
            g.addColorStop(0, cols[0] || avs.backgroundColor || '#555'); g.addColorStop(1, cols[1] || cols[0] || '#333');
            src.fillStyle = g; src.fillRect(ab.left, ab.top, ab.width, ab.height);
            var ch = av.textContent.trim();
            if (ch) { src.fillStyle = avs.color || '#fff'; src.font = avs.fontWeight + ' ' + avs.fontSize + ' ' + avs.fontFamily; src.textAlign = 'center'; src.textBaseline = 'middle';
              src.fillText(ch, ab.left + ab.width / 2, ab.top + ab.height / 2 + .5); src.textAlign = 'start'; }
          }
          src.restore();
          // its ring in the accent, as a lit tab's ring is
          src.save(); src.strokeStyle = accent; src.lineWidth = 1.6;
          src.beginPath(); src.arc(ab.left + ab.width / 2, ab.top + ab.height / 2, ab.width / 2 + .8, 0, Math.PI * 2); src.stroke(); src.restore();
        }
        if (icon) {
          var stroked = (icon.getAttribute('fill') === 'none') || getComputedStyle(icon).fill === 'none';
          var sw = parseFloat(icon.getAttribute('stroke-width')) || parseFloat(getComputedStyle(icon).strokeWidth) || 1.5;
          var box = icon.getBoundingClientRect(), vb = (icon.getAttribute('viewBox') || '0 0 16 16').split(/\s+/).map(Number);
          src.save();
          src.translate(box.left, box.top);
          src.scale(box.width / (vb[2] || 16), box.height / (vb[3] || 16));
          src.translate(-vb[0] || 0, -vb[1] || 0);
          src.fillStyle = accent; src.strokeStyle = accent; src.lineWidth = sw; src.lineCap = 'round'; src.lineJoin = 'round';
          icon.querySelectorAll('path,circle').forEach(function (shape) {
            var p = new Path2D();
            if (shape.tagName.toLowerCase() === 'circle') p.arc(+shape.getAttribute('cx'), +shape.getAttribute('cy'), +shape.getAttribute('r'), 0, Math.PI * 2);
            else p.addPath(new Path2D(shape.getAttribute('d') || ''));
            var f = shape.getAttribute('fill');
            if (stroked && f !== 'currentColor') src.stroke(p);
            else src.fill(p, shape.getAttribute('fill-rule') === 'evenodd' ? 'evenodd' : 'nonzero');
          });
          src.restore();
        }
        var label = button.querySelector('.nl');
        // A label the compact bar has hidden must not reappear inside the lens.
        var lv = label && getComputedStyle(label), lr = label && label.getBoundingClientRect();
        if (label && lv.display !== 'none' && lv.visibility !== 'hidden' && Number(lv.opacity) > .05 && lr.height > 2) {
          var ls = getComputedStyle(label), la = getComputedStyle(label, '::after');
          var said = (la.content || '').replace(/^["']|["']$/g, '');
          if (!parseFloat(ls.fontSize) && said && la.content !== 'none' && la.content !== 'normal') {
            // UI2 relabels a tab with ::after over a zero-size word (Profile -> You).
            src.fillStyle = accent; src.font = la.fontStyle + ' ' + la.fontWeight + ' ' + la.fontSize + ' ' + la.fontFamily;
            src.textAlign = 'center'; src.textBaseline = 'middle';
            src.fillText(said, lr.left + lr.width / 2, lr.top + lr.height / 2);
            src.textAlign = 'start';
          } else renderText(src, label, { color: accent, fontStyle: ls.fontStyle, fontWeight: ls.fontWeight,
            fontSize: ls.fontSize, fontFamily: ls.fontFamily }, bounds);
        }
        // The badge sits under the lens otherwise, and vanished while it passed.
        var badge = button.querySelector('.nav-badge:not([hidden])');
        if (badge) {
          var bb = badge.getBoundingClientRect(), bs = getComputedStyle(badge);
          if (bb.width > 2 && bs.display !== 'none') {
            src.fillStyle = bs.backgroundColor;
            src.beginPath();
            if (src.roundRect) src.roundRect(bb.left, bb.top, bb.width, bb.height, bb.height / 2); else src.rect(bb.left, bb.top, bb.width, bb.height);
            src.fill();
            if (badge.textContent.trim()) {
              src.fillStyle = bs.color; src.font = bs.fontWeight + ' ' + bs.fontSize + ' ' + bs.fontFamily;
              src.textAlign = 'center'; src.textBaseline = 'middle';
              src.fillText(badge.textContent.trim(), bb.left + bb.width / 2, bb.top + bb.height / 2 + .5);
              src.textAlign = 'start';
            }
          }
        }
      });
      src.restore();
    }

    /* The refraction, per pixel. u[] = ox, oy, sx, sy (scene placement, CSS
       px), w, h, middle, half, runway, strength, shrink, flow; the maths is
       the old cell loop's, with the centre's constant flow (.75) eased into
       the rim's so the field has no seam either. */
    var gl = null, glTex, glLoc, glUploaded = -1, glRefused = -1, glFailed = false;
    // highp: scene coordinates run to ~800 device px, where mediump is half a pixel out.
    var FRAG = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n' +
      'uniform sampler2D t;uniform vec2 sz;uniform float S;uniform float u[12];varying vec2 v;' +
      'void main(){vec2 p=v*vec2(u[4],u[5]);float dx=p.x-u[6],dy=p.y-u[7];' +
      'float nx=(dx-clamp(dx,-u[8],u[8]))/u[7],ny=dy/u[7];float d=length(vec2(nx,ny));' +
      'float c=pow(min(d,1.),4.)*.87;float f=u[11]*mix(.75,1.-abs(ny),smoothstep(.45,.75,d));' +
      'float bx=(nx*u[9]*c-f)*u[2],by=ny*u[9]*c*.55*u[3];' +
      'vec2 s=vec2(u[0]+(u[6]+dx*u[10])*u[2],u[1]+(u[7]+dy*u[10])*u[3])*S;vec2 b=vec2(bx,by)*S;' +
      // Dispersion, as the reference rim: red bent a little more, blue a little less.
      'float r=texture2D(t,clamp((s-b*1.22)/sz,0.,1.)).r;vec4 g=texture2D(t,clamp((s-b)/sz,0.,1.));' +
      'float bl=texture2D(t,clamp((s-b*.78)/sz,0.,1.)).b;' +
      // The dark band just inside the rim (thick glass), fading with the lift (u[9] is 15 at full lift).
      'float band=smoothstep(.68,.9,d)*(1.-smoothstep(.97,1.04,d));' +
      'gl_FragColor=vec4(vec3(r,g.g,bl)*(1.-.38*min(u[9]/15.,1.)*band),1.);}';
    function glInit() {
      if (gl || glFailed) return !!gl;
      try {
        var c = document.createElement('canvas');
        var g = c.getContext('webgl', { premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: true });
        if (!g) throw 0;
        var sh = function (type, src) { var s = g.createShader(type); g.shaderSource(s, src); g.compileShader(s); if (!g.getShaderParameter(s, g.COMPILE_STATUS)) throw 0; return s; };
        var p = g.createProgram();
        g.attachShader(p, sh(g.VERTEX_SHADER, 'attribute vec2 a;varying vec2 v;void main(){v=vec2(a.x,1.-a.y);gl_Position=vec4(a*2.-1.,0.,1.);}'));
        g.attachShader(p, sh(g.FRAGMENT_SHADER, FRAG));
        g.linkProgram(p);
        if (!g.getProgramParameter(p, g.LINK_STATUS)) throw 0;
        g.useProgram(p);
        g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
        g.bufferData(g.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), g.STATIC_DRAW);
        var a = g.getAttribLocation(p, 'a');
        g.enableVertexAttribArray(a); g.vertexAttribPointer(a, 2, g.FLOAT, false, 0, 0);
        glTex = g.createTexture();
        g.bindTexture(g.TEXTURE_2D, glTex);
        [[g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE]]
          .forEach(function (q) { g.texParameteri(g.TEXTURE_2D, q[0], q[1]); });
        glLoc = { sz: g.getUniformLocation(p, 'sz'), S: g.getUniformLocation(p, 'S'), u: g.getUniformLocation(p, 'u') };
        // A lost context falls back to the smooth unbent draw until a reload.
        c.addEventListener('webglcontextlost', function () { gl = null; glFailed = true; c.remove(); });
        // The visible glass, under the 2D canvas that carries the rim highlight.
        c.className = 'nav-optic-glass';
        c.setAttribute('aria-hidden', 'true');
        c.style.opacity = '0';
        mount.insertBefore(c, lens);
        gl = g;
        return true;
      } catch (e) { glFailed = true; return false; }
    }
    function glPaint(px, py, u) {
      if (!glInit()) return false;
      var c = gl.canvas;
      // The 2D canvas's fixed backing store, shared: resizing this one every
      // spring tick reallocated its buffer each frame (profiled, the hottest line).
      if (c.width !== lens.width || c.height !== lens.height) { c.width = lens.width; c.height = lens.height; }
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.viewport(0, c.height - py, px, py);   // GL's origin is bottom-left: draw at the top-left
      c.style.width = lens.style.width;
      c.style.height = lens.style.height;
      if (glRefused === lastCapture) return false;
      if (glUploaded !== lastCapture) {   // the scene changes only on a snapshot
        // Never throw out of a paint: an exception here stops the bar's spring
        // loop and leaves the lens frozen. Refused once, the snapshot is drawn
        // the 2D way until the next one.
        try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, scene); }
        catch (e) { glRefused = lastCapture; return false; }
        glUploaded = lastCapture;
      }
      gl.uniform2f(glLoc.sz, scene.width, scene.height);
      gl.uniform1f(glLoc.S, SCALE);
      gl.uniform1fv(glLoc.u, u);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      return true;
    }

    function capture() {
      currentRect = nav.getBoundingClientRect();
      navW = nav.clientWidth || currentRect.width; navH = nav.clientHeight || currentRect.height;
      if (!currentRect.width || !currentRect.height) return false;
      var l = Math.floor(currentRect.left - GUTTER), top = Math.floor(currentRect.top - GUTTER);
      bounds = { left: l, top: top, right: Math.ceil(currentRect.right + GUTTER),
        bottom: Math.ceil(currentRect.bottom + GUTTER) };
      scene.width = Math.ceil((bounds.right - bounds.left) * SCALE);
      scene.height = Math.ceil((bounds.bottom - bounds.top) * SCALE);
      src.setTransform(SCALE, 0, 0, SCALE, -l * SCALE, -top * SCALE);
      var theme = getComputedStyle(document.documentElement);
      src.fillStyle = theme.getPropertyValue('--bg').trim() || '#000';
      src.fillRect(l, top, bounds.right - l, bounds.bottom - top);

      // Sample only the area reached by the lens. Hit-testing avoids asking
      // for boxes/styles of every image in a long ranking or feed.
      var layers = new Set();
      var right = Math.min(innerWidth, bounds.right);
      var bottom = Math.min(innerHeight, bounds.bottom);
      for (var y = Math.max(0, top) + 6; y < bottom; y += 16) {
        for (var x = Math.max(0, l) + 6; x < right; x += 30) {
          document.elementsFromPoint(x, y).forEach(function (node) {
            if (nav.contains(node) || node.contains(nav)) return;
            layers.add(node);
            // Decorative covers may opt out of hit-testing. Check their
            // immediate painted parent where the hit intersects it.
            var art = node.firstElementChild;
            if (art && art.tagName === 'IMG') layers.add(art);
          });
        }
      }
      var ordered = Array.from(layers).sort(function (a, b) {
        return a === b ? 0 : a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
      });
      ordered.forEach(function (node) {
        if (node instanceof SVGElement || !node.isConnected || node.closest('.modal')) return;
        var box = node.getBoundingClientRect();
        if (!intersection(box, bounds)) return;
        var cs = getComputedStyle(node);
        if (cs.visibility !== 'visible' || cs.display === 'none' || Number(cs.opacity) <= .01) return;
        src.save();
        src.globalAlpha = Number(cs.opacity);
        src.beginPath();
        var radius = Math.min(parseFloat(cs.borderTopLeftRadius) || 0, box.width / 2, box.height / 2);
        if (src.roundRect && radius) src.roundRect(box.left, box.top, box.width, box.height, radius);
        else src.rect(box.left, box.top, box.width, box.height);
        src.clip();
        if (alpha(cs.backgroundColor)) {
          src.fillStyle = cs.backgroundColor;
          src.fillRect(box.left, box.top, box.width, box.height);
        }
        if (node.tagName === 'IMG') renderImage(src, node, box, cs);
        else renderText(src, node, cs, bounds);
        src.restore();
      });
      drawTabs();
      lastCapture = performance.now();
      at = document.body.dataset.section;
      dirty = false;
      return true;
    }

    return {
      invalidate: function () { dirty = true; },
      prime: function () { if (performance.now() - lastCapture > 120) capture(); },
      paint: function (left, top, width, height, raised, bend) {
        // At rest the material returns to its ordinary, quiet fill. Start
        // sampling as the selected tab lifts or a drag gains momentum.
        if (raised < .035) { lens.style.opacity = '0'; if (gl) gl.canvas.style.opacity = '0'; resting = true; return; }
        // A fresh snapshot each time the lens lifts: invalidation can miss an
        // image that finished loading before it was attached to the page.
        // Recent (taken on the press, before a tap switches page) is used as is: a
        // snapshot in the first frame after the switch forced the new page's layout
        // into the animation (measured 120-145 ms at phone speed).
        var lifting = resting && performance.now() - lastCapture > 600; resting = false;
        // Not on a section change mid-flight: that snapshot forced layout of the page
        // being switched to, right when it was being built (profiled at phone speed).
        // Nor when the new page's images load during a tap's flight: a dirty
        // snapshot is retaken only under a finger (a hold or a drag), when no
        // page is being built. Profiled: that retake was the largest cost of a
        // tap (forced layout of the half-built page, mid-slide).
        var held = nav.classList.contains('nav-glass-held');
        if ((lifting || !bounds || (dirty && held && performance.now() - lastCapture > 70)) && !capture()) return;
        // The bar's layout size is read once per snapshot: reading it here, after
        // draw() has written the lens styles, forced a layout every frame.
        var sx = currentRect.width / navW, sy = currentRect.height / navH;
        var ox = currentRect.left + left * sx - bounds.left;
        var oy = currentRect.top + top * sy - bounds.top;
        // Fixed backing store avoids resizing the canvas on each spring tick.
        var px = Math.ceil(width * SCALE), py = Math.ceil(height * SCALE);
        if (lens.width < px || lens.height < py || lens.width > px + 70 || lens.height > py + 55) {
          lens.width = px + 32; lens.height = py + 24;
        }
        lens.style.width = lens.width / SCALE + 'px';
        lens.style.height = lens.height / SCALE + 'px';
        var half = height / 2, middle = width / 2, runway = Math.max(0, middle - half);
        // Distortion and magnification go to exactly zero as the lens settles, so
        // the hand-over to the plain glyph cannot show (the Bug26 landing smear).
        var lift2 = Math.min(1, raised) * Math.min(1, raised);
        var strength = 15 * lift2;
        // Magnified toward the centre, as the reference lens is (~1.25x).
        var shrink = 1 / (1 + lift2 * .18);
        /* PAINTED IN TWO PARTS (2026-11-24). Per-cell sampling over the whole lens
           was ~2,000 drawImage calls a frame and, profiled at phone speed, the
           single biggest cost of a tab switch — the glass stuttered the page it
           was switching to. The middle of a lens barely bends, so it is ONE
           magnified drawImage, clipped; only the rim, where the light actually
           bends, is sampled per cell. The glint samples are gone (the rim stroke
           carries the highlight). */
        var sig = [Math.round(left * 2), Math.round(top * 2), Math.round(width), Math.round(height), Math.round(raised * 60), Math.round(bend * 30), lastCapture].join();
        if (sig === lastSig) return;
        lastSig = sig;
        out.setTransform(SCALE, 0, 0, SCALE, 0, 0);
        out.clearRect(0, 0, lens.width / SCALE, lens.height / SCALE);
        /* ONE CONTINUOUS FIELD (2026-11-24). The rim was 3px cells, each its own
           drawImage, so glyphs crossing it broke into blocks (Bug26: the Home
           icon stepped, "Home" turned to squares). The same refraction formula
           now runs per pixel in a fragment shader with bilinear sampling: no
           cells anywhere, and one draw call instead of hundreds. */
        /* SHOWN, NOT COPIED (2026-11-24). The WebGL canvas is the visible glass;
           copying it into this 2D canvas each frame was a GPU read-back (the
           largest single cost of a slide, profiled at phone speed). This canvas
           now carries only the rim highlight, over it. */
        var glass = glPaint(px, py, [ox, oy, sx, sy, width, height, middle, half, runway, strength, shrink, bend * 2.4 * raised]);
        if (!glass) {
          // No WebGL: the magnified scene, unbent. Smooth, never blocky.
          var sw = width * shrink * sx, sh = height * shrink * sy;
          var srcX = (ox + (middle - middle * shrink) * sx + bend * 1.8 * raised * sx) * SCALE, srcY = (oy + (half - half * shrink) * sy) * SCALE;
          out.drawImage(scene, Math.max(0, srcX), Math.max(0, srcY), sw * SCALE, sh * SCALE, 0, 0, width, height);
        }
        /* The reference rim is iridescent: cyan/green on one shoulder, amber on
           the other, a white glint on top, all turning with the motion. One
           conic stroke on 'screen', rotated by the bend, from the same values. */
        var rimR = Math.min(half, middle);
        out.save();
        out.globalCompositeOperation = 'screen';
        out.lineWidth = 2.2;
        var grad = out.createConicGradient ? out.createConicGradient(-Math.PI / 2 + bend * .9, middle, half)
          : out.createLinearGradient(0, 0, width, height);
        [[0, 'rgba(255,255,255,.85)'], [.14, 'rgba(120,230,255,.55)'], [.3, 'rgba(110,255,170,.25)'],
         [.5, 'rgba(255,255,255,.08)'], [.68, 'rgba(255,205,120,.45)'], [.86, 'rgba(170,140,255,.3)'],
         [1, 'rgba(255,255,255,.85)']].forEach(function (s) { grad.addColorStop(s[0], s[1]); });
        out.strokeStyle = grad;
        out.globalAlpha = Math.min(1, raised) * .8;
        out.beginPath();
        if (out.roundRect) out.roundRect(1.1, 1.1, width - 2.2, height - 2.2, rimR - 1.1);
        else out.rect(1.1, 1.1, width - 2.2, height - 2.2);
        out.stroke();
        out.restore();
        var shown = Math.min(1, raised * 1.6).toFixed(3);
        lens.style.opacity = shown;
        // Over the glass, the highlight screens onto it as it did in one canvas.
        lens.style.mixBlendMode = glass ? 'screen' : '';
        if (gl) gl.canvas.style.opacity = glass ? shown : '0';
      }
    };
  };
})();
