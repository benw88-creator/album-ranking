// For You sleeve light: the GPU renderer draws what the 2D renderer draws.
// Run inside the feed (node fyfx-shots.mjs <out> evalfile, EVALFILE=this): one engine's live
// state (motes, ring, flash, release) through both, pixel-compared. Prints the diff stats and
// returns both frames as data URLs (fyfx-shots saves nothing itself: the caller may).
(async () => {
  const h = document.getElementById('fy-feed');
  const card = h.children[Math.round(h.scrollTop / h.clientHeight)];
  if (!card.classList.contains('is-playing')) card.querySelector('.fy-art').click();
  await new Promise(r => setTimeout(r, 3000));
  const e = FyFx._engines.find(x => x.card === card && x.gl && x.geo);
  if (!e) return { error: 'no GPU engine on the playing card' };
  const S = e.cv.width, out = [];
  const grab = src => { const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'); g.drawImage(src, 0, 0); return g.getImageData(0, 0, S, S).data; };
  for (const [name, ra, fl, flash, rel, ru] of [['steady', 1, false, 0, false, 0], ['flash', .9, true, .8, false, 0], ['release', 1, true, .5, true, .25]]) {
    // freeze the engine's state for this frame: the light's own loop must not move it between the two draws
    const n0 = e.n, p0 = e.p.slice(), fl0 = e.flash;
    e.flash = flash;
    const c2 = document.createElement('canvas'); c2.width = c2.height = S;
    const e2 = Object.assign({}, e, { gl: null, cv: c2, ctx: c2.getContext('2d'), ring: null, rc: null });
    FyFx._paint.bake(e2);
    FyFx._paint.d2(e2, ra, fl, rel, ru);
    const a = grab(c2);
    FyFx._paint.gl(e, ra > .002 ? ra : 0, fl ? Math.min(1, Math.max(0, flash * .55)) : 0, rel, ru);
    const b = grab(e.cv);
    let sum = 0, max = 0, over8 = 0, over24 = 0, lit = 0, aMax = 0, aOver8 = 0;
    for (let i = 0; i < a.length; i += 4) {
      const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])); const da = Math.abs(a[i + 3] - b[i + 3]); if (da > aMax) aMax = da; if (da > 8) aOver8++;
      if (a[i + 3] > 4 || b[i + 3] > 4) lit++;
      sum += d; if (d > max) max = d; if (d > 8) over8++; if (d > 24) over24++;
    }
    let ea = 0, eb = 0; for (let i = 0; i < a.length; i += 4) { ea += a[i] + a[i + 1] + a[i + 2]; eb += b[i] + b[i + 1] + b[i + 2]; }
    out.push({ name, motes: n0, litPx: lit, meanDiff: +(sum / (a.length / 4)).toFixed(3), maxDiff: max, over8pct: +(100 * over8 / Math.max(1, lit)).toFixed(2), over24pct: +(100 * over24 / Math.max(1, lit)).toFixed(2), energyRatio: +(eb / Math.max(1, ea)).toFixed(4), alphaMax: aMax, alphaOver8pct: +(100 * aOver8 / Math.max(1, lit)).toFixed(2),
      img2d: c2.toDataURL('image/png'), imgGL: (() => { const c = document.createElement('canvas'); c.width = c.height = S; c.getContext('2d').drawImage(e.cv, 0, 0); return c.toDataURL('image/png'); })() });
    e.n = n0; e.p.set(p0); e.flash = fl0;
    c2.width = c2.height = 0;
  }
  return out;
})()
