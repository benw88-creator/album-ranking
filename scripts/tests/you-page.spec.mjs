// You redesign (2026-12-11): one scrolling page. Order of blocks, every way in, the
// Friends / Spotify / Shop cards on real data, VX_QUIET follower counts, and what is
// no longer on it (Replay, purchased records, net worth). UI2 only.
import { test, expect, start, infLive } from './fixtures.mjs';

const ME = '00000000-0000-4000-8000-0000000000a1';
const alb = n => ({ id: String(n), name: 'Record ' + n, artist: 'Test Artist', art: '/assets/icons/icon-512.png' });

async function signIn(page, { friends = [], followers = 0, following = 0, spotify = null } = {}) {
  const user = { id: ME, email: 'you@example.test', aud: 'authenticated', role: 'authenticated', user_metadata: { age_band: 'adult' } };
  const row = { id: ME, username: 'youtester', bio: 'Albums first.', avatar_url: '', top3: [alb(100), alb(101), alb(102)], top_songs_now: [], top_songs_all: [], age_band: 'adult', ratings_visibility: 'public', login_streak: 4 };
  await page.route(/supabase\.co\/auth\/v1\/user/, r => r.fulfill({ json: user }));
  await page.route(/supabase\.co\/rest\/v1\/rpc\/social_friends/, r => r.fulfill({ json: friends }));
  await page.route(/supabase\.co\/rest\/v1\/follows/, r => {
    const n = r.request().url().includes('following_id=eq.') ? followers : following;
    return r.fulfill({ status: 200, body: '', headers: { 'content-range': '*/' + n, 'access-control-expose-headers': 'content-range' } });
  });
  await page.route(/supabase\.co\/rest\/v1\/profiles/, r => r.fulfill({ json: r.request().headers().accept?.includes('object+json') ? row : [row] }));
  await page.addInitScript(([u, sp]) => {
    const now = Math.floor(Date.now() / 1000);
    localStorage.setItem('sb-cqfxyebejpkyhswolrwi-auth-token', JSON.stringify({ access_token: 'test.' + btoa(JSON.stringify({ sub: u.id, exp: now + 3600 })) + '.x', token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, refresh_token: 'test', user: u }));
    localStorage.setItem('vinall_local_owner', u.id);
    localStorage.setItem('crate_onboard_v1', JSON.stringify({ done: true, at: Date.now(), step: 99 }));
    localStorage.setItem('vinall_ui2', '1');
    if (sp) localStorage.setItem('crate_spotify_v1', JSON.stringify(sp));
  }, [user, spotify]);
}
async function open(page) {
  await start(page, { seeded: true });
  await page.evaluate(() => Cloud.ready);
  const gate = page.locator('#age-gate [data-band="adult"]');
  if (await gate.isVisible().catch(() => false)) await gate.click();
  await page.evaluate(() => goToView('profile'));
  await expect(page.locator('#view-profile .yd-head')).toBeVisible({ timeout: 8000 });
}
const top = (page, sel) => page.locator(sel).first().evaluate(n => n.getBoundingClientRect().top + scrollY);

test('the page reads top to bottom in one order and scrolls past the nav', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, { friends: [{ id: 'f1', username: 'maya', avatar_url: '' }, { id: 'f2', username: 'jules', avatar_url: '' }], followers: 5, following: 0 });
  await open(page);
  await expect(page.locator('.cal-you')).toBeVisible();
  const order = ['.yd-head', '.yd-stats', '.yd-acts', '.yd-sp', '.yd-favs', '.cal-you', '.yd-grid', '.yd-friends', '.yd-shop'];   // 1.0.2: Spotify directly under the profile
  const ys = []; for (const s of order) ys.push(await top(page, '#view-profile ' + s));
  expect([...ys].sort((a, b) => a - b)).toEqual(ys);
  // VX_QUIET: 5 followers shown and tappable, 0 following left out; streak from the wallet/profile
  await expect(page.locator('#stat-followers b')).toHaveText('5');
  await expect(page.locator('#stat-following')).toHaveCount(0);
  await expect(page.locator('.yd-streak b')).toHaveText('4');
  // Friends from social_friends; Spotify not yet imported
  await expect(page.locator('.yd-friends b')).toContainText('2');
  await expect(page.locator('.yd-friends small')).toHaveText('maya, jules');
  await expect(page.locator('.yd-sp .yd-pill-s')).toHaveText('Import');
  // gone from the page
  const text = await page.locator('#view-profile').innerText();
  for (const w of ['Replay', 'Records', 'Net worth', 'Worth ']) expect(text).not.toContain(w);
  for (const k of ['replay', 'collection']) await expect(page.locator(`#view-profile [data-yd-go="${k}"]`)).toHaveCount(0);
  await expect(page.locator('#view-profile .yd-t small')).toHaveCount(0);   // tiles carry no subtitles
  // scrolls, and the last block clears the nav at the bottom
  const end = await page.evaluate(async () => { scrollTo(0, 1e6); await new Promise(r => setTimeout(r, 400)); const last = [...document.querySelectorAll('#view-profile .yd-shop, #inf-profile')].filter(n => n.offsetHeight).pop(); return { y: scrollY, bottom: last.getBoundingClientRect().bottom, nav: document.querySelector('nav.modes').getBoundingClientRect().top, wide: document.documentElement.scrollWidth > innerWidth }; });
  expect(end.y).toBeGreaterThan(0);
  expect(end.bottom).toBeLessThanOrEqual(end.nav);
  expect(end.wide).toBe(false);
});

test('every block opens its place, and Back returns to You', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await signIn(page, { friends: [{ id: 'f1', username: 'maya', avatar_url: '' }], spotify: { importedAt: Date.now() - 864e5, imported: { 'spotify:track:1': { id: 'am1', name: 'A', artist: 'B' }, 'spotify:album:2': { id: 'am2', name: 'C', artist: 'B' } } } });
  await open(page);
  // Imported songs are rated on For You's Spotify section (1.0.2 final, owner).
  await expect(page.locator('.yd-sp .yd-pill-s')).toHaveText('Rate songs');
  // 375: the pill fits and the title stays on one line beside it (polled: the card paints a beat after the page).
  await expect.poll(() => page.locator('.yd-sp').evaluate(c => { const p = c.querySelector('.yd-pill-s'), r = c.getBoundingClientRect(), pr = p.getBoundingClientRect();
    const b = c.querySelector('.yd-ct b'), fs = parseFloat(getComputedStyle(b).fontSize), h = b.getBoundingClientRect().height;
    return { inside: pr.right <= r.right + 0.5 && pr.left >= r.left, fits: p.scrollWidth <= p.clientWidth + 1, lines: fs && h ? Math.round(h / (fs * 1.25)) : -1 }; })).toEqual({ inside: true, fits: true, lines: 1 });
  const go = [['.yd-st[data-yd-go="albums"]', 'albums'], ['.yd-st[data-yd-go="songs"]', 'songs'], ['.yd-fav', 'favourites'], ['.yd-shelf', 'favourites'],
    ['[data-yd-go="albums"].yd-t', 'albums'], ['[data-yd-go="about"]', 'about'], ['[data-yd-go="achievements"]', 'achievements'],
    ['.yd-friends', 'people'], ['.yd-sp', 'foryou'], ['.yd-shop', 'rewards']];
  for (const [sel, mode] of go) {
    await page.locator('#view-profile ' + sel).first().click();
    await expect.poll(() => page.evaluate(() => window.currentMode), { message: sel }).toBe(mode);
    if (sel === '.yd-sp') expect(await page.evaluate(() => ForYou.feed())).toBe('import');
    await page.goBack();
    await expect.poll(() => page.evaluate(() => window.currentMode), { message: 'back from ' + sel }).toBe('profile');
  }
  await page.locator('#prof-edit').click();
  await expect(page.locator('#pedit-modal')).toHaveClass(/open/);
});

test('empty states: no friends offers people and an invite; no import opens the Spotify sheet', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await signIn(page);
  await open(page);
  await expect(page.locator('.yd-friends.is-empty [data-yd-go="people"]')).toBeVisible();
  await expect(page.locator('.yd-friends.is-empty [data-yd-act="invite"]')).toBeVisible();
  await page.locator('.yd-sp').click();
  await expect(page.locator('#sp-modal')).toHaveClass(/open/);
});

// 1.0.2: App Icon replaces the Music Passport tile; it opens the existing App Icon page and
// follows the entitlement seam's rule (13-17 non-members: no tile, and no hole in the grid).
test('App Icon tile: current icon, opens the App Icon page; About You carries three figures; no trophy, no ∞ on the tab', async ({ page }) => {
  await infLive(page);   // the dormant ∞ tier
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await open(page);
  const tile = page.locator('#view-profile .yd-t-aic');
  await expect(tile).toHaveCount(1);
  await expect(page.locator('#view-profile [data-yd-go="passport"]')).toHaveCount(0);
  await expect(tile.locator('img')).toHaveAttribute('src', /\/assets\/appicon\/default\.webp/);
  await expect(page.locator('#view-profile .yd-t-about .yd-abn > span')).toHaveCount(3);
  await expect(page.locator('#view-profile .yd-t-about .yd-abn b').first()).toHaveText(await page.locator('#view-profile .yd-st[data-yd-go="albums"] b').textContent());
  // the Achievements glyph is a seal, not the old trophy cup
  expect(await page.locator('#view-profile [data-yd-go="achievements"] svg').innerHTML()).not.toContain('M7.5 4.5h9');
  await expect(page.locator('.inf-navmark')).toHaveCount(0);
  // equal tiles on the right: About You is the tall one, Achievements and App Icon match
  const h = await page.evaluate(() => ['[data-yd-go="achievements"]', '.yd-t-aic'].map(s => Math.round(document.querySelector('#view-profile ' + s).getBoundingClientRect().height)));
  expect(h[0]).toBe(h[1]);
  await tile.click();
  await expect(page.locator('.aic.is-open')).toBeVisible();
  await page.evaluate(() => AppIcons.close());
  await expect(page.locator('.aic.is-open')).toHaveCount(0, { timeout: 3000 });
  // native: whatever iOS reports is what the tile shows, without opening the page
  await page.evaluate(() => {
    window.Capacitor = Object.assign(window.Capacitor || {}, { PluginHeaders: [{ name: 'VinallNative', methods: [{ name: 'appIcon' }, { name: 'setAppIcon' }] }],
      nativePromise: (p, m) => Promise.resolve(m === 'appIcon' ? { supported: true, name: 'AppIcon-Bauhaus' } : null) });
    Native.on = true;
    return AppIcons.refresh();
  });
  await expect(page.locator('#view-profile .yd-t-aic img')).toHaveAttribute('src', /\/assets\/appicon\/bauhaus\.webp/);
  await expect(page.locator('#view-profile .yd-t-aic')).toHaveAttribute('aria-label', 'App Icon: Bauhaus');
  await expect(page.locator('.aic.is-open')).toHaveCount(0);
  // 13-17 without membership: the tile goes, the grid closes up
  await page.evaluate(async () => { const u = Cloud.getUser(); u.user_metadata = { age_band: '13-17' }; await renderProfile(); });
  await expect(page.locator('#view-profile .yd-t-aic')).toHaveCount(0);
  await expect(page.locator('#view-profile .yd-grid')).toHaveClass(/yd-grid-3/);
});
