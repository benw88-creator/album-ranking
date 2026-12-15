// VINALL Replay — Listening Worlds: bake per-world depth + effect maps.
//
//   cd scripts && node rx-worlds/bake.mjs [--debug <dir>]
//
// Output: assets/rx/worlds/<id>-map.png, RGB, 2 * 314 x 558 (a third of the
// 941 x 1672 painting). Left half RGB = (depth, A, B); right half RGB = (C, D, E).
// depth: 0 = far (sky), 1 = nearest. A..E are effect masks whose meaning is per
// world (see CH below; rx-world.js reads them with the same meaning).
// Every shape is authored in painting UV (0..1, y down), filled in order (later
// shapes cover earlier ones) and feathered by its own blur (in painting px).
// After a re-bake, bump MAPV in assets/rx/rx-world.js (the service worker caches).
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PW = 941, PH = 1672, MW = 314, MH = 558;
const dbg = process.argv.indexOf('--debug') > -1 ? process.argv[process.argv.indexOf('--debug') + 1] : null;

// ---- shape helpers (UV in, SVG out)
const P = (pts) => pts.map(([x, y]) => `${(x * PW).toFixed(1)},${(y * PH).toFixed(1)}`).join(' ');
const poly = (pts, v, blur = 2, g) => ({ k: 'poly', pts, v, blur, g });
const rect = (x0, y0, x1, y1, v, blur = 2, g) => poly([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], v, blur, g);
const ell = (cx, cy, rx, ry, v, blur = 2) => ({ k: 'ell', cx, cy, rx, ry, v, blur });
const line = (pts, w, v, blur = 8) => ({ k: 'line', pts, w, v, blur });
// key: only where the painting is darker than lo..hi (leaves against sky) does the shape apply
const keyed = (shape, lo, hi) => Object.assign(shape, { key: [lo, hi] });
// vertical / horizontal gradient fill: g = ['y', from, to, vFrom, vTo]
const gy = (a, b, va, vb) => ['y', a, b, va, vb];
const gx = (a, b, va, vb) => ['x', a, b, va, vb];

/* Channel meaning per world (A,B on the left half; C,D,E on the right):
   city     A road wet surface · B fog band · C neon emitters · D sky · E —
   wild     A waterfall · B river/rapids · C mist · D sun-beam volume · E foliage
   summit   A cloud sea · B sky clouds · C foreground rock · D far ridges · E —
   lounge   A marble table top · B smoke volume · C spotlight cones · D floor gloss · E foliage
   outlands A dune sand · B dune crests · C horizon heat band · D dusty air · E — */
const W = {
  city: {
    depth: [0, [
      rect(0, 0.28, 1, 0.645, 0.07, 30),
      poly([[0, 0.645], [1, 0.645], [1, 1], [0, 1]], 0, 1, gy(0.645, 1, 0.1, 1)),
      // left glass building, receding towards the vanishing point
      poly([[0, 0], [0.12, 0.04], [0.19, 0.26], [0.2, 0.45], [0.3, 0.55], [0.37, 0.6], [0.385, 0.655], [0.2, 0.71], [0, 0.78]], 0, 2, gx(0, 0.385, 0.78, 0.2)),
      // elevated highway deck + pillars
      poly([[1, 0.302], [0.9, 0.355], [0.8, 0.415], [0.7, 0.47], [0.62, 0.51], [0.55, 0.54], [0.48, 0.56], [0.475, 0.6], [0.55, 0.59], [0.65, 0.56], [0.8, 0.505], [0.9, 0.475], [1, 0.47]], 0, 2, gx(0.475, 1, 0.16, 0.56)),
      rect(0.815, 0.46, 0.9, 0.645, 0.47, 2), rect(0.6, 0.55, 0.65, 0.645, 0.26, 2),
      rect(0.9, 0.47, 1, 0.645, 0.42, 4),
      rect(0.222, 0.445, 0.25, 0.668, 0.34, 1.5), ell(0.34, 0.565, 0.065, 0.08, 0.27, 4), rect(0.155, 0.62, 0.17, 0.695, 0.5, 1),
      // tree, top left
      keyed(poly([[0, 0], [0.6, 0], [0.6, 0.03], [0.5, 0.07], [0.46, 0.12], [0.33, 0.13], [0.34, 0.22], [0.22, 0.23], [0.12, 0.3], [0.03, 0.34], [0, 0.345]], 0.95, 3), 0.075, 0.11)
    ]],
    A: [0, [poly([[0, 0.65], [1, 0.65], [1, 1], [0, 1]], 1, 3)]],
    B: [0, [rect(0.12, 0.3, 1, 0.64, 0.8, 40), ell(0.66, 0.36, 0.2, 0.08, 1, 30)]],
    C: [0, [rect(0, 0.29, 0.1, 0.66, 1, 6), rect(0.82, 0.395, 1, 0.47, 1, 5), rect(0.825, 0.47, 0.885, 0.62, 1, 5), ell(0.875, 0.158, 0.012, 0.007, 1, 3), ell(0.565, 0.635, 0.03, 0.008, 1, 3)]],
    D: [0, [rect(0, 0, 1, 0.42, 1, 30), poly([[0, 0], [0.6, 0], [0.46, 0.12], [0.3, 0.2], [0.1, 0.32], [0, 0.34]], 0, 10)]],
    E: [0, []]
  },
  wild: {
    depth: [0.04, [
      poly([[0.05, 0.6], [0.1, 0.2], [0.55, 0.15], [0.6, 0.62]], 0, 30, gy(0.15, 0.62, 0.08, 0.2)),
      poly([[0.52, 0.64], [0.53, 0.35], [0.58, 0.2], [0.66, 0.12], [0.8, 0.08], [1, 0.1], [1, 0.7], [0.58, 0.7]], 0.3, 8),
      poly([[0.885, 0.26], [0.82, 0.33], [0.78, 0.4], [0.75, 0.47], [0.73, 0.55], [0.72, 0.62], [0.72, 0.67], [0.88, 0.67], [0.9, 0.56], [0.94, 0.45], [0.96, 0.33], [0.99, 0.24]], 0.33, 6),
      rect(0, 0.33, 0.2, 0.57, 0.45, 10), poly([[0.85, 0.55], [0.95, 0.52], [1, 0.53], [1, 0.68], [0.86, 0.68]], 0.5, 4),
      poly([[0, 0.68], [1, 0.68], [1, 1], [0, 1]], 0, 2, gy(0.68, 1, 0.38, 0.88)),
      poly([[0.03, 0.72], [0.1, 0.68], [0.25, 0.67], [0.38, 0.69], [0.47, 0.72], [0.5, 0.785], [0.3, 0.795], [0.05, 0.79]], 0.56, 2),
      poly([[0.72, 0.8], [0.75, 0.75], [0.85, 0.71], [0.95, 0.69], [1, 0.68], [1, 0.88], [0.9, 0.875], [0.74, 0.865]], 0.63, 2),
      ell(0.62, 0.716, 0.06, 0.018, 0.48, 2), ell(0.43, 0.825, 0.1, 0.028, 0.68, 2), ell(0.6, 0.835, 0.06, 0.022, 0.7, 2),
      ell(0.72, 0.895, 0.17, 0.045, 0.79, 2), ell(0.38, 0.94, 0.1, 0.03, 0.84, 2),
      // canopy + vines (near, top)
      keyed(poly([[0, 0], [1, 0], [1, 0.13], [0.9, 0.15], [0.8, 0.1], [0.7, 0.07], [0.6, 0.1], [0.5, 0.07], [0.42, 0.12], [0.36, 0.2], [0.25, 0.2], [0.2, 0.15], [0.1, 0.2], [0.05, 0.35], [0, 0.36]], 0.88, 3), 0.55, 0.75),
      // foreground leaves
      poly([[0, 0.57], [0.12, 0.58], [0.2, 0.63], [0.2, 0.7], [0.12, 0.73], [0, 0.73]], 0.95, 2),
      poly([[0, 0.78], [0.1, 0.8], [0.2, 0.83], [0.3, 0.86], [0.38, 0.9], [0.4, 1], [0, 1]], 1, 2),
      poly([[0.62, 1], [0.65, 0.93], [0.75, 0.87], [0.85, 0.88], [0.95, 0.9], [1, 0.92], [1, 1]], 0.96, 2)
    ]],
    A: [0, [poly([[0.885, 0.26], [0.82, 0.33], [0.78, 0.4], [0.75, 0.47], [0.73, 0.55], [0.72, 0.62], [0.72, 0.66], [0.88, 0.66], [0.9, 0.56], [0.94, 0.45], [0.96, 0.33], [0.99, 0.24]], 1, 6)]],
    B: [0, [poly([[0.22, 0.7], [0.95, 0.69], [1, 0.72], [1, 0.96], [0.2, 0.96], [0.22, 0.8]], 1, 8)]],
    C: [0, [ell(0.66, 0.64, 0.33, 0.085, 1, 35), ell(0.32, 0.47, 0.3, 0.14, 0.7, 45)]],
    D: [0, [poly([[0.5, 0.02], [0.72, 0.02], [0.62, 0.5], [0.06, 0.58], [0.04, 0.3]], 1, 45)]],
    E: [0, [poly([[0, 0], [1, 0], [1, 0.13], [0.9, 0.15], [0.8, 0.1], [0.7, 0.07], [0.6, 0.1], [0.5, 0.07], [0.42, 0.12], [0.36, 0.2], [0.25, 0.2], [0.2, 0.15], [0.1, 0.2], [0.05, 0.35], [0, 0.36]], 1, 4),
      poly([[0, 0.57], [0.12, 0.58], [0.2, 0.63], [0.2, 0.7], [0.12, 0.73], [0, 0.73]], 1, 3),
      poly([[0, 0.78], [0.1, 0.8], [0.2, 0.83], [0.3, 0.86], [0.38, 0.9], [0.4, 1], [0, 1]], 1, 3),
      poly([[0.62, 1], [0.65, 0.93], [0.75, 0.87], [0.85, 0.88], [0.95, 0.9], [1, 0.92], [1, 1]], 1, 3)]]
  },
  summit: {
    depth: [0, [
      poly([[0, 0.48], [1, 0.48], [1, 1], [0, 1]], 0, 12, gy(0.48, 1, 0.16, 0.78)),
      poly([[0, 0.455], [0.12, 0.45], [0.2, 0.44], [0.24, 0.433], [0.3, 0.445], [0.4, 0.46], [0.5, 0.475], [0.6, 0.48], [0.8, 0.481], [1, 0.485], [1, 0.5], [0.5, 0.52], [0, 0.52]], 0.12, 2),
      poly([[0, 0.5], [0.15, 0.49], [0.3, 0.475], [0.45, 0.51], [0.6, 0.54], [0.75, 0.56], [0.6, 0.575], [0, 0.575]], 0.2, 2),
      poly([[0, 0.555], [0.1, 0.568], [0.25, 0.573], [0.4, 0.575], [0.48, 0.6], [0.3, 0.61], [0, 0.615]], 0.27, 3),
      poly([[0, 0.7], [0.03, 0.705], [0.06, 0.725], [0.1, 0.74], [0.13, 0.76], [0.17, 0.79], [0.25, 0.795], [0.3, 0.8], [0.35, 0.83], [0.4, 0.855], [0.47, 0.87], [0.55, 0.9], [0.62, 0.93], [0.7, 0.96], [0.78, 0.99], [0.8, 1], [0, 1]], 0, 1.5, gy(0.7, 1, 0.84, 1))
    ]],
    A: [0, [rect(0, 0.575, 1, 1, 1, 18), poly([[0.42, 0.5], [1, 0.49], [1, 0.6], [0.42, 0.6]], 0.8, 14),
      poly([[0, 0.7], [0.03, 0.705], [0.06, 0.725], [0.1, 0.74], [0.13, 0.76], [0.17, 0.79], [0.25, 0.795], [0.3, 0.8], [0.35, 0.83], [0.4, 0.855], [0.47, 0.87], [0.55, 0.9], [0.62, 0.93], [0.7, 0.96], [0.78, 0.99], [0.8, 1], [0, 1]], 0, 2)]],
    B: [0, [rect(0, 0, 1, 0.43, 1, 20)]],
    C: [0, [poly([[0, 0.7], [0.03, 0.705], [0.06, 0.725], [0.1, 0.74], [0.13, 0.76], [0.17, 0.79], [0.25, 0.795], [0.3, 0.8], [0.35, 0.83], [0.4, 0.855], [0.47, 0.87], [0.55, 0.9], [0.62, 0.93], [0.7, 0.96], [0.78, 0.99], [0.8, 1], [0, 1]], 1, 2)]],
    D: [0, [rect(0, 0.43, 1, 0.6, 1, 10)]],
    E: [0, []]
  },
  lounge: {
    depth: [0.05, [
      rect(0.72, 0.3, 1, 0.56, 0.17, 8), rect(0.15, 0.3, 0.6, 0.55, 0.12, 8),
      poly([[0, 0.54], [1, 0.54], [1, 1], [0, 1]], 0, 3, gy(0.54, 0.86, 0.2, 0.66)),
      poly([[0.76, 0.15], [0.8, 0.13], [0.95, 0.1], [1, 0.1], [1, 0.235], [0.85, 0.24], [0.76, 0.215]], 0.5, 2), rect(0.9, 0, 0.935, 0.12, 0.5, 1),
      rect(0, 0.41, 0.165, 0.465, 0.3, 2), rect(0.06, 0.46, 0.09, 0.56, 0.3, 1),
      poly([[0.22, 0.55], [0.26, 0.525], [0.4, 0.515], [0.5, 0.53], [0.57, 0.55], [0.56, 0.66], [0.22, 0.66]], 0.36, 3),
      rect(0.7, 0.5, 1, 0.68, 0.33, 4),
      poly([[0, 0.565], [0.1, 0.565], [0.25, 0.595], [0.35, 0.62], [0.42, 0.66], [0.43, 0.72], [0.38, 0.77], [0, 0.8]], 0.7, 2),
      ell(0.33, 0.85, 0.43, 0.077, 0.84, 2), rect(0.05, 0.9, 0.25, 1, 0.84, 2),
      rect(0.08, 0.672, 0.25, 0.79, 0.86, 1.5), rect(0.29, 0.713, 0.43, 0.8, 0.87, 1.5),
      rect(0.9, 0.72, 1, 0.8, 0.8, 2),
      poly([[0.42, 1], [0.45, 0.93], [0.55, 0.88], [0.7, 0.84], [0.85, 0.81], [0.95, 0.8], [1, 0.8], [1, 1]], 1, 2),
      poly([[0, 0], [0.55, 0], [0.45, 0.12], [0.3, 0.2], [0.2, 0.28], [0.1, 0.35], [0, 0.36]], 0.9, 6),
      poly([[0, 0.6], [0.1, 0.63], [0.14, 0.7], [0.1, 0.74], [0, 0.73]], 0.93, 3)
    ]],
    A: [0, [ell(0.33, 0.855, 0.42, 0.07, 1, 4), rect(0.08, 0.672, 0.25, 0.79, 0, 2), rect(0.29, 0.713, 0.43, 0.8, 0, 2),
      poly([[0.42, 1], [0.45, 0.93], [0.55, 0.88], [0.7, 0.84], [0.85, 0.81], [0.95, 0.8], [1, 0.8], [1, 1]], 0, 2)]],
    B: [0, [rect(0.3, 0.0, 0.98, 0.56, 1, 45)]],
    C: [0, [poly([[0.345, 0.35], [0.355, 0.35], [0.43, 0.52], [0.26, 0.52]], 1, 10), poly([[0.445, 0.36], [0.455, 0.36], [0.56, 0.52], [0.38, 0.52]], 1, 10)]],
    D: [0, [poly([[0.42, 0.57], [1, 0.57], [1, 0.8], [0.55, 0.86], [0.42, 0.75]], 1, 14)]],
    E: [0, [poly([[0, 0], [0.55, 0], [0.45, 0.12], [0.3, 0.2], [0.2, 0.28], [0.1, 0.35], [0, 0.36]], 1, 6), poly([[0, 0.6], [0.1, 0.63], [0.14, 0.7], [0.1, 0.74], [0, 0.73]], 1, 3)]]
  },
  outlands: {
    depth: [0, [
      rect(0, 0.535, 1, 0.61, 0.1, 6),
      poly([[0, 0.47], [0.04, 0.462], [0.07, 0.465], [0.09, 0.5], [0.095, 0.56], [0.12, 0.53], [0.14, 0.525], [0.16, 0.535], [0.18, 0.58], [0.2, 0.6], [0, 0.62]], 0.25, 1.5),
      poly([[0, 0.6], [1, 0.6], [1, 1], [0, 1]], 0, 4, gy(0.59, 1, 0.2, 1)),
      poly([[0.575, 0.6], [0.58, 0.55], [0.6, 0.5], [0.61, 0.45], [0.63, 0.39], [0.65, 0.34], [0.68, 0.29], [0.71, 0.25], [0.76, 0.22], [0.8, 0.21], [0.85, 0.2], [0.89, 0.17], [0.92, 0.14], [0.95, 0.12], [0.98, 0.09], [1, 0.08], [1, 0.63], [0.58, 0.63]], 0.38, 1.5),
      poly([[0.715, 0.52], [0.73, 0.47], [0.76, 0.42], [0.8, 0.38], [0.86, 0.35], [0.92, 0.35], [0.96, 0.38], [0.975, 0.44], [0.975, 0.5], [0.96, 0.525]], 0.08, 1.5),
      poly([[0, 0.645], [0.06, 0.655], [0.12, 0.68], [0.17, 0.695], [0.25, 0.7], [0.3, 0.71], [0.31, 0.74], [0.32, 0.775], [0.38, 0.785], [0.43, 0.795], [0.43, 0.81], [0.35, 0.825], [0.2, 0.85], [0.1, 0.87], [0, 0.88]], 0.8, 1.5)
    ]],
    A: [0, [rect(0, 0.6, 1, 1, 1, 10), poly([[0, 0.645], [0.06, 0.655], [0.12, 0.68], [0.17, 0.695], [0.25, 0.7], [0.3, 0.71], [0.31, 0.74], [0.32, 0.775], [0.38, 0.785], [0.43, 0.795], [0.43, 0.81], [0.35, 0.825], [0.2, 0.85], [0.1, 0.87], [0, 0.88]], 0, 2)]],
    B: [0, [line([[0.0, 0.94], [0.1, 0.89], [0.2, 0.86], [0.35, 0.815], [0.5, 0.79], [0.7, 0.765], [1, 0.745]], 26, 1, 14),
      line([[0.3, 0.705], [0.5, 0.69], [0.7, 0.685], [1, 0.68]], 18, 0.8, 12),
      line([[0.35, 0.638], [0.6, 0.63], [1, 0.622]], 14, 0.7, 10)]],
    C: [0, [rect(0, 0.515, 1, 0.615, 1, 14)]],
    D: [0, [ell(0.3, 0.55, 0.55, 0.16, 1, 50), rect(0, 0.56, 1, 0.76, 0.6, 40)]],
    E: [0, []]
  }
};

function svgFor(base, shapes) {
  let defs = '', body = '', n = 0;
  for (const s of shapes) {
    const id = 'f' + n, gid = 'g' + n; n++;
    if (s.blur > 0.3) defs += `<filter id="${id}" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="${s.blur}"/></filter>`;
    let fill;
    if (s.g) {
      const [ax, a, b, va, vb] = s.g; const c = (v) => { const q = Math.round(v * 255); return `rgb(${q},${q},${q})`; };
      const xy = ax === 'y' ? `x1="0" y1="${a * PH}" x2="0" y2="${b * PH}"` : `x1="${a * PW}" y1="0" x2="${b * PW}" y2="0"`;
      defs += `<linearGradient id="${gid}" gradientUnits="userSpaceOnUse" ${xy}><stop offset="0" stop-color="${c(va)}"/><stop offset="1" stop-color="${c(vb)}"/></linearGradient>`;
      fill = `url(#${gid})`;
    } else { const q = Math.round(s.v * 255); fill = `rgb(${q},${q},${q})`; }
    const f = s.blur > 0.3 ? ` filter="url(#${id})"` : '';
    if (s.k === 'poly') body += `<polygon points="${P(s.pts)}" fill="${fill}"${f}/>`;
    else if (s.k === 'ell') body += `<ellipse cx="${s.cx * PW}" cy="${s.cy * PH}" rx="${s.rx * PW}" ry="${s.ry * PH}" fill="${fill}"${f}/>`;
    else if (s.k === 'line') body += `<polyline points="${P(s.pts)}" fill="none" stroke="${fill}" stroke-width="${s.w}" stroke-linecap="round" stroke-linejoin="round"${f}/>`;
  }
  const q = Math.round(base * 255);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${MW}" height="${MH}" viewBox="0 0 ${PW} ${PH}"><defs>${defs}</defs><rect width="${PW}" height="${PH}" fill="rgb(${q},${q},${q})"/>${body}</svg>`;
}

const lumCache = {};
async function lumOf(id) {
  if (!lumCache[id]) lumCache[id] = await sharp(path.join(root, 'assets/rx/worlds', id + '.jpg')).resize(MW, MH).greyscale().blur(0.6).raw().toBuffer();
  return lumCache[id];
}
const grey = async (svg) => (await sharp(Buffer.from(svg)).removeAlpha().greyscale().raw().toBuffer({ resolveWithObject: true })).data;
async function channel(id, [base, shapes]) {
  // runs of plain shapes go through one SVG; a keyed shape is blended in by hand
  let cur = await grey(svgFor(base, []));
  let run = [];
  const flush = async () => {
    if (!run.length) return;
    // render the run over the current buffer: draw it on black with its own coverage, then merge
    const val = await grey(svgFor(0, run));
    const cov = await grey(svgFor(0, run.map((s) => Object.assign({}, s, { v: 1, g: null }))));
    for (let i = 0; i < cur.length; i++) { const a = cov[i] / 255; cur[i] = Math.round(cur[i] * (1 - a) + (a > 0.004 ? val[i] / a : 0) * a); }
    run = [];
  };
  for (const s of shapes) {
    if (!s.key) { run.push(s); continue; }
    await flush();
    const L = await lumOf(id), [lo, hi] = s.key;
    const val = await grey(svgFor(0, [s])), cov = await grey(svgFor(0, [Object.assign({}, s, { v: 1, g: null })]));
    for (let i = 0; i < cur.length; i++) {
      const l = L[i] / 255, k = 1 - Math.min(1, Math.max(0, (l - lo) / (hi - lo)));
      const a = cov[i] / 255 * k; cur[i] = Math.round(cur[i] * (1 - a) + (cov[i] ? val[i] / (cov[i] / 255) : 0) * a);
    }
  }
  await flush();
  return cur; // MW*MH bytes
}

// near objects grow by one texel so parallax never drags their rim over the background
function dilate(d) {
  const o = Buffer.from(d);
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
    let m = d[y * MW + x];
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const X = Math.min(MW - 1, Math.max(0, x + i)), Y = Math.min(MH - 1, Math.max(0, y + j));
      m = Math.max(m, d[Y * MW + X]);
    }
    o[y * MW + x] = m;
  }
  return o;
}

for (const id of Object.keys(W)) {
  const w = W[id];
  const ch = {};
  for (const k of ['depth', 'A', 'B', 'C', 'D', 'E']) ch[k] = await channel(id, w[k]);
  ch.depth = dilate(ch.depth);
  const out = Buffer.alloc(MW * 2 * MH * 3);
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
    const s = y * MW + x, l = (y * MW * 2 + x) * 3, r = (y * MW * 2 + MW + x) * 3;
    out[l] = ch.depth[s]; out[l + 1] = ch.A[s]; out[l + 2] = ch.B[s];
    out[r] = ch.C[s]; out[r + 1] = ch.D[s]; out[r + 2] = ch.E[s];
  }
  const file = path.join(root, 'assets/rx/worlds', id + '-map.png');
  await sharp(out, { raw: { width: MW * 2, height: MH, channels: 3 } }).png({ compressionLevel: 9, palette: false }).toFile(file);
  console.log(id, fs.statSync(file).size, 'bytes');
  if (dbg) {
    // depth as a heat tint over the painting, and each mask as a cyan wash
    const pic = await sharp(path.join(root, 'assets/rx/worlds', id + '.jpg')).resize(MW, MH).removeAlpha().raw().toBuffer();
    const tiles = [];
    for (const k of ['depth', 'A', 'B', 'C', 'D', 'E']) {
      const t = Buffer.alloc(MW * MH * 3);
      for (let i = 0; i < MW * MH; i++) {
        const v = ch[k][i] / 255;
        if (k === 'depth') { t[i * 3] = pic[i * 3] * 0.35 + 255 * v * 0.65; t[i * 3 + 1] = pic[i * 3 + 1] * 0.35 + 90 * (1 - Math.abs(v - 0.5) * 2) * 0.65; t[i * 3 + 2] = pic[i * 3 + 2] * 0.35 + 255 * (1 - v) * 0.65; }
        else { t[i * 3] = pic[i * 3] * (1 - v * 0.6); t[i * 3 + 1] = pic[i * 3 + 1] * (1 - v * 0.6) + 255 * v * 0.6; t[i * 3 + 2] = pic[i * 3 + 2] * (1 - v * 0.6) + 255 * v * 0.6; }
      }
      tiles.push(await sharp(t, { raw: { width: MW, height: MH, channels: 3 } }).png().toBuffer());
    }
    await sharp({ create: { width: MW * 6, height: MH, channels: 3, background: '#000' } })
      .composite(tiles.map((input, i) => ({ input, left: i * MW, top: 0 }))).jpeg({ quality: 82 }).toFile(path.join(dbg, id + '-maps.jpg'));
  }
}
