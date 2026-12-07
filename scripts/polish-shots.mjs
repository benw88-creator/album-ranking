// UI2 polish captures: the real app, signed in with a seeded crate (coloured sleeves, an Up next
// queue, a Philippines artist for Passport, a name flair, mocked Daily Missions), at an iPhone
// viewport with emulated safe areas. Local tooling only; no network beyond 127.0.0.1.
//   node polish-shots.mjs <outdir> <step,step,...> [--w 393 --h 852] [--flair phosphor] [--empty] [--webkit]
// A step is a mode name (setMode), an action key below, or mode@<scrollY>.
import { chromium, webkit } from '@playwright/test';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const argv = process.argv.slice(2);
const val = (n, d) => { const i = argv.indexOf('--' + n); return i >= 0 ? argv[i + 1] : d; };
const has = n => argv.includes('--' + n);
const VALS = ['--w', '--h', '--flair', '--sat', '--sab'];
const pos = argv.filter((a, i) => !a.startsWith('--') && !(i && VALS.includes(argv[i - 1])));
const outDir = path.resolve(pos[0] || 'polish-out');
const steps = (pos[1] || 'rate').split(',');
const W = +val('w', 393), H = +val('h', 852), SAT = +val('sat', 59), SAB = +val('sab', 34);
const FLAIR = val('flair', 'phosphor'), EMPTY = has('empty'), WK = has('webkit');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
fs.mkdirSync(outDir, { recursive: true });

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.jpg': 'image/jpeg' };
const port = 5200 + Math.floor(Math.random() * 300);
const srv = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  const f = path.join(root, u.pathname === '/' ? 'index.html' : decodeURIComponent(u.pathname));
  if (!f.startsWith(root) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(f).pipe(res);
}).listen(port);

const ME = '00000000-0000-4000-8000-000000000001';
const TITLES = ['Lonerism', 'Back to Black', 'Random Access Memories', 'SOS', 'good kid, m.A.A.d city', 'OK Computer', 'To Pimp a Butterfly', 'AM', 'My Beautiful Dark Twisted Fantasy', 'Graduation', 'Rumours', 'Kind of Blue', 'Illmatic', 'Untrue', 'Up', 'Cutterpillow'];
const ARTISTS = ['Tame Impala', 'Amy Winehouse', 'Daft Punk', 'SZA', 'Kendrick Lamar', 'Radiohead', 'Kendrick Lamar', 'Arctic Monkeys', 'Kanye West', 'Kanye West', 'Fleetwood Mac', 'Miles Davis', 'Nas', 'Burial', 'R.E.M.', 'Eraserheads'];
const HUES = [20, 350, 200, 280, 40, 190, 120, 0, 330, 260, 30, 220, 60, 240, 170, 300];
const art = i => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><defs><linearGradient id="g" x2="1" y2="1"><stop offset="0" stop-color="hsl(${HUES[i % 16]},60%,55%)"/><stop offset="1" stop-color="hsl(${(HUES[i % 16] + 50) % 360},55%,25%)"/></linearGradient></defs><rect width="10" height="10" fill="url(#g)"/><circle cx="6.5" cy="4" r="2" fill="rgba(255,255,255,.25)"/></svg>`);
const user = { id: ME, email: 't@example.test', aud: 'authenticated', role: 'authenticated', user_metadata: { age_band: 'adult', first_name: 'Ben' } };
const hdr = { 'access-control-allow-origin': '*' };
const MISSIONS = { date: '2026-12-06', claimed: 1, missions: [
  { key: 'rate3', label: 'Rate 3 albums', target: 3, progress: 3, reward: 1500, done: true, claimed: true },
  { key: 'lore5', label: 'Answer 5 questions', target: 5, progress: 5, reward: 1000, done: true, claimed: false },
  { key: 'game1', label: 'Play a daily game', target: 1, progress: 0, reward: 2000, done: false, claimed: false }] };

const browser = await (WK ? webkit : chromium).launch(!WK && process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, serviceWorkers: 'block', hasTouch: true, isMobile: !WK });
await ctx.route('**/*', r => {
  const u = new URL(r.request().url());
  if (u.hostname === '127.0.0.1') return r.continue();
  if (u.hostname.endsWith('supabase.co')) {
    const p = u.pathname;
    if (p.includes('/auth/v1/user')) return r.fulfill({ json: user, headers: hdr });
    if (p.includes('/rpc/daily_missions_status')) return r.fulfill({ json: MISSIONS, headers: hdr });
    if (p.includes('/rest/v1/profiles')) {
      const pr = { id: ME, username: 'Ben', bio: 'Records, mostly late at night.', avatar_url: '', top3: [], discs: 26432, lifetime_xp: 40000, ratings_visibility: 'public', login_streak: 3, active_flair: FLAIR, owned_flairs: [FLAIR] };
      return r.fulfill({ json: r.request().headers().accept?.includes('object+json') ? pr : [pr], headers: hdr });
    }
    return r.fulfill({ json: [], headers: hdr });
  }
  if (u.hostname.endsWith('itunes.apple.com')) {
    const results = Array.from({ length: 12 }, (_, i) => ({ wrapperType: 'collection', collectionType: 'Album', collectionId: 900 + i, artistId: 50 + i,
      collectionName: ['Blonde', 'Channel Orange', 'Endless', 'Nostalgia, Ultra', 'Blonded Los Santos 97.8 FM (Radio Show With a Really Long Title)'][i % 5] + (i > 4 ? ' (Deluxe ' + i + ')' : ''),
      artistName: 'Frank Ocean', artworkUrl100: art(i), releaseDate: '2016-08-20T07:00:00Z', trackCount: 17, primaryGenreName: 'R&B/Soul' }));
    return r.fulfill({ json: { resultCount: results.length, results }, headers: hdr });
  }
  return r.fulfill({ status: 200, body: '' });
});
const page = await ctx.newPage();
if (!WK) try {
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: SAT, topMax: SAT, bottom: SAB, bottomMax: SAB, left: 0, leftMax: 0, right: 0, rightMax: 0 } });
} catch (e) { console.log('[warn] safe-area override unavailable'); }
page.on('pageerror', e => console.log('[pageerror]', e.message.slice(0, 300)));
page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) console.log('[console.error]', m.text().slice(0, 200)); });

const albums = {}, songs = {}, shortlist = {}, now = Date.now();
if (!EMPTY) {
  TITLES.forEach((t, i) => {
    albums['am' + (2000 + i)] = { id: 'am' + (2000 + i), name: t, artist: ARTISTS[i], art: art(i), score: [96, 94, 90, 88, 86, 82, 78, 74, 70, 66, 62, 58, 54, 50, 46, 42][i],
      savedAt: now - i * 86400000, ratedAt: now - i * 86400000, history: [{ s: 60, t: now - 300 * 86400000 }] };
    songs['ams' + (3000 + i)] = { id: 'ams' + (3000 + i), name: 'Track ' + (i + 1) + ' from ' + t, artist: ARTISTS[i], album: t, art: art(i), score: 90 - i * 3, savedAt: now - i * 3600000, ratedAt: now - i * 3600000 };
  });
  [['Blonde', 'Frank Ocean', 'from For You'], ['In Rainbows', 'Radiohead', ''], ['Currents', 'Tame Impala', 'Taste Match'], ['Madvillainy', 'Madvillain', ''], ['Hounds of Love', 'Kate Bush', 'liked a song'], ['Since I Left You', 'The Avalanches', '']]
    .forEach(([n, a, why], i) => { shortlist['amq' + i] = { id: 'amq' + i, name: n, artist: a, art: art(i + 5), why, savedAt: now - i * 60000 }; });
}
const origins = { tameimpala: 'AU', amywinehouse: 'GB', daftpunk: 'FR', sza: 'US', kendricklamar: 'US', radiohead: 'GB', arcticmonkeys: 'GB', kanyewest: 'US', fleetwoodmac: 'GB', milesdavis: 'US', nas: 'US', burial: 'GB', rem: 'US', eraserheads: 'PH' };
await page.addInitScript(([u, albums, songs, shortlist, origins]) => {
  const t = Math.floor(Date.now() / 1000);
  localStorage.setItem('vinall_rights', 'apple');
  localStorage.setItem('vinall_ui2', '1');
  localStorage.setItem('vinall_policy_seen', '9');
  localStorage.setItem('sb-cqfxyebejpkyhswolrwi-auth-token', JSON.stringify({ access_token: 'test.' + btoa(JSON.stringify({ sub: u.id, exp: t + 3600 })) + '.x', token_type: 'bearer', expires_in: 3600, expires_at: t + 3600, refresh_token: 'test', user: u }));
  localStorage.setItem('vinall_local_owner', u.id);
  localStorage.setItem('crate_onboard_v1', JSON.stringify({ done: true, at: Date.now(), step: 99, v: 3 }));
  localStorage.setItem('crate_albums_v1', JSON.stringify(albums));
  localStorage.setItem('crate_songs_v1', JSON.stringify(songs));
  localStorage.setItem('crate_shortlist_v1', JSON.stringify(shortlist));
  if (!localStorage.getItem('vinall_origins_v1')) localStorage.setItem('vinall_origins_v1', JSON.stringify(Object.fromEntries(Object.entries(origins).map(([k, v]) => [k, [v, Date.now()]]))));
}, [user, albums, songs, shortlist, origins]);
if (process.env.INIT) await page.addInitScript(process.env.INIT);   // extra seed, e.g. an import for Your music
await page.goto(`http://127.0.0.1:${port}/?x=1`);
await page.waitForTimeout(2800);

const ACT = {
  missions: "setMode('home'); setTimeout(function(){ document.getElementById('dm-toggle').click() }, 500)",
  settings: "window.openSettings ? openSettings() : document.getElementById('settings-modal').classList.add('open')",
  search: "setMode('rate'); setTimeout(function(){ var i=document.getElementById('search-input'); i.focus(); i.value='frank ocean'; i.dispatchEvent(new Event('input',{bubbles:true})); }, 400)",
  upnext: "setMode('rate'); setTimeout(function(){ var b=document.querySelector('[data-rx-all]'); b && b.click(); }, 500)",
  notif: "setMode('home'); setTimeout(function(){ document.getElementById('notif-toggle').click() }, 500)",
  press: "document.querySelector('nav.modes .nav-rate').classList.add('rx-fake-press')",
};
const closeAll = "document.querySelectorAll('.modal.open,.activity.open').forEach(function(m){m.classList.remove('open')})";

for (const [i, s] of steps.entries()) {
  const [name, sy] = s.split('@');
  await page.evaluate(closeAll);
  if (ACT[name]) await page.evaluate(ACT[name]);
  else await page.evaluate(m => window.setMode && window.setMode(m), name);
  await page.waitForTimeout(1500);
  await page.evaluate(y => scrollTo(0, +y || 0), sy || 0);
  await page.waitForTimeout(400);
  const info = await page.evaluate(() => ({ docH: document.documentElement.scrollHeight, vh: innerHeight, over: document.documentElement.scrollWidth - innerWidth }));
  console.log(s.padEnd(16), JSON.stringify(info));
  await page.screenshot({ path: path.join(outDir, `${String(i).padStart(2, '0')}-${name}${sy ? '-' + sy : ''}.png`) });
}
if (process.env.EVAL) console.log(await page.evaluate(process.env.EVAL));
if (process.env.AFTER) await page.screenshot({ path: path.join(outDir, 'zz-after.png') });
await browser.close(); srv.close();
