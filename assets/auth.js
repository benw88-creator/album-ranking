/* ============================================================
   VxScene — the sign-in screen's world.

   The picture is a baked photographic hero (assets/auth-hero.webp, 1179x1276,
   cut 2026-12-06 from the owner's reference `SIGN IN SCREEN/` with its status
   bar, Dynamic Island and wordmark removed: stars, haze, a warm sunrise turning
   to a blue horizon on the rim of a metallic record). A WebGL2 pass draws it at
   the screen's resolution and keeps it alive: the sun breathes, stars twinkle,
   light drifts through the lit grooves, and a whisper of grain hides banding.

   The record turns. A photograph cannot, so the surface does: this photo's
   camera and disc were fitted (pinhole over the record's plane, from the rim
   and the grooves' own direction), and a texture baked once in the disc's
   polar space (slow drift in groove reflectivity, dust, hairs, hairline
   scratches) is rotated through that geometry. It only shows where the photo
   is already lit, and the photo's highlights stay where the light puts them,
   which is what a spinning record does under a fixed lamp. A few motes drift
   in the sunlit air above it.

   No pop, no dip: the canvas's first frame is the CSS poster exactly (every
   motion's amplitude starts at zero and eases in over RAMP seconds, the
   turntable from standstill), so the cross-fade onto it is invisible.

   Layout is owned by CSS (--vx-iw, --vx-it on .vx-auth): the same numbers
   place the CSS poster (before/without WebGL), this canvas, and the wordmark.
   A probe element reads them back in pixels. Where the picture is narrower
   than the screen (desktop) its edges fade to black.

   Nothing runs while the page is hidden or the screen is not showing; stop()
   releases the context. Reduced motion = one still frame.

   Debug (Lab only): ?lab=1 shows fps. VxScene.step(t) renders one
   deterministic frame at time t for recording.
   ============================================================ */
(function () {
  'use strict';

  var LOOP = 32;                 // seconds: breathing / sun loop
  var IW = 1179, IH = 1276;      // hero texture size
  var SUN = [595 / 1179, 628 / 1276];  // sun on the rim, in texture uv
  var SPIN = 16;                 // seconds per revolution at full speed: slow, a record seen from very close
  var RAMP = 2.6;                // seconds for the turntable (and every other motion) to come up to speed from still
  // The photo's camera and disc, fitted 2026-12-06 to this picture (pinhole over the record's plane, camera height 1):
  // focal, principal column, principal row, pitch, disc centre x/z, radius. 1,203 groove-direction samples agree to
  // 2.4 deg median (7.5 deg p90); the rim sits on the fitted circle to within 4 percent.
  var CAM = { F: 1410.925, X0: 285.695, Y0: 2471.923, pitch: 1.015655, cx: 2.630679, cz: 5.755250, R: 4.311703 };
  var PW = 3072, PH = 768;       // disc-space surface texture: turns x radius

  var VS = '#version 300 es\nvoid main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}';
  var ASP = (IH / IW).toFixed(5);

  /* ---- the record's surface, baked once in disc space ------------------- */
  // R: slow drift in groove reflectivity. G: dust and hairs. B: hairline scratches.
  var FS_SURF = [
    '#version 300 es',
    'precision highp float;',
    'uniform vec2 uRes; out vec4 o;',
    'float h1(float n){return fract(sin(n*127.1+311.7)*43758.5453);}',
    'float h2(vec2 p){p=fract(p*vec2(443.897,441.423));p+=dot(p,p.yx+19.19);return fract((p.x+p.y)*p.x);}',
    'float pn(vec2 p,vec2 P){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);',
    ' vec2 a=mod(i,P),b=mod(i+1.,P);',
    ' return mix(mix(h2(a+3.1),h2(vec2(b.x,a.y)+3.1),f.x),mix(h2(vec2(a.x,b.y)+3.1),h2(b+3.1),f.x),f.y);}',
    'void main(){',
    ' vec2 p=gl_FragCoord.xy; vec2 uv=p/uRes; float W=uRes.x,H=uRes.y;',
    ' float m=.3*pn(vec2(uv.x*7.,uv.y*60.),vec2(7.,60.))+.25*pn(vec2(uv.x*23.,uv.y*190.),vec2(23.,190.))+.25*pn(vec2(uv.x*64.,uv.y*420.),vec2(64.,420.))+.2*pn(vec2(uv.x*192.,uv.y*900.),vec2(192.,900.));',
    // dust: sparse soft specks on a 2-texel grid
    ' vec2 c=floor(p/2.); float hs=h2(c); float dust=0.;',
    ' if(hs>.9972){float d=length(fract(p/2.)-.5)*2.; dust=smoothstep(1.,.0,d)*(.35+.65*h2(c+7.7));}',
    // hairs: short wavy fibres at random angles
    ' float fib=0.;',
    ' for(int i=0;i<44;i++){float k=float(i)*1.37;vec2 cc=vec2(h1(k)*W,h1(k+9.1)*H);vec2 d=p-cc;d.x-=W*floor(d.x/W+.5);',
    '  float an=h1(k+3.3)*6.2832;vec2 dir=vec2(cos(an),sin(an));float al=dot(d,dir),ac=dot(d,vec2(-dir.y,dir.x));',
    '  float L=10.+h1(k+5.5)*34.;float wav=1.4*sin(al*.16+h1(k+1.1)*6.);',
    '  fib=max(fib,smoothstep(1.15,.0,abs(ac+wav))*smoothstep(L,L*.55,abs(al))*(.35+.65*h1(k+7.2)));}',
    // scratches: hairline arcs that run with the grooves, a few crossing them slightly
    ' float scr=0.;',
    ' for(int i=0;i<46;i++){float k=float(i)*2.11+50.;float x0=h1(k)*W,y0=h1(k+1.7)*H*.92+H*.06;',
    '  float L=90.+h1(k+2.9)*900.;float sl=(h1(k+4.1)-.5)*(i<5?.35:.012);float dx=p.x-x0;dx-=W*floor(dx/W+.5);',
    '  float ac=p.y-(y0+sl*dx+(h1(k+9.9)-.5)*3e-4*dx*dx);float along=abs(dx-L*.5)/(L*.5);',
    '  float w=.55+.5*h1(k+6.6);',
    '  scr=max(scr,smoothstep(w+.5,.0,abs(ac))*step(along,1.)*smoothstep(1.,.7,along)*(.25+.75*h1(k+8.8)));}',
    ' o=vec4(m,max(dust,fib),scr,1.);',
    '}'
  ].join('\n');

  /* ---- the scene --------------------------------------------------------- */
  var FS = [
    '#version 300 es',
    'precision highp float;',
    'uniform vec2 uRes; uniform vec3 uImg; uniform float uT, uExp, uSun, uMask, uRot, uAmp; uniform vec2 uSunUV;',
    'uniform vec4 uCam; uniform vec4 uDisc; uniform sampler2D uTex, uP;',
    'out vec4 o;',
    'float h21(vec2 p){p=fract(p*vec2(443.897,441.423));p+=dot(p,p.yx+19.19);return fract((p.x+p.y)*p.x);}',
    'void main(){',
    ' vec2 f=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y);',
    ' float asp=' + ASP + ';',
    ' float ihp=uImg.z*asp;',
    ' vec2 uv=vec2((f.x-uImg.x)/uImg.z,(f.y-uImg.y)/ihp);',
    // the frame breathes a hair about the sun
    ' float ph=6.2831853*uT/' + LOOP.toFixed(1) + ';',
    ' float br=(.5-.5*cos(ph))*uAmp;',
    ' uv=uSunUV+(uv-uSunUV)/(1.+.006*br);',
    ' vec3 col=texture(uTex,uv).rgb;',
    ' float lum=dot(col,vec3(.3333));',
    // sun: a slow swell of white bloom on the rim
    ' float d=length((uv-uSunUV)*vec2(1.,asp));',
    ' float swell=(.55+.45*sin(ph-.6))*uAmp;',
    ' col+=vec3(1.,.9,.78)*(exp(-d*26.)*.07+exp(-d*8.)*.025)*swell*uSun*smoothstep(.0,.04,uv.y);',
    // the record: where does this pixel sit on the disc, and which way has it turned?
    ' vec2 hp=uv*vec2(1179.,1276.);',
    ' vec2 dd=vec2((hp.x-uCam.w)/uCam.x,(uCam.y-hp.y)/uCam.x);',
    ' float cp=cos(uCam.z),sp=sin(uCam.z);',
    ' vec3 rd=vec3(dd.x,dd.y*cp-sp,dd.y*sp+cp);',
    ' if(rd.y<-1e-4&&uAmp>0.){',
    '  float t=-1./rd.y; vec2 v=vec2(rd.x,rd.z)*t-uDisc.xy; float rr=length(v)/uDisc.z;',
    '  float w=max(fwidth(rr),1e-5); float disc=(1.-smoothstep(1.-w*1.5,1.,rr))*uAmp;',
    '  if(disc>0.){',
    '   float a0=atan(v.y,v.x)/6.2831853; float a1=fract(a0);',
    '   vec2 gx=vec2(abs(dFdx(a0))<abs(dFdx(a1))?dFdx(a0):dFdx(a1),dFdx(rr));',
    '   vec2 gy=vec2(abs(dFdy(a0))<abs(dFdy(a1))?dFdy(a0):dFdy(a1),dFdy(rr));',
    '   vec3 sf=textureGrad(uP,vec2(a0+uRot,rr),gx,gy).rgb;',
    '   float lit=smoothstep(.012,.30,dot(textureLod(uTex,uv,3.).rgb,vec3(.3333)));',
    '   float hl=smoothstep(.08,.6,lum);',
    // the grooves' reflectivity drifts as the record turns, inside what the lamp already lights
    '   col*=1.+disc*hl*(1.-smoothstep(.45,.85,lum))*(sf.r-.5)*1.5;',
    // dust, hairs and scratches catch light only where light already falls
    '   col+=vec3(.95,.94,.92)*disc*(sf.g*(.03+lit*.7)+sf.b*(.02+lit*.5));',
    '  }',
    ' }',
    // motes: a few specks of dust in the sunlit air, drifting slowly; brighter the nearer the sun
    ' vec2 pxs=vec2(1.,asp)*uImg.z;',
    ' for(int i=0;i<14;i++){float k=float(i)*7.31;',
    '  vec2 b=vec2(.12+.76*h21(vec2(k,1.3)),.30+.30*h21(vec2(k,7.7)));',
    '  vec2 mp=b+vec2(sin(uT*(.05+.04*h21(vec2(k,3.1)))+k)*.035+uT*.0016*(h21(vec2(k,5.))-.3),cos(uT*(.04+.03*h21(vec2(k,9.2)))+k*1.7)*.02);',
    '  mp.x=fract(mp.x);',
    '  float dm=length((uv-mp)*pxs); float rm=(1.+1.4*h21(vec2(k,2.2)))*uImg.z/1179.;',
    '  float near=exp(-length((mp-uSunUV)*vec2(1.,asp))*3.2);',
    '  float tw=.6+.4*sin(uT*(.7+h21(vec2(k,4.4)))+k);',
    '  col+=vec3(1.,.9,.78)*exp(-dm*dm/(rm*rm))*(.06+.5*near)*tw*uAmp;}',
    // stars: the pixels that stand above their own neighbourhood
    ' float hpf=lum-dot(textureLod(uTex,uv,2.6).rgb,vec3(.3333));',
    ' float st=smoothstep(.035,.18,hpf)*smoothstep(.47,.25,uv.y);',
    ' float cell=h21(floor(f/9.));',
    ' col*=1.+st*.55*sin(uT*(.6+cell*1.7)+cell*80.)*uAmp;',
    // sides that the picture does not reach fade to black
    ' float ox=max(max(-uv.x,uv.x-1.),0.);',
    ' col*=1.-smoothstep(.0,.5,ox);',
    ' col*=mix(1.,smoothstep(.0,.22,uv.x)*smoothstep(1.,.78,uv.x),uMask);',
    ' col*=uExp;',
    ' float n=h21(f+floor(uT*24.)*7.3)+h21(f*1.37+3.1)-1.;',
    ' col+=n*(1.3/255.);',
    ' o=vec4(col,1.);',
    '}'
  ].join('\n');

  var S = null;

  function lab() { return /[?&]lab=1\b/.test((window.__bootUrl && window.__bootUrl.search) || location.search); }
  function reduced() { return !!(window.motionReduced && window.motionReduced()); }
  function ease(x) { x = Math.max(0, Math.min(1, x)); return 1 - Math.pow(1 - x, 3); }

  function compile(gl, type, src) {
    var sh = gl.createShader(type);
    gl.shaderSource(sh, src); gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      var log = gl.getShaderInfoLog(sh);
      console.warn('[VxScene] shader:', log);
      window.__vxError = String(log);
      return null;
    }
    return sh;
  }
  function program(gl, fs) {
    var v = compile(gl, gl.VERTEX_SHADER, VS), f = compile(gl, gl.FRAGMENT_SHADER, fs);
    if (!v || !f) return null;
    var p = gl.createProgram();
    gl.attachShader(p, v); gl.attachShader(p, f); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.warn('[VxScene] link:', gl.getProgramInfoLog(p)); return null; }
    var u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (var i = 0; i < n; i++) { var info = gl.getActiveUniform(p, i); u[info.name] = gl.getUniformLocation(p, info.name); }
    return { p: p, u: u };
  }

  function bakeSurface(st) {
    var gl = st.gl, prog = program(gl, FS_SURF);
    if (!prog) return false;
    var t = gl.createTexture(), fb = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, PW, PH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.viewport(0, 0, PW, PH);
    gl.bindVertexArray(st.vao);
    gl.useProgram(prog.p); gl.uniform2f(prog.u.uRes, PW, PH);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb); gl.deleteProgram(prog.p);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    st.surf = t;
    return true;
  }

  function freshCanvas() {
    var old = document.getElementById('vx-canvas');
    if (!old) return null;
    if (old.dataset.used) {                      // a lost/released context is permanent for that element
      var n = old.cloneNode(false);
      delete n.dataset.used;
      old.parentNode.replaceChild(n, old);
      old = n;
    }
    old.dataset.used = '1';
    return old;
  }

  function setup() {
    var canvas = freshCanvas();
    if (!canvas) return null;
    var gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'default', preserveDrawingBuffer: !!window.__vxKeep });
    if (!gl) return null;
    var prog = program(gl, FS);
    if (!prog) return null;
    var st = {
      canvas: canvas, gl: gl, prog: prog, tex: gl.createTexture(), surf: null, ready: false, scale: 1, raf: 0, last: 0,
      clock: 0, frames: 0, acc: 0, live: false, lost: false, dead: false, fps: 0, k: 1,
      vao: gl.createVertexArray(), probe: null, lay: null
    };
    if (!bakeSurface(st)) return null;
    // layout probe: CSS decides where the picture goes; this reads it back
    var host = canvas.parentNode, pr = document.createElement('div');
    pr.setAttribute('aria-hidden', 'true');
    pr.style.cssText = 'position:absolute;left:var(--vx-ix);top:var(--vx-it);width:var(--vx-iw);height:1px;visibility:hidden;pointer-events:none';
    host.appendChild(pr); st.probe = pr;
    canvas.addEventListener('webglcontextlost', function (e) {
      e.preventDefault(); st.lost = true; cancelAnimationFrame(st.raf);
      // The system took the context (memory pressure, backgrounding): rebuild on a new canvas.
      setTimeout(function () { if (S === st && !st.dead) { VxScene.stop(true); VxScene.start(); } }, 120);
    }, false);
    return st;
  }

  function loadTexture(st, done) {
    var img = new Image();
    img.decoding = 'async';
    img.onload = function () {
      if (st.dead) return;
      var gl = st.gl;
      gl.bindTexture(gl.TEXTURE_2D, st.tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      st.ready = true;
      done();
    };
    img.onerror = function () { /* the CSS poster stays */ };
    img.src = '/assets/auth-hero.webp';
  }

  function layout(st) {
    var r = st.probe.getBoundingClientRect(), c = st.canvas.getBoundingClientRect();
    st.lay = { x: r.left - c.left, y: r.top - c.top, w: r.width };
  }

  function resize(st) {
    var c = st.canvas;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var r = c.getBoundingClientRect();
    var w = Math.max(2, Math.round(r.width * dpr * st.scale)), h = Math.max(2, Math.round(r.height * dpr * st.scale));
    if (c.width !== w) c.width = w;
    if (c.height !== h) c.height = h;
    if (!st.lay) layout(st);
    st.k = w / Math.max(1, r.width);
  }

  function draw(st, t, introT) {
    if (!st.ready) return;
    var gl = st.gl;
    resize(st);
    /* The poster underneath is this same picture at full exposure, so the canvas starts there too: no dip.
       Motion comes up from still: every amplitude eases in, and the turntable's angle integrates a speed that
       rises smoothly from zero (angle = (t - RAMP*(1-e^(-t/RAMP))) / SPIN), so the first frames never jump. */
    var sun = 1, exp = 1;
    var amp = ease(introT / RAMP);
    var rot = (t - RAMP * (1 - Math.exp(-t / RAMP))) / SPIN;
    gl.bindVertexArray(st.vao);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, st.canvas.width, st.canvas.height);
    gl.useProgram(st.prog.p);
    var u = st.prog.u, k = st.k, L = st.lay;
    gl.uniform2f(u.uRes, st.canvas.width, st.canvas.height);
    gl.uniform3f(u.uImg, L.x * k, L.y * k, L.w * k);
    gl.uniform1f(u.uMask, L.w < st.canvas.width / k - 1 ? 1 : 0);
    gl.uniform1f(u.uT, t); gl.uniform1f(u.uExp, exp); gl.uniform1f(u.uSun, sun);
    gl.uniform2f(u.uSunUV, SUN[0], SUN[1]);
    gl.uniform1f(u.uAmp, amp);
    gl.uniform1f(u.uRot, rot - Math.floor(rot));       // clockwise seen from above
    gl.uniform4f(u.uCam, CAM.F, CAM.Y0, CAM.pitch, CAM.X0);
    gl.uniform4f(u.uDisc, CAM.cx, CAM.cz, CAM.R, 1);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, st.surf); gl.uniform1i(u.uP, 1);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, st.tex); gl.uniform1i(u.uTex, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function governor(st, dt) {
    st.acc += dt; st.frames++;
    if (st.frames < 40) return;
    var avg = st.acc / st.frames; st.fps = 1000 / avg; st.acc = 0; st.frames = 0;
    if (avg > 24 && st.scale > .75) st.scale = Math.max(.75, st.scale * .92);
    var tag = document.getElementById('vx-fps');
    if (tag) tag.textContent = st.fps.toFixed(0) + ' fps · ' + st.scale.toFixed(2) + 'x · ' + st.canvas.width + 'x' + st.canvas.height;
  }

  function frame(now) {
    var st = S; if (!st || st.dead) return;
    st.raf = requestAnimationFrame(frame);
    if (document.hidden) return;
    var dt = now - st.last; st.last = now;
    if (dt > 250) dt = 16;                       // a resume is not a leap
    st.clock += dt / 1000;
    draw(st, st.clock + (window.__vxOffset || 0), st.clock);
    if (st.ready && !st.live) { st.live = true; st.canvas.parentNode.classList.add('vx-live'); }
    governor(st, dt);
  }

  // The picture's place is re-read when the window changes, but not while the keyboard is up.
  function onResize() { if (S && !S.dead && !document.body.classList.contains('kb-up')) S.lay = null; }

  var VxScene = {
    start: function () {
      if (S && !S.dead) return;
      var st = setup();
      if (!st) return;                           // no WebGL2: the poster stays
      S = st;
      window.addEventListener('resize', onResize, { passive: true });
      if (lab() && !document.getElementById('vx-fps')) {
        var f = document.createElement('div'); f.id = 'vx-fps';
        f.style.cssText = 'position:absolute;left:8px;top:calc(env(safe-area-inset-top,0px) + 6px);z-index:9;font:11px/1.2 ui-monospace,monospace;color:#cfd6e0;opacity:.8;pointer-events:none';
        st.canvas.parentNode.appendChild(f);
      }
      var still = reduced() || window.__vxManual;
      loadTexture(st, function () {
        if (still) { draw(st, 5.5, 99); st.live = true; st.stillDone = true; st.canvas.parentNode.classList.add('vx-live'); return; }
        st.last = performance.now();
        st.raf = requestAnimationFrame(frame);
      });
    },
    stop: function (keepLive) {
      var st = S; if (!st) return;
      st.dead = true; cancelAnimationFrame(st.raf);
      window.removeEventListener('resize', onResize);
      try { if (st.probe && st.probe.parentNode) st.probe.parentNode.removeChild(st.probe); } catch (e) {}
      try { var x = st.gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); } catch (e) {}
      if (!keepLive) st.canvas.parentNode.classList.remove('vx-live');
      S = null;
    },
    /* Deterministic frame for recordings and comparison. */
    step: function (t, intro) {
      if (!S || S.dead) { window.__vxManual = true; VxScene.start(); }
      if (!S) return false;
      cancelAnimationFrame(S.raf);
      var go = function () { S.lay = null; draw(S, t, intro == null ? 99 : intro); S.canvas.parentNode.classList.add('vx-live'); };
      if (!S.ready) return new Promise(function (res) {
        (function wait() { if (S && S.ready) { go(); res(true); } else setTimeout(wait, 30); })();
      });
      go();
      return true;
    },
    params: function () { return { layout: S && S.lay, sun: SUN, cam: CAM }; },
    running: function () { return !!S && !S.dead; }
  };
  window.VxScene = VxScene;

  document.addEventListener('visibilitychange', function () {
    if (!S || S.dead || S.stillDone) return;
    if (document.hidden) { cancelAnimationFrame(S.raf); }
    else {
      var lost = false; try { lost = S.gl.isContextLost(); } catch (e) { lost = true; }
      if (lost) { VxScene.stop(true); VxScene.start(); return; }
      S.last = performance.now(); S.raf = requestAnimationFrame(frame);
    }
  });
})();
