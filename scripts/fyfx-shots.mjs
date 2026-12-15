// For You sleeve light (assets/fy-fx.js): renders of the real feed with real sleeves. Local tooling.
//   node fyfx-shots.mjs <outdir> <scenario[,scenario]>   scenarios: steady, burst, pause, switch, perf
// Signed-in UI2 session and the feed are mocked (as in u2-discover.mjs); the sleeves are the real
// Apple artwork of the reference records, fetched live. Chromium (Edge) by default, WEBKIT=1 for WebKit.
import { chromium, webkit } from '@playwright/test';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
import { fileURLToPath } from 'node:url';
const argv = process.argv.slice(2);
const outDir = path.resolve(argv[0] || 'out'); const scen = (argv[1] || 'steady').split(',');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
fs.mkdirSync(outDir, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.jpg': 'image/jpeg' };
const port = 4700 + Math.floor(Math.random() * 190);
const srv = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x'); const f = path.join(root, u.pathname === '/' ? 'index.html' : decodeURIComponent(u.pathname));
  if (!f.startsWith(root) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); fs.createReadStream(f).pipe(res);
}).listen(port);
const ME = '00000000-0000-4000-8000-000000000001';
const MZ = 'https://is1-ssl.mzstatic.com/image/thumb/';
const RECS = [
  ['Her Loss', 'Drake', 'Music112/v4/e1/6e/6a/e16e6a89-3e6d-1936-1a9c-b51680bcd4c1/22UM1IM29132.rgb.jpg'],
  ['Birds In The Trap Sing McKnight', 'Travis Scott', 'Music114/v4/b8/e5/27/b8e527c8-aaf4-c7b7-5562-c479458ed7d9/886446092645.jpg'],
  ['Scorpion', 'Drake', 'Music115/v4/bb/6d/8f/bb6d8f67-6d04-10b5-dd62-eb5809ac54fc/00602567879152.rgb.jpg'],
  ['$ome $exy $ongs 4 U', 'PARTYNEXTDOOR', 'Music211/v4/65/a1/d8/65a1d809-dede-adf4-d85e-964070e77f58/808391285897.jpg'],
  ['GNX', 'Kendrick Lamar', 'Music221/v4/54/28/14/54281424-eece-0935-299d-fdd2ab403f92/24UM1IM28978.rgb.jpg'],
  ['HIT ME HARD AND SOFT', 'Billie Eilish', 'Music211/v4/92/9f/69/929f69f1-9977-3a44-d674-11f70c852d1b/24UMGIM36186.rgb.jpg'],
  ['Random Access Memories', 'Daft Punk', 'Music115/v4/e8/43/5f/e8435ffa-b6b9-b171-40ab-4ff3959ab661/886443919266.jpg']
];
const art = i => MZ + RECS[i][2] + '/600x600bb.jpg';
const idxOf = s => { s = (s || '').toLowerCase(); const i = RECS.findIndex(r => s.includes(r[0].toLowerCase().slice(0, 6))); return i < 0 ? 0 : i; };
const wav = (() => { const size = 8000 * 30 * 2, w = Buffer.alloc(44 + size); w.write('RIFF'); w.writeUInt32LE(36 + size, 4); w.write('WAVEfmt ', 8); w.writeUInt32LE(16, 16); w.writeUInt16LE(1, 20); w.writeUInt16LE(1, 22); w.writeUInt32LE(8000, 24); w.writeUInt32LE(16000, 28); w.writeUInt16LE(2, 32); w.writeUInt16LE(16, 34); w.write('data', 36); w.writeUInt32LE(size, 40); return w; })();
const CORS = { 'access-control-allow-origin': '*' };
const WK = !!process.env.WEBKIT;
const browser = WK ? await webkit.launch() : await chromium.launch({ ...((p => fs.existsSync(p) ? { executablePath: p } : {})(process.env.CHROME_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe')), args: ['--autoplay-policy=no-user-gesture-required', ...(process.env.CPU2D ? ['--disable-accelerated-2d-canvas'] : []), ...(process.env.NOGL ? ['--disable-webgl'] : [])] });
const ctx = await browser.newContext({ viewport: { width: +(process.env.W || 393), height: +(process.env.H || 852) }, deviceScaleFactor: 2, serviceWorkers: 'block', hasTouch: true, isMobile: !WK, reducedMotion: process.env.RM ? 'reduce' : 'no-preference' });
await ctx.route('**/*', r => {
  const u = new URL(r.request().url()); const p = u.pathname;
  if (u.hostname === '127.0.0.1' && !p.startsWith('/api/')) { if (p === '/test-preview.wav') return r.fulfill({ body: wav, contentType: 'audio/wav', headers: CORS }); return r.continue(); }
  if (/mzstatic\.com$/.test(u.hostname)) return r.continue();
  if (u.hostname.endsWith('supabase.co')) {
    const one = r.request().headers().accept?.includes('object+json');
    if (p.includes('/auth/v1/user')) return r.fulfill({ json: { id: ME, email: 't@example.test', aud: 'authenticated', role: 'authenticated', user_metadata: { age_band: 'adult', first_name: 'Tess' } }, headers: CORS });
    const t = p.split('/rest/v1/')[1] || '';
    if (t.startsWith('profiles')) { const pr = { id: ME, username: 'tess', avatar_url: '', discs: 26432, lifetime_xp: 40000, ratings_visibility: 'public', login_streak: 3 }; return r.fulfill({ json: one ? pr : [pr], headers: CORS }); }
    return r.fulfill({ json: one ? null : [], headers: CORS });
  }
  if (p.endsWith('/api/preview')) { const q = u.searchParams; const i = idxOf((q.get('album') || '') + ' ' + (q.get('artist') || '')); return r.fulfill({ json: { cover: art(i), tracks: ['Intro', 'Second Song', 'The Hit', 'Slow One', 'Closer'].map((t, k) => ({ id: 'dz' + i + k, title: t, artist: RECS[i][1], album: RECS[i][0], duration: 200, preview: 'http://127.0.0.1:' + port + '/test-preview.wav', rank: 900000 - k * 1000 })) }, headers: CORS }); }
  if (p.endsWith('/api/catalogue')) return r.fulfill({ json: { items: [], albums: { items: [] }, tracks: { items: [] } }, headers: CORS });
  return r.fulfill({ status: 200, body: '' });
});
const page = await ctx.newPage();
// THROTTLE=<n>: Chrome CPU slowdown, a stand-in for a phone's busier main thread
if (!WK && process.env.THROTTLE) { const cdp = await ctx.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: +process.env.THROTTLE }); }
page.on('pageerror', e => console.log('[pageerror]', e.message.slice(0, 300)));
page.on('console', m => { if (m.type() === 'error' && /fyfx|FyFx/.test(m.text())) console.log('[console]', m.text().slice(0, 300)); });
const albums = {}, now = Date.now();
RECS.forEach((r, i) => { albums['am' + (3000 + i)] = { id: 'am' + (3000 + i), name: r[0], artist: r[1], art: art(i), score: 90 - i, savedAt: now - i * 864e5, ratedAt: now - i * 864e5, history: [] }; });
const user = { id: ME, email: 't@example.test', aud: 'authenticated', role: 'authenticated', user_metadata: { age_band: 'adult', first_name: 'Tess' } };
await page.addInitScript(([u, albums]) => {
  const t = Math.floor(Date.now() / 1000);
  localStorage.setItem('vinall_rights', 'deezer'); localStorage.setItem('vinall_ui2', '1');
  localStorage.setItem('sb-obqwjntjlyuawmybkddm-auth-token', JSON.stringify({ access_token: 'test.' + btoa(JSON.stringify({ sub: u.id, exp: t + 3600 })) + '.x', token_type: 'bearer', expires_in: 3600, expires_at: t + 3600, refresh_token: 'test', user: u }));
  localStorage.setItem('vinall_local_owner', u.id); localStorage.setItem('crate_onboard_v1', JSON.stringify({ done: true, at: Date.now(), step: 99, v: 3 }));
  localStorage.setItem('crate_albums_v1', JSON.stringify(albums));
}, [user, albums]);
// Windows WebKit cannot decode the PCM fixture: the test transport tests/fixtures.mjs uses.
if (WK) await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => {
  if (!window.VinalAudio) return;
  VinalAudio.register('local-test', { label: 'Local test transport', link: () => null, resolve: () => Promise.resolve({ url: 'test:local', ms: 30000 }),
    play: function () { this.started = performance.now(); return Promise.resolve(true); }, stop: function () { this.started = null; },
    position: function () { return this.started == null ? 0 : (performance.now() - this.started) / 1000; } });
  VinalAudio.use('local-test');
}));
// APPLE=1: the native (Apple rights) card: no blurred glow or bed images, the bed's score-colour light instead
if (process.env.APPLE) await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => { document.documentElement.classList.add('rights-apple'); const s = document.createElement('style'); s.textContent = '.fy-glow,.fy-bed{display:none!important}'; document.head.appendChild(s); }));
// CSS='...': extra rules for an A/B (measurement only)
if (process.env.CSS) await page.addInitScript(css => document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = css; document.head.appendChild(s); }), process.env.CSS);
// NOBED=1: no blurred bed behind the card, as in the native Apple build (and the reference shots)
if (process.env.NOBED) await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = '.fy-bed-wrap{display:none!important}'; document.head.appendChild(s); }));
await page.goto(`http://127.0.0.1:${port}/?x=1`); await page.waitForTimeout(2000);
const shot = async (n, clip) => { await page.screenshot({ path: path.join(outDir, n + '.png'), clip }); console.log('wrote', n); };
const artClip = async () => { const b = await page.evaluate(() => { const h = document.getElementById('fy-feed'), c = h.children[Math.round(h.scrollTop / h.clientHeight)]; const r = c.querySelector('.fy-art').getBoundingClientRect(); return { x: 0, y: Math.max(0, r.top - 110), width: innerWidth, height: r.height + 260 }; }); return b; };
const cur = () => page.evaluate(() => { const h = document.getElementById('fy-feed'); return Math.round(h.scrollTop / h.clientHeight); });
const playCur = async () => { const i = await cur(); const playing = await page.evaluate(i => document.querySelector('#fy-feed').children[i].classList.contains('is-playing'), i); if (!playing) await page.click(`#fy-feed > .fy-card:nth-child(${i + 1}) .fy-art`); };
const next = async () => { await page.evaluate(() => { const h = document.getElementById('fy-feed'); h.scrollTo({ top: (Math.round(h.scrollTop / h.clientHeight) + 1) * h.clientHeight, behavior: 'instant' }); }); await page.waitForTimeout(500); };
const rate = async (f) => { const i = await cur(); const b = await page.locator(`#fy-feed > .fy-card:nth-child(${i + 1}) .gs-fy`).boundingBox(); await page.mouse.click(b.x + b.width * f, b.y + b.height / 2); };
await page.evaluate(() => window.setMode('foryou')); await page.waitForTimeout(3000);
// The Calendar's daily prompt opens over the feed in this mocked session: close it, or it blurs and blocks everything measured
await page.evaluate(() => { document.querySelectorAll('.cal-sheet').forEach(s => s.remove()); document.documentElement.classList.remove('cal-sheet-on'); }); await page.waitForTimeout(300);
for (const s of scen) {
  if (s === 'steady') {
    for (let k = 0; k < +(process.env.N || 5); k++) {
      await playCur(); await page.waitForTimeout(3200);
      const name = await page.evaluate(() => { const h = document.getElementById('fy-feed'); const c = h.children[Math.round(h.scrollTop / h.clientHeight)]; return (c.querySelector('.fy-alb')?.textContent || 'x').replace(/[^a-z0-9]+/gi, '-'); });
      await shot('steady-' + k + '-' + name, await artClip());
      await next();
    }
  }
  if (s === 'burst') {
    await playCur(); await page.waitForTimeout(2500);
    const clip = await artClip();
    await rate(.85);
    const t0 = Date.now();
    for (const ms of [60, 180, 300, 400, 480, 620, 850, 1200, 1800]) { const w = ms - (Date.now() - t0); if (w > 0) await page.waitForTimeout(w); await shot('burst-' + ms, clip); }
  }
  if (s === 'burst-paused') {
    const clip = await artClip();
    await rate(.7); const t0 = Date.now();
    for (const ms of [300, 450, 700, 1200, 2600]) { const w = ms - (Date.now() - t0); if (w > 0) await page.waitForTimeout(w); await shot('burstp-' + ms, clip); }
    console.log(JSON.stringify(await page.evaluate(() => FyFx._engines.map(e => ({ n: e.n, level: e.level })))));
  }
  if (s === 'pause') {
    await playCur(); await page.waitForTimeout(2500); const clip = await artClip();
    const i = await cur(); await page.click(`#fy-feed > .fy-card:nth-child(${i + 1}) .fy-art`);
    const t0 = Date.now();
    for (const ms of [250, 700, 1500, 3500]) { const w = ms - (Date.now() - t0); if (w > 0) await page.waitForTimeout(w); await shot('pause-' + ms, clip); }
    console.log('engines after pause', await page.evaluate(() => FyFx._engines.length));
    await page.click(`#fy-feed > .fy-card:nth-child(${i + 1}) .fy-art`); await page.waitForTimeout(1500); await shot('resume-1500', clip);
  }
  if (s === 'switch') {
    await playCur(); await page.waitForTimeout(2000);
    for (let k = 0; k < 8; k++) { await next(); await page.waitForTimeout(120); }
    await page.waitForTimeout(400);
    console.log('engines mid', JSON.stringify(await page.evaluate(() => FyFx._engines.map(e => ({ i: e.card && e.card.dataset.i, n: e.n, lvl: +e.level.toFixed(2) })))));
    await page.waitForTimeout(3000);
    await shot('switch-settled', await artClip());
    console.log('engines settled', JSON.stringify(await page.evaluate(() => FyFx._engines.map(e => ({ i: e.card && e.card.dataset.i, n: e.n, lvl: +e.level.toFixed(2) })))));
    await page.evaluate(() => window.setMode('home')); await page.waitForTimeout(300);
    console.log('after leaving', JSON.stringify(await page.evaluate(() => ({ engines: FyFx._engines.length, canvases: document.querySelectorAll('.fyx-cv').length }))));
  }
  if (s === 'perf') {
    await playCur(); await page.waitForTimeout(1000);
    const r = await page.evaluate(async (secs) => {
      const ft = []; let last = performance.now(), stop = last + secs * 1000, rates = 0;
      const heap0 = performance.memory ? performance.memory.usedJSHeapSize : 0;
      const rateT = setInterval(() => { const card = [...document.querySelectorAll('#fy-feed .fy-card')][Math.round(document.getElementById('fy-feed').scrollTop / document.getElementById('fy-feed').clientHeight)]; const b = card.querySelector('[data-save]'); const sl = card.querySelector('[data-rate]'); sl.value = 1 + (rates++ % 9); sl.dispatchEvent(new Event('input', { bubbles: true })); card.classList.remove('fy-unset'); b.click(); }, 2500);
      await new Promise(res => { (function f(t) { ft.push(t - last); last = t; if (t < stop) requestAnimationFrame(f); else res(); })(performance.now()); });
      clearInterval(rateT);
      ft.sort((a, b) => a - b);
      return { frames: ft.length, p50: ft[ft.length >> 1].toFixed(1), p95: ft[Math.floor(ft.length * .95)].toFixed(1), p99: ft[Math.floor(ft.length * .99)].toFixed(1), max: ft[ft.length - 1].toFixed(1), rates, engines: FyFx._engines.length, particles: FyFx._engines.map(e => e.n), heapMB: performance.memory ? ((performance.memory.usedJSHeapSize - heap0) / 1048576).toFixed(2) : 'n/a', canvases: document.querySelectorAll('.fyx-cv').length };
    }, +(process.env.SECS || 30));
    console.log('perf', JSON.stringify(r));
  }
  if (s.startsWith('eval:')) console.log(JSON.stringify(await page.evaluate(s.slice(5))));
  // cpuprof: the same EVALFILE under Chrome's sampling profiler; prints the heaviest functions by self time
  if (s === 'cpuprof' && !WK) {
    const cdp = await ctx.newCDPSession(page); await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 }); await cdp.send('Profiler.start');
    const r = await page.evaluate(fs.readFileSync(process.env.EVALFILE, 'utf8'));
    const { profile } = await cdp.send('Profiler.stop'); const dt = {}; const ids = new Map(profile.nodes.map(n => [n.id, n]));
    profile.samples.forEach((id, k) => { const n = ids.get(id), f = n.callFrame, key = (f.functionName || '(anon)') + ' ' + f.url.split('/').pop().split('?')[0] + ':' + (f.lineNumber + 1); dt[key] = (dt[key] || 0) + (profile.timeDeltas[k] || 0) / 1000; });
    console.log(JSON.stringify(r)); console.log(Object.entries(dt).sort((a, b) => b[1] - a[1]).slice(0, +(process.env.TOP || 30)).map(([k, v]) => v.toFixed(1).padStart(8) + ' ms  ' + k).join('\n'));
  }
  // trace: the same EVALFILE under a Chrome timeline trace; prints the longest main-thread events (TRACE_OUT keeps the JSON)
  if (s === 'trace' && !WK) {
    const cdp = await ctx.newCDPSession(page); const ev = [];
    cdp.on('Tracing.dataCollected', d => ev.push(...d.value));
    const done = new Promise(r => cdp.once('Tracing.tracingComplete', r));
    await cdp.send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'blink', 'v8.execute', 'toplevel', 'cc', 'gpu', 'viz'] } });
    const r = await page.evaluate(fs.readFileSync(process.env.EVALFILE, 'utf8'));
    await cdp.send('Tracing.end'); await done;
    if (process.env.TRACE_OUT) fs.writeFileSync(process.env.TRACE_OUT, JSON.stringify({ traceEvents: ev }));
    const main = new Set(ev.filter(e => e.name === 'thread_name' && e.args.name === 'CrRendererMain').map(e => e.pid + ':' + e.tid));
    const big = ev.filter(e => e.ph === 'X' && e.dur > +(process.env.MINDUR || 8000) && main.has(e.pid + ':' + e.tid)).sort((a, b) => a.ts - b.ts);
    const t0 = ev.reduce((m, e) => e.ts && e.ts < m ? e.ts : m, Infinity);
    console.log(JSON.stringify(r)); big.forEach(e => console.log(((e.ts - t0) / 1000).toFixed(0).padStart(7), (e.dur / 1000).toFixed(1).padStart(7), 'ms', e.name, e.args && e.args.data ? JSON.stringify(e.args.data).slice(0, 140) : ''));
  }
  // gesture: real scrolls (Chrome: CDP touch scroll gestures; WebKit: arrow keys, the feed's own smooth scroll)
  // while a song plays; SEQ = card steps (default 6 down, 3 up), GAP ms between them. Prints frame stats.
  if (s === 'gesture') {
    await playCur(); await page.waitForTimeout(2000);
    const tcdp = process.env.TRACE_GESTURE && !WK ? await ctx.newCDPSession(page) : null, tev = [];
    if (tcdp) { tcdp.on('Tracing.dataCollected', d => tev.push(...d.value)); await tcdp.send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'disabled-by-default-devtools.timeline.invalidationTracking', 'disabled-by-default-devtools.timeline.stack', 'blink', 'v8.execute', 'toplevel'] } }); }
    await page.evaluate(() => { window.__ft = []; let last = performance.now(); window.__stop = false; (function f(t) { window.__ft.push([t, t - last]); last = t; if (!window.__stop) requestAnimationFrame(f); })(last); });
    const cdp = WK ? null : await ctx.newCDPSession(page);
    const H = await page.evaluate(() => document.getElementById('fy-feed').clientHeight);
    for (const d of (process.env.SEQ || '1,1,1,1,1,1,-1,-1,-1').split(',').map(Number)) {
      if (WK) { await page.locator('#fy-feed').focus(); await page.keyboard.press(d > 0 ? 'ArrowDown' : 'ArrowUp'); }
      else await cdp.send('Input.synthesizeScrollGesture', { x: 196, y: 420, yDistance: -d * Math.round(H * +(process.env.DIST || .55)), xDistance: 0, speed: +(process.env.SPEED || 2600), gestureSourceType: process.env.SRC || 'mouse', repeatCount: 1 });
      await page.waitForTimeout(+(process.env.GAP || 450));
    }
    const r = await page.evaluate(() => { window.__stop = true; const iv = window.__ft.slice(1).map(x => x[1]).sort((a, b) => a - b); const h = document.getElementById('fy-feed');
      return { frames: iv.length, p50: +iv[iv.length >> 1].toFixed(1), p95: +iv[Math.floor(iv.length * .95)].toFixed(1), p99: +iv[Math.floor(iv.length * .99)].toFixed(1), max: +iv[iv.length - 1].toFixed(1), over25: iv.filter(x => x > 25).length, over50: iv.filter(x => x > 50).length, at: Math.round(h.scrollTop / h.clientHeight), cards: h.children.length, engines: FyFx._engines.length }; });
    console.log('gesture', JSON.stringify(r));
    if (tcdp) { const done = new Promise(r2 => tcdp.once('Tracing.tracingComplete', r2)); await tcdp.send('Tracing.end'); await done; fs.writeFileSync(process.env.TRACE_GESTURE, JSON.stringify({ traceEvents: tev })); }
  }
  if (s === 'evalfile') console.log(JSON.stringify(await page.evaluate(fs.readFileSync(process.env.EVALFILE, 'utf8')), null, 1));
}
await browser.close(); srv.close();
