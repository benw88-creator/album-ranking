// The premium pass (2026-11-17): Daily Drop's typed answers, the nav island,
// and the Arcade header that used to inherit the app bar's safe-area padding.
import { test, expect, start, UI2 } from './fixtures.mjs';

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
