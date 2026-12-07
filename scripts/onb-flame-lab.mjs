// Flame look-check: replays the whole life of the flame on a fixed time step (software WebGL, so LOOK only,
// never speed) and writes numbered frames plus a contact sheet.
//   node onb-flame-lab.mjs [outDir] [--dpr=1] [--w=393] [--h=852]      TUNE='{"buoy":400}' to sweep a parameter
// Timeline: ember (2 s) > finger swipe 0 to 1 over 1.4 s > release/ignite > sustained 5 s.
import { chromium } from '@playwright/test';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const flag = (k, d) => (args.find(a => a.startsWith('--' + k + '=')) || '').split('=')[1] || d;
const out = path.resolve(args.find(a => !a.startsWith('--')) || '../.vx/flame-lab');
const W = +flag('w', 393), H = +flag('h', 852), DPR = +flag('dpr', 1), CY = flag('cy', '.66');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
fs.mkdirSync(out, { recursive: true });
for (const f of fs.readdirSync(out)) if (/^f\d+.*\.png$/.test(f)) fs.unlinkSync(path.join(out, f));
const port = 4300 + Math.floor(Math.random() * 500);
const types = { '.html': 'text/html', '.js': 'text/javascript' };
const srv = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  const f = path.join(root, decodeURIComponent(u.pathname));
  if (!f.startsWith(root) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(f).pipe(res);
}).listen(port);

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl']
});
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR, serviceWorkers: 'block' });
const page = await ctx.newPage();
page.on('console', m => { if (/error|warn|OnbFlame/i.test(m.text())) console.log('[page]', m.text().slice(0, 500)); });
page.on('pageerror', e => console.log('[pageerror]', e.message.slice(0, 300)));
await page.goto(`http://127.0.0.1:${port}/scripts/onb-flame-harness.html?cy=${CY}`);
await page.waitForFunction(() => window.S, null, { timeout: 15000 });
if (!(await page.evaluate(() => window.S.ok))) { console.log('NO WEBGL2 float targets: stub'); process.exit(1); }
if (process.env.TUNE) await page.evaluate(t => window.S.tune(JSON.parse(t)), process.env.TUNE);

let n = 0; const names = [];
async function snap(label) {
  const f = 'f' + String(n++).padStart(2, '0') + '-' + label + '.png';
  await page.screenshot({ path: path.join(out, f) }); names.push(f); console.log('wrote', f);
}
const adv = s => page.evaluate(s => window.S.advance(s), s);
await page.evaluate(() => window.S.reset());
await adv(1.0); await snap('ember-1.0s'); await adv(1.5); await snap('ember-2.5s');
// finger swipe: level follows 0 > 1 over 1.4 s, 30 Hz
const marks = [[.2, 'swipe-L.2'], [.4, 'swipe-L.4'], [.6, 'swipe-L.6'], [.85, 'swipe-L.85']];
let mi = 0;
for (let i = 1; i <= 42; i++) {
  const l = Math.min(1, i / 42 * 1.0);
  await page.evaluate(l => window.S.set(l), l); await adv(1 / 30);
  if (mi < marks.length && l >= marks[mi][0]) await snap(marks[mi++][1]);
}
await page.evaluate(() => window.S.ignite());
let t = 0;
for (const [at, label] of [[.06, 'ign+.06'], [.15, 'ign+.15'], [.3, 'ign+.3'], [.55, 'ign+.55'], [.9, 'ign+.9'], [1.5, 'ign+1.5'], [2.5, 'ign+2.5']]) {
  await adv(at - t); t = at; await snap(label);
}
for (const [at, label] of [[4, 'burn+4'], [5.1, 'burn+5.1'], [7, 'burn+7']]) { await adv(at - t); t = at; await snap(label); }
await page.evaluate(() => window.S.settle(.45)); await adv(3); await snap('settle-.45');
await browser.close(); srv.close();

// contact sheet
const cols = Math.min(6, names.length), cw = Math.round(W * DPR * 0.5), ch = Math.round(H * DPR * 0.5), rows = Math.ceil(names.length / cols);
const comp = [];
for (let i = 0; i < names.length; i++) {
  const buf = await sharp(path.join(out, names[i])).resize(cw, ch).toBuffer();
  comp.push({ input: buf, left: (i % cols) * (cw + 4), top: Math.floor(i / cols) * (ch + 4) });
}
await sharp({ create: { width: cols * (cw + 4), height: rows * (ch + 4), channels: 3, background: '#222' } }).composite(comp).png().toFile(path.join(out, '_sheet.png'));
console.log('sheet', path.join(out, '_sheet.png'));
process.exit(0);
