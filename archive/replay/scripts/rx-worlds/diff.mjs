// node rx-worlds/diff.mjs a.png b.png -> mean / max abs channel difference
import sharp from 'sharp';
const [a, b] = await Promise.all(process.argv.slice(2, 4).map((f) => sharp(f).removeAlpha().raw().toBuffer()));
let s = 0, m = 0, big = 0; for (let i = 0; i < a.length; i++) { const d = Math.abs(a[i] - b[i]); s += d; if (d > m) m = d; if (d > 8) big++; }
console.log(process.argv[2].split('/').pop(), 'vs', process.argv[3].split('/').pop(), 'mean', (s / a.length).toFixed(3), 'max', m, '>8:', big);
