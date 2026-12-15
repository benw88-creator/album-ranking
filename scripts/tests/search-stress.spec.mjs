import { test, expect, start } from './fixtures.mjs';

// SEARCH UNDER STRESS (1.0.2 functional QA, 2026-12-14). The web catalogue path (Deezer route mocked here)
// with a controllable latency per query: rapid typing, out-of-order answers, a hung request, a failed one,
// leaving and returning, and how many catalogue calls a type/delete/retype sequence spends.
const rec = (q, i) => ({ id: 'q' + q.replace(/\W/g, '') + i, name: q + ' ' + ['One', 'Two', 'Three', 'Four'][i], album_type: 'album', release_date: '2020-01-01',
  artists: [{ id: '7', name: 'Stress Artist' }], images: [{ url: '/assets/icons/icon-512.png', width: 512, height: 512 }] });

async function boot(page, plan) {
  const log = [];
  await page.route('**/api/catalogue?*', async (route) => {
    const u = new URL(route.request().url());
    if (u.searchParams.get('path') !== 'search') return route.fallback();
    const q = u.searchParams.get('q'), p = plan(q, log.filter((x) => x === q).length);
    log.push(q);
    if (p.hang) return;   // never answered: the client's own timeout must free it
    await new Promise((r) => setTimeout(r, p.ms || 0));
    if (p.status) return route.fulfill({ status: p.status, json: { error: { message: 'boom' } } }).catch(() => {});
    route.fulfill({ json: { albums: { items: [0, 1, 2, 3].map((i) => rec(q, i)), complete: true }, artists: { items: [] }, tracks: { items: [] } } }).catch(() => {});
  });
  await start(page);
  await page.evaluate(() => goToView('rate'));
  await expect(page.locator('#search-input')).toBeEnabled();
  return log;
}
const rows = (page) => page.evaluate(() => [...document.querySelectorAll('#suggestions.open .suggestion .s-name')].map((e) => e.textContent));
async function until(page, fn, ms = 6000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { const r = await rows(page); if (fn(r)) return Date.now() - t0; await page.waitForTimeout(15); }
  return null;
}

test('every keystroke lands at once and the newest query wins over a slower older answer', async ({ page }) => {
  // "radi" answers last (1.5 s); "radiohead" answers in 120 ms.
  const log = await boot(page, (q) => ({ ms: q === 'radi' ? 1500 : 120 }));
  const box = page.locator('#search-input');
  await box.focus();
  const lag = [];
  for (const ch of 'radiohead') {
    const t = await page.evaluate((ch) => { const b = document.getElementById('search-input'), t0 = performance.now();
      b.value += ch; b.dispatchEvent(new Event('input', { bubbles: true })); return performance.now() - t0; }, ch);
    lag.push(t);
    await page.waitForTimeout(60);
  }
  const ms = await until(page, (r) => r.length && r.every((n) => n.startsWith('radiohead ')));
  console.log('input handler ms per keystroke', lag.map((x) => x.toFixed(1)).join(' '), '| results', ms, 'ms after last key | calls', log.join(','));
  expect(ms).not.toBeNull();
  expect(Math.max(...lag)).toBeLessThan(50);
  await page.waitForTimeout(1800);   // the slow "radi" answer arrives
  expect((await rows(page)).every((n) => n.startsWith('radiohead '))).toBe(true);
});

test('a hung request never blocks the next search', async ({ page }) => {
  await boot(page, (q) => (q === 'hang' ? { hang: true } : { ms: 100 }));
  const box = page.locator('#search-input');
  await box.fill('hang'); await page.waitForTimeout(400);
  await box.fill('blonde');
  const ms = await until(page, (r) => r.length && r[0].startsWith('blonde '), 3000);
  console.log('after a hung request, next search answered in', ms, 'ms');
  expect(ms).not.toBeNull();
});

test('a failed search says so, and the same query works on the next try (failures are not cached)', async ({ page }) => {
  await boot(page, (q, n) => (q === 'rumours' && n === 0 ? { status: 503 } : q === 'rumours' && n < 3 ? { status: 503 } : { ms: 80 }));
  const box = page.locator('#search-input');
  await box.fill('rumours');
  await expect(page.locator('#suggestions .sugg-empty')).toBeVisible({ timeout: 8000 });
  await box.fill(''); await page.waitForTimeout(200);
  await box.fill('rumours');
  expect(await until(page, (r) => r.length && r[0].startsWith('rumours '), 8000)).not.toBeNull();
});

test('type, delete and retype spends no repeat calls; leaving Rate and coming back still searches', async ({ page }) => {
  const log = await boot(page, () => ({ ms: 150 }));
  const box = page.locator('#search-input');
  await box.pressSequentially('nitrous', { delay: 220 });
  expect(await until(page, (r) => r.length && r[0].startsWith('nitrous '))).not.toBeNull();
  const n0 = log.length;
  for (let i = 0; i < 3; i++) await box.press('Backspace', { delay: 220 });
  await box.pressSequentially('ous', { delay: 220 });
  await page.waitForTimeout(500);
  console.log('calls for nitrous', n0, '| extra calls for delete+retype', log.length - n0, log.slice(n0).join(','));
  expect(log.length - n0).toBeLessThanOrEqual(1);   // "nitr" (if not typed through before) at most
  // Same query asked from a second box at once: answered from the shared memory.
  await page.evaluate(() => goToView('home'));
  await page.waitForTimeout(300);
  await page.evaluate(() => goToView('rate'));
  await box.fill('in rainbows');
  expect(await until(page, (r) => r.length && r[0].startsWith('in rainbows '))).not.toBeNull();
});

test('a burst of fast typing sends one call per pause, not one per letter', async ({ page }) => {
  const log = await boot(page, () => ({ ms: 200 }));
  await page.locator('#search-input').pressSequentially('kendrick lamar damn', { delay: 40 });
  expect(await until(page, (r) => r.length && r[0].startsWith('kendrick lamar damn '))).not.toBeNull();
  console.log('calls for a 19-letter burst', log.length, log.join(','));
  expect(log.length).toBeLessThanOrEqual(3);
});

// SEARCH ROW SLEEVES (1.0.2 QA): each answer stage repaints the rows; a sleeve already shown is never blank
// on any frame of a repaint (measured on 9ba6c3a: rows are remounted but paint from the decoded cache). INDEX_HTML=<file> serves another index.html (A/B).
test('search rows keep their sleeves across repaints', async ({ page }) => {
  if (process.env.INDEX_HTML) { const fs = await import('node:fs'); const body = fs.readFileSync(process.env.INDEX_HTML, 'utf8');
    await page.route((u) => u.pathname === '/' || u.pathname === '/index.html', (r) => r.fulfill({ body, contentType: 'text/html' })); }
  await page.route(/\/sl\/\d+\.png/, async (r) => { await new Promise((ok) => setTimeout(ok, 300)); r.fulfill({ path: new URL('../../assets/icons/browser-192.png', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1'), contentType: 'image/png' }).catch(() => {}); });
  await page.route('**/api/catalogue?*', (route) => {
    const u = new URL(route.request().url()); if (u.searchParams.get('path') !== 'search') return route.fallback();
    const q = u.searchParams.get('q');
    route.fulfill({ json: { albums: { complete: true, items: [0, 1, 2, 3, 4].map((i) => ({ id: 'sr' + i, name: 'Blonde ' + ['One', 'Two', 'Three', 'Four', 'Five'][i], album_type: 'album', release_date: '2016-01-01',
      artists: [{ id: '9', name: 'Row Artist' }], images: [{ url: location0 + '/sl/' + i + '.png', width: 300, height: 300 }] })) }, artists: { items: [] }, tracks: { items: [] } } });
  });
  const location0 = 'http://127.0.0.1:' + (+process.env.PORT || 4173);
  await start(page);
  await page.evaluate(() => goToView('rate'));
  const box = page.locator('#search-input');
  await box.fill('blo');
  await page.waitForTimeout(1500);   // rows and their sleeves are in
  await page.evaluate(() => document.querySelectorAll('#suggestions .suggestion img').forEach((i) => { i.__mark = 1; }));
  await page.evaluate(() => { window.__blankMax = 0; new MutationObserver(() => requestAnimationFrame(() => { const ims = [...document.querySelectorAll('#suggestions .suggestion img')]; window.__blankMax = Math.max(window.__blankMax, ims.filter((i) => !(i.complete && i.naturalWidth)).length); })).observe(document.getElementById('suggestions'), { childList: true, subtree: true }); });
  await box.press('n');               // "blon": narrowed now, answered again after the debounce
  const r = await page.evaluate(() => new Promise((res) => requestAnimationFrame(() => {
    const ims = [...document.querySelectorAll('#suggestions .suggestion img')];
    res({ rows: ims.length, kept: ims.filter((i) => i.__mark).length, blank: ims.filter((i) => !(i.complete && i.naturalWidth)).length });
  })));
  await page.waitForTimeout(600);
  const r2 = await page.evaluate(() => { const ims = [...document.querySelectorAll('#suggestions .suggestion img')]; return { rows: ims.length, kept: ims.filter((i) => i.__mark).length, blankFramesMax: window.__blankMax }; });
  console.log('search row sleeves: next frame', JSON.stringify(r), '| after the fresh answer', JSON.stringify(r2));
  expect(r.blank).toBe(0);
  expect(r2.blankFramesMax).toBe(0);
});
