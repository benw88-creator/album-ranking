// Tap-to-audio latency for the Rate sheet Preview right after a cold launch,
// under Apple rights (the iPhone app's catalogue), in desktop WebKit.
//
//   node perf/tap-audio.mjs [--live] [--at=3] [--album="Rumours|Fleetwood Mac"] [--json=out.json]
//
// Default: the page is https://vinall-lab.vercel.app (same origin, UI2 + v3
// defaults), but index.html and /assets/* are served from THIS checkout, so
// the code under test is local while /api/* and Apple are real. --live serves
// the deployed files instead (the "before"). Apple's limit is per IP and per
// minute: leave >= 65 s between runs or one run starves the next (the script
// waits for you with --gap).
//
// Never points at vinall.xyz.
import { webkit } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (k, d) => { const a = process.argv.find(x => x.startsWith('--' + k + '=')); return a ? a.slice(k.length + 3) : d; };
const LIVE = process.argv.includes('--live');
const AT = +arg('at', '3');
const [ALBUM, ARTIST] = arg('album', 'Rumours|Fleetwood Mac').split('|');
const SITE = 'https://vinall-lab.vercel.app';
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2' };

const b = await webkit.launch();
const ctx = await b.newContext({ viewport: { width: 393, height: 852 }, hasTouch: true, serviceWorkers: 'block' });
const p = await ctx.newPage();
if (!LIVE) {
  await p.route(SITE + '/**', (route) => {
    const u = new URL(route.request().url());
    const rel = u.pathname === '/' ? '/index.html' : u.pathname;
    if (rel === '/index.html' || rel.startsWith('/assets/')) {
      const f = path.join(root, rel);
      if (fs.existsSync(f)) return route.fulfill({ status: 200, body: fs.readFileSync(f), headers: { 'content-type': types[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' } });
    }
    return route.continue();
  });
}
await p.addInitScript(() => {
  localStorage.setItem('vinall_rights', 'apple'); window.__vinallTest = true;
  // The engine's <audio> is never in the DOM: remember every element that is asked to play.
  window.__media = new Set();
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () { window.__media.add(this); return play.apply(this, arguments); };
});
const t0 = Date.now(); let tTap = 0;
const before = [], after = [];
p.on('request', r => {
  const u = r.url(); if (!/itunes\.apple\.com|audio-ssl|mzstatic\.com\/.*\.m4a/.test(u)) return;
  const rec = ((Date.now() - (tTap || t0)) / 1000).toFixed(1) + 's ' + u.replace(/^https:\/\//, '').slice(0, 110);
  (tTap ? after : before).push(rec);
});
await p.goto(SITE + '/?x=' + Date.now());
await p.evaluate(() => { try { closeAuth(true); } catch (e) {} });
// The person's path: at AT seconds they search in Rate (timed), open the
// result's Rate sheet, and tap Preview (timed separately).
const wait = AT * 1000 - (Date.now() - t0); if (wait > 0) await p.waitForTimeout(wait);
const ts = Date.now();
const meta = (await p.evaluate(q => searchItems(q, 'album'), ALBUM + ' ' + ARTIST))[0];
const searchS = +((Date.now() - ts) / 1000).toFixed(2);
await p.evaluate(m => RateSheet.open(m), meta); await p.waitForTimeout(300);
const bg = before.length;
tTap = Date.now();
await p.locator('#rs-play').tap();
const state = await p.waitForFunction(() => /is-playing|no-clip|needs-tap/.test(document.getElementById('rs-play').className), null, { timeout: 90000 })
  .then(() => p.locator('#rs-play').getAttribute('class')).catch(() => 'timeout');
const tState = (Date.now() - tTap) / 1000;
// Audio actually advancing, not just a src set.
const tAudio = await p.waitForFunction(() => [...window.__media].some(a => a.src && !/silent|data:/.test(a.src) && !a.paused && a.currentTime > 0.05), null, { timeout: 20000 })
  .then(() => (Date.now() - tTap) / 1000).catch(() => null);
const audioState = await p.evaluate(() => [...window.__media].filter(a => a.src && !/^data:/.test(a.src)).map(a => ({ host: new URL(a.src).host, paused: a.paused, t: +a.currentTime.toFixed(2), rs: a.readyState, err: a.error && a.error.code })));
await p.locator('.rs-x').tap(); await p.waitForTimeout(500);
const stopped = await p.evaluate(() => ![...window.__media].some(a => a.src && !/silent|data:/.test(a.src) && !a.paused));
const out = { mode: LIVE ? 'live' : 'local', tapAtS: AT, album: ALBUM, searchS, resultId: meta && meta.id, appleCallsBeforeTap: bg, state, tapToStateS: +tState.toFixed(2), tapToAudioS: tAudio && +tAudio.toFixed(2), stoppedOnClose: stopped, audioState, afterTap: after.slice(0, 8) };
console.log(JSON.stringify(out, null, 1));
if (arg('json')) fs.writeFileSync(arg('json'), JSON.stringify(out, null, 1));
await b.close();
