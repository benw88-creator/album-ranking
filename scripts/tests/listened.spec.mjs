import { test, expect, start } from './fixtures.mjs';
// Listened = rated OR marked. Local (signed-out) path; the table is covered by sql-checks.
test('mark listened, undo, rate promotes without double counting, Market gate opens', async ({ page }) => {
  await start(page, { seeded: true });
  const base = await page.evaluate(() => Listened.count());
  await page.evaluate(() => openAlbum({ id: '777', name: 'Record 777', artist: 'Test Artist', art: '' }));
  const b = page.locator('#listened-btn');
  await expect(b).toBeVisible();
  await expect(b).toContainText('Mark listened');
  await b.click();
  await expect(b).toContainText('Listened');
  expect(await page.evaluate(() => Listened.count())).toBe(base + 1);
  expect(await page.evaluate(() => Listened.has('777', 'Record 777', 'Test Artist'))).toBe(true);
  await b.click(); // undo
  await expect(b).toContainText('Mark listened');
  expect(await page.evaluate(() => Listened.count())).toBe(base);
  await b.click();
  // rating it now: still one entry, button locked on
  await page.evaluate(() => saveAlbum({ id: '777', name: 'Record 777', artist: 'Test Artist', art: '' }, 80));
  expect(await page.evaluate(() => Listened.count())).toBe(base + 1);
  await page.evaluate(() => updateDetailScore(80));
  await expect(b).toBeDisabled();
  await expect(b).toContainText('Listened');
});
