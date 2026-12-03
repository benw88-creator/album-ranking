import { test, expect, start } from './fixtures.mjs';
test('unreleased song: unknown artist kept as typed, dupes refused, same title by another artist is separate', async ({ page }) => {
  await start(page, { seeded: true });
  await page.route('**/api/catalogue**', r => r.fulfill({ json: { artists: { items: [] } } }));
  const n0 = await page.evaluate(() => Object.keys(loadSongs()).length);
  await page.evaluate(() => CustomSong.open()); await expect(page.locator('#cs-t')).toBeFocused();
  await page.fill('#cs-t', 'Intro (demo)'); await page.fill('#cs-a', 'Nobody Yet');
  await page.click('#cs-next');
  await expect(page.locator('#cs-art')).toHaveText('Nobody Yet');
  await expect(page.locator('.cs-why')).toContainText('kept as typed');
  await expect(page.locator('#cs-add')).toBeDisabled();
  await page.locator('#cs-sl').fill('8');
  await page.click('#cs-add');
  await expect(page.locator('#cs-body')).toContainText('Added');
  const s = await page.evaluate(() => Object.values(loadSongs()).find(x => x.custom));
  expect(s.score).toBe(8); expect(s.artist).toBe('Nobody Yet'); expect(s.artistId).toBe('');
  // duplicate (different case/punctuation) is refused, not added
  await page.evaluate(() => CustomSong.open()); await expect(page.locator('#cs-t')).toBeFocused();
  await page.fill('#cs-t', 'intro demo'); await page.fill('#cs-a', 'NOBODY yet');
  await page.click('#cs-next');
  await expect(page.locator('#cs-body')).toContainText('Already in your library');
  // same title, different artist: its own entry
  await page.evaluate(() => CustomSong.open()); await expect(page.locator('#cs-t')).toBeFocused();
  await page.fill('#cs-t', 'Intro (demo)'); await page.fill('#cs-a', 'Someone Else');
  await page.click('#cs-next'); await page.locator('#cs-sl').fill('6'); await page.click('#cs-add');
  await expect(page.locator('#cs-body')).toContainText('Added');
  expect(await page.evaluate(() => Object.keys(loadSongs()).length)).toBe(n0 + 2);
});
test('unreleased song: one exact catalogue match is automatic, two are a choice', async ({ page }) => {
  await start(page, { seeded: true });
  await page.route('**/api/catalogue**', r => {
    const q = new URL(r.request().url()).searchParams.get('q') || '';
    const items = /steve/i.test(q) ? [{ id: '1', name: 'Steve Lacy' }, { id: '2', name: 'Steve Lacy' }] : [{ id: '9', name: 'Tyler, The Creator' }];
    r.fulfill({ json: { artists: { items } } });
  });
  const auto = await page.evaluate(() => CustomSong.resolveArtist('tyler the creator'));
  expect(auto.kind).toBe('auto'); expect(auto.artist.id).toBe('9');
  const pick = await page.evaluate(() => CustomSong.resolveArtist('Steve Lacy'));
  expect(pick.kind).toBe('choose'); expect(pick.options.length).toBe(2);
});
