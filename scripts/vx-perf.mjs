// Times VxScene draws (software GL: relative cost only, NOT phone fps).
//   node vx-perf.mjs [authJsOverride] [w=390] [h=844] [dpr=2]
import { chromium } from '@playwright/test';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const [ov = '', w = '390', h = '844', dpr = '2'] = process.argv.slice(2);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = 4200 + Math.floor(Math.random() * 500);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json', '.svg': 'image/svg+xml' };
const srv = http.createServer((req, res) => { const u = new URL(req.url, 'http://x'); const f = path.join(root, u.pathname === '/' ? 'index.html' : decodeURIComponent(u.pathname));
  if (!f.startsWith(root) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res); }).listen(port);
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const ctx = await browser.newContext({ viewport: { width: +w, height: +h }, deviceScaleFactor: +dpr, serviceWorkers: 'block' });
await ctx.route('**/*', r => { const u = new URL(r.request().url());
  if (u.hostname.endsWith('supabase.co')) return r.fulfill({ json: u.pathname.includes('/settings') ? { external: {} } : { user: null, session: null }, headers: { 'access-control-allow-origin': '*' } });
  if (u.hostname !== '127.0.0.1') return r.fulfill({ status: 200, body: '' });
  if (ov && u.pathname === '/assets/auth.js') return r.fulfill({ status: 200, contentType: 'text/javascript', body: fs.readFileSync(ov) });
  return r.continue(); });
const page = await ctx.newPage();
await page.addInitScript(() => { window.__vxManual = true; window.__vxKeep = true; });
await page.goto(`http://127.0.0.1:${port}/`);
await page.waitForFunction(() => window.VxScene && document.getElementById('vx-canvas'), null, { timeout: 15000 });
const r = await page.evaluate(() => { const c = document.getElementById('vx-canvas'), gl = c.getContext('webgl2'); const px = new Uint8Array(4);
  window.VxScene.step(5, 99); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const t0 = performance.now(); for (let i = 0; i < 12; i++) { window.VxScene.step(5 + i * .4, 99); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }
  return { ms: (performance.now() - t0) / 12, w: c.width, h: c.height }; });
console.log(JSON.stringify(r));
await browser.close(); srv.close();
