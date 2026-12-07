import { test, expect, start, UI2 } from './fixtures.mjs';

// The For You ranker (assets/foryou-rank.js) wired into the real feed. Catalogue and previews are faked; what must
// hold on the page: a "Not for me" artist and a confidently disliked artist never come back, the lookups stay within
// 1.00's budget, "Not for me" persists and applies to the next build, and the Apple build never goes near Deezer.
const day = 864e5;
function seed(page, extra = {}) {
  return page.addInitScript((extra) => {
    const albums = {}, now = Date.now(), day = 864e5;
    [['L', 'Loved Artist', 95], ['L', 'Loved Artist', 92], ['L', 'Loved Artist', 90], ['H', 'Hated Artist', 12], ['H', 'Hated Artist', 8], ['H', 'Hated Artist', 15],
      ['M', 'Middling Artist', 70], ['M', 'Middling Artist', 74]].forEach(([id, name, score], i) => {
      albums['r' + i] = { id: 'r' + i, name: name + ' ' + i, artist: name, artistId: id, art: '/assets/icons/icon-512.png', score, genre: id === 'L' ? 'Pop' : '', year: '2020', savedAt: now - (50 - i) * day, ratedAt: now - (50 - i) * day };
    });
    localStorage.setItem('crate_albums_v1', JSON.stringify(albums));
    if (extra.avoid) localStorage.setItem('crate_fy_avoid_v1', JSON.stringify(extra.avoid));
  }, extra);
}
async function fake(page, hits) {
  await page.route(/chart-artists/, r => r.fulfill({ json: { items: [{ id: 'B1', name: 'Blocked Artist' }, { id: 'F1', name: 'Fresh One' }, { id: 'F2', name: 'Fresh Two' }, { id: 'F3', name: 'Fresh Three' }].map(a => ({ ...a, images: [] })) } }));
  await page.route(/\/api\/catalogue/, r => {
    const u = new URL(r.request().url()), p = u.searchParams.get('path') || '';
    if (p !== 'artist-albums') return r.fallback();
    const aid = u.searchParams.get('id'), name = u.searchParams.get('name') || aid;
    hits.push(aid);
    return r.fulfill({ json: { items: Array.from({ length: 4 }, (_, n) => ({ id: aid + 'x' + n, name: name + ' Vol ' + n, album_type: 'album', release_date: (2018 + n) + '-01-01',
      genres: aid === 'L' ? ['Pop'] : [], images: [{ url: '/assets/icons/icon-512.png' }], artists: [{ id: aid, name }] })) } });
  });
  await page.route(/\/api\/preview/, r => {
    const q = new URL(r.request().url()).searchParams, name = q.get('album') || 'x';
    return r.fulfill({ json: { cover: '/assets/icons/icon-512.png', tracks: Array.from({ length: 6 }, (_, i) => ({
      id: name.replace(/\W/g, '') + i, title: name + ' song ' + i, artist: q.get('artist') || 'x', duration: 180, preview: '/test-preview.wav' })) } });
  });
}
const subs = page => page.evaluate(() => Array.from(document.querySelectorAll('#fy-feed .fy-card .fy-sub')).map(e => e.textContent.toLowerCase()));
const open = async page => {
  await page.evaluate(() => { ForYou.build(true); goToView('foryou'); });
  await expect.poll(() => page.evaluate(() => document.querySelectorAll('#fy-feed .fy-card').length), { timeout: 25000 }).toBeGreaterThan(3);
};

test('a disliked artist and a "not for me" artist never reach the feed; lookups stay within the 1.00 budget', async ({ page }) => {
  const hits = [];
  await seed(page, { avoid: { blockedartist: { n: 1, t: Date.now() - 2 * day } } });
  await fake(page, hits);
  await start(page);
  await open(page);
  for (let k = 0; k < 3; k++) { await page.evaluate(() => { const f = document.getElementById('fy-feed'); f.scrollTop = f.scrollHeight; }); await page.waitForTimeout(600); }
  const all = (await subs(page)).join(' | ');
  expect(all).toContain('loved artist');
  expect(all).not.toContain('blocked artist');
  expect(all).not.toContain('hated artist');
  expect(new Set(hits).size).toBeLessThanOrEqual(8);        // six seeds plus the chart's two, as 1.00
  expect(hits).not.toContain('H');                          // a confidently disliked artist is not even a seed
});

test('Not for me removes the artist, is remembered, and applies to the next build', async ({ page }) => {
  const hits = [];
  await seed(page);
  await fake(page, hits);
  await start(page);
  await open(page);
  for (let k = 0; k < 12 && !(await page.locator('#fy-feed [data-nope]').count()); k++) { await page.evaluate(() => { const f = document.getElementById('fy-feed'); f.scrollTop = f.scrollHeight; }); await page.waitForTimeout(700); }
  const target = await page.evaluate(() => {
    const b = Array.from(document.querySelectorAll('#fy-feed .fy-card')).map(c => c.querySelector('[data-nope]')).find(Boolean);
    return b ? { i: +b.dataset.nope, artist: ForYou.why(+b.dataset.nope).album } : null;
  });
  expect(target).not.toBeNull();
  const sub = await page.evaluate(i => document.querySelector(`#fy-feed .fy-card[data-i="${i}"] .fy-sub`).textContent, target.i);
  const artist = sub.split('·')[0].trim();
  if (UI2) { await page.locator(`#fy-feed .fy-card[data-i="${target.i}"] .fy-more`).click(); await page.locator('[data-a="nope"]').click(); }
  else await page.locator(`[data-nope="${target.i}"]`).click();
  // the card the feed moves to is by someone else: the toast says "fewer like X", so X must not be next
  await page.waitForTimeout(1500);
  const nextSub = await page.evaluate(() => { const f = document.getElementById('fy-feed'), c = f.children[Math.round(f.scrollTop / Math.max(1, f.clientHeight))], s = c && c.querySelector('.fy-sub'); return s ? s.textContent : ''; });
  expect(nextSub.toLowerCase()).not.toContain(artist.toLowerCase());
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('crate_fy_avoid_v1') || '{}'));
  expect(Object.keys(stored).length).toBe(1);
  await page.evaluate(() => ForYou.build(true));
  await expect.poll(() => page.evaluate(() => document.querySelectorAll('#fy-feed .fy-card').length), { timeout: 20000 }).toBeGreaterThan(1);
  expect((await subs(page)).join(' | ')).not.toContain(artist.toLowerCase());
});

test('Apple build: the ranker needs no provider, so no Deezer or related-artists request is made', async ({ page }) => {
  const urls = [];
  page.on('request', r => urls.push(r.url()));
  await seed(page);
  await page.route('https://itunes.apple.com/**', route => route.fulfill({ json: { resultCount: 0, results: [] } }));
  await page.route(/chart-artists/, r => r.fulfill({ json: { items: [] } }));
  await page.addInitScript(() => { window.__vinallTest = true; });
  await page.goto('/?rights=apple');
  await page.waitForFunction(() => window.Rights && Rights.ON && typeof window.ForYou === 'object');
  await page.evaluate(() => { ForYou.build(true); goToView('foryou'); });
  await page.waitForTimeout(4000);
  expect(urls.filter(u => /deezer./i.test(new URL(u).hostname) || /related-artists/i.test(u))).toEqual([]);
  // and the profile exists and reads the person's own ratings
  expect(await page.evaluate(() => typeof FyRank === 'object' && FyRank.SIGNALS.length > 10)).toBe(true);
});
