// Renders the sign-in scene deterministically and writes PNG frames.
//   node vx-capture.mjs out.png [t=6] [w=390] [h=844] [dpr=2] [extraQuery]
// Software WebGL here, so this checks LOOK, never speed.
import { chromium } from '@playwright/test';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const [out = 'vx.png', t = '6', w = '390', h = '844', dpr = '2', q = ''] = process.argv.slice(2);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = 4200 + Math.floor(Math.random() * 500);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json', '.svg': 'image/svg+xml' };
const srv = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  const f = path.join(root, u.pathname === '/' ? 'index.html' : decodeURIComponent(u.pathname));
  if (!f.startsWith(root) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(f).pipe(res);
}).listen(port);

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl']
});
const ctx = await browser.newContext({ viewport: { width: +w, height: +h }, deviceScaleFactor: +dpr, serviceWorkers: 'block' });
await ctx.route('**/*', r => {
  const u = new URL(r.request().url());
  if (u.hostname.endsWith('supabase.co')) return r.fulfill({ json: u.pathname.includes('/settings') ? { external: {} } : { user: null, session: null }, headers: { 'access-control-allow-origin': '*' } });
  if (u.hostname !== '127.0.0.1') return r.fulfill({ status: 200, body: '' });
  return r.continue();
});
const page = await ctx.newPage();
page.on('console', m => { if (/VxScene|error/i.test(m.text())) console.log('[page]', m.text().slice(0, 600)); });
page.on('pageerror', e => console.log('[pageerror]', e.message.slice(0, 300)));
await page.addInitScript(() => { window.__vxManual = true; window.__vxKeep = true; });
await page.goto(`http://127.0.0.1:${port}/?${q}`);
await page.waitForFunction(() => window.VxScene && document.getElementById('vx-canvas'), null, { timeout: 15000 });
const ok = await page.evaluate(([t]) => window.VxScene.step(+t, 99), [t]);
console.log('step', ok, 'error:', await page.evaluate(() => window.__vxError || null));
await page.waitForTimeout(+(process.env.WAIT||500));
if (process.env.CLICK) { for (const sel of process.env.CLICK.split(",")) { await page.locator(sel).click(); await page.waitForTimeout(1100); } }
if (process.env.POSTER) { const d = await page.evaluate(() => document.getElementById('vx-canvas').toDataURL('image/png')); fs.writeFileSync(process.env.POSTER, Buffer.from(d.split(',')[1], 'base64')); console.log('poster', process.env.POSTER); }
await page.screenshot({ path: out });
await browser.close(); srv.close();
