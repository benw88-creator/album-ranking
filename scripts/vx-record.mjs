// Deterministic recording of the sign-in scene: steps VxScene through time and
// screenshots each frame (software GL cannot run it live), then ffmpeg joins them.
//   node vx-record.mjs outdir [seconds=16] [fps=8] [w=390] [h=844]
import { chromium } from '@playwright/test';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const [outDir = '../.vx/rec', secs = '16', fps = '8', w = '390', h = '844'] = process.argv.slice(2);
fs.mkdirSync(outDir, { recursive: true });
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = 4700 + Math.floor(Math.random() * 200);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json', '.svg': 'image/svg+xml' };
const srv = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  const f = path.join(root, u.pathname === '/' ? 'index.html' : decodeURIComponent(u.pathname));
  if (!f.startsWith(root) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
}).listen(port);
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
});
const ctx = await browser.newContext({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1, serviceWorkers: 'block' });
await ctx.route('**/*', r => {
  const u = new URL(r.request().url());
  if (u.hostname.endsWith('supabase.co')) return r.fulfill({ json: { external: {}, user: null, session: null }, headers: { 'access-control-allow-origin': '*' } });
  if (u.hostname !== '127.0.0.1') return r.fulfill({ status: 200, body: '' });
  return r.continue();
});
const page = await ctx.newPage();
await page.addInitScript(() => { window.__vxManual = true; });
await page.goto(`http://127.0.0.1:${port}/`);
await page.waitForFunction(() => window.VxScene);
await page.addStyleTag({ content: '.vx-mark svg,.vx-l,.vx-btn{animation:none!important}' });
const n = +secs * +fps;
for (let i = 0; i < n; i++) {
  const t = i / +fps;
  await page.evaluate(([t]) => window.VxScene.step(t, t), [t]);
  await page.screenshot({ path: path.join(outDir, 'f' + String(i).padStart(4, '0') + '.png') });
  if (i % 16 === 0) console.log('frame', i, '/', n);
}
await browser.close(); srv.close();
console.log('done');
