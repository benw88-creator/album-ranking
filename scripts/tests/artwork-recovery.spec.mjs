// 1.0.1: (a) a sleeve whose image request fails once is asked again and shown;
// (b) onboarding's popular artists never come back empty when the chart route fails.
import { test, expect, start } from './fixtures.mjs';
import { fileURLToPath } from 'node:url';
import { setup } from './ios-setup.mjs';
const ICON = fileURLToPath(new URL('../../assets/icons/icon-512.png', import.meta.url));
const DZ = 'https://cdn-images.dzcdn.net/images/cover/11111111111111111111111111111111/1000x1000-000000-80-0-0.jpg';
const ART = 'https://is1-ssl.mzstatic.com/image/thumb/Music/v4/album/100x100bb.jpg';
const collection = { wrapperType: 'collection', collectionType: 'Album', collectionId: 111, collectionName: 'Blonde', artistId: 7, artistName: 'Frank Ocean', artworkUrl100: ART, trackCount: 17, releaseDate: '2016-08-20T07:00:00Z', collectionViewUrl: 'https://music.apple.com/gb/album/blonde/111' };
const song = { ...collection, wrapperType: 'track', kind: 'song', trackId: 9001, trackName: 'Nikes', trackNumber: 1, discNumber: 1, trackTimeMillis: 200000, previewUrl: 'https://audio-ssl.itunes.apple.com/p.m4a' };
function apple(page) {
  return page.route('https://itunes.apple.com/**', r => {
    const u = new URL(r.request().url());
    if (u.pathname === '/lookup' && u.searchParams.get('entity') === 'album') {   // per id, as Apple answers a batch
      const results = u.searchParams.get('id').split(',').flatMap((id, i) => [{ wrapperType: 'artist', artistId: +id, artistName: 'Artist ' + id },
        { ...collection, collectionId: 500 + i, collectionName: 'Album ' + id, artistId: +id, artistName: 'Artist ' + id }]);
      return r.fulfill({ json: { resultCount: results.length, results } });
    }
    const results = u.pathname === '/lookup' ? [collection, song] : u.searchParams.get('entity') === 'album' ? [collection] : u.searchParams.get('entity') === 'musicArtist' ? [{ wrapperType: 'artist', artistId: 7, artistName: 'Frank Ocean' }] : [song];
    return r.fulfill({ json: { resultCount: results.length, results } });
  });
}
const crate = page => page.addInitScript(r => {
  localStorage.setItem('vinall_rights', 'apple');
  localStorage.setItem('crate_albums_v1', JSON.stringify({ [r.id]: r }));
  localStorage.setItem('crate_onboard_v1', JSON.stringify({ done: true, at: Date.now() }));
}, { id: '12345', name: 'Blonde', artist: 'Frank Ocean', art: DZ, score: 88, ratedAt: 1000 });
const shown = img => img.evaluate(i => i.complete && i.naturalWidth > 0 && getComputedStyle(i).visibility !== 'hidden' && i.src.includes('mzstatic'));

test('a sleeve image that fails once is retried and shown', async ({ page }) => {
  let fails = 1;
  await page.route('https://is1-ssl.mzstatic.com/**', r => fails-- > 0 ? r.fulfill({ status: 503, body: '' }) : r.fulfill({ path: ICON }));
  await apple(page); await crate(page);
  await start(page); await page.evaluate(() => goToView('albums'));
  const img = page.locator('#albums-grid .card img.art').first();
  await expect.poll(() => shown(img), { timeout: 8000 }).toBe(true);
});

test('popular artists fall back when the chart route fails', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('vinall_rights', 'apple'));
  await page.route(/\/api\/catalogue\?path=chart-artists/, r => r.fulfill({ status: 502, json: { error: { status: 502 } } }));
  await start(page);
  const items = await page.evaluate(() => fetch('/api/catalogue?path=chart-artists&limit=36').then(r => r.json()).then(j => j.items));
  expect(items.length).toBeGreaterThanOrEqual(30);
  expect(items.every(a => /^am\d+$/.test(a.id) && a.name)).toBe(true);
});

test('onboarding under Apple rights: chart down, the artists still fill; search finds one; the album step deals a record', async ({ page }) => {
  test.setTimeout(60000);
  await setup(page);
  await page.addInitScript(() => { window.__onbNoFx = true; localStorage.setItem('vinall_ui2', '1'); localStorage.setItem('vinall_rights', 'apple'); localStorage.removeItem('dzc:onb-artists-v1'); });
  await page.route('https://is1-ssl.mzstatic.com/**', r => r.fulfill({ path: ICON }));
  await apple(page);
  await page.route(/\/api\/catalogue\?path=chart-artists/, r => r.fulfill({ status: 504, json: { error: { status: 504 } } }));
  await page.goto('/?onb=2');
  await page.waitForFunction(() => window.Onb2 && window.Cloud);
  await page.evaluate(() => { localStorage.removeItem('vinall_onb_artists_v1'); document.getElementById('onb2')?.classList.remove('open'); Onb2._preview('artists'); });
  await expect.poll(() => page.locator('.onb2-art').count(), { timeout: 12000 }).toBeGreaterThanOrEqual(30);
  await expect(page.locator('#onb2-grid')).not.toContainText('not loading');
  await page.locator('#onb2-q').fill('frank');
  await expect(page.locator('.onb2-art', { hasText: 'Frank Ocean' })).toBeVisible({ timeout: 8000 });
  await page.locator('.onb2-art', { hasText: 'Frank Ocean' }).click();
  await page.locator('#onb2-q').fill('');
  await expect.poll(() => page.locator('.onb2-art').count()).toBeGreaterThanOrEqual(30);
  for (const n of ['Taylor Swift', 'Radiohead']) await page.locator('.onb2-art', { hasText: n }).first().click();
  await expect(page.locator('#onb2-go')).toBeEnabled();
  await page.locator('#onb2-go').click();
  await expect(page.locator('.onb2-album')).toBeVisible();
  await expect(page.locator('#onb2-meta h3')).not.toHaveText('', { timeout: 15000 });
});

test('a chart route that never answers still fills the artists within the 6 s cap', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('vinall_rights', 'apple'));
  await page.route(/\/api\/catalogue\?path=chart-artists/, () => {});   // hangs
  await start(page);
  const t0 = Date.now();
  const n = await page.evaluate(() => fetch('/api/catalogue?path=chart-artists&limit=36').then(r => r.json()).then(j => j.items.length));
  expect(n).toBeGreaterThanOrEqual(30);
  expect(Date.now() - t0).toBeLessThan(8000);
});
