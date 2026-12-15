import { test, expect, start as start0 } from './fixtures.mjs';

// ARTWORK WHEN THE NETWORK IS BAD (1.0.2 final). Every sleeve either fails (404), never answers (hang) or
// answers after 3 s (slow). Nothing may spin for ever, break the layout, show a broken-image glyph or
// leave a screen blank, and a game must start on time (its own cap) rather than wait for sleeves.
// A sleeve that never answers holds the window 'load' event, so the hang runs boot to DOM-ready, as a person sees it.
let hanging = false;
const start = async (page) => {
  if (!hanging) return start0(page);
  await page.addInitScript(() => { window.__vinallTest = true; });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof window.goToView === 'function');
};
const MODES = ['fail', 'hang', 'slow'];
const PNG = new URL('../../assets/icons/icon-192.png', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1');
const SLEEVE = /\/art\/\d+\.png|dzcdn\.net|deezer\.com\/images|mzstatic\.com|scdn\.co/;

async function degrade(page, mode) {
  const held = []; hanging = mode === 'hang';
  await page.route(SLEEVE, async (r) => {
    if (mode === 'fail') return r.fulfill({ status: 404, body: '' });
    if (mode === 'hang') { held.push(r); return; }   // never answered
    await new Promise((ok) => setTimeout(ok, 3000));
    r.fulfill({ path: PNG, contentType: 'image/png' }).catch(() => {});
  });
  return held;
}
async function seedCrate(page, n = 40) {
  await page.addInitScript((n) => {
    const recs = {};
    for (let i = 0; i < n; i++) recs['r' + i] = { id: 'r' + i, name: 'Record ' + i, artist: 'Artist ' + (i % 9), artistId: '', art: location.origin + '/art/' + i + '.png', score: 50 + (i % 50), ratedAt: Date.now() - i * 60000 };
    localStorage.setItem('crate_albums_v1', JSON.stringify(recs));
  }, n);
}
// What a person would see as wrong: a visible broken image (no fallback), a loader still showing, sideways overflow.
const audit = (page, sel) => page.evaluate((sel) => {
  const vis = (e) => { const b = e.getBoundingClientRect(), cs = getComputedStyle(e); return b.width > 4 && b.height > 4 && b.bottom > 0 && b.top < innerHeight && cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0.05; };
  const root = document.querySelector(sel) || document.body;
  const imgs = [...root.querySelectorAll('img')].filter(vis);
  const broken = imgs.filter((i) => i.complete && i.naturalWidth === 0 && (i.getAttribute('src') || '') !== '' && i.alt !== '' );
  const loaders = [...document.querySelectorAll('.spinner, .loading, [class*="skel"], [aria-busy="true"], .bl-wait')].filter(vis);
  return { imgs: imgs.length, broken: broken.length, loaders: loaders.map((e) => e.className || e.id).slice(0, 4), overflow: document.scrollingElement.scrollWidth - innerWidth,
    text: (root.innerText || '').trim().length };
}, sel);

for (const mode of MODES) {
  test(`${mode} sleeves: Ratings, search, album page stay whole and stop loading`, async ({ page }) => {
    test.setTimeout(60000);
    await degrade(page, mode);
    await seedCrate(page);
    // Search and album answers whose sleeves are on the degraded host.
    await page.route(/\/api\/catalogue\?/, async (r) => {
      const u = new URL(r.request().url()), p = u.searchParams.get('path') || '';
      const al = (id) => ({ id: String(id), name: 'Record ' + id, album_type: 'album', release_date: '2020-01-01', artists: [{ id: '42', name: 'Test Artist' }],
        images: [{ url: location0 + '/art/' + id + '.png', width: 300, height: 300 }], tracks: { items: Array.from({ length: 8 }, (_, i) => ({ id: id + '' + i, name: 'Song ' + i, artists: [{ id: '42', name: 'Test Artist' }], duration_ms: 1, track_number: i + 1 })) } });
      const location0 = u.origin;
      if (p.includes('search')) return r.fulfill({ json: { albums: { items: Array.from({ length: 10 }, (_, i) => al(200 + i)) } } });
      return r.fulfill({ json: al(u.searchParams.get('id') || 300) });
    });
    await start(page);
    const errs = []; page.on('pageerror', (e) => errs.push(e.message));

    await page.evaluate(() => goToView('albums'));
    await page.waitForTimeout(mode === 'slow' ? 4000 : 2500);
    const ratings = await audit(page, '#view-albums');
    await page.evaluate(() => goToView('rate'));
    await page.locator('#search-input').pressSequentially('record', { delay: 40 });
    await expect(page.locator('#suggestions .suggestion').first()).toBeVisible({ timeout: 5000 });
    await page.waitForTimeout(mode === 'slow' ? 3500 : 1500);
    const search = await audit(page, '#suggestions');
    await page.locator('#suggestions .suggestion').first().click();
    await page.waitForTimeout(mode === 'slow' ? 4000 : 2500);
    const albumView = await page.evaluate(() => document.querySelector('.view.active, [id^="view-"].active')?.id || window.currentMode);
    const album = await audit(page, 'body');
    console.log(mode, JSON.stringify({ ratings, search, albumView, album }));
    for (const a of [ratings, search, album]) {
      expect(a.broken).toBe(0);
      expect(a.loaders).toEqual([]);
      expect(a.overflow).toBeLessThanOrEqual(0);
      expect(a.text).toBeGreaterThan(20);   // words on screen, not a blank page
    }
    expect(errs).toEqual([]);
  });

  test(`${mode} sleeves: Time Machine and Cover Fire start on time`, async ({ page }) => {
    test.setTimeout(60000);
    await degrade(page, mode);
    await start(page);
    const errs = []; page.on('pageerror', (e) => errs.push(e.message));
    await page.evaluate(() => goToView('games'));
    await page.locator('#timemachine-card').click();
    let t0 = Date.now();
    await page.locator('[data-tm="daily"]').click();
    await page.locator('#timemachine .tm-sl').first().waitFor({ state: 'visible', timeout: 6000 });
    const tm = { ms: Date.now() - t0, ...(await audit(page, '#timemachine')) };
    await page.evaluate(() => { const m = document.querySelector('#timemachine.open, #timemachine'); history.back(); });
    await page.waitForTimeout(600);
    await page.evaluate(() => goToView('games'));
    await page.locator('#blitz-card').click();
    t0 = Date.now();
    await page.locator('#blitz-daily').click();
    await page.waitForFunction(() => { const m = document.getElementById('blitz-modal'); return m && !m.classList.contains('bl-wait') && /\d/.test(m.innerText); }, null, { timeout: 6000 });
    const cf = { ms: Date.now() - t0, ...(await audit(page, '#blitz-modal')) };
    console.log(mode, 'games', JSON.stringify({ tm, cf }));
    expect(tm.ms).toBeLessThan(2000);    // Time Machine caps its sleeve wait at 0.9 s
    expect(cf.ms).toBeLessThan(2500);    // Cover Fire caps its at 1.5 s
    for (const a of [tm, cf]) { expect(a.broken).toBe(0); expect(a.overflow).toBeLessThanOrEqual(0); }
    expect(errs).toEqual([]);
  });
}
