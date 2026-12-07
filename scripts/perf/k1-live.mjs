// K1 live check (Lab only): a cold, signed-out load of the Lab site in a fresh browser context,
// counting /api/catalogue?path=artist-albums requests and their statuses for 20 s, plus console errors and whether UI2 is on.
//   node perf/k1-live.mjs [url]     (default https://vinall-lab.vercel.app/?x=1)
import { chromium } from '@playwright/test';
const url = process.argv[2] || 'https://vinall-lab.vercel.app/?x=' + Date.now();
if (/vinall\.xyz/.test(url)) throw new Error('Lab only');
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
const page = await ctx.newPage();
const hits = [], errors = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
page.on('response', r => { const u = new URL(r.url()); if (u.pathname === '/api/catalogue') hits.push({ path: u.searchParams.get('path'), status: r.status() }); });
await page.goto(url, { waitUntil: 'load' });
await page.waitForTimeout(20000);
const signIn = await page.evaluate(() => document.documentElement.classList.contains('vx-gate') || !!document.querySelector('#auth-modal.open, .vx-auth'));
const ui2 = await page.evaluate(() => document.documentElement.classList.contains('u2'));
const aa = hits.filter(h => h.path === 'artist-albums');
console.log(JSON.stringify({ url, signInShown: signIn, ui2, consoleErrors: errors, catalogueCalls: hits.length, artistAlbums: aa.length, statuses: aa.map(h => h.status), all: hits.map(h => h.path + ':' + h.status) }));
await browser.close();
