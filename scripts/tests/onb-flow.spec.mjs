// Onboarding v3 end to end, through the real Onboard.maybeStart path with the backend mocked:
// name > age > artists > album > ignite > streak > welcome (widget is not in the sequence without ?onbw=1).
import { test, expect } from '@playwright/test';
import { setup } from './ios-setup.mjs';

const PX = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const ARTISTS = ['Frank Ocean', 'Radiohead', 'SZA', 'Kendrick Lamar', 'Björk'].map((name, i) => ({ id: String(100 + i), name }));
test.use({ viewport: { width: 393, height: 852 }, hasTouch: true });

test.setTimeout(90000);
test('the whole flow: saves only what was touched, one goal, then hands over to Home', async ({ page }) => {
  await setup(page);
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.removeItem('crate_onboard_v1'); localStorage.removeItem('crate_albums_v1'); localStorage.removeItem('crate_taste_artists_v1');
      sessionStorage.setItem('seeded', '1');
    }
    localStorage.setItem('vinall_rights', 'deezer');
    window.__onbNoFx = true;   // no GPU needed here
  });
  await page.route(/\/api\/catalogue/, route => {
    const u = new URL(route.request().url()), p = u.searchParams.get('path');
    if (p === 'chart-artists') return route.fulfill({ json: { items: ARTISTS.map(a => ({ ...a, fans: 1, images: [{ url: PX }] })) }, headers: { 'access-control-allow-origin': '*' } });
    if (p === 'artist-albums') return route.fulfill({ json: { items: [1, 2].map(n => ({ id: u.searchParams.get('id') + '0' + n, name: 'Album ' + n, release_date: '2016-08-20', images: [{ url: PX }], artists: [] })) }, headers: { 'access-control-allow-origin': '*' } });
    return route.fulfill({ status: 404, body: '{}' });
  });
  const goalCalls = [];
  await page.route(/\/rest\/v1\/rpc\/streak_goal_(set|state|claim)/, route => {
    if (/streak_goal_set/.test(route.request().url())) goalCalls.push(JSON.parse(route.request().postData() || '{}'));
    return route.fulfill({ json: { goal: 14, streak: 1, claimed: false, ready: false } });
  });

  await page.goto('/?onb=2');
  await expect(page.locator('#onb2.open')).toBeVisible();
  await expect(page.locator('#onb2.open')).not.toHaveAttribute('hidden', '');
  await expect(page.locator('#onb')).not.toHaveClass(/open/);               // the old flow never opens underneath

  // 1. name
  await page.locator('#onb2-name').fill('Ben Wild');
  await page.locator('#onb2-name').press('Enter');
  // 2. age
  await page.locator('.onb2-opt[data-r="18-25"]').click();
  await page.locator('#onb2-go').click();
  // 3. artists: continue stays off until three are picked
  await expect(page.locator('.onb2-art').first()).toBeVisible();
  await expect(page.locator('#onb2-go')).toBeDisabled();
  for (const i of [0, 1, 2]) await page.locator('.onb2-art').nth(i).click();
  await expect(page.locator('#onb2-go')).toBeEnabled();
  await page.locator('#onb2-go').click();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('crate_taste_artists_v1')).artists.length)).toBe(3);
  // 4. album: an untouched slider is not a rating
  await expect(page.locator('.onb2-card img').first()).toBeVisible();
  await expect(page.locator('#onb2-sc')).toHaveText('Drag to rate');
  await expect(page.locator('#onb2-go')).toBeDisabled();
  const trk = await page.locator('#onb2-trk').boundingBox();
  await page.mouse.click(trk.x + trk.width * 0.8, trk.y + trk.height / 2);
  await expect(page.locator('#onb2-sc')).toHaveText('80');
  await expect(page.locator('#onb2-go')).toBeEnabled();
  await page.locator('#onb2-go').click();
  await expect.poll(() => page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('crate_albums_v1') || '{}')).length)).toBe(1);
  // 5. ignite (the accessible tap path)
  await page.locator('#onb2-tap').click();
  await expect(page.locator('#onb2-go')).toBeEnabled({ timeout: 8000 });   // Continue arrives once the flame has burned a moment
  await page.locator('#onb2-go').click();
  // 6. streak goal
  await expect(page.locator('#onb2-dial')).toBeVisible({ timeout: 10000 });
  await page.locator('.onb2-dial .stop[data-i="2"]').click();
  await expect(page.locator('#onb2-go')).toContainText('14 days');
  await page.locator('#onb2-go').click();
  // 7. widget is not offered (no widget in this binary); 8. the finale
  await expect(page.locator('.onb2-fin')).toBeVisible();
  await expect(page.locator('#onb2-fh')).toContainText('Ben Wild');
  await expect(page.locator('.onb2-rail i')).toHaveCount(7);                 // the rail counts only screens that exist
  expect(goalCalls).toEqual([{ p_days: 14 }]);
  // the picks reach For You: the feed seeds one 85 rating per artist from loadTasteArtists()
  expect(await page.evaluate(() => (window.loadTasteArtists() || []).length)).toBeGreaterThanOrEqual(3);
  await expect(page.locator('#onb2.open')).toHaveCount(0, { timeout: 45000 });   // counts to 99, holds for the jobs, hands over
  const s = await page.evaluate(() => JSON.parse(localStorage.getItem('crate_onboard_v1')));
  expect(s).toMatchObject({ v: 3, done: true, name: 'Ben Wild', band: 'adult', goal: 14, rated: 1 });
});
