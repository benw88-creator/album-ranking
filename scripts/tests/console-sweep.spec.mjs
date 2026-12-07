// W9 sweep: every view, signed out and signed in (fixtures), must open
// without a console error, an uncaught exception or an unhandled rejection.
import { test, expect, start } from './fixtures.mjs';

const ME = '00000000-0000-4000-8000-000000000001';
test.use({ viewport: { width: 390, height: 844 } });

async function signIn(page) {
  const user = { id: ME, email: 't@example.test', aud: 'authenticated', role: 'authenticated', created_at: '2026-01-01T00:00:00Z', user_metadata: { age_band: 'adult' } };
  await page.route(/supabase\.co\/auth\/v1\/user/, r => r.fulfill({ json: user }));
  await page.route(/supabase\.co\/rest\/v1\/profiles/, r => {
    const row = { id: ME, username: 'tester', top3: [], discs: 100, lifetime_xp: 100, ratings_visibility: 'public', fav_artist: { id: '42', name: 'Test Artist' } };
    return r.fulfill({ json: r.request().headers().accept?.includes('object+json') ? row : [row] });
  });
  await page.addInitScript(u => {
    if (sessionStorage.getItem('sweep-seeded')) return;
    sessionStorage.setItem('sweep-seeded', '1');
    const now = Math.floor(Date.now() / 1000);
    localStorage.setItem('sb-cqfxyebejpkyhswolrwi-auth-token', JSON.stringify({ access_token: 'test.' + btoa(JSON.stringify({ sub: u.id, exp: now + 3600 })) + '.x', token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, refresh_token: 'test', user: u }));
    localStorage.setItem('vinall_local_owner', u.id);
    localStorage.setItem('crate_onboard_v1', JSON.stringify({ v: 3, done: true, at: Date.now(), step: 99 }));
  }, user);
}

function collect(page) {
  const found = [];
  page.on('pageerror', e => found.push('pageerror: ' + e.message.split('\n')[0]));
  page.on('console', m => { if (m.type() === 'error') found.push('console: ' + m.text().slice(0, 200)); });
  page.addInitScript(() => addEventListener('unhandledrejection', e => console.error('unhandledrejection: ' + (e.reason && (e.reason.stack || e.reason.message) || e.reason))));
  return found;
}

async function walk(page, found) {
  const views = await page.evaluate(() => [...document.querySelectorAll('section.view[id^="view-"]')].map(s => s.id.slice(5)).filter(v => v !== 'album-detail'));
  for (const v of views) {
    const before = found.length;
    await page.evaluate(m => goToView(m), v);
    await page.waitForTimeout(600);
    for (let i = before; i < found.length; i++) found[i] += '  [view ' + v + ']';
  }
  const before = found.length;
  await page.evaluate(() => openAlbum({ id: '100', name: 'Record 100', artist: 'Test Artist', artistId: '42', art: '/assets/icons/icon-512.png' }));
  await page.waitForTimeout(800);
  await page.evaluate(() => { if (window.RateSheet) RateSheet.open({ id: '101', name: 'Record 101', artist: 'Test Artist', art: '/assets/icons/icon-512.png' }); });
  await page.waitForTimeout(600);
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.openSettings && openSettings());
  await page.waitForTimeout(600);
  await page.keyboard.press('Escape');
  for (let i = before; i < found.length; i++) found[i] += '  [album/rate/settings]';
}

for (const ui of ['ui2', 'classic']) {
  test(`signed out, ${ui}: every view opens clean`, async ({ page }) => {
    test.setTimeout(90000);
    const found = collect(page);
    await page.addInitScript(u => localStorage.setItem('vinall_ui2', u === 'ui2' ? '1' : '0'), ui);
    await start(page, { seeded: true });
    await walk(page, found);
    console.log(found.join('\n'));
    expect(found).toEqual([]);
  });
  test(`signed in, ${ui}: every view opens clean`, async ({ page }) => {
    test.setTimeout(90000);
    const found = collect(page);
    await page.addInitScript(u => localStorage.setItem('vinall_ui2', u === 'ui2' ? '1' : '0'), ui);
    await signIn(page);
    await start(page, { seeded: true });
    await page.evaluate(() => Cloud.ready);
    await walk(page, found);
    console.log(found.join('\n'));
    expect(found).toEqual([]);
  });
}

test('signed out with the real sign-in screen: boot is clean', async ({ page }) => {
  const found = collect(page);
  await page.addInitScript(() => { window.__vinallTest = true; window.__vinallGate = true; });
  await page.goto('/');
  await expect(page.locator('#auth-modal')).toHaveClass(/open/);
  await page.locator('#auth-email-open').click();
  await page.waitForTimeout(3000);
  console.log(found.join('\n'));
  expect(found).toEqual([]);
});

test('signed in, every backend call failing (500): views open without uncaught errors', async ({ page }) => {
  test.setTimeout(90000);
  const found = collect(page);
  await signIn(page);
  await page.route(/supabase\.co\/rest\/v1\/(?!profiles)/, r => r.fulfill({ status: 500, json: { message: 'sweep: down' } }));
  await page.route(/\/api\//, r => r.fulfill({ status: 500, json: { error: { status: 500 } } }));
  await start(page, { seeded: true });
  await page.evaluate(() => Cloud.ready);
  await walk(page, found);
  // A failing server legitimately logs the failed request itself; anything
  // else (an exception, an unhandled rejection, an app error) is a bug.
  const bugs = found.filter(f => !/Failed to load resource: the server responded with a status of 500/.test(f));
  console.log(found.join('\n'));
  expect(bugs).toEqual([]);
});

// Trap 16: a handled failure must be reported, and must not be shown as an answer.
async function reports(page) {
  const got = [];
  await page.exposeFunction('__sweepReport', m => got.push(m));
  await page.evaluate(() => { const r = window.reportIssue; window.reportIssue = (m, x) => { __sweepReport(m); return r && r(m, x); }; });
  return got;
}

test('a failed People search says it failed (not "no user called"), and reports', async ({ page }) => {
  await signIn(page);
  await page.route(/rpc\/find_user_by_username/, r => r.fulfill({ status: 500, json: { message: 'sweep: down' } }));
  await start(page);
  await page.evaluate(() => Cloud.ready);
  const got = await reports(page);
  await page.evaluate(() => doPeopleSearch('someone'));
  await expect(page.locator('#people-result')).toContainText('Couldn’t search just now');
  await expect(page.locator('#people-result')).not.toContainText('No user called');
  expect(got).toContain('find_user_by_username failed');
});

test('Community and notification read failures are reported', async ({ page }) => {
  await signIn(page);
  await page.route(/rest\/v1\/(crate_feed|notifications)/, r => r.fulfill({ status: 500, json: { message: 'sweep: down' } }));
  await start(page);
  await page.evaluate(() => Cloud.ready);
  const got = await reports(page);
  await page.evaluate(async () => { await Cloud.fetchFeed({ limit: 20, reportFailure: true }); await Cloud.fetchNotifications(true); });
  expect(got).toEqual(expect.arrayContaining(['crate_feed read failed', 'notifications read failed']));
});

test('a song comment read failure is reported and the sheet says so', async ({ page }) => {
  await page.route(/rest\/v1\/song_comments/, r => r.fulfill({ status: 500, json: { message: 'sweep: down' } }));
  await start(page);
  const got = await reports(page);
  await page.evaluate(() => SongComments.open({ skey: 'sweep-fail', title: 'Test' }));
  await expect(page.locator('#sc-modal .sc-list')).toContainText('Couldn’t load comments');
  expect(got).toContain('song comments read failed');
});
