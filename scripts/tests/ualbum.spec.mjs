import { test, expect, start, settled } from './fixtures.mjs';
// Unreleased albums: public catalogue rows served by the unreleased_album_* RPCs (stubbed here; the live
// cross-account run is in docs/handover/UNRELEASED-ALBUMS-1.02.md).
const ID = 'ua-' + 'a'.repeat(32), NEW = 'ua-' + 'b'.repeat(32);
const album = (mine, tracks) => ({ id: ID, title: 'Demo Tape', artist: 'Nobody Yet', artist_id: '', year: '2026', mine,
  tracks: tracks.map((t, i) => ({ id: 'ut-' + String(i).repeat(32).slice(0, 32), title: t, position: i + 1 })) });
async function stub(page, { mine = false, tracks = ['First', 'Second'], created = true } = {}) {
  const calls = [];
  let state = album(mine, tracks);
  await page.route('**/rest/v1/rpc/unreleased_album_*', async r => {
    const name = new URL(r.request().url()).pathname.split('/').pop(), body = r.request().postDataJSON() || {};
    calls.push({ name, body });
    if (name === 'unreleased_album_search') return r.fulfill({ json: /demo|nobody/i.test(body.p_query) ? [{ id: ID, title: 'Demo Tape', artist: 'Nobody Yet', artist_id: '', year: '2026', tracks: 2 }] : [] });
    if (name === 'unreleased_album_get') return r.fulfill({ json: body.p_id === NEW ? { ...state, id: NEW, title: 'Brand New', mine: true, tracks: [] } : state });
    if (name === 'unreleased_album_create') return r.fulfill({ json: [{ id: created ? NEW : ID, created }] });
    if (name === 'unreleased_album_add_tracks') { state = album(true, ['Opener']); return r.fulfill({ json: { ...state, id: body.p_album } }); }
    r.fulfill({ json: null });
  });
  return calls;
}
async function signedIn(page) { await page.evaluate(() => { Cloud.isOn = () => true; Cloud.getUser = () => ({ id: '00000000-0000-0000-0000-000000000001' }); }); }

test('found in Albums search by anyone, opens as a real album page: tracks, rating, no audio', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await start(page);
  await stub(page);
  await page.evaluate(() => goToView('rate'));
  await page.locator('#search-input').fill('demo tape');
  const hit = page.locator('.suggestion', { hasText: 'Demo Tape' });
  await expect(hit).toBeVisible();
  await expect(hit.locator('.s-tag')).toHaveText('unreleased');
  expect(await hit.locator('img').getAttribute('src')).toMatch(/^data:image\/svg\+xml/);
  await hit.click();
  // a result opens VINALL's rating sheet (as every album does): no Preview for a record with no audio
  await expect(page.locator('#rs-modal')).toHaveClass(/open/);
  await expect(page.locator('#rs-play')).toHaveCount(0);
  await expect(page.locator('#rs-panel .rs-tag, #rs-panel .rs-rec p')).toContainText('Nobody Yet');
  await page.click('#rs-open');
  await expect(page.locator('#view-album-detail')).toHaveClass(/is-ua/);
  await expect(page.locator('#detail-name')).toHaveText('Demo Tape');
  await expect(page.locator('#detail-meta')).toHaveText('Unreleased · 2026 · 2 songs');
  await expect(page.locator('#detail-tracks .song-row')).toHaveCount(2);
  await expect(page.locator('#detail-preview')).toBeHidden();
  await expect(page.locator('#detail-spotify')).toBeHidden();
  await expect(page.locator('#ua-report')).toBeVisible();
  await expect(page.locator('#ua-add')).toHaveCount(0);
  await settled(page);
  await page.screenshot({ path: test.info().outputPath('ua-page.png') });
  // a track: the same row control as every album, saved as an unreleased song on this album
  await page.locator('#detail-tracks .song-chip').first().click();
  await page.locator('#detail-tracks .song-slider').first().fill('8');
  await page.locator('#detail-tracks .song-slider').first().dispatchEvent('input');
  await expect.poll(() => page.evaluate(() => { const s = Object.values(loadSongs())[0]; return s && [s.name, s.score, s.albumId, s.custom]; }))
    .toEqual(['First', 8, 'ua-' + 'a'.repeat(32), true]);
  // the album: VINALL's rating sheet, no Preview, gradient sleeve
  await page.click('#rate-album-btn');
  await expect(page.locator('#rs-modal')).toHaveClass(/open/);
  await expect(page.locator('#rs-play')).toHaveCount(0);
  expect(await page.locator('#rs-panel .rs-art').getAttribute('src')).toMatch(/^data:image\/svg\+xml/);
  await page.locator('#rs-range').fill('84');
  await page.click('#rs-save');
  const a = await page.evaluate(id => loadAlbums()[id], ID);
  expect(a.score).toBe(84); expect(a.custom).toBe(true); expect(a.art).toMatch(/^data:image\/svg\+xml/);
  // re-opened from your own list it is still the same record (no catalogue call made for it)
  await page.evaluate(id => { const r = loadAlbums()[id]; openAlbum({ id: r.id, name: r.name, artist: r.artist, art: '' }); }, ID);
  await expect(page.locator('#detail-tracks .song-row').first().locator('.song-chip')).toHaveText('8');
  // feed posts get their sleeve back (crate_feed keeps only catalogue art)
  expect(await page.evaluate(id => uaFillArt([{ album_id: id, album_art: '' }])[0].album_art, ID)).toMatch(/^data:image/);
});

test('create: the entry follows the tab; catalogue duplicates open the real album; creator adds tracks', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await start(page);
  const calls = await stub(page, { mine: true });
  await signedIn(page);
  await page.evaluate(() => goToView('rate'));
  await expect(page.locator('#cs-entry')).toContainText('Add an unreleased album');
  await page.locator('#search-seg [data-stype="track"]').click();
  await expect(page.locator('#cs-entry')).toContainText('Add an unreleased song');
  await page.locator('#search-seg [data-stype="album"]').click();
  await page.click('#cs-entry');
  await expect(page.locator('#ua-title')).toHaveText('Add an unreleased album');
  // 'Record 100' by 'Test Artist' is in the (fixture) catalogue: never created
  await page.fill('#ua-t', 'record 100'); await page.fill('#ua-a', 'Test Artist'); await page.click('#ua-next');
  await expect(page.locator('#ua-title')).toHaveText('It’s already on VINALL');
  expect(calls.filter(c => c.name === 'unreleased_album_create')).toHaveLength(0);
  await page.click('#ua-back');
  await page.route('**/api/catalogue**', r => r.fulfill({ json: { albums: { items: [] }, artists: { items: [] } } }));
  await page.fill('#ua-t', 'Brand New'); await page.fill('#ua-a', 'Nobody Yet'); await page.click('#ua-next');
  await expect(page.locator('#view-album-detail')).toHaveClass(/is-ua/);
  await expect(page.locator('#detail-name')).toHaveText('Brand New');
  expect(calls.find(c => c.name === 'unreleased_album_create').body).toEqual({ p_title: 'Brand New', p_artist: 'Nobody Yet', p_artist_id: '' });
  await expect(page.locator('#detail-tracks')).toContainText('No tracks yet. Add them below');
  await expect(page.locator('#ua-add-go')).toBeDisabled();
  await page.fill('#ua-add-t', 'Opener');
  await page.click('#ua-add-go');
  await expect(page.locator('#detail-tracks .song-row')).toHaveCount(1);
  await expect(page.locator('#ua-add-t')).toHaveAttribute('placeholder', 'Add track 2');
  await expect(page.locator('#detail-meta')).toContainText('1 song');
  await settled(page);
  await page.screenshot({ path: test.info().outputPath('ua-creator.png') });
  // a track already on it is refused before any call
  const n = calls.length;
  await page.fill('#ua-add-t', 'opener!'); await page.click('#ua-add-go');
  await expect(page.locator('#ua-msg')).toHaveText('That track is already on the album.');
  expect(calls.length).toBe(n);
});

test('create: an album someone already added opens theirs, not a copy', async ({ page }) => {
  await start(page);
  await stub(page, { created: false });
  await signedIn(page);
  await page.route('**/api/catalogue**', r => r.fulfill({ json: { albums: { items: [] }, artists: { items: [] } } }));
  await page.evaluate(() => UAlbum.open());
  await page.fill('#ua-t', 'demo tape'); await page.fill('#ua-a', 'nobody yet'); await page.click('#ua-next');
  await expect(page.locator('#detail-name')).toHaveText('Demo Tape');
  await expect(page.locator('#ua-report')).toBeVisible();
});

test('signed out: creating asks you to sign in', async ({ page }) => {
  await start(page);
  await page.evaluate(() => { window.__auth = 0; Cloud.openAuth = () => { window.__auth++; }; UAlbum.open(); });
  await page.fill('#ua-t', 'X'); await page.fill('#ua-a', 'Y'); await page.click('#ua-next');
  expect(await page.evaluate(() => window.__auth)).toBe(1);
});

test('unreleased records never pair with catalogue ones by name, and Listened never sends a gradient', async ({ page }) => {
  await start(page);
  const r = await page.evaluate(id => {
    const albums = { '555': { id: '555', name: 'Demo Tape', artist: 'Nobody Yet', score: 70 } };
    const songs = { '777': { id: '777', name: 'First', artist: 'Nobody Yet', albumName: 'Real', score: 6 } };
    return {
      uaToCat: findAlbumRec(albums, { id, name: 'Demo Tape', artist: 'Nobody Yet' }),
      catToUa: findAlbumRec({ [id]: { id, name: 'Demo Tape', artist: 'Nobody Yet', score: 80 } }, { id: '999', name: 'Demo Tape', artist: 'Nobody Yet' }),
      utToCat: findSongRec(songs, { id: 'ut-' + '1'.repeat(32), name: 'First', artists: [{ name: 'Nobody Yet' }] }, { id, name: 'Demo Tape', custom: true }),
      catStill: !!findSongRec(songs, { id: '888', name: 'First', artists: [{ name: 'Nobody Yet' }] }, null)
    };
  }, 'ua-' + 'a'.repeat(32));
  expect(r).toEqual({ uaToCat: null, catToUa: null, utToCat: null, catStill: true });
  const sent = [];
  await page.route('**/rest/v1/album_listens**', route => { sent.push(route.request().postDataJSON()); route.fulfill({ json: [] }); });
  await page.evaluate(() => { Cloud.getUser = () => ({ id: '00000000-0000-0000-0000-000000000001' }); Cloud.isOn = () => true; });
  await page.evaluate(id => Listened.mark({ id, name: 'Demo Tape', artist: 'Nobody Yet', art: CustomSong.art(id) }), 'ua-' + 'a'.repeat(32));
  await expect.poll(() => sent.length).toBeGreaterThan(0);
  expect([].concat(sent[0])[0].art).toBeNull();
});
