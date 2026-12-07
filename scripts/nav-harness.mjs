// Navigation journey harness (Lab tooling): boots the real app signed in (mocked Supabase,
// seeded crate of 40 albums, UI2), served from this checkout. Used by nav-journeys.mjs.
import { chromium, webkit } from '@playwright/test';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const root = process.env.NAV_ROOT ? path.resolve(process.env.NAV_ROOT) : here;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.jpg': 'image/jpeg' };
export async function boot({ W = 393, H = 852, engine = 'chromium', n = 40, rights = 'deezer', ui2 = '1' } = {}) {
  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const f = path.join(root, u.pathname === '/' ? 'index.html' : decodeURIComponent(u.pathname));
    if (!f.startsWith(root) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(f).pipe(res);
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;
  process.env.PLAYWRIGHT_BROWSERS_PATH = path.join(here, 'scripts/.browsers');
  const browser = engine === 'webkit' ? await webkit.launch() : await chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, serviceWorkers: 'block', hasTouch: true, isMobile: engine !== 'webkit' });
  const ME = '00000000-0000-4000-8000-000000000001';
  const user = { id: ME, email: 't@example.test', aud: 'authenticated', role: 'authenticated', user_metadata: { age_band: 'adult', first_name: 'Tess' } };
  await ctx.route('**/*', r => {
    const u = new URL(r.request().url());
    if (u.hostname === '127.0.0.1') return r.continue();
    const H = { 'access-control-allow-origin': '*' };
    if (u.hostname.endsWith('supabase.co')) {
      const p = u.pathname;
      if (p.includes('/auth/v1/user')) return r.fulfill({ json: user, headers: H });
      if (p.includes('/rest/v1/profiles')) { const pr = { id: ME, username: 'tess', bio: '', avatar_url: '', top3: [], discs: 26432, ratings_visibility: 'public', login_streak: 3 };
        return r.fulfill({ json: r.request().headers().accept?.includes('object+json') ? pr : [pr], headers: H }); }
      return r.fulfill({ json: [], headers: H });
    }
    return r.fulfill({ status: 200, body: '' });
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message.slice(0, 200)));
  const albums = {}, now = Date.now();
  for (let i = 0; i < n; i++) albums['am' + (2000 + i)] = { id: 'am' + (2000 + i), name: 'Record ' + i, artist: 'Artist ' + (i % 9), art: '/assets/icons/icon-512.png', score: 96 - i, savedAt: now - i * 864e5, ratedAt: now - i * 864e5 };
  await page.addInitScript(([u, albums, rights, ui2]) => {
    if (sessionStorage.getItem('__booted')) return; sessionStorage.setItem('__booted', '1');
    const t = Math.floor(Date.now() / 1000);
    localStorage.setItem('vinall_rights', rights);
    localStorage.setItem('vinall_ui2', ui2);
    localStorage.setItem('sb-cqfxyebejpkyhswolrwi-auth-token', JSON.stringify({ access_token: 'test.' + btoa(JSON.stringify({ sub: u.id, exp: t + 3600 })) + '.x', token_type: 'bearer', expires_in: 3600, expires_at: t + 3600, refresh_token: 'test', user: u }));
    localStorage.setItem('vinall_local_owner', u.id);
    localStorage.setItem('crate_onboard_v1', JSON.stringify({ done: true, at: Date.now(), step: 99, v: 3, f: 2 }));
    localStorage.setItem('crate_albums_v1', JSON.stringify(albums));
  }, [user, albums, rights, ui2]);
  await page.goto(`http://127.0.0.1:${port}/?x=1&onb=0`);
  await page.waitForFunction(() => typeof window.goToView === 'function');
  await page.waitForTimeout(2000);
  const state = () => page.evaluate(() => ({ mode: window.currentMode, y: Math.round(scrollY), idx: history.state && history.state.idx, len: history.length }));
  return { page, browser, errors, state, close: async () => { await browser.close(); srv.close(); } };
}
