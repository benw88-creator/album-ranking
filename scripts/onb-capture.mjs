// Renders an onboarding v3 screen at real phone size, signed in (mocked backend).
//   node onb-capture.mjs out.png [step=name] [w=393] [h=852] [dpr=3]
// env: TYPE="Ben"  KB=336 (simulated keyboard px)  WAIT=1600  REDUCE=1
import { chromium } from '@playwright/test';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setup } from './tests/ios-setup.mjs';

const [out = 'onb.png', step = 'name', w = '393', h = '852', dpr = '3'] = process.argv.slice(2);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = 4700 + Math.floor(Math.random() * 400);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const srv = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  const f = path.join(root, u.pathname === '/' ? 'index.html' : decodeURIComponent(u.pathname));
  if (!f.startsWith(root) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(f).pipe(res);
}).listen(port);

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' });
const ctx = await browser.newContext({ viewport: { width: +w, height: +h }, deviceScaleFactor: +dpr, serviceWorkers: 'block', hasTouch: true, isMobile: true,
  reducedMotion: process.env.REDUCE ? 'reduce' : 'no-preference' });
await ctx.route('**/*', r => {
  const u = new URL(r.request().url());
  if (u.hostname === '127.0.0.1') return r.continue();
  return r.fallback();
});
const page = await ctx.newPage();
await setup(page);
page.on('pageerror', e => console.log('[pageerror]', e.message.slice(0, 300)));
page.on('console', m => { if (m.type() === 'error') console.log('[console]', m.text().slice(0, 200)); });
await page.goto(`http://127.0.0.1:${port}/?onb=2`);
await page.waitForFunction(() => window.Onb2, null, { timeout: 15000 });
await page.waitForTimeout(800);
await page.evaluate(s => Onb2._preview(s), step);
if (process.env.KB) await page.evaluate(k => { document.documentElement.style.setProperty('--kb', k + 'px'); document.body.classList.add('kb-up'); const d = document.createElement('div'); d.style.cssText = 'position:fixed;left:0;right:0;bottom:0;height:' + k + 'px;z-index:999;background:#1c1c1e;color:#6c6c70;font:500 13px system-ui;display:grid;place-items:center;border-radius:12px 12px 0 0'; d.textContent = 'iOS keyboard (placeholder, height only)'; document.body.appendChild(d); }, process.env.KB);
if (process.env.TYPE) { await page.locator('#onb2-name').fill(process.env.TYPE); }
await page.waitForTimeout(+(process.env.WAIT || 1800));
await page.screenshot({ path: out });
console.log('wrote', out, await page.evaluate(() => ({ h1: document.querySelector('.onb2-h')?.getBoundingClientRect().toJSON(), btn: document.querySelector('.onb2-btn')?.getBoundingClientRect().toJSON(), font: getComputedStyle(document.querySelector('.onb2-h')).fontFamily.slice(0, 40), loaded: document.fonts.check('500 40px Newsreader') })));
await browser.close(); srv.close();
