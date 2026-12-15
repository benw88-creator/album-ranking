import { test, expect, start } from './fixtures.mjs';

test('levels and XP are gone: no level API, and a level in an award shows nothing (owner, 2026-12-11)', async ({ page }) => {
  await start(page);
  expect(await page.evaluate(() => [typeof Wallet.levelUp, typeof Wallet.levelInfo, 'level' in Wallet.get()])).toEqual(['undefined', 'undefined', false]);
  await page.evaluate(() => { Wallet._apply && Wallet._apply({ level: 9 }); });
  await page.waitForTimeout(1500);
  await expect(page.locator('.lvl-pop')).toHaveCount(0);
});

test('sound: only the five 1.01 sounds exist, legacy names are harmless no-ops, and Off means silent', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await start(page);
  await page.mouse.click(5, 5);   // a gesture, so the context can start
  expect(await page.evaluate(() => Sfx.names().sort())).toEqual(['discs', 'fire', 'like', 'mission', 'rate']);
  // removed in 1.01 (and earlier): must be harmless no-ops
  expect(await page.evaluate(() => ['correct', 'fail', 'celebrate', 'levelUp', 'tap', 'tick', 'release', 'success', 'open', 'discover', 'levelTick']
    .map(n => Sfx.play(n, { v: .8, n: 2 })))).toEqual(Array(11).fill(false));
  await page.evaluate(() => Sfx.setEnabled(false));
  expect(await page.evaluate(() => Sfx.enabled())).toBe(false);
  expect(await page.evaluate(() => Sfx.play('like'))).toBe(false);
  expect(errors).toEqual([]);
});

test('haptics never sound, and the audio session follows music', async ({ page }) => {
  await start(page);
  await page.mouse.click(5, 5);
  const r = await page.evaluate(() => {
    const played = [];
    const orig = Sfx.play; Sfx.play = function (n) { played.push(n); };
    ['select', 'tap', 'soft', 'press', 'good', 'warn', 'bad', 'big', 'nonsense'].forEach(k => buzz(k));
    Sfx.play = orig;
    const out = { played, m0: AudioMode.mode() };
    const a = new Audio();
    a.src = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=';
    a.play().catch(() => {});
    out.afterPrime = AudioMode.mode();
    a.src = '/test-preview.wav'; a.play().catch(() => {});
    out.afterMusic = AudioMode.mode();
    out.gated = AudioMode.gated();
    a.pause();
    return out;
  });
  expect(r.played).toEqual([]);
  expect(r.m0).toBe('ambient');
  expect(r.afterPrime).toBe('ambient');     // the silent unlock clip never takes the session
  expect(r.afterMusic).toBe('playback');
});

test('discovery: a prompt is a notice under the status bar; swipe or × retires it, timing out does not', async ({ page }) => {
  await start(page);
  await page.evaluate(() => { Discover.reset(); Discover.show('arcade'); });
  const card = page.locator('#vx-notices .nt-prompt');
  await expect(card).toBeVisible();
  const box = await card.boundingBox();
  expect(box.y).toBeLessThan(80);                        // under the status bar, not docked to an edge
  await expect(page.locator('.vx-tip')).toHaveCount(0);  // no edge tab any more
  await card.locator('.nt-x').click();
  await expect(card).toHaveCount(0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('crate_tips_v1')).d.arcade)).toBe('dismissed');
  // A swipe up retires it too.
  await page.evaluate(() => { Discover.reset(); Discover.show('arcade'); });
  await expect(card).toBeVisible();
  const b = await card.boundingBox(), x = b.x + 40, y = b.y + b.height / 2;
  await page.mouse.move(x, y); await page.mouse.down();
  for (let i = 1; i <= 6; i++) await page.mouse.move(x, y - i * 10);
  await page.mouse.up();
  await expect(card).toHaveCount(0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('crate_tips_v1')).d.arcade)).toBe('dismissed');
});
