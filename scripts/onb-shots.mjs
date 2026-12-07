// Renders the whole onboarding v3 flow as real phone-sized screenshots, in order.
//   node onb-shots.mjs [outDir=../.vx/onb] [only=name,age,...]   (w=393 h=852 dpr=3)
// Real screens, real Deezer artists/albums (fetched once, cached next to the shots). The backend is mocked
// the way tests/ios-setup.mjs mocks it. Software WebGL here, so the flame is judged for LOOK, never speed.
import { chromium } from '@playwright/test';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setup } from './tests/ios-setup.mjs';

const OUT = path.resolve(process.argv[2] || '../.vx/onb');
const ONLY = (process.argv[3] || '').split(',').filter(Boolean);
const W = +(process.env.W || 393), H = +(process.env.H || 852), DPR = +(process.env.DPR || 3);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
fs.mkdirSync(OUT, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const port = 4900 + Math.floor(Math.random() * 300);
http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  const f = path.join(root, u.pathname === '/' ? 'index.html' : decodeURIComponent(u.pathname));
  if (!f.startsWith(root) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(f).pipe(res);
}).listen(port);

/* ---- Deezer, answered in the shape /api/catalogue answers ---- */
const cacheFile = path.join(OUT, '.deezer-cache.json');
const cache = fs.existsSync(cacheFile) ? JSON.parse(fs.readFileSync(cacheFile, 'utf8')) : {};
async function dz(p) {
  if (cache[p]) return cache[p];
  const r = await fetch('https://api.deezer.com' + p); const j = await r.json();
  cache[p] = j; fs.writeFileSync(cacheFile, JSON.stringify(cache)); return j;
}
async function catalogue(u) {
  const q = u.searchParams, p = q.get('path');
  if (p === 'chart-artists') {
    const j = await dz('/chart/' + (/^\d+$/.test(q.get('genre') || '') ? q.get('genre') : '0') + '/artists?limit=' + (q.get('limit') || 24));
    return { items: (j.data || []).map(a => ({ id: String(a.id), name: a.name, fans: a.nb_fan || 0, images: [{ url: a.picture_medium, width: 250, height: 250 }] })) };
  }
  if (p === 'search' && q.get('type') === 'artist') {
    const j = await dz('/search/artist?limit=12&q=' + encodeURIComponent(q.get('q')));
    return { artists: { items: (j.data || []).map(a => ({ id: String(a.id), name: a.name, genres: [], images: [{ url: a.picture_medium, width: 250, height: 250 }] })) } };
  }
  if (p === 'artist-albums') {
    const j = await dz('/artist/' + q.get('id') + '/albums?limit=50');
    return { items: (j.data || []).filter(a => a.record_type === 'album').map(a => ({ id: String(a.id), name: a.title, release_date: a.release_date, album_type: 'album', images: [{ url: a.cover_xl || a.cover_big, width: 500, height: 500 }], artists: [] })) };
  }
  return null;
}

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'],
});

async function session(rights) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR, serviceWorkers: 'block', hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  await setup(page);
  await page.addInitScript(r => { localStorage.setItem('vinall_rights', r); localStorage.removeItem('crate_albums_v1'); }, rights);
  await ctx.route(/\/api\/catalogue/, async route => {
    try { const body = await catalogue(new URL(route.request().url())); if (body) return route.fulfill({ json: body, headers: { 'access-control-allow-origin': '*' } }); } catch (e) { console.log('[mock]', e.message); }
    return route.fulfill({ status: 404, body: '{}' });
  });
  page.on('pageerror', e => console.log('[pageerror]', e.message.slice(0, 300)));
  page.on('requestfailed', r => { if (/dzcdn|deezer/.test(r.url())) console.log('[img fail]', r.failure() && r.failure().errorText, r.url().slice(0, 70)); });
  await page.addInitScript(() => { window.__onbHold = true; });
  await page.goto(`http://127.0.0.1:${port}/?onb=2`);
  await page.waitForFunction(() => window.Onb2 && window.Cloud, null, { timeout: 20000 });
  await page.waitForTimeout(600);
  return { ctx, page };
}
const shot = (page, name) => page.screenshot({ path: path.join(OUT, name) }).then(() => console.log('wrote', name));
const preview = (page, step, o) => page.evaluate(([s, o]) => { document.getElementById('onb2')?.classList.remove('open'); Onb2._preview(s, o); }, [step, o || {}]);
const want = k => !ONLY.length || ONLY.includes(k);
const kbOn = (page, px) => page.evaluate(k => { document.documentElement.style.setProperty('--kb', k + 'px'); document.body.classList.add('kb-up');
  const d = document.createElement('div'); d.id = 'kbmock'; d.style.cssText = 'position:fixed;left:0;right:0;bottom:0;height:' + k + 'px;z-index:999;background:#1c1c1e;color:#6c6c70;font:500 13px system-ui;display:grid;place-items:center;border-radius:12px 12px 0 0'; d.textContent = 'iOS keyboard (placeholder, height only)'; document.body.appendChild(d); }, px);
const kbOff = page => page.evaluate(() => { document.documentElement.style.setProperty('--kb', '0px'); document.body.classList.remove('kb-up'); document.getElementById('kbmock')?.remove(); });
const imgsLoaded = page => page.waitForFunction(() => { const im = [...document.querySelectorAll('#onb2 img')]; return im.length && im.every(i => i.complete && i.naturalWidth); }, null, { timeout: 15000 }).catch(() => console.log('[warn] images not all loaded'));


// ---- helpers for the deterministic flame (software WebGL: the clock is ours, so frames are reproducible) ----
const fxReady = page => page.waitForFunction(() => { const f = window.Onb2 && Onb2._fx(); return f && f.ok; }, null, { timeout: 20000 }).then(() => true).catch(() => { console.log('[warn] flame not available'); return false; });
const fxCold = (page, base) => page.evaluate(b => { const f = Onb2._fx(); f.pause(); f.reset(); f.base(b, true); }, base);
const fxAdv = (page, s) => page.evaluate(s => { const f = Onb2._fx(); f && f.advance(s); }, s);
const settleCss = (page, ms = 700) => page.waitForTimeout(ms);
const ring = (page, i, deg) => page.evaluate(([i, d]) => window.__onbRing && window.__onbRing(i, d), [i, deg ?? null]);

{
  const { ctx, page } = await session('deezer');
  if (want('name')) {
    await preview(page, 'name', { name: '' }); await page.waitForTimeout(1500); await shot(page, '01a-name-empty.png');
    await page.locator('#onb2-name').fill('Ben'); await page.waitForTimeout(500); await shot(page, '01b-name-typed.png');
    await kbOn(page, 336); await page.waitForTimeout(500); await shot(page, '01c-name-typed-keyboard-up.png'); await kbOff(page);
  }
  if (want('age')) {
    await preview(page, 'age'); await page.waitForTimeout(1300); await shot(page, '02a-age-empty.png');
    await page.locator('.onb2-opt[data-r="18-25"]').click(); await page.waitForTimeout(700); await shot(page, '02b-age-selected.png');
  }
  if (want('artists')) {
    await preview(page, 'artists'); await page.waitForSelector('.onb2-art', { timeout: 20000 }); await imgsLoaded(page); await page.waitForTimeout(1700);
    await shot(page, '03a-artists-grid.png');
    const tiles = page.locator('.onb2-art'); for (const i of [0, 4]) { await tiles.nth(i).click(); await page.waitForTimeout(120); }
    await page.waitForTimeout(700); await shot(page, '03b-artists-two-selected.png');
    await tiles.nth(7).click(); await page.waitForTimeout(700); await shot(page, '03c-artists-three-selected.png');
    await page.locator('#onb2-q').fill('radiohead'); await page.waitForSelector('.onb2-art', { timeout: 15000 }); await imgsLoaded(page); await kbOn(page, 336); await page.waitForTimeout(1300);
    await shot(page, '03d-artists-search-keyboard-up.png'); await kbOff(page);
  }
  if (want('album')) {
    const list = (await dz('/chart/0/artists?limit=12')).data.slice(0, 5).map(a => ({ id: String(a.id), name: a.name, img: a.picture_medium }));
    await preview(page, 'album', { picks: list });
    await page.waitForSelector('.onb2-card img', { timeout: 25000 }); await imgsLoaded(page); await page.waitForTimeout(1500);
    await ring(page, 0, 0); await page.waitForTimeout(300);
    await shot(page, '04a-album-unrated.png');
    const trk = page.locator('#onb2-trk'); const bb = await trk.boundingBox();
    const rate = async f => { await page.mouse.move(bb.x + bb.width * .5, bb.y + 22); await page.mouse.down(); await page.mouse.move(bb.x + bb.width * f, bb.y + 22, { steps: 8 }); await page.mouse.up(); };
    await rate(.87); await page.waitForTimeout(600); await shot(page, '04b-album-rated-87.png');
    // the ring at several positions: a real drag, stopped part-way, then released
    const car = await page.locator('#onb2-car').boundingBox(), cx = car.x + car.width / 2, cy = car.y + car.height * .5;
    await page.mouse.move(cx, cy); await page.mouse.down();
    for (const [dx, name] of [[-40, '04c-ring-drag-a-15deg.png'], [-100, '04d-ring-drag-b-45deg.png'], [-170, '04e-ring-drag-c-75deg.png'], [-215, '04f-ring-drag-d-95deg.png']]) {
      await page.mouse.move(cx + dx, cy, { steps: 6 }); await page.waitForTimeout(160); await shot(page, name);
    }
    await page.mouse.up(); await page.waitForTimeout(1100); await shot(page, '04g-ring-settled-second.png');
    await rate(.31); await page.waitForTimeout(500); await shot(page, '04h-second-rated-31.png');
    await page.mouse.move(cx, cy); await page.mouse.down(); await page.mouse.move(cx - 215, cy, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(1100);
    await rate(.64); await page.waitForTimeout(500); await shot(page, '04i-third-rated-64.png');
    await page.mouse.move(cx, cy); await page.mouse.down(); await page.mouse.move(cx - 215, cy, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(1100);
    await shot(page, '04j-back-to-first-rating-kept.png');
  }
  if (want('ignite')) {
    await preview(page, 'ignite'); await page.waitForTimeout(900);
    if (await fxReady(page)) {
      await fxCold(page, .62); await fxAdv(page, 2.4); await page.waitForTimeout(500); await shot(page, '05a-ignite-ember.png');
      const z = page.locator('#onb2-ign'); const zb = await z.boundingBox(); const x = zb.x + zb.width / 2, y0 = zb.y + zb.height * .84;
      await page.mouse.move(x, y0); await page.mouse.down();
      let n = 0;
      for (const [dy, name] of [[.08, '05b-ignite-finger-20.png'], [.16, '05c-ignite-finger-45.png'], [.26, '05d-ignite-finger-70.png'], [.34, '05e-ignite-finger-92.png']]) {
        await page.mouse.move(x, y0 - zb.height * dy, { steps: 5 }); await fxAdv(page, .9); await page.waitForTimeout(250); await shot(page, name);
      }
      await page.mouse.move(x, y0 - zb.height * .46, { steps: 4 }); await page.mouse.up();   // crosses the threshold: the ignition starts now
      let t = 0;
      for (const [at, name] of [[.08, '05f-ignition-0.08s.png'], [.2, '05g-ignition-0.2s.png'], [.4, '05h-ignition-0.4s.png'], [.7, '05i-ignition-0.7s.png'], [1.1, '05j-ignition-1.1s.png'], [1.8, '05k-ignition-1.8s.png']]) {
        await fxAdv(page, at - t); t = at; await page.waitForTimeout(220); await shot(page, name);
      }
      await fxAdv(page, 3.2); await page.waitForTimeout(900); await shot(page, '05l-ignite-burning-continue.png');
      await fxAdv(page, 2.1); await page.waitForTimeout(200); await shot(page, '05m-ignite-burning-later.png');
    }
  }
  if (want('streak')) {
    await preview(page, 'streak', { goal: 7 }); await page.waitForTimeout(1200);
    if (await fxReady(page)) { await page.evaluate(() => { const f = Onb2._fx(); f.pause(); f.reset(); f.base(.62, true); f.settle(.52); }); await fxAdv(page, 3.5); }
    await page.waitForTimeout(500); await shot(page, '06a-streak-7-days.png');
    await page.locator('.onb2-dial .stop[data-i="3"]').click(); await page.waitForTimeout(400); if (await fxReady(page)) await fxAdv(page, 3.2); await page.waitForTimeout(800); await shot(page, '06b-streak-30-days.png');
    await page.locator('.onb2-dial .stop[data-i="0"]').click(); await page.waitForTimeout(400); if (await fxReady(page)) await fxAdv(page, 3.2); await page.waitForTimeout(800); await shot(page, '06c-streak-3-days.png');
  }
  if (want('finale')) {
    const picks = (await dz('/chart/0/artists?limit=12')).data.slice(0, 3).map(a => ({ id: String(a.id), name: a.name, img: a.picture_medium }));
    await page.addInitScript(() => { window.__onbHold = true; });
    await preview(page, 'welcome', { rated: 2, goal: 14, picks });
    const num = () => page.evaluate(() => +(document.getElementById('onb2-n')?.textContent || 0));
    for (const [target, name] of [[3, '08a-finale-03.png'], [24, '08b-finale-24.png'], [51, '08c-finale-51.png'], [78, '08d-finale-78.png'], [96, '08e-finale-96.png']]) {
      await page.waitForFunction(t => +(document.getElementById('onb2-n')?.textContent || 0) >= t, target, { timeout: 90000 }).catch(() => {});
      await shot(page, name);
    }
    await page.waitForFunction(() => +(document.getElementById('onb2-n')?.textContent || 0) >= 99, null, { timeout: 90000 }).catch(() => {});
    await page.waitForTimeout(700); await shot(page, '08f-finale-99-hold-anticipation.png');
    await page.waitForFunction(() => document.querySelector('.onb2-fin.full, .onb2-fin.soft'), null, { timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(500); await shot(page, '08g-finale-100-ready.png');
  }
  await ctx.close();
}
if (want('artists')) {   // the native build: Apple's feed has no artist photographs, so the grid is monograms
  const { ctx, page } = await session('apple');
  await preview(page, 'artists'); await page.waitForSelector('.onb2-art', { timeout: 20000 }); await page.waitForTimeout(1700);
  await shot(page, '03e-artists-apple-build-no-photos.png');
  await ctx.close();
}
await browser.close();
process.exit(0);
