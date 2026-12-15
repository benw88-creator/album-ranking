// UI2 visual sweep: renders every place, page and common sheet of the real app, signed in with
// a seeded crate, at an iPhone viewport WITH emulated safe areas (CDP override, so env() is real),
// screenshots each, and prints mechanical findings: horizontal overflow, elements past the screen
// edge, clipped text without an ellipsis, and the gap between the safe area and the first content.
// Local tooling only. Covers are not served (no artwork in the harness).
//   node ui-sweep.mjs <outdir> [screen,screen,...] [--apple] [--theme bone] [--w 393 --h 852] [--sat 59 --sab 34]
import { chromium, webkit } from '@playwright/test';
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.join(path.dirname(fileURLToPath(import.meta.url)), '.browsers');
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
const ALL = 'home,foryou,choice,games,wars,rate,albums,songs,liked,collection,profile,about,yourmusic,replay,passport,achievements,rewards,people,album,settings,notif,missions,editprofile,boards,ask,toast';
const screens = (pos[1] || ALL).split(',');
const WK = flag('webkit');
const W = +val('w', 393), H = +val('h', 852), DPR = +val('dpr', 2), SAT = +val('sat', 59), SAB = +val('sab', 34);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
fs.mkdirSync(outDir, { recursive: true });

function artSvg(n) { const h1 = (n * 47) % 360, h2 = (h1 + 40 + n * 13) % 360; return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${h1} 60% 45%)"/><stop offset="1" stop-color="hsl(${h2} 70% 18%)"/></linearGradient></defs><rect width="600" height="600" fill="url(#g)"/><circle cx="${180 + (n * 23) % 240}" cy="${220 + (n * 31) % 200}" r="${90 + (n * 7) % 80}" fill="hsl(${h2} 80% 70% / .55)"/></svg>`; }
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.jpg': 'image/jpeg' };
const port = 4900 + Math.floor(Math.random() * 300);
const srv = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  /* /__art/<n>.svg: a stand-in sleeve (two-tone, a shape, a title line), so sheets are judged with artwork in them */
  const am = u.pathname.match(/^\/__art\/(\d+)\.svg$/);
  if (am) {
    res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-store' });
    res.end(artSvg(+am[1]));
    return;
  }
  if (false) { const n = 0, h1 = 0, h2 = 0; res.end(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${h1} 60% 45%)"/><stop offset="1" stop-color="hsl(${h2} 70% 18%)"/></linearGradient></defs><rect width="600" height="600" fill="url(#g)"/><circle cx="${180 + (n * 23) % 240}" cy="${220 + (n * 31) % 200}" r="${90 + (n * 7) % 80}" fill="hsl(${h2} 80% 70% / .55)"/><text x="40" y="560" font-family="Georgia" font-size="54" fill="#fff" opacity=".85">No. ${n}</text></svg>`);
    return;
  }
  const f = path.join(root, u.pathname === '/' ? 'index.html' : decodeURIComponent(u.pathname));
  if (!f.startsWith(root) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  /* WebKit on a desktop has env(safe-area-inset-*) = 0: serve the text files with the iPhone's insets written in */
  if (WK && /\.(css|html|js)$/.test(f)) {
    const ins = { top: SAT, bottom: SAB, left: 0, right: 0 };
    res.end(fs.readFileSync(f, 'utf8').replace(/env\(\s*safe-area-inset-(top|bottom|left|right)\s*(?:,\s*([^()]*(?:\([^()]*\))?[^()]*))?\)/g, (m, k) => ins[k] + 'px'));
    return;
  }
  fs.createReadStream(f).pipe(res);
}).listen(port);

const ME = '00000000-0000-4000-8000-000000000001';
const TITLES = ['Lonerism', 'Back to Black', 'Random Access Memories', 'SOS', 'good kid, m.A.A.d city', 'OK Computer', 'To Pimp a Butterfly', 'AM', 'My Beautiful Dark Twisted Fantasy', 'Graduation', 'Rumours', 'Kind of Blue', 'Illmatic', 'Untrue', 'Up', 'Discovery'];
const ARTISTS = ['Tame Impala', 'Amy Winehouse', 'Daft Punk', 'SZA', 'Kendrick Lamar', 'Radiohead', 'Kendrick Lamar', 'Arctic Monkeys', 'Kanye West', 'Kanye West', 'Fleetwood Mac', 'Miles Davis', 'Nas', 'Burial', 'R.E.M.', 'Daft Punk'];
const user = { id: ME, email: 't@example.test', aud: 'authenticated', role: 'authenticated', user_metadata: { age_band: 'adult', first_name: 'Tess' } };
const hdr = { 'access-control-allow-origin': '*' };

const browser = WK ? await webkit.launch() : await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR, serviceWorkers: 'block', hasTouch: true, isMobile: true });
await ctx.route('**/*', r => {
  const u = new URL(r.request().url());
  if (u.hostname === '127.0.0.1') return r.continue();
  if (u.hostname.endsWith('supabase.co')) {
    const p = u.pathname;
    if (p.includes('/auth/v1/user')) return flag('signedout') ? r.fulfill({ status: 401, json: { message: 'no session' }, headers: hdr }) : r.fulfill({ json: user, headers: hdr });
    if (p.includes('/rest/v1/profiles')) {
      const pr = { id: ME, username: 'tess', bio: 'Records, mostly late at night.', avatar_url: '', top3: [], discs: 26432, lifetime_xp: 40000, ratings_visibility: 'public', login_streak: 3 };
      return r.fulfill({ json: r.request().headers().accept?.includes('object+json') ? pr : [pr], headers: hdr });
    }
    return r.fulfill({ json: [], headers: hdr });
  }
  /* any outside sleeve (Apple, Deezer, Time Machine's pool) gets a stand-in, so screens are judged with artwork */
  if (r.request().resourceType() === 'image' && !flag('noart')) { let h = 0; for (const c of u.pathname) h = (h * 31 + c.charCodeAt(0)) % 997; return WK ? r.fulfill({ status: 200, contentType: 'image/svg+xml', body: artSvg(h % 60) }) : r.fulfill({ status: 302, headers: { location: `http://127.0.0.1:${port}/__art/${h % 60}.svg` } }); }
  return r.fulfill({ status: 200, body: '' });
});
const page = await ctx.newPage();
if (!WK) try {
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: SAT, topMax: SAT, bottom: SAB, bottomMax: SAB, left: 0, leftMax: 0, right: 0, rightMax: 0 } });
} catch (e) { console.log('[warn] safe-area override unavailable:', e.message.slice(0, 120)); }
page.on('pageerror', e => console.log('[pageerror]', e.message.slice(0, 300)));
page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) console.log('[console.error]', m.text().slice(0, 200)); });

const albums = {}, songs = {}, now = Date.now();
TITLES.forEach((t, i) => {
  albums['am' + (2000 + i)] = { id: 'am' + (2000 + i), name: t, artist: ARTISTS[i], art: flag('noart') ? '' : '/__art/' + i + '.svg', year: 1990 + i, score: [96, 94, 90, 88, 86, 82, 78, 74, 70, 66, 62, 58, 54, 50, 46, 42][i],
    savedAt: now - i * 86400000, ratedAt: now - i * 86400000, history: [{ s: 60, t: now - 300 * 86400000 }] };
  songs['ams' + (3000 + i)] = { id: 'ams' + (3000 + i), name: 'Track ' + (i + 1) + ' from ' + t, artist: ARTISTS[i], album: t, art: flag('noart') ? '' : '/__art/' + (i + 20) + '.svg', score: 90 - i * 3, savedAt: now - i * 3600000, ratedAt: now - i * 3600000 };
});
await page.addInitScript(([u, albums, songs, apple, theme, unl, signedOut]) => {
  const t = Math.floor(Date.now() / 1000);
  localStorage.setItem('vinall_rights', apple ? 'apple' : 'deezer');
  localStorage.setItem('vinall_ui2', '1');
  localStorage.setItem('vinall_policy_seen', '9');
  if (!signedOut) localStorage.setItem('sb-obqwjntjlyuawmybkddm-auth-token', JSON.stringify({ access_token: 'test.' + btoa(JSON.stringify({ sub: u.id, exp: t + 3600 })) + '.x', token_type: 'bearer', expires_in: 3600, expires_at: t + 3600, refresh_token: 'test', user: u }));
  localStorage.setItem('vinall_local_owner', u.id);
  localStorage.setItem('crate_onboard_v1', JSON.stringify({ done: true, at: Date.now(), step: 99, v: 3 }));
  localStorage.setItem('crate_albums_v1', JSON.stringify(albums));
  localStorage.setItem('crate_songs_v1', JSON.stringify(songs));
  if (theme) localStorage.setItem('vinall_theme', theme);
  if (unl) localStorage.setItem('vinall_inf_sim_v1', JSON.stringify({ [u.id]: { since: Date.now(), plan: 'year' } }));
}, [user, albums, songs, flag('apple'), val('theme', ''), flag('unlimited'), flag('signedout')]);
await page.addInitScript(() => { window.__scope = () => { const c = [...document.querySelectorAll('.modal.open, .activity.open, .sheet.open, [role=dialog], [aria-modal=true], .cal-sheet.open .cal-sheet-c')].filter(e => { const s = getComputedStyle(e), r = e.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && s.pointerEvents !== 'none' && +s.opacity > .1 && r.width > 100 && r.height > 100 && !e.closest('[aria-hidden=true]') && !e.matches('.cal-sheet:not(.open), .cal.out') && r.left < innerWidth - 1 && r.right > 1 && r.top < innerHeight - 1 && r.bottom > 1; }); const z = e => { let m = 0; for (let p = e; p && p !== document.body; p = p.parentElement) { const v = parseInt(getComputedStyle(p).zIndex); if (v > m) m = v; } return m; }; c.sort((a, b) => z(a) - z(b) || (a.compareDocumentPosition(b) & 4 ? -1 : 1)); return c.pop() || [...document.querySelectorAll('[id^="view-"]')].find(v => v.style.display === 'block') || document.body; }; });
await page.goto(`http://127.0.0.1:${port}/?x=1`);
await page.waitForTimeout(2800);
/* WebKit has no safe-area override: set the app's own inset variables, as tests/safe-area.mjs does */
if (WK) { await page.evaluate(() => window.VxShell && VxShell.measure()); await page.waitForTimeout(250); }
/* touch probe: two separate filled/outlined boxes (not nested) whose edges touch or overlap, e.g. a chip grid sitting on a field */
const TOUCH = `(() => { const out = [];
  const scope = window.__scope();
  const nm = el => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\\s+/).slice(0, 2).join('.') : '');
  const boxed = [...scope.querySelectorAll('*')].filter(el => { const s = getComputedStyle(el); if (s.visibility === 'hidden' || s.display === 'none' || +s.opacity < .05 || s.position === 'fixed' || s.position === 'absolute') return false; const r = el.getBoundingClientRect(); if (r.width < 24 || r.height < 24 || r.bottom < 0 || r.top > innerHeight) return false;
    const bg = s.backgroundColor !== 'rgba(0, 0, 0, 0)' && s.backgroundColor !== 'transparent'; const bd = parseFloat(s.borderTopWidth) > 0 && s.borderTopStyle !== 'none'; const sh = /inset/.test(s.boxShadow); return (bg || bd || sh) && parseFloat(s.borderTopLeftRadius) > 0; });
  for (let i = 0; i < boxed.length; i++) for (let j = i + 1; j < boxed.length; j++) { const a = boxed[i], b = boxed[j]; if (a.contains(b) || b.contains(a)) continue;
    const A = a.getBoundingClientRect(), B = b.getBoundingClientRect(); const ox = Math.min(A.right, B.right) - Math.max(A.left, B.left), oy = Math.min(A.bottom, B.bottom) - Math.max(A.top, B.top);
    if (ox > 4 && oy > -1.5 && oy < Math.min(A.height, B.height) - 1) { if (getComputedStyle(a.parentElement).overflowX === 'auto' || getComputedStyle(b.parentElement).overflowX === 'auto') continue; out.push(nm(a) + ' / ' + nm(b) + ' vgap=' + (-oy).toFixed(1)); }
    else if (oy > 4 && ox > -1.5 && ox < Math.min(A.width, B.width) - 1) { if (getComputedStyle(a.parentElement).overflowX === 'auto' || getComputedStyle(b.parentElement).overflowX === 'auto') continue; out.push(nm(a) + ' | ' + nm(b) + ' hgap=' + (-ox).toFixed(1)); } }
  return [...new Set(out)].slice(0, 20); })()`;
/* centring probe: every visible small box whose content is one icon / glyph / short text, centre offset > 0.75px */
const CENTRE = `(() => { const out = [];
  const vis = el => { const s = getComputedStyle(el); if (s.visibility === 'hidden' || s.display === 'none' || +s.opacity === 0) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight; };
  const nm = el => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\\s+/).slice(0, 2).join('.') : '');
  const scope = window.__scope();
  const boxes = [...scope.querySelectorAll('*'), ...document.querySelectorAll('nav.modes *')];
  for (const el of boxes) {
    if (!vis(el)) continue; const r = el.getBoundingClientRect(); if (r.width > 64 || r.height > 64 || r.width < 12 || r.height < 12) continue;
    const cs = getComputedStyle(el); if (!(cs.display.includes('flex') || cs.display.includes('grid') || cs.textAlign === 'center')) continue;
    const kids = [...el.children].filter(vis); const txt = [...el.childNodes].filter(n => n.nodeType === 3 && n.textContent.trim());
    let cr = null, what = '';
    if (kids.length === 1 && !txt.length) { const k = kids[0]; if (!/^(svg|img|i|span|b|em|canvas)$/i.test(k.tagName)) continue; cr = k.getBoundingClientRect(); what = k.tagName.toLowerCase(); if (k.tagName === 'SVG' || k.tagName === 'svg') { try { const b = k.getBBox(), vb = k.viewBox && k.viewBox.baseVal; if (vb && vb.width && b.width) { const sx = cr.width / vb.width, sy = cr.height / vb.height; cr = { left: cr.left + (b.x - vb.x) * sx, top: cr.top + (b.y - vb.y) * sy, width: b.width * sx, height: b.height * sy }; what = 'svg-ink'; } } catch (e) {} } }
    else if (!kids.length && txt.length === 1 && txt[0].textContent.trim().length <= 4) { const rg = document.createRange(); rg.selectNodeContents(txt[0]); cr = rg.getBoundingClientRect(); what = 'text "' + txt[0].textContent.trim() + '"'; }
    if (!cr || !cr.width) continue;
    if (cr.width > r.width - 2 && cr.height > r.height - 2) continue;
    const bl = parseFloat(cs.borderLeftWidth) || 0, bt = parseFloat(cs.borderTopWidth) || 0;
    const dx = (cr.left + cr.width / 2) - (r.left + r.width / 2), dy = (cr.top + cr.height / 2) - (r.top + r.height / 2);
    const isText = what.startsWith('text'); const tolY = isText ? 1.6 : 0.75;
    if (Math.abs(dx) > 0.75 || Math.abs(dy) > tolY) out.push(nm(el) + ' ' + what + ' dx=' + dx.toFixed(1) + ' dy=' + dy.toFixed(1) + ' box=' + Math.round(r.width) + 'x' + Math.round(r.height));
  }
  return [...new Set(out)].slice(0, 25); })()`;

const ACT = {
  settings: "document.getElementById('settings-modal').classList.add('open')",
  notif: "document.getElementById('notif-toggle') && document.getElementById('notif-toggle').click()",
  ask: "void window.ask({title:'Remove this album?',body:'It leaves your Crate.',confirm:'Remove',danger:true}); 0",
  toast: "window.toast && toast('Saved to your Crate')",
  missions: "(document.querySelector('.hg-missions,.dm-toggle,[data-missions]')||{click(){}}).click()",
  editprofile: "setMode('profile'); setTimeout(function(){(document.getElementById('prof-edit')||{click(){}}).click()},700)",
  boards: "setMode('games'); setTimeout(function(){ window.Boards && Boards.open && Boards.open() },500)",
  album: "openAlbum(loadAlbums()['am2000'])",
  cal: "Cal.open()",
  onbname: "/*wait:1200*/Onb2._preview('name', { name: 'Tess', rated: 3 })",
  onbage: "/*wait:1200*/Onb2._preview('age', { name: 'Tess', rated: 3 })",
  onbartists: "/*wait:1200*/Onb2._preview('artists', { name: 'Tess', rated: 3 })",
  onbalbum: "/*wait:1200*/Onb2._preview('album', { name: 'Tess', rated: 3 })",
  onbignite: "/*wait:1200*/Onb2._preview('ignite', { name: 'Tess', rated: 3 })",
  onbstreak: "/*wait:1200*/Onb2._preview('streak', { name: 'Tess', rated: 3 })",
  onbwelcome: "/*wait:1200*/Onb2._preview('welcome', { name: 'Tess', rated: 3 })",
  authwelcome: "0",
  authsignup: "/*wait:900*/var __t = function (re) { var b = [...document.querySelectorAll('#auth-modal button, #auth-modal a')].find(function (x) { return x.offsetParent && re.test(x.textContent); }); if (b) b.click(); return !!b; }; __t(/Continue with email/)",
  authlogin: "/*wait:1500*/var __t = function (re) { var b = [...document.querySelectorAll('#auth-modal button, #auth-modal a')].find(function (x) { return x.offsetParent && re.test(x.textContent); }); if (b) b.click(); return !!b; }; __t(/Continue with email/); setTimeout(function(){ __t(/^\\s*(Log in|Sign in|I have an account|Already)/i) }, 500)",
  authreset: "/*wait:1500*/var __t = function (re) { var b = [...document.querySelectorAll('#auth-modal button, #auth-modal a')].find(function (x) { return x.offsetParent && re.test(x.textContent); }); if (b) b.click(); return !!b; }; __t(/Continue with email/); setTimeout(function(){ __t(/Forgot/i) }, 500)",
  calweek: "Cal.open('week')", calmonth: "Cal.open('month')", calyear: "Cal.open('year')",
  calfull: "var __seed = function(){ var t = Date.now(); for (var i = 1; i < 6; i++) { var k = Cal._t.dk(new Date(t - i * 864e5)); Cal._t.setDay(k, { id: 'ams30' + (10 + i), name: ['Teardrop','Pink + White','Nights','Ivy','Self Control'][i-1], artist: 'Artist ' + i, art: '/__art/' + (i * 7) + '.svg' }, { mood: ['euphoric','sad','nostalgic','peaceful','romantic'][i-1], note: i % 2 ? 'A long drive home with the windows down.' : '' }); } };__seed(); Cal.open()",
  calfullweek: "var __seed = function(){ var t = Date.now(); for (var i = 1; i < 6; i++) { var k = Cal._t.dk(new Date(t - i * 864e5)); Cal._t.setDay(k, { id: 'ams30' + (10 + i), name: ['Teardrop','Pink + White','Nights','Ivy','Self Control'][i-1], artist: 'Artist ' + i, art: '/__art/' + (i * 7) + '.svg' }, { mood: ['euphoric','sad','nostalgic','peaceful','romantic'][i-1], note: i % 2 ? 'A long drive home with the windows down.' : '' }); } };__seed(); Cal.open('week')",
  calfullmonth: "var __seed = function(){ var t = Date.now(); for (var i = 1; i < 6; i++) { var k = Cal._t.dk(new Date(t - i * 864e5)); Cal._t.setDay(k, { id: 'ams30' + (10 + i), name: ['Teardrop','Pink + White','Nights','Ivy','Self Control'][i-1], artist: 'Artist ' + i, art: '/__art/' + (i * 7) + '.svg' }, { mood: ['euphoric','sad','nostalgic','peaceful','romantic'][i-1], note: i % 2 ? 'A long drive home with the windows down.' : '' }); } };__seed(); Cal.open('month')",
  calfullyear: "var __seed = function(){ var t = Date.now(); for (var i = 1; i < 6; i++) { var k = Cal._t.dk(new Date(t - i * 864e5)); Cal._t.setDay(k, { id: 'ams30' + (10 + i), name: ['Teardrop','Pink + White','Nights','Ivy','Self Control'][i-1], artist: 'Artist ' + i, art: '/__art/' + (i * 7) + '.svg' }, { mood: ['euphoric','sad','nostalgic','peaceful','romantic'][i-1], note: i % 2 ? 'A long drive home with the windows down.' : '' }); } };__seed(); Cal.open('year')",
  calday: "/*wait:600*/var __seed = function(){ var t = Date.now(); for (var i = 1; i < 6; i++) { var k = Cal._t.dk(new Date(t - i * 864e5)); Cal._t.setDay(k, { id: 'ams30' + (10 + i), name: ['Teardrop','Pink + White','Nights','Ivy','Self Control'][i-1], artist: 'Artist ' + i, art: '/__art/' + (i * 7) + '.svg' }, { mood: ['euphoric','sad','nostalgic','peaceful','romantic'][i-1], note: i % 2 ? 'A long drive home with the windows down.' : '' }); } };__seed(); Cal.open('day', Cal._t.dk(new Date(Date.now() - 864e5)))",
  shopboosts: "/*wait:600*/setMode('rewards'); setTimeout(function(){ var b = document.querySelector('[data-shp-go=boosts]'); b && b.click(); setTimeout(function(){ var el = document.querySelector('#view-rewards [id*=boosts], #view-rewards [data-sec=boosts], #view-rewards [data-shp=boosts]'); }, 200); }, 500)",
  shopspin: "/*wait:600*/setMode('rewards'); setTimeout(function(){ var b = document.querySelector('[data-shp-go=spin]'); b && b.click(); setTimeout(function(){ var el = document.querySelector('#view-rewards [id*=spin], #view-rewards [data-sec=spin], #view-rewards [data-shp=spin]'); }, 200); }, 500)",
  shopthemes: "/*wait:600*/setMode('rewards'); setTimeout(function(){ var b = document.querySelector('[data-shp-go=themes]'); b && b.click(); setTimeout(function(){ var el = document.querySelector('#view-rewards [id*=themes], #view-rewards [data-sec=themes], #view-rewards [data-shp=themes]'); }, 200); }, 500)",
  shoptags: "/*wait:600*/setMode('rewards'); setTimeout(function(){ var b = document.querySelector('[data-shp-go=tags]'); b && b.click(); setTimeout(function(){ var el = document.querySelector('#view-rewards [id*=tags], #view-rewards [data-sec=tags], #view-rewards [data-shp=tags]'); }, 200); }, 500)",
  shopflair: "/*wait:600*/setMode('rewards'); setTimeout(function(){ var b = document.querySelector('[data-shp-go=flair]'); b && b.click(); setTimeout(function(){ var el = document.querySelector('#view-rewards [id*=flair], #view-rewards [data-sec=flair], #view-rewards [data-shp=flair]'); }, 200); }, 500)",
  shopframes: "/*wait:600*/setMode('rewards'); setTimeout(function(){ var b = document.querySelector('[data-shp-go=frames]'); b && b.click(); setTimeout(function(){ var el = document.querySelector('#view-rewards [id*=frames], #view-rewards [data-sec=frames], #view-rewards [data-shp=frames]'); }, 200); }, 500)",
  shopbanners: "/*wait:600*/setMode('rewards'); setTimeout(function(){ var b = document.querySelector('[data-shp-go=banners]'); b && b.click(); setTimeout(function(){ var el = document.querySelector('#view-rewards [id*=banners], #view-rewards [data-sec=banners], #view-rewards [data-shp=banners]'); }, 200); }, 500)",

  calpick: "/*wait:900*/Cal.open(); setTimeout(function(){ Cal.pickDay(Cal._t.dk(new Date(Date.now() - 86400000))) }, 500)",
  songrush: "SongRush.open()", crossword: "Crossword.open()", customsong: "CustomSong.open()", ualbum: "UAlbum.open()",
  reach: "Reach.open()", cert: "CertPanel.open()", notify: "Notify.open()", infinity: "InfinityLab.open()", appicons: "AppIcons.open()",
  suggestions: "Suggestions.open()", choicefeed: "ChoiceFeed.open()", reviews: "Reviews.open(loadAlbums()['am2000'])",
  favourites: "setMode('favourites')", lists: "setMode('lists')", artist: "Go.artist({ name: 'Daft Punk', id: 'am27' })",
  peoplereach: "setMode('people'); setTimeout(function(){ Go.people('reach') }, 300)",
  user: "Go.user('00000000-0000-4000-8000-000000000002')",
  calmood: "/*wait:900*/Cal.open(); setTimeout(function(){ var k = Cal._t.dk(new Date()); Cal._t.setDay(k, { id: 'ams3000', name: 'Teardrop', artist: 'Massive Attack', art: '/__art/4.svg' }, { mood: null }); Cal.edit(k); setTimeout(function(){ var m = document.querySelectorAll('.cal-mood'); if (m.length) m[m.length - 1].click(); }, 400); }, 500)",
  /* Time Machine: the intro, a run three records in, the moment a wrong placement lands, and the end card */
  tmintro: "TimeMachine.open()",
  tmplay: "TimeMachine.open(); setTimeout(function () { var d = document.querySelector('[data-tm=daily],[data-tm=again]'); if (d) d.click(); var T = TimeMachine._test; for (var k = 0; k < 3; k++) T.place(T.rightSlot()); }, 900)",
  tmlost: "/*wait:700*/TimeMachine.open(); setTimeout(function () { var d = document.querySelector('[data-tm=daily],[data-tm=again]'); if (d) d.click(); var T = TimeMachine._test; for (var k = 0; k < 3; k++) T.place(T.rightSlot()); setTimeout(function () { var r = T.rightSlot(); T.place(r === 0 ? 1 : 0); }, 500); }, 900)",
  tmend: "/*wait:2600*/TimeMachine.open(); setTimeout(function () { var d = document.querySelector('[data-tm=daily],[data-tm=again]'); if (d) d.click(); var T = TimeMachine._test; for (var k = 0; k < 3; k++) T.place(T.rightSlot()); var r = T.rightSlot(); T.place(r === 0 ? 1 : 0); }, 900); setTimeout(function () {}, 0)",
  rsold: "RateSheet.open(Object.assign({ kind: 'album' }, loadAlbums()['am2001']))",
  rsnew: "RateSheet.open({ kind: 'album', id: 'am9001', name: 'Blue Lines', artist: 'Massive Attack', year: 1991, art: '/__art/7.svg' })",
  rslong: "RateSheet.open({ kind: 'album', id: 'am9002', name: 'The Rise and Fall of Ziggy Stardust and the Spiders from Mars', artist: 'David Bowie', year: 1972, art: '/__art/9.svg' })",
  rssong: "RateSheet.open({ kind: 'song', id: 'ams9003', name: 'Shower Shoes', artist: 'Malcolm Todd', art: '/__art/4.svg', album: { id: 'am9004', name: 'Sweet Boy', art: '/__art/4.svg' } })",
  albumrate: "openAlbum(loadAlbums()['am2001']); setTimeout(function () { document.getElementById('rate-album-btn').click() }, 900)",
  picker: "openPicker('song', function () {}); setTimeout(function () { var i = document.getElementById('ptop-search'); i.value = '2'; i.dispatchEvent(new Event('input')) }, 300)",
};
const KB = "(function(){var kb=336,r=document.documentElement;r.classList.add('is-native');var m=[...document.querySelectorAll('.modal.open')].pop();var f=m&&m.querySelector('input:not([type=range]),textarea');if(f)f.focus();r.style.setProperty('--kb',kb+'px');r.style.setProperty('--vv-top','0px');r.style.setProperty('--vv-h',(r.clientHeight-kb)+'px');r.style.setProperty('--app-h',(r.clientHeight-kb)+'px');document.body.classList.add('kb-up');var d=document.createElement('div');d.id='__kb';d.style.cssText='position:fixed;left:0;right:0;bottom:0;height:'+kb+'px;background:repeating-linear-gradient(0deg,#555 0 2px,#3a3a3c 2px 54px);z-index:2147483647;border-radius:26px 26px 0 0';document.body.appendChild(d)})(); 0";
const closeAll = "try{document.getElementById('onb2')&&document.getElementById('onb2').classList.remove('open');0}catch(e){};try{window.Cal&&Cal.isOpen&&Cal.isOpen()&&Cal.close()}catch(e){};document.querySelectorAll('.cal-sheet.open').forEach(function(n){n.classList.remove('open')});document.documentElement.classList.remove('cal-sheet-on');" + "document.getElementById('__kb')&&document.getElementById('__kb').remove();document.documentElement.classList.remove('is-native');document.body.classList.remove('kb-up');['--kb','--vv-top','--vv-h','--app-h'].forEach(function(k){document.documentElement.style.removeProperty(k)});"+ "document.querySelectorAll('.modal.open,.activity.open').forEach(function(m){m.classList.remove('open')});document.querySelectorAll('.lvl-pop').forEach(function(n){n.remove()});document.querySelectorAll('.ask-wrap,.vx-ask,.ask').forEach(function(n){n.remove()})";

function audit(sat) {
  const vw = innerWidth, out = { docOverflow: document.documentElement.scrollWidth - vw, edge: [], clipped: [], top: null };
  const vis = el => { const s = getComputedStyle(el); if (s.visibility === 'hidden' || s.display === 'none' || +s.opacity === 0) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const inScroller = el => { for (let p = el.parentElement; p; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if (o === 'auto' || o === 'scroll' || o === 'hidden' || o === 'clip') return p !== document.body && p !== document.documentElement; } return false; };
  const name = el => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '');
  const activeView = [...document.querySelectorAll('[id^="view-"]')].find(v => v.style.display === 'block');
  const scope = window.__scope();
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
  const act = ACT[s.replace(/@kb$/, '')];
  if (act) { await page.evaluate(act); const w = /^\/\*wait:(\d+)\*\//.exec(act); if (w) await page.waitForTimeout(+w[1]); await page.waitForTimeout(1300); }
  else { await page.evaluate(m => window.setMode && window.setMode(m), s); await page.waitForTimeout(1300); }
  await page.evaluate(() => scrollTo(0, 0)); }
  if (s.endsWith('@kb')) {
    const g = await page.evaluate(KB);
    await page.waitForTimeout(500);
    console.log('KB', s, JSON.stringify(await page.evaluate(() => { const p = [...document.querySelectorAll('.modal.open .modal-panel')].pop(); const k = document.getElementById('__kb'); if (!p || !k) return null; const r = p.getBoundingClientRect(), f = document.activeElement && document.activeElement.getBoundingClientRect(); return { panelTop: Math.round(r.top), panelBottom: Math.round(r.bottom), kbTop: Math.round(k.getBoundingClientRect().top), gap: Math.round(k.getBoundingClientRect().top - r.bottom), field: f ? Math.round(f.bottom) : null }; })));
  }
  const a = await page.evaluate(audit, SAT);
  const bot = await page.evaluate(() => {
    const v = [...document.querySelectorAll('[id^="view-"]')].find(v => v.style.display === 'block'); if (!v || document.querySelector('.modal.open, .activity.open')) return null;
    scrollTo({ top: 1e7, behavior: 'instant' }); const nav = document.querySelector('nav.modes, .u2-nav, #modes'); const navTop = nav && nav.getBoundingClientRect().height ? nav.getBoundingClientRect().top : innerHeight;
    let maxB = 0; for (const el of v.querySelectorAll('*')) { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); if (r.height && r.width && s.visibility !== 'hidden' && s.display !== 'none' && el.children.length === 0 && r.bottom > maxB && r.bottom < innerHeight + 4000) maxB = r.bottom; }
    const res = { lastBottom: Math.round(maxB), navTop: Math.round(navTop), clear: Math.round(navTop - maxB) }; scrollTo({ top: 0, behavior: 'instant' }); return res; });
  if (bot) a.bottom = bot;
  if (flag('steps')) { const tot = await page.evaluate(() => document.documentElement.scrollHeight); for (let y = 0, i = 0; y < tot && i < 8; y += H - 120, i++) { await page.evaluate(y => scrollTo({ top: y, behavior: 'instant' }), y); await page.waitForTimeout(250); await page.screenshot({ path: path.join(outDir, `${s}-${i}.png`) }); } await page.evaluate(() => scrollTo(0, 0)); }
  if (flag('touch')) { const c = await page.evaluate(TOUCH); if (c.length) console.log('   TOUCH ' + c.join('\n   TOUCH ')); }
  if (flag('centre')) { const c = await page.evaluate(CENTRE); if (c.length) console.log('   CENTRE ' + c.join('\n   CENTRE ')); }
  if (val('probe', '')) console.log('PROBE', s, JSON.stringify(await page.evaluate(val('probe', ''))));
  const tag = `${W}x${H}-` + (flag('apple') ? 'apple-' : '') + (val('theme', '') ? val('theme') + '-' : '');
  await page.screenshot({ path: path.join(outDir, `${tag}${s.replace(/[:]/g, '-')}-${si}.png`), fullPage: flag('full') });
  const flags = [];
  if (a.docOverflow > 0) flags.push('DOC-OVERFLOW ' + a.docOverflow + 'px');
  if (a.edge.length) flags.push('EDGE ' + a.edge.join(' | '));
  if (a.clipped.length) flags.push('CLIP ' + a.clipped.join(' | '));
  console.log(`${s.padEnd(13)} back=${a.back || '-'} title=${a.title || '-'} bottom=${a.bottom ? a.bottom.clear : '-'} top=${a.top ? a.top.firstContentY + ' (safe+' + a.top.minus_safe + ') ' + a.top.who : '-'}${flags.length ? '\n   ' + flags.join('\n   ') : ''}`);
}
await browser.close(); srv.close();
