/* OnbFlame v4 (1.01 final): the VINALL flame, drawn in ONE fragment pass.

   v3 was a 22-pass fluid simulation seen through a mip-chain bloom; on the phone it read as a narrow, soft orange
   smudge and its cost was never measured on a device. This is a procedural flame instead, built for detail and
   for the iPhone: domain-warped turbulence rising through a tapered body, tongues that lick off the top, a white
   hot core, a faint blue root where the fuel meets the air, a little light thrown on the floor, and analytic
   embers. No textures, no render targets, no bloom; one full-screen triangle per frame.

   Stages the caller drives (unchanged API):
     set(0)      a pilot: a small breathing flame on a coal       set(0..1)  follows a finger
     ignite()    the eruption: surge, a brief warm flash, embers   settle(l)  a sustained flame at level l
     flare(a)    a short surge of the existing flame               base(cy)   where it stands (fraction of height)
   API: OnbFlame.create(canvas, {centerY, reduced}) -> {ok, set, ignite, isIgnited, settle, flare, base, resize,
        pause, resume, destroy, reset, advance(seconds), renderAt(t, level, burstT), tune(obj)}
   No WebGL: a stub with ok:false (the caller shows its own fallback). */
(function () {
  'use strict';
  var NOOP = function () {};
  function stub() { return { ok: false, set: NOOP, ignite: NOOP, isIgnited: function () { return false; }, settle: NOOP, flare: NOOP, base: NOOP, resize: NOOP, pause: NOOP, resume: NOOP, destroy: NOOP, reset: NOOP, advance: NOOP, renderAt: NOOP, tune: NOOP }; }

  var DT = 1 / 60;
  var VS = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
  var FS = [
    'precision highp float;',
    'uniform vec2 uRes,uC;uniform float uW,uT,uH,uHW,uL,uB,uFlash,uCoal,uSway,uK,uGlow;',
    'float h11(float n){return fract(sin(n*127.1)*43758.5453);}',
    'float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}',
    'float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1.,0.)),f.x),mix(h21(i+vec2(0.,1.)),h21(i+vec2(1.,1.)),f.x),f.y);}',
    'float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*vn(p);p=p*2.03+vec2(1.7,9.2);a*=.5;}return s;}',
    // blackbody-ish ramp: deep red, orange, amber, pale gold, near white
    'vec3 ramp(float h){h=clamp(h,0.,1.5);vec3 c=mix(vec3(0.),vec3(.42,.04,.01),smoothstep(0.,.22,h));',
    ' c=mix(c,vec3(.95,.27,.035),smoothstep(.16,.46,h));c=mix(c,vec3(1.,.55,.12),smoothstep(.4,.7,h));',
    ' c=mix(c,vec3(1.,.8,.44),smoothstep(.66,.95,h));c=mix(c,vec3(1.,.93,.78),smoothstep(1.,1.4,h));return c;}',
    'void main(){',
    ' vec2 p=(gl_FragCoord.xy-uC)/uW;',             // width units, y up, origin at the flame's foot
    ' vec3 col=vec3(0.);',
    ' float H=uH,hw=uHW;',
    // light thrown on the floor and a restrained warm halo (no bloom pass)
    ' col+=vec3(1.,.38,.1)*exp(-(p.x*p.x)/(hw*hw*9.)-(p.y*p.y)/.0016)*.10*uGlow*(.25+uL);',
    ' vec2 g=vec2(p.x/(hw*3.2),(p.y-H*.38)/(H*1.05+.05));col+=vec3(1.,.42,.12)*exp(-dot(g,g)*1.6)*.075*uGlow*(.3+uL)*(1.+uB);',
    ' col+=vec3(1.,.5,.2)*uFlash*.28*exp(-length(p-vec2(0.,H*.4))*2.4);',
    ' if(abs(p.x)<hw*2.6&&p.y>-H*.3-.01&&p.y<H*1.25+.04){',
    '  float y=p.y/H;',
    '  float x=p.x-uSway*hw*1.3*y*y;',                    // the whole flame leans a little with the air
    '  vec2 q=vec2(x/hw*.85,y*2.1-uT*1.55);',
    '  float n=fbm(q),n2=fbm(q*2.3+vec2(3.1,-uT*.9));',
    '  x+=(n-.5)*hw*1.1*smoothstep(.0,.85,y);',             // rising turbulence bends the body more near the top
    '  float w=y<0.?sqrt(max(0.,1.-(y/.24)*(y/.24))):pow(clamp(1.-y,0.,1.),.72)*(1.+.28*sin(min(y,1.)*3.1416));',
    '  float e=abs(x)/(hw*w+1e-4);',
    '  float er=y*1.08-.12+(n2-.5)*.95+e*.32;',             // tongues: the top erodes into licks
    '  float body=smoothstep(1.,.3,e)*smoothstep(1.02,.5,er);',
    '  float core=smoothstep(.62,0.,e)*smoothstep(.66,.05,y+(n2-.5)*.3)*smoothstep(-.12,.06,y);',
    '  float heat=body*(.98-.6*clamp(y,0.,1.))+core*.42;',
    '  heat*=(.55+.45*smoothstep(0.,.35,uL+uCoal*.3))*(1.+.18*uB);',
    '  col+=ramp(heat)*body*(.9+.25*n);',
    '  float blue=exp(-pow((y+.08)/.1,2.))*smoothstep(.95,.25,e)*(1.-core*.7);',   // the root, where it is coolest-blue
    '  col+=vec3(.1,.22,.75)*blue*.42*(.3+.7*min(uL,1.));',
    ' }',
    // the coal under a pilot flame: breathes
    ' float cb=exp(-(p.x*p.x)/.0011-((p.y+.006)*(p.y+.006))/.00022);',
    ' col+=ramp(.62+.18*sin(uT*2.1)+.08*sin(uT*5.3))*cb*uCoal*.9;',
    // embers: sparse, small, rising and fading; more for a moment after ignition
    ' if(abs(p.x)<.4&&p.y>-.02&&p.y<H*2.6+.15){',
    '  for(int i=0;i<34;i++){',
    '   float fi=float(i),s=fi*7.31+1.;',
    '   float on=fi<uK?1.:0.;if(on<.5)break;',
    '   float sp=.16+.14*h11(s),life=fract(uT*sp+h11(s+1.));',
    '   vec2 ep=vec2((h11(s+2.)-.5)*hw*1.5+sin(uT*1.7+s)*.018*life+(h11(s+5.)-.5)*.12*life*life,H*(.25+life*1.85)+.01);',
    '   float sz=(.0022+.0026*h11(s+3.))*(1.-life*.6);',
    '   vec2 d=p-ep;float br=pow(1.-life,1.6)*smoothstep(0.,.06,life)*(.55+.45*sin(uT*9.+s*3.));',
    '   col+=vec3(1.,.55,.18)*br*exp(-dot(d,d)/(sz*sz))*.85;',
    '  }',
    ' }',
    ' col=col/(1.+col*.12);',
    ' col+=(h21(gl_FragCoord.xy+fract(uT))-.5)/255.;',   // dither: no banding in the dark halo
    ' gl_FragColor=vec4(col,1.);',
    '}'
  ].join('\n');

  function compile(gl, type, src) {
    var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader');
    return s;
  }

  function create(canvas, opts) {
    opts = opts || {};
    var gl, ctxOpts = { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: !!opts.preserve };
    try { gl = canvas.getContext('webgl', ctxOpts) || canvas.getContext('experimental-webgl', ctxOpts); } catch (e) {}
    if (!gl) return stub();
    var pr, u = {};
    try {
      pr = gl.createProgram();
      gl.attachShader(pr, compile(gl, gl.VERTEX_SHADER, VS)); gl.attachShader(pr, compile(gl, gl.FRAGMENT_SHADER, FS));
      gl.bindAttribLocation(pr, 0, 'a'); gl.linkProgram(pr);
      if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr) || 'link');
      ['uRes', 'uC', 'uW', 'uT', 'uH', 'uHW', 'uL', 'uB', 'uFlash', 'uCoal', 'uSway', 'uK', 'uGlow'].forEach(function (n) { u[n] = gl.getUniformLocation(pr, n); });
    } catch (e) { if (window.console) console.warn('OnbFlame: ' + e.message); return stub(); }
    var quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.useProgram(pr); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    // Tunables, for the look-check harness. Sizes are in canvas widths.
    var K = { h0: .07, h1: .55, w0: .05, w1: .082, glow: 1, embers: 14, res: .78 };

    var reduced = !!opts.reduced || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
    var centerY = opts.centerY == null ? .64 : opts.centerY, cyT = centerY;
    var bw = 0, bh = 0, scale = 1, t = 0, lvl = 0, vel1 = 0, target = 0, ign = false, igT = -1, flash = 0, flare = 0;
    var raf = 0, paused = false, lastNow = 0, ema = 1 / 60, slow = 0;

    function resize() {
      var d = Math.min(window.devicePixelRatio || 1, 2) * K.res * scale;
      var w = Math.max(2, Math.round(canvas.clientWidth * d)), h = Math.max(2, Math.round(canvas.clientHeight * d));
      if (w !== bw || h !== bh) { canvas.width = w; canvas.height = h; bw = w; bh = h; }
    }
    function reset() { lvl = 0; vel1 = 0; target = 0; ign = false; igT = -1; flash = 0; flare = 0; t = 0; }
    function noise1(x) { var i = Math.floor(x), f = x - i, a = Math.sin(i * 12.9898) * 43758.5453, b = Math.sin((i + 1) * 12.9898) * 43758.5453; a -= Math.floor(a); b -= Math.floor(b); f = f * f * (3 - 2 * f); return a + (b - a) * f; }
    function step() {
      // the finger-following level is a spring so the flame never snaps; looser just after ignition for the surge
      var zeta = ign && igT >= 0 && t - igT < 1.6 ? .55 : .88, k = 140, c = 2 * Math.sqrt(k) * zeta;
      vel1 += (k * (target - lvl) - c * vel1) * DT; lvl += vel1 * DT;
      if (lvl < 0) { lvl = 0; vel1 = 0; } else if (lvl > 1.35) { lvl = 1.35; vel1 = Math.min(vel1, 0); }
      if (flare > 0) flare = Math.max(0, flare - DT * 1.25);
      if (flash > 0) flash = Math.max(0, flash - DT * 1.6);
      centerY += (cyT - centerY) * Math.min(1, DT * 4);
      t += DT;
    }
    function draw() {
      resize();
      var l = Math.max(0, Math.min(lvl, 1.35)), lc = l > 1 ? l : Math.pow(l, .6);
      var burst = igT >= 0 ? Math.exp(-(t - igT) * 1.4) : 0, bu = Math.max(burst, flare * .55);
      var tt = reduced ? 3.7 : t;
      var sway = (noise1(tt * .35 + 1.3) - .5) * .9 + (noise1(tt * .95 + 7) - .5) * .35;
      var flick = 1 + (reduced ? 0 : (noise1(tt * 7.3) - .5) * .06);
      gl.viewport(0, 0, bw, bh); gl.useProgram(pr);
      gl.uniform2f(u.uRes, bw, bh); gl.uniform2f(u.uC, bw / 2, bh * (1 - centerY)); gl.uniform1f(u.uW, bw);
      gl.uniform1f(u.uT, tt);
      gl.uniform1f(u.uH, (K.h0 + K.h1 * lc) * (1 + .3 * bu) * flick);
      gl.uniform1f(u.uHW, (K.w0 + K.w1 * Math.min(lc, 1.2)) * (1 + .14 * bu));
      gl.uniform1f(u.uL, lc); gl.uniform1f(u.uB, bu); gl.uniform1f(u.uFlash, flash);
      gl.uniform1f(u.uCoal, Math.max(0, 1 - lc * 2.4));
      gl.uniform1f(u.uSway, sway); gl.uniform1f(u.uGlow, K.glow);
      gl.uniform1f(u.uK, reduced ? 0 : Math.round(Math.min(34, (lc > .12 ? K.embers * Math.min(1, lc) : 0) + 20 * burst)));
      gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    function advance(seconds) { var n = Math.max(1, Math.round(seconds / DT)); for (var i = 0; i < n; i++) step(); draw(); }
    var acc = 0;
    function frame(now) {
      raf = 0; if (paused) return;
      var dt = Math.min((now - (lastNow || now)) / 1000, .1); lastNow = now;
      if (dt > 0) {   // governor: sustained slow frames shrink the picture (never grows back)
        ema += (dt - ema) * .08;
        if (ema > .0225 && ++slow > 40) { slow = 0; if (scale > .55) scale = Math.max(.55, scale * .85); }
        else if (ema <= .0225) slow = 0;
      }
      acc += dt; var n = 0;
      while (acc >= DT && n < 4) { step(); acc -= DT; n++; }
      if (acc > DT * 4) acc = 0;
      draw();
      raf = requestAnimationFrame(frame);
    }
    function kick() { if (reduced) { draw(); return; } if (!raf && !paused) { lastNow = 0; raf = requestAnimationFrame(frame); } }

    var scene = {
      ok: true, K: K,
      set: function (l) { if (ign) return; target = Math.max(0, Math.min(1, +l || 0)); if (reduced) advance(1.2); else kick(); },
      ignite: function () { if (ign) return; ign = true; target = 1; igT = t; flash = 1; vel1 += 3.2; if (reduced) advance(2.4); else kick(); },
      base: function (c, now) { cyT = Math.max(.2, Math.min(.9, +c || .64)); if (now) centerY = cyT; if (reduced) draw(); },
      flare: function (a) { flare = Math.max(flare, a == null ? 1 : a); },
      isIgnited: function () { return ign; },
      settle: function (l) { ign = true; if (igT < 0) igT = t - 9; target = Math.max(0, Math.min(1.3, +l || 0)); if (reduced) advance(2); else kick(); },
      resize: function () { resize(); kick(); },
      pause: function () { paused = true; if (raf) cancelAnimationFrame(raf); raf = 0; },
      resume: function () { if (!paused) return; paused = false; kick(); },
      reset: reset, advance: advance,
      tune: function (o) { for (var k in o) K[k] = o[k]; resize(); draw(); },
      destroy: function () {
        paused = true; if (raf) cancelAnimationFrame(raf); raf = 0;
        document.removeEventListener('visibilitychange', onVis);
        try { var x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); } catch (e) {}
      },
      // deterministic look-check frame: replay from cold at a constant level; burstT = seconds since ignite
      renderAt: function (tm, l, burstT) {
        reset(); target = lvl = l || 0; vel1 = 0;
        if (burstT != null && burstT >= 0) { advance(Math.max(0, tm - burstT)); scene.ignite(); target = Math.max(l || 0, 1); advance(burstT); }
        else advance(tm);
      }
    };
    function onVis() { if (document.hidden) scene.pause(); else scene.resume(); }
    document.addEventListener('visibilitychange', onVis);
    try { resize(); reset(); advance(DT); } catch (e) { if (window.console) console.warn('OnbFlame: ' + e.message); return stub(); }
    kick();
    return scene;
  }

  window.OnbFlame = { create: create };
})();
