// 1.0.2 ships with monetisation off (assets/inf/inf.js MONETISATION = false; VINALL ∞ deferred to 1.0.3).
// No paywall, entry, badge, price or upgrade anywhere; every former ∞ perk opens for free.
import { test, expect, start } from './fixtures.mjs';
test.use({ timezoneId: 'Europe/London' });

const SALES = /VINALL ∞|Unlimited|Upgrade|Subscribe|£2\.99|£19\.99|7 days free|Exclusive with/i;
const noSales = async page => expect(await page.evaluate(() => document.body.innerText)).not.toMatch(SALES);
const noPaywall = async page => {
  await expect(page.locator('#inf-paywall, #inf-profile, #inf-set, .inf-navmark, .aic-badge, .imx-lock, .cal-inf')).toHaveCount(0);
  expect(await page.evaluate(() => [window.InfinityLab, document.documentElement.className.match(/is-unlimited|inf-lock/)])).toEqual([undefined, null]);
};
async function boot(page, init, arg) {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({ width: 390, height: 844 });
  if (init) await page.addInitScript(init, arg);
  await start(page, { seeded: true });
  return errors;
}

test('the free source: entitled, nothing advertised, require never asks', async ({ page }) => {
  const errors = await boot(page);
  expect(await page.evaluate(() => {
    let u = 0;
    const r = Entitlements.require('unlimited', { onUnlock: () => u++ });
    Entitlements.open('test');
    return [Entitlements.has('unlimited'), Entitlements.source(), Entitlements.paid(), Entitlements.teasers(), Entitlements.gated(), r, u];
  })).toEqual([true, 'free', false, false, true, true, 0]);
  for (const q of ['?inf=open', '?appicon=open']) {
    await page.goto('/' + q);
    await page.waitForTimeout(900);
    await noPaywall(page);
  }
  expect(errors).toEqual([]);
});

test('Profile, Settings and Arcade carry no paywall, entry, badge or price', async ({ page }) => {
  const errors = await boot(page);
  for (const v of ['home', 'games', 'profile', 'discover']) {
    await page.evaluate(v => goToView(v), v);
    await page.waitForTimeout(400);
    await noPaywall(page);
    await noSales(page);
  }
  await page.evaluate(() => openSettings());
  await expect(page.locator('#settings-modal.open')).toBeVisible();
  await noPaywall(page);
  await noSales(page);
  expect(errors).toEqual([]);
});

test('Calendar: Month Recap and the week share card open with no lock and no ∞', async ({ page }) => {
  const days = Array.from({ length: 12 }, (_, i) => '2026-12-' + String(i + 1).padStart(2, '0'));
  await page.clock.setFixedTime(new Date('2026-12-20T12:00:00Z'));
  const errors = await boot(page, ({ days }) => {
    const d = {};
    days.forEach((k, i) => { d[k] = { s: { id: 't' + i, name: 'Song ' + i, artist: 'Artist ' + i, art: '/assets/icons/icon-512.png' }, mood: 'calm', at: 1000 + i }; });
    localStorage.setItem('crate_calendar_v1', JSON.stringify({ v: 1, d, w: {}, m: {} }));
    localStorage.setItem('crate_cal_local_v1', JSON.stringify({ intro: 1, pd: 'x', pw: 'x' }));
  }, { days });
  await page.waitForFunction(() => window.Cal);
  await page.evaluate(() => Cal.open());
  await page.locator('.cal-pg:not(.gone):not(.parked) .cal-more[data-cal="menu"]').click();
  const recap = page.locator('.cal-menu [data-cal="recap"]');
  await expect(recap).toHaveText(/Month Recap$/);
  await recap.click();
  await expect(page.locator('.cal-pg-recap:not(.gone):not(.parked)')).toBeVisible();
  await expect(page.locator('.cal-pg:not(.gone):not(.parked) .cal-empty')).toHaveCount(0);
  await expect(page.locator('.cal [data-cal="share"].locked')).toHaveCount(0);
  await noPaywall(page);
  await noSales(page);
  expect(errors).toEqual([]);
});

test('Crossword is daily only; Imposter Untimed practice opens for everyone', async ({ page }) => {
  const errors = await boot(page, () => { window.__cwToday = '2026-12-09'; });
  await page.evaluate(() => goToView('games'));
  await page.locator('#cw-card').click();
  await expect(page.locator('#cw-modal')).toHaveClass(/open/);
  await expect(page.locator('#cw-archive')).toBeHidden();   // 1.0.2: daily only, for everyone
  expect(await page.evaluate(() => Crossword.Perks.archive())).toBe(false);
  await page.locator('#cw-close').click();
  await page.evaluate(() => openImposter());
  const pr = page.locator('#imx-modal [data-act="practice"]');
  await expect(pr).toHaveText('Untimed practice');
  await pr.click();
  await expect(page.locator('#imx-modal .imx-clock.off')).toHaveCount(1);
  await noPaywall(page);
  expect(errors).toEqual([]);
});

test('App icons: every icon selectable, no lock, no ∞ badge, also for 13-17', async ({ page }) => {
  const errors = await boot(page);
  await page.evaluate(() => AppIcons.open());
  await expect(page.locator('.aic.is-open')).toBeVisible();
  await expect(page.locator('.aic [data-aic]')).toHaveCount(12);
  await expect(page.locator('.aic .is-locked, .aic .aic-badge')).toHaveCount(0);
  await expect(page.locator('.aic-note')).not.toHaveText(SALES);
  await page.locator('.aic [data-aic="bauhaus"]').click();
  await noPaywall(page);
  await page.evaluate(() => AppIcons.close());
  expect(await page.evaluate(() => AppIcons.offered())).toBe(true);
  expect(errors).toEqual([]);
});
