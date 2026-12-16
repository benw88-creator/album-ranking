import { test, expect, start } from './fixtures.mjs';

/* 1.0.2 FINAL FIXES (2026-12-16, from the production iPhone).
   - Imposter: Untimed practice is free for everyone while monetisation is off,
     and is never scored; it showed "Score 0" and "+100" a round, so a right
     answer looked like points withheld. Ranked runs still score and save.
   - Spotify songs are rated on For You itself (ForYou.openImport): the same
     card, slider and playback; only the source differs, and those cards never
     enter the stash or the seen/shown maps.
   - Suggestions waits for the suggestions read only, not the discovery half. */

test('Imposter: practice shows no points to win; a ranked right answer scores and saves', async ({ page }) => {
  await start(page, { seeded: true });
  await page.evaluate(() => openImposter());
  const practice = page.locator('#imx-modal [data-act="practice"]');
  if (await practice.count()) {
    await expect(practice).toContainText('not scored');
    await practice.click();
    await expect(page.locator('#imx-modal .imx-tile')).toHaveCount(4);
    await expect(page.locator('#imx-modal .imx-worth')).toHaveCount(0);
    await expect(page.locator('#imx-modal .imx-score small')).toHaveText('Practice');
    const odd = await page.evaluate(() => __imp.run().cur.items.findIndex(x => x.odd));
    await page.locator(`#imx-modal .imx-tile[data-k="${odd}"]`).click();
    await expect(page.locator('#imx-modal .imx-play.ok')).toBeVisible();
    await page.locator('#imx-modal .imx-x').click();
    await page.evaluate(() => openImposter());
  }
  await page.locator('#imx-modal [data-act="play"]').click();
  await expect(page.locator('#imx-modal .imx-worth')).toHaveText('+100');
  const odd = await page.evaluate(() => __imp.run().cur.items.findIndex(x => x.odd));
  await page.locator(`#imx-modal .imx-tile[data-k="${odd}"]`).click();
  await expect(page.locator('#imx-modal .imx-sc')).toHaveText('100');
  await page.locator('#imx-modal .imx-x').click();   // closing mid-run ends and saves it
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('crate_imp_v1')))).toMatchObject({ best: 100, streak: 1 });
});

test('Spotify songs open on the For You card itself, with their own clip, and stay out of seen/stash', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });   // the narrowest phone: three pills, refresh and Push in one row
  await start(page, { seeded: true });
  await page.evaluate(() => goToView('foryou'));
  await expect.poll(() => page.evaluate(() => document.querySelectorAll('#fy-feed .fy-card:not(.fy-skel)').length), { timeout: 15000 }).toBeGreaterThan(2);
  // Two real songs from the catalogue fixture, handed over the way Your music does.
  const src = await page.evaluate(() => [2, 1].map(i => ForYou.item(i)).filter(Boolean).map(c =>
    ({ kind: 'song', id: c.tid, name: c.title, artist: c.artist, album: c.albumName, albumId: c.albumId, art: c.art, liked: true })));
  expect(src.length).toBe(2);
  const before = await page.evaluate(() => Object.keys(localStorage).filter(k => /seen|shown|stash/i.test(k)).map(k => k + '=' + localStorage.getItem(k)).sort());
  await page.evaluate(list => ForYou.openImport(list), src);
  await expect.poll(() => page.evaluate(() => document.querySelectorAll('#fy-feed .fy-card[data-pool="import"]').length), { timeout: 15000 }).toBe(2);
  expect(await page.evaluate(() => ForYou.feed())).toBe('import');
  await expect(page.locator('#fy-seg button[data-feed="import"]')).toBeVisible();
  await expect(page.locator('#fy-seg button[data-feed="import"]')).toHaveClass(/active/);
  // 1.0.2 final (owner): three pills and Push in one row; no refresh circle in UI2 (tapping the active pill refreshes).
  const row = await page.evaluate(() => { const r = s => document.querySelector(s).getBoundingClientRect(), seg = document.querySelector('#fy-seg');
    return { segRight: Math.round(r('#fy-seg').right), pushLeft: Math.round(r('#fy-push').left), pushRight: Math.round(r('#fy-push').right), w: innerWidth,
      clipped: seg.scrollWidth > seg.clientWidth + 1, refresh: getComputedStyle(document.querySelector('#fy-refresh')).display }; });
  expect(row.segRight).toBeLessThanOrEqual(row.pushLeft);
  expect(row.pushRight).toBeLessThanOrEqual(row.w);
  expect(row.clipped).toBe(false);
  if (process.env.UI2 === '1') expect(row.refresh).toBe('none');
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/fy-import-375.png' });
  const card = await page.evaluate(() => {
    const c = document.querySelector('#fy-feed .fy-card[data-i="0"]'), it = ForYou.item(0);
    return { slider: !!c.querySelector('.fy-rate input[type=range], .fy-rate .gs-fy, [data-rate="0"]'), art: !!c.querySelector('.fy-art'),
      why: c.querySelector('.fy-why').textContent, title: it.title, clip: !!(it.clip && it.clip.url), pool: it.pool };
  });
  expect(card).toMatchObject({ slider: true, art: true, why: 'Liked on Spotify', title: src[0].name, clip: true, pool: 'import' });
  await page.waitForTimeout(1500);   // settle: a personal-feed card would be marked seen by now
  const after = await page.evaluate(() => Object.keys(localStorage).filter(k => /seen|shown|stash/i.test(k)).map(k => k + '=' + localStorage.getItem(k)).sort());
  const changed = after.filter(x => before.indexOf(x) < 0).join('\n');
  for (const s of src) expect(changed).not.toContain(s.name.toLowerCase().replace(/[^a-z0-9]+/g, ''));
  // Your mix is one tap away, and Spotify stays as a section of its own (1.0.2 final).
  await page.locator('#fy-seg button[data-feed="you"]').click();
  await expect(page.locator('#fy-seg button[data-feed="import"]')).toBeVisible();
  await expect(page.locator('#fy-seg button[data-feed="pushed"]')).toBeVisible();
});

test('Suggestions paints from the suggestions read while the discovery half is still out', async ({ page }) => {
  await start(page, { seeded: true });
  await page.evaluate(() => goToView('foryou'));
  await expect.poll(() => page.evaluate(() => document.querySelectorAll('#fy-feed .fy-card:not(.fy-skel)').length), { timeout: 15000 }).toBeGreaterThan(1);
  // A pushed record from the catalogue fixture; trending and discographies never answer.
  // The seeded crate rates every fixture album; a pushed record must be one you have not rated, so this one leaves the crate.
  const c = await page.evaluate(() => {
    const x = ForYou.item(1), A = loadAlbums();
    Object.keys(A).forEach(k => { if (k === x.albumId || (A[k].name === x.albumName && A[k].artist === x.artist)) delete A[k]; });
    localStorage.setItem('crate_albums_v1', JSON.stringify(A));
    return x;
  });
  await page.evaluate(c => {
    Cloud.suggestionList = () => Promise.resolve([{ album_id: c.albumId, album: c.albumName, artist: c.artist, art: c.art, backers: 2, label: c.title }]);
    Cloud.fetchTrending = () => new Promise(() => {});
    window.listeningPlays = () => new Promise(() => {});
  }, c);
  const t0 = Date.now();
  await page.evaluate(() => ForYou.setFeed('pushed'));
  await expect.poll(() => page.evaluate(() => document.querySelectorAll('#fy-feed .fy-card[data-pool="pushed"]').length), { timeout: 8000 }).toBeGreaterThan(0);
  expect(Date.now() - t0).toBeLessThan(6000);   // was the 12 s cap behind the discovery half
});

/* Under Apple rights (the production iPhone): the same mocks as apple-artwork.spec. */
test.describe('under Apple rights', () => {
  const DZ = 'https://cdn-images.dzcdn.net/images/cover/22222222222222222222222222222222/500x500-000000-80-0-0.jpg';
  const ART = 'https://is1-ssl.mzstatic.com/image/thumb/Music/v4/album/100x100bb.jpg';
  test.beforeEach(async ({ page }) => {
    await page.route('https://is1-ssl.mzstatic.com/**', r => r.fulfill({ path: new URL('../../assets/icons/icon-512.png', import.meta.url).pathname }));
    await page.route('https://itunes.apple.com/**', r => {
      const u = new URL(r.request().url());
      const collection = { wrapperType: 'collection', collectionType: 'Album', collectionId: 111, collectionName: 'Blonde', artistId: 7, artistName: 'Frank Ocean', artworkUrl100: ART, trackCount: 1 };
      const song = { ...collection, wrapperType: 'track', kind: 'song', trackId: 9001, trackName: 'Nikes', trackNumber: 1, discNumber: 1, trackTimeMillis: 200000, previewUrl: 'https://audio-ssl.itunes.apple.com/p.m4a' };
      const results = u.pathname === '/lookup' ? [collection, song] : u.searchParams.get('entity') === 'album' ? [collection] : [song];
      return r.fulfill({ json: { resultCount: results.length, results } });
    });
    await page.addInitScript(() => { localStorage.setItem('vinall_rights', 'apple'); localStorage.setItem('crate_onboard_v1', JSON.stringify({ done: true, at: Date.now() })); });
  });

  test('a song list and liked_songs rows resolve as songs (never an album named after the song)', async ({ page }) => {
    const albumTerms = [];
    page.on('request', r => { const u = r.url(); if (u.includes('itunes.apple.com/search') && /entity=album/.test(u)) albumTerms.push(new URL(u).searchParams.get('term')); });
    await page.route('**/rest/v1/list_fixture', r => r.fulfill({ json: [{ id: 'l1', kind: 'song', title: 'Mix', items: [{ id: '9001', name: 'Nikes', artist: 'Frank Ocean', art: DZ }] }] }));
    await page.route('**/rest/v1/liked_fixture', r => r.fulfill({ json: [{ track_key: '9001', name: 'Nikes', artist: 'Frank Ocean', art: DZ }] }));
    await start(page);
    for (const f of ['list_fixture', 'liked_fixture']) {
      await page.evaluate(async ([f, dz]) => {
        await fetch('https://fixture.supabase.co/rest/v1/' + f);
        const img = document.createElement('img'); img.id = f; img.width = 80; img.height = 80; img.src = dz; document.body.prepend(img);
      }, [f, DZ]);
      await expect(page.locator('#' + f)).toHaveAttribute('src', /mzstatic\.com/, { timeout: 8000 });
    }
    expect(albumTerms.filter(t => /nikes/i.test(t || ''))).toEqual([]);
  });

  test('a Moments card with no stored art resolves through its cover key', async ({ page }) => {
    await start(page);
    await page.evaluate(() => {
      Rights.rememberArtwork({ name: 'Nikes', album: 'Blonde', artist: 'Frank Ocean', art: null }, 'song');
      const img = document.createElement('img'); img.id = 'mo'; img.width = 80; img.height = 80;
      img.setAttribute('data-cover-key', Covers.key('Frank Ocean', 'Blonde')); img.setAttribute('src', '');
      document.body.prepend(img);
    });
    await expect(page.locator('#mo')).toHaveAttribute('src', /mzstatic\.com/, { timeout: 8000 });
  });

  test('a Spotify song imported on the website (Deezer id) still plays its own recording on the Apple feed', async ({ page }) => {
    await start(page);
    await page.evaluate(dz => ForYou.openImport([{ kind: 'song', id: '3135556', name: 'Nikes', artist: 'Frank Ocean', album: 'Blonde', albumId: 'am111', art: dz }]), DZ);
    await expect.poll(() => page.evaluate(() => { const c = ForYou.item(0); return c && c.pool === 'import' && c.clip && c.clip.url; }), { timeout: 10000 }).toBe('https://audio-ssl.itunes.apple.com/p.m4a');
    // The Deezer id never decides; the Apple recording the exact title found in its own album is pinned (1.0.2 final).
    expect(await page.evaluate(() => ForYou.item(0).tid)).toBe('am9001');
    await expect(page.locator('#fy-feed .fy-card[data-i="0"] img.fy-main')).toHaveAttribute('src', /mzstatic\.com/);
  });
});
