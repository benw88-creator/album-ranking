// side-by-side crops: node rx-worlds/pair.mjs out.jpg x y w h a.png b.png [c.png]
import sharp from 'sharp';
const [out, x, y, w, h, ...files] = process.argv.slice(2);
const ex = { left: +x, top: +y, width: +w, height: +h };
const tiles = await Promise.all(files.map((f) => sharp(f).extract(ex).resize(+w * 2, +h * 2, { kernel: 'nearest' }).toBuffer()));
await sharp({ create: { width: w * 2 * files.length + 8 * (files.length - 1), height: h * 2, channels: 3, background: '#f0f' } })
  .composite(tiles.map((input, i) => ({ input, left: i * (w * 2 + 8), top: 0 }))).jpeg({ quality: 85 }).toFile(out);
