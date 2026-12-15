// Dev aid: paint a UV grid over each painting so masks can be authored by eye.
// node scripts/rx-worlds/grid.mjs <outDir> [world] [x0 y0 x1 y1]  (optional UV crop, zoomed)
import sharp from 'sharp';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const out = process.argv[2]; const only = process.argv[3];
const crop = process.argv.slice(4).map(Number);
const ids = only ? [only] : ['city', 'wild', 'summit', 'lounge', 'outlands'];
for (const id of ids) {
  const src = path.join(root, 'assets/rx/worlds', id + '.jpg');
  let [x0, y0, x1, y1] = crop.length === 4 ? crop : [0, 0, 1, 1];
  const W = 941, H = 1672;
  const ex = { left: Math.round(x0 * W), top: Math.round(y0 * H), width: Math.round((x1 - x0) * W), height: Math.round((y1 - y0) * H) };
  const scale = Math.min(1000 / ex.height, 1);
  const ow = Math.round(ex.width * scale * (crop.length === 4 ? 1.6 : 1)), oh = Math.round(ex.height * scale * (crop.length === 4 ? 1.6 : 1));
  const img = await sharp(src).extract(ex).resize(ow, oh).toBuffer();
  const step = crop.length === 4 ? 0.02 : 0.05;
  let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${ow}" height="${oh}">`;
  for (let u = Math.ceil(x0 / step) * step; u <= x1 + 1e-6; u += step) {
    const X = (u - x0) / (x1 - x0) * ow, major = Math.abs(u * 10 - Math.round(u * 10)) < 1e-4;
    s += `<line x1="${X}" y1="0" x2="${X}" y2="${oh}" stroke="${major ? '#0ff' : '#0ff8'}" stroke-width="${major ? 1.2 : .5}"/>`;
    s += `<text x="${X + 2}" y="12" font-size="11" fill="#ff0" font-family="Arial">${u.toFixed(2)}</text>`;
  }
  for (let v = Math.ceil(y0 / step) * step; v <= y1 + 1e-6; v += step) {
    const Y = (v - y0) / (y1 - y0) * oh, major = Math.abs(v * 10 - Math.round(v * 10)) < 1e-4;
    s += `<line x1="0" y1="${Y}" x2="${ow}" y2="${Y}" stroke="${major ? '#0ff' : '#0ff8'}" stroke-width="${major ? 1.2 : .5}"/>`;
    s += `<text x="2" y="${Y - 2}" font-size="11" fill="#ff0" font-family="Arial">${v.toFixed(2)}</text>`;
  }
  s += '</svg>';
  await sharp(img).composite([{ input: Buffer.from(s) }]).jpeg({ quality: 80 }).toFile(path.join(out, id + (crop.length === 4 ? '-zoom' : '') + '.jpg'));
}
