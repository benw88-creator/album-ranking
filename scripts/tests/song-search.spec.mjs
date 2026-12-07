import { test, expect, start, UI2 } from './fixtures.mjs';

// Rate search finds songs (1.01): the Albums / Songs switch, one catalogue call of the chosen kind, song rows
// with sleeve + artist + album, a song opens the same Rate sheet on the /10 scale, saves through saveSong,
// a rated song shows its score in the results, a re-rate updates the same record (also when the result
// carries another catalogue's id), no signed clip url is kept, and album search is unchanged.
const TRACKS = [
  { id: '9001', name: 'Pink + White', artists: [{ id: '7', name: 'Frank Ocean' }], preview_url: 'https://cdn.test/clip.mp3?hdnea=exp=1', album: { id: '555', name: 'Blonde', images: [{ url: '/assets/icons/icon-512.png', width: 500, height: 500 }] } },
  { id: '9002', name: 'Nights', artists: [{ id: '7', name: 'Frank Ocean' }], preview_url: 'https://cdn.test/clip2.mp3?hdnea=exp=1', album: { id: '555', name: 'Blonde', images: [{ url: '/assets/icons/icon-512.png', width: 500, height: 500 }] } },
  { id: '9003', name: 'Nights', artists: [{ id: '7', name: 'Frank Ocean' }], album: { id: '556', name: 'Blonde (Deluxe)', images: [] } }
];
const KARAOKE = { id: '9100', name: 'Pink + White (Karaoke Version)', artists: [{ id: '8', name: 'ZZang KARAOKE' }], album: { id: '700', name: 'Karaoke Hits', images: [] } };

async function boot(page) {
  await start(page);
  const calls = [];
  await page.route('**/api/catalogue**', route => {
    const u = new URL(route.request().url());
    if ((u.searchParams.get('path') || '').includes('search')) {
      calls.push(u.searchParams.get('type'));
      if (u.searchParams.get('type') === 'track') return route.fulfill({ json: { tracks: { items: [TRACKS[0], KARAOKE, TRACKS[1], TRACKS[2]] } } });
    }
    return route.fallback();
  });
  await page.evaluate(() => goToView('rate'));
  await expect(page.locator('#view-rate #search-seg')).toBeVisible();
  await expect(page.locator('#search-input')).toBeEnabled();
  return calls;
}

test('Songs search: rows, rate out of 10, chip, re-rate updates the same record', async ({ page }, info) => {
  const calls = await boot(page);
  await page.locator('#search-seg [data-stype="track"]').click();
  await expect(page.locator('#search-seg [data-stype="track"]')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#search-input')).toHaveAttribute('placeholder', /songs/i);
  await page.locator('#search-input').fill('frank ocean');
  const rows = page.locator('#suggestions .suggestion.is-song');
  await expect(rows).toHaveCount(3);                       // the deluxe duplicate of "Nights" is folded
  await expect(rows.first().locator('.s-name')).toHaveText('Pink + White');
  await expect(rows.nth(1).locator('.s-name')).toHaveText('Nights');               // the karaoke cover sinks below the real recordings
  await expect(rows.nth(2).locator('.s-name')).toHaveText('Pink + White (Karaoke Version)');
  await expect(rows.first().locator('.s-artist')).toHaveText('Frank Ocean · Blonde');
  expect(calls).toEqual(['track']);                        // one call, the chosen kind only
  // no signed clip url anywhere a result is kept
  expect(await page.evaluate(() => JSON.stringify(suggestions))).not.toContain('hdnea');
  await page.screenshot({ path: info.outputPath('song-results.png') });

  await rows.first().click();
  await expect(page.locator('#rs-modal')).toHaveClass(/open/);
  await expect(page.locator('#rs-panel .rs-h')).toHaveText('Rate song');
  await expect(page.locator('#rs-panel .rs-score small')).toHaveText('/10');
  await expect(page.locator('#rs-range')).toHaveAttribute('max', '10');
  await expect(page.locator('#rs-range')).toHaveAttribute('min', '1');
  await expect(page.locator('#rs-note')).toHaveCount(0);   // songs keep no note: no field that would drop one
  await expect(page.locator('#rs-later')).toHaveCount(0);  // the shortlist holds albums
  await expect(page.locator('#rs-open')).toHaveCount(1);
  await page.screenshot({ path: info.outputPath('song-sheet.png') });
  await page.locator('#rs-panel .rs-step[data-d="1"]').click();   // 7 -> 8
  await page.locator('#rs-panel .rs-step[data-d="1"]').click();   // 8 -> 9
  await page.locator('#rs-panel .rs-step[data-d="1"]').click();   // 9 -> 10
  await page.locator('#rs-panel .rs-step[data-d="1"]').click();   // stays 10
  await expect(page.locator('#rs-n')).toHaveText('10');
  await page.locator('#rs-save').click();
  await expect(page.locator('#rs-modal')).not.toHaveClass(/open/);
  let songs = await page.evaluate(() => loadSongs());
  expect(Object.keys(songs)).toEqual(['9001']);
  expect(songs['9001']).toMatchObject({ name: 'Pink + White', artist: 'Frank Ocean', albumId: '555', albumName: 'Blonde', score: 10 });
  expect(JSON.stringify(songs)).not.toContain('hdnea');

  // the results stayed open and now say what you gave it
  await expect(rows.first().locator('.s-tag.s-mine')).toHaveText('10');
  await expect(rows.nth(1).locator('.s-tag.s-mine')).toHaveCount(0);
  await expect(rows.nth(2).locator('.s-tag.s-mine')).toHaveCount(0);   // a cover is a different song
  await page.screenshot({ path: info.outputPath('song-rated.png') });

  // re-rate: the sheet opens on the old score, the history pill knows it, and the record is updated in place
  await rows.first().click();
  await expect(page.locator('#rs-n')).toHaveText('10');
  await expect(page.locator('#rs-hist')).toHaveText('You gave it 10');
  await page.locator('#rs-panel .rs-step[data-d="-1"]').click();
  await expect(page.locator('#rs-save')).toHaveText('Change to 9');
  await page.locator('#rs-save').click();
  songs = await page.evaluate(() => loadSongs());
  expect(Object.keys(songs)).toEqual(['9001']);
  expect(songs['9001'].score).toBe(9);
  expect(songs['9001'].history.map(h => h.s ?? h.score ?? h)).toHaveLength(2);

  // the same song under another catalogue's id (Apple am…) is recognised and re-rated in place, never a second record
  await page.evaluate(() => RateSheet.open({ kind: 'song', id: 'am123', name: 'Pink + White', artists: [{ name: 'Frank Ocean' }], artist: 'Frank Ocean', art: '', album: { id: 'am9', name: 'Blonde', art: '', artist: 'Frank Ocean' } }));
  await expect(page.locator('#rs-n')).toHaveText('9');
  await page.locator('#rs-save').click();
  expect(Object.keys(await page.evaluate(() => loadSongs()))).toEqual(['9001']);
});

test('Song preview asks for that track, not the album opener; Open album goes to its album', async ({ page }) => {
  await boot(page);
  await page.evaluate(() => {
    window.__pv = [];
    VinalAudio.prime = () => {};
    VinalAudio.play = (t) => { window.__pv.push(t); return Promise.resolve(true); };
    VinalAudio.stop = () => {};
  });
  await page.locator('#search-seg [data-stype="track"]').click();
  await page.locator('#search-input').fill('frank ocean');
  await page.locator('#suggestions .suggestion.is-song').nth(1).click();
  await page.locator('#rs-play').click();
  const asked = await page.evaluate(() => window.__pv[0]);
  expect(asked).toMatchObject({ artist: 'Frank Ocean', title: 'Nights', album: 'Blonde', albumId: '555' });
  await page.locator('#rs-open').click();
  await expect(page.locator('#detail-name')).toHaveText('Blonde');
});

test('Album search is unchanged, and switching kind re-runs the query', async ({ page }) => {
  const calls = await boot(page);
  await expect(page.locator('#search-seg [data-stype="album"]')).toHaveAttribute('aria-selected', 'true');
  await page.locator('#search-input').fill('record');
  await expect(page.locator('#suggestions .suggestion')).toHaveCount(12);
  await expect(page.locator('#suggestions .suggestion.is-song')).toHaveCount(0);
  await page.locator('#search-seg [data-stype="track"]').click();
  await expect(page.locator('#suggestions .suggestion.is-song')).toHaveCount(3);
  await page.locator('#search-seg [data-stype="album"]').click();     // cached: no third call
  await expect(page.locator('#suggestions .suggestion')).toHaveCount(12);
  expect(calls).toEqual(['album', 'track']);
  // an album result still opens the album Rate sheet on /100
  await page.locator('#suggestions .suggestion').first().click();
  await expect(page.locator('#rs-panel .rs-score small')).toHaveText('/100');
  await expect(page.locator('#rs-note')).toHaveCount(1);
});
