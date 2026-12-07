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
const pos = argv.filter((a, i) => !a.startsWith('--') && !(i && ['--w', '--h', '--dpr', '--art', '--eval', '--click', '--wait', '--name', '--war', '--run'].includes(argv[i - 1])));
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

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' });
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR, serviceWorkers: 'block', hasTouch: true, isMobile: true });
await ctx.route('**/*', r => {
  const u = new URL(r.request().url());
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
    const H = { 'access-control-allow-origin': '*' }, wantObj = r.request().headers().accept?.includes('object+json');
    if (p.includes('/rest/v1/bid_wars') && val('war', '')) { const mode = val('war', ''); const recs = [0, 1, 2, 3, 4].map(i => ({ id: 'am' + (2000 + i), name: TITLES[i], artist: ARTISTS[i], art: artUrl(NAMES[i]), value: [1200, 800, 600, 400, 300][i], bid_initiator: [30, 10, 25, 5, 30][i], bid_opponent: [20, 15, 25, 10, 0][i], won_by: [ME, 'x', null, 'x', ME][i] }));
      const w = { id: 'w1', initiator_id: ME, opponent_id: '00000000-0000-4000-8000-000000000002', status: mode === 'resolved' ? 'resolved' : 'pending', chips: 100, records: recs, winner_id: ME, initiator_total: 1500, opponent_total: 1200, created_at: new Date().toISOString() };
      return r.fulfill({ json: wantObj ? w : [w], headers: H }); }
    if (p.includes('/rest/v1/bid_war_bids') && val('war', '') === 'waiting') return r.fulfill({ json: wantObj ? { bids: { am2000: 30 } } : [{ bids: { am2000: 30 } }], headers: H });
    return r.fulfill({ json: [], headers: H });
  }
  return r.fulfill({ status: 200, body: '' });
});
const page = await ctx.newPage();
page.on('pageerror', e => console.log('[pageerror]', e.message.slice(0, 300)));
page.on('console', m => { if (m.type() === 'error') console.log('[console.error]', m.text().slice(0, 200)); });
const albums = {}, now = Date.now();
for (let i = 0; i < 30; i++) { const n = NAMES[i % 16]; albums['am' + (2000 + i)] = { id: 'am' + (2000 + i), name: TITLES[i % 16] + (i >= 16 ? ' (Deluxe)' : ''), artist: ARTISTS[i % 16], art: artUrl(n), score: 96 - 2 * i,
  savedAt: now - i * 86400000, ratedAt: now - i * 86400000, history: [{ s: 60, t: now - 300 * 86400000 }] }; }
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
for (const s of screens) {
  if (s !== 'home') { await page.evaluate(m => window.setMode && window.setMode(m), s); await page.waitForTimeout(1200); }
  if (val('run', '')) { await page.evaluate(val('run', '')); await page.waitForTimeout(+val('wait', 1500)); }
  if (val('click', '')) { for (const c of val('click', '').split('|')) { await page.click(c, { force: true }); await page.waitForTimeout(+val('wait', 1500)); } }
  const f = path.join(outDir, `${val('name', '') || s}.png`);
  if (val('eval', '')) console.log(JSON.stringify(await page.evaluate(val('eval', ''))));
  await page.screenshot({ path: f, fullPage: flag("full") });
  console.log('wrote', f);
}
await browser.close(); srv.close();
