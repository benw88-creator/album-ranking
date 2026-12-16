import { test, expect, start } from './fixtures.mjs';

/* 1.0.2 build 10 (2026-12-16, owner): Community is gone from the classic web
   layout too (the UI2 drawer went in final fixes 3). No Discover segment, no
   "See community ratings" on the For You end card, and any request for the
   page (old link, saved history, code) lands on For You. */

for (const ui of ['classic', 'ui2']) {
  test(`${ui}: no Community segment, and a request for it lands on For You`, async ({ page }) => {
    await page.addInitScript(v => localStorage.setItem('vinall_ui2', v), ui === 'ui2' ? '1' : '0');
    await start(page, { seeded: true });
    await page.evaluate(() => goToView('foryou'));
    await page.waitForTimeout(300);
    await expect(page.locator('[data-seg-go="crate"]')).toHaveCount(0);
    await expect(page.locator('#fy-end-crate')).toHaveCount(0);
    await page.evaluate(() => goToView('crate'));
    expect(await page.evaluate(() => window.currentMode)).toBe('foryou');
    await expect(page.locator('#view-crate')).toBeHidden();
    if (ui === 'classic') {
      // The other Discover segments are still there.
      for (const m of ['foryou', 'choice', 'people']) await expect(page.locator(`.seg[data-seg="discover"] [data-seg-go="${m}"]`).first()).toBeAttached();
    }
  });
}
