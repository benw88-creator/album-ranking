// About You statistics (1.0.2, assets/stats-core.js + about-stats.js): from the first rating,
// each figure says what it is based on; below its floor it says exactly what fills it;
// no percentiles, no personality labels, no listening minutes; Passport links from here.
import { test, expect, start } from './fixtures.mjs';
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

const G = ['Rock', 'Hip-Hop', 'Pop', 'Electronic', 'Jazz', 'R&B', 'Alternative'];
function lib(n) {
  const o = {}, now = Date.now();
  for (let i = 0; i < n; i++) {
    const s = 40 + ((i * 37) % 58), t = now - (n - i) * 9 * 864e5;
    o['a' + i] = { id: 'a' + i, name: 'Album ' + i, artist: 'Artist ' + (i % 9), art: '/assets/icons/icon-512.png', score: s, year: String(1965 + ((i * 7) % 60)),
      genre: i % 6 === 5 ? '' : G[(i * i) % 7], savedAt: t, history: i % 7 === 0 ? [{ t, s: s - 15 }, { t: now - 864e5, s }] : [{ t, s }] };
  }
  return o;
}
async function about(page, n) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({ width: 375, height: 667 });
  await signIn(page); await open(page);
  await page.evaluate(l => { localStorage.setItem('crate_albums_v1', JSON.stringify(l)); localStorage.setItem('crate_songs_v1', '{}'); }, lib(n));
  await page.evaluate(() => goToView('about'));
  await expect(page.locator('#view-about .as')).toBeVisible();
  return errors;
}
const noClaims = async page => {
  const t = await page.locator('#view-about').innerText();
  expect(t).not.toMatch(/percentile|top \d+%|minutes|listening age|\bXP\b|level/i);
};

test('new account: an empty fingerprint, four quiet figures and one card saying what fills in', async ({ page }) => {
  const errors = await about(page, 0);
  await expect(page.locator('.as-head')).toHaveText('Nothing rated yet');
  await expect(page.locator('.as-dna-bars.is-empty')).toHaveCount(1);
  await expect(page.locator('.as-fig.is-off')).toHaveCount(4);
  await expect(page.locator('.as-next li')).toHaveCount(5);
  await expect(page.locator('.as-next li').first()).toContainText('5 more albums');
  await expect(page.locator('.ab-card')).toHaveCount(0);
  await expect(page.locator('.dp-radar, .rd')).toHaveCount(0);
  await expect(page.locator('#view-about [data-seg-go="passport"]')).toHaveCount(1);
  await noClaims(page);
  expect(errors).toEqual([]);
});

test('three albums: the DNA draws, figures wait with exact counts, nothing pretends', async ({ page }) => {
  const errors = await about(page, 3);
  await expect(page.locator('.as-dna-bars i')).toHaveCount(3);
  await expect(page.locator('.as-fig').filter({ hasText: 'Genre range' })).toHaveClass(/is-off/);   // 3 albums in 3 genres is not a range
  await expect(page.locator('.as-fig').filter({ hasText: 'Average score' }).locator('small')).toHaveText('after 2 more albums');
  await noClaims(page);
  expect(errors).toEqual([]);
});

test('forty albums: every statistic shows its basis; layout fits 375', async ({ page }) => {
  const errors = await about(page, 40);
  await expect(page.locator('.as-head')).toHaveText('40 albums · 0 songs · 9 artists');
  await expect(page.locator('.as-fig.is-off')).toHaveCount(0);
  await expect(page.locator('.as-dna .as-foot')).toHaveText('Based on 34 albums with a genre · 6 without.');
  await expect(page.locator('.as-card h3')).toContainText(['Music DNA', 'How you score', 'Decades', 'Artists you return to', 'Over time', 'Changed your mind']);
  await expect(page.locator('.as-next')).toHaveCount(0);
  // insight cards that would repeat a statistic with different numbers are not drawn
  await expect(page.locator('.ab-card .ab-kicker').filter({ hasText: /^(Your core|Your scale|Your eras|Over time|Second thoughts)$/ })).toHaveCount(0);
  await expect(page.locator('.ab-card').first()).toBeVisible();
  const hist = await page.locator('.as-hist span').count(); expect(hist).toBe(10);
  const over = await page.evaluate(() => [...document.querySelectorAll('#view-about .as *')].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < -1); }).map(e => e.className).slice(0, 4));
  expect(over).toEqual([]);
  await noClaims(page);
  expect(errors).toEqual([]);
});
