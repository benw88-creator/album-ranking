// node u2-sheet.mjs <out.png> <cols> <file1> <file2> ...  contact sheet of reference PNGs (local tooling)
import sharp from 'sharp';
const [out, cols, ...files] = process.argv.slice(2);
const w = 300, h = 650, g = 8, c = +cols, rows = Math.ceil(files.length / c);
const tiles = await Promise.all(files.map(async (f, i) => ({ input: await sharp(f).resize(w, h, { fit: 'contain', background: '#000' }).png().toBuffer(), left: (i % c) * (w + g), top: Math.floor(i / c) * (h + g) })));
await sharp({ create: { width: c * (w + g), height: rows * (h + g), channels: 3, background: '#222' } }).composite(tiles).png().toFile(out);
console.log('wrote', out);
