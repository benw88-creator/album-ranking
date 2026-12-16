import { fileURLToPath } from 'node:url';
// Favourites 1.01: artist, Top 3, Top 5 now, Top 10 all time, edited in place;
// Edit profile = photo, username, bio, privacy; lists + Listened under Ratings › Lists.
// UI2 only (the page is UI2's); runs in both suite modes.
import { test, expect, start } from './fixtures.mjs';

const ME = '00000000-0000-4000-8000-0000000000f5';
const SHOTS = process.env.SHOTS;
const song = (n, a = 'Song Artist') => ({ id: 's' + n, name: 'Song ' + n, artist: a, art: '/assets/icons/icon-512.png', album: 'Album ' + n });
const alb = n => ({ id: String(n), name: 'Record ' + n, artist: 'Test Artist', art: '/assets/icons/icon-512.png' });
const FULL = {
  fav_artist: { id: '42', name: 'Travis Scott', image: '/assets/icons/icon-512.png' },
  top3: [alb(100), alb(101), alb(102)],
  top_songs_now: [song(1), song(2), song(3)],
  top_songs_all: [song(11), song(12), song(13), song(14), song(15), song(16), song(17), song(18), song(19), song(20)],
  hidden_lists: ['cols:3', 'L1'],
  bio: 'Records first.'
};

async function signIn(page, extra = {}) {
  const user = { id: ME, email: 'fav@example.test', aud: 'authenticated', role: 'authenticated', user_metadata: { age_band: 'adult' } };
  const db = { row: Object.assign({ id: ME, username: 'favtester', bio: '', avatar_url: '', top3: [], top_songs_now: [], top_songs_all: [], age_band: 'adult', ratings_visibility: 'friends' }, extra), writes: [] };
  await page.route(/supabase\.co\/auth\/v1\/user/, r => r.fulfill({ json: user }));
  await page.route(/supabase\.co\/rest\/v1\/lists/, r => r.fulfill({ json: [{ id: 'L1', user_id: ME, title: 'Best Drake albums', kind: 'album', items: [alb(103)] }] }));
  await page.route(/supabase\.co\/rest\/v1\/profiles/, r => {
    const req = r.request();
    if (req.method() === 'POST' || req.method() === 'PATCH') {
      const body = JSON.parse(req.postData() || '{}');
      const b = Array.isArray(body) ? body[0] : body;
      db.writes.push(b);
      Object.assign(db.row, b);
    }
    const single = req.headers().accept?.includes('object+json');
    return r.fulfill({ json: single ? db.row : [db.row] });
  });
  await page.addInitScript(u => {
    const now = Math.floor(Date.now() / 1000);
    const session = { access_token: 'test.' + btoa(JSON.stringify({ sub: u.id, exp: now + 3600 })) + '.x', token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, refresh_token: 'test', user: u };
    localStorage.setItem('sb-cqfxyebejpkyhswolrwi-auth-token', JSON.stringify(session));
    localStorage.setItem('vinall_local_owner', u.id);
    localStorage.setItem('crate_onboard_v1', JSON.stringify({ done: true, at: Date.now(), step: 99 }));
    localStorage.setItem('vinall_ui2', '1');
  }, user);
  return db;
}
async function settle(page) {
  await page.evaluate(() => Cloud.ready);
  const gate = page.locator('#age-gate [data-band="adult"]');
  if (await gate.isVisible().catch(() => false)) await gate.click();
}
async function openFav(page) {
  await page.evaluate(() => goToView('profile'));
  await expect(page.locator('#view-profile .yd-fav')).toBeVisible({ timeout: 8000 });
  await page.locator('#view-profile .yd-fav').click();
  await expect(page.locator('#fav-body .fv')).toBeVisible({ timeout: 8000 });
}
async function pickFirst(page, q = 'Record') {
  await expect(page.locator('#ptop-modal')).toHaveClass(/open/);
  await expect(page.locator('#ptop-search')).toBeFocused();
  await page.locator('#ptop-search').fill(q);
  await results(page);
  await page.locator('#ptop-list .ptop-row').first().click();
  await expect(page.locator('#ptop-modal')).not.toHaveClass(/open/);
}
// the picker debounces and redraws: wait until its rows stop changing
async function results(page) {
  await expect(page.locator('#ptop-list .ptop-row').first()).toBeVisible();
  await page.waitForTimeout(700);
}
const last = (db, k) => [...db.writes].reverse().find(w => k in w);
const shot = (page, n) => SHOTS ? page.screenshot({ path: `${SHOTS}/fav-${n}.png` }) : null;

test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 390, height: 844 }); });

test('populated: the page holds exactly artist, Top 3, Top 5, Top 10', async ({ page }) => {
  await signIn(page, FULL);
  await start(page, { seeded: true });
  await settle(page);
  await openFav(page);
  const fv = page.locator('#fav-body');
  await expect(fv.locator('.fv-artist')).toContainText('Travis Scott');
  await expect(fv.locator('.fv-3 .fv-al:not(.fv-slot-e)')).toHaveCount(3);
  await expect(fv.locator('#fv-list-now .fv-row.sort-row')).toHaveCount(3);
  await expect(fv.locator('#fv-list-now .fv-add')).toHaveCount(1);
  await expect(fv.locator('#fv-list-all .fv-row.sort-row')).toHaveCount(10);
  await expect(fv.locator('#fv-list-all .fv-add')).toHaveCount(0);
  expect(await fv.locator('.fv-sec').count()).toBe(3);
  for (const gone of ['.pl-block', '#prof-listened', '.list-card', '.mast-grid', '.top3', '.prof-section-title']) await expect(fv.locator(gone)).toHaveCount(0);
  const over = await page.evaluate(() => [...document.querySelectorAll('#fav-body *')].filter(n => n.getBoundingClientRect().right > innerWidth + 1).length);
  expect(over).toBe(0);
  await shot(page, 'populated');
});

test('Top 3: replace, move and Open from the slot sheet; saved, and back after reload', async ({ page }) => {
  const db = await signIn(page, FULL);
  await start(page, { seeded: true });
  await settle(page);
  await openFav(page);
  await page.locator('.fv-3 .fv-al').nth(0).click();
  await expect(page.locator('#fav-sheet')).toHaveClass(/open/);
  await expect(page.locator('#fav-sheet .fv-sh-b')).toHaveText(['Replace album', 'Move down to #2', 'Open album', 'Remove']);
  await shot(page, 'sheet');
  await page.locator('#fav-sheet [data-fa="down"]').click();
  await expect.poll(() => last(db, 'top3')?.top3.map(t => t.id)).toEqual(['101', '100', '102']);
  await expect(page.locator('.fv-3 .fv-al').nth(0)).toContainText('Record 101');
  // replace #3 with a search result
  await page.locator('.fv-3 .fv-al').nth(2).click();
  await page.locator('#fav-sheet [data-fa="replace"]').click();
  await expect(page.locator('#ptop-modal')).toHaveClass(/open/);
  await expect(page.locator('#ptop-search')).toBeFocused();
  await page.locator('#ptop-search').fill('Record');
  await results(page);
  await page.locator('#ptop-list .ptop-row').nth(5).click();
  await expect.poll(() => last(db, 'top3')?.top3.map(t => t.id)).toEqual(['101', '100', '105']);
  expect(Object.keys(last(db, 'top3')).sort()).toEqual(['id', 'top3', 'updated_at']);
  // a duplicate is refused, nothing saved
  const n = db.writes.length;
  await page.locator('.fv-3 .fv-al').nth(2).click();
  await page.locator('#fav-sheet [data-fa="replace"]').click();
  await expect(page.locator('#ptop-modal')).toHaveClass(/open/);
  await expect(page.locator('#ptop-search')).toBeFocused();
  await page.locator('#ptop-search').fill('Record');
  await results(page);
  await page.locator('#ptop-list .ptop-row').nth(1).click();   // Record 101 = #1
  await page.waitForTimeout(300);
  expect(db.writes.length).toBe(n);
  await page.reload();
  await settle(page);
  await openFav(page);
  await expect(page.locator('.fv-3 .fv-al').nth(2)).toContainText('Record 105');
});

test('songs: add, move, remove, drag; each column saved alone', async ({ page }) => {
  const db = await signIn(page, FULL);
  await start(page, { seeded: true });
  await settle(page);
  await openFav(page);
  await page.locator('#fv-list-now .fv-add').click();
  await pickFirst(page, 'Song');
  await expect.poll(() => last(db, 'top_songs_now')?.top_songs_now.length).toBe(4);
  const added = last(db, 'top_songs_now').top_songs_now[3];
  expect(added.name).toBeTruthy();
  expect(JSON.stringify(added)).not.toMatch(/preview|clip|token/i);
  await page.locator('#fv-list-now .fv-row.sort-row').nth(1).click();
  await page.locator('#fav-sheet [data-fa="up"]').click();
  await expect.poll(() => last(db, 'top_songs_now')?.top_songs_now.slice(0, 2).map(s => s.id)).toEqual(['s2', 's1']);
  await page.locator('#fv-list-now .fv-row.sort-row').nth(0).click();
  await page.locator('#fav-sheet [data-fa="remove"]').click();
  await expect.poll(() => last(db, 'top_songs_now')?.top_songs_now.map(s => s.id).slice(0, 2)).toEqual(['s1', 's3']);
  // drag #10 of all time up to #6 by its grip
  const rows = page.locator('#fv-list-all .fv-row.sort-row');
  await rows.nth(9).scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  const g = await rows.nth(9).locator('.drag-grip').boundingBox();
  const t = await rows.nth(5).boundingBox();
  await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) await page.mouse.move(g.x + g.width / 2, g.y + (t.y + 4 - g.y) * i / 12);
  await page.mouse.up();
  await expect.poll(() => last(db, 'top_songs_all')?.top_songs_all[5].id).toBe('s20');
  await expect(page.locator('#fav-sheet')).not.toHaveClass(/open/);
  // the hide eye keeps the rest of hidden_lists
  await page.locator('[data-fv-eye="now"]').click();
  await expect.poll(() => last(db, 'hidden_lists')?.hidden_lists).toEqual(['cols:3', 'L1', 'now']);
  await expect(page.locator('[data-fv-eye="now"]')).toHaveText(/Hidden/);
});

test('empty account: empty states, first picks save', async ({ page }) => {
  const db = await signIn(page);
  await start(page);
  await settle(page);
  await openFav(page);
  await expect(page.locator('#fav-artist-pick')).toContainText('Choose your artist');
  await expect(page.locator('.fv-3 .fv-slot-e')).toHaveCount(3);
  await expect(page.locator('#fv-list-now .fv-add')).toContainText('What are you playing most?');
  await expect(page.locator('#fv-list-all .fv-add')).toContainText('Start your all-time ten');
  await shot(page, 'empty');
  await page.locator('.fv-3 .fv-al').nth(2).click();      // any empty slot fills the first gap
  await pickFirst(page);
  await expect.poll(() => last(db, 'top3')?.top3.length).toBe(1);
  await expect(page.locator('.fv-3 .fv-al:not(.fv-slot-e)')).toHaveCount(1);
  await page.locator('#fav-artist-pick').click();
  await pickFirst(page, 'Test');
  await expect.poll(() => last(db, 'fav_artist')?.fav_artist?.name).toBe('Test Artist');
  await expect(page.locator('#fav-artist-line')).toContainText('Test Artist');
  // You preview, empty and then with one record
  await page.evaluate(() => goToView('profile'));
  await expect(page.locator('.yd-fav small')).toHaveText('See all');
});

test('Edit profile: photo, username, bio, privacy only; Done never writes favourites', async ({ page }) => {
  const db = await signIn(page, FULL);
  await start(page, { seeded: true });
  await settle(page);
  await page.evaluate(() => goToView('profile'));
  await page.locator('#prof-edit').click();
  const m = page.locator('#pedit-modal');
  await expect(m).toHaveClass(/open/);
  await expect(m.locator('#pedit-top3, #pedit-songs-now, #pedit-songs-all')).toHaveCount(0);
  await expect(m.locator('#pedit-avatar-btn')).toBeVisible();
  await expect(m.locator('#pedit-username')).toHaveValue('favtester');
  await expect(m.locator('#pedit-bio')).toHaveValue('Records first.');
  await expect(m.locator('#pedit-visibility-seg button.active')).toHaveText('Friends');
  await shot(page, 'edit-profile');
  await m.locator('#pedit-bio').fill('New line.');
  await m.locator('#pedit-save').click();
  await expect(m).not.toHaveClass(/open/);
  const w = last(db, 'bio');
  expect(w.bio).toBe('New line.');
  for (const k of ['top3', 'top_songs_now', 'top_songs_all', 'fav_artist', 'ratings_visibility']) expect(k in w).toBe(false);
  expect(db.row.top3.map(t => t.id)).toEqual(['100', '101', '102']);
  // privacy changes are saved when changed
  await page.locator('#prof-edit').click();
  await m.locator('#pedit-visibility-seg [data-vis="private"]').click();
  await m.locator('#pedit-save').click();
  await expect.poll(() => last(db, 'ratings_visibility')?.ratings_visibility).toBe('private');
});

test('You preview: a shelf of flat sleeves, nothing overflows the page', async ({ page }) => {
  for (const vp of [{ width: 320, height: 568 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(vp);
    await signIn(page, FULL);
    await start(page, { seeded: true });
    await settle(page);
    await page.evaluate(() => goToView('profile'));
    const row = page.locator('#view-profile .yd-favs');
    await expect(row.locator('.yd-fav small')).toHaveText('See all');
    const r = await row.evaluate(el => {
      const sl = [...el.querySelectorAll('.yd-sl:not(.yd-sl-add)')].map(n => n.getBoundingClientRect());
      return { n: sl.length, overlap: sl.some((a, i) => i && a.left < sl[i - 1].right - .5),
        rot: [...el.querySelectorAll('.yd-sl')].some(n => getComputedStyle(n).transform !== 'none'),
        page: document.documentElement.scrollWidth <= innerWidth };
    });
    expect(r).toEqual({ n: r.n, overlap: false, rot: false, page: true });
    expect(r.n).toBeGreaterThanOrEqual(3);
    await row.locator('.yd-shelf').click();
    await expect.poll(() => page.evaluate(() => window.currentMode)).toBe('favourites');
    await shot(page, 'you-' + vp.width);
  }
});

test('Lists and Listened live under Ratings › Lists', async ({ page }) => {
  await signIn(page, FULL);
  await start(page, { seeded: true });
  await settle(page);
  await page.evaluate(() => goToView('albums'));
  const tab = page.locator('#view-albums [data-seg-go="lists"]');
  await expect(tab).toBeVisible({ timeout: 8000 });
  await tab.click();
  await expect(page.locator('#view-lists #prof-lists-block')).toBeVisible({ timeout: 8000 });
  await expect(page.locator('#view-lists #prof-add-list')).toBeVisible();
  await expect(page.locator('#view-lists [data-shelf="now"], #view-lists [data-shelf="alltime"]')).toHaveCount(0);
  await page.locator('#view-lists .pl-mine .pl-toggle').click().catch(() => {});
  await expect(page.locator('#view-lists .list-card')).toContainText('Best Drake albums');
  // 1.0.1: Lists holds the lists only; the Listened grid is gone from here (its data stays).
  await expect(page.locator('#view-lists #prof-listened, #view-lists .ls-grid')).toHaveCount(0);
  await page.locator('#view-lists #prof-add-list').click();
  await expect(page.locator('#list-modal, .modal.open').first()).toBeVisible();
  await shot(page, 'lists');
});

test('Apple build: Deezer sleeves are never requested and resolve to Apple art; the artist is a name and Change (1.0.1)', async ({ page }) => {
  const ART = 'https://is1-ssl.mzstatic.com/image/thumb/Music/x.jpg/100x100bb.jpg';
  const DZ = n => 'https://e-cdns-images.dzcdn.net/images/cover/' + n + '/250x250-000000-80-0-0.jpg';
  const dz = [];
  page.on('request', r => { if (/dzcdn|cdn-images\.deezer/.test(r.url())) dz.push(r.url()); });
  await page.route('https://is1-ssl.mzstatic.com/**', r => r.fulfill({ path: fileURLToPath(new URL('../../assets/icons/icon-512.png', import.meta.url)) }));
  await page.route('https://itunes.apple.com/**', r => {
    const u = new URL(r.request().url()), term = (u.searchParams.get('term') || '').toLowerCase();
    return r.fulfill({ json: { resultCount: 1, results: [{ wrapperType: 'collection', collectionType: 'Album', collectionId: 5, collectionName: term.includes('record') ? 'Record 100' : 'Album 1',
      artistName: term.includes('song') ? 'Song Artist' : 'Test Artist', artworkUrl100: ART, trackName: 'Song 1', trackId: 1 }] } });
  });
  await signIn(page, Object.assign({}, FULL, { fav_artist: { id: '42', name: 'Travis Scott', image: DZ('a') },
    top3: [Object.assign(alb(100), { art: DZ('b') })], top_songs_now: [Object.assign(song(1), { art: DZ('c') })] }));
  await page.addInitScript(() => localStorage.setItem('vinall_rights', 'apple'));
  await start(page, { seeded: true });
  await settle(page);
  await openFav(page);
  await expect(page.locator('.fv-artist .fv-a-t b')).toHaveText('Travis Scott');
  await expect(page.locator('.fv-artist .fv-a-edit')).toBeVisible();
  await expect(page.locator('.fv-artist .fv-a-pic, .fv-artist img')).toHaveCount(0);
  await expect.poll(() => page.locator('.fv-3 .fv-al').first().locator('img').getAttribute('src'), { timeout: 8000 }).toMatch(/mzstatic/);
  expect(await page.evaluate(() => [...document.querySelectorAll('#fav-body img')].filter(i => getComputedStyle(i).transform !== 'none' || getComputedStyle(i.parentNode).transform !== 'none').length)).toBe(0);
  expect(dz).toEqual([]);
  await shot(page, 'apple');
});

// Calendar 1.0.2: Song of the Day into Top 5 / Top 10 at a chosen place, saved through
// Favourites; Cloud.saveProfile reads the server's list first and the change lands in the
// calendar's charts only once the write has succeeded.
test('calendar: place the Song of the Day in Top 5 and Top 10; what drops out is shown first; history kept', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  const db = await signIn(page, FULL);
  const X = { id: 'x1', name: 'Myth', artist: 'Beach House', art: '/assets/icons/icon-512.png' };
  await page.addInitScript(X => {
    const d = new Date(), k = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    localStorage.setItem('crate_calendar_v1', JSON.stringify({ v: 1, d: { [k]: { s: X, at: 1 } }, w: {}, m: {} }));
    localStorage.setItem('crate_cal_local_v1', JSON.stringify({ intro: 1, pd: k, pw: 'x' }));
  }, X);
  await start(page, { seeded: true });
  await settle(page);
  const today = await page.evaluate(() => Cal._t.dk(new Date()));
  await page.evaluate(k => Cal.open('day', k), today);
  await page.locator('.cal-pg:not(.gone):not(.parked) [data-cal="place"]').click();
  await expect(page.locator('.cal-sheet.open .cal-pl-go')).toBeVisible();
  await expect(page.locator('.cal-seg [aria-selected="true"]')).toHaveText('Top 5 right now');
  await expect(page.locator('.cal-pl-pos .cal-chip')).toHaveText(['#1', '#2', '#3', '#4']);
  await page.locator('.cal-pl-pos [data-p="1"]').click();
  await expect(page.locator('.cal-pl-l .cal-rk-t b')).toHaveText(['Song 1', 'Myth', 'Song 2', 'Song 3']);
  await expect(page.locator('.cal-pl-note')).toHaveText('Nothing drops out.');
  await expect(page.locator('.cal-pl-go')).toHaveText('Place at #2');
  await page.locator('.cal-pl-go').click();
  await expect(page.locator('.cal-sheet.open')).toHaveCount(0, { timeout: 4000 });
  await expect.poll(() => last(db, 'top_songs_now')?.top_songs_now.map(s => s.id)).toEqual(['s1', 'x1', 's2', 's3']);
  await expect.poll(() => page.evaluate(k => (JSON.parse(localStorage.getItem('crate_calendar_v1')).r || {})[k + ':now']?.to.map(s => s.id), today)).toEqual(['s1', 'x1', 's2', 's3']);
  await expect(page.locator('.cal-pg:not(.gone):not(.parked) .cal-rk .cal-rk-new')).toHaveText('New');
  // Top 10 is full: the last one is shown leaving before anything is saved.
  await page.locator('.cal-pg:not(.gone):not(.parked) [data-cal="place"]').click();
  await page.locator('.cal-seg [data-l="all"]').click();
  await expect(page.locator('.cal-pl-pos .cal-chip')).toHaveCount(10);
  const over = await page.evaluate(() => [...document.querySelectorAll('.cal-sheet.open *')].filter(n => { const r = n.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < -1) && !n.closest('.cal-sheet-bg'); }).map(n => n.className));
  expect(over).toEqual([]);
  await page.locator('.cal-pl-pos [data-p="0"]').click();
  await expect(page.locator('.cal-pl-note')).toHaveText('Song 20 drops out of your Top 10.');
  await expect(page.locator('.cal-pl-out .cal-rk-t b')).toHaveText('Song 20');
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/cal-place-full.png` });
  const n = db.writes.length;
  await page.locator('.cal-pl-go').click();
  await expect.poll(() => last(db, 'top_songs_all')?.top_songs_all.map(s => s.id)).toEqual(['x1', 's11', 's12', 's13', 's14', 's15', 's16', 's17', 's18', 's19']);
  expect(db.writes.length).toBe(n + 1);
  // Already there: said plainly, nothing to confirm.
  await expect(page.locator('.cal-sheet.open')).toHaveCount(0, { timeout: 4000 });
  await page.locator('.cal-pg:not(.gone):not(.parked) [data-cal="place"]').click();
  await expect(page.locator('.cal-pl-go')).toHaveText('Already #2');
  await expect(page.locator('.cal-pl-go')).toBeDisabled();
  await expect(page.locator('.cal-pl-note')).toHaveText('Already #2 in your Top 5.');
  await page.locator('.cal-pl-pos [data-p="0"]').click();
  await expect(page.locator('.cal-pl-go')).toHaveText('Move to #1');
  await page.locator('.cal-pl-x').click();
});

test('calendar: a placement whose save fails changes nothing and records no history', async ({ page }) => {
  const db = await signIn(page, FULL);
  const X = { id: 'x1', name: 'Myth', artist: 'Beach House', art: '/assets/icons/icon-512.png' };
  await page.addInitScript(X => {
    const d = new Date(), k = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    localStorage.setItem('crate_calendar_v1', JSON.stringify({ v: 1, d: { [k]: { s: X, at: 1 } }, w: {}, m: {} }));
    localStorage.setItem('crate_cal_local_v1', JSON.stringify({ intro: 1, pd: k, pw: 'x' }));
  }, X);
  await start(page, { seeded: true });
  await settle(page);
  await page.route(/supabase\.co\/rest\/v1\/profiles/, r => ['POST', 'PATCH'].includes(r.request().method()) ? r.fulfill({ status: 500, json: { message: 'down' } }) : r.fallback());
  const today = await page.evaluate(() => Cal._t.dk(new Date()));
  await page.evaluate(k => Cal.open('day', k), today);
  await page.locator('.cal-pg:not(.gone):not(.parked) [data-cal="place"]').click();
  await page.locator('.cal-pl-pos [data-p="0"]').click();
  await page.locator('.cal-pl-go').click();
  await expect(page.locator('.cal-pl-go')).toHaveText('Place at #1');
  await expect(page.locator('.cal-sheet.open')).toBeVisible();
  expect(db.row.top_songs_now.map(s => s.id)).toEqual(['s1', 's2', 's3']);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('crate_calendar_v1')).r || {})).toEqual({});
});
