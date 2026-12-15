// Artwork reliability, measured (1.0.2 perf overhaul). Run BEFORE and AFTER an artwork change, same flags.
//
//   node perf/artwork-live.mjs [--rev <sha|.>]... [--rights apple|deezer] [--runs 3] [--gap 65]
//        [--replay <store.json>] [--upcfail 0.4] [--checks 5,10,30,60] [--truth <truth.json>] [--diag]
//
// WebKit at 393x852 DPR 3, service workers blocked (as in the native app). Signed in with a fixture
// session; Supabase is mocked. Builds are served from `git archive <rev>` by a local static server with
// Vercel's caching. Runs are interleaved per build (A1 B1 A2 B2 ...).
//
// LIVE (no --replay): Apple (itunes.apple.com, mzstatic) and /api/* (proxied to vinall-lab.vercel.app) are
// real, so numbers include Apple's real limit and the edge caches' state at that moment: not reproducible.
// REPLAY (--replay store.json): every Apple and /api answer comes from the store at fixed latency
// (Apple 250 ms, /api 200 ms); a URL not in the store is fetched live once and added (reported as `miss`).
// Apple's ~20/minute is simulated: a 21st call inside a rolling minute gets 403, as Apple answers.
// Sleeve images are a local PNG (a sleeve "shows" when the app put a real catalogue URL on it).
// --upcfail f: a fixed (hashed) fraction f of barcode URLs fail their FIRST ask the way a cold edge does
// under Deezer's quota (200, entry null, failed:true): the app must recover.
//
// Crate (perf/deezer-crate.json, public Deezer chart + classics): the person's own 90 records, of which
// every 7th is Spotify-era (base62 id, i.scdn.co sleeve) and every 11th has no sleeve stored; the last 30
// are ANOTHER user's public ratings (Deezer sleeves), shown on their profile.
//   crate%     own records whose Apple sleeve the app knows (Rights.cachedArtwork), of the Apple-resolvable
//              ones when --truth is given (perf/truth.mjs output), else of all
//   onscreen   sleeve <img>s inside the viewport showing a real sleeve, per view: home, the Ratings grid
//              scrolled top to bottom, the other user's profile scrolled
//   wrong      sleeves whose Apple record (from the store) disagrees with the record's title/artist
import { webkit } from 'playwright';
import http from 'node:http'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import crypto from 'node:crypto';
import { execSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), repo = path.resolve(here, '../..');
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const revs = args.flatMap((a, i) => a === '--rev' ? [args[i + 1]] : []); if (!revs.length) revs.push('.');
const GAP = +opt('gap', 65) * 1000, RIGHTS = opt('rights', 'apple'), RUNS = +opt('runs', 1);
const CHECKS = (opt('checks', '5,10,30,60')).split(',').map(Number);
const STORE_F = opt('replay', null), UPCFAIL = +opt('upcfail', 0), DIAG = args.includes('--diag');
const TRUTH = opt('truth', null) ? JSON.parse(fs.readFileSync(opt('truth'), 'utf8')) : null;
const STORE = STORE_F && fs.existsSync(STORE_F) ? JSON.parse(fs.readFileSync(STORE_F, 'utf8')) : {};
const PNG = fs.readFileSync(path.join(repo, 'assets/icons/icon-512.png'));
const SRC = JSON.parse(fs.readFileSync(path.join(here, 'deezer-crate.json'), 'utf8'));
const B62 = i => ('0' + (1e9 + i * 7919).toString(36) + 'AbCdEfGhIjKlMnOpQrStUv').slice(0, 22);
const OWN = SRC.slice(0, 90).map((c, i) => {
  if (i % 7 === 3) return Object.assign({}, c, { id: B62(i), artistId: '', art: 'https://i.scdn.co/image/ab67616d0000b273' + (c.art.match(/cover\/([0-9a-f]{24})/) || [, '0'.repeat(24)])[1] + 'ffff' });
  if (i % 11 === 5) return Object.assign({}, c, { art: '' });
  return c;
});
const OTHER = SRC.slice(90, 120);
const OTHER_ID = '00000000-0000-4000-8000-0000000000b2';
const resolvable = c => !TRUTH || !!TRUTH[SRC.find(s => s.name === c.name && s.artist === c.artist)?.id];

function exportRev(rev) {
  if (rev === '.') return { label: 'worktree', root: repo };
  const sha = execSync('git rev-parse --short ' + rev, { cwd: repo }).toString().trim();
  const dir = path.join(os.tmpdir(), 'vinall-aw-' + sha);
  if (!fs.existsSync(path.join(dir, 'index.html'))) { fs.mkdirSync(dir, { recursive: true }); execSync(`git -C "${repo}" archive ${sha} index.html assets sw.js manifest.webmanifest | tar -x`, { cwd: dir }); }
  return { label: sha, root: dir };
}
function serve(root) {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.wav': 'audio/wav' };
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
const ME = '00000000-0000-4000-8000-0000000000a1';
const USER = { id: ME, email: 'p@example.test', aud: 'authenticated', role: 'authenticated', created_at: '2026-01-01T00:00:00Z', user_metadata: { age_band: 'adult', first_name: 'Perf' } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const hashFrac = s => parseInt(crypto.createHash('md5').update(s).digest('hex').slice(0, 6), 16) / 0xffffff;
let storeDirty = false;

async function replayed(route, key, liveUrl, ms) {
  let hit = STORE[key];
  if (!hit) {
    try { const r = await route.fetch({ url: liveUrl }); hit = { s: r.status(), b: await r.text() }; } catch (e) { hit = { s: 502, b: '{}' }; }
    if (hit.s === 200) { STORE[key] = hit; storeDirty = true; }
    route.__miss = true;
  } else await sleep(ms);
  return route.fulfill({ status: hit.s, body: hit.b, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' } });
}

async function context(browser, base, log, state) {
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 3, hasTouch: true, serviceWorkers: 'block' });
  await ctx.routeWebSocket('**/*', s => s.close());
  const upcAsked = new Set(), stamps = [];
  await ctx.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url());
    const t = ((Date.now() - log.t0) / 1000).toFixed(1);
    if (state.offline && url.origin !== base) return route.abort('internetdisconnected');
    if (url.hostname === 'itunes.apple.com') {
      log.apple.push(Date.now()); if (DIAG) console.error('APPLE', t, decodeURIComponent(url.pathname + url.search).slice(0, 150));
      if (!STORE_F) return route.continue();
      const now = Date.now(); while (stamps.length && now - stamps[0] >= 60000) stamps.shift();
      stamps.push(now); if (stamps.length > 20) { log.a403++; return route.fulfill({ status: 403, body: '' }); }
      const key = url.pathname + '?' + [...url.searchParams].filter(([k]) => k !== 'country').map(([k, v]) => k + '=' + v).sort().join('&');
      const r = await replayed(route, 'A ' + key, url.toString(), 250); if (route.__miss) log.miss++; return r;
    }
    if (url.hostname.endsWith('supabase.co')) {
      const single = req.headers().accept?.includes('object+json');
      if (url.pathname === '/auth/v1/user') return route.fulfill({ json: USER });
      if (url.pathname.startsWith('/auth/')) return route.fulfill({ json: {} });
      const q = url.search;
      if (url.pathname === '/rest/v1/profiles') {
        const other = q.includes(OTHER_ID);
        const row = other ? { id: OTHER_ID, username: 'other', bio: '', avatar_url: '', top3: [], ratings_visibility: 'public', created_at: '2026-01-01T00:00:00Z' } : { id: ME, username: 'perf', top3: [], discs: 100, ratings_visibility: 'public' };
        return route.fulfill({ json: single ? row : [row] });
      }
      if (url.pathname === '/rest/v1/ratings' && q.includes(OTHER_ID) && !/range|offset=1000/.test(q) && req.method() === 'GET') {
        const from = +(req.headers().range || '0-').split('-')[0] || 0;
        const rows = from ? [] : OTHER.map((c, i) => ({ kind: 'album', item_id: c.id, user_id: OTHER_ID, data: Object.assign({}, c, { score: 50 + i, ratedAt: Date.now() - i * 864e5 }) }));
        return route.fulfill({ json: rows });
      }
      return route.fulfill({ json: single ? null : [], headers: { 'content-range': '0-0/0' } });
    }
    if (url.origin === base && url.pathname.startsWith('/api/')) {
      log.api.push(url.pathname + '?' + (url.searchParams.get('path') || '')); if (DIAG) console.error('API', t, decodeURIComponent(url.pathname + url.search).slice(0, 120));
      const live = 'https://vinall-lab.vercel.app' + url.pathname + url.search;
      if (url.searchParams.get('path') === 'upc' && UPCFAIL && !upcAsked.has(url.search) && hashFrac(url.search) < UPCFAIL) {
        upcAsked.add(url.search); log.upcFailed++;
        await sleep(STORE_F ? 200 : 600);
        const dz = (url.searchParams.get('dz') || '').split(',').filter(Boolean), na = JSON.parse(url.searchParams.get('na') || '[]');
        return route.fulfill({ json: { dz: Object.fromEntries(dz.map(d => [d, null])), na: na.map(() => null), failed: true }, headers: { 'cache-control': 'no-store' } });
      }
      upcAsked.add(url.search);
      if (STORE_F && req.method() === 'GET') { const r = await replayed(route, 'P ' + url.pathname + url.search, live, 200); if (route.__miss) log.miss++; return r; }
      try { const r = await route.fetch({ url: live }); return route.fulfill({ response: r }); } catch (e) { return route.fulfill({ status: 502, json: {} }); }
    }
    if (/mzstatic\.com|dzcdn\.net|deezer\.com|scdn\.co/.test(url.hostname)) {
      log.img.push(url.hostname);
      if (STORE_F) return route.fulfill({ status: 200, body: PNG, headers: { 'content-type': 'image/png', 'cache-control': 'max-age=31536000' } });
      return route.continue();
    }
    if (url.origin === base || /apple\.com/.test(url.hostname)) return route.continue();
    return route.fulfill({ status: 204, body: '' });
  });
  await ctx.addInitScript(([u, crate, rights]) => {
    if (sessionStorage.getItem('aw-seeded')) return; sessionStorage.setItem('aw-seeded', '1');
    const now = Math.floor(Date.now() / 1000);
    localStorage.setItem('sb-obqwjntjlyuawmybkddm-auth-token', JSON.stringify({ access_token: 'test.' + btoa(JSON.stringify({ sub: u.id, exp: now + 3600 })) + '.x', token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, refresh_token: 'test', user: u }));
    localStorage.setItem('vinall_local_owner', u.id);
    localStorage.setItem('crate_onboard_v1', JSON.stringify({ v: 3, f: 2, done: true, at: Date.now(), step: 99 }));
    localStorage.setItem('vinall_ui2', '1'); localStorage.setItem('vinall_onb2', '0'); localStorage.setItem('vinall_rights', rights);
    localStorage.setItem('vinall_policy_seen', '1.10'); localStorage.setItem('vinall_sfx', '0');
    const rec = {};
    crate.forEach((c, i) => { rec[c.id] = Object.assign({}, c, { score: 40 + (i * 13) % 60, ratedAt: Date.now() - (i + 1) * 864e5 }); });
    localStorage.setItem('crate_albums_v1', JSON.stringify(rec));
  }, [USER, OWN, RIGHTS]);
  return ctx;
}

// In the page: classify every sleeve <img> currently inside the viewport; also report the catalogue urls shown.
const COUNT = () => {
  const ART = /mzstatic\.com|dzcdn\.net|cdn-images\.deezer|i\.scdn\.co|sleeve-blank/;
  const out = { ok: 0, blank: 0, why: {}, shown: [] };
  document.querySelectorAll('img').forEach(im => {
    const r = im.getBoundingClientRect();
    if (r.width < 24 || r.height < 24 || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) return;
    const src = im.getAttribute('src') || '';
    const sleeve = ART.test(src) || im.hasAttribute('data-cover-key') || im.hasAttribute('data-dz') || im.classList.contains('art') || (!src && im.closest('.card,[data-rate]'));
    if (!sleeve) return;
    let el = im, hidden = false; while (el && el !== document.body) { const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0) { hidden = true; break; } el = el.parentElement; }
    const real = /mzstatic\.com|dzcdn\.net|cdn-images\.deezer|i\.scdn\.co/.test(im.currentSrc || src) && im.complete && im.naturalWidth > 0;
    if (real && !hidden) { out.ok++; out.shown.push(im.currentSrc || src); return; }
    const why = !src ? 'nosrc' : /sleeve-blank/.test(src) ? 'blank' : !im.complete ? 'loading' : im.naturalWidth === 0 ? 'broken' : hidden ? 'hidden' : 'other';
    out.blank++; out.why[why] = (out.why[why] || 0) + 1;
  });
  return out;
};
const KNOWN = () => {   // offline: sleeves whose src is a real catalogue url (shown from the WebView's HTTP cache on a device)
  let k = 0, n = 0;
  document.querySelectorAll('#albums-grid img.art').forEach(im => { const r = im.getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight) return; n++; if (/mzstatic\.com|dzcdn\.net|cdn-images\.deezer/.test(im.getAttribute('src') || '')) k++; });
  return n ? Math.round(1000 * k / n) / 10 : null;
};
const add = (a, b) => { a.ok += b.ok; a.blank += b.blank; for (const k in b.why) a.why[k] = (a.why[k] || 0) + b.why[k]; a.shown.push(...b.shown); return a; };
const zero = () => ({ ok: 0, blank: 0, why: {}, shown: [] });
const pct = o => o.ok + o.blank ? Math.round(1000 * o.ok / (o.ok + o.blank)) / 10 : null;

async function scroller(page) {
  const acc = zero(), h = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < h; y += 800) { await page.evaluate(y => scrollTo(0, y), y); await page.waitForTimeout(350); add(acc, await page.evaluate(COUNT)); }
  return acc;
}
async function scan(page, dwell = 700) {
  const res = {};
  const go = async (fn, arg) => { await page.evaluate(([fn, arg]) => { document.querySelectorAll('.modal.open').forEach(m => m.classList.remove('open')); if (fn === 'other') viewUserProfile(arg); else { if (location.search) history.replaceState(history.state, '', location.pathname); setMode(fn); } scrollTo(0, 0); }, [fn, arg]); await page.waitForTimeout(dwell); };
  await go('home'); res.home = await page.evaluate(COUNT);
  await go('albums'); res.albums = await scroller(page);
  await go('other', OTHER_ID); res.other = await scroller(page);
  return res;
}
const coverage = (crate) => {
  if (!(window.Rights && Rights.ON)) return null;
  let n = 0; crate.forEach(c => { if (Rights.cachedArtwork(c.artist, c.name)) n++; }); return { n, of: crate.length };
};
// Wrong sleeves: an Apple artwork url shown for a record whose Apple collection (from the store) is a different record.
const fold = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').replace(/ - .*$/, '').replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '');
let ARTIDX = null;
function artIndex() {
  if (ARTIDX) return ARTIDX; ARTIDX = {};
  for (const [k, v] of Object.entries(STORE)) { if (!k.startsWith('A ')) continue; try { for (const r of JSON.parse(v.b).results || []) if (r.artworkUrl100 && r.collectionName) ARTIDX[r.artworkUrl100.replace(/\/[^/]+$/, '')] = { n: r.collectionName, a: r.artistName }; } catch (e) {} }
  return ARTIDX;
}
async function wrongSleeves(page) {
  if (!STORE_F || RIGHTS !== 'apple') return null;
  const pairs = await page.evaluate(crate => crate.map(c => [c.name, c.artist, Rights.cachedArtwork(c.artist, c.name) || '']), OWN.concat(OTHER));
  const idx = artIndex(), bad = [];
  for (const [n, a, u] of pairs) {
    if (!u) continue; const m = idx[u.replace(/\/[^/]+$/, '')]; if (!m) continue;
    const tn = fold(n), mn = fold(m.n), ta = fold(a.split(/\s*,\s*/)[0]), ma = fold(m.a);
    const titleOk = tn === mn || (tn.length > 3 && mn.length > 3 && (tn.startsWith(mn) || mn.startsWith(tn)));
    const artOk = ma.includes(ta) || ta.includes(ma);
    if (!titleOk || !artOk) bad.push(a + ' — ' + n + '  =>  ' + m.a + ' — ' + m.n);
  }
  return bad;
}

async function runBuild(browser, build, runNo) {
  const { server, base } = await serve(build.root);
  const log = { apple: [], api: [], img: [], a403: 0, miss: 0, upcFailed: 0, t0: Date.now() }, state = { offline: false };
  const out = { build: build.label, run: runNo, rights: RIGHTS, mode: STORE_F ? 'replay' : 'live', upcfail: UPCFAIL };
  const ctx = await context(browser, base, log, state);
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', e => errs.push(String(e.message).slice(0, 140)));
  const ownR = OWN.filter(resolvable);
  try {
    await page.goto(base + '/', { waitUntil: 'commit' });
    await page.waitForFunction(() => document.readyState === 'complete' && window.setMode, null, { timeout: 60000 });
    await page.evaluate(() => { try { closeAuth && closeAuth(true); } catch (e) {} });
    out.cold = [];
    for (const s of CHECKS) {
      const w = s * 1000 - (Date.now() - log.t0); if (w > 0) await page.waitForTimeout(w);
      const cov = await page.evaluate(coverage, ownR);
      const views = await scan(page), all = Object.values(views).reduce(add, zero());
      out.cold.push({ s, crate: cov && Math.round(1000 * cov.n / cov.of) / 10, onscreen: pct(all), why: all.why, views: Object.fromEntries(Object.entries(views).map(([k, v]) => [k, pct(v)])), apple: log.apple.length, a403: log.a403, api: log.api.length });
      console.error(build.label, runNo, 'cold', JSON.stringify(out.cold.at(-1)));
      if (DIAG) console.error('Q', JSON.stringify(await page.evaluate(() => window.Rights && Rights._q ? Rights._q() : null)));
    }
    out.wrong = await wrongSleeves(page);
    if (DIAG) console.error('MISSING', JSON.stringify(await page.evaluate(crate => crate.filter(c => window.Rights && !Rights.cachedArtwork(c.artist, c.name)).map(c => c.artist + ' — ' + c.name + ' [' + (c.art ? c.art.replace(/^https:\/\/([^/]+).*/, '$1') : 'no art') + ']'), ownR), null, 1));
    // Warm: reload in the same context (localStorage kept). On-screen at 1.5 s, Ratings grid first screen + home.
    const a0 = log.apple.length; log.t0 = Date.now();
    await page.reload({ waitUntil: 'commit' });
    await page.waitForFunction(() => document.readyState === 'complete' && window.setMode, null, { timeout: 60000 });
    await page.evaluate(() => { setMode('albums'); scrollTo(0, 0); });
    // 1.5 s after load, and never inside the view's 280 ms fade-in (an opacity-0 ancestor would count as blank).
    await page.waitForTimeout(Math.max(1500 - (Date.now() - log.t0), 400));
    const first = await page.evaluate(COUNT);
    out.warm = { at: Math.round((Date.now() - log.t0) / 100) / 10, onscreen: pct(first), why: first.why };
    const views = await scan(page), all = Object.values(views).reduce(add, zero());
    Object.assign(out.warm, { after: pct(all), views: Object.fromEntries(Object.entries(views).map(([k, v]) => [k, pct(v)])), apple: log.apple.length - a0 });
    console.error(build.label, runNo, 'warm', JSON.stringify(out.warm));
    // Offline: everything but the app's own files refused, reload. Which grid sleeves still carry a real url.
    state.offline = true;
    await page.reload({ waitUntil: 'commit' });
    await page.waitForFunction(() => document.readyState === 'complete' && window.setMode, null, { timeout: 60000 });
    await page.evaluate(() => { setMode('albums'); scrollTo(0, 0); });
    await page.waitForTimeout(1500);
    out.offline = { gridKnown: await page.evaluate(KNOWN) };
    console.error(build.label, runNo, 'offline', JSON.stringify(out.offline));
  } finally {
    out.net = { apple: log.apple.length, a403: log.a403, api: log.api.length, miss: log.miss, upcFailed: log.upcFailed };
    out.errors = errs.slice(0, 5); await ctx.close(); server.close();
  }
  return out;
}

const browser = await webkit.launch();
const builds = revs.map(exportRev);
for (let run = 1; run <= RUNS; run++) for (let i = 0; i < builds.length; i++) {
  if (run > 1 || i) { const g = STORE_F ? 2000 : GAP; console.error('waiting ' + g / 1000 + ' s'); await sleep(g); }
  console.log(JSON.stringify(await runBuild(browser, builds[i], run)));
  if (storeDirty && STORE_F) { fs.writeFileSync(STORE_F, JSON.stringify(STORE)); storeDirty = false; }
}
await browser.close();
