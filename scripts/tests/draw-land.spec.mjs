// 1.0.1: the Draw's reel stops with the server's prize under the needle, in the
// classic UI and in UI2 (whose tiles are a different width), and a Disc prize
// has a visible chip. The server is mocked; what is checked is the landing.
import { test, expect, start } from './fixtures.mjs';
import { setup } from './ios-setup.mjs';
test.use({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true });
const POOL = [
  { key: 'd750', kind: 'discs', label: '750 Discs', amount: 750, ref: null, weight: 300, tier: 'common' },
  { key: 'd1500', kind: 'discs', label: '1,500 Discs', amount: 1500, ref: null, weight: 300, tier: 'common' },
  { key: 'th_x', kind: 'theme', label: 'Midnight theme', amount: null, ref: 'midnight', weight: 200, tier: 'rare' },
  { key: 'b_x', kind: 'banner', label: 'Aurora banner', amount: null, ref: 'aurora', weight: 150, tier: 'epic' },
  { key: 'd9k', kind: 'discs', label: '9,000 Discs', amount: 9000, ref: null, weight: 40, tier: 'legendary' },
  { key: 'tag', kind: 'tag', label: 'Producer tag', amount: null, ref: null, weight: 10, tier: 'mythic' }
];
for (const ui2 of ['0', '1']) test(`draw lands on the prize (ui2=${ui2})`, async ({ page }) => {
  test.setTimeout(60000);
  await page.addInitScript(v => { localStorage.setItem('vinall_ui2', v); }, ui2);
  await setup(page);
  await page.route(/rest\/v1\/spin_items/, r => r.fulfill({ json: POOL }));
  await page.route(/rest\/v1\/rpc\/spin_free_available/, r => r.fulfill({ json: true }));
  await page.route(/rest\/v1\/rpc\/wallet_spin/, r => r.fulfill({ json: { key: 'd1500', kind: 'discs', label: '1,500 Discs', tier: 'common', amount: 1500, gained: 1500, granted: '1,500 Discs', free: true, discs: 27932 } }));
  await start(page); await page.evaluate(() => Cloud.ready);
  await page.evaluate(() => { goToView('rewards'); window.renderDrawTab && renderDrawTab(); });
  await page.waitForTimeout(800);
  await page.locator('#draw-window').scrollIntoViewIfNeeded();
  await page.locator('#draw-go').click();
  await expect(page.locator('#draw-window')).toHaveClass(/landed/, { timeout: 9000 });
  await expect(page.locator('#draw-result')).toContainText('+1,500 Discs', { timeout: 4000 });   // the count-up has finished
  const m = await page.evaluate(() => {
    const win = document.getElementById('draw-window').getBoundingClientRect();
    const needle = document.querySelector('.draw-needle').getBoundingClientRect();
    const nx = needle.left + needle.width / 2;
    const tiles = [...document.querySelectorAll('#draw-strip .draw-tile')];
    const under = tiles.find(t => { const r = t.getBoundingClientRect(); return r.left <= nx && r.right >= nx; });
    const won = document.querySelector('#draw-strip .dt-won');
    const chip = won && won.querySelector('.dt-chip');
    return { nx, winC: win.left + win.width / 2, under: under && under.textContent, wonIsUnder: under === won,
      off: won ? Math.round(won.getBoundingClientRect().left + won.getBoundingClientRect().width / 2 - nx) : null,
      half: won ? won.getBoundingClientRect().width / 2 : 0,
      chipBg: chip && getComputedStyle(chip).backgroundImage, result: document.getElementById('draw-result').textContent };
  });
  console.log(ui2, JSON.stringify(m));
  if (process.env.SHOTS) await page.locator('#draw-window').screenshot({ path: process.env.SHOTS + '/draw-' + ui2 + '.png' });
  expect(m.wonIsUnder).toBe(true);
  expect(Math.abs(m.off)).toBeLessThan(m.half * 0.6);
  expect(m.under).toContain('1,500 Discs');
  expect(m.result).toContain('1,500');
  expect(m.chipBg).toContain('gradient');
});
