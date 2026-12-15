// Artwork on every screen, Apple rights build, large real library (1.0.2 artwork reliability, 2026-12-15).
//
//   node perf/artwork-screens.mjs --crate <big-crate.json> [--rev <sha|.>] [--albums 587] [--songs 500]
//        [--checks 3,30,60] [--rights apple|deezer] [--slow 0]
//
// big-crate.json: { albums:[{id,name,artist,art}], tracks:[{id,name,artist,album,albumId,art}] } from Deezer's
// public charts (real records, real sleeves). WebKit 393x852 DPR 3, service workers blocked (as in the native
// app), signed in with a fixture session (Supabase mocked). LIVE: Apple (itunes.apple.com, mzstatic) is real and
// /api/* is proxied to vinall-lab.vercel.app from this machine, so the route's real per-IP limit applies; every
// /api status is counted (429s reported). A desktop UA: the iPhone /search 301 path (CapacitorHttp) is not run.
//
// Per view, every sleeve <img> in the viewport is one of:
//   ok       a catalogue src, complete, naturalWidth > 0
//   pending  blank/loading but recoverable (data-dz / data-cover-key / [data-rate] row, or still loading)
//   orphan   blank or empty with nothing hydrate() can resolve: stays blank
//   broken   complete, naturalWidth 0
// `%` = ok / all visible sleeves at `dwell` ms after the view opened (what a person sees).
import { webkit } from 'playwright';
import http from 'node:http'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { execSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), repo = path.resolve(here, '../..');
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const REV = opt('rev', '.'), RIGHTS = opt('rights', 'apple'), CHECKS = opt('checks', '3,30,60').split(',').map(Number);
const BIG = JSON.parse(fs.readFileSync(opt('crate'), 'utf8'));
const DIAG = args.includes('--diag');
const NA = +opt('albums', 587), NS = +opt('songs', 500), SLOW = +opt('slow', 0);
const B62 = i => ('0' + (1e9 + i * 7919).toString(36) + 'AbCdEfGhIjKlMnOpQrStUv').slice(0, 22);
// Every 7th album Spotify-era (base62 id, i.scdn.co sleeve), every 11th with no sleeve stored: as production data.
const OWN = BIG.albums.slice(0, NA).map((c, i) => {
  if (i % 7 === 3) return Object.assign({}, c, { id: B62(i), art: 'https://i.scdn.co/image/ab67616d0000b273' + (c.art.match(/cover\/([0-9a-f]{24})/) || [, '0'.repeat(24)])[1] + 'ffff' });
  if (i % 11 === 5) return Object.assign({}, c, { art: '' });
  return c;
});
const seenT = {}; const TR = BIG.tracks.filter(t => !seenT[t.id] && (seenT[t.id] = 1)).slice(0, NS);
const OTHER = BIG.albums.slice(Math.max(0, BIG.albums.length - 120));
const OTHER_ID = '00000000-0000-4000-8000-0000000000b2', ME = '00000000-0000-4000-8000-0000000000a1';
const USER = { id: ME, email: 'p@example.test', aud: 'authenticated', role: 'authenticated', created_at: '2026-01-01T00:00:00Z', user_metadata: { age_band: 'adult', first_name: 'Perf' } };
const sleep = ms => new Promise(r => setTimeout(r, ms));

function exportRev(rev) {
  if (rev === '.') return { label: 'worktree', root: repo };
  const sha = execSync('git rev-parse --short ' + rev, { cwd: repo }).toString().trim();
  const dir = path.join(os.tmpdir(), 'vinall-as-' + sha);
  if (!fs.existsSync(path.join(dir, 'index.html'))) { fs.mkdirSync(dir, { recursive: true }); execSync(`git -C "${repo}" archive ${sha} | tar -x`, { cwd: dir }); }
  return { label: sha, root: dir };
}
function serve(root) {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const file = path.resolve(root, '.' + (u.pathname === '/' ? '/index.html' : decodeURIComponent(u.pathname)));
    if (!file.startsWith(root + path.sep)) return res.writeHead(404).end();
    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) return res.writeHead(404).end();
      const cache = u.pathname.startsWith('/assets/') && u.searchParams.has('v') ? 'public, max-age=31536000, immutable' : 'no-cache';
      res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': cache });
      fs.createReadStream(file).pipe(res);
    });
  });
  return new Promise(r => server.listen(0, '127.0.0.1', () => r({ server, base: 'http://127.0.0.1:' + server.address().port })));
}

async function context(browser, base, log) {
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 3, hasTouch: true, serviceWorkers: 'block' });
  await ctx.routeWebSocket('**/*', s => s.close());
  await ctx.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url());
    if (url.hostname === 'itunes.apple.com') {
      log.apple++;
      try {
        const r = await route.fetch(); if (r.status() === 403 || r.status() === 429) log.a403++;
        if (DIAG) { let n = '?'; try { n = JSON.parse(await r.text()).resultCount; } catch (e) {} const sp = url.searchParams; console.error('APPLE', ((Date.now() - log.t0) / 1000).toFixed(1), r.status(), url.pathname, sp.get('upc') ? 'upc:' + sp.get('upc').split(',').length : sp.get('id') ? 'id:' + sp.get('id').split(',').length + ' ' + (sp.get('entity') || '') : (sp.get('entity') || '') + ' ' + (sp.get('term') || ''), '->', n); }
        return route.fulfill({ response: r });
      } catch (e) { return route.abort(); }
    }
    if (url.hostname.endsWith('supabase.co')) {
      const single = req.headers().accept?.includes('object+json'), q = url.search;
      if (url.pathname === '/auth/v1/user') return route.fulfill({ json: USER });
      if (url.pathname.startsWith('/auth/')) return route.fulfill({ json: {} });
      if (url.pathname === '/rest/v1/profiles') {
        const other = q.includes(OTHER_ID);
        const row = other ? { id: OTHER_ID, username: 'other', bio: '', avatar_url: '', top3: [], ratings_visibility: 'public', created_at: '2026-01-01T00:00:00Z' } : { id: ME, username: 'perf', top3: [], discs: 100, ratings_visibility: 'public' };
        return route.fulfill({ json: single ? row : [row] });
      }
      if (url.pathname === '/rest/v1/ratings' && q.includes(OTHER_ID) && req.method() === 'GET') {
        const from = +(req.headers().range || '0-').split('-')[0] || 0;
        const rows = from || /offset=[1-9]/.test(q) ? [] : OTHER.map((c, i) => ({ kind: 'album', item_id: c.id, user_id: OTHER_ID, data: Object.assign({}, c, { score: 50 + (i % 50), ratedAt: Date.now() - i * 864e5 }) }));
        return route.fulfill({ json: rows });
      }
      return route.fulfill({ json: single ? null : [], headers: { 'content-range': '0-0/0' } });
    }
    if (url.origin === base && url.pathname.startsWith('/api/')) {
      const p = url.pathname + ':' + (url.searchParams.get('path') || '');
      log.api[p] = (log.api[p] || 0) + 1;
      try {
        const r = await route.fetch({ url: 'https://vinall-lab.vercel.app' + url.pathname + url.search });
        const s = r.status(); if (s !== 200) log.apiBad[p + ':' + s] = (log.apiBad[p + ':' + s] || 0) + 1;
        if (s === 200 && url.searchParams.get('path') === 'upc') { try { if (JSON.parse(await r.text()).failed) log.apiBad[p + ':failed'] = (log.apiBad[p + ':failed'] || 0) + 1; } catch (e) {} }
        return route.fulfill({ response: r });
      } catch (e) { log.apiBad[p + ':ERR'] = (log.apiBad[p + ':ERR'] || 0) + 1; return route.fulfill({ status: 502, json: {} }); }
    }
    if (/mzstatic\.com|dzcdn\.net|deezer\.com|scdn\.co/.test(url.hostname)) {
      log.img[url.hostname.replace(/^is\d+-ssl\./, 'is-ssl.')] = (log.img[url.hostname.replace(/^is\d+-ssl\./, 'is-ssl.')] || 0) + 1;
      const k = url.pathname; log.imgSeen[k] = (log.imgSeen[k] || 0) + 1;
      if (SLOW) await sleep(SLOW);
      return route.continue();
    }
    if (url.origin === base || /apple\.com/.test(url.hostname)) return route.continue();
    return route.fulfill({ status: 204, body: '' });
  });
  await ctx.addInitScript(([u, albums, tracks, rights]) => {
    if (sessionStorage.getItem('as-seeded')) return; sessionStorage.setItem('as-seeded', '1');
    const now = Math.floor(Date.now() / 1000);
    localStorage.setItem('sb-obqwjntjlyuawmybkddm-auth-token', JSON.stringify({ access_token: 'test.' + btoa(JSON.stringify({ sub: u.id, exp: now + 3600 })) + '.x', token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, refresh_token: 'test', user: u }));
    localStorage.setItem('vinall_local_owner', u.id);
    localStorage.setItem('crate_onboard_v1', JSON.stringify({ v: 3, f: 2, done: true, at: Date.now(), step: 99 }));
    localStorage.setItem('vinall_ui2', '1'); localStorage.setItem('vinall_onb2', '0'); localStorage.setItem('vinall_rights', rights);
    localStorage.setItem('vinall_policy_seen', '1.11'); localStorage.setItem('vinall_sfx', '0');
    const rec = {}; albums.forEach((c, i) => { rec[c.id] = Object.assign({}, c, { score: 40 + (i * 13) % 60, ratedAt: Date.now() - (i + 1) * 36e5 }); });
    localStorage.setItem('crate_albums_v1', JSON.stringify(rec));
    const songs = {}, liked = {}, cal = { v: 1, d: {}, w: {}, m: {}, r: {} };
    tracks.forEach((t, i) => {
      songs[t.id] = { id: t.id, name: t.name, artist: t.artist, artistId: '', albumId: t.albumId, albumName: t.album, art: t.art, score: 30 + (i * 17) % 70, savedAt: Date.now() - i * 36e5, ratedAt: Date.now() - i * 36e5 };
      if (i % 8 === 0) liked[t.id] = Object.assign({}, songs[t.id], { likedAt: Date.now() - i * 36e5 });
      if (i < 40) { const d = new Date(Date.now() - i * 864e5); const k = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); cal.d[k] = { s: { id: t.id, name: t.name, artist: t.artist, album: t.album, art: t.art }, at: Date.now() - i * 864e5 }; }
    });
    localStorage.setItem('crate_songs_v1', JSON.stringify(songs));
    localStorage.setItem('crate_liked_songs_v1', JSON.stringify(liked));
    localStorage.setItem('crate_calendar_v1', JSON.stringify(cal));
  }, [USER, OWN, TR, RIGHTS]);
  return ctx;
}

// In the page: sleeves inside the viewport (and inside open modals), classified.
const COUNT = () => {
  const CAT = /mzstatic\.com|dzcdn\.net|cdn-images\.deezer|i\.scdn\.co/;
  const out = { ok: 0, pending: 0, orphan: 0, broken: 0, ex: [] };
  document.querySelectorAll('img').forEach(im => {
    const r = im.getBoundingClientRect();
    if (r.width < 24 || r.height < 24 || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) return;
    const src = im.getAttribute('src') || '';
    const hook = im.hasAttribute('data-dz') || im.hasAttribute('data-cover-key') || !!im.closest('[data-rate]');
    const sleeve = CAT.test(src) || /sleeve-blank/.test(src) || hook || /\b(art|cover|sleeve)\b/i.test(im.className) || (!src && !!im.closest('.card,[class*="art"],[class*="sleeve"],[class*="cover"]'));
    if (!sleeve || /^data:/.test(src)) return;
    let el = im; while (el && el !== document.body) { const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0) return; el = el.parentElement; }
    const cls = CAT.test(im.currentSrc || src) && im.complete && im.naturalWidth > 0 ? 'ok'
      : CAT.test(src) && im.complete && im.naturalWidth === 0 ? 'broken'
      : CAT.test(src) && !im.complete ? 'pending'
      : hook ? 'pending' : 'orphan';
    out[cls]++;
    if (cls !== 'ok' && out.ex.length < 4) { const p = im.closest('[id],[class]'); out.ex.push(cls + ' ' + (im.id || im.className || '') + ' in ' + (p ? (p.id || String(p.className).slice(0, 30)) : '?') + ' src=' + src.slice(0, 50)); }
  });
  return out;
};
const pct = o => { const n = o.ok + o.pending + o.orphan + o.broken; return n ? Math.round(1000 * o.ok / n) / 10 : null; };
const add = (a, b) => { for (const k of ['ok', 'pending', 'orphan', 'broken']) a[k] += b[k]; a.ex.push(...b.ex.slice(0, 2)); return a; };
const zero = () => ({ ok: 0, pending: 0, orphan: 0, broken: 0, ex: [] });

const VIEWS = [
  ['home', `setMode('home')`],
  ['foryou', `setMode('foryou')`],
  ['ratings', `setMode('albums')`, 'scroll'],
  ['songs', `setMode('songs')`, 'scroll'],
  ['liked', `setMode('liked')`, 'scroll'],
  ['favourites', `setMode('favourites')`],
  ['yourmusic', `setMode('yourmusic')`],
  ['profile', `setMode('profile')`],
  ['other', `viewUserProfile('${OTHER_ID}')`, 'scroll'],
  ['album', `openAlbum(JSON.parse(localStorage.getItem('crate_albums_v1'))[${JSON.stringify(OWN[4].id)}])`],
  ['calendar', `setMode('profile'); window.Cal && Cal.open()`],
  ['games', `setMode('games')`],
  ['rate', `setMode('rate')`]
];
async function view(page, v, dwell) {
  await page.evaluate(code => {
    document.querySelectorAll('.modal.open').forEach(m => m.classList.remove('open'));
    try { window.Cal && Cal.isOpen && Cal.isOpen() && Cal.close(); } catch (e) {}
    if (location.search) history.replaceState(history.state, '', location.pathname);
    scrollTo(0, 0);
    try { (0, eval)(code); } catch (e) { window.__vErr = String(e); }
  }, v[1]);
  await page.waitForTimeout(dwell);
  const first = await page.evaluate(COUNT);
  if (v[2] !== 'scroll') return first;
  const acc = Object.assign(zero(), first), h = Math.min(await page.evaluate(() => document.documentElement.scrollHeight), 12000);
  for (let y = 800; y < h; y += 800) { await page.evaluate(y => scrollTo(0, y), y); await page.waitForTimeout(250); add(acc, await page.evaluate(COUNT)); }
  return acc;
}
async function scan(page, dwell) {
  const res = {};
  for (const v of VIEWS) { const o = await view(page, v, dwell); res[v[0]] = o; }
  const all = Object.values(res).reduce((a, b) => add(a, b), zero());
  return { all: pct(all), counts: { ok: all.ok, pending: all.pending, orphan: all.orphan, broken: all.broken }, views: Object.fromEntries(Object.entries(res).map(([k, v]) => [k, pct(v) + '% ' + v.ok + '/' + (v.ok + v.pending + v.orphan + v.broken) + (v.orphan ? ' orphan' + v.orphan : '') + (v.broken ? ' broken' + v.broken : '')])), ex: all.ex.slice(0, 12) };
}

const build = exportRev(REV);
const { server, base } = await serve(build.root);
const browser = await webkit.launch();
const log = { apple: 0, a403: 0, api: {}, apiBad: {}, img: {}, imgSeen: {}, t0: Date.now() };
const ctx = await context(browser, base, log);
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e.message).slice(0, 140)));
const out = { build: build.label, rights: RIGHTS, albums: OWN.length, songs: TR.length, cold: [] };
const crateCov = () => page.evaluate(crate => {
  if (!(window.Rights && Rights.ON)) return null; let n = 0; crate.forEach(c => { if (Rights.cachedArtwork(c.artist, c.name)) n++; });
  let ls = 0, art2 = 0; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); ls += k.length + (localStorage.getItem(k) || '').length; if (/^am1:art2:/.test(k)) art2++; }
  return { pct: Math.round(1000 * n / crate.length) / 10, lsKB: Math.round(ls * 2 / 1024), art2, st: Rights._q ? (({ sent, batched, hits, idb, wipes }) => ({ sent, batched, hits, idb, wipes }))(Rights._q()) : null };
}, OWN);
try {
  await page.goto(base + '/', { waitUntil: 'commit' });
  await page.waitForFunction(() => document.readyState === 'complete' && window.setMode, null, { timeout: 90000 });
  await page.evaluate(() => { try { closeAuth && closeAuth(true); } catch (e) {} });
  if (args.includes('--first')) {   // first screen: Ratings opened at load, visible sleeves at 1/2/3/5/8 s
    await page.evaluate(() => setMode('albums')); out.first = {};
    for (const t of [1, 2, 3, 5, 8]) { const w = t * 1000 - (Date.now() - log.t0); if (w > 0) await page.waitForTimeout(w); out.first[t + 's'] = pct(await page.evaluate(COUNT)); }
    console.log(JSON.stringify({ build: build.label, loadedAt: out.loadedAt, first: out.first })); await ctx.close(); await browser.close(); server.close(); process.exit(0);
  }
  for (const s of CHECKS) {
    const w = s * 1000 - (Date.now() - log.t0); if (w > 0) await page.waitForTimeout(w);
    const r = await scan(page, 700);
    out.cold.push(Object.assign({ s, at: Math.round((Date.now() - log.t0) / 1000), crate: await crateCov(), apple: log.apple, a403: log.a403, apiBad: Object.assign({}, log.apiBad) }, r));
    console.error(JSON.stringify(out.cold.at(-1)));
  }
  if (opt('missing', null)) fs.writeFileSync(opt('missing'), JSON.stringify(await page.evaluate(crate => crate.filter(c => !Rights.cachedArtwork(c.artist, c.name)).map(c => [c.artist, c.name, c.id]), OWN)));
  // Repeat navigation: Ratings -> album -> back, three times; sleeves visible 350 ms after each return (past the 280 ms fade).
  const img0 = Object.values(log.imgSeen).reduce((a, b) => a + b, 0);
  out.renav = [];
  for (let i = 0; i < 3; i++) {
    await view(page, ['ratings', `setMode('albums')`], 600); await page.evaluate(() => scrollTo(0, 1600)); await page.waitForTimeout(400); await view(page, VIEWS[9], 600);
    await page.evaluate(() => setMode('albums')); await page.waitForTimeout(350);
    out.renav.push(pct(await page.evaluate(COUNT))); if (DIAG) console.error('RENAV', await page.evaluate(() => JSON.stringify({ mode: window.currentMode, y: scrollY, h: document.documentElement.scrollHeight, imgs: document.querySelectorAll('#albums-grid img').length, r0: (b => b && [Math.round(b.top), Math.round(b.width)])(document.querySelector('#albums-grid img') && document.querySelector('#albums-grid img').getBoundingClientRect()), hid: (() => { let el = document.querySelector('#albums-grid img'); while (el && el !== document.body) { const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0) return (el.id || el.className) + ':' + cs.visibility + cs.display + cs.opacity; el = el.parentElement; } return 'none'; })(), vis: getComputedStyle(document.getElementById('view-albums')).display + '/' + getComputedStyle(document.getElementById('view-albums')).opacity })));
  }
  out.renavImgRequests = Object.values(log.imgSeen).reduce((a, b) => a + b, 0) - img0;
  // Warm: reload (localStorage, IndexedDB and HTTP cache kept), every view at 400 ms.
  log.t0 = Date.now(); const a0 = log.apple;
  await page.reload({ waitUntil: 'commit' });
  await page.waitForFunction(() => document.readyState === 'complete' && window.setMode, null, { timeout: 90000 });
  await page.waitForTimeout(800);
  out.warm = Object.assign({ apple: log.apple - a0 }, await scan(page, 400));
  console.error('warm', JSON.stringify(out.warm));
} finally {
  out.net = { apple: log.apple, a403: log.a403, api: log.api, apiBad: log.apiBad, img: log.img, imgDup: Object.values(log.imgSeen).filter(n => n > 1).length };
  out.errors = errs.slice(0, 6);
  await ctx.close(); await browser.close(); server.close();
}
console.log(JSON.stringify(out, null, 1));
