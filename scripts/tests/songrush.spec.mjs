// Song Rush (1.02): the artist picker (search, Popular, recent), catalogue
// gating, answer marking, duplicates, streaks, the buzzer, the answer field
// (form submit, count-in typing, focus kept), closing mid-run, Back, 375px.
import { test, expect, start, settled } from './fixtures.mjs';

const SONGS = ['Hey Jude', 'Let It Be', 'Come Together', 'Yesterday', 'Here Comes The Sun', 'Something', 'Help!', 'Blackbird',
  'Penny Lane', 'In My Life', 'Strawberry Fields Forever', 'Eleanor Rigby', 'Twist And Shout', 'Get Back', 'Revolution',
  'Yesterday Once More', 'Paint It, Black', "(I Can't Get No) Satisfaction", 'Day Tripper', 'Drive My Car', 'Taxman',
  'Michelle', 'Girl', 'Norwegian Wood', 'Nowhere Man', 'Rain', 'Help Me', 'Across The Universe', 'Octopus’s Garden'];

async function routeSongs(page, { fail = false, songs = SONGS } = {}) {
  const calls = [];
  await page.route('**/api/catalogue?path=artist-songs*', r => {
    const name = new URL(r.request().url()).searchParams.get('name');
    calls.push(name);
    if (fail) return r.fulfill({ status: 502, json: { error: { status: 502 } } });
    return r.fulfill({ json: { artist: { id: '1', name }, songs, total: songs.length, degraded: false, source: 'deezer' } });
  });
  return calls;
}
async function openRush(page, artist = 'Test Artist') {
  await page.evaluate(() => { goToView('games'); });
  await page.locator('#sr-card').click();
  await expect(page.locator('#sr-modal')).toHaveClass(/open/);
  if (artist) await choose(page, artist);
}
// The search is Guess from Tracklist's (the fixture answers any artist search with "Test Artist").
async function choose(page, name) {
  await page.locator('[data-srm="search"]').click();
  await page.locator('#sr-pick-in').fill(name.slice(0, 4));
  await page.locator('#sr-results [data-sr-artist="' + name + '"]').click();
}
async function play(page) {
  await expect(page.locator('#sr-start')).toBeEnabled();
  await page.locator('#sr-start').click();
  await page.waitForFunction(() => SongRush._test().st && SongRush._test().st.deadline > 0);
}
const type = (page, v) => page.locator('#sr-input').fill(v);

test('a full minute: exact, held, fuzzy, duplicate, miss, buzzer, result, best kept', async ({ page }) => {
  await routeSongs(page);
  await start(page);
  await openRush(page);
  await expect(page.locator('#sr-ready')).toHaveText(/Test Artist · 29 songs/);
  await play(page);
  await expect(page.locator('#sr-input')).toBeFocused();
  await type(page, 'hey jude');
  await expect(page.locator('#sr-chips .sr-chip')).toHaveCount(1);
  await expect(page.locator('#sr-input')).toHaveValue('');
  // "Yesterday" is the start of "Yesterday Once More": held, then taken on a pause.
  await type(page, 'yesterday');
  await page.waitForTimeout(200);
  await expect(page.locator('#sr-chips .sr-chip')).toHaveCount(1);
  await expect(page.locator('#sr-chips .sr-chip')).toHaveCount(2, { timeout: 2000 });
  // Punctuation, case and the bracket alias.
  await type(page, 'SATISFACTION');
  await expect(page.locator('#sr-chips .sr-chip')).toHaveCount(3);
  let s = await page.evaluate(() => SongRush._test().st.streak);
  expect(s).toBe(3);
  // A duplicate does not score and does not end the streak.
  const before = await page.evaluate(() => SongRush._test().st.score);
  await type(page, 'Hey Jude!'); await page.keyboard.press('Enter');
  await expect(page.locator('#sr-note')).toHaveText('Already got that');
  expect(await page.evaluate(() => [SongRush._test().st.score, SongRush._test().st.streak])).toEqual([before, 3]);
  // Fuzzy only on Enter.
  await type(page, 'strawbery feilds forever');
  await expect(page.locator('#sr-chips .sr-chip')).toHaveCount(3);
  await page.keyboard.press('Enter');
  await expect(page.locator('#sr-chips .sr-chip')).toHaveCount(4);
  expect(await page.evaluate(() => SongRush._test().st.streak)).toBe(4);
  // A miss ends the streak.
  await type(page, 'Wonderwall'); await page.keyboard.press('Enter');
  await expect(page.locator('#sr-note')).toHaveText('Streak lost');
  expect(await page.evaluate(() => SongRush._test().st.streak)).toBe(0);
  // A partial title never scores, even on Enter.
  await type(page, 'strawberry'); await page.keyboard.press('Enter');
  await expect(page.locator('#sr-chips .sr-chip')).toHaveCount(4);
  // The buzzer: a typed-but-held title in the field when time runs out counts.
  await type(page, 'help');
  await page.evaluate(() => SongRush._test().setDeadline(30));
  await expect(page.locator('#sr-over')).toBeVisible();
  const res = await page.evaluate(() => ({ st: SongRush._test().st, store: SongRush._test().store() }));
  expect(res.st.order.length).toBe(5);
  const best = Object.values(res.store.a)[0];
  expect(best.s).toBe(res.st.score);
  expect(best.c).toBe(5);
  await expect(page.locator('#sr-o-score')).toHaveText(res.st.score.toLocaleString('en-GB'));
  await expect(page.locator('#sr-o-missed')).toContainText('Let It Be');
  expect(await page.evaluate(() => gameLog().plays.songrush)).toBe(1);
  await expect(page.locator('#sr-o-badge')).toHaveText('First run');
});

test('the clock does not run until the songs are in; a failed load says so and retries', async ({ page }) => {
  let fail = true;
  await page.route('**/api/catalogue?path=artist-songs*', r => fail
    ? r.fulfill({ status: 502, json: {} })
    : r.fulfill({ json: { artist: { id: '1', name: 'X' }, songs: SONGS } }));
  await start(page);
  await openRush(page);
  await expect(page.locator('#sr-ready')).toContainText('Couldn’t load the songs');
  await expect(page.locator('#sr-start')).toBeDisabled();
  fail = false;
  await page.locator('#sr-retry').click();
  await expect(page.locator('#sr-start')).toBeEnabled();
});

test('the picker: nothing dealt, search or Popular, a small catalogue is told, the last artist is ready next time', async ({ page }) => {
  const calls = [];
  await page.route('**/api/catalogue?path=artist-songs*', r => {
    const name = new URL(r.request().url()).searchParams.get('name'); calls.push(name);
    return r.fulfill({ json: { artist: { id: '1', name }, songs: name === 'Tiny Band' ? SONGS.slice(0, 5) : SONGS } });
  });
  await page.route('**/api/catalogue?path=chart-artists*', r => r.fulfill({ json: { items: ['Oasis', 'Tiny Band', 'Blur'].map((n, i) => ({ id: 'c' + i, name: n, images: [] })) } }));
  await start(page);
  await openRush(page, null);
  // No artist is chosen for you, and none of the old deal flow is left.
  await expect(page.locator('#sr-start')).toBeDisabled();
  await expect(page.locator('#sr-start')).toHaveText('Choose an artist');
  await expect(page.locator('#sr-modal .sr-deal, #sr-another, #sr-choose, #sr-pick, .sr-dots')).toHaveCount(0);
  expect(calls).toEqual([]);
  // Popular: the chart as Guess from Tracklist draws it, rank and name, no faces.
  await page.locator('[data-srm="popular"]').click();
  await expect(page.locator('#sr-pop .g-pop-t')).toHaveCount(3);
  await expect(page.locator('#sr-pop img')).toHaveCount(0);
  await page.locator('#sr-pop [data-popname="Tiny Band"]').click();
  await expect(page.locator('#sr-ready')).toContainText('Only 5 songs');
  await expect(page.locator('#sr-start')).toBeDisabled();
  await page.locator('#sr-pop [data-popname="Oasis"]').click();
  await expect(page.locator('#sr-pop [data-popname="Oasis"]')).toHaveClass(/sel/);
  await expect(page.locator('#sr-ready')).toContainText('Oasis · 29 songs');
  await expect(page.locator('#sr-start')).toBeEnabled();
  // Search, then Enter takes the top answer.
  await page.locator('[data-srm="search"]').click();
  await page.locator('#sr-pick-in').fill('Test');
  await expect(page.locator('#sr-results [data-sr-artist="Test Artist"]')).toBeVisible();
  await page.locator('#sr-pick-in').press('Enter');
  await expect(page.locator('#sr-ready')).toContainText('Test Artist');
  await play(page);
  await page.evaluate(() => SongRush._test().setDeadline(0));
  await expect(page.locator('#sr-over')).toBeVisible();
  // New artist: back to an empty choice; reopening the sheet has the last one ready.
  await page.locator('#sr-next').click();
  await expect(page.locator('#sr-lobby')).toBeVisible();
  await expect(page.locator('#sr-start')).toBeDisabled();
  await page.locator('#sr-close').click();
  await page.locator('#sr-card').click();
  await expect(page.locator('#sr-ready')).toContainText('Test Artist');
  await expect(page.locator('#sr-start')).toBeEnabled();
  await expect(page.locator('#sr-results')).toContainText('Recent');
});

test('the answer field: Go submits once, typing in the count-in counts, focus stays, a duplicate clears itself, rapid answers all land', async ({ page }) => {
  await routeSongs(page);
  await start(page);
  await openRush(page);
  await expect(page.locator('#sr-start')).toBeEnabled();
  await page.locator('#sr-start').click();
  // Typed during the 3-2-1: kept, and marked at Go.
  await expect(page.locator('#sr-input')).toBeFocused();
  await page.keyboard.type('hey jude');
  await page.waitForFunction(() => SongRush._test().st && SongRush._test().st.deadline > 0);
  await expect(page.locator('#sr-chips .sr-chip')).toHaveCount(1);
  await expect(page.locator('#sr-input')).toHaveValue('');
  // Enter goes through the form: one answer, the page does not navigate.
  const url = page.url();
  await page.keyboard.type('strawbery feilds forever');
  await page.keyboard.press('Enter');
  await expect(page.locator('#sr-chips .sr-chip')).toHaveCount(2);
  expect(page.url()).toBe(url);
  // A tap on the stage does not take the keyboard away.
  await page.locator('#sr-hud').click();
  await expect(page.locator('#sr-input')).toBeFocused();
  // A found title typed again: told after a pause, field cleared, streak kept.
  await page.keyboard.type('Hey Jude');
  await expect(page.locator('#sr-note')).toHaveText('Already got that');
  await expect(page.locator('#sr-input')).toHaveValue('');
  expect(await page.evaluate(() => SongRush._test().st.streak)).toBe(2);
  // A miss clears the field (no selection for iOS to put its menu on).
  await page.keyboard.type('Wonderwall'); await page.keyboard.press('Enter');
  await expect(page.locator('#sr-input')).toHaveValue('');
  // Rapid answers, typed back to back.
  for (const t of ['Come Together', 'Penny Lane', 'Taxman', 'Michelle', 'Girl']) await page.keyboard.type(t, { delay: 5 });
  await expect(page.locator('#sr-chips .sr-chip')).toHaveCount(7);
  // Run it back: straight into the same artist, keyboard up, no lobby.
  await page.evaluate(() => SongRush._test().setDeadline(0));
  await expect(page.locator('#sr-over')).toBeVisible();
  await expect(page.locator('#sr-input')).not.toBeFocused();
  await page.locator('#sr-again').click();
  await expect(page.locator('#sr-play')).toBeVisible();
  await expect(page.locator('#sr-input')).toBeFocused();
  await expect(page.locator('#sr-play-artist')).toHaveText('Test Artist');
});

test('closing mid-run banks the run; Back closes the sheet; the count-in alone is not a run', async ({ page }) => {
  await routeSongs(page);
  await start(page);
  await openRush(page);
  await expect(page.locator('#sr-start')).toBeEnabled();
  await page.locator('#sr-start').click();
  await page.locator('#sr-close').click();         // during the 3-2-1
  expect(await page.evaluate(() => (gameLog().plays.songrush || 0))).toBe(0);
  await expect(page.locator('#sr-input')).not.toBeFocused();   // the keyboard goes with it
  await openRush(page, null);
  await play(page);
  await type(page, 'penny lane');
  await expect(page.locator('#sr-chips .sr-chip')).toHaveCount(1);
  await page.evaluate(() => history.back());
  await expect(page.locator('#sr-modal')).not.toHaveClass(/open/);
  expect(await page.evaluate(() => gameLog().plays.songrush)).toBe(1);
  await expect(page.locator('#sr-card-status')).toHaveText(/Best \d/);
});

test('375px: lobby, play and result fit with no sideways spill', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await routeSongs(page, { songs: SONGS.concat(['A Very Long Song Title That Goes On And On Forever And Ever (Remastered Deluxe)']) });
  await start(page);
  await openRush(page);
  const spill = () => page.evaluate(() => [...document.querySelectorAll('#sr-modal *')].filter(e => {
    const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < -1);
  }).map(e => e.id || e.className));
  await settled(page);
  expect(await spill()).toEqual([]);
  await play(page);
  await type(page, 'a very long song title that goes on and on forever and ever');
  await expect(page.locator('#sr-chips .sr-chip')).toHaveCount(1);
  await settled(page);
  expect(await spill()).toEqual([]);
  await page.evaluate(() => SongRush._test().setDeadline(0));
  await expect(page.locator('#sr-over')).toBeVisible();
  await settled(page);
  expect(await spill()).toEqual([]);
  await page.screenshot({ path: 'test-results/songrush-over-375.png' });
});
