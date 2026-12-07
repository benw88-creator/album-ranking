import sharp from 'sharp';
const [out, ...ins] = process.argv.slice(2);
const bufs = await Promise.all(ins.map(f => sharp(f).resize({ height: 1200 }).toBuffer({ resolveWithObject: true })));
let x = 0; const comp = bufs.map(b => { const c = { input: b.data, left: x, top: 0 }; x += b.info.width + 8; return c; });
await sharp({ create: { width: x, height: 1200, channels: 3, background: '#222' } }).composite(comp).png().toFile(out);
