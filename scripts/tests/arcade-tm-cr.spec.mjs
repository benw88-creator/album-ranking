import { test, expect } from './fixtures.mjs';

// Time Machine + Chain Reaction (1.0.2): open from the Arcade, one right move,
// one wrong move ends the run, the fair-tie rule, the chain validator, and a
// clean console at phone width.

function watch(page) {
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => {
    if (m.type() !== 'error') return;
    const t = m.text();
    if (/Failed to load resource|net::ERR|favicon/i.test(t)) return;
    errors.push('console: ' + t);
  });
  return errors;
}
async function boot(page) {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.addInitScript(() => { window.__vinallTest = true; try { localStorage.setItem('vinall_ui2', '1'); } catch (e) {} });
  await page.goto('/?x=1');
  await page.waitForFunction(() => typeof window.goToView === 'function' && window.TimeMachine);
  await page.evaluate(() => goToView('games'));
}

test('both cards sit in the Arcade and open their games', async ({ page }) => {
  const errors = watch(page);
  await boot(page);
  await expect(page.locator('#chain-card')).toHaveCount(0); // Chain Reaction retired (CHAIN_RETIRED)
  for (const [card, sheet] of [['#timemachine-card', '#timemachine']]) {
    const c = page.locator(card);
    await expect(c).toBeVisible();
    const box = await c.boundingBox();
    expect(box.width).toBeGreaterThan(100); expect(box.height).toBeGreaterThan(60);
    await c.click();
    await expect(page.locator(sheet + '.open')).toBeVisible();
    await expect(page.locator(sheet + ' [data-tm="daily"], ' + sheet + ' [data-cr="daily"]')).toBeVisible();
    await page.locator(sheet + ' .tm-x, ' + sheet + ' .cr-x').click();
    await expect(page.locator(sheet + '.open')).toHaveCount(0);
  }
  // the board still fits the screen (no page scroll at 375 x 812)
  const over = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  expect(over).toBe(false);
  expect(errors).toEqual([]);
});

test('Time Machine: a right placement grows the line, a wrong one ends the run', async ({ page }) => {
  const errors = watch(page);
  await boot(page);
  await page.locator('#timemachine-card').click();
  await page.locator('[data-tm="endless"]').click();
  await expect(page.locator('#tm-card')).toBeVisible();
  // right: tap the correct gap twice (arm, confirm)
  for (let n = 0; n < 3; n++) {
    const s = await page.evaluate(() => TimeMachine._test.rightSlot());
    const btn = page.locator('.tm-slot[data-slot="' + s + '"] button');
    await btn.click(); await btn.click();
    await expect(page.locator('#tm-placed')).toHaveText(String(n + 1));
    await expect(page.locator('#tm-card')).toBeVisible();
  }
  expect(await page.locator('.tm-row').count()).toBe(4);
  expect(+(await page.locator('#tm-score').textContent()).replace(/\D/g, '')).toBeGreaterThan(0);
  // wrong: a slot whose window cannot hold the record
  const wrong = await page.evaluate(() => {
    const S = TimeMachine._test.state(), R = TimeMachine._test.records(), y = R[S.cur].y;
    for (let s = 0; s <= S.line.length; s++) if (!TimeMachine._test.fits(s, y)) return s;
    return -1;
  });
  if (wrong >= 0) {
    const btn = page.locator('.tm-slot[data-slot="' + wrong + '"] button');
    await btn.click(); await btn.click();
    await expect(page.locator('.tm-row.tm-wrong')).toHaveCount(1);
    await expect(page.locator('.tm-end')).toBeVisible({ timeout: 4000 });
    await expect(page.locator('.tm-end')).toContainText('3 records in order');
  }
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('vinall_timemachine_v1')).best)).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test('Time Machine: same year is right on either side', async ({ page }) => {
  await boot(page);
  await page.locator('#timemachine-card').click();
  await page.locator('[data-tm="endless"]').click();
  await expect(page.locator('#tm-card')).toBeVisible();
  const r = await page.evaluate(() => {
    const S = TimeMachine._test.state(), R = TimeMachine._test.records(), y = R[S.line[0]].y;
    return { before: TimeMachine._test.fits(0, y), after: TimeMachine._test.fits(1, y), older: TimeMachine._test.fits(1, y - 1), newer: TimeMachine._test.fits(0, y + 1) };
  });
  expect(r).toEqual({ before: true, after: true, older: false, newer: false });
});

test('Time Machine: drag and drop places the record', async ({ page }) => {
  await boot(page);
  await page.locator('#timemachine-card').click();
  await page.locator('[data-tm="endless"]').click();
  const card = page.locator('#tm-card');
  await expect(card).toBeVisible();
  const s = await page.evaluate(() => TimeMachine._test.rightSlot());
  const from = await card.boundingBox();
  const row = await page.locator('.tm-row').first().boundingBox();
  const y = s === 0 ? row.y + 4 : row.y + row.height - 4;
  await page.mouse.move(from.x + 40, from.y + 40);
  await page.mouse.down();
  for (let k = 1; k <= 12; k++) await page.mouse.move(from.x + 40, from.y + 40 + (y - from.y - 40) * k / 12);
  await page.waitForTimeout(80);
  await page.mouse.up();
  await expect(page.locator('#tm-placed')).toHaveText('1');
});

test('Time Machine: dragging down past open gaps lands where the finger stops', async ({ page }) => {
  await boot(page);
  await page.locator('#timemachine-card').click();
  await page.locator('[data-tm="endless"]').click();
  for (let n = 0; n < 3; n++) {
    const s = await page.evaluate(() => TimeMachine._test.rightSlot());
    const btn = page.locator('.tm-slot[data-slot="' + s + '"] button');
    await btn.click(); await btn.click();
    await expect(page.locator('#tm-placed')).toHaveText(String(n + 1));
  }
  for (let n = 0; n < 4; n++) {
    await page.waitForTimeout(450);
    const s = await page.evaluate(() => TimeMachine._test.rightSlot());
    // the target gap in view, as a player would have it (holding the edge auto-scrolls)
    await page.evaluate(k => { const sc = document.getElementById('tm-scroll'), g = sc.querySelector('.tm-slot[data-slot="' + k + '"]'); sc.scrollTop = Math.max(0, g.offsetTop - sc.clientHeight / 2); }, s);
    await page.waitForTimeout(60);
    const rows = await page.locator('.tm-row').evaluateAll(r => r.map(x => { const b = x.getBoundingClientRect(); return [b.top, b.height]; }));
    // the point between the two rows around the gap, in the collapsed line
    const y = s === 0 ? rows[0][0] + 6 : s >= rows.length ? rows[rows.length - 1][0] + rows[rows.length - 1][1] + 8 : rows[s][0] - 4;
    const from = await page.locator('#tm-card').boundingBox();
    await page.mouse.move(from.x + 40, from.y + 40);
    await page.mouse.down();
    for (let k = 1; k <= 16; k++) { await page.mouse.move(from.x + 40, from.y + 40 + (y - from.y - 40) * k / 16); await page.waitForTimeout(16); }
    await page.waitForTimeout(260);
    const over = await page.evaluate(() => document.querySelector('.tm-slot.tm-over')?.dataset.slot);
    expect(+over, 'drag ' + n + ' aimed at gap ' + s).toBe(s);
    await page.mouse.up();
    await expect(page.locator('#tm-placed')).toHaveText(String(4 + n));
  }
});

// Chain Reaction is retired from the active Arcade (CHAIN_RETIRED, 2026-12-10): chain.js is not
// loaded, so its two tests are kept for the day it returns and skipped until then.
test.skip('Chain Reaction: a real link is accepted, a made-up one is refused, the target finishes', async ({ page }) => {
  const errors = watch(page);
  await boot(page);
  await page.locator('#chain-card').click();
  await page.locator('[data-cr="practice"][data-l="easy"]').click();
  await expect(page.locator('#cr-in')).toBeVisible();
  const p = await page.evaluate(() => { const S = ChainReaction._test.state(); return { par: S.par }; });
  expect(p.par).toBe(2);
  // a wrong guess: someone with no credited track with the start
  const wrong = await page.evaluate(() => {
    const names = ChainReaction._test.search('a').concat(ChainReaction._test.search('e'), ChainReaction._test.search('o'));
    const start = document.querySelector('.cr-node b').textContent;
    return names.find(n => !ChainReaction._test.edge(start, n) && ChainReaction._test.dist(n, start) > 1);
  });
  await page.fill('#cr-in', wrong);
  await page.locator('.cr-opt').first().click();
  await expect(page.locator('.cr-strikes i.on')).toHaveCount(1);
  await expect(page.locator('#cr-msg')).toContainText('on record');
  const solNames = await page.evaluate(() => [...document.querySelectorAll('.cr-node b')].map(b => b.textContent).concat([document.querySelector('.cr-goalbox b').textContent]));
  // the hint names the next artist on a verified shortest chain
  await page.locator('[data-cr="hint"]').click();
  await expect(page.locator('#cr-msg')).toContainText('Try ');
  await page.locator('.cr-opt').first().click();
  await expect(page.locator('.cr-node')).toHaveCount(2);
  await expect(page.locator('.cr-via').first()).toBeVisible();
  await expect(page.locator('#cr-left')).toContainText('One link away');
  await page.fill('#cr-in', solNames[solNames.length - 1]);
  await page.locator('.cr-opt').first().click();
  await expect(page.locator('.cr-end')).toBeVisible({ timeout: 4000 });
  await expect(page.locator('.cr-end')).toContainText('Chain complete');
  const st = await page.evaluate(() => JSON.parse(localStorage.getItem('vinall_chain_v1')));
  expect(st.solved).toBe(1);
  expect(st.best.easy).toBe(1000 - 100 - 200);
  expect(errors).toEqual([]);
});

test.skip('Chain Reaction: search folds accents and symbols', async ({ page }) => {
  await boot(page);
  await page.locator('#chain-card').click();
  await page.locator('[data-cr="practice"][data-l="medium"]').click();
  await expect(page.locator('#cr-in')).toBeVisible();
  const r = await page.evaluate(() => ({ b: ChainReaction._test.search('beyonce'), t: ChainReaction._test.search('tiesto'), a: ChainReaction._test.search('asap'), ty: ChainReaction._test.search('ty dolla sign') }));
  expect(r.b[0]).toBe('Beyoncé'); expect(r.t[0]).toBe('Tiësto'); expect(r.a[0]).toBe('A$AP Rocky'); expect(r.ty[0]).toBe('Ty Dolla $ign');
});
