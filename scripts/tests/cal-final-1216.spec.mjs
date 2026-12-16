// VINALL 1.0.2 final Calendar fixes (2026-12-16, from the physical iPhone).
// - A day's preview plays its own recording by id ("All That" by Mac Miller said "No preview":
//   Apple's search by name never returns it; the lookup by id does).
// - The day's sleeve, title and album open the album page (found by id first); Back returns to the day.
// - Month -> Song of the Day -> Back keeps the month page itself and its scroll (no rebuild, no flash).
// - Month recap preview shows sleeves; day and month share cards carry the Apple sleeve under Rights
//   (resolved before export, untainted canvas), and stay VINALL-drawn on the web (Deezer).
// - The intro shows the person's own records, square.
import { test, expect, start, settled } from './fixtures.mjs';
import { fileURLToPath } from 'node:url';
test.use({ timezoneId: 'Europe/London' });

const PNG = fileURLToPath(new URL('../../assets/icons/icon-512.png', import.meta.url));
const ART = 'https://is1-ssl.mzstatic.com/image/thumb/Music/v4/ilt/600x600bb.jpg';
const CLIP = 'https://audio-ssl.itunes.apple.com/all-that.m4a';
const AT = '2026-12-16T19:00:00Z';
const TODAY = '2026-12-16';
const SONG = { id: 'am1868', name: 'All That (feat. Bun B)', artist: 'Mac Miller', album: 'I Love Life, Thank You' };

async function apple(page) {
  await page.route('https://is1-ssl.mzstatic.com/**', r => r.fulfill({ path: PNG, headers: { 'access-control-allow-origin': '*' } }));
  await page.route('https://itunes.apple.com/**', r => {
    const u = new URL(r.request().url());
    const collection = { wrapperType: 'collection', collectionType: 'Album', collectionId: 555, collectionName: 'I Love Life, Thank You', artistId: 7, artistName: 'Mac Miller', artworkUrl100: ART.replace('600x600', '100x100'), trackCount: 1, releaseDate: '2026-01-01T00:00:00Z', collectionViewUrl: 'https://music.apple.com/gb/album/x/555' };
    const song = { ...collection, wrapperType: 'track', kind: 'song', trackId: 1868, trackName: 'All That (feat. Bun B)', trackNumber: 1, discNumber: 1, trackTimeMillis: 200000, previewUrl: CLIP, trackViewUrl: 'https://music.apple.com/gb/song/1868' };
    const other = { ...song, trackId: 42, trackName: 'Circles', collectionName: 'Circles', collectionId: 99, previewUrl: 'https://audio-ssl.itunes.apple.com/circles.m4a' };
    let results = [other];   // a search by name never finds it (as on the device)
    if (u.pathname === '/lookup') results = u.searchParams.get('id') === '1868' ? [song] : [collection, song];
    return r.fulfill({ json: { resultCount: results.length, results } });
  });
}
async function boot(page, { rights = true, cal, intro = true, crate = null } = {}) {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({ width: 393, height: 852 });
  await page.clock.setFixedTime(new Date(AT));
  if (rights) await apple(page);
  await page.addInitScript(({ rights, cal, intro }) => {
    if (rights) localStorage.setItem('vinall_rights', 'apple');
    localStorage.setItem('crate_onboard_v1', JSON.stringify({ done: true, at: Date.now() }));
    if (cal) localStorage.setItem('crate_calendar_v1', JSON.stringify(cal));
    if (intro) localStorage.setItem('crate_cal_local_v1', JSON.stringify({ intro: 1, pd: 'x', pw: 'x' }));
    // Record what the Calendar asks the audio seam for.
    document.addEventListener('DOMContentLoaded', () => {
      const A = window.VinalAudio; if (!A) return;
      window.__plays = [];
      const p = A.play;
      A.play = function (t, s, o) { window.__plays.push({ t, o: o || null }); return o && o.clip ? Promise.resolve(true) : p.apply(this, arguments); };
    });
  }, { rights, cal, intro });
  await start(page, { seeded: !crate });
  if (crate) { await page.evaluate(c => { localStorage.setItem('crate_albums_v1', JSON.stringify(c)); }, crate); await page.reload(); await page.waitForFunction(() => window.Cal); }
  await page.waitForFunction(() => window.Cal);
  return errors;
}
function diary(n, song = SONG) {
  const d = {};
  for (let i = 0; i < n; i++) { const k = '2026-12-' + String(16 - i).padStart(2, '0'); d[k] = { s: i ? { id: 'am' + (2000 + i), name: 'Song ' + i, artist: 'Artist ' + i, art: ART } : song, mood: i % 2 ? 'calm' : null, at: 1000 + i }; }
  return { v: 1, d, w: {}, m: {}, r: {} };
}

test('preview plays the day\'s own recording by its Apple id, never "No preview"', async ({ page }) => {
  const errors = await boot(page, { cal: diary(1) });
  const lookups = []; page.on('request', r => { if (r.url().includes('itunes.apple.com/lookup')) lookups.push(new URL(r.url()).searchParams.get('id')); });
  await page.evaluate(d => Cal.open('day', d), TODAY);
  await page.locator('.cal-pg-day [data-cal="play"]').click();
  await expect.poll(() => page.evaluate(() => window.__plays.length)).toBeGreaterThan(0);
  const p = await page.evaluate(() => window.__plays[0]);
  expect(p.o && p.o.clip && p.o.clip.url).toBe(CLIP);
  expect(lookups).toContain('1868');
  await expect(page.locator('.cal-pg-day [data-cal="play"]')).toHaveClass(/is-playing/);
  expect(errors).toEqual([]);
});

test('web: a Deezer id plays its own clip from the server track route', async ({ page }) => {
  const DZ = 'https://cdnt-preview.dzcdn.net/api/1/1/a/b/c/0/all-that.mp3';
  await page.route('**/api/catalogue?path=track*', r => r.fulfill({ json: { id: '3596369012', name: 'All That (feat. Bun B)', preview_url: DZ, duration_ms: 200000, album: { id: '777', name: 'I Love Life, Thank You', images: [] }, source: 'deezer' } }));
  await boot(page, { rights: false, cal: diary(1, { ...SONG, id: '3596369012' }) });
  await page.evaluate(d => Cal.open('day', d), TODAY);
  await page.locator('.cal-pg-day [data-cal="play"]').click();
  await expect.poll(() => page.evaluate(() => window.__plays.length)).toBeGreaterThan(0);
  expect(await page.evaluate(() => window.__plays[0].o.clip.url)).toBe(DZ);
});

test('sleeve, title and album open the album page by id; Back returns to the same day page', async ({ page }) => {
  const errors = await boot(page, { cal: diary(3) });
  await page.evaluate(() => goToView('home'));
  await page.evaluate(() => Cal.open('month'));
  await page.locator('.cal-sotd-main').click();
  await expect(page.locator('#cal')).toHaveAttribute('data-s', 'day');
  const dayPg = await page.evaluate(() => { const p = document.querySelector('#cal .cal-pg-day:not(.parked)'); p.__mark = 1; return true; });
  for (const sel of ['.cal-rec', '.cal-dt h2 .cal-dt-a', '.cal-dt-al']) {
    await page.locator('#cal .cal-pg-day ' + sel).click();
    await expect.poll(() => page.evaluate(() => window.currentMode)).toBe('album-detail');
    expect(await page.evaluate(() => currentAlbum && currentAlbum.id)).toBe('am555');
    await expect(page.locator('#cal')).toHaveClass(/away/);
    expect(await page.evaluate(() => document.documentElement.classList.contains('cal-on'))).toBe(false);
    await page.evaluate(() => history.back());
    await expect(page.locator('#cal')).not.toHaveClass(/away/);
    await expect(page.locator('#cal')).toHaveAttribute('data-s', 'day');
    expect(await page.evaluate(() => !!document.querySelector('#cal .cal-pg-day:not(.parked)').__mark)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.classList.contains('cal-on'))).toBe(true);
  }
  expect(dayPg).toBe(true);
  // Back from the Calendar's root still closes it, and a fresh open after leaving works.
  await page.locator('.cal-back').click();
  await expect(page.locator('#cal')).toHaveAttribute('data-s', 'month');
  expect(errors).toEqual([]);
});

test('no album found: the Calendar stays where it is and says so', async ({ page }) => {
  await boot(page, { cal: diary(1, { id: 'x1', name: 'Nowhere', artist: 'Nobody' }) });
  await page.route('**/api/catalogue*', r => r.fulfill({ json: { tracks: { items: [] }, albums: { items: [] } } }));
  await page.evaluate(() => goToView('home'));
  await page.evaluate(d => Cal.open('day', d), TODAY);
  await page.locator('.cal-rec').click();
  await expect(page.getByText('Couldn’t find that song’s album just now').first()).toBeVisible();
  await expect(page.locator('#cal')).not.toHaveClass(/away/);
  expect(await page.evaluate(() => window.currentMode)).toBe('home');
});

test('month -> Song of the Day -> Back keeps the month page itself and its scroll', async ({ page }) => {
  const errors = await boot(page, { cal: diary(14) });
  await page.setViewportSize({ width: 375, height: 667 });
  await page.evaluate(() => Cal.open('month'));
  await settled(page);
  const blank0 = await page.evaluate(() => [...document.querySelectorAll('#cal .cal-pg-month .cal-c-on img')].filter(i => /sleeve-blank/.test(i.src)).length);
  await page.evaluate(() => { const b = document.querySelector('#cal .cal-body'); document.querySelector('#cal .cal-pg-month').__mark = 1; b.scrollTop = b.scrollHeight; });
  const y0 = await page.evaluate(() => document.querySelector('#cal .cal-body').scrollTop);
  expect(y0).toBeGreaterThan(20);
  await page.locator('.cal-sotd-main').click();
  await expect(page.locator('#cal')).toHaveAttribute('data-s', 'day');
  expect(await page.evaluate(() => document.querySelector('#cal .cal-body').scrollTop)).toBe(0);
  // The month waits behind, laid out, out of the scroll height.
  expect(await page.evaluate(() => { const m = document.querySelector('#cal .cal-pg-month'), b = document.querySelector('#cal .cal-body'), d = document.querySelector('#cal .cal-pg-day');
    return [m.classList.contains('parked'), getComputedStyle(m).visibility, b.scrollHeight <= Math.max(b.clientHeight, d.offsetHeight) + 1]; })).toEqual([true, 'hidden', true]);
  await page.locator('.cal-back').click();
  await expect(page.locator('#cal')).toHaveAttribute('data-s', 'month');
  const after = await page.evaluate(() => { const m = document.querySelector('#cal .cal-pg-month:not(.gone)'); const imgs = [...m.querySelectorAll('.cal-c-on img')];
    return { same: !!m.__mark, y: document.querySelector('#cal .cal-body').scrollTop, still: m.classList.contains('still'), pages: document.querySelectorAll('#cal .cal-pg:not(.gone):not(.parked)').length,
      running: m.getAnimations({ subtree: true }).filter(a => a.playState === 'running').length, blank: imgs.filter(i => /sleeve-blank/.test(i.src)).length }; });
  expect(after).toEqual({ same: true, y: y0, still: true, pages: 1, running: 0, blank: blank0 });
  // A change underneath (mood saved elsewhere) redraws the month in place, at the same offset.
  await page.locator('.cal-sotd-main').click();
  await page.evaluate(d => { const o = JSON.parse(localStorage.getItem('crate_calendar_v1')); o.d[d].mood = 'euphoric'; o.d[d].at = Date.now(); localStorage.setItem('crate_calendar_v1', JSON.stringify(o)); }, TODAY);
  await page.locator('.cal-back').click();
  expect(await page.evaluate(() => [document.querySelector('#cal .cal-body').scrollTop, !!document.querySelector('#cal .cal-pg-month:not(.gone)').__mark])).toEqual([y0, false]);
  expect(errors).toEqual([]);
});

test('month recap preview shows each kept day\'s sleeve', async ({ page }) => {
  await boot(page, { cal: diary(5) });
  await page.evaluate(() => Cal.open('recap', '2026-12'));
  await expect(page.locator('.cal-mos .cal-mos-on')).toHaveCount(5);
  await expect(page.locator('.cal-mos .cal-mos-on img')).toHaveCount(5);
  await expect.poll(() => page.evaluate(() => [...document.querySelectorAll('.cal-mos .cal-mos-on img')].every(i => i.complete && i.naturalWidth > 0 && /mzstatic/.test(i.src)))).toBe(true);
});

// The centre of the sleeve on the day card, and the month card, compared with the drawn-only cards.
test('share cards: Apple sleeve drawn under Rights, resolved before export, exportable', async ({ page }) => {
  await boot(page, { cal: diary(4) });
  const r = await page.evaluate(async ({ d }) => {
    const px = (c, x, y) => Array.from(c.getContext('2d').getImageData(x, y, 1, 1).data);
    const im = await new Promise(res => { const i = new Image(); i.onload = () => res(i); i.src = '/assets/icons/icon-512.png'; });
    const ref = document.createElement('canvas'); ref.width = ref.height = 620; ref.getContext('2d').drawImage(im, 0, 0, 620, 620);
    const day = await Cal._t.card('day', d), plain = Cal._t.draw('day', d), month = await Cal._t.card('month', '2026-12'), plainM = Cal._t.draw('month', '2026-12');
    const blob = await new Promise(res => day.toBlob(res, 'image/png'));
    return { art: px(day, 540, 900), want: px(ref, 310, 310), plain: px(plain, 540, 900), blob: blob && blob.size, monthDiff: (() => { const a = month.getContext('2d').getImageData(0, 0, 1080, 1920).data, b = plainM.getContext('2d').getImageData(0, 0, 1080, 1920).data; let n = 0; for (let i = 0; i < a.length; i += 4) if (a[i] !== b[i]) n++; return n; })() };
  }, { d: TODAY });
  expect(r.art).toEqual(r.want);           // the sleeve, unaltered, at the card's centre
  expect(r.art).not.toEqual(r.plain);      // not the vinyl
  expect(r.blob).toBeGreaterThan(10000);   // the canvas exports (not tainted)
  expect(r.monthDiff).toBeGreaterThan(20000);
  // Apple's badge, unaltered, under the courtesy line on a card that carries a sleeve; none on a drawn card.
  const badge = await page.evaluate(async d => {
    const c = await Cal._t.card('day', d), p = Cal._t.draw('day', d), w = 52 * 140.62 / 41;
    const a = c.getContext('2d').getImageData(540 - w / 2, 1826, w, 52).data, b = p.getContext('2d').getImageData(540 - w / 2, 1826, w, 52).data;
    let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) > 40) n++; return n;
  }, TODAY);
  expect(badge).toBeGreaterThan(300);
});

test('under Rights a Deezer or Spotify sleeve kept with a record is never requested', async ({ page }) => {
  const foreign = []; page.on('request', q => { if (/dzcdn\.net|i\.scdn\.co/.test(q.url())) foreign.push(q.url()); });
  const crate = {};
  for (let i = 0; i < 5; i++) crate['r' + i] = { id: 'r' + i, name: 'Record ' + i, artist: 'Artist ' + i, score: 90 - i, art: i % 2 ? 'https://i.scdn.co/image/ab67616d0000b273' + i : 'https://cdn-images.dzcdn.net/images/cover/' + i + '/500x500.jpg' };
  await boot(page, { intro: false, crate, cal: diary(1, { ...SONG, art: 'https://cdn-images.dzcdn.net/images/cover/x/500x500.jpg' }) });
  await page.evaluate(() => Cal.open());
  await expect(page.locator('.cal-intro-stack .cal-intro-it')).toHaveCount(5);
  await page.locator('[data-cal="look"]').click();
  await page.evaluate(d => Cal.open('day', d), TODAY);
  await page.waitForTimeout(800);
  expect(await page.evaluate(() => [...document.querySelectorAll('#cal img')].filter(i => /dzcdn|scdn/.test(i.src)).length)).toBe(0);
  expect(foreign).toEqual([]);
});

test('an album id from the other catalogue is ignored; a tab tap from the album page closes the Calendar', async ({ page }) => {
  await boot(page, { cal: diary(1, { ...SONG, albumId: '302127' }) });
  await page.evaluate(() => goToView('home'));
  await page.evaluate(() => Cal.open('month'));
  await page.locator('.cal-sotd-main').click();
  await page.locator('#cal .cal-pg-day .cal-rec').click();
  await expect.poll(() => page.evaluate(() => window.currentMode)).toBe('album-detail');
  expect(await page.evaluate(() => currentAlbum.id)).toBe('am555');   // found by the recording's Apple id, not the Deezer album id
  await page.locator('#modes button[data-mode="home"]').click();
  await expect.poll(() => page.evaluate(() => window.currentMode)).toBe('home');
  await page.waitForTimeout(400);
  await expect(page.locator('#cal')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.classList.contains('cal-on'))).toBe(false);
  // The Calendar opens fresh afterwards.
  await page.evaluate(() => Cal.open());
  await expect(page.locator('#cal')).toHaveAttribute('data-s', 'month');
});

test('web: share cards stay VINALL-drawn and request no sleeve', async ({ page }) => {
  await boot(page, { rights: false, cal: diary(2) });
  const art = []; page.on('request', q => { if (/mzstatic|dzcdn/.test(q.url())) art.push(q.url()); });
  const same = await page.evaluate(async d => { const a = await Cal._t.card('day', d), b = Cal._t.draw('day', d); return a.toDataURL() === b.toDataURL(); }, TODAY);
  expect(same).toBe(true);
  expect(art).toEqual([]);
});

test('intro shows your own records as square sleeves', async ({ page }) => {
  await boot(page, { intro: false });
  await page.evaluate(() => Cal.open());
  await expect(page.locator('.cal-intro-stack .cal-intro-it img')).toHaveCount(5);
  expect(await page.locator('.cal-intro-sl').first().evaluate(e => getComputedStyle(e).borderTopLeftRadius)).toBe('12px');
  await expect(page.locator('.cal-intro-disc')).toHaveCount(0);
});
