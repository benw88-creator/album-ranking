// Moments: silent availability, no redirects, lifecycle, Play All — against
// the Lab site with this checkout's index.html/assets. Real YouTube (Chrome).
//   node perf/moments-check.mjs [--live] [--shots=dir]
import { chromium } from 'playwright';
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SITE = 'https://vinall-lab.vercel.app', LIVE = process.argv.includes('--live');
const shots = (process.argv.find(a => a.startsWith('--shots=')) || '').slice(8);
const GONE = 'TMzs6GvsZXU';   // pretend this one was removed
const b = await chromium.launch({ channel: 'chrome', args: ['--autoplay-policy=no-user-gesture-required'] });
const ctx = await b.newContext({ viewport: { width: 393, height: 852 }, hasTouch: true, serviceWorkers: 'block' });
const p = await ctx.newPage();
const popups = []; ctx.on('page', pg => popups.push(pg.url()));
const oembed = [];
await p.route('https://www.youtube.com/oembed**', r => { const u = r.request().url(); oembed.push(u); if (u.includes(GONE)) return r.fulfill({ status: 404, body: 'Not Found' }); return r.continue(); });
if (!LIVE) await p.route(SITE + '/**', route => {
  const u = new URL(route.request().url()); const rel = u.pathname === '/' ? '/index.html' : u.pathname;
  if (rel === '/index.html' || rel.startsWith('/assets/')) { const f = path.join(root, rel); if (fs.existsSync(f)) return route.fulfill({ status: 200, body: fs.readFileSync(f), headers: { 'content-type': /\.js$/.test(f) ? 'text/javascript' : /\.css$/.test(f) ? 'text/css' : /\.svg$/.test(f) ? 'image/svg+xml' : 'text/html' } }); }
  return route.continue();
});
await p.addInitScript(() => { localStorage.setItem('vinall_rights', 'apple'); localStorage.setItem('vinall_yt_ok', '1'); window.__vinallTest = true; });
const errs = []; p.on('pageerror', e => errs.push(String(e)));
await p.goto(SITE + '/?x=' + Date.now());
await p.evaluate(() => { try { closeAuth(true); } catch (e) {} });
await p.evaluate(() => setMode('choice')); await p.waitForTimeout(3500);
const r = {};
r.cards = await p.locator('#cc-feed .cc-card').count();
r.probeVisible = await p.evaluate(() => { const x = document.getElementById('cc-probe'); return !!x && !x.hidden && getComputedStyle(x).display !== 'none'; });
r.oembedCalls = oembed.length;
r.unavail = await p.$$eval('#cc-feed .cc-card.cc-unavail', els => els.map(e => e.dataset.mid + ':' + e.querySelector('.cc-win-len').textContent));
if (shots) await p.screenshot({ path: shots + '/moments-feed.png' });
// play a YouTube card
const first = p.locator('#cc-feed .cc-card:not(.cc-unavail) .cc-art').first();
await first.scrollIntoViewIfNeeded(); await first.tap();
r.playState = await p.waitForFunction(() => { const c = document.querySelector('#cc-feed .cc-card.is-playing, #cc-feed .cc-card .cc-msg'); return c ? (c.classList.contains('cc-msg') ? 'msg: ' + c.textContent : 'playing') : null; }, null, { timeout: 20000 }).then(h => h.jsonValue()).catch(() => 'timeout');
r.iframes = await p.locator('#cc-feed iframe').count();
if (shots) await p.screenshot({ path: shots + '/moments-playing.png' });
// navigate away and back
await p.evaluate(() => setMode('home')); await p.waitForTimeout(800);
r.afterLeave = { iframes: await p.locator('iframe[src*="youtube"]').count(), playing: await p.locator('.cc-card.is-playing').count() };
await p.evaluate(() => setMode('choice')); await p.waitForTimeout(1500);
r.afterReturn = { cards: await p.locator('#cc-feed .cc-card').count(), iframes: await p.locator('#cc-feed iframe').count(), probeVisible: await p.evaluate(() => { const x = document.getElementById('cc-probe'); return !!x && !x.hidden; }) };
// tap the unavailable card: no navigation, a note on the card
const gone = p.locator('#cc-feed .cc-card.cc-unavail .cc-art').first();
if (await gone.count()) { await gone.scrollIntoViewIfNeeded(); await gone.tap(); await p.waitForTimeout(500); r.unavailTap = await p.locator('#cc-feed .cc-card.cc-unavail .cc-msg').first().textContent().catch(() => null); }
// Play All from the top: skips unavailable
await p.evaluate(() => window.scrollTo(0, 0));
await p.locator('#cc-playall').tap();
r.playAll = await p.waitForFunction(() => { const c = document.querySelector('#cc-feed .cc-card.is-playing, #cc-feed .cc-card.is-loading'); return c ? c.dataset.mid : null; }, null, { timeout: 8000 }).then(h => h.jsonValue()).catch(() => null);
r.playAllBtn = await p.locator('#cc-playall').innerText();
// hide the page: pauses
await p.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
await p.waitForTimeout(400);
r.afterHide = { playing: await p.locator('.cc-card.is-playing').count(), auto: await p.locator('#cc-playall').innerText() };
r.popups = popups; r.pageErrors = errs;
console.log(JSON.stringify(r, null, 1));
await b.close();
