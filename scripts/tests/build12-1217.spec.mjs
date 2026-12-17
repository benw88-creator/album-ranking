import { test, expect, start } from './fixtures.mjs';
import { fileURLToPath } from 'node:url';

/* 1.0.2 build 12 (owner, 2026-12-17, from the build 11 iPhone):
   - A Spotify LISTENING HISTORY import (listening_plays) counts as an import:
     Your music no longer says "Bring your library in", every imported track is
     read (paged: PostgREST answers 1000 rows at most) and the unrated ones are
     For You's Spotify songs.
   - Your own You page paints from the session copy at once (it waited ~2 s on
     the network every visit), and never shows another account's page.
   - The invite landing has no "use VINALL on the web" link. */

const ME = '11111111-2222-4333-8444-555555555555';
const N = 4010;
async function signedIn(page, { slow = 0 } = {}) {
  const html = await (await page.request.get('/')).text();
  const ref = html.match(/https:\/\/([a-z]{20})\.supabase\.co/)[1];
  const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  const user = { id: ME, email: 'b12@example.test', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: { age_band: 'adult' }, created_at: new Date().toISOString() };
  const token = [b64({ alg: 'none', typ: 'JWT' }), b64({ sub: ME, role: 'authenticated', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 }), 'sig'].join('.');
  await page.addInitScript(({ user, token, ref }) => {
    localStorage.setItem('sb-' + ref + '-auth-token', JSON.stringify({ access_token: token, refresh_token: 'r', token_type: 'bearer', expires_at: Math.floor(Date.now() / 1000) + 3600, expires_in: 3600, user }));
    localStorage.setItem('vinall_local_owner', user.id);
    localStorage.setItem('crate_onboard_v1', JSON.stringify({ done: true, at: Date.now() }));
  }, { user, token, ref });
  const rows = Array.from({ length: N }, (_, i) => ({ k: 'k' + String(i).padStart(5, '0'), track: 'Song ' + i, artist: 'Artist ' + (i % 40), album: 'Album ' + (i % 40), track_uri: null, plays: N - i, ms_played: 1, first_played: null, last_played: null }));
  const seen = { pages: 0 };
  await page.route('**/auth/v1/**', r => r.fulfill({ json: user }));
  await page.route('**/rest/v1/**', async r => {
    const u = new URL(r.request().url()), m = r.request().method();
    if (u.pathname.endsWith('/listening_plays')) {
      if (m === 'HEAD') return r.fulfill({ status: 200, headers: { 'content-range': '*/' + N }, body: '' });
      const rg = (r.request().headers()['range'] || '').match(/(\d+)-(\d+)/);
      let from = +(u.searchParams.get('offset') || 0), lim = +(u.searchParams.get('limit') || 1000);
      if (rg) { from = +rg[1]; lim = +rg[2] - from + 1; }
      lim = Math.min(lim, 1000); seen.pages++;   // PostgREST's cap
      return r.fulfill({ json: rows.slice(from, from + lim) });
    }
    if (slow && /follow|lists|wallet|collection|claims/.test(u.pathname)) await new Promise(ok => setTimeout(ok, slow));
    if (u.pathname.includes('/rpc/')) return r.fulfill({ json: null });
    return r.fulfill({ json: [] });
  });
  return seen;
}

test('listening history alone: every track read (paged), Your music recognises it, Spotify songs come from it', async ({ page }) => {
  const seen = await signedIn(page);
  await start(page, { seeded: true });
  const got = await page.evaluate(async () => { const p = await listeningPlays(true); const s = await YouUI.spotifySongs(); return { n: p.length, any: s.any, songs: s.songs.length, ids: s.songs.slice(0, 3).map(x => x.id) }; });
  expect(got.n).toBe(N);
  expect(seen.pages).toBeGreaterThanOrEqual(5);
  expect(got.any).toBe(true);
  expect(got.songs).toBe(N);
  for (const id of got.ids) expect(id).toMatch(/^lp:/);   // VINALL's own key, never a Spotify id/URI
  await page.evaluate(() => goToView('yourmusic'));
  await page.waitForTimeout(1500);
  await expect(page.locator('#ym-body')).not.toContainText('Bring your library in');
});

test('your own You page paints from the session copy at once, even with the network slow', async ({ page }) => {
  await signedIn(page, { slow: 4000 });
  await page.addInitScript(me => localStorage.setItem('crate_prof_cache_v1', JSON.stringify({ u: me, prof: { id: me, username: 'cachedme', bio: '', avatar_url: '', top3: [] }, jobs: [null, { followers: 3, following: 4 }, null, null, false, [], null] })), ME);
  await start(page, { seeded: true });
  await page.evaluate(() => goToView('profile'));
  await page.waitForTimeout(150);
  await page.evaluate(() => goToView('home'));
  // The second visit (the wallet has loaded by now on a phone) must not wait on the network.
  await page.evaluate(() => { if (window.Wallet && Wallet.get) { window.__wl = Wallet.loaded; Wallet.loaded = () => true; } });
  const t0 = Date.now();
  await page.evaluate(() => goToView('profile'));
  await expect(page.locator('#profile-body')).toContainText('cachedme', { timeout: 1500 });
  expect(Date.now() - t0).toBeLessThan(1500);
  // A page left from another account never stands in for yours.
  await page.evaluate(() => { const h = document.getElementById('profile-body'); h.dataset.profUid = 'someone-else'; h.innerHTML = '<p id="theirs">theirs</p>'; delete window._profCacheGone; });
  await page.evaluate(() => { try { _profCache && Object.keys(_profCache).forEach(k => delete _profCache[k]); } catch (e) {} localStorage.removeItem('crate_prof_cache_v1'); renderProfile(); });
  await expect(page.locator('#theirs')).toHaveCount(0);
});

test('invite landing: App Store first, no "use VINALL on the web"', async () => {
  const mod = await import(fileURLToPath(new URL('../../api/share.js', import.meta.url))); const handler = typeof mod.default === 'function' ? mod.default : mod.default.default;
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (u) => ({ ok: true, json: async () => (/app-version/.test(String(u)) ? { ios: 'https://apps.apple.com/gb/app/vinall-rate-albums-songs/id6829937937' } : { award: 25000 }) });
  let body = '', status = 0; const headers = {};
  const res = { setHeader: (k, v) => { headers[k] = v; }, status(s) { status = s; return this; }, send(b) { body = String(b); return this; }, end(b) { body = String(b || ''); return this; }, json(o) { body = JSON.stringify(o); return this; }, redirect() { return this; } };
  try { await handler({ method: 'GET', url: '/i/ABC1', query: { kind: 'i', id: 'ABC1', code: 'ABC1' }, headers: { host: 'www.vinall.xyz' } }, res); } finally { globalThis.fetch = realFetch; }
  expect(body).not.toMatch(/ON THE WEB/i);
  if (/Join me on VINALL/.test(body)) expect(body).toMatch(/apps\.apple\.com/);
});
