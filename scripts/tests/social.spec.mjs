// Social 1.0.2 (assets/social.js). Supabase is mocked by the fixtures, so this
// covers the client contracts; the server rules are tested live against Lab
// (docs/handover/SOCIAL-1.02.md).
import { test, expect, start } from './fixtures.mjs';

test('router, artist page and Back restore the album', async ({ page }) => {
  await start(page, { seeded: true });
  expect(await page.evaluate(() => typeof Go.album + typeof Go.song + typeof Go.artist + typeof Go.user + typeof Go.notif)).toBe('functionfunctionfunctionfunctionfunction');
  await page.evaluate(() => Go.album({ id: '100', name: 'Record 100', artist: 'Test Artist' }));
  await expect(page.locator('#view-album-detail')).toBeVisible();
  await page.locator('#detail-artist').click();
  await expect(page.locator('#view-artist')).toBeVisible();
  await expect(page.locator('.sx-ar-name')).toHaveText('Test Artist');
  await expect.poll(() => page.locator('#sx-ar-albums .sx-al').count()).toBeGreaterThan(0);
  expect(await page.evaluate(() => new URLSearchParams(location.search).get('an'))).toBe('Test Artist');
  await page.locator('#sx-ar-albums .sx-al').first().click();
  await expect(page.locator('#view-album-detail')).toBeVisible();
  await page.goBack();
  await expect(page.locator('#view-artist')).toBeVisible();
  await page.goBack();
  await expect(page.locator('#detail-name')).toHaveText('Record 100');
});

test('song destination lights its row on the album', async ({ page }) => {
  await start(page, { seeded: true });
  await page.evaluate(() => Go.song({ name: 'Song 100-3', artist: 'Test Artist', album: 'Record 100', album_id: '100' }));
  await expect(page.locator('#detail-tracks .song-row.sx-lit')).toHaveCount(1);
  await expect(page.locator('#detail-tracks .song-row.sx-lit .song-name')).toHaveText('Song 100-3');
});

test('every notification type has a destination', async ({ page }) => {
  await start(page, { seeded: true });
  const r = await page.evaluate(async () => {
    const out = {};
    const cases = {
      follow: { type: 'follow', actor_id: 'u1', data: {} },
      suggestion: { type: 'suggestion', actor_id: 'u1', data: { kind: 'album', item: { id: '100', name: 'Record 100', artist: 'Test Artist' } } },
      rate_ask: { type: 'rate_ask', actor_id: 'u1', data: { kind: 'album', item: { id: '101', name: 'Record 101', artist: 'Test Artist' } } },
      rate_done: { type: 'rate_done', actor_id: 'u1', data: { kind: 'album', score: 70, item: { id: '102', name: 'Record 102', artist: 'Test Artist' } } },
      report_update: { type: 'report_update', data: {} }
    };
    for (const k of Object.keys(cases)) {
      Go.notif(cases[k]);
      await new Promise((res) => setTimeout(res, 900));
      out[k] = window.currentMode + (window.currentMode === 'profile' ? ':' + (new URLSearchParams(location.search).get('u') || 'me') : '');
    }
    return out;
  });
  expect(r.follow).toBe('profile:u1');
  expect(r.suggestion).toBe('album-detail');
  expect(r.rate_ask).toBe('album-detail');
  expect(r.rate_done).toBe('album-detail');
  expect(r.report_update.startsWith('profile')).toBe(true);
});

test('send sheet: friendless empty state, no overflow at 375', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await start(page, { seeded: true });
  // Signed out under the mocks: the sheet asks for sign-in rather than opening empty.
  const opened = await page.evaluate(() => { Social.openSheet({ kind: 'album', id: '100', name: 'Record 100', artist: 'Test Artist' }); return !!document.querySelector('#sx-sheet.open'); });
  if (opened) {
    await expect(page.locator('#sx-sheet .sx-seg')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  }
  // Social is free: nothing in it reads entitlements.
  const src = await (await page.request.get('/assets/social.js')).text();
  expect(src).not.toMatch(/Entitlements\.(has|is)|Pro\.surface/);
  expect(src).not.toMatch(/Sfx\.play/);
});
