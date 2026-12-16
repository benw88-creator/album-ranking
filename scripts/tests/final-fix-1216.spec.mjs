import { test, expect, start } from './fixtures.mjs';

/* 1.0.2 FINAL FIXES (2026-12-16, from the production iPhone).
   - Imposter: Untimed practice is free for everyone while monetisation is off,
     and is never scored; it showed "Score 0" and "+100" a round, so a right
     answer looked like points withheld. Ranked runs still score and save.
   - Spotify songs are rated on For You itself (ForYou.openImport): the same
     card, slider and playback; only the source differs, and those cards never
     enter the stash or the seen/shown maps.
   - Suggestions waits for the suggestions read only, not the discovery half. */

test('Imposter: practice shows no points to win; a ranked right answer scores and saves', async ({ page }) => {
  await start(page, { seeded: true });
  await page.evaluate(() => openImposter());
  const practice = page.locator('#imx-modal [data-act="practice"]');
  if (await practice.count()) {
    await expect(practice).toContainText('not scored');
    await practice.click();
    await expect(page.locator('#imx-modal .imx-tile')).toHaveCount(4);
    await expect(page.locator('#imx-modal .imx-worth')).toHaveCount(0);
    await expect(page.locator('#imx-modal .imx-score small')).toHaveText('Practice');
    const odd = await page.evaluate(() => __imp.run().cur.items.findIndex(x => x.odd));
    await page.locator(`#imx-modal .imx-tile[data-k="${odd}"]`).click();
    await expect(page.locator('#imx-modal .imx-play.ok')).toBeVisible();
    await page.locator('#imx-modal .imx-x').click();
    await page.evaluate(() => openImposter());
  }
  await page.locator('#imx-modal [data-act="play"]').click();
  await expect(page.locator('#imx-modal .imx-worth')).toHaveText('+100');
  const odd = await page.evaluate(() => __imp.run().cur.items.findIndex(x => x.odd));
  await page.locator(`#imx-modal .imx-tile[data-k="${odd}"]`).click();
  await expect(page.locator('#imx-modal .imx-sc')).toHaveText('100');
  await page.locator('#imx-modal .imx-x').click();   // closing mid-run ends and saves it
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('crate_imp_v1')))).toMatchObject({ best: 100, streak: 1 });
});

test('Spotify songs open on the For You card itself, with their own clip, and stay out of seen/stash', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });   // the narrowest phone: three pills, refresh and Push in one row
  await start(page, { seeded: true });
  await page.evaluate(() => goToView('foryou'));
  await expect.poll(() => page.evaluate(() => document.querySelectorAll('#fy-feed .fy-card:not(.fy-skel)').length), { timeout: 15000 }).toBeGreaterThan(2);
  // Two real songs from the catalogue fixture, handed over the way Your music does.
  const src = await page.evaluate(() => [2, 1].map(i => ForYou.item(i)).filter(Boolean).map(c =>
    ({ kind: 'song', id: c.tid, name: c.title, artist: c.artist, album: c.albumName, albumId: c.albumId, art: c.art, liked: true })));
  expect(src.length).toBe(2);
  const before = await page.evaluate(() => Object.keys(localStorage).filter(k => /seen|shown|stash/i.test(k)).map(k => k + '=' + localStorage.getItem(k)).sort());
  await page.evaluate(list => ForYou.openImport(list), src);
  await expect.poll(() => page.evaluate(() => document.querySelectorAll('#fy-feed .fy-card[data-pool="import"]').length), { timeout: 15000 }).toBe(2);
  expect(await page.evaluate(() => ForYou.feed())).toBe('import');
  await expect(page.locator('#fy-seg button[data-feed="import"]')).toBeVisible();
  await expect(page.locator('#fy-seg button[data-feed="import"]')).toHaveClass(/active/);
  const row = await page.evaluate(() => { const r = s => document.querySelector(s).getBoundingClientRect();
    return { segRight: Math.round(r('#fy-seg').right), refreshLeft: Math.round(r('#fy-refresh').left), pushRight: Math.round(r('#fy-push').right), w: innerWidth }; });
  expect(row.segRight).toBeLessThanOrEqual(row.refreshLeft);
  expect(row.pushRight).toBeLessThanOrEqual(row.w);
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/fy-import-375.png' });
  const card = await page.evaluate(() => {
    const c = document.querySelector('#fy-feed .fy-card[data-i="0"]'), it = ForYou.item(0);
    return { slider: !!c.querySelector('.fy-rate input[type=range], .fy-rate .gs-fy, [data-rate="0"]'), art: !!c.querySelector('.fy-art'),
      why: c.querySelector('.fy-why').textContent, title: it.title, clip: !!(it.clip && it.clip.url), pool: it.pool };
  });
  expect(card).toMatchObject({ slider: true, art: true, why: 'Liked on Spotify', title: src[0].name, clip: true, pool: 'import' });
  await page.waitForTimeout(1500);   // settle: a personal-feed card would be marked seen by now
  const after = await page.evaluate(() => Object.keys(localStorage).filter(k => /seen|shown|stash/i.test(k)).map(k => k + '=' + localStorage.getItem(k)).sort());
  const changed = after.filter(x => before.indexOf(x) < 0).join('\n');
  for (const s of src) expect(changed).not.toContain(s.name.toLowerCase().replace(/[^a-z0-9]+/g, ''));
  // Your mix is one tap away, and the Spotify pill goes with the source.
  await page.locator('#fy-seg button[data-feed="you"]').click();
  await expect(page.locator('#fy-seg button[data-feed="import"]')).toBeHidden();
});

test('Suggestions paints from the suggestions read while the discovery half is still out', async ({ page }) => {
  await start(page, { seeded: true });
  await page.evaluate(() => goToView('foryou'));
  await expect.poll(() => page.evaluate(() => document.querySelectorAll('#fy-feed .fy-card:not(.fy-skel)').length), { timeout: 15000 }).toBeGreaterThan(1);
  // A pushed record from the catalogue fixture; trending and discographies never answer.
  // The seeded crate rates every fixture album; a pushed record must be one you have not rated, so this one leaves the crate.
  const c = await page.evaluate(() => {
    const x = ForYou.item(1), A = loadAlbums();
    Object.keys(A).forEach(k => { if (k === x.albumId || (A[k].name === x.albumName && A[k].artist === x.artist)) delete A[k]; });
    localStorage.setItem('crate_albums_v1', JSON.stringify(A));
    return x;
  });
  await page.evaluate(c => {
    Cloud.suggestionList = () => Promise.resolve([{ album_id: c.albumId, album: c.albumName, artist: c.artist, art: c.art, backers: 2, label: c.title }]);
    Cloud.fetchTrending = () => new Promise(() => {});
    window.listeningPlays = () => new Promise(() => {});
  }, c);
  const t0 = Date.now();
  await page.evaluate(() => ForYou.setFeed('pushed'));
  await expect.poll(() => page.evaluate(() => document.querySelectorAll('#fy-feed .fy-card[data-pool="pushed"]').length), { timeout: 8000 }).toBeGreaterThan(0);
  expect(Date.now() - t0).toBeLessThan(6000);   // was the 12 s cap behind the discovery half
});
