// node u2-compare.mjs <reference.png> <actual.png> <out.png>  — side by side, both scaled to the same height
import sharp from 'sharp';
const [a, b, out] = process.argv.slice(2);
const H = 1704;
const A = await sharp(a).resize({ height: H }).png().toBuffer({ resolveWithObject: true });
const B = await sharp(b).resize({ height: H }).png().toBuffer({ resolveWithObject: true });
await sharp({ create: { width: A.info.width + B.info.width + 24, height: H, channels: 3, background: '#333' } })
  .composite([{ input: A.data, left: 0, top: 0 }, { input: B.data, left: A.info.width + 24, top: 0 }]).png().toFile(out);
console.log('wrote', out);
