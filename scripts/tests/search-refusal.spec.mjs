// Apple refuses (403/429) in the middle of typing (1.0.2 final). apple.js used to pause
// every Apple call 30 s after one refusal, so the next query showed no rows for 25-30 s
// (live: "in rainbows", "blinding lig"). Apple answered again 1.3-5.3 s after a refusal
// (measured 2026-12-15), so the pause is now 2 s, doubling for refusals in a row, and the
// list says "busy" instead of standing empty. Apple and the suggestion route are mocked.
import { test, expect, start } from './fixtures.mjs';

const ART = 'https://is1-ssl.mzstatic.com/image/thumb/Music/v4/aa/bb/x.jpg/100x100bb.jpg';
const album = { wrapperType: 'collection', collectionType: 'Album', collectionId: 4242, collectionName: 'Rainbow Test', artistId: 7,
  artistName: 'Test Band', artworkUrl100: ART, trackCount: 10, releaseDate: '2007-10-10T07:00:00Z' };

async function boot(page, refuseFor, status = 403) {
  const log = [];
  let first = 0;
  await page.route('https://is1-ssl.mzstatic.com/**', (r) => r.fulfill({ status: 404, body: '' }));
  await page.route(/\/api\/catalogue\?path=hints/, (r) => r.fulfill({ json: { items: [
    { name: 'Rainbow Test', artist: 'Test Band', kind: 'album', pop: 900000, upcs: ['123456789012'] }] } }));
  await page.route('https://itunes.apple.com/**', (route) => {
    const now = Date.now(); if (!first) first = now;
    const refuse = now - first < refuseFor;
    log.push([now - first, refuse ? status : 200, new URL(route.request().url()).pathname]);
    if (refuse) return route.fulfill({ status, body: '', headers: { 'access-control-allow-origin': '*' } });
    return route.fulfill({ json: { resultCount: 1, results: [album] }, headers: { 'access-control-allow-origin': '*' } });
  });
  await page.addInitScript(() => localStorage.setItem('vinall_rights', 'apple'));
  await start(page);
  await page.goto('/?rights=apple');
  await page.waitForFunction(() => window.Rights && Rights.ON && typeof goToView === 'function');
  await page.evaluate(() => goToView('rate'));
  await expect(page.locator('#search-input')).toBeEnabled();
  return log;
}

async function typed(page, q) {
  await page.locator('#search-seg [data-stype="album"]').click();
  await page.locator('#search-input').pressSequentially(q, { delay: 40 });
  const t0 = Date.now(); let busy = null, row = null;
  while (Date.now() - t0 < 40000 && row == null) {
    const s = await page.evaluate(() => [document.querySelector('#suggestions .sugg-empty')?.textContent || '',
      document.querySelector('#suggestions.open .suggestion .s-name')?.textContent || '']);
    if (busy == null && /busy/i.test(s[0])) busy = Date.now() - t0;
    if (/Rainbow Test/.test(s[1])) row = Date.now() - t0;
    await page.waitForTimeout(50);
  }
  return { busy, row };
}

test('one refusal: rows within a few seconds, and "busy" rather than an empty list meanwhile', async ({ page }) => {
  test.setTimeout(60000);
  const log = await boot(page, 300);
  const r = await typed(page, 'rainbow te');
  console.log('one refusal:', JSON.stringify(r), 'apple calls', JSON.stringify(log));
  expect(r.row).not.toBeNull();
  expect(r.row).toBeLessThan(6000);          // was 30 s+ with the flat pause
  expect(r.busy).not.toBeNull();             // the wait was said, not silent
});

test('refusals in a row back off further, still answering inside 15 s', async ({ page }) => {
  test.setTimeout(60000);
  const log = await boot(page, 5000, 429);
  const r = await typed(page, 'rainbow te');
  console.log('5 s of refusals:', JSON.stringify(r), 'apple calls', log.length, JSON.stringify(log));
  expect(r.row).not.toBeNull();
  expect(r.row).toBeLessThan(15000);
  // Backing off: calls into a refusing Apple come in two bursts (2 s, then 4 s apart), not a stream.
  const bursts = new Set(log.filter(x => x[1] !== 200).map(x => Math.round(x[0] / 500)));
  expect(bursts.size).toBeLessThanOrEqual(2);
});
