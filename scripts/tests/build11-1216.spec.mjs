import { test, expect, start } from './fixtures.mjs';

/* 1.0.2 build 11 (owner, 2026-12-16):
   - For You has a visible refresh circle again: under Push, in the empty band
     above the card, so the row keeps all three pills (unclipped) and Push.
     It rebuilds the section you are on.
   - Spotify deals from the whole unrated import: a temporary lookup failure
     sends the song back in the queue instead of out of the section, and cards
     arrive a round at a time, appended below (nothing scrolls by itself). */

const ART = 'https://is1-ssl.mzstatic.com/image/thumb/Music/v4/album/100x100bb.jpg';
const N = 14;
const NAMES = Array.from({ length: N }, (_, i) => 'Track ' + String.fromCharCode(65 + i));
const SP = { importedAt: Date.now(), at: Date.now(), imported: Object.fromEntries(NAMES.map((n, i) =>
  ['spotify:track:' + i, { id: String(5000 + i), name: n, artist: 'Artist ' + (i % 5), album: 'Album ' + (i % 5), albumId: String(700 + (i % 5)), art: '' }]).concat([
  ['spotify:track:x', { id: '5999', name: 'Not In Catalogue', artist: 'Nobody Known', album: '', albumId: '', art: '' }]])) };

async function catalogue(page, { failFirst = 0 } = {}) {
  let fails = failFirst;
  await page.route('https://is1-ssl.mzstatic.com/**', r => r.fulfill({ path: new URL('../../assets/icons/icon-512.png', import.meta.url).pathname }));
  await page.route('https://itunes.apple.com/**', r => {
    const u = new URL(r.request().url()), term = (u.searchParams.get('term') || '').toLowerCase(), id = u.searchParams.get('id') || '';
    if (fails > 0 && u.pathname === '/lookup') { fails--; return r.fulfill({ status: 503, body: '' }); }
    const col = a => ({ wrapperType: 'collection', collectionType: 'Album', collectionId: 800 + a, collectionName: 'Album ' + a, artistId: 70 + a, artistName: 'Artist ' + a, artworkUrl100: ART, trackCount: 3 });
    const songs = a => NAMES.map((n, i) => ({ n, i })).filter(x => x.i % 5 === a).map((x, k) => ({ ...col(a), wrapperType: 'track', kind: 'song', trackId: 9000 + x.i, trackName: x.n, trackNumber: k + 1, discNumber: 1, trackTimeMillis: 200000, previewUrl: 'https://audio-ssl.itunes.apple.com/' + (9000 + x.i) + '.m4a' }));
    let results = [];
    // Lookups are batched (id=800,801,802): answer every album asked for.
    if (u.pathname === '/lookup') results = [...id.matchAll(/\b80(\d)\b/g)].flatMap(m => [col(+m[1]), ...songs(+m[1])]);
    else if (/nobody/.test(term)) results = [];
    else { const a = (term.match(/album (\d)/) || term.match(/artist (\d)/) || [])[1]; if (a != null) results = u.searchParams.get('entity') === 'album' ? [col(+a)] : songs(+a); }
    return r.fulfill({ json: { resultCount: results.length, results } });
  });
  await page.addInitScript(sp => { localStorage.setItem('vinall_rights', 'apple'); localStorage.setItem('crate_onboard_v1', JSON.stringify({ done: true, at: Date.now() })); localStorage.setItem('crate_spotify_v1', JSON.stringify(sp)); }, SP);
}
const importCount = page => page.evaluate(() => document.querySelectorAll('#fy-feed .fy-card[data-pool="import"]').length);

test('Spotify: the whole unrated import is dealt, progressively, through temporary lookup failures; no auto-scroll', async ({ page }) => {
  test.setTimeout(400000);
  await page.setViewportSize({ width: 375, height: 667 });
  await catalogue(page, { failFirst: 3 });
  await start(page, { seeded: true });
  await page.evaluate(() => { window.__realPlay = VinalAudio.play; VinalAudio.play = () => Promise.resolve(true); ForYou.openSection('import'); });
  await expect.poll(() => importCount(page), { timeout: 30000 }).toBeGreaterThanOrEqual(2);
  // More than the first two arrive without touching the feed, a round at a time (Apple's minute allowing).
  await expect.poll(() => importCount(page), { timeout: 130000 }).toBeGreaterThan(4);
  expect(await page.evaluate(() => document.getElementById('fy-feed').scrollTop)).toBe(0);
  // Walking down the feed keeps dealing until every song the catalogue has is in it (the missing one left out).
  for (let k = 0; k < 12 && (await importCount(page)) < N; k++) {
    const n = await importCount(page);
    await page.locator(`#fy-feed .fy-card[data-i="${n - 1}"]`).scrollIntoViewIfNeeded();
    await expect.poll(() => importCount(page), { timeout: 130000 }).toBeGreaterThan(Math.min(n, N - 1));
  }
  const cards = await page.evaluate(() => [...document.querySelectorAll('#fy-feed .fy-card[data-pool="import"]')].map(c => { const x = ForYou.item(+c.dataset.i); return { t: x.title, clip: x.clip && x.clip.url, art: x.art }; }));
  expect(cards.map(c => c.t).sort()).toEqual(NAMES.slice().sort());
  for (const c of cards) { expect(c.clip).toMatch(/audio-ssl\.itunes\.apple\.com\/90\d\d\.m4a/); expect(c.art).toMatch(/mzstatic/); }
  // Each card plays its own recording.
  for (const c of cards) expect(c.clip).toContain(String(9000 + NAMES.indexOf(c.t)));
});

for (const w of [320, 375, 440]) {
  test(`refresh circle visible under Push at ${w}pt; pills unclipped; it rebuilds the section you are on`, async ({ page }) => {
    test.setTimeout(240000);
    await page.setViewportSize({ width: w, height: 760 });
    await page.addInitScript(() => localStorage.setItem('vinall_ui2', '1'));
    await catalogue(page);
    await start(page, { seeded: true });
    await page.evaluate(() => goToView('foryou'));
    const rb = page.locator('#fy-refresh');
    await expect(rb).toBeVisible();
    const g = await page.evaluate(() => {
      const r = e => e.getBoundingClientRect(), rb = r(document.getElementById('fy-refresh')), push = r(document.getElementById('fy-push')), seg = document.getElementById('fy-seg');
      return { rb: { l: rb.left, r: rb.right, t: rb.top, b: rb.bottom }, push: { l: push.left, r: push.right, b: push.bottom }, rowB: Math.max(...[...document.querySelectorAll('.fy-tabs > *')].filter(e => e.id !== 'fy-refresh' && getComputedStyle(e).display !== 'none').map(e => r(e).bottom)),
        clipped: [...seg.querySelectorAll('button')].filter(b => b.scrollWidth > b.clientWidth + 1).length, segFits: seg.scrollWidth <= seg.clientWidth + 1, vw: innerWidth };
    });
    expect(g.rb.t).toBeGreaterThanOrEqual(g.rowB + 4);          // below the row, not in it
    expect(Math.abs(g.rb.r - g.push.r)).toBeLessThanOrEqual(1);  // right-aligned with Push
    expect(g.rb.r).toBeLessThanOrEqual(g.vw);
    expect(g.push.r).toBeLessThanOrEqual(g.vw);
    expect(g.clipped).toBe(0); expect(g.segFits).toBe(true);
    // On Spotify, the circle rebuilds Spotify (not Your mix).
    await page.evaluate(() => { VinalAudio.play = () => Promise.resolve(true); });
    await page.locator('#fy-seg button[data-feed="import"]').click();
    await expect.poll(() => importCount(page), { timeout: 130000 }).toBeGreaterThanOrEqual(2);
    await page.evaluate(() => { const f = document.getElementById('fy-feed'); f.querySelectorAll('.fy-card').forEach(c => c.dataset.old = '1'); });
    await rb.click();
    await expect.poll(() => page.evaluate(() => document.querySelectorAll('#fy-feed .fy-card[data-pool="import"]:not([data-old])').length), { timeout: 130000 }).toBeGreaterThanOrEqual(2);
    expect(await page.evaluate(() => ForYou.feed())).toBe('import');
    await expect(page.locator('#fy-seg button[data-feed="import"]')).toHaveClass(/active/);
  });
}

test('classic phone layout: refresh visible under Push, row unchanged', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 760 });
  await page.addInitScript(() => localStorage.setItem('vinall_ui2', '0'));
  await start(page, { seeded: true });
  await page.evaluate(() => goToView('foryou'));
  await expect(page.locator('#fy-refresh')).toBeVisible();
  const g = await page.evaluate(() => { const r = id => document.getElementById(id).getBoundingClientRect(); return { rb: r('fy-refresh'), push: r('fy-push'), seg: r('fy-seg'), vw: innerWidth }; });
  expect(g.rb.top).toBeGreaterThanOrEqual(Math.max(g.push.bottom, g.seg.bottom));
  expect(g.rb.right).toBeLessThanOrEqual(g.vw); expect(g.push.right).toBeLessThanOrEqual(g.vw);
});

test('tutorial: no "+X Discs" pop-ups while it is open; unchanged afterwards', async ({ page }) => {
  await start(page, { seeded: true });
  const shown = await page.evaluate(() => {
    const seen = []; const real = Notice.show; Notice.show = o => { seen.push(o.title); };
    let o = document.getElementById('onb2'); const made = !o;
    if (made) { o = document.createElement('div'); o.id = 'onb2'; document.body.appendChild(o); }
    o.classList.add('open');
    discEarned(500, 'Daily login'); celebrate('+1,000 Discs', 'Streak');
    const during = seen.length;
    o.classList.remove('open'); if (made) o.remove();
    discEarned(500, 'Daily login'); celebrate('+1,000 Discs', 'Streak');
    Notice.show = real;
    return { during, after: seen.length - during };
  });
  expect(shown).toEqual({ during: 0, after: 2 });
});
