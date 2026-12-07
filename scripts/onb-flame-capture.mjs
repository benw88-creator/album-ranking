// Renders OnbFlame frames deterministically (software WebGL: checks LOOK, never speed).
//   node onb-flame-capture.mjs [outDir=../.vx/onb/flame] [w=393] [h=852] [dpr=2]
import { chromium } from '@playwright/test';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const [outDir = '../.vx/onb/flame', w = '393', h = '852', dpr = '2'] = process.argv.slice(2);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const out = path.resolve(here, outDir);
fs.mkdirSync(out, { recursive: true });
const port = 4300 + Math.floor(Math.random() * 500);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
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
const ctx = await browser.newContext({ viewport: { width: +w, height: +h }, deviceScaleFactor: +dpr, serviceWorkers: 'block' });
const page = await ctx.newPage();
page.on('console', m => { if (/error|warn|OnbFlame/i.test(m.text())) console.log('[page]', m.text().slice(0, 600)); });
page.on('pageerror', e => console.log('[pageerror]', e.message.slice(0, 300)));
await page.goto(`http://127.0.0.1:${port}/.vx/onb/flame/harness.html`);
await page.waitForFunction(() => window.S && window.S.ok, null, { timeout: 15000 });

const shots = process.env.ONLY ? JSON.parse(process.env.ONLY) : [
  ['flame-0.0', 2.1, 0], ['flame-0.0b', 5.6, 0], ['flame-0.25', 2.1, .25], ['flame-0.5', 2.1, .5], ['flame-0.5b', 4.4, .5],
  ['flame-0.75', 2.1, .75], ['flame-1.0', 2.1, 1], ['flame-1.0b', 4.7, 1], ['flame-burst', 3.0, 1.2, .35]
];
for (const [name, t, l, b] of shots) {
  await page.evaluate(([t, l, b]) => window.S.renderAt(t, l, b), [t, l, b ?? null]);
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(out, name + '.png') });
  console.log('wrote', name);
}
await browser.close(); srv.close();
