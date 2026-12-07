// Repeatable latency measurement for VINALL (W8). Chromium/Edge, 390x844,
// 4x CPU throttle, signed in with fixtures, every network call mocked with a
// fixed delay so two builds see identical "servers".
//
//   cd scripts
//   $env:CHROME_PATH="C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"
//   node perf/measure.mjs [--rev <sha|.>]... [--runs 5] [--delay 150] [--trace <dir>] [--out <file.json>]
//
// --rev . (default) measures the working tree; any other rev is exported with
// `git archive` into the OS temp dir (nothing checked out, .git untouched).
// Several --rev are interleaved per run (A1 B1 A2 B2 ...) so machine drift
// hits both builds alike. --trace writes one CDP trace per build (run 1) for
// DevTools > Performance > Load profile.
//
// Scenarios (all times in ms, clock read inside the page, stop = target
// present, then one rAF + setTimeout(0), i.e. after the frame that shows it):
//   firstPaint   navigationStart -> Home (#view-home with content) painted, signed in.
//                cold = new browser context (empty HTTP cache, seeded localStorage);
//                warm = reload in the same context (HTTP cache + app caches warm).
//   homeRevisit  tap Home (nav button .click()) from Arcade -> Home painted.
//                cold = first revisit after load; warm = second.
//   forYou       tap Discover -> first card's sleeve decoded and painted.
//                cold = first visit; warm = second visit (after Home).
//   rateSearch   type a query in Rate's search -> first result row painted.
//                Includes the app's 280 ms input debounce. cold = new query,
//                warm = the same query again (app's _searchCache).
//   profile      tap Profile -> own profile body painted (not the loading line).
//                cold = first visit; warm = second.
// Each timed step first asserts no sheet/layer is open; a contaminated run is
// reported and dropped, never recorded. Service workers are blocked (as in the
// suite and in the native app), so "warm" is HTTP cache + localStorage.
// Network: /api/* and supabase.co answer after --delay ms (default 150); the
// request count per step is reported alongside the time.
import { chromium } from '@playwright/test';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '..', '..');
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const revs = args.flatMap((a, i) => a === '--rev' ? [args[i + 1]] : []);
if (!revs.length) revs.push('.');
const RUNS = +opt('runs', 5), DELAY = +opt('delay', 150), TRACE = opt('trace', ''), OUT = opt('out', '');
const CHROME = process.env.CHROME_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';

// ---- builds -----------------------------------------------------------------
function exportRev(rev) {
  if (rev === '.') {
    const sha = execSync('git rev-parse --short HEAD', { cwd: repo }).toString().trim();
    const dirty = execSync('git status --porcelain -- index.html assets sw.js', { cwd: repo }).toString().trim();
    return { label: sha + (dirty ? '+wt' : ''), root: repo };
  }
  const sha = execSync('git rev-parse --short ' + rev, { cwd: repo }).toString().trim();
  const dir = path.join(os.tmpdir(), 'vinall-perf-' + sha);
  if (!fs.existsSync(path.join(dir, 'index.html'))) {
    fs.mkdirSync(dir, { recursive: true });
    execSync(`git archive ${sha} index.html assets sw.js manifest.webmanifest | tar -x -C "${dir.replace(/\\/g, '/')}"`, { cwd: repo });
  }
  return { label: sha, root: dir };
}

// Static server with Vercel's caching: ?v= assets immutable, the rest
// revalidated by ETag.
function serve(root) {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.ttf': 'font/ttf' };
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const file = path.resolve(root, '.' + (u.pathname === '/' ? '/index.html' : decodeURIComponent(u.pathname)));
    if (!file.startsWith(root + path.sep)) return res.writeHead(404).end();
    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) return res.writeHead(404).end();
      const etag = '"' + st.size.toString(36) + '-' + st.mtimeMs.toString(36) + '"';
      const cache = u.pathname.startsWith('/assets/') && u.searchParams.has('v') ? 'public, max-age=31536000, immutable' : 'public, max-age=0, must-revalidate';
      if (req.headers['if-none-match'] === etag) return res.writeHead(304, { ETag: etag, 'Cache-Control': cache }).end();
      res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': cache, ETag: etag });
      fs.createReadStream(file).pipe(res);
    });
  });
  return new Promise(r => server.listen(0, '127.0.0.1', () => r({ server, base: 'http://127.0.0.1:' + server.address().port })));
}

// ---- fixtures ---------------------------------------------------------------
const ME = '00000000-0000-4000-8000-000000000001';
const USER = { id: ME, email: 't@example.test', aud: 'authenticated', role: 'authenticated', created_at: '2026-01-01T00:00:00Z', user_metadata: { age_band: 'adult', first_name: 'Test' } };
const IMG = '/assets/icons/icon-512.png';
const album = id => ({ id: String(id), name: `Record ${id}`, album_type: 'album', release_date: '2025-01-01', artists: [{ id: '42', name: 'Test Artist' }], images: [{ url: IMG, width: 512, height: 512 }], tracks: { items: Array.from({ length: 16 }, (_, i) => ({ id: `${id}${i}`, name: `Song ${id}-${i}`, artists: [{ id: '42', name: 'Test Artist' }], preview_url: '/pm-preview.wav', duration_ms: 180000, track_number: i + 1 })) } });
const WAV = (() => { const size = 8000 * 30 * 2, w = Buffer.alloc(44 + size); w.write('RIFF'); w.writeUInt32LE(36 + size, 4); w.write('WAVEfmt ', 8); w.writeUInt32LE(16, 16); w.writeUInt16LE(1, 20); w.writeUInt16LE(1, 22); w.writeUInt32LE(8000, 24); w.writeUInt32LE(16000, 28); w.writeUInt16LE(2, 32); w.writeUInt16LE(16, 34); w.write('data', 36); w.writeUInt32LE(size, 40); return w; })();
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function mock(context, base, counter) {
  await context.routeWebSocket('**/*', s => s.close());
  await context.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url());
    const api = url.hostname.endsWith('supabase.co') || (url.origin === base && url.pathname.startsWith('/api/'));
    if (api) { counter.n++; await sleep(DELAY); }
    if (url.hostname.endsWith('supabase.co')) {
      const single = req.headers().accept?.includes('object+json');
      if (url.pathname === '/auth/v1/user') return route.fulfill({ json: USER });
      if (url.pathname.startsWith('/auth/')) return route.fulfill({ json: {} });
      if (url.pathname === '/rest/v1/profiles') {
        const row = { id: ME, username: 'tester', top3: [], discs: 100, lifetime_xp: 100, ratings_visibility: 'public', fav_artist: { id: '42', name: 'Test Artist' } };
        return route.fulfill({ json: single ? row : [row] });
      }
      if (url.pathname === '/rest/v1/crate_feed') return route.fulfill({ json: Array.from({ length: 20 }, (_, i) => ({ id: 'f' + i, user_id: 'u' + i, username: 'p' + i, album_id: String(100 + i), album_name: 'Record ' + (100 + i), album_artist: 'Test Artist', album_art: IMG, score: 80, created_at: '2026-12-01T00:00:00Z' })), headers: { 'content-range': '0-19/20' } });
      return route.fulfill({ json: single ? null : [], headers: { 'content-range': '0-0/0' } });
    }
    if (url.origin === base && url.pathname === '/api/catalogue') {
      const p = url.searchParams.get('path') || url.searchParams.get('endpoint') || '';
      const a = album(url.searchParams.get('id') || '100');
      let data = a;
      if (p.includes('search')) data = { albums: { items: Array.from({ length: 12 }, (_, i) => album(100 + i)) }, artists: { items: [{ id: '42', name: 'Test Artist', images: a.images }] }, tracks: { items: a.tracks.items } };
      if (p === 'chart-artists') data = { items: Array.from({ length: 24 }, (_, i) => ({ id: String(500 + i), name: 'Chart Artist ' + (i + 1), images: a.images })) };
      else if (p.startsWith('artist')) data = p.includes('albums') ? { items: Array.from({ length: 12 }, (_, i) => album(100 + i)) } : { id: '42', name: 'Test Artist', images: a.images };
      if (p === 'album-tracks') data = a.tracks;
      return route.fulfill({ json: data });
    }
    if (url.origin === base && url.pathname === '/api/preview') {
      const id = (url.searchParams.get('album') || '').match(/\d+/)?.[0] || '100';
      return route.fulfill({ json: { cover: IMG, tracks: Array.from({ length: 16 }, (_, i) => ({ id: `${id}${i}`, title: `Song ${id}-${i}`, artist: 'Test Artist', duration: 180, preview: '/pm-preview.wav' })) } });
    }
    if (url.origin === base && url.pathname === '/pm-preview.wav') return route.fulfill({ body: WAV, contentType: 'audio/wav' });
    if (api) return route.fulfill({ json: [] });
    if (url.origin !== base) return route.fulfill({ status: 200, body: '', contentType: 'text/plain' });
    return route.continue();
  });
  await context.addInitScript(u => {
    if (location.protocol !== 'http:') return;
    if (sessionStorage.getItem('pm-seeded')) return;
    sessionStorage.setItem('pm-seeded', '1');
    const now = Math.floor(Date.now() / 1000);
    localStorage.setItem('sb-cqfxyebejpkyhswolrwi-auth-token', JSON.stringify({ access_token: 'test.' + btoa(JSON.stringify({ sub: u.id, exp: now + 3600 })) + '.x', token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, refresh_token: 'test', user: u }));
    localStorage.setItem('vinall_local_owner', u.id);
    localStorage.setItem('crate_onboard_v1', JSON.stringify({ v: 3, done: true, at: Date.now(), step: 99 }));
    localStorage.setItem('vinall_ui2', '1');
    localStorage.setItem('vinall_policy_seen', '1.10');   // a returning account that has already seen the v1.10 notice (1.01)
    const records = {};
    for (let i = 100; i < 140; i++) records[i] = { id: String(i), name: `Record ${i}`, artist: 'Artist ' + (i % 9), artistId: String(40 + i % 9), art: '/assets/icons/icon-512.png', score: 50 + (i * 7) % 50, ratedAt: Date.now() - i * 864e5 };
    localStorage.setItem('crate_albums_v1', JSON.stringify(records));
  }, USER);
  // In-page helpers: `until(pred)` resolves at the first frame where pred()
  // holds, after that frame has been presented (rAF + setTimeout 0).
  await context.addInitScript(() => {
    const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
    window.__pm = {
      vis: el => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden',
      async until(pred, ms = 20000) { const s = performance.now(); while (!pred()) { if (performance.now() - s > ms) throw new Error('timeout'); await new Promise(r => requestAnimationFrame(r)); } await frame(); return performance.now(); },
      busy() { return [...document.querySelectorAll('.modal.open, .activity.open, .onb.open, #auth-modal.open, .onb2.open, #celebrate.show')].map(n => n.id || n.className).join(',') || (document.documentElement.classList.contains('layer-open') ? 'layer-open' : ''); },
      homeReady() { const h = document.getElementById('view-home'); return __pm.vis(h) && h.offsetHeight > 200 && !document.querySelector('#auth-modal.open'); },
      fyReady() { const img = document.querySelector('#view-foryou .fy-card[data-i="0"] .fy-main'); return __pm.vis(img) && img.complete && img.naturalWidth > 0; },
      profReady() { const b = document.getElementById('profile-body'); return __pm.vis(b) && b.children.length > 0 && !b.querySelector('.ld-line'); },
      homeAt: null,
      async tap(mode, ready) { const btn = document.querySelector('#modes button[data-mode="' + mode + '"]'); performance.mark('pm:' + mode + ':start'); const s = performance.now(); btn.click(); const e = await __pm.until(__pm[ready]); performance.mark('pm:' + mode + ':end'); return e - s; }
    };
    // Started before any app script runs, so a fast paint cannot be missed.
    __pm.homeAt = __pm.until(() => __pm.homeReady(), 60000);
  });
}

// ---- one run of one build -----------------------------------------------------
async function run(browser, build, trace) {
  const { server, base } = await serve(build.root);
  const counter = { n: 0 };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
  await mock(context, base, counter);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e.message).slice(0, 160)));
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const out = {}, reqs = {};
  const settle = async () => { await page.waitForTimeout(1500); const b = await page.evaluate(() => __pm.busy()); if (b) throw new Error('layer open before a timed step: ' + b); };
  const step = async (name, fn) => {
    counter.n = 0;
    try { out[name] = Math.round(await fn()); } catch (e) {
      if (process.env.PM_DEBUG) await page.screenshot({ path: path.join(os.tmpdir(), 'pm-fail-' + name + '.png') }).catch(() => {});
      throw new Error(name + ': ' + e.message.split('\n')[0]);
    }
    reqs[name] = counter.n;
  };
  const load = async name => step(name, async () => {
    await page.goto(base + '/', { waitUntil: 'commit' });
    return page.evaluate(() => __pm.homeAt);
  });
  try {
    if (trace) await browser.startTracing(page, { path: trace, screenshots: true });
    await load('firstPaint.cold');
    await settle();
    await page.evaluate(() => document.querySelector('#modes button[data-mode="games"]').click()); await settle();
    await step('homeRevisit.cold', () => page.evaluate(() => __pm.tap('home', 'homeReady'))); await settle();
    await page.evaluate(() => document.querySelector('#modes button[data-mode="games"]').click()); await settle();
    await step('homeRevisit.warm', () => page.evaluate(() => __pm.tap('home', 'homeReady'))); await settle();
    await step('forYou.cold', () => page.evaluate(() => __pm.tap('foryou', 'fyReady'))); await settle();
    await page.evaluate(() => document.querySelector('#modes button[data-mode="home"]').click()); await settle();
    await step('forYou.warm', () => page.evaluate(() => __pm.tap('foryou', 'fyReady'))); await settle();
    await step('profile.cold', () => page.evaluate(() => __pm.tap('profile', 'profReady'))); await settle();
    await page.evaluate(() => document.querySelector('#modes button[data-mode="home"]').click()); await settle();
    await step('profile.warm', () => page.evaluate(() => __pm.tap('profile', 'profReady'))); await settle();
    await page.evaluate(() => document.querySelector('#modes button[data-mode="rate"]').click()); await settle();
    await page.waitForFunction(() => !document.getElementById('search-input').disabled);
    const search = q => page.evaluate(async q => {
      const inp = document.getElementById('search-input');
      inp.value = ''; inp.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise(r => requestAnimationFrame(() => setTimeout(r, 50)));
      performance.mark('pm:search:start'); const s = performance.now();
      inp.value = q; inp.dispatchEvent(new Event('input', { bubbles: true }));
      const e = await __pm.until(() => __pm.vis(document.querySelector('.suggestion')) && document.getElementById('search-input').value === q);
      performance.mark('pm:search:end'); return e - s;
    }, q);
    await step('rateSearch.cold', () => search('record one'));
    await step('rateSearch.warm', async () => { await search('different'); return search('record one'); });
    await page.goto('about:blank');
    await load('firstPaint.warm');
  } finally {
    if (trace) await browser.stopTracing().catch(() => {});
    await context.close(); server.close();
  }
  return { out, reqs, errors };
}

// ---- main -------------------------------------------------------------------
const builds = revs.map(exportRev);
const browser = await chromium.launch({ executablePath: CHROME });
const version = browser.version();
if (TRACE) fs.mkdirSync(TRACE, { recursive: true });
const all = Object.fromEntries(builds.map(b => [b.label, []]));
const reqs = {}, errs = {};
for (let i = 0; i < RUNS; i++) {
  for (const b of builds) {
    try {
      const r = await run(browser, b, TRACE && i === 0 ? path.join(TRACE, b.label + '.json') : '');
      all[b.label].push(r.out); reqs[b.label] = r.reqs; if (r.errors.length) errs[b.label] = r.errors;
      process.stderr.write(`run ${i + 1} ${b.label} ${JSON.stringify(r.out)}\n`);
    } catch (e) { process.stderr.write(`run ${i + 1} ${b.label} DROPPED: ${e.message.split('\n')[0]}\n`); }
  }
}
await browser.close();
const med = xs => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[(s.length - 1) >> 1] + (s.length % 2 ? 0 : (s[s.length >> 1] - s[(s.length - 1) >> 1]) / 2) : NaN; };
const keys = Object.keys(Object.values(all).find(r => r.length)?.[0] || {});
const summary = {};
for (const b of builds) summary[b.label] = Object.fromEntries(keys.map(k => { const v = all[b.label].map(r => r[k]); return [k, { median: Math.round(med(v)), min: Math.min(...v), max: Math.max(...v), n: v.length, requests: reqs[b.label]?.[k] }]; }));
console.log(`\nVINALL perf  ${version}  390x844 dpr3  CPU 4x  mocks ${DELAY} ms  SW blocked  runs ${RUNS}\n`);
console.log('| scenario | ' + builds.map(b => b.label + ' median (min–max) · req').join(' | ') + ' |');
console.log('|---|' + builds.map(() => '---|').join(''));
for (const k of keys) console.log('| ' + k + ' | ' + builds.map(b => { const s = summary[b.label][k]; return `${s.median} (${s.min}–${s.max}) · ${s.requests}`; }).join(' | ') + ' |');
for (const [l, e] of Object.entries(errs)) console.log(`\npage errors in ${l}: ${[...new Set(e)].join(' / ')}`);
if (OUT) fs.writeFileSync(OUT, JSON.stringify({ version, runs: RUNS, delay: DELAY, builds: builds.map(b => b.label), summary, raw: all }, null, 2));
