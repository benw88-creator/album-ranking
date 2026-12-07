import { test, expect, start } from './fixtures.mjs';

// Onboarding v3, screen 4: for each picked artist the record offered is a studio album, not the first
// thing the catalogue lists (often a live set, a best-of or a remix EP). Found 2026-12-05: the capture
// pack offered Michael Bublé's "歌手2025 第6期 (Live)" because NOT_STUDIO held control characters where
// \b was meant, so it matched nothing.
const items = [
  'Live at the Apollo (Live)', 'The Best of Someone', 'Greatest Hits', 'Song (The Remixes)', 'Discovery'
].map((name, i) => ({ id: 'a' + i, name, release_date: '2001-01-01', album_type: 'album', images: [{ url: '/assets/icons/icon-512.png' }], artists: [] }));

test('the album offered for an artist skips live, best-of and remix records, and keeps a studio title that merely contains such letters', async ({ page }) => {
  await start(page);
  await page.route(/\/api\/catalogue/, route => route.fulfill({ json: { items } }));
  await page.evaluate(() => Onb2._preview('album', { picks: [{ id: '9001', name: 'Nobody Famous' }] }));
  await expect(page.locator('.onb2-card img').first()).toBeAttached({ timeout: 15000 });
  const alts = await page.locator('.onb2-card img').evaluateAll(els => els.map(e => e.alt));
  expect(alts.find(a => a.endsWith('by Nobody Famous'))).toBe('Discovery by Nobody Famous');
});

test('the filter has no control characters in it', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('../../assets/onb.js', import.meta.url), 'utf8');
  expect(/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(src)).toBe(false);
});
