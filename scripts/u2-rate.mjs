// Renders UI2 screens from the real app, signed in with a seeded crate, for side-by-side
// comparison with the DRAFT references.  Local tooling only (uses the draft's sample
// sleeves for pictures; those are NEVER served by or committed to the app).
//   node u2-shots.mjs <outdir> [screen,screen,...] [--apple] [--old] [--w 393 --h 852]
// Screens: home foryou choice games albums songs profile rate  (or any setMode view id)
import { chromium } from '@playwright/test';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const argv = process.argv.slice(2);
const flag = n => argv.includes('--' + n);
const val = (n, d) => { const i = argv.indexOf('--' + n); return i >= 0 ? argv[i + 1] : d; };
const pos = argv.filter((a, i) => !a.startsWith('--') && !(i && ['--w', '--h', '--dpr', '--art', '--eval'].includes(argv[i - 1])));
const outDir = path.resolve(pos[0] || 'u2-out');
const screens = (pos[1] || 'home').split(',');
const W = +val('w', 393), H = +val('h', 852), DPR = +val('dpr', 2);
const ART = val('art', path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../OneDrive/vinall-lab/DRAFT 1 UI UPDATE/_source/art'));
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
fs.mkdirSync(outDir, { recursive: true });

const FLAG = `<script>try{if(localStorage.getItem('vinall_ui2')==='1')document.documentElement.classList.add('u2')}catch(e){}</script>`;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.jpg': 'image/jpeg' };
const port = 4700 + Math.floor(Math.random() * 200);
const srv = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  const f = path.join(root, u.pathname === '/' ? 'index.html' : decodeURIComponent(u.pathname));
  if (!f.startsWith(root) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  if (path.basename(f) === 'index.html' && !fs.readFileSync(f, 'utf8').includes('assets/ui2.css')) {
    // until the flag + links are wired into index.html itself, inject them here
    const h = fs.readFileSync(f, 'utf8')
      .replace('</head>', FLAG + '<link rel="stylesheet" href="/assets/ui2.css"><style>:root{--u2-sat:59px}</style></head>')
      .replace('</body>', '<script src="/assets/ui2.js"></script></body>');
    res.end(h); return;
  }
  fs.createReadStream(f).pipe(res);
}).listen(port);

const ME = '00000000-0000-4000-8000-000000000001';
const NAMES = ['lonerism', 'btb', 'ram', 'sos', 'gkmc', 'okc', 'tpab', 'am', 'mbdtf', 'graduation', 'rumours', 'kob', 'illmatic', 'untrue', 'up', 'discovery'];
const TITLES = ['Lonerism', 'Back to Black', 'Random Access Memories', 'SOS', 'good kid, m.A.A.d city', 'OK Computer', 'To Pimp a Butterfly', 'AM', 'My Beautiful Dark Twisted Fantasy', 'Graduation', 'Rumours', 'Kind of Blue', 'Illmatic', 'Untrue', 'Up', 'Discovery'];
const ARTISTS = ['Tame Impala', 'Amy Winehouse', 'Daft Punk', 'SZA', 'Kendrick Lamar', 'Radiohead', 'Kendrick Lamar', 'Arctic Monkeys', 'Kanye West', 'Kanye West', 'Fleetwood Mac', 'Miles Davis', 'Nas', 'Burial', 'R.E.M.', 'Daft Punk'];
const artUrl = n => `https://is1-ssl.mzstatic.com/image/thumb/Music/v4/aa/bb/${n}.jpg/100x100bb.jpg`;

const CAT = [['lonerism','Lonerism','Tame Impala',2012],['ram','Random Access Memories','Daft Punk',2013],['discovery','Discovery','Daft Punk',2001],['hhgtg','Human After All','Daft Punk',2005],['sos','SOS','SZA',2022],['okc','OK Computer','Radiohead',1997]];
const TRK = ['Get Lucky','One More Time','Instant Crush','Digital Love','Harder Better Faster Stronger','Something About Us','Lose Yourself to Dance','Giorgio by Moroder','Touch','Doin It Right'];
const alb = (c, i) => ({ id: 'am' + (3000 + i), name: c[1], album_type: 'album', release_date: c[3] + '-01-01', link: 'https://www.deezer.com/', artists: [{ id: 'ar' + i, name: c[2] }], images: [{ url: artUrl(c[0]), width: 300, height: 300 }] });
function catalogue(r, u) {
  const h = { 'access-control-allow-origin': '*' };
  const p = u.searchParams.get('path') || '';
  if (p.startsWith('search')) { const q = (u.searchParams.get('q') || '').toLowerCase(); const type = u.searchParams.get('type');
    const items = CAT.map(alb).filter(a => (a.name + ' ' + a.artists[0].name).toLowerCase().includes(q.split(' ')[0]));
    if (type === 'artist') return r.fulfill({ json: { artists: { items: items.slice(0, 1).map(a => ({ id: a.artists[0].id, name: a.artists[0].name, images: [], followers: { total: 1 } })) } }, headers: h });
    return r.fulfill({ json: { albums: { items } }, headers: h }); }
  if (p.startsWith('album')) { const id = u.searchParams.get('id') || ''; const i = +id.replace('am', '') - 3000; const c = CAT[i] || CAT[0];
    return r.fulfill({ json: { ...alb(c, i), genres: ['Alternative'], tracks: { items: TRK.map((t, k) => ({ id: 'tr' + k, name: t, track_number: k + 1, duration_ms: 240000, artists: [{ name: c[2] }], preview_url: null })) } }, headers: h }); }
  return r.fulfill({ json: {}, headers: h });
}
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' });
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR, serviceWorkers: 'block', hasTouch: true, isMobile: true });
await ctx.route('**/*', r => {
  const u = new URL(r.request().url());
  if (u.hostname === '127.0.0.1' && u.pathname.startsWith('/api/')) { console.log('[api]', u.pathname + u.search.slice(0,140)); return catalogue(r, u); }
  if (u.hostname === '127.0.0.1') return r.continue();
  if (/mzstatic\.com$/.test(u.hostname)) {
    const n = path.basename(u.pathname.split('.jpg')[0]);
    const f = path.join(ART, n + '.jpg');
    return fs.existsSync(f) ? r.fulfill({ body: fs.readFileSync(f), contentType: 'image/jpeg' }) : r.fulfill({ status: 404, body: '' });
  }
  if (u.hostname.endsWith('supabase.co')) {
    const p = u.pathname;
    if (p.includes('/auth/v1/user')) return r.fulfill({ json: { id: ME, email: 't@example.test', aud: 'authenticated', role: 'authenticated', user_metadata: { age_band: 'adult', first_name: 'Tess' } }, headers: { 'access-control-allow-origin': '*' } });
    if (p.includes('/rest/v1/profiles')) { const pr = { id: ME, username: 'tess', bio: '', avatar_url: '', top3: [], discs: 26432, lifetime_xp: 40000, ratings_visibility: 'public', login_streak: 3 };
      return r.fulfill({ json: r.request().headers().accept?.includes('object+json') ? pr : [pr], headers: { 'access-control-allow-origin': '*' } }); }
    if (p.includes('/rest/v1/crate_feed')) { const mk = (i, u, sc, n, ago) => ({ id: 'r' + i, user_id: 'u' + i, username: u, avatar_url: '', album_id: 'am2000', album_name: 'Lonerism', album_artist: 'Tame Impala', album_art: artUrl('lonerism'), score: sc, note: n, created_at: new Date(Date.now() - ago).toISOString() });
      return r.fulfill({ json: [mk(1, 'maya', 94, 'The drum sound alone. Nothing sounds like it.', 7200000), mk(2, 'jonah', 90, 'Warmer than Currents, stranger too.', 18000000), mk(3, 'priya', 78, 'Great singles, patchy middle.', 86400000)], headers: { 'access-control-allow-origin': '*' } }); }
    return r.fulfill({ json: [], headers: { 'access-control-allow-origin': '*' } });
  }
  return r.fulfill({ status: 200, body: '' });
});
const page = await ctx.newPage();
page.on('pageerror', e => console.log('[pageerror]', e.message.slice(0, 300)));
page.on('console', m => { if (m.type() === 'error') console.log('[console.error]', m.text().slice(0, 200)); });
const albums = {}, now = Date.now();
NAMES.forEach((n, i) => { albums['am' + (2000 + i)] = { id: 'am' + (2000 + i), name: TITLES[i], artist: ARTISTS[i], art: artUrl(n), score: [96, 94, 90, 88, 86, 82, 78, 74, 70, 66, 62, 58, 54, 50, 46, 42][i],
  savedAt: now - i * 86400000, ratedAt: now - i * 86400000, history: [{ s: 60, t: now - 300 * 86400000 }] }; });
const user = { id: ME, email: 't@example.test', aud: 'authenticated', role: 'authenticated', user_metadata: { age_band: 'adult', first_name: 'Tess' } };
await page.addInitScript(([u, albums, apple, old]) => {
  const t = Math.floor(Date.now() / 1000);
  localStorage.setItem('vinall_rights', apple ? 'apple' : 'deezer');
  localStorage.setItem('vinall_ui2', old ? '0' : '1');
  localStorage.setItem('sb-cqfxyebejpkyhswolrwi-auth-token', JSON.stringify({ access_token: 'test.' + btoa(JSON.stringify({ sub: u.id, exp: t + 3600 })) + '.x', token_type: 'bearer', expires_in: 3600, expires_at: t + 3600, refresh_token: 'test', user: u }));
  localStorage.setItem('vinall_local_owner', u.id);
  localStorage.setItem('crate_onboard_v1', JSON.stringify({ done: true, at: Date.now(), step: 99, v: 3 }));
  localStorage.setItem('crate_albums_v1', JSON.stringify(albums));
}, [user, albums, flag('apple'), flag('old')]);
await page.goto(`http://127.0.0.1:${port}/?x=1`);
await page.waitForTimeout(2500);
const SCENES = {
  rate: async () => { await page.evaluate(() => setMode('rate')); await page.waitForTimeout(1000); },
  search: async () => { await page.evaluate(() => setMode('rate')); await page.waitForTimeout(600); await page.fill('#search-input', 'daft'); await page.waitForTimeout(2500); },
  sheet: async () => { await page.evaluate(() => RateSheet.open({ id: 'am2000', name: 'Lonerism', artist: 'Tame Impala', year: '2012', art: 'https://is1-ssl.mzstatic.com/image/thumb/Music/v4/aa/bb/lonerism.jpg/100x100bb.jpg' })); await page.waitForTimeout(900); },
  sheetnew: async () => { await page.evaluate(() => RateSheet.open({ id: 'am3003', name: 'Human After All', artist: 'Daft Punk', year: '2005', art: 'https://is1-ssl.mzstatic.com/image/thumb/Music/v4/aa/bb/hhgtg.jpg/100x100bb.jpg' })); await page.waitForTimeout(900); },
  album: async () => { await page.evaluate(() => openAlbum({ id: 'am2000', name: 'Lonerism', artist: 'Tame Impala', year: '2012', art: 'https://is1-ssl.mzstatic.com/image/thumb/Music/v4/aa/bb/lonerism.jpg/100x100bb.jpg' })); await page.waitForTimeout(2500); },
  reviews: async () => { await SCENES.album(); await page.evaluate(() => document.getElementById('detail-reviews').scrollIntoView()); await page.waitForTimeout(600); },
  song: async () => { await SCENES.album(); await page.evaluate(() => { const b = document.querySelector('#detail-tracks .song-row .song-chip'); b && b.click(); }); await page.waitForTimeout(500); await page.evaluate(() => document.querySelector('#detail-tracks .song-row.open')?.scrollIntoView({block:'center'})); await page.waitForTimeout(400); },
  reveal2: async () => { await page.evaluate(() => playAlbumReveal({ name: 'OK Computer', artist: 'Radiohead', art: 'https://is1-ssl.mzstatic.com/image/thumb/Music/v4/aa/bb/okc.jpg/100x100bb.jpg' }, 96)); await page.waitForTimeout(1900); },
  albumtracks: async () => { await SCENES.album(); await page.evaluate(() => window.scrollTo(0, 700)); await page.waitForTimeout(500); },
};
for (const s of screens) {
  if (SCENES[s]) { await SCENES[s](); const f = path.join(outDir, s + '.png'); await page.screenshot({ path: f }); console.log('wrote', f); continue; }
  if (s !== 'home') { await page.evaluate(m => window.setMode && window.setMode(m), s); await page.waitForTimeout(1200); }
  const f = path.join(outDir, `${flag('old') ? 'old-' : ''}${flag('apple') ? 'apple-' : ''}${s}.png`);
  if (val('eval', '')) console.log(JSON.stringify(await page.evaluate(val('eval', ''))));
  await page.screenshot({ path: f });
  console.log('wrote', f);
}
await browser.close(); srv.close();
