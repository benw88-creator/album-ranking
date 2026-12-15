import { test, expect, start } from './fixtures.mjs';

// STRESS (1.0.2 functional QA, 2026-12-14): heavy realistic use in one session. Uncaught errors, listeners on
// window/document and DOM size must not keep growing with repetition; the app must still answer at the end.
function track(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR|favicon|status of 4\d\d|status of 5\d\d/i.test(m.text())) errors.push('console: ' + m.text().slice(0, 200)); });
  return errors;
}
const probe = (page) => page.evaluate(() => ({ nodes: document.getElementsByTagName('*').length, listeners: window.__lc || 0, view: document.body.dataset.mode || (document.querySelector('.view.active') || {}).id || '' }));

test('stress: tabs, albums, ratings, Arcade, background, offline', async ({ page, context }) => {
  test.setTimeout(240000);
  const errors = track(page);
  await page.addInitScript(() => {
    window.__lc = 0;
    for (const t of [window, document]) { const add = t.addEventListener; t.addEventListener = function () { window.__lc++; return add.apply(this, arguments); };
      const rm = t.removeEventListener; t.removeEventListener = function () { window.__lc--; return rm.apply(this, arguments); }; }
  });
  await start(page, { seeded: true });
  const views = ['home', 'discover', 'rate', 'games', 'profile', 'albums'];
  // Paced at 130 ms a switch: WebKit refuses a 101st history.pushState inside 10 s, which no person reaches.
  const cycle = async (n) => { for (let i = 0; i < n; i++) { await page.evaluate((v) => goToView(v), views[i % views.length]); await page.waitForTimeout(130); } };
  await cycle(12); await page.waitForTimeout(800);
  const a = await probe(page);
  await cycle(120); await page.waitForTimeout(800);
  const b = await probe(page);
  console.log('tabs x120: nodes', a.nodes, '->', b.nodes, '| window/document listeners', a.listeners, '->', b.listeners);
  expect(b.listeners - a.listeners).toBeLessThan(10);
  expect(b.nodes).toBeLessThan(a.nodes * 1.3);

  // Albums opened and left twenty times (the real card tap and back).
  await page.evaluate(() => goToView('albums'));
  const c0 = await probe(page);
  let c05 = null;
  for (let i = 0; i < 20; i++) {
    if (i === 10) c05 = await probe(page);
    await page.locator('#albums-grid .card').nth(i % 6).click();
    await expect(page.locator('#view-album-detail')).toBeVisible();
    if (i % 2) await page.goBack(); else await page.locator('#view-album-detail [aria-label="Back"]:visible, #view-album-detail .back-btn:visible').first().click();
    await page.waitForTimeout(400);
    const m = await page.evaluate(() => ({ mode: currentMode, idx: history.state && history.state.idx, view: history.state && history.state.view }));
    if (m.mode !== 'albums') console.log('BACK WENT TO', i, JSON.stringify(m));
    await expect(page.locator('#albums-grid')).toBeVisible();
  }
  await page.waitForTimeout(600);
  const c1 = await probe(page);
  expect(c1.nodes - c05.nodes).toBeLessThan(150);
  console.log('albums x20: nodes', c0.nodes, '-> after 10', c05.nodes, '-> after 20', c1.nodes, '| listeners', c0.listeners, '->', c1.listeners);
  expect(c1.listeners - c0.listeners).toBeLessThan(10);

  // Background / foreground ten times; offline and back.
  for (let i = 0; i < 10; i++) await page.evaluate((h) => { Object.defineProperty(document, 'visibilityState', { value: h ? 'hidden' : 'visible', configurable: true });
    Object.defineProperty(document, 'hidden', { value: h, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event(h ? 'pagehide' : 'pageshow')); }, i % 2 === 0);
  await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true }); Object.defineProperty(document, 'hidden', { value: false, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  await context.setOffline(true); await cycle(6); await page.waitForTimeout(500); await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));

  // Arcade: each game card opened and closed three times.
  await page.evaluate(() => goToView('games'));
  const cards = await page.locator('#games-grid .game-card:visible').count();
  const d0 = await probe(page);
  let d05 = null;
  for (let r = 0; r < 3; r++) for (let i = 0; i < cards; i++) {
    if (r === 1 && i === 0) d05 = await probe(page);
    await page.locator('#games-grid .game-card:visible').nth(i).click();
    await page.waitForTimeout(250);
    await page.keyboard.press('Escape');
    await page.evaluate(() => { document.querySelectorAll('.modal.open').forEach((m) => m.classList.remove('open')); if (typeof goToView === 'function') goToView('games'); });
  }
  await page.waitForTimeout(600);
  const d1 = await probe(page);
  console.log('arcade', cards, 'cards x3: nodes', d0.nodes, '-> after round 1', d05.nodes, '-> after round 3', d1.nodes, '| listeners', d0.listeners, '->', d1.listeners);
  expect(d1.nodes - d05.nodes).toBeLessThan(150);   // sheets are built once, not per visit
  expect(d1.listeners - d0.listeners).toBeLessThan(10);

  // Still answers: Rate search works after all of it.
  await page.evaluate(() => goToView('rate'));
  await page.locator('#search-input').fill('record');
  await expect(page.locator('#suggestions.open .suggestion').first()).toBeVisible({ timeout: 8000 });
  console.log('errors', JSON.stringify(errors));
  expect(errors).toEqual([]);
});
