// Contact sheets from the captured frames. Every sheet is built from real screenshots of the running flow.
//   node onb-sheets.mjs <dir> [sheet=all|overview|ring|flame|finale|ignite]   writes <dir>/sheets/*.png
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';

const dir = path.resolve(process.argv[2] || '../.vx/onb');
const only = process.argv[3] || 'all';
const out = path.join(dir, 'sheets'); fs.mkdirSync(out, { recursive: true });
const has = f => fs.existsSync(path.join(dir, f));
const pick = prefixes => prefixes.flatMap(p => fs.readdirSync(dir).filter(f => f.startsWith(p) && f.endsWith('.png')).sort());

async function sheet(name, files, { cols = 6, scale = .34, label = true, bg = '#111' } = {}) {
  files = files.filter(has); if (!files.length) return;
  const first = await sharp(path.join(dir, files[0])).metadata();
  const cw = Math.round(first.width * scale), ch = Math.round(first.height * scale), pad = 10, cap = label ? 26 : 0;
  const rows = Math.ceil(files.length / cols), comp = [];
  for (let i = 0; i < files.length; i++) {
    const x = pad + (i % cols) * (cw + pad), y = pad + Math.floor(i / cols) * (ch + pad + cap);
    comp.push({ input: await sharp(path.join(dir, files[i])).resize(cw, ch).toBuffer(), left: x, top: y });
    if (label) {
      const t = files[i].replace(/\.png$/, '').replace(/^\d+[a-z]?-/, '').replace(/-/g, ' ');
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${cw}" height="${cap}"><text x="${cw / 2}" y="18" text-anchor="middle" font-family="Segoe UI, Arial" font-size="14" fill="#aaa">${t.replace(/&/g, '&amp;')}</text></svg>`;
      comp.push({ input: Buffer.from(svg), left: x, top: y + ch + 2 });
    }
  }
  const W = pad + cols * (cw + pad), H = pad + rows * (ch + pad + cap);
  await sharp({ create: { width: W, height: H, channels: 3, background: bg } }).composite(comp).png().toFile(path.join(out, name));
  console.log('sheet', name, files.length, 'frames');
}

if (only === 'all' || only === 'overview')
  await sheet('00-overview.png', ['01b-name-typed.png', '02b-age-selected.png', '03c-artists-three-selected.png', '04b-album-rated-87.png', '05a-ignite-ember.png',
    '05l-ignite-burning-continue.png', '06a-streak-7-days.png', '08c-finale-51.png', '08g-finale-100-ready.png'], { cols: 5, scale: .5, label: true });
if (only === 'all' || only === 'ring')
  await sheet('album-ring-rotation.png', ['04a-album-unrated.png', '04b-album-rated-87.png', '04c-ring-drag-a-15deg.png', '04d-ring-drag-b-45deg.png', '04e-ring-drag-c-75deg.png', '04f-ring-drag-d-95deg.png',
    '04g-ring-settled-second.png', '04h-second-rated-31.png', '04i-third-rated-64.png', '04j-back-to-first-rating-kept.png'], { cols: 5, scale: .42 });
if (only === 'all' || only === 'flame' || only === 'ignite')
  await sheet('flame-ignition-frames.png', pick(['05']), { cols: 7, scale: .3 });
if (only === 'all' || only === 'finale')
  await sheet('finale-stages.png', pick(['08']), { cols: 7, scale: .34 });
