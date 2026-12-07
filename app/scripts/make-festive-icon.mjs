/* Festive (Christmas 2026) app icon from the owner's approved "Festive Snowfall VINALL Icon.png" (1254px).
 * Pure crop + uniform scale, no pixel edits: the logo, hat, stars, gloss and bottom snow stay exactly as drawn.
 * The source draws its own rounded glass frame on black; iOS masks the corners itself, so the crop is the
 * largest square, centred on the frame, whose iOS-masked area stays MARGIN px inside the frame's bright rim
 * (rim measured below), so no second rounded border shows. 1024x1024 opaque RGB.
 *   cd app && node scripts/make-festive-icon.mjs "<source.png>" icons/festive-1024.png
 * After Christmas: app/icons/README.md (restore icons/original-1024.png). */
import sharp from 'sharp';
const [src, out] = process.argv.slice(2);
const { data, info } = await sharp(src).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const W = info.width, H = info.height;
if (W !== 1254 || H !== 1254) throw new Error(`expected the 1254px approved source, got ${W}x${H}`);
const lum = (x, y) => { const i = (y * W + x) * 3; return (data[i] + data[i + 1] + data[i + 2]) / 3; };
const edge = (f) => { for (let k = 0; k < 400; k++) { const [x, y] = f(k); if (lum(x, y) > 120) return k; } throw new Error('rim not found'); };
// Bright rim line on straight runs of the frame (rows/columns clear of the corners and the snow).
const X0 = Math.max(...[420, 520, 627].map(y => edge(k => [k, y])));
const X1 = Math.min(...[420, 520, 627].map(y => W - 1 - edge(k => [W - 1 - k, y])));
const Y0 = Math.max(...[450, 627, 800].map(x => edge(k => [x, k])));
const Y1 = Math.min(...[450, 627, 800].map(x => H - 1 - edge(k => [x, H - 1 - k])));
const R = 240, MARGIN = 30; // frame corner radius; clearance past the rim line, its inner shadow and corner sheen
const cx = (X0 + X1) / 2, cy = (Y0 + Y1) / 2, hx = (X1 - X0) / 2, hy = (Y1 - Y0) / 2;
const inside = (x, y) => { const qx = Math.abs(x - cx) - (hx - R), qy = Math.abs(y - cy) - (hy - R);
  return -(Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - R); };
const inMask = (u, v) => Math.abs(2 * u - 1) ** 5 + Math.abs(2 * v - 1) ** 5 <= 1; // iOS icon mask ~ superellipse n=5
let S = Math.floor(Math.min(X1 - X0, Y1 - Y0));
search: for (; S > 600; S -= 1) {
  const L = cx - S / 2, T = cy - S / 2;
  for (let i = 0; i <= 200; i++) for (let j = 0; j <= 200; j++)
    if (inMask(i / 200, j / 200) && inside(L + i / 200 * S, T + j / 200 * S) < MARGIN) continue search;
  break;
}
const L = Math.round(cx - S / 2), T = Math.round(cy - S / 2);
await sharp(src).removeAlpha().extract({ left: L, top: T, width: S, height: S })
  .resize(1024, 1024, { kernel: 'lanczos3' }).png({ compressionLevel: 9 }).toFile(out);
console.log(`frame ${X0}..${X1} x ${Y0}..${Y1}; crop ${L},${T} ${S}px -> ${out} 1024x1024 RGB`);
