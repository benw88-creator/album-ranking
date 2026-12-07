// UI2 visual sweep: renders every place, page and common sheet of the real app, signed in with
// a seeded crate, at an iPhone viewport WITH emulated safe areas (CDP override, so env() is real),
// screenshots each, and prints mechanical findings: horizontal overflow, elements past the screen
// edge, clipped text without an ellipsis, and the gap between the safe area and the first content.
// Local tooling only. Covers are not served (no artwork in the harness).
//   node ui-sweep.mjs <outdir> [screen,screen,...] [--apple] [--theme bone] [--w 393 --h 852] [--sat 59 --sab 34]
import { chromium } from '@playwright/test';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const argv = process.argv.slice(2);
const flag = n => argv.includes('--' + n);
const VALS = ['--probe', '--w', '--h', '--dpr', '--theme', '--sat', '--sab'];
const val = (n, d) => { const i = argv.indexOf('--' + n); return i >= 0 ? argv[i + 1] : d; };
const pos = argv.filter((a, i) => !a.startsWith('--') && !(i && VALS.includes(argv[i - 1])));
const outDir = path.resolve(pos[0] || 'sweep-out');
const ALL = 'home,foryou,choice,games,wars,rate,albums,songs,liked,collection,profile,about,yourmusic,replay,passport,achievements,rewards,people,grooves,album,settings,notif,missions,editprofile,boards,ask,toast,levelup';
const screens = (pos[1] || ALL).split(',');
const W = +val('w', 393), H = +val('h', 852), DPR = +val('dpr', 2), SAT = +val('sat', 59), SAB = +val('sab', 34);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
fs.mkdirSync(outDir, { recursive: true });

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.jpg': 'image/jpeg' };
const port = 4900 + Math.floor(Math.random() * 300);
const srv = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  const f = path.join(root, u.pathname === '/' ? 'index.html' : decodeURIComponent(u.pathname));
  if (!f.startsWith(root) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(f).pipe(res);
}).listen(port);

const ME = '00000000-0000-4000-8000-000000000001';
const TITLES = ['Lonerism', 'Back to Black', 'Random Access Memories', 'SOS', 'good kid, m.A.A.d city', 'OK Computer', 'To Pimp a Butterfly', 'AM', 'My Beautiful Dark Twisted Fantasy', 'Graduation', 'Rumours', 'Kind of Blue', 'Illmatic', 'Untrue', 'Up', 'Discovery'];
const ARTISTS = ['Tame Impala', 'Amy Winehouse', 'Daft Punk', 'SZA', 'Kendrick Lamar', 'Radiohead', 'Kendrick Lamar', 'Arctic Monkeys', 'Kanye West', 'Kanye West', 'Fleetwood Mac', 'Miles Davis', 'Nas', 'Burial', 'R.E.M.', 'Daft Punk'];
const user = { id: ME, email: 't@example.test', aud: 'authenticated', role: 'authenticated', user_metadata: { age_band: 'adult', first_name: 'Tess' } };
const hdr = { 'access-control-allow-origin': '*' };

const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR, serviceWorkers: 'block', hasTouch: true, isMobile: true });
await ctx.route('**/*', r => {
  const u = new URL(r.request().url());
  if (u.hostname === '127.0.0.1') return r.continue();
  if (u.hostname.endsWith('supabase.co')) {
    const p = u.pathname;
    if (p.includes('/auth/v1/user')) return r.fulfill({ json: user, headers: hdr });
    if (p.includes('/rest/v1/profiles')) {
      const pr = { id: ME, username: 'tess', bio: 'Records, mostly late at night.', avatar_url: '', top3: [], discs: 26432, lifetime_xp: 40000, ratings_visibility: 'public', login_streak: 3 };
      return r.fulfill({ json: r.request().headers().accept?.includes('object+json') ? pr : [pr], headers: hdr });
    }
    return r.fulfill({ json: [], headers: hdr });
  }
  return r.fulfill({ status: 200, body: '' });
});
const page = await ctx.newPage();
try {
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: SAT, topMax: SAT, bottom: SAB, bottomMax: SAB, left: 0, leftMax: 0, right: 0, rightMax: 0 } });
} catch (e) { console.log('[warn] safe-area override unavailable:', e.message.slice(0, 120)); }
page.on('pageerror', e => console.log('[pageerror]', e.message.slice(0, 300)));
page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) console.log('[console.error]', m.text().slice(0, 200)); });

const albums = {}, songs = {}, now = Date.now();
TITLES.forEach((t, i) => {
  albums['am' + (2000 + i)] = { id: 'am' + (2000 + i), name: t, artist: ARTISTS[i], art: '', score: [96, 94, 90, 88, 86, 82, 78, 74, 70, 66, 62, 58, 54, 50, 46, 42][i],
    savedAt: now - i * 86400000, ratedAt: now - i * 86400000, history: [{ s: 60, t: now - 300 * 86400000 }] };
  songs['ams' + (3000 + i)] = { id: 'ams' + (3000 + i), name: 'Track ' + (i + 1) + ' from ' + t, artist: ARTISTS[i], album: t, art: '', score: 90 - i * 3, savedAt: now - i * 3600000, ratedAt: now - i * 3600000 };
});
await page.addInitScript(([u, albums, songs, apple, theme]) => {
  const t = Math.floor(Date.now() / 1000);
  localStorage.setItem('vinall_rights', apple ? 'apple' : 'deezer');
  localStorage.setItem('vinall_ui2', '1');
  localStorage.setItem('vinall_policy_seen', '9');
  localStorage.setItem('sb-cqfxyebejpkyhswolrwi-auth-token', JSON.stringify({ access_token: 'test.' + btoa(JSON.stringify({ sub: u.id, exp: t + 3600 })) + '.x', token_type: 'bearer', expires_in: 3600, expires_at: t + 3600, refresh_token: 'test', user: u }));
  localStorage.setItem('vinall_local_owner', u.id);
  localStorage.setItem('crate_onboard_v1', JSON.stringify({ done: true, at: Date.now(), step: 99, v: 3 }));
  localStorage.setItem('crate_albums_v1', JSON.stringify(albums));
  localStorage.setItem('crate_songs_v1', JSON.stringify(songs));
  if (theme) localStorage.setItem('vinall_theme', theme);
}, [user, albums, songs, flag('apple'), val('theme', '')]);
await page.goto(`http://127.0.0.1:${port}/?x=1`);
await page.waitForTimeout(2800);

const ACT = {
  settings: "document.getElementById('settings-modal').classList.add('open')",
  notif: "document.getElementById('notif-toggle') && document.getElementById('notif-toggle').click()",
  ask: "void window.ask({title:'Remove this album?',body:'It leaves your Crate.',confirm:'Remove',danger:true}); 0",
  toast: "window.toast && toast('Saved to your Crate')",
  levelup: "(function(){var d=document.createElement('div');d.className='lvl-pop';d.style.opacity=1;d.innerHTML='<div class=lp-ring></div><div class=lp-k>Level up</div><div class=lp-n>15</div><div class=lp-s>8,420 XP to Level 16</div>';document.body.appendChild(d)})(); 0",
  missions: "(document.querySelector('.hg-missions,.dm-toggle,[data-missions]')||{click(){}}).click()",
  editprofile: "setMode('profile'); setTimeout(function(){(document.getElementById('prof-edit')||{click(){}}).click()},700)",
  boards: "setMode('games'); setTimeout(function(){ window.Boards && Boards.open && Boards.open() },500)",
  album: "window.openAlbumDetail ? openAlbumDetail('am2000') : setMode('album-detail')",
};
const closeAll = "document.querySelectorAll('.modal.open,.activity.open').forEach(function(m){m.classList.remove('open')});document.querySelectorAll('.lvl-pop').forEach(function(n){n.remove()});document.querySelectorAll('.ask-wrap,.vx-ask,.ask').forEach(function(n){n.remove()})";

function audit(sat) {
  const vw = innerWidth, out = { docOverflow: document.documentElement.scrollWidth - vw, edge: [], clipped: [], top: null };
  const vis = el => { const s = getComputedStyle(el); if (s.visibility === 'hidden' || s.display === 'none' || +s.opacity === 0) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const inScroller = el => { for (let p = el.parentElement; p; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if (o === 'auto' || o === 'scroll' || o === 'hidden' || o === 'clip') return p !== document.body && p !== document.documentElement; } return false; };
  const name = el => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '');
  const activeView = [...document.querySelectorAll('[id^="view-"]')].find(v => v.style.display === 'block');
  const scope = document.querySelector('.modal.open, .activity.open, .sheet.open') || activeView || document.body;
  for (const el of scope.querySelectorAll('*')) {
    if (!vis(el)) continue;
    const r = el.getBoundingClientRect();
    if ((r.right > vw + 1 || r.left < -1) && !inScroller(el) && out.edge.length < 8) out.edge.push(name(el) + ` [${Math.round(r.left)}..${Math.round(r.right)}]`);
    const s = getComputedStyle(el);
    const hasText = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
    if (hasText && (s.overflow !== 'visible' || s.overflowX !== 'visible') && el.scrollWidth > el.clientWidth + 1 && s.textOverflow !== 'ellipsis' && out.clipped.length < 8)
      out.clipped.push(name(el) + ' "' + el.textContent.trim().slice(0, 30) + '"');
  }
  const v = activeView;
  if (v && !document.querySelector('.modal.open, .activity.open')) {
    let best = 1e9, who = '';
    for (const el of v.querySelectorAll('*')) { if (!vis(el) || el.children.length > 3) continue; const r = el.getBoundingClientRect(); if (r.top >= -2 && r.top < best && (el.textContent.trim() || el.tagName === 'IMG' || el.tagName === 'CANVAS' || el.tagName === 'BUTTON')) { best = r.top; who = name(el); } }
    const back = [...v.querySelectorAll('button, a')].find(b => vis(b) && b.getBoundingClientRect().top < 160 && b.getBoundingClientRect().left < 60 && b.getBoundingClientRect().width <= 50);
    const titles = [...v.querySelectorAll('h1,h2,h3,div,span')].filter(e => vis(e) && [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) && e.getBoundingClientRect().top < 320);
    const t = titles.sort((a, b) => parseFloat(getComputedStyle(b).fontSize) - parseFloat(getComputedStyle(a).fontSize))[0];
    out.back = back ? Math.round(back.getBoundingClientRect().top) + '/' + Math.round(back.getBoundingClientRect().height) : '-';
    out.title = t ? Math.round(t.getBoundingClientRect().top) + ' ' + getComputedStyle(t).fontSize + ' "' + t.textContent.trim().slice(0, 14) + '" ' + name(t) : '-';
    out.top = { firstContentY: Math.round(best), minus_safe: Math.round(best - sat), who, scrollY: Math.round(scrollY) };
  }
  return out;
}

for (const [si, s] of screens.entries()) {
  /* g:<card-id> opens a game from the Arcade; go / go2 press the open sheet's main button (no reset between) */
  if (s.startsWith('g:')) { await page.evaluate(closeAll); await page.evaluate(() => setMode('games')); await page.waitForTimeout(600);
    await page.evaluate(id => { const c = document.getElementById(id); (c && (c.querySelector('.gc-go,button') || c)).click(); }, s.slice(2)); await page.waitForTimeout(1500); }
  else if (s.startsWith('go')) { await page.evaluate(() => { const m = [...document.querySelectorAll('.modal.open')].pop(); if (!m) return;
      const b = [...m.querySelectorAll('button')].find(b => b.offsetParent && !b.disabled && /btn-primary|start|play|go|begin/i.test(b.className + ' ' + b.textContent) && !/close/i.test(b.className)); if (b) b.click(); });
    await page.waitForTimeout(1600); }
  else { await page.evaluate(closeAll);
  if (ACT[s]) { await page.evaluate(ACT[s]); await page.waitForTimeout(1300); }
  else { await page.evaluate(m => window.setMode && window.setMode(m), s); await page.waitForTimeout(1300); }
  await page.evaluate(() => scrollTo(0, 0)); }
  const a = await page.evaluate(audit, SAT);
  const bot = await page.evaluate(() => {
    const v = [...document.querySelectorAll('[id^="view-"]')].find(v => v.style.display === 'block'); if (!v || document.querySelector('.modal.open, .activity.open')) return null;
    scrollTo({ top: 1e7, behavior: 'instant' }); const nav = document.querySelector('nav.modes, .u2-nav, #modes'); const navTop = nav && nav.getBoundingClientRect().height ? nav.getBoundingClientRect().top : innerHeight;
    let maxB = 0; for (const el of v.querySelectorAll('*')) { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); if (r.height && r.width && s.visibility !== 'hidden' && s.display !== 'none' && el.children.length === 0 && r.bottom > maxB && r.bottom < innerHeight + 4000) maxB = r.bottom; }
    const res = { lastBottom: Math.round(maxB), navTop: Math.round(navTop), clear: Math.round(navTop - maxB) }; scrollTo({ top: 0, behavior: 'instant' }); return res; });
  if (bot) a.bottom = bot;
  if (flag('steps')) { const tot = await page.evaluate(() => document.documentElement.scrollHeight); for (let y = 0, i = 0; y < tot && i < 8; y += H - 120, i++) { await page.evaluate(y => scrollTo({ top: y, behavior: 'instant' }), y); await page.waitForTimeout(250); await page.screenshot({ path: path.join(outDir, `${s}-${i}.png`) }); } await page.evaluate(() => scrollTo(0, 0)); }
  if (val('probe', '')) console.log('PROBE', s, JSON.stringify(await page.evaluate(val('probe', ''))));
  const tag = (flag('apple') ? 'apple-' : '') + (val('theme', '') ? val('theme') + '-' : '');
  await page.screenshot({ path: path.join(outDir, `${tag}${s.replace(/[:]/g, '-')}-${si}.png`), fullPage: flag('full') });
  const flags = [];
  if (a.docOverflow > 0) flags.push('DOC-OVERFLOW ' + a.docOverflow + 'px');
  if (a.edge.length) flags.push('EDGE ' + a.edge.join(' | '));
  if (a.clipped.length) flags.push('CLIP ' + a.clipped.join(' | '));
  console.log(`${s.padEnd(13)} back=${a.back || '-'} title=${a.title || '-'} bottom=${a.bottom ? a.bottom.clear : '-'} top=${a.top ? a.top.firstContentY + ' (safe+' + a.top.minus_safe + ') ' + a.top.who : '-'}${flags.length ? '\n   ' + flags.join('\n   ') : ''}`);
}
await browser.close(); srv.close();
