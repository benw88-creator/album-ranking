// 1.01 Ratings artwork sizes (XS S M L = 5/4/3/2 across on a phone, S by default, one stored
// key carried by the sync) and the UI2 Arcade landing (one still screen, nothing under the nav,
// a way back to Home). Runs in both UIs; the Arcade checks need UI2.
import { test, expect, start, settled } from './fixtures.mjs';

const seed = (n) => {
  const r = {};
  for (let i = 0; i < n; i++) r['a' + i] = { id: 'a' + i, name: 'The Miseducation of a Very Long Album Title ' + i, artist: 'An Artist With A Long Name', genre: 'Neo soul', art: '/assets/icons/icon-512.png', score: 90 - i, ratedAt: Date.now() - i };
  return r;
};
async function crate(page, n, pre) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(([albums, pre]) => {
    localStorage.setItem('crate_albums_v1', JSON.stringify(albums));
    if (pre) for (const [k, v] of Object.entries(pre)) localStorage.setItem(k, v);
  }, [seed(n), pre || null]);
  await start(page);
  await page.evaluate(() => setMode('albums'));
  await page.locator('#albums-grid .card').first().waitFor();
}
const cols = page => page.evaluate(() => getComputedStyle(document.getElementById('albums-grid')).gridTemplateColumns.split(' ').length);

test('Ratings: S (four across) by default, four sizes, the choice is kept', async ({ page }) => {
  await crate(page, 24);
  expect(await page.evaluate(() => document.getElementById('albums-grid').dataset.size)).toBe('s');
  expect(await cols(page)).toBe(4);
  const size = page.locator('#albums-size');
  await expect(size.locator('button')).toHaveText(['XS', 'S', 'M', 'L']);
  await expect(size).toBeVisible();
  for (const [k, n] of [['xs', 5], ['s', 4], ['m', 3], ['l', 2]]) {
    await size.locator(`[data-size="${k}"]`).click();
    expect(await cols(page)).toBe(n);
    await expect(size.locator(`[data-size="${k}"]`)).toHaveAttribute('aria-pressed', 'true');
  }
  expect(await page.evaluate(() => localStorage.getItem('crate_album_size_v2'))).toBe('"l"');
  await page.reload();
  await page.evaluate(() => setMode('albums'));
  await page.locator('#albums-grid .card').first().waitFor();
  expect(await cols(page)).toBe(2);
});

test('Ratings: an old stored size maps to the nearest new one (m was two across, now L)', async ({ page }) => {
  await crate(page, 8, { crate_album_size: 'm' });
  expect(await page.evaluate(() => document.getElementById('albums-grid').dataset.size)).toBe('l');
});

test('Ratings: Standard shows artwork, name and artist only; text never spills at any size', async ({ page }) => {
  await crate(page, 12);
  await expect(page.locator('#albums-grid .card-artist').first()).toHaveText('An Artist With A Long Name');
  await expect(page.locator('#albums-grid')).not.toContainText('Neo soul');
  for (const k of ['xs', 's', 'm', 'l']) {
    await page.locator(`#albums-size [data-size="${k}"]`).click();
    const bad = await page.evaluate(() => [...document.querySelectorAll('#albums-grid .card')].slice(0, 6).flatMap(c => {
      const card = c.getBoundingClientRect();
      return [...c.querySelectorAll('.card-name, .card-artist')].filter(t => { const r = t.getBoundingClientRect(); return r.right > card.right + 1 || r.left < card.left - 1 || t.scrollHeight > t.clientHeight + 2; }).map(t => t.className);
    }));
    expect(bad, 'size ' + k).toEqual([]);
  }
});

test('Ratings: changing size keeps the record at the top of the screen where it was', async ({ page }) => {
  await crate(page, 120);
  await page.evaluate(() => scrollTo({ top: 1800, behavior: 'instant' }));
  // the first record below the controls (they stick to the top in the classic UI), as the page picks it
  const pick = () => page.evaluate(() => { const h = Math.max(document.querySelector('#view-albums .controls-row').getBoundingClientRect().bottom, 0) + 8;
    const c = [...document.querySelectorAll('#albums-grid .card')].find(c => c.getBoundingClientRect().bottom > h); return [c.dataset.id, c.getBoundingClientRect().top]; });
  for (const k of ['l', 'xs', 'm', 's']) {
    const [id, t0] = await pick();
    // a direct click: Playwright's own click scrolls the control into view first
    await page.evaluate(z => document.querySelector(`#albums-size [data-size="${z}"]`).click(), k);
    const t1 = await page.evaluate(i => document.querySelector(`#albums-grid [data-id="${i}"]`).getBoundingClientRect().top, id);
    expect(Math.abs(t1 - t0), 'size ' + k).toBeLessThanOrEqual(2);
  }
});

for (const [w, h] of [[375, 667], [390, 844], [440, 956]]) {
  test(`Arcade (UI2): every game readable at ${w}x${h}, none left under the nav`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.addInitScript(() => localStorage.setItem('vinall_ui2', '1'));
    await start(page);
    await page.evaluate(() => goToView('games'));
    await settled(page);
    const r = await page.evaluate(() => {
      const se = document.scrollingElement, nav = document.querySelector('nav.modes').getBoundingClientRect();
      const cards = [...document.querySelectorAll('#games-grid > .game-card')].filter(c => c.offsetParent !== null);
      return { over: se.scrollHeight - se.clientHeight, n: cards.length, ids: cards.map(c => c.id),
        below: cards.filter(c => c.getBoundingClientRect().bottom > nav.top - 4).map(c => c.id),
        clipped: cards.flatMap(c => [...c.querySelectorAll(':scope > h3, :scope > .ax-tag, :scope > .gc-best')].filter(t => t.offsetParent && t.getBoundingClientRect().bottom > c.getBoundingClientRect().bottom)).length };
    });
    expect(r.ids).not.toContain('charades-card');
    expect(r.n).toBe(10);   // 1.0.2: Daily Drop and Music Millionaire removed; + Imposter, Time Machine, Music Crossword, Song Rush (Chain Reaction retired)
    expect(r.clipped).toBe(0);
    // Thirteen games (1.0.2): the board keeps a readable bubble height and the page
    // scrolls just far enough that the last row comes clear of the nav.
    const end = await page.evaluate(() => { scrollTo({ top: 1e5, behavior: 'instant' }); const nav = document.querySelector('nav.modes').getBoundingClientRect();
      return [...document.querySelectorAll('#games-grid > .game-card')].filter(c => c.offsetParent !== null && c.getBoundingClientRect().bottom > nav.top - 4).map(c => c.id); });
    expect(end).toEqual([]);
  });
}

test('Arcade (UI2): the back circle goes Home', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('vinall_ui2', '1'));
  await start(page);
  await page.evaluate(() => goToView('games'));
  const back = page.locator('#view-games [data-u2-back]');
  await expect(back).toBeVisible();
  await expect(back).toHaveAttribute('aria-label', 'Back');
  await back.click();
  await expect(page.locator('#view-home')).toBeVisible();
});
