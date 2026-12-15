/* ================================================================
   VINALL REPLAY — Listening Worlds (window.RxWorld).

   Each world is the owner's painting plus a baked map (worlds/<id>-map.png,
   made by scripts/rx-worlds/bake.mjs): depth (0 far .. 1 near) and five
   hand-authored effect masks. One full-screen WebGL pass per frame:

   1. Camera. A closed, per-world camera path (lateral drift + depth-dependent
      dolly about a vanishing point) moves every depth plane by its own amount.
      Each screen pixel finds the surface it sees with a short occlusion-aware
      depth search (8 steps, nearest plane first, then a linear refine), so
      near edges occlude instead of smearing. The image is overscanned so no
      edge is ever revealed.
   2. Scene effects, masked by the map and gated by depth: rain sits between
      depth planes, waterfall water flows inside the fall, smoke only lights
      up inside the spotlight cones, sand only leaves the dune crests...
   3. Grade, vignette, fine periodic grain.

   Every time term is periodic in LOOP seconds (sin of integer multiples, a
   noise sampled on a circle, or two-phase flow noise whose period divides
   LOOP), so the loop never pops.

   Costs: ≤1.25 device px (source is 941 px wide), low-power context, only
   while mounted and visible. Reduced motion, opts.still, no WebGL, a shader
   failure or a lost context = the still painting (CSS cover).
   ================================================================ */
(function () {
  'use strict';
  var BASE = '/assets/rx/worlds/';
  var MAPV = 1;            // bump after every re-bake of the maps (the service worker caches)
  var LOOP = 32;           // seconds; every animated term divides this
  /* fx: horizontal crop centre (painting UV) for portrait screens, shared by
     the GL view and the still. safe: painting-UV box [x0,y0,x1,y1] that is
     calm enough for text. tone: text colour that reads on it. scrim: the
     box is busy, put a soft dark scrim behind text. The GL view is overscanned
     8% and drifts ~0.02 UV, so keep a margin inside the box. */
  var WORLDS = {
    city: { i: 0, name: 'Midnight City', file: 'city.jpg', tint: '#ff2d55', accent: '#ff3b4e', line: 'Neon, rain and a bassline you can feel through the pavement.', bg: '#07080c', fx: 0.5, safe: [0.2, 0.06, 0.8, 0.3], tone: 'light' },
    wild: { i: 1, name: 'The Wild', file: 'wild.jpg', tint: '#7ee081', accent: '#c9f2a8', line: 'Always further in. Always something you haven’t heard yet.', bg: '#0b140e', fx: 0.58, safe: [0.42, 0.24, 0.72, 0.56], tone: 'light', scrim: true },
    summit: { i: 2, name: 'The Summit', file: 'summit.jpg', tint: '#ffb340', accent: '#ffd08a', line: 'High scores, big skies. You climb for the records that earn it.', bg: '#1a1210', fx: 0.56, safe: [0.2, 0.05, 0.85, 0.34], tone: 'light' },
    lounge: { i: 3, name: 'After Hours', file: 'lounge.jpg', tint: '#ffb340', accent: '#ffc773', line: 'Low light, slow burn. You listen all the way to the end.', bg: '#0e0804', fx: 0.45, safe: [0.2, 0.05, 0.75, 0.3], tone: 'light' },
    outlands: { i: 4, name: 'The Outlands', file: 'outlands.jpg', tint: '#ff5a36', accent: '#ffb38a', line: 'Out past the charts, on your own terms. Harsh light, honest verdicts.', bg: '#1d0805', fx: 0.52, safe: [0.12, 0.05, 0.6, 0.4], tone: 'light' }
  };

  /* Camera path per world, θ = 2π t / LOOP. Returns [cx, cy, dolly k, zoom].
     A pixel of depth z appears at vp + (p - vp)(1 + k z) + c z. */
  var TAU = Math.PI * 2;
  function hc(a) { return 0.5 - 0.5 * Math.cos(a); }
  var CAM = {
    // slow push down the wet boulevard and back, drifting across it
    city: { vp: [0.47, 0.64], f: function (a) { return [0.011 * Math.sin(a), 0.004 * Math.sin(2 * a), 0.05 * hc(a), 0.012 * hc(a)]; } },
    // trucking right to left past the near leaves, towards the fall
    wild: { vp: [0.76, 0.62], f: function (a) { return [0.014 * Math.sin(a), 0.004 * Math.cos(a) - 0.002, 0.03 * hc(a), 0.01 * hc(a)]; } },
    // a slow crane up over the rock, easing towards the sun
    summit: { vp: [0.775, 0.472], f: function (a) { return [0.009 * Math.sin(a), -0.009 * hc(a) + 0.003, 0.035 * hc(a + 0.6), 0.008 * hc(a)]; } },
    // a glide along the table, leaning in to the candle
    lounge: { vp: [0.36, 0.62], f: function (a) { return [0.012 * Math.sin(a), 0.003 * Math.sin(2 * a), 0.04 * hc(a), 0.01 * hc(a)]; } },
    // pushing in towards the setting sun, a little sideways sway
    outlands: { vp: [0.3, 0.53], f: function (a) { return [0.008 * Math.sin(a), 0.004 * Math.cos(a) - 0.002, 0.055 * hc(a), 0.012 * hc(a)]; } }
  };

  var VS = 'attribute vec2 p;varying vec2 v;void main(){v=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}';

  var HEAD = [
    '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif',
    'uniform sampler2D T;uniform sampler2D M;uniform vec2 R;uniform float t;uniform float A;uniform float F;',
    'uniform vec4 C;uniform vec2 VP;uniform float FX;uniform float G;uniform float I;',
    'varying vec2 v;',
    '#define TAU 6.2831853',
    '#define LOOP ' + LOOP.toFixed(1),
    'float TH;float PX;',
    'float h(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}',
    'float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}',
    'float fb(vec2 p){return n(p)*.5+n(p*2.03+vec2(1.7,9.2))*.3+n(p*4.01+vec2(8.3,2.8))*.2;}',
    // noise on a circle: periodic in LOOP for integer k
    'float cn(float s,float k,float r){return n(vec2(s+r*cos(TH*k),s*1.7+r*sin(TH*k)));}',
    // two-phase flow noise: pattern travels with vel (noise units/s); period T must divide LOOP
    'float flow(vec2 p,vec2 vel,float T){float a=fract(t/T),b=fract(t/T+.5);float w=abs(a*2.-1.);',
    ' float x=fb(p-vel*a*T),y=fb(p-vel*b*T+vec2(3.7,1.3));return (mix(x,y,w)-.5)/sqrt(w*w+(1.-w)*(1.-w))*.8+.5;}',
    'float lum(vec3 c){return dot(c,vec3(.299,.587,.114));}',
    'vec3 img(vec2 p){return texture2D(T,clamp(p,0.,1.)).rgb;}',
    'float dep(vec2 p){return texture2D(M,vec2(clamp(p.x,.002,.998)*.5,clamp(p.y,0.,1.))).r;}',
    'vec2 proj(vec2 u,float z){return VP+(u-VP-C.xy*z)/(1.+C.z*z);}',
    'vec2 srch(vec2 u,out float z){',
    ' float zp=1.;vec2 q=proj(u,1.);float fp=dep(q)-1.;',
    ' if(fp>=0.){z=1.;return q;}',
    ' for(int i=1;i<=8;i++){float zc=1.-float(i)*.125;vec2 pc=proj(u,zc);float fc=dep(pc)-zc;',
    '  if(fc>=0.){float zz=mix(zp,zc,fp/(fp-fc));q=proj(u,zz);z=dep(q);return q;}',
    '  zp=zc;fp=fc;}',
    ' q=proj(u,0.);z=dep(q);return q;}',
    'float glow(vec2 p,vec2 c,float r){vec2 d=(p-c)*vec2(A,1.);return exp(-dot(d,d)/(r*r));}',
    'float sdist(vec2 p,vec2 c){return length((p-c)*vec2(A,1.));}',
    // a vertical smear of the scene (wet reflections): 4 taps, length l
    'vec3 smear(vec2 s,float l){return (img(s+vec2(0.,-1.5*l))+img(s+vec2(0.,-.5*l))+img(s+vec2(0.,.5*l))+img(s+vec2(0.,1.5*l)))*.25;}'
  ].join('\n');

  // world(p = painting UV seen, u = camera UV, z = depth seen, mL = (depth,A,B), mR = (C,D,E))
  var WORLD = {
    city: [
      // rain streaks belonging to one depth plane zr (moves with that plane, hidden behind nearer surfaces)
      'float rain(vec2 u,float z,float zr,float nx,float ny,float K,float sl){',
      ' vec2 r=proj(u,zr);r.x+=r.y*sl;vec2 g=vec2(r.x*nx,r.y*ny-t*K/LOOP);vec2 ce=floor(g),f=fract(g);',
      ' vec2 id=vec2(ce.x,mod(ce.y,K));float on=step(.7,h(id))*(.5+.5*h(id+5.));float x0=.2+.6*h(id+7.);float ln=.12+.25*h(id+3.);float y0=h(id+11.)*(1.-ln);',
      ' float hw=(.55+zr*1.1)*PX*nx;float a=clamp((f.y-y0)/ln,0.,1.)*step(f.y,y0+ln)*step(y0,f.y);',
      ' return on*a*(1.-smoothstep(hw*.4,hw,abs(f.x-x0)))*(1.-smoothstep(zr-.06,zr+.01,z));}',
      'vec3 world(vec2 p,vec2 u,float z,vec3 mL,vec3 mR){',
      ' float road=mL.g,fog=mL.b,neon=mR.r,sky=mR.g;vec2 s=p;',
      ' s.x+=sky*(flow(p*vec2(3.,6.),vec2(.05,0.),16.)-.5)*.006;',
      ' float rz=max(p.y-.645,.003);float near=smoothstep(.0,.12,rz);vec2 rp=vec2((p.x-.47)/rz,1./rz);',
      // shimmer: horizontal ripple that shrinks to the horizon
      ' float sh=flow(vec2(rp.x*1.4,rp.y*.8),vec2(0.,-2.5),2.);',
      ' s.x+=road*(sh-.5)*.03*rz;',
      // rain hitting the road: ripples that refract the reflections
      ' vec2 g=rp*vec2(4.,2.4);vec2 ci=floor(g),fq=fract(g)-.5;vec2 o=(vec2(h(ci+1.),h(ci+2.))-.5)*.25;',
      ' float lf=fract(t+h(ci));float dr=length(fq-o);float act=step(.45,h(ci+5.));',
      ' float ring=act*near*(1.-lf)*(1.-lf)*(1.-smoothstep(.0,.05,abs(dr-lf*.38)));',
      ' s+=road*ring*normalize(fq-o+.0001)*.012*rz;',
      ' vec3 c=img(s);',
      ' if(road>.01){vec3 sm=smear(s,(.006+.01*sh)*rz/.355);c=mix(c,max(c,sm*1.08),road*.75);c+=road*ring*(.008+lum(c)*.45)*vec3(.85,.9,1.);}',
      // neon: a slow buzz, the red beacon blinks; light bleeds through the rain
      ' float fl=.9+.1*cn(3.,7.,1.5)+.06*step(.93,cn(9.,19.,2.));',
      ' c*=1.+neon*(fl-1.)*1.6;',
      ' c*=1.+road*(fl-1.)*smoothstep(.05,.25,c.r-c.g)*1.5;',
      ' if(neon>.01){vec3 b=(img(p+vec2(.02,0.))+img(p-vec2(.02,0.))+img(p+vec2(0.,.014))+img(p-vec2(0.,.014)))*.25;c+=neon*b*vec3(1.,.3,.35)*.45*fl;}',
      ' float bk=pow(max(0.,sin(TH*16.)),12.);c+=vec3(1.,.08,.1)*(glow(p,vec2(.875,.158),.006)*1.2+glow(p,vec2(.875,.158),.03)*.25)*bk;',
      // drifting fog between skyline and highway
      ' float fn=flow(p*vec2(2.6,7.),vec2(.12,.02),16.);',
      ' c+=vec3(.42,.45,.55)*fog*smoothstep(.4,.85,fn)*.22*(1.-smoothstep(.3,.5,z));',
      // three planes of rain, each lit by what is behind it
      ' float rr=rain(u,z,.22,180.,16.,460.,.05)*.2+rain(u,z,.5,110.,10.,420.,.06)*.3+rain(u,z,.82,64.,6.,390.,.07)*.38;',
      ' c+=rr*(vec3(.07,.08,.1)+c*1.2);',
      ' c=pow(c,vec3(1.04))*vec3(.97,1.,1.05);',
      ' return c;}'
    ],
    wild: [
      'vec3 world(vec2 p,vec2 u,float z,vec3 mL,vec3 mR){',
      ' float fall=mL.g,riv=mL.b,mist=mR.r,beam=mR.g,leaf=mR.b;vec2 s=p;',
      ' s+=leaf*vec2(sin(TH*3.+p.y*9.+p.x*4.)*.0022,cos(TH*2.+p.x*7.)*.0014)*z;',
      ' vec3 c0=img(p);float wl=smoothstep(.35,.7,lum(c0));',
      // the fall: two speeds of streaks travelling down, dragging the painted water with them
      ' float f1=flow(vec2(p.x*70.,p.y*7.),vec2(0.,1.1),2.);float f2=flow(vec2(p.x*150.,p.y*4.),vec2(0.,1.),1.);',
      ' s.y-=fall*(f1-.5)*.012;s.x+=fall*(f2-.5)*.0015;',
      // rapids: water runs towards us and to the left between the rocks
      ' float rw=riv*smoothstep(.32,.7,lum(c0));float rf=flow(vec2(p.x*24.,p.y*60.),vec2(-1.6,3.2),4.);',
      ' s+=rw*(rf-.5)*vec2(.005,.0025);',
      ' vec3 c=img(s);',
      ' c+=fall*wl*(smoothstep(.55,.85,f1)*.2+smoothstep(.6,.9,f2)*.14)*vec3(.95,1.,1.);',
      ' c+=rw*smoothstep(.55,.9,rf)*.2;',
      ' vec2 gq=p*vec2(160.,280.),gc=floor(gq);float lf=fract(t*2.+h(gc));float gd=length(fract(gq)-.5-(vec2(h(gc+3.),h(gc+4.))-.5)*.5);c+=rw*step(.95,h(gc+1.))*pow(1.-lf,4.)*(1.-smoothstep(.0,.16,gd))*vec3(1.,.97,.88)*.6;',
      // churn at the foot of the fall: foam boiling up and out
      ' float cb=smoothstep(.56,.63,p.y)*(1.-smoothstep(.67,.72,p.y))*smoothstep(.64,.72,p.x)*(1.-smoothstep(.93,.99,p.x));',
      ' float bo=flow(vec2(p.x*16.,p.y*26.),vec2(0.,-.9),4.);c+=cb*smoothstep(.45,.85,bo)*.22*(1.-smoothstep(.5,.7,z));',
      // valley mist drifting through, behind the near rocks and leaves
      ' float mn=flow(p*vec2(3.,7.),vec2(-.12,-.05),16.);',
      ' c=mix(c,vec3(.84,.9,.88),mist*smoothstep(.3,.85,mn)*.4*(1.-smoothstep(.45,.7,z)));',
      // god rays from the canopy gap, slowly breathing
      ' vec2 dd=p-vec2(.68,-.08);float an=atan(dd.x,dd.y);',
      ' float bn=n(vec2(an*13.+.9*cos(TH),1.2*sin(TH)+3.));float bn2=n(vec2(an*31.+1.3*cos(TH*2.),1.3*sin(TH*2.)+7.));',
      ' c+=vec3(1.,.93,.7)*pow(bn*.7+bn2*.3,2.8)*beam*.26*(1.-smoothstep(.7,.88,z))*(.8+.2*mn);',
      ' c=mix(vec3(lum(c)),c,1.06);',
      ' return c;}'
    ],
    summit: [
      'vec3 world(vec2 p,vec2 u,float z,vec3 mL,vec3 mR){',
      ' float sea=mL.g,sky=mL.b,rock=mR.r,ridge=mR.g;vec2 sun=vec2(.775,.472);vec2 s=p;',
      // the cloud sea rolls slowly towards us
      ' float c1=flow(vec2(p.x*4.,p.y*9.),vec2(.06,.22),16.);float c2=flow(vec2(p.x*9.,p.y*20.),vec2(.12,.45),8.);',
      ' float ps=.4+smoothstep(.5,1.,p.y);',
      ' s+=sea*vec2((c1-.5)*.014,(c2-.5)*.008)*ps;',
      ' s.x+=sky*(flow(vec2(p.x*3.,p.y*10.),vec2(.05,0.),16.)-.5)*.008;',
      ' vec3 c=img(s);float sd=sdist(p,sun);float pulse=.92+.08*sin(TH*2.);',
      // sunlight scattering through the cloud tops, troughs in shade
      ' c+=sea*vec3(1.,.6,.3)*smoothstep(.45,.85,c1)*(.06+.38*exp(-sd*3.2))*(.4+lum(c));',
      ' c*=1.-sea*(1.-smoothstep(.2,.55,c1))*.12;',
      ' c=mix(c,vec3(1.,.7,.45),ridge*(.06+.05*sin(TH*2.+p.x*6.)));',
      // the sun: core, bloom, slow rays and a horizontal flare
      ' c+=vec3(1.,.9,.7)*exp(-sd*sd/.0012)*.9*pulse+vec3(1.,.62,.3)*exp(-sd*9.)*.35*pulse+vec3(1.,.5,.25)*exp(-sd*2.6)*.1;',
      ' float ra=atan(p.y-sun.y,(p.x-sun.x)*A);',
      ' c+=vec3(1.,.72,.42)*pow(n(vec2(ra*9.+1.6*cos(TH),1.6*sin(TH))),3.)*exp(-sd*5.)*(1.-rock)*.1;',
      ' c+=vec3(1.,.65,.35)*exp(-abs(p.y-sun.y)*160.)*exp(-abs(p.x-sun.x)*5.)*.14*pulse;',
      ' c+=rock*vec3(1.,.55,.25)*.05*(.5+.5*sin(TH+p.x*4.));',
      ' return c;}'
    ],
    lounge: [
      'float fk(float s){return .78+.22*(cn(s,23.,2.)*.6+cn(s*3.1,41.,1.5)*.4);}',
      'vec3 world(vec2 p,vec2 u,float z,vec3 mL,vec3 mR){',
      ' float tab=mL.g,smk=mL.b,cone=mR.r,gloss=mR.g,leaf=mR.b;vec2 s=p;',
      ' vec2 k0=vec2(.168,.742),k1=vec2(.372,.553),k2=vec2(.983,.552),k3=vec2(.17,.525),k4=vec2(.073,.43);',
      ' float f0=fk(1.),f1=fk(5.),f2=fk(9.),f3=fk(13.);',
      ' s+=leaf*vec2(sin(TH*2.+p.y*6.)*.0018,cos(TH*3.+p.x*5.)*.001);',
      // the flame itself leans and dances
      ' float fw=glow(p,k0+vec2(0.,-.006),.016);s.x+=fw*(cn(2.,29.,1.5)-.5)*.006;s.y+=fw*(f0-.85)*.006;',
      ' float rip=flow(vec2(p.x*30.,p.y*80.),vec2(0.,.3),8.);s.x+=(gloss+tab*.5)*(rip-.5)*.003;',
      ' vec3 c=img(s);',
      ' float gs=max(gloss,tab*.6);if(gs>.01){vec3 sm=smear(s,.008+.004*rip);c=mix(c,max(c,sm),gs*.6);}',
      // candlelight breathing on the table, glass and chairs
      ' float g0=exp(-sdist(p,k0)*6.);',
      ' c*=1.+(f0-.88)*(g0*1.5+tab*g0*1.3)+(f1-.88)*exp(-sdist(p,k1)*14.)*.8+(f2-.88)*exp(-sdist(p,k2)*14.)*.8;',
      ' c+=vec3(1.,.6,.25)*(glow(p,k0,.012)*.45*f0+glow(p,k0,.05)*.12*f0+glow(p,k1,.006)*.4*f1+glow(p,k2,.006)*.4*f2+glow(p,k3,.005)*.35*f3+glow(p,k4,.04)*.06);',
      ' c+=vec3(1.,.55,.2)*tab*exp(-abs(p.x-k0.x)*28.)*smoothstep(.78,.86,p.y)*(f0-.8)*.35;',
      // smoke curling slowly upwards, visible where light cuts through it
      ' vec2 sp=p*vec2(3.5,5.);float w1=flow(sp*.7,vec2(.03,-.12),16.);float sm2=flow(sp+vec2(w1*1.6,w1),vec2(.02,-.2),16.);',
      ' float lit=.12+cone*1.3+glow(p,vec2(.88,.2),.18)*.7+glow(p,k4,.12)*.4;',
      ' c+=vec3(.78,.62,.46)*smk*smoothstep(.42,.85,sm2)*.17*lit*(1.-smoothstep(.4,.6,z));',
      ' c+=vec3(1.,.8,.55)*cone*.025*(.8+.2*sm2);',
      ' return c;}'
    ],
    outlands: [
      'vec3 world(vec2 p,vec2 u,float z,vec3 mL,vec3 mR){',
      ' float dune=mL.g,crest=mL.b,haze=mR.r,dust=mR.g;vec2 sun=vec2(.297,.522);vec2 s=p;',
      // heat shimmer over the horizon (far planes only)
      ' float hn=flow(vec2(p.x*40.,p.y*140.),vec2(0.,-2.),4.);s+=haze*vec2(.0016,.0024)*(hn-.5)*(1.-smoothstep(.3,.5,z));',
      ' float gu=.5+.5*cn(4.,2.,1.8);',
      // sand streaming off the crests in gusts
      ' float b1=flow(vec2(p.x*6.,p.y*95.),vec2(1.9,-1.),2.);float b2=flow(vec2(p.x*3.,p.y*40.),vec2(1.2,-.4),4.);',
      ' s.x-=crest*(b2-.5)*.004*gu;',
      ' vec3 c=img(s);',
      ' float rp=flow(vec2(p.x*12.,p.y*160.),vec2(.5,0.),8.);c*=1.+dune*(1.-crest)*(rp-.5)*.07;',
      ' c+=(c*.35+vec3(.25,.1,.04))*crest*(smoothstep(.5,.85,b1)*.55+smoothstep(.45,.8,b2)*.35)*(.4+.6*gu);',
      // dust hanging in the low sun
      ' float sd=sdist(p,sun);float dn=flow(p*vec2(2.5,6.),vec2(.1,-.02),16.);',
      ' c+=vec3(1.,.48,.22)*dust*smoothstep(.35,.85,dn)*(.05+.28*exp(-sd*3.))*(1.-smoothstep(.6,.85,z));',
      ' float pulse=.93+.07*sin(TH*2.);',
      ' c+=vec3(1.,.8,.55)*exp(-sd*sd/.003)*.35*pulse+vec3(1.,.45,.2)*exp(-sd*6.)*.22*pulse;',
      ' float ra=atan(p.y-sun.y,(p.x-sun.x)*A);c+=vec3(1.,.55,.3)*pow(n(vec2(ra*8.+1.4*cos(TH),1.4*sin(TH))),3.)*exp(-sd*5.)*(1.-smoothstep(.3,.5,z))*.08;',
      ' return c;}'
    ]
  };

  var MAIN = [
    'void main(){',
    ' TH=TAU*t/LOOP;',
    ' float sa=R.x/R.y;vec2 sc=sa<A?vec2(sa/A,1.):vec2(1.,A/sa);',
    ' float zm=1.08+C.w;vec2 c0=vec2(clamp(FX,sc.x*.5,1.-sc.x*.5),.5);',
    ' vec2 u=c0+(v-.5)*sc/zm;PX=sc.x/(zm*R.x);',
    ' float z;vec2 p=srch(u,z);',
    ' float hx=clamp(p.x,.002,.998)*.5;vec3 mL=texture2D(M,vec2(hx,p.y)).rgb;vec3 mR=texture2D(M,vec2(.5+hx,p.y)).rgb;',
    ' vec3 c=world(p,u,z,mL,mR);',
    // the arrival: far planes start out of focus and come in as the camera settles
    ' if(I>.001){float r=I*.007*(1.-z);vec3 b=(img(p+vec2(r,0.))+img(p-vec2(r,0.))+img(p+vec2(0.,r*A))+img(p-vec2(0.,r*A)))*.25;c=mix(c,b,smoothstep(0.,.3,I)*(1.-z));}',
    ' vec2 q=(v-.5)*vec2(1.1,1.);c*=1.-dot(q,q)*.6;',
    ' if(G>.5)c+=(h(floor(v*R)+fract(floor(t*24.)*.618)*97.)-.5)*.022;',
    ' gl_FragColor=vec4(clamp(c,0.,1.)*F,1.);',
    '}'
  ];

  function fragFor(id) { return HEAD + '\n' + WORLD[id].join('\n') + '\n' + MAIN.join('\n'); }

  function reduced() { try { return (window.motionReduced && window.motionReduced()) || matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } }

  /* background-position X% puts the image's X% on the box's X%, so to centre
     the view on painting UV fx under cover-fit: X = (fx - wf/2) / (1 - wf). */
  function stillPos(w, host) {
    var r = host.getBoundingClientRect(), sa = r.width && r.height ? r.width / r.height : 0.46, wf = Math.min(1, sa / (941 / 1672));
    var x = wf >= 0.999 ? 0.5 : Math.max(0, Math.min(1, (w.fx - wf / 2) / (1 - wf)));
    return (x * 100).toFixed(2) + '% 50%';
  }

  /* mount(host, id, {still, onReady, intro}) -> { stop(), setWorld(id), fps(), mode, world }
     Dev only: opts.at = fixed time in seconds (unwrapped), opts.grain = false,
     opts.par = [x, y] fixed pointer offset (-1..1). */
  function mount(host, id, opts) {
    opts = opts || {};
    var W = WORLDS[id] || WORLDS.city;
    host.classList.add('rxw');
    host.style.backgroundColor = W.bg;
    if (!host.style.position && getComputedStyle(host).position === 'static') host.style.position = 'relative';
    host.style.overflow = 'hidden';
    var still = document.createElement('div'); still.className = 'rxw-still';
    still.style.cssText = 'position:absolute;inset:0;background-size:cover;background-repeat:no-repeat;opacity:0;transition:opacity 1.2s ease;transform:scale(1.08);';
    function showStill() { still.style.backgroundPosition = stillPos(W, host); still.classList.add('on'); still.style.opacity = '1'; api.mode = 'still'; }
    function paintStill(w) { still.style.backgroundImage = 'url(' + BASE + w.file + ')'; still.style.backgroundPosition = stillPos(w, host); host.style.backgroundColor = w.bg; }
    paintStill(W);
    host.appendChild(still);
    var api = { stop: function () {}, setWorld: function (id2) { if (WORLDS[id2]) { W = WORLDS[id2]; api.world = W; paintStill(W); } }, fps: function () { return 0; }, world: W, mode: 'still' };
    if (reduced() || opts.still) { showStill(); return api; }

    var cv = document.createElement('canvas'); cv.className = 'rxw-gl';
    cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;';
    host.appendChild(cv);
    var gl = null;
    try { gl = cv.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: !!opts.keep, powerPreference: 'low-power' }); } catch (e) {}
    if (!gl) { cv.remove(); showStill(); return api; }

    var alive = true, raf = 0, ready = false, fade = 0, t0 = performance.now(), introT0 = 0, progs = {}, cur = null;
    var par = { x: 0, y: 0, tx: 0, ty: 0 }, fpsv = 0, last = 0;
    var buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    var texI = gl.createTexture(), texM = gl.createTexture(), aspect = 941 / 1672;

    function fail(why, e) {
      if (window.reportIssue && e) try { reportIssue('rx world ' + why, { e: String(e).slice(0, 300) }); } catch (x) {}
      alive = false; cancelAnimationFrame(raf); raf = 0; try { cv.remove(); } catch (x) {} showStill();
    }
    function sh(type, src) { var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s)); return s; }
    function program(wid) {
      if (progs[wid]) return progs[wid];
      var pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, fragFor(wid))); gl.linkProgram(pr);
      if (!gl.getProgramParameter(pr, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(pr));
      var o = { p: pr, a: gl.getAttribLocation(pr, 'p'), U: {} };
      ['T', 'M', 'R', 't', 'A', 'F', 'C', 'VP', 'FX', 'G', 'I'].forEach(function (k) { o.U[k] = gl.getUniformLocation(pr, k); });
      return (progs[wid] = o);
    }
    function upload(tex, img, unit) {
      gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
    }
    function load(w) {
      W = w; api.world = w; ready = false; fade = 0; paintStill(w);
      var wid = keyOf(w);
      try { cur = program(wid); } catch (e) { fail('shader failed', e); return; }
      var a = new Image(), b = new Image(), got = 0;
      a.decoding = 'async'; b.decoding = 'async';
      function done() {
        if (!alive || W !== w || ++got < 2) return;
        upload(texI, a, 0); upload(texM, b, 1);
        aspect = a.naturalWidth / a.naturalHeight; ready = true; api.mode = 'gl';
        if (!introT0) introT0 = performance.now();
        if (opts.onReady) try { opts.onReady(w); } catch (e) {}
      }
      a.onload = done; b.onload = done;
      a.onerror = b.onerror = function () { if (W === w) fail('image failed'); };
      a.src = BASE + w.file; b.src = BASE + wid + '-map.png?v=' + MAPV;
    }
    function keyOf(w) { for (var k in WORLDS) if (WORLDS[k] === w) return k; return 'city'; }
    function size() {
      var r = host.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 1.25);
      var w = Math.max(2, Math.round(r.width * dpr)), h = Math.max(2, Math.round(r.height * dpr));
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; gl.viewport(0, 0, w, h); }
    }
    function ease(x) { x = Math.max(0, Math.min(1, x)); return 1 - Math.pow(1 - x, 3); }
    function frame(now) {
      raf = 0; if (!alive) return;
      if (document.hidden) return;   // visibilitychange restarts it
      if (last) { var dt = now - last; if (dt > 0 && dt < 1000) fpsv = fpsv ? fpsv * 0.92 + (1000 / dt) * 0.08 : 1000 / dt; }
      last = now;
      size();
      if (ready && cur) {
        var key = keyOf(W), cam = CAM[key];
        var ts = opts.at != null ? +opts.at : ((now - t0) / 1000) % LOOP;
        var c = cam.f(TAU * ts / LOOP);
        // intro: start tighter, lower and soft in depth, settle onto the loop
        var I = 0;
        if (opts.intro) { var it = opts.at != null ? +opts.at : (now - introT0) / 1000; I = 1 - ease(it / 3.5); }
        if (opts.par) { par.x = opts.par[0]; par.y = opts.par[1]; } else { par.x += (par.tx - par.x) * 0.05; par.y += (par.ty - par.y) * 0.05; }
        fade = opts.at != null ? 1 : Math.min(1, fade + 0.03);
        gl.useProgram(cur.p);
        gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.enableVertexAttribArray(cur.a); gl.vertexAttribPointer(cur.a, 2, gl.FLOAT, false, 0, 0);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texI); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texM);
        var U = cur.U;
        gl.uniform1i(U.T, 0); gl.uniform1i(U.M, 1);
        gl.uniform2f(U.R, cv.width, cv.height); gl.uniform1f(U.t, ts); gl.uniform1f(U.A, aspect);
        gl.uniform1f(U.F, fade * (2 - fade) * (1 - 0.35 * I));
        gl.uniform4f(U.C, c[0] + par.x * 0.007, c[1] + par.y * 0.005 + 0.012 * I, c[2], c[3] + 0.1 * I);
        gl.uniform2f(U.VP, cam.vp[0], cam.vp[1]); gl.uniform1f(U.FX, W.fx);
        gl.uniform1f(U.G, opts.grain === false ? 0 : 1); gl.uniform1f(U.I, I);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      if (opts.at == null || !ready) raf = requestAnimationFrame(frame);
    }
    function vis() { if (!document.hidden && alive && !raf) { last = 0; raf = requestAnimationFrame(frame); } }
    var drag = null;
    function down(e) { var p = e.touches ? e.touches[0] : e; if (p) drag = { x: p.clientX, y: p.clientY, px: par.tx, py: par.ty }; }
    function move(e) {
      var p = e.touches ? e.touches[0] : e; if (!p) return;
      var r = host.getBoundingClientRect();
      if (drag) { par.tx = Math.max(-1, Math.min(1, drag.px + (p.clientX - drag.x) / r.width * 2.2)); par.ty = Math.max(-1, Math.min(1, drag.py + (p.clientY - drag.y) / r.height * 2.2)); }
      else if (e.pointerType === 'mouse') { par.tx = ((p.clientX - r.left) / r.width - 0.5) * 1.6; par.ty = ((p.clientY - r.top) / r.height - 0.5) * 1.2; }
    }
    function up() { drag = null; par.tx = 0; par.ty = 0; }
    function tilt(e) { if (e.gamma == null || drag) return; par.tx = Math.max(-1, Math.min(1, e.gamma / 25)); par.ty = Math.max(-1, Math.min(1, (e.beta - 45) / 30)); }
    function lost(e) { e.preventDefault(); fail('context lost'); }
    cv.addEventListener('webglcontextlost', lost);
    document.addEventListener('visibilitychange', vis);
    host.addEventListener('pointerdown', down, { passive: true });
    host.addEventListener('pointermove', move, { passive: true });
    window.addEventListener('pointerup', up, { passive: true });
    window.addEventListener('pointercancel', up, { passive: true });
    window.addEventListener('deviceorientation', tilt, { passive: true });
    load(W); if (alive) raf = requestAnimationFrame(frame);
    api.setWorld = function (id2) { if (WORLDS[id2] && WORLDS[id2] !== W) { if (alive) load(WORLDS[id2]); else { W = WORLDS[id2]; api.world = W; paintStill(W); } } };
    api.fps = function () { return Math.round(fpsv * 10) / 10; };
    api.stop = function () {
      alive = false; cancelAnimationFrame(raf); raf = 0;
      document.removeEventListener('visibilitychange', vis); window.removeEventListener('deviceorientation', tilt);
      host.removeEventListener('pointerdown', down); host.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
      cv.removeEventListener('webglcontextlost', lost);
      try { var ext = gl.getExtension('WEBGL_lose_context'); if (ext) ext.loseContext(); } catch (e) {}
    };
    return api;
  }

  window.RxWorld = { WORLDS: WORLDS, LOOP: LOOP, mount: mount, url: function (id) { return BASE + (WORLDS[id] || WORLDS.city).file; } };
})();
