/* Festive (Christmas 2026) app icon from the owner's approved artwork.
 * The source has a baked glass rounded-square frame on a black canvas. iOS masks its own corners, so this
 * drops the frame, its outline and its inner sheen, keeps the artwork (logo, Santa hat, stars, snow), fills
 * the canvas and writes a 1024x1024 opaque RGB PNG.
 *   cd app && node scripts/make-festive-icon.mjs "<source.png>" icons/festive-1024.png
 * After Christmas: app/icons/README.md (restore icons/original-1024.png). */
import sharp from 'sharp';
const [src, out] = process.argv.slice(2);
const { data, info } = await sharp(src).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const W = info.width, H = info.height, C = 3;
if (W !== 1254 || H !== 1254) throw new Error(`expected the 1254px approved source, got ${W}x${H}`);
// Frame measured on the source: outer edge x 170..1079, y 154..1101, corner radius ~240.
const X0 = 170, X1 = 1079, Y0 = 154, Y1 = 1101, R = 240;
const cx = (X0 + X1) / 2, cy = (Y0 + Y1) / 2, hx = (X1 - X0) / 2, hy = (Y1 - Y0) / 2;
const inside = (x, y) => { // distance inside the frame (negative outside)
  const qx = Math.abs(x - cx) - (hx - R), qy = Math.abs(y - cy) - (hy - R);
  return -(Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - R);
};
const EDGE = 14;                       // outline + dark inner rim
const SNOW_Y = 840, BAND0 = 52, BAND1 = 82; // lower corners: replace below BAND0, feather to BAND1
const px = (b, x, y, k) => b[(y * W + x) * C + k];

// 1. Remove the glass sheen (strong along the top, weaker on the sides; decay measured on the source).
const buf = Buffer.from(data);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const d = inside(x, y), i = (y * W + x) * C;
  if (d < EDGE) { buf[i] = buf[i + 1] = buf[i + 2] = 0; continue; }
  const s = y > 1000 ? 0 : y < Y0 + R ? 380 * Math.exp(-(d - EDGE) / 19) : 150 * Math.exp(-(d - EDGE) / 13);
  for (let k = 0; k < 3; k++) buf[i + k] = Math.max(0, Math.round(data[i + k] - s));
}

// 2. Lower corners sit in the snow bank under the frame's curve and inner shadow. Fill them from the same
//    rows further in, at the horizontal shift whose snow best matches the clean band, feathered across.
const clean = Buffer.from(buf);
for (const side of [-1, 1]) {
  let best = 0, bestErr = Infinity;
  for (let sh = 220; sh <= 330; sh += 2) {
    let err = 0, n = 0;
    for (let y = SNOW_Y; y < 1090; y += 2) for (let x = side < 0 ? 180 : 700; x < (side < 0 ? 560 : 1075); x += 2) {
      const d = inside(x, y); if (d < BAND0 || d > BAND1) continue;
      const sx = x - side * sh; if (inside(sx, y) < BAND1 + 10) { err += 1e5; continue; }
      for (let k = 0; k < 3; k++) err += (px(clean, x, y, k) - px(clean, sx, y, k)) ** 2;
      n++;
    }
    if (n && err / n < bestErr) { bestErr = err / n; best = sh; }
  }
  console.log(`${side < 0 ? 'left' : 'right'} corner: shift ${best}px`);
  for (let y = SNOW_Y; y < H; y++) for (let x = 0; x < W; x++) {
    if ((x < cx) !== (side < 0)) continue;
    const d = inside(x, y); if (d >= BAND1) continue;
    const sx = x - side * best; if (sx < 0 || sx >= W) continue;
    const w = d <= BAND0 ? 1 : 1 - (d - BAND0) / (BAND1 - BAND0), i = (y * W + x) * C;
    for (let k = 0; k < 3; k++) buf[i + k] = Math.round(w * px(clean, sx, y, k) + (1 - w) * px(clean, x, y, k));
  }
}

// 3. Square crop of the artwork, centred on the frame, bottom just above the frame's lower rim.
const S = 864, L = Math.round(cx - S / 2), T = 1080 - S;
await sharp(buf, { raw: { width: W, height: H, channels: 3 } })
  .extract({ left: L, top: T, width: S, height: S })
  .resize(1024, 1024, { kernel: 'lanczos3' })
  .png({ compressionLevel: 9 }).toFile(out);
console.log(`festive icon: crop ${L},${T} ${S}px -> ${out} 1024x1024 RGB`);
