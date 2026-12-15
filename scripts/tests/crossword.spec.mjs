// Music Crossword (1.02): typing and navigation, progress kept across a reload,
// the clock only while open, help marks the solve, completion records, the day
// rolls over, the list wraps, the Unlimited archive stays hidden, Back, 375px.
import { test, expect, start, settled, infLive } from './fixtures.mjs';

async function boot(page, day = '2026-12-09') {
  await page.addInitScript(d => { window.__cwToday = d; }, day);
  await start(page);
  await page.waitForFunction(() => window.Crossword);
}
async function openCw(page) {
  await page.evaluate(() => goToView('games'));
  await page.locator('#cw-card').click();
  await expect(page.locator('#cw-grid .cw-cell').first()).toBeVisible();
}
const T = page => page.evaluate(() => { const t = Crossword._test(); return { no: t.st.no, day: t.st.day, done: t.st.done, as: t.st.as, t: t.st.t, dir: t.st.dir,
  cur: [t.st.cur.r, t.st.cur.c], fill: t.st.cells.map(x => x.v || '.').join(''), sol: t.st.cells.map(x => x.ch).join('') }; });
const word = page => page.evaluate(() => { const t = Crossword._test(), st = t.st; const e = st.entries[st.cur[st.dir]]; return { a: e.a, d: e.d, n: e.cells.length }; });

test('today’s grid: typing fills the word and moves on, arrows and Tab navigate, a reload keeps everything', async ({ page }) => {
  await boot(page);
  await openCw(page);
  let s = await T(page);
  expect(s.no).toBe(9);                          // 2026-12-01 is No. 1
  const w = await word(page);
  for (const ch of w.a) await page.keyboard.press(ch);
  s = await T(page);
  expect(s.fill.replace(/\./g, '').length).toBe(w.n);
  const w2 = await word(page);
  expect(w2.a).not.toBe(w.a);                    // moved to the next clue with room
  await page.keyboard.press('Tab');
  const w3 = await word(page);
  expect(w3.a).not.toBe(w2.a);
  await page.keyboard.press('Shift+Tab');
  expect((await word(page)).a).toBe(w2.a);
  // Backspace clears; the cell before is cleared when this one is empty.
  await page.keyboard.press('X');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  // Clock runs while open.
  await page.waitForTimeout(2200);
  await page.evaluate(() => Crossword._test().clockSync());
  const before = await T(page);
  expect(before.t).toBeGreaterThan(1500);
  await page.reload();
  await page.waitForFunction(() => window.Crossword);
  await openCw(page);
  const after = await T(page);
  expect(after.fill).toBe(before.fill);
  expect(after.t).toBeGreaterThanOrEqual(before.t - 50);
  expect(after.cur).toEqual(before.cur);
});

test('the clock stops while the sheet is closed; Back closes it', async ({ page }) => {
  await boot(page);
  await openCw(page);
  await page.waitForTimeout(1200);
  await page.evaluate(() => history.back());
  await expect(page.locator('#cw-modal')).not.toHaveClass(/open/);
  const t1 = await page.evaluate(() => Crossword._test().st.t);
  await page.waitForTimeout(1500);
  const t2 = await page.evaluate(() => Crossword._test().st.t);
  expect(t2 - t1).toBeLessThan(50);
});

test('Check marks wrong squares and the solve as helped; a wrong full grid is refused; the right one is recorded', async ({ page }) => {
  await boot(page);
  await openCw(page);
  // Fill every square right except one, which is wrong.
  await page.evaluate(() => { const st = Crossword._test().st; st.cells.forEach(x => { x.v = x.ch; }); st.cells[0].v = ''; });
  await page.locator('#cw-grid .cw-cell').first().click();
  const sol0 = (await T(page)).sol[0];
  const wrong = sol0 === 'Z' ? 'Y' : 'Z';
  await page.keyboard.press(wrong);
  await expect(page.locator('#cw-toast')).toHaveText(/Not quite/);
  expect((await T(page)).done).toBe(false);
  await page.locator('#cw-check').click();
  await expect(page.locator('#cw-grid .cw-cell.cw-bad')).toHaveCount(1);
  expect((await T(page)).as).toBe(true);
  await page.locator('#cw-grid .cw-cell').first().click();
  await page.keyboard.press('Backspace');
  await page.keyboard.press(sol0);
  await expect(page.locator('#cw-result')).toBeVisible();
  const rec = await page.evaluate(() => Crossword._test().store().days['2026-12-09']);
  expect(rec.no).toBe(9); expect(rec.as).toBe(true);
  await expect(page.locator('#cw-result')).toContainText('Solved with help');
  // Helped solves do not count for the streak or the best.
  expect(await page.evaluate(() => [Crossword._test().streak(), Crossword._test().bestTime()])).toEqual([0, 0]);
  expect(await page.evaluate(() => gameLog().plays.crossword)).toBe(1);
  await expect(page.locator('#cw-card-status')).toHaveText(/Solved/);
});

test('an unaided solve sets the best and the streak; tomorrow is a new grid; the list wraps after the last puzzle', async ({ page }) => {
  await page.addInitScript(() => { if (!localStorage.getItem('crate_crossword_v1')) localStorage.setItem('crate_crossword_v1', JSON.stringify({ days: { '2026-12-08': { no: 8, t: 90000, as: false, at: 1 } } })); });
  await boot(page);
  await openCw(page);
  await page.evaluate(() => { const st = Crossword._test().st; st.cells.forEach(x => { x.v = x.ch; }); st.cells[0].v = ''; });
  await page.locator('#cw-grid .cw-cell').first().click();
  await page.keyboard.press((await T(page)).sol[0]);
  await expect(page.locator('#cw-result')).toBeVisible();
  expect(await page.evaluate(() => Crossword._test().streak())).toBe(2);
  await expect(page.locator('#cw-result')).toContainText('2');
  // Reopening shows it solved, not a fresh grid.
  await page.locator('#cw-close').click();
  await openCw(page);
  expect((await T(page)).done).toBe(true);
  // Next day.
  await page.locator('#cw-close').click();
  await page.evaluate(() => { window.__cwToday = '2026-12-10'; });
  await openCw(page);
  let s = await T(page);
  expect([s.no, s.done, s.fill.replace(/\./g, '')]).toEqual([10, false, '']);
  // Past the end of the list: puzzle numbers keep counting, grids start again.
  const len = await page.evaluate(() => Crossword._test().load().then(d => d.puzzles.length));
  const p = await page.evaluate(n => { const t = Crossword._test(); const a = t.forDay('2026-12-01'), b = t.forDay(new Date(Date.UTC(2026, 11, 1 + n)).toISOString().slice(0, 10)); return [a.no, b.no, a.p === b.p]; }, len);
  expect(p).toEqual([1, len + 1, true]);
  // A clock set before the first day gets No. 1.
  expect(await page.evaluate(() => Crossword._test().forDay('2025-01-01').no)).toBe(1);
});

test('Daily only: no archive, with or without the Unlimited entitlement', async ({ page }) => {
  await infLive(page);   // the dormant ∞ tier
  await boot(page);
  await openCw(page);
  await expect(page.locator('#cw-archive')).toBeHidden();
  expect(await page.evaluate(() => Crossword.Perks.archive())).toBe(false);
  await page.evaluate(() => { window.Entitlements = { has: k => k === 'unlimited' }; });
  await page.locator('#cw-close').click();
  await openCw(page);
  await expect(page.locator('#cw-archive')).toBeHidden();
  expect(await page.evaluate(() => Crossword.Perks.archive())).toBe(false);
});

test('375 x 667: the grid, clue bar and keys fit with no sideways spill', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await boot(page);
  await openCw(page);
  await settled(page);
  const r = await page.evaluate(() => {
    const out = [...document.querySelectorAll('#cw-modal *')].filter(e => { const b = e.getBoundingClientRect(); return b.width && (b.right > innerWidth + 1 || b.left < -1); }).map(e => e.id || e.className);
    const keys = document.getElementById('cw-keys').getBoundingClientRect(), grid = document.getElementById('cw-grid').getBoundingClientRect(), clue = document.getElementById('cw-clue').getBoundingClientRect();
    return { out, keysBottom: keys.bottom, h: innerHeight, gridBottom: grid.bottom, clueTop: clue.top };
  });
  expect(r.out).toEqual([]);
  expect(r.keysBottom).toBeLessThanOrEqual(r.h);
  expect(r.gridBottom).toBeLessThanOrEqual(r.clueTop);
  await page.screenshot({ path: 'test-results/crossword-375.png' });
});
