import { test, expect, start } from './fixtures.mjs';

// ARTWORK ON RETURN (1.0.2 functional QA, 2026-12-14). Every sleeve has its own url and arrives 400 ms late.
// Leaving Ratings and coming back must not re-request sleeves or paint them blank; search rows that stay
// between keystrokes keep their image element.
async function seed(page, n = 60) {
  const hits = {};
  await page.route(/\/art\/\d+\.png/, async (r) => {
    const k = new URL(r.request().url()).pathname; hits[k] = (hits[k] || 0) + 1;
    await new Promise((ok) => setTimeout(ok, 400));
    r.fulfill({ path: new URL('../../assets/icons/icon-192.png', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1'), contentType: 'image/png' }).catch(() => {});
  });
  await page.addInitScript((n) => {
    const recs = {};
    for (let i = 0; i < n; i++) recs['r' + i] = { id: 'r' + i, name: 'Record ' + i, artist: 'Artist ' + (i % 9), artistId: '', art: location.origin + '/art/' + i + '.png', score: 50 + (i % 50), ratedAt: Date.now() - i * 60000 };
    localStorage.setItem('crate_albums_v1', JSON.stringify(recs));
  }, n);
  await start(page);
  return hits;
}
const blankOnScreen = (page, sel) => page.evaluate((sel) => new Promise((res) => requestAnimationFrame(() => {
  const ims = [...document.querySelectorAll(sel + ' img')].filter((i) => { const b = i.getBoundingClientRect(); return b.width > 20 && b.bottom > 0 && b.top < innerHeight && /\/art\//.test(i.src); });
  res({ shown: ims.length, blank: ims.filter((i) => !(i.complete && i.naturalWidth)).length });
})), sel);

test('Ratings: coming back paints the same sleeves at once, with no new downloads', async ({ page }) => {
  const hits = await seed(page, +process.env.N || 60);
  await page.evaluate(() => goToView('albums'));
  await page.waitForTimeout(2500);
  const first = await blankOnScreen(page, '#view-albums');
  const n0 = Object.values(hits).reduce((a, b) => a + b, 0);
  for (const v of ['home', 'albums', 'rate', 'albums', 'profile', 'albums']) { await page.evaluate((v) => goToView(v), v); await page.waitForTimeout(v === 'albums' ? 0 : 250); }
  const back = await blankOnScreen(page, '#view-albums');
  await page.waitForTimeout(600);
  const n1 = Object.values(hits).reduce((a, b) => a + b, 0);
  console.log('Ratings first visit', JSON.stringify(first), '| on return (first frame)', JSON.stringify(back), '| downloads', n0, '->', n1);
  expect(first.shown).toBeGreaterThan(0);
  expect(back.blank).toBe(0);
  expect(Object.values(hits).filter((c) => c > 1).length).toBe(0);   // nothing downloaded twice
  // A big library loads what is on and near the screen, not all of it; scrolling down still fills in.
  if ((+process.env.N || 60) >= 300) expect(n0).toBeLessThan(150);
  await page.mouse.wheel(0, 4000); await page.waitForTimeout(1500);
  const scrolled = await blankOnScreen(page, '#view-albums');
  console.log('after scrolling 4000px', JSON.stringify(scrolled));
  expect(scrolled.blank).toBe(0);
});

// TIME MACHINE (1.0.2 QA): the opening board's sleeves (anchor + first card) are decoded before it paints.
// Sleeves arrive 400 ms late. TM_JS=<file> serves another timemachine.js (A/B).
test('Time Machine: the first board paints with its sleeves, not empty frames', async ({ page }) => {
  if (process.env.TM_JS) { const fs = await import('node:fs'); const body = fs.readFileSync(process.env.TM_JS, 'utf8');
    await page.route(/\/assets\/timemachine\.js/, (r) => r.fulfill({ body, contentType: 'application/javascript' })); }
  const png = new URL('../../assets/icons/browser-192.png', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1');
  await page.route(/dzcdn\.net|deezer\.com\/images|mzstatic\.com/, async (r) => { await new Promise((ok) => setTimeout(ok, 400)); r.fulfill({ path: png, contentType: 'image/png' }).catch(() => {}); });
  await start(page);
  await page.evaluate(() => goToView('games'));
  await page.locator('#timemachine-card').click();
  await page.locator('[data-tm="daily"]').click();
  await page.locator('.tm-sl img').first().waitFor({ state: 'attached' });
  const r = await page.evaluate(() => new Promise((res) => requestAnimationFrame(() => {
    const ims = [...document.querySelectorAll('#timemachine .tm-sl img')];
    res({ sleeves: ims.length, blank: ims.filter((i) => !(i.complete && i.naturalWidth)).length });
  })));
  console.log('Time Machine first board', JSON.stringify(r));
  expect(r.sleeves).toBeGreaterThan(0);
  expect(r.blank).toBe(0);
});

// RATINGS UNDER APPLE RIGHTS (the iPhone build): a big library of Deezer-era sleeves never requests a Deezer
// image (Apple terms; apple.js swaps them), lazy tiles included, while opening, scrolling and returning.
test('Ratings under Apple rights: no Deezer image is requested, lazy tiles included', async ({ page }) => {
  if (process.env.INDEX_HTML) { const fs = await import('node:fs'); const body = fs.readFileSync(process.env.INDEX_HTML, 'utf8');
    await page.route((u) => u.pathname === '/' || u.pathname === '/index.html', (r) => r.fulfill({ body, contentType: 'text/html' })); }
  const dz = [];
  page.on('request', (r) => { if (/dzcdn\.net|cdn-images\.deezer/.test(r.url())) dz.push(r.url()); });
  await page.addInitScript(() => {
    const recs = {};
    for (let i = 0; i < 200; i++) recs['3' + (100000 + i)] = { id: '3' + (100000 + i), name: 'Record ' + i, artist: 'Artist ' + (i % 13), artistId: '', score: 40 + (i % 60), ratedAt: Date.now() - i * 60000,
      art: 'https://cdn-images.dzcdn.net/images/cover/' + (1e9 + i).toString(16) + '/500x500-000000-80-0-0.jpg' };
    localStorage.setItem('crate_albums_v1', JSON.stringify(recs));
  });
  await page.goto('/?rights=apple');
  await page.waitForFunction(() => window.Rights && Rights.ON && typeof goToView === 'function');
  await page.evaluate(() => goToView('albums'));
  await page.waitForTimeout(1500);
  for (let k = 0; k < 6; k++) { await page.mouse.wheel(0, 2500); await page.waitForTimeout(300); }
  await page.evaluate(() => goToView('home')); await page.waitForTimeout(300); await page.evaluate(() => goToView('albums')); await page.waitForTimeout(800);
  const lazy = await page.evaluate(() => document.querySelectorAll('#albums-grid img[loading="lazy"]').length);
  console.log('Rights ON: Deezer image requests', dz.length, '| lazy tiles', lazy);
  expect(dz).toEqual([]);
});
