// Renders UI2 screens from the real app, signed in with a seeded crate, for side-by-side
// comparison with the DRAFT references.  Local tooling only (uses the draft's sample
// sleeves for pictures; those are NEVER served by or committed to the app).
//   node u2-shots.mjs <outdir> [screen,screen,...] [--apple] [--old] [--w 393 --h 852]
// Screens: home foryou choice games albums songs profile rate  (or any setMode view id)
import { chromium, webkit } from '@playwright/test';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const argv = process.argv.slice(2);
const flag = n => argv.includes('--' + n);
const val = (n, d) => { const i = argv.indexOf('--' + n); return i >= 0 ? argv[i + 1] : d; };
const pos0 = argv.filter((a, i) => !a.startsWith('--') && !(i && ['--w', '--h', '--dpr', '--art', '--eval', '--sat', '--sab', '--wait', '--q'].includes(argv[i - 1])));
const pos = pos0;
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
const DZ = [...fs.readFileSync(path.join(root, 'index.html'), 'utf8').matchAll(/'(https:\/\/cdn-images\.dzcdn\.net\/images\/cover\/[0-9a-f]{32}\/1000x1000-000000-80-0-0\.jpg)'/g)].map(m => m[1]);
const artUrl = (n, i) => DZ[i * 7 % DZ.length];

const browser = flag('webkit') ? await webkit.launch() : await chromium.launch({ ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR, serviceWorkers: 'block', hasTouch: true, isMobile: true });
await ctx.route('**/*', r => {
  const u = new URL(r.request().url());
  if (u.hostname === '127.0.0.1') return r.continue();
  if (/mzstatic\.com$/.test(u.hostname)) {
    const n = path.basename(u.pathname.split('.jpg')[0]);
    const f = path.join(ART, n + '.jpg');
    return fs.existsSync(f) ? r.fulfill({ body: fs.readFileSync(f), contentType: 'image/jpeg' }) : r.continue();
  }
  if (u.hostname.endsWith('supabase.co')) {
    const p = u.pathname;
    if (p.includes('/auth/v1/user')) return r.fulfill({ json: { id: ME, email: 't@example.test', aud: 'authenticated', role: 'authenticated', user_metadata: { age_band: 'adult', first_name: 'Tess' } }, headers: { 'access-control-allow-origin': '*' } });
    if (p.includes('/rest/v1/profiles')) { const pr = { id: ME, username: 'tess', bio: '', avatar_url: '', top3: [], discs: 26432, lifetime_xp: 40000, ratings_visibility: 'public', login_streak: 3 };
      return r.fulfill({ json: r.request().headers().accept?.includes('object+json') ? pr : [pr], headers: { 'access-control-allow-origin': '*' } }); }
    return r.fulfill({ json: [], headers: { 'access-control-allow-origin': '*' } });
  }
  if (/dzcdn\.net$|deezer\.com$/.test(u.hostname)) return r.continue();
  return r.fulfill({ status: 200, body: '' });
});
const page = await ctx.newPage();
if (flag('realsafe')) { const cdp = await ctx.newCDPSession(page); await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: +val('sat', 59), topMax: +val('sat', 59), bottom: +val('sab', 34), bottomMax: +val('sab', 34), left: 0, leftMax: 0, right: 0, rightMax: 0 } }); }
page.on('pageerror', e => console.log('[pageerror]', e.message.slice(0, 300)));
page.on('console', m => { if (m.type() === 'error') console.log('[console.error]', m.text().slice(0, 200)); });
const albums = {}, now = Date.now();
NAMES.forEach((n, i) => { albums['am' + (2000 + i)] = { id: 'am' + (2000 + i), name: TITLES[i], artist: ARTISTS[i], art: artUrl(n, i), score: [96, 94, 90, 88, 86, 82, 78, 74, 70, 66, 62, 58, 54, 50, 46, 42][i],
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
}, [user, flag('empty') ? {} : albums, flag('apple'), flag('old')]);
await page.addInitScript(([t, b]) => { document.addEventListener('DOMContentLoaded', () => { if (window.__realsafe) return; document.documentElement.style.setProperty('--u2-sat', t + 'px'); document.documentElement.style.setProperty('--u2-sab', b + 'px'); }); }, [+val('sat', 59), +val('sab', 34)]);
if (flag('realsafe')) await page.addInitScript(() => { window.__realsafe = 1; });
await page.goto(`http://127.0.0.1:${port}/?x=1` + (val('q', '') ? '&' + val('q', '') : ''));
await page.waitForTimeout(+val('wait', 2500));
for (const s of screens) {
  if (s !== 'home') { await page.evaluate(m => window.setMode && window.setMode(m), s); await page.waitForTimeout(1200); }
  const f = path.join(outDir, `${flag('old') ? 'old-' : ''}${flag('apple') ? 'apple-' : ''}${s}.png`);
  if (val('eval', '')) console.log(JSON.stringify(await page.evaluate(val('eval', ''))));
  console.log('metrics', JSON.stringify(await page.evaluate(() => { const se = document.scrollingElement; return { sh: se.scrollHeight, ih: innerHeight, sy: se.scrollY }; })));
  await page.screenshot({ path: f });
  console.log('wrote', f);
}
await browser.close(); srv.close();
