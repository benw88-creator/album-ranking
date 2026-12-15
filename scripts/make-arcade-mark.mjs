// The Arcade tile's screen picture (assets/ui2.js PIXV): the VINALL mark in pixels, from
// the official artwork's own geometry, measured in assets/icons/vinall-official.png (1254 px):
// the V's outer and inner edges and flat tops, and the record's rim, grooves, label ring and
// spindle, each drawn one pixel wide on a grid of 18 px cells (56 x 44), the record showing
// above the arms and inside the inner triangle as in the artwork.
//   node scripts/make-arcade-mark.mjs   -> prints the viewBox size and the path for PIXV
function mark(s = 19.6, opt = {}) {
  const C = [625.5, 559.5];
  const TOP = 369;                                     // the arms' flat tops
  const LO = [137, TOP], RO = [1114, TOP];             // outer corners
  const LI = [334, TOP], RI = [921, TOP];              // inner corners
  const OT = [614, 1021], IT = [623, 786];             // outer and inner tips
  const RINGS = opt.rings || [318.5, 280, 240, 200.5, 162, 126.5, 98];
  const SEG = [[LO, RI.map((v, i) => i ? v : LI[0])], [RI, RO], [LO, OT], [RO, OT], [LI, IT], [RI, IT]];
  const x0 = C[0] - Math.ceil((C[0] - 120) / s + .5) * s + s / 2 - s / 2, y0 = C[1] - Math.ceil((C[1] - 228) / s + .5) * s;
  const cols = Math.ceil((1130 - x0) / s), rows = Math.ceil((1030 - y0) / s);
  const on = [];
  const segDist = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy); let t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (L * L); t = Math.max(0, Math.min(1, t)); return [Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy), Math.max(Math.abs(dx), Math.abs(dy)) / L]; };
  const side = (p, a, b) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
  const inInner = p => side(p, LI, IT) < 0 && side(p, IT, RI) < 0 && p[1] > TOP;   // inside the inner triangle
  const k = opt.k ?? .5, m = opt.margin ?? .9;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const p = [x0 + (c + .5) * s, y0 + (r + .5) * s];
    let hit = false;
    for (const [a, b] of [[LO, LI], [RI, RO], [LO, OT], [RO, OT], [LI, IT], [RI, IT]]) { const [d, f] = segDist(p, a, b); if (d < s * k * f + .01) hit = true; }
    if (!hit) {
      // the record shows above the arms' tops and inside the inner triangle, a pixel clear of its edges
      const dIn = Math.min(segDist(p, LI, IT)[0], segDist(p, RI, IT)[0]);
      const vis = (p[1] < TOP - s * m) || (inInner(p) && dIn > s * m) ;
      if (vis) {
        const v = [p[0] - C[0], p[1] - C[1]], R = Math.hypot(...v), f = Math.max(Math.abs(v[0]), Math.abs(v[1])) / (R || 1);
        if (R < (opt.dot ?? 30)) hit = true;
        for (const rr of RINGS) if (Math.abs(R - rr) < s * k * f + .01) hit = true;
      }
    }
    if (hit) on.push([c, r]);
  }
  // trim to the drawn pixels
  const minC = Math.min(...on.map(p => p[0])), minR = Math.min(...on.map(p => p[1]));
  const pts = on.map(([c, r]) => [c - minC, r - minR]);
  return { cols: Math.max(...pts.map(p => p[0])) + 1, rows: Math.max(...pts.map(p => p[1])) + 1, on: pts };
}
const g = mark(18, { k: .5, margin: .9 }), rows = {};
g.on.forEach(([c, r]) => (rows[r] = rows[r] || []).push(c));
let d = '';
for (const r of Object.keys(rows).map(Number).sort((a, b) => a - b)) {
  const cs = rows[r].sort((a, b) => a - b);
  for (let i = 0; i < cs.length;) { let j = i; while (cs[j + 1] === cs[j] + 1) j++; d += 'M' + cs[i] + ' ' + r + 'h' + (j - i + 1) + 'v1h-' + (j - i + 1) + 'z'; i = j + 1; }
}
console.log(g.cols + ' x ' + g.rows + '\n' + d);
