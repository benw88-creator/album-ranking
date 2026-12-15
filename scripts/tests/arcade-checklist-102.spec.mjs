// Arcade 1.0.2 checklist: Search Snipe (name, caption, footer, the daily five),
// Higher or Lower (Wikipedia Searches unlimited, Own Ratings three a day),
// Imposter's name, Time Machine's start screen, Crossword daily only.
import { test, expect, start } from './fixtures.mjs';

const DAY = '2026-12-13';
const DAILY = { day: DAY, from: '2025-12', to: '2026-11', records: [
  ['Let It Bleed', 'The Rolling Stones', 334373], ['Sound of Silver', 'LCD Soundsystem', 69899], ['Hit Me Hard and Soft', 'Billie Eilish', 298152],
  ['American Idiot', 'Green Day', 465171], ["Get Rich or Die Tryin'", '50 Cent', 272205]
].map(([name, artist, value]) => ({ name, artist, art: '/assets/icons/icon-512.png', article: name, value })) };

async function rated(page, n = 40) {
  await page.addInitScript(n => {
    const rec = {}; for (let i = 0; i < n; i++) rec[100 + i] = { id: String(100 + i), name: 'Record ' + i, artist: 'Artist ' + (i % 13), art: '/assets/icons/icon-512.png', score: 50 + (i % 45), ratedAt: Date.now() };
    localStorage.setItem('crate_albums_v1', JSON.stringify(rec));
  }, n);
}

test.describe('Search Snipe', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(d => { window.__snipeToday = d; try { localStorage.setItem('vinal_motion', 'none'); } catch {} }, DAY);
  });

  test('renamed everywhere on its page and card; one short caption; no legal footer on the page', async ({ page }) => {
    let calls = 0;
    await page.route('**/api/bid-war-create?path=daily*', r => { calls++; return r.fulfill({ json: DAILY }); });
    await start(page);
    await page.evaluate(() => goToView('games'));
    await expect(page.locator('#war-card h3')).toHaveText('Search Snipe');
    await expect(page.locator('#war-card-status')).toHaveText('Daily ready');
    expect(await page.locator('#view-games').innerText()).not.toMatch(/bid wars/i);
    await page.evaluate(() => goToView('wars'));
    await expect(page.locator('#view-wars h2').first()).toHaveText('Search Snipe');
    const text = await page.locator('#view-wars').innerText();
    expect(text).not.toMatch(/bid war/i);
    expect(text).toContain('Closest guess to the actual Wikipedia search count wins.');
    expect(await page.evaluate(() => GAME_LABELS.bidwar)).toBe('Search Snipe');
    // The footer (Privacy, Terms, catalogue credit) is not drawn on this page; Settings > About keeps all three.
    await expect(page.locator('.site-foot')).toBeHidden();
    expect(calls).toBe(0);   // the daily is fetched when it is opened, not on page view
  });

  test('the daily five: untimed, scored by closeness, one run a day, a reload resumes and never re-deals', async ({ page }) => {
    let calls = 0;
    await page.route('**/api/bid-war-create?path=daily*', r => { calls++; expect(new URL(r.request().url()).searchParams.get('d')).toBe(DAY); return r.fulfill({ json: DAILY }); });
    await start(page);
    await page.evaluate(() => goToView('wars'));
    await page.locator('#snipe-daily-entry .sd-entry').click();
    await expect(page.locator('#sd-input')).toBeVisible();
    // No clock anywhere on the sheet.
    await expect(page.locator('#snipe-daily .gb-clock-row, #snipe-daily [class*="timer"]')).toHaveCount(0);
    const guesses = [334373, 140000];   // exact, then 2x too high
    for (const g of guesses) {
      await page.locator('#sd-input').fill(String(g));
      await page.locator('#sd-lock').click();
      await expect(page.locator('#sd-real')).toHaveText(/\d/);
      await page.waitForTimeout(500);
      await page.locator('[data-sd="next"]').click();
      await page.waitForTimeout(500);
    }
    // Saved before each reveal: a reload mid-run resumes at record 3 with the first two kept.
    const saved = await page.evaluate(d => JSON.parse(localStorage.getItem('crate_snipe_v1')).days[d], DAY);
    expect(saved.g).toEqual(guesses);
    expect(saved.s).toBeUndefined();
    await page.reload();
    await page.waitForFunction(() => window.SnipeDaily);
    await page.evaluate(() => SnipeDaily.open());
    await expect(page.locator('#snipe-daily')).toContainText('3 of 5');
    for (let i = 0; i < 3; i++) {
      await page.locator('#sd-input').fill('50000');
      await page.locator('#sd-lock').click();
      await page.waitForTimeout(500);
      await page.locator('[data-sd="next"]').click();
      await page.waitForTimeout(500);
    }
    const expected = await page.evaluate(v => SnipeScore.total([334373, 140000, 50000, 50000, 50000], v), DAILY.records.map(r => r.value));
    expect(expected).toBe(100 + 70 + 22 + 3 + 26);
    await expect(page.locator('.sd-total b')).toHaveText(String(expected));
    const done = await page.evaluate(d => JSON.parse(localStorage.getItem('crate_snipe_v1')).days[d], DAY);
    expect(done.s).toBe(expected);
    expect(await page.evaluate(() => gameLog().plays.bidwar)).toBe(1);
    // Opening again (or after a reload) shows the result, never a fresh deal.
    await page.locator('[data-sd="close"]').first().click();
    await page.reload();
    await page.waitForFunction(() => window.SnipeDaily);
    await page.evaluate(() => goToView('games'));
    await expect(page.locator('#war-card-status')).toHaveText('Today ' + expected + ' / 500');
    await page.evaluate(() => SnipeDaily.open());
    await expect(page.locator('.sd-total b')).toHaveText(String(expected));
    await expect(page.locator('#sd-input')).toHaveCount(0);
    // A synced copy with fewer guesses never wins over the finished day.
    const merged = await page.evaluate(d => SnipeDaily.merge(JSON.parse(localStorage.getItem('crate_snipe_v1')), { days: { [d]: { g: [1] } } }).days[d].g.length, DAY);
    expect(merged).toBe(5);
  });

  test('a run is scored against the five it began with, even if the server deals differently later or is unreachable', async ({ page }) => {
    let up = true;
    const other = Object.assign({}, DAILY, { records: DAILY.records.slice().reverse().map(r => Object.assign({}, r, { value: r.value * 2 })) });
    await page.route('**/api/bid-war-create?path=daily*', r => up ? r.fulfill({ json: DAILY }) : r.fulfill({ status: 503, json: {} }));
    await start(page);
    await page.evaluate(() => SnipeDaily.open());
    await page.locator('#sd-input').fill('334373');
    await page.locator('#sd-lock').click();
    const day = await page.evaluate(d => JSON.parse(localStorage.getItem('crate_snipe_v1')).days[d], DAY);
    expect(day.r.map(x => x[0])).toEqual(DAILY.records.map(r => r.name));
    expect(day.p).toEqual(['2025-12', '2026-11']);
    // A new device: no cached deal, and the server now deals a different five (or none).
    await page.evaluate(() => localStorage.removeItem('crate_snipe_board'));
    await page.unroute('**/api/bid-war-create?path=daily*');
    await page.route('**/api/bid-war-create?path=daily*', r => up ? r.fulfill({ json: other }) : r.fulfill({ status: 503, json: {} }));
    up = false;
    await page.reload();
    await page.waitForFunction(() => window.SnipeDaily);
    await page.evaluate(() => SnipeDaily.open());
    await expect(page.locator('#snipe-daily')).toContainText('2 of 5');
    await expect(page.locator('#snipe-daily .sd-nm')).toHaveText(DAILY.records[1].name);
    await page.locator('#sd-input').fill('69899');
    await page.locator('#sd-lock').click();
    await expect(page.locator('#sd-real')).toHaveText('69,899');
  });

  test('scoring: exact is 100, ten times out is 0, the same miss either side scores the same', async ({ page }) => {
    await start(page);
    expect(await page.evaluate(() => [SnipeScore.points(5000, 5000), SnipeScore.points(50000, 5000), SnipeScore.points(500, 5000), SnipeScore.points(10000, 5000), SnipeScore.points(2500, 5000), SnipeScore.points(0, 5000)]))
      .toEqual([100, 0, 0, 70, 70, 0]);
  });

  test('a day the server cannot deal says so and offers a retry', async ({ page }) => {
    let ok = false;
    await page.route('**/api/bid-war-create?path=daily*', r => ok ? r.fulfill({ json: DAILY }) : r.fulfill({ status: 503, json: { error: 'not_ready' } }));
    await start(page);
    await page.evaluate(() => SnipeDaily.open());
    await expect(page.locator('#snipe-daily [data-sd="retry"]')).toBeVisible();
    ok = true;
    await page.locator('#snipe-daily [data-sd="retry"]').click();
    await expect(page.locator('#sd-input')).toBeVisible();
  });
});

test.describe('Higher or Lower', () => {
  test('Wikipedia Searches is unlimited; Own Ratings keeps three a day', async ({ page }) => {
    await rated(page);
    await page.addInitScript(() => localStorage.setItem('crate_hl_runs', JSON.stringify({ d: new Date().toISOString().slice(0, 10), n: 3 })));
    await start(page);
    await page.evaluate(() => goToView('games'));
    await page.locator('#hl-card').click();
    await expect(page.locator('#hl-mode [data-hl-mode="streams"]')).toHaveText('Wikipedia Searches');
    await expect(page.locator('#hl-mode [data-hl-mode="rating"]')).toHaveText('Own Ratings');
    expect(await page.locator('#hl-modal').innerText()).not.toMatch(/\bvalue\b/i);
    await page.locator('[data-hl-mode="streams"]').click();
    await expect(page.locator('#hl-runs')).toHaveText('No daily limit.');
    await expect(page.locator('#hl-go')).toBeEnabled();
    await expect(page.locator('#hl-go')).toHaveText('Start the run');
    await page.locator('[data-hl-mode="rating"]').click();
    await expect(page.locator('#hl-go')).toBeDisabled();
    await expect(page.locator('#hl-go')).toHaveText('Back tomorrow');
    await expect(page.locator('#hl-runs')).toContainText('3 Own Ratings runs');
    // Back to Searches: still open, and starting one spends nothing.
    await page.locator('[data-hl-mode="streams"]').click();
    await expect(page.locator('#hl-go')).toBeEnabled();
    await page.locator('#hl-go').click();
    await page.waitForTimeout(800);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('crate_hl_runs')).n)).toBe(3);
  });

  test('an Own Ratings run spends one of the three', async ({ page }) => {
    await rated(page);
    await page.addInitScript(() => localStorage.setItem('crate_hl_runs', JSON.stringify({ d: new Date().toISOString().slice(0, 10), n: 1 })));
    await start(page);
    await page.evaluate(() => goToView('games'));
    await page.locator('#hl-card').click();
    await page.locator('[data-hl-mode="rating"]').click();
    await expect(page.locator('#hl-runs')).toHaveText('2 of 3 runs left today.');
    await page.locator('#hl-go').click();
    await expect(page.locator('#hl-play')).toBeVisible();
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('crate_hl_runs')).n)).toBe(2);
  });
});

test('Imposter, Time Machine, Crossword: names and start screens', async ({ page }) => {
  await start(page);
  await page.evaluate(() => goToView('games'));
  expect(await page.locator('#view-games').innerText()).not.toMatch(/the imposter/i);
  await page.locator('#imx-card').click();
  await expect(page.locator('#imx-modal .imx-title')).toHaveText('Imposter');
  await page.locator('#imx-modal .imx-x').click();
  await page.locator('#timemachine-card').click();
  await expect(page.locator('.tm-mode')).toHaveCount(2);
  await expect(page.locator('.tm-lede, .tm-fine, .tm-mode small')).toHaveCount(0);
  await page.locator('.ak-x, [data-tm="close"], .tm-x').first().click().catch(() => page.evaluate(() => document.querySelectorAll('.modal.open').forEach(m => m.classList.remove('open'))));
  await page.evaluate(() => Crossword.open());
  await expect(page.locator('#cw-archive')).toBeHidden();
});
