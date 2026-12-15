import { test, expect, start } from './fixtures.mjs';
test('soak: 90 swipes with light, bursts and pause', async ({ page, browserName }) => {
  test.setTimeout(300000);
  const warn = []; page.on('console', m => { if (/webgl|context/i.test(m.text())) warn.push(m.text()); });
  const errs = []; page.on('pageerror', e => errs.push(e.message));
  await start(page, { seeded: true });
  await page.evaluate(() => goToView('foryou'));
  await expect.poll(() => page.evaluate(() => document.querySelectorAll('#fy-feed .fy-card:not(.fy-skel)').length), { timeout: 15000 }).toBeGreaterThan(3);
  let maxE = 0, maxC = 0; const heap = [];
  for (let k = 0; k < 90; k++) {
    const dir = (k % 15) < 11 ? 1 : -1;
    const r = await page.evaluate(dir => {
      const f = document.getElementById('fy-feed'), n = f.querySelectorAll('.fy-card:not(.fy-skel)').length;
      let at = Math.round(f.scrollTop / f.clientHeight) + dir; at = Math.max(0, Math.min(n - 1, at));
      f.scrollTop = at * f.clientHeight; f.dispatchEvent(new Event('scroll')); f.dispatchEvent(new Event('scrollend'));
      const c = f.querySelector('.fy-card[data-i="' + at + '"]');
      if (c) { c.classList.add('is-loading'); FyFx.wake(c); }
      return { at, n };
    }, dir);
    await page.waitForTimeout(260);
    if (k % 7 === 3) await page.evaluate(at => { const c = document.querySelector('#fy-feed .fy-card[data-i="' + at + '"]'); if (c) { c.classList.add('fy-commit'); FyFx.burst(c); } }, r.at);
    if (k % 11 === 5) await page.evaluate(() => document.querySelectorAll('#fy-feed .fy-card.is-loading').forEach(c => c.classList.remove('is-loading')));
    const s = await page.evaluate(() => ({ e: FyFx._engines.length, c: document.querySelectorAll('.fyx-cv').length, h: performance.memory ? performance.memory.usedJSHeapSize : 0 }));
    maxE = Math.max(maxE, s.e); maxC = Math.max(maxC, s.c); if (k % 15 === 0) heap.push(Math.round(s.h / 1e6));
  }
  await page.evaluate(() => goToView('home')); await page.waitForTimeout(500);
  const end = await page.evaluate(() => ({ e: FyFx._engines.length, c: document.querySelectorAll('.fyx-cv').length, n: document.querySelectorAll('#fy-feed .fy-card').length }));
  console.log(browserName, JSON.stringify({ maxE, maxC, heapMB: heap, end, warn: warn.slice(0, 5), errs }));
  expect(maxE).toBeLessThanOrEqual(2); expect(maxC).toBeLessThanOrEqual(2); expect(end.e + end.c).toBe(0); expect(warn).toEqual([]); expect(errs).toEqual([]);
});
