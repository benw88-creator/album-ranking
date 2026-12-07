import { test, expect, start } from './fixtures.mjs';

// The Rate sheet's Preview (owner, 2026-12-06): plays the record's opening clip through VinalAudio, primes inside
// the tap, toggles off, stops when the sheet closes, says so when there is no clip, and under Apple's rights sits
// beside the unaltered Apple Music badge.
async function stubAudio(page, answer) {
  await page.evaluate((answer) => {
    window.__pv = { prime: 0, play: [], stop: 0 };
    VinalAudio.prime = () => { window.__pv.prime++; };
    VinalAudio.play = (t, s) => { window.__pv.play.push([t, s]); return Promise.resolve(answer); };
    VinalAudio.stop = () => { window.__pv.stop++; };
  }, answer);
}
const META = { id: '101', name: 'Record 101', artist: 'Test Artist', art: '/assets/icons/icon-512.png' };

test('Rate sheet Preview plays the record, toggles off and stops on close', async ({ page }, info) => {
  await start(page);
  await stubAudio(page, true);
  await page.evaluate((m) => RateSheet.open(m), META);
  const b = page.locator('#rs-play');
  await expect(b).toBeVisible();
  await page.screenshot({ path: info.outputPath('sheet.png') });
  await b.click();
  await expect(b).toHaveClass(/is-playing/);
  await expect(b).toHaveText('Playing');
  const pv = await page.evaluate(() => window.__pv);
  expect(pv.prime).toBe(1);
  // the record's own id rides along, so the Apple route looks the album up instead of searching by name
  expect(pv.play[0]).toEqual([{ artist: 'Test Artist', title: '', album: 'Record 101', albumId: '101' }, 30]);
  await page.screenshot({ path: info.outputPath('playing.png') });
  // counted as deltas: For You's own background build may call stop() in the test page too
  const stops = () => page.evaluate(() => window.__pv.stop);
  let n = await stops();
  await b.click();
  await expect(b).not.toHaveClass(/is-playing/);
  expect(await stops()).toBe(n + 1);
  await b.click();
  await expect(b).toHaveClass(/is-playing/);
  n = await stops();
  await page.evaluate(() => RateSheet.close());
  expect(await stops()).toBe(n + 1);
});

test('Rate sheet Preview says when there is no clip, and closing then does not stop other audio', async ({ page }) => {
  await start(page);
  await stubAudio(page, false);
  await page.evaluate((m) => RateSheet.open(m), META);
  await page.locator('#rs-play').click();
  await expect(page.locator('#rs-play')).toHaveText('No preview');
  const n = await page.evaluate(() => window.__pv.stop);
  await page.evaluate(() => RateSheet.close());
  expect(await page.evaluate(() => window.__pv.stop)).toBe(n);
});

test('under Apple rights the Preview sits beside the Apple Music badge; on the web it stands alone', async ({ page }) => {
  await start(page);
  await page.evaluate((m) => RateSheet.open(m), META);
  const webBadges = await page.locator('#rs-panel .rs-am').count();
  await page.evaluate(() => { RateSheet.close(); window.__rightsWas = Rights.ON; Rights.ON = true; });
  await page.evaluate((m) => RateSheet.open(m), META);
  await expect(page.locator('#rs-panel .rs-am img')).toHaveAttribute('alt', 'Listen on Apple Music');
  await page.evaluate(() => { Rights.ON = window.__rightsWas; });
  expect(webBadges).toBe(0);
});
