// Parameter sweep for the flame: each variant is replayed from cold (settled flame at level 1, N seconds in),
// photographed twice (two instants) and tiled side by side.
//   SWEEP='[{"buoy":100},{"buoy":150}]' node onb-flame-sweep.mjs ../.vx/sweep [--secs=4] [--level=1]
import { chromium } from '@playwright/test';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const flag = (k, d) => (args.find(a => a.startsWith('--' + k + '=')) || '').split('=')[1] || d;
const out = path.resolve(args.find(a => !a.startsWith('--')) || '../.vx/sweep');
const W = 393, H = 852, SECS = +flag('secs', 4), LEVEL = +flag('level', 1), GAP = +flag('gap', 1.3);
const variants = JSON.parse(process.env.SWEEP || '[{}]');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
fs.mkdirSync(out, { recursive: true });
const port = 4800 + Math.floor(Math.random() * 400);
const srv = http.createServer((req, res) => {
  const f = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!f.startsWith(root) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'Content-Type': f.endsWith('.html') ? 'text/html' : 'text/javascript', 'Cache-Control': 'no-store' });
  fs.createReadStream(f).pipe(res);
}).listen(port);
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl']
});
const page = await (await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, serviceWorkers: 'block' })).newPage();
page.on('pageerror', e => console.log('[pageerror]', e.message.slice(0, 300)));
page.on('console', m => { if (/OnbFlame|error/i.test(m.text())) console.log('[page]', m.text().slice(0, 400)); });
await page.goto(`http://127.0.0.1:${port}/scripts/onb-flame-harness.html?cy=${process.env.CY || .66}`);
await page.waitForFunction(() => window.S && window.S.ok, null, { timeout: 15000 });
const defaults = await page.evaluate(() => JSON.parse(JSON.stringify(window.S.K)));
const tiles = [];
for (let i = 0; i < variants.length; i++) {
  await page.evaluate(([d, v]) => { window.S.tune(Object.assign({}, d, v)); window.S.reset(); }, [defaults, variants[i]]);
  await page.evaluate(l => { window.S.settle(l); }, LEVEL);
  await page.evaluate(s => window.S.advance(s), SECS);
  for (let k = 0; k < 2; k++) {
    const f = path.join(out, `v${i}-${k}.png`); await page.screenshot({ path: f });
    tiles.push(f); if (k === 0) await page.evaluate(s => window.S.advance(s), GAP);
  }
  console.log('variant', i, JSON.stringify(variants[i]));
}
await browser.close(); srv.close();
const cw = Math.round(W * .62), ch = Math.round(H * .62), cols = Math.min(variants.length * 2, 8);
const comp = [];
for (let i = 0; i < tiles.length; i++) comp.push({ input: await sharp(tiles[i]).resize(cw, ch).toBuffer(), left: (i % cols) * (cw + 4) + (i % 2 ? 0 : 0), top: Math.floor(i / cols) * (ch + 4) });
await sharp({ create: { width: cols * (cw + 4), height: Math.ceil(tiles.length / cols) * (ch + 4), channels: 3, background: '#2a2a2a' } }).composite(comp).png().toFile(path.join(out, '_sweep.png'));
console.log('sheet', path.join(out, '_sweep.png'));
process.exit(0);
