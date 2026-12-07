// The premium pass (2026-11-17): Daily Drop's typed answers, the nav island,
// and the Arcade header that used to inherit the app bar's safe-area padding.
import { test, expect, start, UI2 } from './fixtures.mjs';

test('Daily Drop resolves typed guesses: forgiving about spelling, strict about the record', async ({ page }) => {
  await start(page);
  const out = await page.evaluate(() => {
    const albums = VinalPool.albums;
    // A long, number-free, unique title to make a typo of.
    const long = albums.find(r => r[0].length >= 9 && !/\d/.test(r[0]) && albums.filter(x => x[0] === r[0]).length === 1);
    const drop = (s, i) => s.slice(0, i) + s.slice(i + 1);
    const R = (q) => window.__dropResolve(q, 'album');
    return {
      title: long[0],
      exact: R(long[0]),
      shouty: R(long[0].toUpperCase() + '!!'),
      typo: R(drop(long[0], 4)),
      byArtist: R(long[0] + ' by ' + long[1]),
      artistDash: R(long[1] + ' - ' + long[0]),
      wrongArtist: R(long[0] + ' by Nobody At All Ever'),
      artistOnly: R(long[1]),
      junk: R('zzqx not a record'),
      empty: R('   ')
    };
  });
  expect(out.exact).toEqual({ status: 'ok', name: out.title });
  expect(out.shouty.name).toBe(out.title);
  expect(out.typo.name).toBe(out.title);
  expect(out.byArtist.name).toBe(out.title);
  expect(out.artistDash.name).toBe(out.title);
  expect(out.wrongArtist.status).not.toBe('ok');
  expect(out.artistOnly.name === out.title).toBe(false);   // naming the artist is not naming the record
  expect(out.junk.status).toBe('none');
  expect(out.empty.status).toBe('empty');
});

test('Daily Drop: no suggestion list, a miss costs nothing, a hit spends a guess', async ({ page }) => {
  await start(page);
  await page.evaluate(() => {
    Object.keys(localStorage).filter(k => k.startsWith('vinal_drop2_')).forEach(k => localStorage.removeItem(k));
    openDailyDrop();
  });
  const input = page.locator('#drop-input');
  await expect(page.locator('#drop-go')).toBeDisabled();
  await input.fill('zzqx not a record');
  await expect(page.locator('#drop-sugg, .g-sugg-item')).toHaveCount(0);
  await input.press('Enter');
  await expect(page.locator('#drop-count')).toContainText('Not in today');
  await expect(page.locator('.drop-row')).toHaveCount(0);
  await expect(input).toHaveValue('zzqx not a record');               // kept, to fix the spelling
  const pick = await page.evaluate(() => {
    const ans = __dropAnswer(); const r = VinalPool.albums.find(r => r[0] !== ans);
    return r[0].toLowerCase() + ' by ' + r[1];
  });
  await input.fill(pick);
  await page.locator('#drop-go').click();
  await expect(page.locator('.drop-row')).toHaveCount(1);
  await expect(input).toHaveValue('');
});

test('the Arcade heading sits under the page top, not under a second app-bar inset', async ({ page }) => {
  await start(page);
  await page.evaluate(() => goToView('games'));
  const pad = await page.locator('#view-games .arc-head').evaluate(el => getComputedStyle(el).paddingTop);
  // UI2: the header row starts at --u2-head-y (12px here, no safe area) like every pushed page; one inset, not two
  expect(pad).toBe(UI2 ? '12px' : '0px');
  // The real app bar keeps its padding.
  await page.evaluate(() => goToView('home'));
  expect(await page.locator('.wrap > header').evaluate(el => parseFloat(getComputedStyle(el).paddingTop))).toBeGreaterThan(0);
});

test('the island minimises while scrolling down and returns on the way up', async ({ page }) => {
  test.skip(UI2, 'classic nav island; UI2 nav is a different capsule');
  await page.setViewportSize({ width: 390, height: 844 });
  await start(page);
  await page.evaluate(() => { goToView('games'); document.getElementById('view-games').style.minHeight = '3000px'; });   // the Arcade alone is now too short to scroll this far
  const nav = page.locator('#modes');
  const full = (await nav.boundingBox()).height;
  for (const y of [120, 260, 420]) { await page.evaluate(y => scrollTo(0, y), y); await page.waitForTimeout(60); }
  await expect(nav).toHaveClass(/is-min/);
  await page.waitForTimeout(500);
  expect((await nav.boundingBox()).height).toBeLessThan(full - 8);
  await page.evaluate(() => scrollTo(0, 380));
  await expect(nav).not.toHaveClass(/is-min/);
  // A new place always starts with the full bar.
  for (const y of [120, 260, 420]) { await page.evaluate(y => scrollTo(0, y), y); await page.waitForTimeout(60); }
  await expect(nav).toHaveClass(/is-min/);
  await page.locator('#modes button[data-mode="home"]').click();
  await expect(nav).not.toHaveClass(/is-min/);
});
