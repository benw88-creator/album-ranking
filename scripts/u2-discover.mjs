// Discover-slice renders (For You, Community, Moments). Local tooling; draft art is never served by the app.
//   node u2-discover.mjs <outdir> <scenario[,scenario]>
import { chromium } from '@playwright/test';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
import { fileURLToPath } from 'node:url';
const argv = process.argv.slice(2);
const outDir = path.resolve(argv[0] || 'out'); const scen = (argv[1] || 'foryou').split(',');
const EV = process.env.EVAL || '';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ART = process.env.U2_ART || ['C:/Users/Ben/OneDrive/vinall-lab/DRAFT 1 UI UPDATE/_source/art', 'C:/Users/email_qufcjsy/OneDrive/vinall-lab/DRAFT 1 UI UPDATE/_source/art'].find(p => fs.existsSync(p)) || '';
fs.mkdirSync(outDir, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.jpg': 'image/jpeg' };
const port = 4900 + Math.floor(Math.random() * 90);
const srv = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x'); const f = path.join(root, u.pathname === '/' ? 'index.html' : decodeURIComponent(u.pathname));
  if (!f.startsWith(root) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); fs.createReadStream(f).pipe(res);
}).listen(port);
const ME = '00000000-0000-4000-8000-000000000001';
const NAMES = ['lonerism', 'btb', 'ram', 'sos', 'gkmc', 'okc', 'tpab', 'am', 'mbdtf', 'graduation', 'rumours', 'kob', 'illmatic', 'untrue', 'up', 'discovery'];
const TITLES = ['Lonerism', 'Back to Black', 'Random Access Memories', 'SOS', 'good kid, m.A.A.d city', 'OK Computer', 'To Pimp a Butterfly', 'AM', 'My Beautiful Dark Twisted Fantasy', 'Graduation', 'Rumours', 'Kind of Blue', 'Illmatic', 'Untrue', 'Up', 'Discovery'];
const ARTISTS = ['Tame Impala', 'Amy Winehouse', 'Daft Punk', 'SZA', 'Kendrick Lamar', 'Radiohead', 'Kendrick Lamar', 'Arctic Monkeys', 'Kanye West', 'Kanye West', 'Fleetwood Mac', 'Miles Davis', 'Nas', 'Burial', 'R.E.M.', 'Daft Punk'];
const art = n => `https://is1-ssl.mzstatic.com/image/thumb/Music/v4/aa/bb/${n}.jpg/100x100bb.jpg`;
const idxOf = s => { s = (s || '').toLowerCase(); let i = TITLES.findIndex(t => s.includes(t.toLowerCase().slice(0, 8))); if (i < 0) i = ARTISTS.findIndex(a => s.includes(a.toLowerCase())); return i < 0 ? 3 : i; };
const wav = (() => { const size = 8000 * 30 * 2, w = Buffer.alloc(44 + size); w.write('RIFF'); w.writeUInt32LE(36 + size, 4); w.write('WAVEfmt ', 8); w.writeUInt32LE(16, 16); w.writeUInt16LE(1, 20); w.writeUInt16LE(1, 22); w.writeUInt32LE(8000, 24); w.writeUInt32LE(16000, 28); w.writeUInt16LE(2, 32); w.writeUInt16LE(16, 34); w.write('data', 36); w.writeUInt32LE(size, 40); return w; })();
const peaks = () => Array.from({ length: 64 }, (_, i) => Math.round(8 + 26 * Math.abs(Math.sin(i * .5) * Math.cos(i * .13))).toString(36)).join('');
const CORS = { 'access-control-allow-origin': '*' };
const people = ['maya', 'jonah', 'priya', 'dan', 'amir', 'lea'].map((u, i) => ({ id: '00000000-0000-4000-8000-00000000010' + i, username: u, avatar_url: '' }));
const ago = h => new Date(Date.now() - h * 3600e3).toISOString();
const feed = [[0, 92, 'The drum sound alone. Nothing since has sounded this warm.', 2], [1, 61, 'Overrated. Sorry.', 7], [13, 86, 'London at 3am, in one record.', 9], [3, 91, '', 11], [9, 92, '', 14]].map(([i, s, n, h], k) => ({ id: 'f' + k, user_id: people[k % 6].id, username: people[k % 6].username, avatar_url: '', album_id: 'am' + (2000 + i), album_name: TITLES[i], album_artist: ARTISTS[i], album_art: art(NAMES[i]), score: s, note: n, created_at: ago(h), likes: 14 + k * 3 }));
feed.push(...feed.map((r, k) => ({ ...r, id: r.id + 'b', user_id: people[(k + 2) % 6].id, username: people[(k + 2) % 6].username, score: r.score - 1, note: '' })));
const moments = [[12, 'N.Y. State of Mind', 'verse', 12000, 12000, 1284], [6, 'King Kunta', 'verse', 18000, 11000, 962], [5, 'Paranoid Android', 'hook', 8000, 14000, 540], [0, 'Elephant', 'feature', 20000, 9000, 310]].map(([i, t, c, s, l, lk], k) => ({ id: 'm' + k, user_id: people[k].id, category: c, track_id: 't' + k, track_name: t, artist: ARTISTS[i], album: TITLES[i], art: art(NAMES[i]), featuring: null, start_ms: s, len_ms: l, peaks: peaks(), likes: lk, created_at: ago(5 + k * 9), source: 'deezer', video_id: null, duration_ms: 30000 }));
const browser = await chromium.launch({ ...((p => fs.existsSync(p) ? { executablePath: p } : {})(process.env.CHROME_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe')), args: ['--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext({ viewport: { width: +(process.env.W || 393), height: +(process.env.H || 852) }, deviceScaleFactor: 2, serviceWorkers: 'block', hasTouch: true, isMobile: true });
await ctx.route('**/*', r => {
  const u = new URL(r.request().url()); const p = u.pathname;
  if (u.hostname === '127.0.0.1' && !p.startsWith('/api/')) { if (p === '/test-preview.wav') return r.fulfill({ body: wav, contentType: 'audio/wav', headers: CORS }); return r.continue(); }
  if (/mzstatic\.com$/.test(u.hostname)) { const n = path.basename(p.split('.jpg')[0]); const f = path.join(ART, n + '.jpg'); return fs.existsSync(f) ? r.fulfill({ body: fs.readFileSync(f), contentType: 'image/jpeg' }) : r.fulfill({ status: 404, body: '' }); }
  if (u.hostname.endsWith('supabase.co')) {
    const one = r.request().headers().accept?.includes('object+json');
    if (p.includes('/auth/v1/user')) return r.fulfill({ json: { id: ME, email: 't@example.test', aud: 'authenticated', role: 'authenticated', user_metadata: { age_band: 'adult', first_name: 'Tess' } }, headers: CORS });
    const t = p.split('/rest/v1/')[1] || '';
    if (t.startsWith('profiles')) { const pr = { id: ME, username: 'tess', avatar_url: '', discs: 26432, lifetime_xp: 40000, ratings_visibility: 'public', login_streak: 3 }; return r.fulfill({ json: one ? pr : [pr, ...people], headers: CORS }); }
    if (t.startsWith('crate_feed')) return r.fulfill({ json: feed, headers: CORS });
    if (t.startsWith('moments')) return r.fulfill({ json: moments, headers: CORS });
    return r.fulfill({ json: one ? null : [], headers: CORS });
  }
  if (p.endsWith('/api/preview')) { const q = u.searchParams; const i = idxOf((q.get('album') || '') + ' ' + (q.get('artist') || '')); return r.fulfill({ json: { cover: art(NAMES[i]), tracks: ['Intro', 'Second Song', 'The Hit', 'Slow One', 'Closer'].map((t, k) => ({ id: 'dz' + i + k, title: t, artist: ARTISTS[i], album: TITLES[i], duration: 200, preview: 'http://127.0.0.1:' + port + '/test-preview.wav', rank: 900000 - k * 1000 })) }, headers: CORS }); }
  if (p.endsWith('/api/catalogue')) { const q = u.searchParams.get('path') || ''; if (q.includes('chart-artists')) return r.fulfill({ json: { items: ARTISTS.slice(0, 8).map((a, i) => ({ id: String(500 + i), name: a, images: [] })) }, headers: CORS });
    return r.fulfill({ json: { items: [], albums: { items: [] }, tracks: { items: [] } }, headers: CORS }); }
  return r.fulfill({ status: 200, body: '' });
});
const page = await ctx.newPage();
// real env(safe-area-inset-*) as on an iPhone 14/15/16 Pro (SAT/SAB to change), not a variable override
{ const cdp = await ctx.newCDPSession(page); const t = +(process.env.SAT ?? 59), b = +(process.env.SAB ?? 34); await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: t, topMax: t, bottom: b, bottomMax: b, left: 0, leftMax: 0, right: 0, rightMax: 0 } }); }
page.on('pageerror', e => console.log('[pageerror]', e.message.slice(0, 300)));
const albums = {}, now = Date.now();
NAMES.forEach((n, i) => { albums['am' + (2000 + i)] = { id: 'am' + (2000 + i), name: TITLES[i], artist: ARTISTS[i], art: art(n), score: [92, 94, 90, 88, 86, 82, 78, 74, 70, 66, 62, 58, 54, 50, 46, 42][i], savedAt: now - i * 864e5, ratedAt: now - i * 864e5, history: [] }; });
const user = { id: ME, email: 't@example.test', aud: 'authenticated', role: 'authenticated', user_metadata: { age_band: 'adult', first_name: 'Tess' } };
await page.addInitScript(([u, albums]) => {
  const t = Math.floor(Date.now() / 1000);
  localStorage.setItem('vinall_rights', u.apple ? 'apple' : 'deezer'); localStorage.setItem('vinall_ui2', '1');
  localStorage.setItem('sb-cqfxyebejpkyhswolrwi-auth-token', JSON.stringify({ access_token: 'test.' + btoa(JSON.stringify({ sub: u.id, exp: t + 3600 })) + '.x', token_type: 'bearer', expires_in: 3600, expires_at: t + 3600, refresh_token: 'test', user: u }));
  localStorage.setItem('vinall_local_owner', u.id); localStorage.setItem('crate_onboard_v1', JSON.stringify({ done: true, at: Date.now(), step: 99, v: 3 }));
  localStorage.setItem('crate_albums_v1', JSON.stringify(albums));
}, [{ ...user, apple: !!process.env.APPLE }, albums]);
await page.goto(`http://127.0.0.1:${port}/?x=1`); await page.waitForTimeout(2000);
const shot = async n => { await page.screenshot({ path: path.join(outDir, n + '.png') }); console.log('wrote', n); };
const go = async v => { await page.evaluate(m => window.setMode(m), v); await page.waitForTimeout(2800); };
for (const s of scen) {
  if (s === 'foryou') { await go('foryou'); await shot('foryou'); }
  if (s === 'foryou-rate') { await go('foryou'); const b = await page.locator('.fy-card .gs-fy').first().boundingBox(); await page.mouse.move(b.x + b.width/2, b.y + b.height/2); await page.mouse.down(); await page.mouse.move(b.x + b.width*.7, b.y + b.height/2, { steps: 6 }); await page.waitForTimeout(300); await shot('foryou-rate'); await page.mouse.up(); }
  if (s === 'foryou-cmt') { await go('foryou'); await page.click('.fy-card .fy-cmt'); await page.waitForTimeout(1200); await shot('foryou-comments'); }
  if (s === 'foryou-act') { await go('foryou'); await page.click('.fy-card .fy-more'); await page.waitForTimeout(600); await shot('foryou-actions'); }
  if (s === 'foryou-skel') { await go('foryou'); await page.evaluate(() => { document.getElementById('fy-feed').innerHTML = '<div class="fy-loading ld-line">Finding songs for you</div>'; }); await page.waitForTimeout(500); await shot('foryou-skeleton'); }
  if (s === 'foryou-end') { await go('foryou'); await page.evaluate(() => { const h = document.getElementById('fy-feed'); const imgs = [...h.querySelectorAll('.fy-main')].slice(0,5).map(i => i.src); const e = document.createElement('article'); e.className = 'fy-card fy-end'; e.dataset.i = '-1'; e.innerHTML = '<div class="fy-why">That is everything</div><div class="fy-end-body"><h3>You have heard the lot</h3><p>Rate more records to fill this up.</p><button class="btn-primary" id="fy-end-crate">Go to the Crate</button></div>'; h.querySelectorAll('.fy-card').forEach(c => c.remove()); h.appendChild(e); e.scrollIntoView(); }); await page.waitForTimeout(800); await shot('foryou-end'); }
  if (s === 'community') { await go('crate'); await shot('community'); }
  if (s === 'moments') { await go('choice'); await shot('moments'); }
  if (s === 'moment-play') { await go('choice'); await page.click('.cc-card .cc-art-btn'); await page.waitForTimeout(2500); await shot('moment-play'); }
  if (s === 'moment-pick') { await go('choice'); await page.click('#cc-new'); await page.waitForTimeout(1200); await shot('moment-pick'); }
  if (s === 'eval') console.log(JSON.stringify(await page.evaluate(EV)));
  if (s.startsWith('eval:')) { console.log(JSON.stringify(await page.evaluate(s.slice(5)))); }
}
await browser.close(); srv.close();
