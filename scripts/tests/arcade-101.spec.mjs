// VINALL 1.01 Arcade regressions (owner 2026-12-07): games show the record's
// sleeve with its album and artist (as approved in 1.00), Cover Fire never
// deals a question that prints its own answer, Tracklist never lists the
// title track, and Apple's badge is never wrapped in a second capsule.
import { test, expect, start } from './fixtures.mjs';
import { fileURLToPath } from 'node:url';
const ART = 'https://is1-ssl.mzstatic.com/image/thumb/Music/v4/album/100x100bb.jpg';

function appleRoutes(page) {
  return Promise.all([
    page.route('https://is1-ssl.mzstatic.com/**', r => r.fulfill({ path: fileURLToPath(new URL('../../assets/icons/icon-512.png', import.meta.url)) })),
    page.route('https://itunes.apple.com/**', r => {
      const u = new URL(r.request().url());
      // "<artist> <album>": offer every split, so the app's own match picks the right one.
      const words = (u.searchParams.get('term') || 'Record').split(' ');
      const results = words.slice(1).map((_, i) => ({ wrapperType: 'collection', collectionType: 'Album', collectionId: 111 + i, collectionName: words.slice(i + 1).join(' '), artistId: 7 + i, artistName: words.slice(0, i + 1).join(' '), artworkUrl100: ART, trackCount: 10, releaseDate: '2000-01-01T07:00:00Z', collectionViewUrl: 'https://music.apple.com/gb/album/x/' + (111 + i) }));
      return r.fulfill({ json: { resultCount: results.length, results } });
    })
  ]);
}

test('Cover Fire: no question prints its own answer, and give-away artist lines wait for the reveal', async ({ page }) => {
  await start(page);
  const res = await page.evaluate(() => {
    const w = x => ' ' + String(x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim() + ' ';
    const has = (a, b) => !!w(b).trim() && w(a).includes(w(b));
    const bad = []; let songs = 0;
    for (let seed = 1; seed <= 600; seed++) Blitz.build(seed * 7919, {}).forEach(q => {
      if (!q) return;
      const right = q.choices[q.correct];
      const m = q.prompt.match(/^Which one is (NOT )?by (.+)\?$/), s = q.prompt.match(/“(.+)”/);
      if (m && !q.hideArtist) bad.push('artist visible: ' + q.prompt);
      if (m && !m[1] && has(right.name, m[2])) bad.push(q.prompt + ' -> ' + right.name);
      if (m && m[1] && q.choices.some((c, i) => i !== q.correct && has(c.name, m[2]))) bad.push(q.prompt + ' names itself');
      if (s) {
        songs++;
        if (has(right.name, s[1]) || has(s[1], right.name) || has(right.name, q.note)) bad.push(q.prompt + ' -> ' + right.name);
        if (!q.hideArtist && q.choices.some(c => c.artist !== q.note)) bad.push('song artist visible: ' + q.prompt);
      }
    });
    return { bad, songs };
  });
  expect(res.bad).toEqual([]);
  expect(res.songs).toBeGreaterThan(300);   // song-to-album rounds are still dealt
});

test('Cover Fire in the Apple build shows Apple sleeves labelled with album and artist', async ({ page }) => {
  await appleRoutes(page);
  await page.addInitScript(() => localStorage.setItem('vinall_rights', 'apple'));
  await start(page);
  await page.waitForFunction(() => window.Rights && Rights.ON);
  await page.evaluate(() => { goToView('games'); document.querySelector('#blitz-card').click(); });
  await page.locator('#blitz-solo').click();
  const pick = page.locator('#blitz-grid .bl-pick').first();
  await expect(pick).toBeVisible();
  await expect(page.locator('#blitz-grid')).toHaveClass(/show-names/);
  await expect(page.locator('#blitz-grid')).not.toHaveClass(/hide-names/);
  await expect(pick.locator('img')).toHaveAttribute('src', /mzstatic\.com/, { timeout: 15000 });
  await expect(pick.locator('.bl-pick-nm')).toBeVisible();
  expect((await pick.locator('.bl-pick-nm').textContent()).trim().length).toBeGreaterThan(0);
  expect(await pick.evaluate(b => b.classList.contains('no-art'))).toBe(false);
});

test('Guess from Tracklist never lists a track carrying the album name', async ({ page }) => {
  await start(page);
  const listed = await page.evaluate(async () => {
    const res = await fetch('/index.html').then(r => r.text());
    const fn = res.match(/function tlWords\(x\)\{[^\n]*\}\n\s*function tlGivesAway\(t,album\)\{[^\n]*\}/)[0];
    const f = new Function(fn + '; return tlGivesAway;')();
    return ['Karma Police', 'Lull', 'Climbing Up the Walls', 'Karma Police (Live)', 'Police'].filter(t => !f(t, 'Karma Police'))
      .concat(['Air', 'Fair Game'].filter(t => !f(t, 'Moon Safari')));
  });
  expect(listed).toEqual(['Lull', 'Climbing Up the Walls', 'Air', 'Fair Game']);
});

test('the album page shows Apple\'s badge alone, with no second outlined capsule', async ({ page }) => {
  await appleRoutes(page);
  await page.addInitScript(() => localStorage.setItem('vinall_rights', 'apple'));
  await start(page);
  await page.waitForFunction(() => window.Rights && Rights.ON);
  await page.evaluate(() => openAlbum({ id: 'am111', name: 'Blonde', artist: 'Frank Ocean', images: [{ url: 'https://is1-ssl.mzstatic.com/image/thumb/Music/v4/album/100x100bb.jpg' }] }));
  const badge = page.locator('#detail-spotify.am-badge');
  await expect(badge).toBeVisible();
  const st = await badge.evaluate(a => { const s = getComputedStyle(a); return [s.borderTopWidth, s.paddingLeft, s.backgroundColor, s.boxShadow]; });
  expect(st).toEqual(['0px', '0px', 'rgba(0, 0, 0, 0)', 'none']);
  await expect(badge.locator('img')).toHaveAttribute('src', '/assets/apple-music-badge.svg');
});
