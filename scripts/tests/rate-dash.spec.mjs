import { test, expect, start } from './fixtures.mjs';

// The UI2 Rate dashboard (1.01 final polish): one screen on a phone, rows fitted above the island,
// a search that comes and goes leaves the fit as it was, See all opens a sheet that Back closes.
// Forced into UI2 here so it runs in either suite.
test.use({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('vinall_ui2', '1');
    const q = {};
    for (let i = 0; i < 6; i++) q['q' + i] = { id: 'q' + i, name: 'Queued ' + i, artist: 'Someone', art: '/assets/icons/icon-512.png', savedAt: Date.now() - i };
    localStorage.setItem('crate_shortlist_v1', JSON.stringify(q));
  });
  await start(page, { seeded: true });
  await page.evaluate(() => goToView('rate'));
  await expect(page.locator('#rate-body .rx-rail .rx-tile')).toHaveCount(6);
  await page.waitForTimeout(1500); // the fit re-runs at 450 and 1300 ms
});

const visibleRows = page => page.evaluate(() => [...document.querySelectorAll('#rate-body .rx-card .rx-row')].filter(r => r.offsetParent).length);

test('rows fit above the island and the page does not scroll', async ({ page }) => {
  const m = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('#rate-body .rx-card .rx-row')].filter(r => r.offsetParent);
    const nav = document.querySelector('nav.modes').getBoundingClientRect().top;
    return { n: rows.length, last: rows.length ? rows[rows.length - 1].getBoundingClientRect().bottom : 0, nav,
      docH: document.documentElement.scrollHeight, vh: innerHeight };
  });
  expect(m.n).toBeGreaterThan(0);
  expect(m.last).toBeLessThanOrEqual(m.nav);
  expect(m.docH).toBeLessThanOrEqual(m.vh);
  await expect(page.locator('#view-rate .pg-head #search-seg')).toBeVisible();
  await expect(page.locator('#rate-body [data-seg-go="albums"]')).toHaveText('All 12');
});

test('a re-render while search results are open does not cut the card', async ({ page }) => {
  const before = await visibleRows(page);
  await page.evaluate(() => {
    const s = document.getElementById('suggestions');
    for (let i = 0; i < 10; i++) s.insertAdjacentHTML('beforeend', '<div class="suggestion" style="height:64px">r</div>');
    s.classList.add('open');
    RateTab.render(); window.dispatchEvent(new Event('resize'));
  });
  await page.waitForTimeout(1500);
  await page.evaluate(() => { const s = document.getElementById('suggestions'); s.innerHTML = ''; s.classList.remove('open'); });
  await page.waitForTimeout(300);
  expect(await visibleRows(page)).toBe(before);
});

test('See all lists the whole queue in a sheet that Back closes', async ({ page }) => {
  await page.locator('#rate-body [data-rx-all="queue"]').click();
  await expect(page.locator('#rx-all.open .rx-row')).toHaveCount(6);
  await page.goBack();
  await expect(page.locator('#rx-all')).not.toHaveClass(/(^|\s)open(\s|$)/);
  expect(await page.evaluate(() => window.currentMode)).toBe('rate');
});
