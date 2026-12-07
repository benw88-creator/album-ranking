import { test, expect, start } from './fixtures.mjs';

// For You, signed out, fed by the chart: four artists with six records each.
// Each chart artist gives at most its two newest records, only the newest
// says "Big right now", and one artist never plays twice running while
// another is queued (the 18-Drake streak in the Lab audit).
test('For You spreads chart artists and labels old records honestly', async ({ page }) => {
  await page.route(/chart-artists/, r => r.fulfill({ json: { items: [501, 502, 503, 504].map(id => ({ id: String(id), name: 'Artist ' + id, images: [] })) } }));
  await page.route(/\/api\/catalogue/, r => {
    const u = new URL(r.request().url()), p = u.searchParams.get('path') || '';
    if (p !== 'artist-albums') return r.fallback();
    const aid = u.searchParams.get('id');
    return r.fulfill({ json: { items: Array.from({ length: 6 }, (_, n) => ({
      id: aid + n, name: 'A' + aid + '-R' + n, album_type: 'album', release_date: (2010 + n) + '-01-01',
      images: [{ url: '/assets/icons/icon-512.png' }], artists: [{ id: aid, name: 'Artist ' + aid }] })) } });
  });
  await page.route(/\/api\/preview/, r => {
    const name = new URL(r.request().url()).searchParams.get('album') || 'x';
    return r.fulfill({ json: { cover: '/assets/icons/icon-512.png', tracks: Array.from({ length: 8 }, (_, i) => ({
      id: name.replace(/\D/g, '') + '9' + i, title: name + ' song ' + i, artist: 'x', duration: 180, preview: '/test-preview.wav' })) } });
  });
  await start(page);
  await page.evaluate(() => goToView('foryou'));
  await expect.poll(() => page.evaluate(() => document.querySelectorAll('#fy-feed .fy-card').length), { timeout: 15000 }).toBeGreaterThan(3);
  for (let k = 0; k < 4; k++) {
    await page.evaluate(() => { const f = document.getElementById('fy-feed'); f.scrollTop = f.scrollHeight; });
    await page.waitForTimeout(700);
  }
  const cards = await page.evaluate(() => {
    const n = document.querySelectorAll('#fy-feed .fy-card').length, out = [];
    for (let i = 0; i < n; i++) { const w = ForYou.why(i); if (w) out.push({ album: w.album, reason: w.reason }); }
    return out;
  });
  expect(cards.length).toBeGreaterThan(5);
  const artistOf = c => c.album.split('-')[0];
  // Only the two newest records (R5, R4) of any artist are dealt.
  for (const c of cards) expect(c.album).toMatch(/-R[45]$/);
  // Only the newest says "Big right now".
  for (const c of cards) expect(c.reason === 'Big right now').toBe(c.album.endsWith('-R5'));
  // No artist twice running once a second artist has appeared.
  const firstOther = cards.findIndex(c => artistOf(c) !== artistOf(cards[0]));
  for (let i = Math.max(1, firstOther + 1); i < cards.length; i++) expect(artistOf(cards[i])).not.toBe(artistOf(cards[i - 1]));
});

// Rating a song highly teaches the feed this session: that artist's records
// come forward (never twice running) and the card says why.
test('For You learns from a rating: the loved artist comes forward and says why', async ({ page }) => {
  await page.route(/chart-artists/, r => r.fulfill({ json: { items: [501, 502, 503, 504, 505, 506].map(id => ({ id: String(id), name: 'Artist ' + id, images: [] })) } }));
  await page.route(/\/api\/catalogue/, r => {
    const u = new URL(r.request().url());
    if (u.searchParams.get('path') !== 'artist-albums') return r.fallback();
    const aid = u.searchParams.get('id');
    return r.fulfill({ json: { items: Array.from({ length: 4 }, (_, n) => ({ id: aid + n, name: 'A' + aid + '-R' + n, album_type: 'album',
      release_date: (2010 + n) + '-01-01', images: [{ url: '/assets/icons/icon-512.png' }], artists: [{ id: aid, name: 'Artist ' + aid }] })) } });
  });
  await page.route(/\/api\/preview/, r => {
    const name = new URL(r.request().url()).searchParams.get('album') || 'x';
    return r.fulfill({ json: { cover: '/assets/icons/icon-512.png', tracks: Array.from({ length: 6 }, (_, i) => ({
      id: name.replace(/\D/g, '') + '9' + i, title: name + ' song ' + i, artist: 'x', duration: 180, preview: '/test-preview.wav' })) } });
  });
  await start(page);
  await page.evaluate(() => goToView('foryou'));
  await expect.poll(() => page.evaluate(() => document.querySelectorAll('#fy-feed .fy-card').length), { timeout: 15000 }).toBeGreaterThan(3);
  const loved = await page.evaluate(() => ForYou.why(0).album.split('-')[0]);
  const gs = page.locator('.fy-card[data-i="0"] .gs-fy');
  const b = await gs.boundingBox();
  await page.mouse.click(b.x + b.width * .95, b.y + b.height / 2);   // a 9 or 10
  await expect(page.locator('.fy-card[data-i="0"] .fy-save')).toHaveText(/^Rated (9|10)$/);
  const before = await page.evaluate(() => document.querySelectorAll('#fy-feed .fy-card').length);
  for (let k = 0; k < 4; k++) {
    await page.evaluate(() => { const f = document.getElementById('fy-feed'); f.scrollTop = f.scrollHeight; });
    await page.waitForTimeout(700);
  }
  const later = await page.evaluate(n => {
    const out = [], all = document.querySelectorAll('#fy-feed .fy-card').length;
    for (let i = n; i < all; i++) { const w = ForYou.why(i); if (w) out.push(w); }
    return out;
  }, before);
  // Cards of the loved artist that were already dealt before the rating keep their old reason ("Big right now"), so the
  // first one by that artist proves nothing: look for the boosted card the rating itself caused. (2026-12-04: the old
  // assertion took the first match and failed whenever a pre-dealt card came first, which depends on timing and test order.)
  const hit = later.find(w => w.album.startsWith(loved + '-') && /^Because you gave/.test(w.reason));
  expect(hit, 'the loved artist came back, saying why').toBeTruthy();
  expect(hit.reason).toMatch(/^Because you gave “.+” a (9|10)$/);
});
