// For You: time to the first playable card when somebody opens it shortly
// after a cold launch, under Apple rights. Same local/--live switch as tap-audio.
//   node perf/fy-first-card.mjs [--live] [--at=3]
import { webkit } from 'playwright';
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SITE = 'https://vinall-lab.vercel.app', LIVE = process.argv.includes('--live');
const AT = +((process.argv.find(a => a.startsWith('--at=')) || '--at=3').slice(5));
const b = await webkit.launch();
const ctx = await b.newContext({ viewport: { width: 393, height: 852 }, hasTouch: true, serviceWorkers: 'block' });
const p = await ctx.newPage();
if (!LIVE) await p.route(SITE + '/**', route => {
  const u = new URL(route.request().url()); const rel = u.pathname === '/' ? '/index.html' : u.pathname;
  if (rel === '/index.html' || rel.startsWith('/assets/')) { const f = path.join(root, rel); if (fs.existsSync(f)) return route.fulfill({ status: 200, body: fs.readFileSync(f), headers: { 'content-type': /\.js$/.test(f) ? 'text/javascript' : /\.css$/.test(f) ? 'text/css' : 'text/html' } }); }
  return route.continue();
});
await p.addInitScript(() => { localStorage.setItem('vinall_rights', 'apple'); window.__vinallTest = true; });
let calls = 0; p.on('request', r => { if (/itunes\.apple\.com/.test(r.url())) calls++; });
const t0 = Date.now();
await p.goto(SITE + '/?x=' + Date.now());
await p.evaluate(() => { try { closeAuth(true); } catch (e) {} });
const w = AT * 1000 - (Date.now() - t0); if (w > 0) await p.waitForTimeout(w);
const c0 = calls, t1 = Date.now();
await p.evaluate(() => setMode('foryou'));
const ok = await p.waitForFunction(() => { return !!document.querySelector('#view-foryou .fy-card:not(.fy-end)'); }, null, { timeout: 90000 }).then(() => true).catch(() => false);
console.log(JSON.stringify({ mode: LIVE ? 'live' : 'local', openAtS: AT, appleCallsBeforeOpen: c0, firstCardS: ok ? +((Date.now() - t1) / 1000).toFixed(2) : 'timeout' }));
await b.close();
