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

const COL = [['am2005','Kind of Blue','Miles Davis','kob',98000],['am2005b','OK Computer','Radiohead','okc',241000],['am2004','good kid, m.A.A.d city','Kendrick Lamar','gkmc',176000],['am2010','Rumours','Fleetwood Mac','rumours',212000],['am2008','Illmatic','Nas','illmatic',87000],['am2002','Random Access Memories','Daft Punk','ram',154000]].map(r=>({album_id:r[0],name:r[1],artist:r[2],art:`https://is1-ssl.mzstatic.com/image/thumb/Music/v4/aa/bb/${r[3]}.jpg/100x100bb.jpg`,price:r[4],bought_at:new Date().toISOString(),via_pick:false}));
const ME = '00000000-0000-4000-8000-000000000001';
const NAMES = ['lonerism', 'btb', 'ram', 'sos', 'gkmc', 'okc', 'tpab', 'am', 'mbdtf', 'graduation', 'rumours', 'kob', 'illmatic', 'untrue', 'up', 'discovery'];
const TITLES = ['Lonerism', 'Back to Black', 'Random Access Memories', 'SOS', 'good kid, m.A.A.d city', 'OK Computer', 'To Pimp a Butterfly', 'AM', 'My Beautiful Dark Twisted Fantasy', 'Graduation', 'Rumours', 'Kind of Blue', 'Illmatic', 'Untrue', 'Up', 'Discovery'];
const ARTISTS = ['Tame Impala', 'Amy Winehouse', 'Daft Punk', 'SZA', 'Kendrick Lamar', 'Radiohead', 'Kendrick Lamar', 'Arctic Monkeys', 'Kanye West', 'Kanye West', 'Fleetwood Mac', 'Miles Davis', 'Nas', 'Burial', 'R.E.M.', 'Daft Punk'];
const artUrl = n => `https://is1-ssl.mzstatic.com/image/thumb/Music/v4/aa/bb/${n}.jpg/100x100bb.jpg`;

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' });
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR, serviceWorkers: 'block', hasTouch: true, isMobile: true });
await ctx.route('**/*', r => {
  const u = new URL(r.request().url());
  if (u.hostname === '127.0.0.1' && u.pathname === '/api/collection-prices') return r.fulfill({ json: { items: COL.slice(0,5).map((c,i)=>({id:'mk'+i,album_id:'mk'+i,name:c.name,artist:c.artist,art:c.art,price:c.price+1000*i,owned:i*3})) } });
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
    if (p.includes('/rpc/collection_leaderboard')) return r.fulfill({ json: ['maya','tess','jonah','ivy','sam'].map((u,i)=>({user_id:i?('u'+i):ME,id:i?('u'+i):ME,username:u,avatar_url:'',owned:58-i*9,net_worth:1284500-i*210000,rank:i+1})), headers: { 'access-control-allow-origin': '*' } });
    if (p.includes('/rpc/collection_net_worth')) return r.fulfill({ json: { net_worth: 1284500 }, headers: { 'access-control-allow-origin': '*' } });
    if (p.endsWith('/rest/v1/collection')) return r.fulfill({ json: flag('empty')?[]:COL, headers: { 'access-control-allow-origin': '*' } });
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
const SONGS={};[['Dreams','Fleetwood Mac','Rumours','rumours',10],['Maps','Radiohead','OK Computer','okc',9],['Nights','Frank Ocean','Blonde','sos',9],['Alright','Kendrick Lamar','TPAB','tpab',8],['Do I Wanna Know?','Arctic Monkeys','AM','am',8],['Instant Crush','Daft Punk','RAM','ram',7],['Feels Like We Only Go Backwards','Tame Impala','Lonerism','lonerism',7],['Love Galore','SZA','Ctrl','sos',6],['Runaway','Kanye West','MBDTF','mbdtf',5]].forEach((r,i)=>{SONGS['s'+i]={id:'s'+i,name:r[0],artist:r[1],albumName:r[2],art:artUrl(r[3]),score:r[4],savedAt:now-i*3e6,ratedAt:now-i*3e6};});
const LIKED={};Object.values(SONGS).slice(0,6).forEach((s,i)=>{LIKED['l'+i]={id:'l'+i,name:s.name,artist:s.artist,art:s.art,at:now-i*1e6};});
const user = { id: ME, email: 't@example.test', aud: 'authenticated', role: 'authenticated', user_metadata: { age_band: 'adult', first_name: 'Tess' } };
await page.addInitScript(([u, albums, apple, old, songs, liked]) => {
  const t = Math.floor(Date.now() / 1000);
  localStorage.setItem('vinall_rights', apple ? 'apple' : 'deezer');
  localStorage.setItem('vinall_ui2', old ? '0' : '1');
  localStorage.setItem('sb-cqfxyebejpkyhswolrwi-auth-token', JSON.stringify({ access_token: 'test.' + btoa(JSON.stringify({ sub: u.id, exp: t + 3600 })) + '.x', token_type: 'bearer', expires_in: 3600, expires_at: t + 3600, refresh_token: 'test', user: u }));
  localStorage.setItem('vinall_local_owner', u.id);
  localStorage.setItem('crate_onboard_v1', JSON.stringify({ done: true, at: Date.now(), step: 99, v: 3 }));
  localStorage.setItem('crate_albums_v1', JSON.stringify(albums));
  localStorage.setItem('crate_songs_v1', JSON.stringify(songs));
  localStorage.setItem('crate_liked_songs_v1', JSON.stringify(liked));
}, [user, flag('empty')?{}:albums, flag('apple'), flag('old'), flag('empty')?{}:SONGS, flag('empty')?{}:LIKED]);
await page.goto(`http://127.0.0.1:${port}/?x=1`);
await page.waitForTimeout(2500);
for (const s of screens) {
  if (s !== 'home') { await page.evaluate(m => window.setMode && window.setMode(m), s); await page.waitForTimeout(1200); }
  const f = path.join(outDir, `${flag('old') ? 'old-' : ''}${flag('apple') ? 'apple-' : ''}${s}.png`);
  if (val('eval', '')) console.log(JSON.stringify(await page.evaluate(val('eval', ''))));
  await page.screenshot({ path: f });
  console.log('wrote', f);
}
await browser.close(); srv.close();
