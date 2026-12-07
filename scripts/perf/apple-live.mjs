// Zero Latency (1.01): the phone's real constraint, measured on the desktop.
// WebKit, Apple rights (as in the native app), LIVE iTunes Search API through
// the app's own 20-a-minute limiter, a signed-in account holding a real crate
// (perf/apple-crate.json: 27 records with Apple ids). Supabase is mocked
// (empty), /api/* is proxied to vinall-lab.vercel.app (chart-artists).
//
//   node perf/apple-live.mjs [--rev <sha|.>]... [--gap 65] [--swipe 2500] [--cards 24]
//
// Per build, in a fresh browser context:
//   cold    launch, open For You 3 s later; time to the first card, Apple calls
//           sent before it; then advance one card every --swipe ms for --cards
//           cards and count stalls (next card not there when the thumb arrives).
//   warm    reload in the same context (caches kept), open For You at 1 s.
//   tap     Rate search "in rainbows" -> first result's Preview resolve time.
// Builds are separated by --gap seconds so each starts with a fresh Apple
// minute (Apple's limit is per IP and shared with everything else on it).
import { webkit } from 'playwright';
import http from 'node:http'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { execSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), repo = path.resolve(here, '../..');
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const revs = args.flatMap((a, i) => a === '--rev' ? [args[i + 1]] : []); if (!revs.length) revs.push('.');
const GAP = +opt('gap', 65) * 1000, SWIPE = +opt('swipe', 2500), CARDS = +opt('cards', 24);
const CRATE0 = JSON.parse(fs.readFileSync(path.join(here, 'apple-crate.json'), 'utf8'));
// --crate apple (default: Apple ids) | deezer (same records under Deezer-era numeric ids: the name-resolution path)
//         | new (empty crate, onboarding artist picks with Deezer ids only)
const KIND = opt('crate', 'apple');
const CRATE = KIND === 'apple' ? CRATE0 : KIND === 'deezer' ? CRATE0.map((c, i) => Object.assign({}, c, { id: String(300000 + i * 7919), artistId: String(1000 + (i / 3 | 0)), art: '' })) : [];
const TASTE = KIND === 'new' ? [...new Set(CRATE0.map(c => c.artist))].slice(0, 5).map((n, i) => ({ id: String(2000 + i), name: n })) : null;

function exportRev(rev) {
  if (rev === '.') return { label: 'worktree', root: repo };
  const sha = execSync('git rev-parse --short ' + rev, { cwd: repo }).toString().trim();
  const dir = path.join(os.tmpdir(), 'vinall-al-' + sha);
  if (!fs.existsSync(path.join(dir, 'index.html'))) { fs.mkdirSync(dir, { recursive: true }); execSync(`git archive ${sha} index.html assets sw.js manifest.webmanifest | tar -x -C "${dir}"`, { cwd: repo }); }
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

async function context(browser, base, log) {
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 3, hasTouch: true, serviceWorkers: 'block' });
  await ctx.routeWebSocket('**/*', s => s.close());
  await ctx.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url());
    if (url.hostname === 'itunes.apple.com') { log.push({ t: Date.now(), u: url.pathname + url.search }); return route.continue(); }
    if (url.hostname.endsWith('supabase.co')) {
      const single = req.headers().accept?.includes('object+json');
      if (url.pathname === '/auth/v1/user') return route.fulfill({ json: USER });
      if (url.pathname.startsWith('/auth/')) return route.fulfill({ json: {} });
      if (url.pathname === '/rest/v1/profiles') { const row = { id: ME, username: 'perf', top3: [], discs: 100, ratings_visibility: 'public' }; return route.fulfill({ json: single ? row : [row] }); }
      return route.fulfill({ json: single ? null : [], headers: { 'content-range': '0-0/0' } });
    }
    if (url.origin === base && url.pathname.startsWith('/api/')) {
      try { const r = await route.fetch({ url: 'https://vinall-lab.vercel.app' + url.pathname + url.search }); return route.fulfill({ response: r }); } catch (e) { return route.fulfill({ status: 502, json: {} }); }
    }
    if (url.origin === base || /mzstatic\.com|apple\.com/.test(url.hostname)) return route.continue();
    return route.fulfill({ status: 204, body: '' });
  });
  await ctx.addInitScript(() => { window.__fyTraceOn = 1; });   // For You's opt-in trace (index.html fyTrace)
  await ctx.addInitScript(([u, crate, taste]) => {
    if (sessionStorage.getItem('al-seeded')) return; sessionStorage.setItem('al-seeded', '1');
    const now = Math.floor(Date.now() / 1000);
    localStorage.setItem('sb-cqfxyebejpkyhswolrwi-auth-token', JSON.stringify({ access_token: 'test.' + btoa(JSON.stringify({ sub: u.id, exp: now + 3600 })) + '.x', token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, refresh_token: 'test', user: u }));
    localStorage.setItem('vinall_local_owner', u.id);
    localStorage.setItem('crate_onboard_v1', JSON.stringify({ v: 3, f: 2, done: true, at: Date.now(), step: 99 }));
    localStorage.setItem('vinall_ui2', '1'); localStorage.setItem('vinall_onb2', '0'); localStorage.setItem('vinall_rights', 'apple');
    localStorage.setItem('vinall_policy_seen', '1.10'); localStorage.setItem('vinall_sfx', '0');
    const rec = {};
    crate.forEach((c, i) => { rec[c.id] = Object.assign({}, c, { score: 55 + (i * 13) % 45, ratedAt: Date.now() - (i + 1) * 3 * 864e5 }); });
    localStorage.setItem('crate_albums_v1', JSON.stringify(rec));
    if (taste) localStorage.setItem('crate_taste_artists_v1', JSON.stringify({ v: 1, at: Date.now(), artists: taste }));
  }, [USER, CRATE, TASTE]);
  return ctx;
}

const fyCard = () => !!document.querySelector('#view-foryou .fy-card[data-i="0"]:not(.fy-end)');
async function openFy(page, log, atMs, t0) {
  const w = atMs - (Date.now() - t0); if (w > 0) await page.waitForTimeout(w);
  const before = log.length, t1 = Date.now();
  await page.evaluate(() => { try { closeAuth && closeAuth(true); } catch (e) {} setMode('foryou'); });
  const ok = await page.waitForFunction(fyCard, null, { timeout: 120000 }).then(() => true, () => false);
  return { firstCardMs: ok ? Date.now() - t1 : 'timeout', appleBeforeOpen: before, appleToFirst: log.length - before };
}
async function swipe(page) {
  let stalls = 0, stallMs = 0; const why = [];
  for (let i = 1; i <= CARDS; i++) {
    await page.waitForTimeout(SWIPE);
    const t = Date.now(), p0 = await page.evaluate(() => performance.now());
    const ok = await page.waitForFunction(i => !!document.querySelector('#view-foryou .fy-card[data-i="' + i + '"]'), i, { timeout: 90000 }).then(() => true, () => false);
    const d = Date.now() - t; if (d > 150) { stalls++; stallMs += d;
      // What For You did while the thumb waited (fyTrace): draws, opens, widening.
      why.push({ card: i, ms: d, trace: await page.evaluate((p0) => (window.__fyLog || []).filter((x) => x.t >= p0 - 3000).map((x) => Object.entries(x).map(([k, v]) => k + '=' + v).join(' ')), p0) });
    }
    if (!ok) return { reached: i - 1, stalls, stallMs, why };
    await page.evaluate(i => { const c = document.querySelector('#view-foryou .fy-card[data-i="' + i + '"]'); const h = document.getElementById('fy-feed'); h.scrollTo({ top: c.offsetTop, behavior: 'instant' }); }, i);
  }
  // The mix: how many of the cards came from the person's own crate (the card's reason line), so a
  // speed fix can be checked for not starving "yours" (2026-12-07).
  const mix = await page.evaluate((n) => { const c = { yours: 0, other: 0 };
    [...document.querySelectorAll('#view-foryou .fy-card[data-i]')].slice(0, n + 1).forEach((el) => {
      const w = (el.querySelector('.fy-why') || {}).textContent || '';
      c[/record you (gave|rated)|You rated|shortlist/i.test(w) ? 'yours' : 'other']++; });
    return c; }, CARDS);
  return { reached: CARDS, stalls, stallMs, why, mix };
}

async function runBuild(browser, build) {
  const { server, base } = await serve(build.root);
  const log = [], out = { build: build.label };
  const ctx = await context(browser, base, log);
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', e => errs.push(String(e.message).slice(0, 140)));
  if (process.env.AL_ALL) { const T0 = Date.now(); page.on('requestfinished', r => { const u = r.url(); if (/\/assets\/|mzstatic|\.png|\.webp|\.svg|\.woff/.test(u)) return; const t = r.timing(); console.error(((Date.now() - T0) / 1000).toFixed(1), Math.round(t.responseEnd), u.replace(/^https?:\/\/[^/]+/, '').slice(0, 110)); }); page.on('requestfailed', r => console.error('FAIL', r.url().slice(0, 110), r.failure()?.errorText)); }
  try {
    let t0 = Date.now();
    await page.goto(base + '/', { waitUntil: 'commit' });
    await page.waitForFunction(() => document.readyState === 'complete');
    out.cold = await openFy(page, log, 3000, t0);
    out.cold.swipe = await swipe(page);
    out.cold.appleTotal = log.length; out.cold.secs = Math.round((Date.now() - t0) / 1000);
    out.cold.q = await page.evaluate(() => window.Rights && Rights._q ? Rights._q() : null);
    out.cold.ls = await page.evaluate(() => { let n = 0, am = 0; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i), v = localStorage.getItem(k) || ''; n += k.length + v.length; if (/^am1:/.test(k)) am += k.length + v.length; } return { totalK: Math.round(n / 1024), am1K: Math.round(am / 1024) }; });
    await page.evaluate(() => { setMode('home'); });
    await page.waitForTimeout(1000);
    const l0 = log.length; t0 = Date.now();
    await page.reload({ waitUntil: 'commit' });
    await page.waitForFunction(() => document.readyState === 'complete', null, { timeout: 120000 }).catch(() => {});
    out.warm = await openFy(page, log, 1000, t0);
    await page.waitForTimeout(8000);
    out.warm.apple15s = log.length - l0;
    // Tap: Rate search -> Preview
    await page.evaluate(() => setMode('rate'));
    await page.waitForFunction(() => { const i = document.getElementById('search-input'); return i && !i.disabled; });
    const t2 = Date.now();
    await page.fill('#search-input', 'in rainbows radiohead');
    const got = await page.waitForFunction(() => !!document.querySelector('.suggestion'), null, { timeout: 60000 }).then(() => true, () => false);
    out.tap = { searchMs: got ? Date.now() - t2 : 'timeout' };
  } finally { out.errors = errs.slice(0, 5); if (process.env.AL_DUMP) fs.writeFileSync(process.env.AL_DUMP + '-' + build.label + '.json', JSON.stringify(log.map(x => ({ s: Math.round((x.t - log[0].t) / 100) / 10, u: decodeURIComponent(x.u) })), null, 0)); await ctx.close(); server.close(); }
  return out;
}

const browser = await webkit.launch();
const results = [];
for (let i = 0; i < revs.length; i++) {
  if (i) { console.error('waiting ' + GAP / 1000 + ' s for a fresh Apple minute'); await new Promise(r => setTimeout(r, GAP)); }
  const r = await runBuild(browser, exportRev(revs[i])); r.crate = KIND;
  console.log(JSON.stringify(r)); results.push(r);
}
await browser.close();
