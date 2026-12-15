import { test, expect, start } from './fixtures.mjs';
import path from 'node:path'; import { fileURLToPath } from 'node:url';

// SEARCH + ARTWORK ON THE iPHONE PATH, LIVE (1.0.1 build 6): LIVE_APPLE=1, WebKit.
// The app believes it is the native build (Native.on, Rights ON, CapacitorHttp for Apple searches with the
// app's URLSession User-Agent), Apple is live, and VINALL's own /api/catalogue (hints, upc) is answered by
// the real route handler in this process (live Deezer + Apple's chart RSS). Queries are TYPED into the Rate
// search box a character at a time (90 ms apart, faster than the 280 ms debounce), as on the phone.
// Prints, per query: time from the last keystroke to the first row on screen and to the expected record
// at #1, its final position, Apple calls spent. Run: LIVE_APPLE=1 npx playwright test search-live6 --project=webkit
test.skip(!process.env.LIVE_APPLE, 'live Apple: set LIVE_APPLE=1');
test.describe.configure({ mode: 'serial' });
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

async function boot(page, init) {
  const mod = await import(path.join(root, 'api/catalogue.js')), handler = typeof mod.default === 'function' ? mod.default : mod.default.default;
  await page.exposeFunction('__nativeGet', async (url) => {
    const r = await fetch(url, { headers: { 'User-Agent': 'VINALL/1.01', Accept: 'application/json' } });
    return { status: r.status, data: r.status === 200 ? await r.json() : null };
  });
  await page.addInitScript((init) => {
    window.__search = []; window.__api = [];
    window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', platform: 'ios', Plugins: {},
      PluginHeaders: [{ name: 'CapacitorHttp' }], nativeCallback: () => {}, addListener: () => ({ remove() {} }),
      nativePromise: (plugin, method, o) => {
        if (plugin !== 'CapacitorHttp') return Promise.reject(new Error('no native in tests'));
        window.__search.push(o.url);
        return window.__nativeGet(o.url);
      } };
    if (init) for (const k in init) localStorage.setItem(k, init[k]);
  }, init || null);
  await page.route(/^https:\/\/((www\.)?vinall\.xyz|vinall-lab\.vercel\.app)\//, async (route) => {
    const u = new URL(route.request().url());
    if (u.pathname !== '/api/catalogue') return route.fulfill({ status: 503, json: {} });
    // REAL_API=1: the deployed Lab route (Vercel edge cache, its own Deezer quota), as the phone sees it.
    if (process.env.REAL_API && u.hostname === 'vinall-lab.vercel.app') {
      const r = await route.fetch({ headers: { origin: 'capacitor://localhost' } });
      return route.fulfill({ status: r.status(), body: await r.body(), headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' } });
    }
    const query = Object.fromEntries(u.searchParams);
    const out = await new Promise((done) => {
      const res = { h: {}, c: 200, setHeader(k, v) { this.h[k] = v; }, status(c) { this.c = c; return this; }, json(o) { done({ c: this.c, o }); }, end() { done({ c: this.c, o: {} }); } };
      handler({ method: 'GET', query, headers: { origin: 'capacitor://localhost' } }, res);
    });
    route.fulfill({ status: out.c, json: out.o, headers: { 'access-control-allow-origin': '*' } });
  });
  await page.route(/^https:\/\/itunes\.apple\.com\/lookup\?/, (r) => r.continue());
  await start(page);
  expect(await page.evaluate(() => [Native.on, Rights.ON])).toEqual([true, true]);
}

async function typeQuery(page, kind, q, re) {
  await page.locator(`#search-seg [data-stype="${kind}"]`).click();
  const box = page.locator('#search-input');
  await box.fill('');
  await page.waitForTimeout(350);
  const sent0 = await page.evaluate(() => Rights._q().sent);
  await box.pressSequentially(q, { delay: 90 });
  const t0 = Date.now();
  // Poll the screen: first row, and the expected record at #1.
  let first = null, top = null;
  const rowsNow = () => page.evaluate(() => [...document.querySelectorAll('#suggestions.open .suggestion')].slice(0, 5).map(e => (e.querySelector('.s-name')?.textContent || '') + ' — ' + (e.querySelector('.s-artist')?.textContent || '')));
  while (Date.now() - t0 < 12000) {
    const rows = await rowsNow();
    if (rows.length && first == null) first = Date.now() - t0;
    if (rows.length && re.test(rows[0]) && top == null) { top = Date.now() - t0; break; }
    await page.waitForTimeout(40);
  }
  await page.waitForTimeout(1500);   // late stages settle
  const rows = await rowsNow();
  const pos = rows.findIndex(r => re.test(r));
  const sent = (await page.evaluate(() => Rights._q().sent)) - sent0;
  const line = `${kind.padEnd(5)} ${JSON.stringify(q).padEnd(20)} first ${String(first ?? '-').padStart(5)}ms  #1 ${String(top ?? '-').padStart(5)}ms  final pos ${pos < 0 ? '-' : pos + 1}  apple calls ${sent}  | ${rows.slice(0, 3).join(' | ')}`;
  console.log(line);
  return { q, kind, first, top, pos: pos < 0 ? null : pos + 1, sent, rows };
}

const Q = [
  ['album', "don't be", /^Don'?t Be Dumb — A\$AP Rocky/i],
  ['album', "don't be dumb", /^Don'?t Be Dumb — A\$AP Rocky/i],
  ['track', 'sick', /^SICKO MODE — Travis Scott/i],
  ['track', 'sicko', /^SICKO MODE — Travis Scott/i],
  ['track', 'nit', /— Don Toliver · NITROUS/i],
  ['track', 'nitr', /— Don Toliver · NITROUS/i],
  ['album', 'nit', /^NITROUS — Don Toliver/i],
  ['album', 'nitr', /^NITROUS — Don Toliver/i],
  ['track', 'espresso', /^Espresso — Sabrina Carpenter/i],
  ['track', 'bohemian', /^Bohemian Rhapsody.* — Queen/i],
  ['track', 'blinding lig', /^Blinding Lights — The Weeknd/i],
  ['album', 'blonde', /^Blonde — Frank Ocean/i],
  ['album', 'in rainbows', /^In Rainbows — Radiohead/i],
  ['album', 'rumours', /^Rumours — Fleetwood Mac/i],
  ['album', 'astrowor', /^ASTROWORLD — Travis Scott/i],
  ['album', 'kendrick damn', /^DAMN\. — Kendrick Lamar/i],
  ['track', 'frank ocean nik', /^Nikes — Frank Ocean/i],
  ['track', 'radioh', /— Radiohead/i],
  ['album', 'twilight sad fourteen', /^Fourteen Autumns.* — The Twilight Sad/i],
  ['track', 'black country new road', /— Black Country, New Road/i],
];

test('typed searches: first rows, the expected record at #1, Apple calls', async ({ page }) => {
  test.setTimeout(600000);
  await boot(page);
  await page.evaluate(() => goToView('rate'));
  await expect(page.locator('#search-input')).toBeEnabled();
  const out = [];
  for (const [kind, q, re] of Q) out.push(await typeQuery(page, kind, q, re));
  // Rapid typing and deleting: "sicko" -> back to "sic" -> "sicko mode"
  const box = page.locator('#search-input');
  await page.locator('#search-seg [data-stype="track"]').click();
  await box.fill(''); await box.pressSequentially('sicko', { delay: 70 });
  for (let i = 0; i < 2; i++) await box.press('Backspace', { delay: 60 });
  await box.pressSequentially('cko mode', { delay: 70 });
  const t0 = Date.now(); let ok = null;
  while (Date.now() - t0 < 8000) {
    const r = await page.locator('#suggestions .suggestion .s-name').first().textContent({ timeout: 300 }).catch(() => '');
    if (/^SICKO MODE$/i.test(r || '')) { ok = Date.now() - t0; break; }
    await page.waitForTimeout(40);
  }
  console.log('typing + deleting "sicko" -> "sic" -> "sicko mode": SICKO MODE #1 after', ok, 'ms');
  console.log('Apple window after the run:', JSON.stringify(await page.evaluate(() => { const q = Rights._q(); return { used: q.used, wait: q.wait, sent: q.sent, hits: q.hits }; })));
  console.log('RESULTS ' + JSON.stringify(out.map(({ rows, ...r }) => r)));
  const top1 = out.filter(r => r.pos === 1).length;
  console.log(`expected record #1: ${top1}/${out.length}`);
});

test('an unreleased song you added is found by its first letters', async ({ page }) => {
  test.setTimeout(60000);
  const cs = { cs_someartist_neverdroppedtape: { id: 'cs_someartist_neverdroppedtape', name: 'Never Dropped Tape', artist: 'Some Artist', artistId: '', albumId: 'cs_unreleased', albumName: 'Unreleased', art: '', custom: true, score: 8, ratedAt: Date.now() } };
  await boot(page, { crate_songs_v1: JSON.stringify(cs) });
  await page.evaluate(() => goToView('rate'));
  const r = await typeQuery(page, 'track', 'never drop', /^Never Dropped Tape — Some Artist/i);
  expect(r.pos).toBe(1);
});

// ARTWORK, a real library: LIBRARY=<json [{n,a,dz}]> (distinct albums of real ratings, kept outside the repo).
// Cold start (no caches), Ratings on screen; how much of the library has its Apple sleeve after 15/30/60/120 s.
test('artwork: a real library at cold start', async ({ page }) => {
  test.skip(!process.env.LIBRARY, 'set LIBRARY=<path>');
  test.setTimeout(300000);
  const fs = await import('node:fs');
  const lib = JSON.parse(fs.readFileSync(process.env.LIBRARY, 'utf8'));
  const crate = {}; const now = Date.now();
  lib.forEach((x, i) => {
    const id = x.dz || ('sp' + String(i).padStart(20, '0'));
    crate[id] = { id, name: x.n, artist: x.a, artistId: '', score: 70, ratedAt: now - i * 60000,
      art: x.dz ? 'https://e-cdns-images.dzcdn.net/images/cover/' + (1e9 + i).toString(16) + '/250x250-000000-80-0-0.jpg' : 'https://i.scdn.co/image/ab67616d0000b273' + (1e9 + i).toString(16) };
  });
  await boot(page, { crate_albums_v1: JSON.stringify(crate) });
  await page.evaluate(() => goToView('albums'));
  const t0 = Date.now();
  for (const at of [15, 30, 60, 120]) {
    await page.waitForTimeout(Math.max(0, at * 1000 - (Date.now() - t0)));
    const r = await page.evaluate((lib) => {
      const have = lib.filter(x => Rights.cachedArtwork(x.a, x.n)).length;
      const imgs = [...document.querySelectorAll('#view-albums img')].filter(i => { const b = i.getBoundingClientRect(); return b.width > 20 && b.bottom > 0 && b.top < innerHeight; });
      const blank = imgs.filter(i => !/mzstatic/.test(i.currentSrc || i.src)).length;
      const q = Rights._q();
      return { have, of: lib.length, onScreen: imgs.length, blankOnScreen: blank, appleCalls: q.sent, used: q.used, wait: q.wait, log: q.log, lanes: q.lanes };
    }, lib);
    console.log(`artwork @${at}s: ${r.have}/${r.of} library sleeves resolved (${Math.round(100 * r.have / r.of)}%), on screen ${r.onScreen - r.blankOnScreen}/${r.onScreen} shown, Apple calls ${r.appleCalls} (window ${r.used}, queued ${r.wait} ${r.lanes}) ${process.env.ARTLOG ? JSON.stringify(r.log) : ''}`);
  }
});

test('debug: sequence', async ({ page }) => {
  test.skip(!process.env.DBG);
  test.setTimeout(120000);
  page.on('pageerror', e => console.log('PAGEERROR', e.message, e.stack?.split('\n').slice(0,3).join(' | ')));
  page.on('console', m => { if (m.type() === 'error' || /DBG/.test(m.text())) console.log('CONSOLE', m.text().slice(0, 300)); });
  await boot(page);
  await page.evaluate(() => goToView('rate'));
  await page.evaluate(() => { const o = Rights.onSearch; Object.defineProperty(Rights, 'onSearch', { configurable: true, set(f) { this._os = function (t, ty, d) { console.log('DBG partial', t, ty, JSON.stringify(d).slice(0, 200)); return f(t, ty, d); }; }, get() { return this._os; } }); });
  for (const [k, q] of [['album', 'nitr'], ['track', 'espresso'], ['track', 'bohemian']]) {
    const r = await typeQuery(page, k, q, /zzz/); console.log('Q', JSON.stringify(await page.evaluate(() => Rights._q())).slice(0, 600));
    console.log('suggestions var:', await page.evaluate(() => suggestions.length), 'open:', await page.evaluate(() => suggestionsEl.className), (await page.evaluate(() => suggestionsEl.innerText)).slice(0, 200));
  }
});

// A COLD SONG BARCODE LOOKUP (1.0.2 QA, 2026-12-14). Apple's `lookup?upc=..&entity=song&limit=200` returns every
// track of every candidate album (355 KB for "blinding lig") and took 5.6 s on a cold Apple edge (measured).
// Here it is held 5 s on purpose; the first song rows must not wait for it. APPLE_JS=<file> serves another apple.js (A/B).
test('a cold song barcode lookup (held 5 s) does not hold the first song rows', async ({ page }) => {
  test.setTimeout(300000);
  if (process.env.APPLE_JS) { const fs = await import('node:fs'); const body = fs.readFileSync(process.env.APPLE_JS, 'utf8');
    await page.route(/\/assets\/apple\.js/, (r) => r.fulfill({ body, contentType: 'application/javascript' })); }
  await boot(page);
  let held = 0;
  await page.route(/^https:\/\/itunes\.apple\.com\/lookup\?.*upc=.*entity=song|^https:\/\/itunes\.apple\.com\/lookup\?.*entity=song.*upc=/, async (r) => { held++; await new Promise((ok) => setTimeout(ok, 5000)); r.continue().catch(() => {}); });
  await page.evaluate(() => goToView('rate'));
  const out = [];
  for (const [q, re] of [['espresso', /^Espresso — Sabrina/i], ['bohemian rh', /^Bohemian Rhapsody.* — Queen/i], ['as it w', /^As It Was — Harry Styles/i], ['levitat', /^Levitating.* — Dua Lipa/i], ['good 4 u oliv', /^good 4 u — Olivia Rodrigo/i]])
    out.push(await typeQuery(page, 'track', q, re));
  console.log('held lookups', held, 'SLOWUPC ' + JSON.stringify(out.map(({ rows, ...r }) => r)));
  // Fast, and right first time: the expected record is #1 in the first list painted, not after a reshuffle.
  // The fallback call is spent only while eight places of Apple's minute are free, so late queries in a busy
  // minute may still wait for the lookup: the median is held, and every first list must be right.
  const firsts = out.map((r) => r.first ?? 99999).sort((a, b) => a - b);
  expect(firsts[Math.floor(firsts.length / 2)]).toBeLessThan(4000);
  for (const r of out) { expect(r.top).not.toBeNull(); expect(r.top - r.first).toBeLessThan(250); }
});

// SUSTAINED (1.0.2 final): 40 different typed queries over ~5 minutes, as a person browsing would,
// on one IP. Prints per query the first row and #1 times; the summary is the median, the worst,
// and how many queries showed no row within 12 s (an empty list that lasts).
const Q2 = [
  ['album', 'ok computer', /^OK Computer.* — Radiohead/i], ['track', 'karma pol', /^Karma Police — Radiohead/i],
  ['album', 'brat', /^BRAT — Charli xcx/i], ['track', 'mr brights', /^Mr\. Brightside — The Killers/i],
  ['album', 'abbey road', /^Abbey Road.* — The Beatles/i], ['track', 'hey ya', /^Hey Ya!.* — Outkast/i],
  ['album', 'whatever people say', /^Whatever People Say I Am.* — Arctic Monkeys/i], ['track', 'dancing que', /^Dancing Queen — ABBA/i],
  ['album', 'channel orange', /^channel ORANGE — Frank Ocean/i], ['track', 'last nite', /^Last Nite — The Strokes/i],
  ['album', 'back to black', /^Back to Black.* — Amy Winehouse/i], ['track', 'feel good inc', /^Feel Good Inc\.? — Gorillaz/i],
  ['album', 'to pimp a butt', /^To Pimp a Butterfly — Kendrick Lamar/i], ['track', 'hounds of love', /— Kate Bush/i],
  ['album', 'random access mem', /^Random Access Memories — Daft Punk/i], ['track', 'one more time', /^One More Time — Daft Punk/i],
  ['album', 'sour', /^SOUR — Olivia Rodrigo/i], ['track', 'good 4 u', /^good 4 u — Olivia Rodrigo/i],
  ['album', 'short n sweet', /^Short n' Sweet.* — Sabrina Carpenter/i], ['track', 'bad guy', /^bad guy — Billie Eilish/i],
];
test('sustained: 40 typed queries over ~5 minutes', async ({ page }) => {
  test.skip(!process.env.SUSTAINED, 'set SUSTAINED=1');
  test.setTimeout(900000);
  await boot(page);
  await page.evaluate(() => goToView('rate'));
  await expect(page.locator('#search-input')).toBeEnabled();
  const out = [], t0 = Date.now();
  for (const [i, [kind, q, re]] of [...Q, ...Q2].entries()) {
    out.push(await typeQuery(page, kind, q, re));
    const due = (i + 1) * 7000; if (Date.now() - t0 < due) await page.waitForTimeout(due - (Date.now() - t0));
  }
  const firsts = out.map(r => r.first == null ? 12000 : r.first).sort((a, b) => a - b);
  const med = firsts[Math.floor(firsts.length / 2)], p90 = firsts[Math.floor(firsts.length * 0.9)];
  console.log(`SUSTAINED n=${out.length} over ${Math.round((Date.now() - t0) / 1000)}s: first-row median ${med} ms, p90 ${p90} ms, worst ${firsts.at(-1)} ms, no row in 12 s: ${out.filter(r => r.first == null).length}, #1 ${out.filter(r => r.pos === 1).length}/${out.length}, apple calls ${out.reduce((a, r) => a + r.sent, 0)}`);
  console.log('SUSTAINED ' + JSON.stringify(out.map(({ rows, ...r }) => r)));
});
