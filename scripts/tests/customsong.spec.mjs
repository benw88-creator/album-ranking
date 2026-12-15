import { test, expect, start } from './fixtures.mjs';
// Unreleased songs are public (1.0.2): created through unreleased_song_create (stubbed here, folding
// title+artist like the server), found through unreleased_song_search, rated in VINALL's one rating sheet.
const fold = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/^the\s+/, '').replace(/[^a-z0-9]+/g, '');
async function stub(page, { taken = {} } = {}) {
  const calls = [], rows = { ...taken };
  await page.route('**/rest/v1/rpc/unreleased_song_*', async r => {
    const name = new URL(r.request().url()).pathname.split('/').pop(), b = r.request().postDataJSON() || {};
    calls.push({ name, body: b });
    if (name === 'unreleased_song_create') {
      const k = fold(b.p_artist) + '|' + fold(b.p_title), had = rows[k];
      rows[k] = had || 'us-' + (Object.keys(rows).length + 1).toString(16).padStart(32, '0');
      return r.fulfill({ json: [{ id: rows[k], created: !had }] });
    }
    if (name === 'unreleased_song_search') return r.fulfill({ json: /ghost/i.test(b.p_query) ? [
      { id: 'us-' + 'c'.repeat(32), title: 'Ghost Demo', artist: 'Nobody Yet', artist_id: '', album_id: null, album_title: null },
      { id: 'ut-' + 'd'.repeat(32), title: 'Ghost Demo Two', artist: 'Nobody Yet', artist_id: '', album_id: 'ua-' + 'e'.repeat(32), album_title: 'ZZ Tape' }] : [] });
    r.fulfill({ json: null });
  });
  return calls;
}
async function signedIn(page) { await page.evaluate(() => { Cloud.isOn = () => true; Cloud.getUser = () => ({ id: '00000000-0000-0000-0000-000000000001' }); }); }
async function rate(page, v) {
  await expect(page.locator('#rs-modal')).toHaveClass(/open/);
  await expect(page.locator('#rs-play')).toHaveCount(0);           // no audio: no Preview
  await expect(page.locator('#rs-panel .am-badge')).toHaveCount(0); // no store badge
  await expect(page.locator('#rs-open')).toHaveCount(0);           // no album page to open
  await expect(page.locator('#rs-report')).toBeVisible();          // public: reportable
  expect(await page.locator('#rs-panel .rs-art').getAttribute('src')).toMatch(/^data:image\/svg\+xml/);
  await page.locator('#rs-range').fill(String(v));
  await page.click('#rs-save');
  await expect(page.locator('#rs-modal')).not.toHaveClass(/open/);
}
async function add(page, title, artist) {
  await page.evaluate(() => CustomSong.open()); await expect(page.locator('#cs-t')).toBeFocused();
  await page.fill('#cs-t', title); await page.fill('#cs-a', artist); await page.click('#cs-next');
}
test('unreleased song: published, kept as typed, dupes never added twice, same title by another artist is separate', async ({ page }) => {
  await start(page, { seeded: true });
  await page.route('**/api/catalogue**', r => r.fulfill({ json: { artists: { items: [] }, tracks: { items: [] } } }));
  const calls = await stub(page, { taken: { [fold('Someone Old') + '|' + fold('Their Song')]: 'us-' + 'f'.repeat(32) } });
  await signedIn(page);
  const n0 = await page.evaluate(() => Object.keys(loadSongs()).length);
  await add(page, 'Intro (demo)', 'Nobody Yet');
  await expect(page.locator('#rs-panel .rs-why')).toContainText('kept as typed');
  await expect(page.locator('#rs-title')).toHaveText('Intro (demo)');
  expect(calls.find(c => c.name === 'unreleased_song_create').body).toEqual({ p_title: 'Intro (demo)', p_artist: 'Nobody Yet', p_artist_id: '' });
  await rate(page, 8);
  const s = await page.evaluate(() => Object.values(loadSongs()).find(x => x.custom));
  expect(s.id).toMatch(/^us-/); expect(s.score).toBe(8); expect(s.artist).toBe('Nobody Yet'); expect(s.custom).toBe(true);
  expect(s.albumId).toBe('cs_unreleased'); expect(s.art).toMatch(/^data:image\/svg\+xml/);
  // your own duplicate (different case/punctuation): the sheet on your record, no second copy, no new call
  const before = calls.length;
  await add(page, 'intro demo', 'NOBODY yet');
  await expect(page.locator('#rs-save')).toHaveText('Still 8');
  await rate(page, 9);
  expect(calls.length).toBe(before);
  expect(await page.evaluate(() => Object.values(loadSongs()).filter(x => x.custom).map(x => x.score))).toEqual([9]);
  // someone else's song: theirs is rated, not a copy
  await add(page, 'their song', 'someone old');
  await expect(page.locator('#rs-title')).toHaveText('their song');
  await rate(page, 6);
  expect(await page.evaluate(() => !!loadSongs()['us-' + 'f'.repeat(32)])).toBe(true);
  // same title, different artist: its own entry
  await add(page, 'Intro (demo)', 'Someone Else'); await rate(page, 5);
  expect(await page.evaluate(() => Object.keys(loadSongs()).length)).toBe(n0 + 3);
  const arts = await page.evaluate(() => [CustomSong.art('a'), CustomSong.art('b'), CustomSong.art('a')]);
  expect(arts[0]).not.toBe(arts[1]); expect(arts[0]).toBe(arts[2]);
});
test('unreleased song: signed out asks you to sign in; a catalogue song is rated as itself', async ({ page }) => {
  await start(page, { seeded: true });
  const calls = await stub(page);
  await page.evaluate(() => { window.__auth = 0; Cloud.openAuth = () => { window.__auth++; }; });
  await add(page, 'X', 'Y');
  expect(await page.evaluate(() => window.__auth)).toBe(1);
  await signedIn(page);
  // fixtures: 'Song 100-0' by 'Test Artist' is a catalogue track
  await add(page, 'song 100-0', 'test artist');
  await expect(page.locator('#rs-title')).toHaveText('Song 100-0');
  await expect(page.locator('#rs-report')).toHaveCount(0);
  expect(calls.filter(c => c.name === 'unreleased_song_create')).toHaveLength(0);
});
test('Songs search finds public unreleased songs and unreleased albums’ tracks', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await start(page);
  await stub(page);
  await page.evaluate(() => goToView('rate'));
  await page.locator('#search-seg [data-stype="track"]').click();
  await page.locator('#search-input').fill('ghost demo');
  await expect(page.locator('.suggestion', { hasText: 'Ghost Demo Two' })).toBeVisible();
  await expect(page.locator('.suggestion', { hasText: 'ZZ Tape' })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('songs-search.png') });
  await page.locator('.suggestion', { hasText: 'ZZ Tape' }).click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: test.info().outputPath('song-sheet.png') });
  await expect(page.locator('#rs-modal')).toHaveClass(/open/);
  await expect(page.locator('#rs-play')).toHaveCount(0);
  await expect(page.locator('#rs-open')).toBeVisible();            // an album track links to its album
  await page.locator('#rs-range').fill('7'); await page.click('#rs-save');
  const s = await page.evaluate(() => loadSongs()['ut-' + 'd'.repeat(32)]);
  expect([s.score, s.albumId, s.custom]).toEqual([7, 'ua-' + 'e'.repeat(32), true]);
});
test('songs added while private are published once in the background', async ({ page }) => {
  await start(page);
  const calls = await stub(page);
  await page.evaluate(() => {
    const songs = loadSongs(); songs.cs_old_song = { id: 'cs_old_song', name: 'Old Song', artist: 'Nobody Yet', artistId: '', albumId: 'cs_unreleased', score: 7, custom: true };
    localStorage.setItem('crate_songs_v1', JSON.stringify(songs));
  });
  await signedIn(page);
  await page.evaluate(() => CustomSong.publishLegacy());
  await page.evaluate(() => CustomSong.publishLegacy());
  const made = calls.filter(c => c.name === 'unreleased_song_create');
  expect(made.map(c => c.body.p_title)).toEqual(['Old Song']);
});
test('unreleased song: one exact catalogue match is automatic, two are a choice', async ({ page }) => {
  await start(page, { seeded: true });
  await page.route('**/api/catalogue**', r => {
    const q = new URL(r.request().url()).searchParams.get('q') || '';
    const items = /steve/i.test(q) ? [{ id: '1', name: 'Steve Lacy' }, { id: '2', name: 'Steve Lacy' }] : [{ id: '9', name: 'Tyler, The Creator' }];
    r.fulfill({ json: { artists: { items } } });
  });
  const auto = await page.evaluate(() => CustomSong.resolveArtist('tyler the creator'));
  expect(auto.kind).toBe('auto'); expect(auto.artist.id).toBe('9');
  const pick = await page.evaluate(() => CustomSong.resolveArtist('Steve Lacy'));
  expect(pick.kind).toBe('choose'); expect(pick.options.length).toBe(2);
});
