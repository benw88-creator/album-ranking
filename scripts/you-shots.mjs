// You page / Home / avatar captures with seeded accounts (Lab tooling, mocked Supabase, no network).
//   node you-shots.mjs <outdir> [screens] [--acct new|full|long|fav|photo] [--apple] [--webkit] [--w 393 --h 852 --sat 59 --sab 34] [--theme key] [--eval js]
// Screens: any setMode id (home, profile, about, favourites, yourmusic...). Prints scrollHeight vs clientHeight for each.
import { chromium, webkit } from '@playwright/test';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const argv = process.argv.slice(2);
const flag = n => argv.includes('--' + n);
const val = (n, d) => { const i = argv.indexOf('--' + n); return i >= 0 ? argv[i + 1] : d; };
const VALS = ['--w', '--h', '--dpr', '--acct', '--theme', '--eval', '--sat', '--sab', '--do', '--sp', '--fol', '--friends', '--scroll'];
// Real-data mocks (You redesign 2026-12-11): --friends N (mutual follows), --fol 'followers,following',
// --sp none|wait|on (crate_spotify_v1), --cal (a week of Calendar days), --scroll y1,y2 (viewport shots at offsets).
const pos = argv.filter((a, i) => !a.startsWith('--') && !(i && VALS.includes(argv[i - 1])));
const outDir = path.resolve(pos[0] || 'you-out');
const screens = (pos[1] || 'home,profile').split(',');
const W = +val('w', 393), H = +val('h', 852), DPR = +val('dpr', 2), ACCT = val('acct', 'full');
const SAT = val('sat', H <= 700 ? '20' : '59'), SAB = val('sab', H <= 700 ? '0' : '34');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
fs.mkdirSync(outDir, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.jpg': 'image/jpeg' };
const port = 4900 + Math.floor(Math.random() * 300);
const srv = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  const f = path.join(root, u.pathname === '/' ? 'index.html' : decodeURIComponent(u.pathname));
  if (!f.startsWith(root) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  if (path.basename(f) === 'index.html') { res.end(fs.readFileSync(f, 'utf8').replace('</head>', `<style>:root{--u2-sat:${SAT}px;--u2-sab:${SAB}px}</style></head>`)); return; }
  fs.createReadStream(f).pipe(res);
}).listen(port);

const ME = '6c1f0e2a-4b7d-4f1e-9a3c-' + (ACCT === 'long' ? '0000000000aa' : '000000000001');
const NEW = ACCT === 'new';
const TITLES = ['Lonerism', 'Back to Black', 'Random Access Memories', 'SOS', 'good kid, m.A.A.d city', 'OK Computer', 'To Pimp a Butterfly', 'AM', 'My Beautiful Dark Twisted Fantasy', 'Graduation', 'Rumours', 'Kind of Blue', 'Illmatic', 'Untrue', 'Up', 'Discovery'];
const ARTISTS = ['Tame Impala', 'Amy Winehouse', 'Daft Punk', 'SZA', 'Kendrick Lamar', 'Radiohead', 'Kendrick Lamar', 'Arctic Monkeys', 'Kanye West', 'Kanye West', 'Fleetwood Mac', 'Miles Davis', 'Nas', 'Burial', 'R.E.M.', 'Daft Punk'];
const COLS = ['#c0392b', '#2c3e50', '#16a085', '#8e44ad', '#d35400', '#2980b9', '#27ae60', '#7f8c8d', '#e67e22', '#9b59b6', '#34495e', '#1abc9c', '#f39c12', '#95a5a6', '#e74c3c', '#3498db'];
const artUrl = i => `https://is1-ssl.mzstatic.com/image/thumb/Music/v4/x/${i}.jpg/320x320bb.jpg`;
const sleeveSvg = c => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="${c}"/><circle cx="5" cy="5" r="3" fill="rgba(0,0,0,.25)"/></svg>`;
const prof = {
  id: ME, username: ACCT === 'long' ? 'thelongestusernameallowedhere' : 'tess', bio: NEW ? '' : 'Rates everything. Still sorry about Back to Black.',
  avatar_url: ACCT === 'photo' ? 'https://photos.example.test/me.jpg' : '', ratings_visibility: 'public', login_streak: 3, streak_best: NEW ? 0 : 12,
  discs: NEW ? 0 : 26432, lifetime_xp: NEW ? 0 : 140000,
  top3: NEW ? [] : [0, 1, 2].map(i => ({ id: 'am' + (2000 + i), name: TITLES[i], artist: ARTISTS[i], art: artUrl(i) })),
  top_songs_now: NEW ? [] : [{ name: 'Let It Happen', artist: 'Tame Impala', art: artUrl(0) }, { name: 'Kill Bill', artist: 'SZA', art: artUrl(3) }],
  top_songs_all: [], badges: ACCT === 'long' ? ['og', 'verified', 'ceo'] : (NEW ? [] : ['og']), og_number: 7,
  fav_artist: (ACCT === 'fav' || ACCT === 'full' || ACCT === 'long') ? { id: '27', name: 'Daft Punk', image: 'https://e-cdns-images.dzcdn.net/images/artist/x/500x500.jpg' } : null,
  active_tag: null,
  active_theme: val('theme', '') || undefined, owned_themes: ['classic', val('theme', 'classic')], is_admin: flag('admin')
};
if (flag('cos')) Object.assign(prof, { active_banner: 'aurora', owned_banners: ['aurora'], active_flair: 'foil', owned_flairs: ['foil'], active_frame: 'gold', owned_frames: ['gold'] });
if (ACCT === 'long') Object.assign(prof, { bio: 'A very long bio that goes on and on about every record I have ever loved, which is a lot of records, honestly far too many.' });
const browser = await (flag('webkit') ? webkit : chromium).launch(flag('webkit') ? {} : { executablePath: process.env.CHROME_PATH });
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR, serviceWorkers: 'block', hasTouch: true, isMobile: !flag('webkit') });
const H_ = { 'access-control-allow-origin': '*' };
await ctx.route('**/*', r => {
  const u = new URL(r.request().url());
  if (u.hostname === '127.0.0.1') return r.continue();
  if (/mzstatic\.com$|dzcdn\.net$/.test(u.hostname)) { const m = /\/(\d+)\.jpg/.exec(u.pathname); return r.fulfill({ body: sleeveSvg(COLS[m ? +m[1] % 16 : 0]), contentType: 'image/svg+xml' }); }
  if (u.hostname === 'photos.example.test') return r.fulfill({ body: fs.readFileSync(path.join(root, 'assets/auth-hero.webp')), contentType: 'image/webp' });
  if (u.hostname.endsWith('supabase.co')) {
    const p = u.pathname;
    if (p.includes('/auth/v1/user')) return r.fulfill({ json: { id: ME, email: 't@example.test', aud: 'authenticated', role: 'authenticated', user_metadata: { age_band: 'adult', first_name: 'Tess' } }, headers: H_ });
    if (p.includes('/rest/v1/profiles')) return r.fulfill({ json: r.request().headers().accept?.includes('object+json') ? prof : [prof], headers: H_ });
    if (p.includes('collection_net_worth')) return r.fulfill({ json: { net_worth: NEW ? 0 : 48200 }, headers: H_ });
    if (p.includes('social_friends')) return r.fulfill({ json: FRIENDS, headers: H_ });
    if (p.includes('/rest/v1/follows') && r.request().method() === 'HEAD') { const fol = val('fol', '0,0').split(',').map(Number); const n = u.search.includes('following_id=eq.') ? fol[0] : fol[1]; return r.fulfill({ status: 200, body: '', headers: { ...H_, 'content-range': '*/' + n, 'access-control-expose-headers': 'content-range' } }); }
    return r.fulfill({ json: [], headers: H_ });
  }
  return r.fulfill({ status: 200, body: '' });
});
const FN = ['maya', 'jules', 'okoro', 'sam.r', 'devi', 'kit', 'lou', 'arlo', 'nina'];
const FRIENDS = Array.from({ length: +val('friends', 0) }, (_, i) => ({ id: '7d2e0000-0000-4000-8000-00000000000' + i, username: FN[i % FN.length], avatar_url: i % 3 === 1 ? 'https://photos.example.test/f' + i + '.jpg' : '', last_asked: null }));
const page = await ctx.newPage();
page.on('pageerror', e => console.log('[pageerror]', e.message.slice(0, 300)));
const albums = {}, now = Date.now();
if (!NEW) TITLES.forEach((t, i) => { albums['am' + (2000 + i)] = { id: 'am' + (2000 + i), name: t, artist: ARTISTS[i], art: artUrl(i), score: 96 - i * 3, savedAt: now - i * 864e5, ratedAt: now - i * 864e5, history: [{ s: 60, t: now - 300 * 864e5 }] }; });
const user = { id: ME, email: 't@example.test', aud: 'authenticated', role: 'authenticated', user_metadata: { age_band: 'adult', first_name: 'Tess' } };
const SP = val('sp', 'none'), dayMs = 864e5;
const spState = SP === 'on' ? { importedAt: now - 3 * dayMs, imported: Object.fromEntries([...Array(140)].map((_, i) => [(i % 7 ? 'spotify:track:' : 'spotify:album:') + i, { id: 'am' + (3000 + i), name: 'T' + i, artist: 'A' }])) } : SP === 'wait' ? { requestedAt: now - 2 * dayMs } : null;
const ld = d => { const x = new Date(now - d * dayMs); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
const calState = flag('cal') ? { v: 1, d: Object.fromEntries([1, 2, 3].map(d => [ld(d), { s: { id: 'am' + (2000 + d), name: TITLES[d], artist: ARTISTS[d], album: TITLES[d], art: artUrl(d) }, mood: 'calm', note: d === 1 ? 'x' : '', at: now - d * dayMs }])), w: {}, m: {}, r: {} } : null;
await page.addInitScript(([sp, cal]) => { if (sp) localStorage.setItem('crate_spotify_v1', JSON.stringify(sp)); if (cal) localStorage.setItem('crate_calendar_v1', JSON.stringify(cal)); }, [spState, calState]);
await page.addInitScript(([u, albums, apple, theme]) => {
  const t = Math.floor(Date.now() / 1000);
  localStorage.setItem('vinall_rights', apple ? 'apple' : 'deezer');
  localStorage.setItem('vinall_ui2', '1');
  localStorage.setItem('vinall_policy_seen', '1');
  localStorage.setItem('sb-obqwjntjlyuawmybkddm-auth-token', JSON.stringify({ access_token: 'test.' + btoa(JSON.stringify({ sub: u.id, exp: t + 3600 })) + '.x', token_type: 'bearer', expires_in: 3600, expires_at: t + 3600, refresh_token: 'test', user: u }));
  localStorage.setItem('vinall_local_owner', u.id);
  localStorage.setItem('crate_onboard_v1', JSON.stringify({ done: true, at: Date.now(), step: 99, v: 3, f: 2 }));
  localStorage.setItem('crate_albums_v1', JSON.stringify(albums));
  if (theme) localStorage.setItem('crate_theme', theme);
}, [user, albums, flag('apple'), val('theme', '')]);
await page.goto(`http://127.0.0.1:${port}/?x=1`);
await page.waitForTimeout(2500);
const tag = [ACCT, flag('apple') ? 'apple' : '', flag('webkit') ? 'wk' : '', W + 'x' + H, val('theme', '')].filter(Boolean).join('-');
for (const s of screens) {
  if (s !== 'home') { await page.evaluate(m => window.setMode && window.setMode(m), s); await page.waitForTimeout(1400); }
  if (val('do', '')) { await page.evaluate(val('do', '')); await page.waitForTimeout(800); }
  const m = await page.evaluate(m => { const se = document.scrollingElement; const v = document.getElementById('view-' + m); return { scrollH: se.scrollHeight, clientH: se.clientHeight, view: v ? Math.round(v.getBoundingClientRect().bottom) : null }; }, s);
  if (val('eval', '')) console.log(JSON.stringify(await page.evaluate(val('eval', ''))));
  const f = path.join(outDir, `${tag}-${s}.png`);
  await page.screenshot({ path: f, fullPage: flag('full') });
  console.log('wrote', f, JSON.stringify(m));
  for (const y of (val('scroll', '') ? val('scroll', '').split(',') : [])) {
    await page.evaluate(y => window.scrollTo(0, y === 'end' ? 1e6 : +y), y); await page.waitForTimeout(500);
    const g = path.join(outDir, `${tag}-${s}-y${y}.png`); await page.screenshot({ path: g }); console.log('wrote', g);
  }
}
await browser.close(); srv.close();
