// Arcade 1.0.2: Imposter (Music Millionaire was removed 2026-12-13; its old tests went with it).
import { test, expect, start, settled, infLive } from './fixtures.mjs';
import fs from 'node:fs';

const SHOTS = process.env.SHOTS || '';
async function shot(page, name) { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await settled(page); await page.screenshot({ path: `${SHOTS}/${name}.png` }); } }

test.describe('Arcade 1.0.2', () => {
  test.beforeEach(async ({ page }) => {
    if (SHOTS) await page.setViewportSize({ width: +(process.env.SHOTW || 390), height: +(process.env.SHOTH || 844) });
    await page.addInitScript(() => { try { localStorage.setItem('vinal_motion', 'none'); } catch {} });
  });

  test('Imposter is on the Arcade board under its 1.0.2 name; Millionaire is gone', async ({ page }) => {
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    await start(page, { seeded: true });
    await page.evaluate(() => goToView('games'));
    await expect(page.locator('#mm-card')).toHaveCount(0);
    await expect(page.locator('#imx-card')).toBeVisible();
    await expect(page.locator('#imx-card h3')).toHaveText('Imposter');
    await shot(page, 'arcade');
    expect(await page.evaluate(() => [GAME_LABELS.millionaire, GAME_LABELS.imposter, Boards.GAMES.some(g => g.g === 'millionaire'), (Boards.GAMES.find(g => g.g === 'imposter') || {}).name]))
      .toEqual([undefined, 'Imposter', false, 'Imposter']);
    // every bubble fits the still screen: none overflows the grid
    const over = await page.evaluate(() => {
      const g = document.getElementById('games-grid').getBoundingClientRect();
      return [...document.querySelectorAll('#games-grid > .game-card')].filter(c => c.offsetParent).filter(c => { const r = c.getBoundingClientRect(); return r.bottom > g.bottom + 1 || r.right > g.right + 1 || r.height < 56; }).map(c => c.id);
    });
    expect(over).toEqual([]);
    await page.locator('#imx-card').click();
    await expect(page.locator('#imx-modal')).toHaveClass(/open/);
    await page.locator('#imx-modal .imx-x').click();
    await expect(page.locator('#imx-modal')).not.toHaveClass(/open/);
    expect(errors).toEqual([]);
  });

  test('Imposter: find it, score, then a miss ends the run; score mirrors the server table', async ({ page }) => {
    await infLive(page);   // the dormant ∞ tier
    await start(page, { seeded: true });
    expect(await page.evaluate(() => [__imp.SCORE(3), __imp.SCORE(10)])).toEqual([300, 4600]);   // = game_score('imposter') on Lab
    await page.evaluate(() => openImposter());
    await shot(page, 'imx-intro');
    await page.locator('#imx-modal [data-act="play"]').click();
    await expect(page.locator('#imx-modal .imx-tile')).toHaveCount(4);
    await shot(page, 'imx-round');
    const odd = await page.evaluate(() => __imp.run().cur.items.findIndex(x => x.odd));
    await page.locator(`#imx-modal .imx-tile[data-k="${odd}"]`).click();
    await expect(page.locator('#imx-modal .imx-play.ok')).toBeVisible();
    await expect(page.locator('#imx-modal .imx-sc')).toHaveText('100');
    await expect(page.locator('#imx-modal .imx-link-line b')).not.toBeEmpty();
    await shot(page, 'imx-right');
    await page.locator('#imx-modal [data-act="next"]').click();
    const wrong = await page.evaluate(() => __imp.run().cur.items.findIndex(x => !x.odd));
    await page.locator(`#imx-modal .imx-tile[data-k="${wrong}"]`).click();
    await expect(page.locator('#imx-modal .imx-play.miss')).toBeVisible();
    await shot(page, 'imx-miss');
    await page.locator('#imx-modal [data-act="end"]').click();
    await expect(page.locator('#imx-modal .imx-big')).toHaveText('100');
    await shot(page, 'imx-end');
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('crate_imp_v1')))).toMatchObject({ best: 100, streak: 1, runs: 1 });
    // VINALL ∞ (Lab, assets/inf/inf.js) loads Entitlements: the Untimed practice door is the
    // ∞ perk and opens the simulated ∞ paywall for Basic; the ranked run stays free either way.
    await page.locator('#imx-modal [data-act="play"]').click();
    await page.locator('#imx-modal .imx-x').click();
    await page.evaluate(() => openImposter());
    await expect(page.locator('#imx-modal [data-act="practice"]')).toHaveCount(1);
    await page.locator('#imx-modal [data-act="practice"]').click();
    await expect(page.locator('#inf-paywall.is-open')).toBeVisible();
  });

  test('profile Games block shows the Imposter best and no Millionaire', async ({ page }) => {
    await start(page, { seeded: true });
    const html = await page.evaluate(() => {
      localStorage.setItem('crate_mm_v1', JSON.stringify({ best: { b: 25000, d: 2534 }, played: 3, days: {} }));
      localStorage.setItem('crate_imp_v1', JSON.stringify({ best: 4600, streak: 10, runs: 2 }));
      notePlay('imposter');
      return gamesStatsHtml();
    });
    expect(html).not.toContain('Millionaire');   // removed 1.0.2: its synced best is kept, never shown
    expect(html).toContain('4,600 pts');
  });

  test('every Imposter puzzle is well formed', async ({ page }) => {
    await start(page);
    const bad = await page.evaluate(() => (window.ImposterBank || []).filter(p => !(p.t.length === 3 && p.x.length === 2 && p.l && p.d >= 1 && p.d <= 4)).length);
    expect(bad).toBe(0);
    expect(await page.evaluate(() => ImposterBank.length)).toBeGreaterThan(80);
  });
});
