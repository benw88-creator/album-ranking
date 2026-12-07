// Frame-stepped recordings of the real screens: the flame (ember > swipe > ignition > burn) and the album ring
// (a full turn). Software WebGL cannot run in real time, so the clock is ours; ffmpeg encodes the frames.
//   node onb-record.mjs <outDir> [flame|ring|all]     (needs ../.vx/final/.deezer-cache.json from onb-shots)
import { chromium } from '@playwright/test';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { setup } from './tests/ios-setup.mjs';

const OUT = path.resolve(process.argv[2] || '../.vx/rec'), WHICH = process.argv[3] || 'all';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
fs.mkdirSync(OUT, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const port = 5300 + Math.floor(Math.random() * 300);
http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x'); const f = path.join(root, u.pathname === '/' ? 'index.html' : decodeURIComponent(u.pathname));
  if (!f.startsWith(root) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); fs.createReadStream(f).pipe(res);
}).listen(port);
const cache = JSON.parse(fs.readFileSync(path.resolve(root, '.vx/final/.deezer-cache.json'), 'utf8'));
const chart = Object.values(cache).find(v => v.data && v.data[0] && v.data[0].picture_medium);
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
async function session() {
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, serviceWorkers: 'block', hasTouch: true, isMobile: true });
  const page = await ctx.newPage(); await setup(page);
  await page.addInitScript(() => { localStorage.setItem('vinall_rights', 'deezer'); localStorage.removeItem('crate_albums_v1'); window.__onbHold = true; });
  await ctx.route(/\/api\/catalogue/, async route => {
    const q = new URL(route.request().url()).searchParams, p = q.get('path');
    let body = null;
    if (p === 'chart-artists') body = { items: chart.data.map(a => ({ id: String(a.id), name: a.name, images: [{ url: a.picture_medium }] })) };
    if (p === 'artist-albums') { const j = cache['/artist/' + q.get('id') + '/albums?limit=50']; if (j) body = { items: (j.data || []).filter(a => a.record_type === 'album').map(a => ({ id: String(a.id), name: a.title, release_date: a.release_date, images: [{ url: a.cover_xl || a.cover_big }], artists: [] })) }; }
    return body ? route.fulfill({ json: body, headers: { 'access-control-allow-origin': '*' } }) : route.fulfill({ status: 404, body: '{}' });
  });
  await page.goto(`http://127.0.0.1:${port}/?onb=2`); await page.waitForFunction(() => window.Onb2 && window.Cloud, null, { timeout: 20000 }); await page.waitForTimeout(500);
  return { ctx, page };
}
const preview = (page, step, o) => page.evaluate(([s, o]) => { document.getElementById('onb2')?.classList.remove('open'); Onb2._preview(s, o); }, [step, o || {}]);
function encode(dir, name, fps) {
  const ff = process.env.FFMPEG || 'ffmpeg';
  execFileSync(ff, ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', path.join(dir, 'f%03d.jpg'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', path.join(OUT, name + '.mp4')]);
  execFileSync(ff, ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', path.join(dir, 'f%03d.jpg'), '-vf', 'scale=360:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96[p];[b][p]paletteuse', path.join(OUT, name + '.gif')]);
  console.log('wrote', name + '.mp4 / .gif');
}
if (WHICH === 'flame' || WHICH === 'all') {
  const { ctx, page } = await session(); const dir = path.join(OUT, '_flame'); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir);
  await preview(page, 'ignite'); await page.waitForFunction(() => { const f = Onb2._fx(); return f && f.ok; }, null, { timeout: 20000 });
  await page.evaluate(() => { const f = Onb2._fx(); f.pause(); f.reset(); f.base(.62, true); });
  let n = 0; const FPS = 15, snap = async () => page.screenshot({ path: path.join(dir, 'f' + String(n++).padStart(3, '0') + '.jpg'), type: 'jpeg', quality: 88 });
  const adv = s => page.evaluate(s => Onb2._fx().advance(s), s);
  const zb = await page.locator('#onb2-ign').boundingBox(), x = zb.x + zb.width / 2, y0 = zb.y + zb.height * .84;
  for (let i = 0; i < 12; i++) { await adv(1 / FPS); await snap(); }                          // the ember
  await page.mouse.move(x, y0); await page.mouse.down();
  for (let i = 1; i <= 24; i++) { await page.mouse.move(x, y0 - zb.height * .46 * (i / 26)); await adv(1 / FPS); await snap(); }   // the finger climbs
  await page.mouse.move(x, y0 - zb.height * .47); await page.mouse.up();                       // threshold: ignition
  for (let i = 0; i < 75; i++) { await adv(1 / FPS); await snap(); }
  await ctx.close(); encode(dir, 'flame-ember-swipe-ignition-burn', FPS);
}
if (WHICH === 'ring' || WHICH === 'all') {
  const { ctx, page } = await session(); const dir = path.join(OUT, '_ring'); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir);
  await preview(page, 'album', { picks: chart.data.slice(0, 5).map(a => ({ id: String(a.id), name: a.name, img: a.picture_medium })) });
  await page.waitForSelector('.onb2-card img', { timeout: 25000 });
  await page.waitForFunction(() => [...document.querySelectorAll('.onb2-card img')].every(i => i.complete && i.naturalWidth), null, { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(800);
  const trk = await page.locator('#onb2-trk').boundingBox(); await page.mouse.click(trk.x + trk.width * .87, trk.y + 22);
  let n = 0; const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  const turn = async (from, to, frames) => { for (let i = 0; i <= frames; i++) { await page.evaluate(d => window.__onbRing(null, d), from + (to - from) * ease(i / frames)); await page.waitForTimeout(40); await page.screenshot({ path: path.join(dir, 'f' + String(n++).padStart(3, '0') + '.jpg'), type: 'jpeg', quality: 88 }); } };
  await turn(0, 120, 22); await turn(120, 240, 22); await turn(240, 360, 22);
  await ctx.close(); encode(dir, 'album-ring-full-turn', 12);
}
await browser.close(); process.exit(0);
