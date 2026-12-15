import { test, expect, start } from './fixtures.mjs';

// 1.01 final interface repairs (UI2, forced here so it runs in either suite): pages opened from the
// static dashboards scroll, About You no longer repeats Passport, Replay is yearly and stays under You,
// the Rate record's turn never jumps back, For You's actions sit beside the title, Your music is one
// fixed screen on the For You card.
test.use({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true });

const ME = '00000000-0000-4000-8000-000000000001';
test.beforeEach(async ({ page }) => {
  // Signed in (the You dashboard and its pages are account pages), every other backend call empty.
  const user = { id: ME, email: 't@example.test', aud: 'authenticated', role: 'authenticated', created_at: '2026-01-01T00:00:00Z', user_metadata: { age_band: 'adult' } };
  await page.route(/supabase\.co\/auth\/v1\/user/, r => r.fulfill({ json: user }));
  await page.route(/supabase\.co\/rest\/v1\/profiles/, r => {
    const row = { id: ME, username: 'tester', top3: [], discs: 26000, lifetime_xp: 100, ratings_visibility: 'public', login_streak: 3 };
    return r.fulfill({ json: r.request().headers().accept?.includes('object+json') ? row : [row] });
  });
  await page.addInitScript(u => {
    if (sessionStorage.getItem('fr-seeded')) return;
    sessionStorage.setItem('fr-seeded', '1');
    const now = Math.floor(Date.now() / 1000);
    localStorage.setItem('sb-cqfxyebejpkyhswolrwi-auth-token', JSON.stringify({ access_token: 'test.' + btoa(JSON.stringify({ sub: u.id, exp: now + 3600 })) + '.x', token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, refresh_token: 'test', user: u }));
    localStorage.setItem('vinall_local_owner', u.id);
    localStorage.setItem('crate_onboard_v1', JSON.stringify({ v: 3, done: true, at: Date.now(), step: 99 }));
    localStorage.setItem('vinall_policy_seen', '9');
  }, user);
  await page.addInitScript(() => {
    if (sessionStorage.getItem('fr-imp')) return;
    sessionStorage.setItem('fr-imp', '1');
    localStorage.setItem('vinall_ui2', '1');
    const imp = {};
    ['Nights', 'Reckoner', 'Holocene'].forEach((n, i) => { imp['spotify:track:t' + i] = { id: 't' + i, name: n, artist: 'Artist ' + i, album: 'Album ' + i, art: '/assets/icons/icon-512.png' }; });
    imp['spotify:album:x1'] = { id: 'x1', name: 'Blonde', artist: 'Frank Ocean', art: '/assets/icons/icon-512.png' };
    localStorage.setItem('crate_spotify_v1', JSON.stringify({ imported: imp }));
  });
  await start(page, { seeded: true });
  await page.waitForTimeout(1200);
});

// After each step: the page scrolls if it is taller than the screen, and no lock outlives its layer.
async function scrolls(page) {
  return page.evaluate(() => {
    const se = document.scrollingElement, h = document.documentElement, b = document.body;
    window.scrollTo({ top: 300, behavior: 'instant' });
    const y = window.scrollY; window.scrollTo({ top: 0, behavior: 'instant' });
    return { tall: se.scrollHeight > se.clientHeight + 100, y, htmlOv: getComputedStyle(h).overflowY, pos: getComputedStyle(b).position,
      strayLayer: h.classList.contains('layer-open') && !document.querySelector('.modal.open, .activity.open, .onb.open') };
  });
}

test('Shop and About You scroll after the You dashboard, Back, rapid switches and Arcade', async ({ page }) => {
  const go = async (m, ms = 400) => { await page.evaluate(m => goToView(m), m); await page.waitForTimeout(ms); };
  const journeys = [['profile', 'rewards'], ['profile', 'about'], ['games', 'rewards'], ['home', 'about']];
  for (const [from, to] of journeys) {
    await go(from); await go(to);
    const r = await scrolls(page);
    expect(r.tall, `${to} is a long page`).toBe(true);
    expect(r.htmlOv, `${from} -> ${to}`).not.toBe('hidden');
    expect(r.y, `${from} -> ${to} scrolls`).toBeGreaterThan(0);
    expect(r.pos).not.toBe('fixed');
    expect(r.strayLayer).toBe(false);
  }
  await go('profile'); await go('rewards', 30); await go('profile', 30); await go('about', 600);
  await page.goBack(); await page.waitForTimeout(500); await go('rewards', 600);
  expect((await scrolls(page)).y).toBeGreaterThan(0);
  // You is one scrolling page (redesign 2026-12-11): no root lock, and its last card clears the nav
  await go('profile');
  const you = await page.evaluate(() => { const se = document.scrollingElement; return { lock: getComputedStyle(document.documentElement).overflowY, room: se.scrollHeight - se.clientHeight }; });
  expect(you.lock).not.toBe('hidden');
  expect(you.room).toBeGreaterThan(0);
});

test('Music Passport lives in About You (1.0.2): opens from there and Back returns to About You', async ({ page }) => {
  await page.evaluate(() => goToView('about'));
  await page.waitForTimeout(800);
  await expect(page.locator('#view-about [data-pp-teaser]')).toHaveCount(0);
  await expect(page.locator('#view-about [data-seg-go="passport"]')).toHaveCount(1);
  await expect(page.locator('#view-about [data-seg-go="achievements"]')).toHaveCount(1);
  await page.evaluate(() => goToView('profile'));
  await expect(page.locator('[data-yd-go="passport"]')).toHaveCount(0);
  await page.evaluate(() => goToView('about'));
  await page.locator('#view-about [data-seg-go="passport"]').click();
  await expect(page.locator('#view-passport')).toBeVisible();
  await page.locator('#view-passport .back-btn').click();
  await expect.poll(() => page.evaluate(() => window.currentMode)).toBe('about');
});

// Replay is off for this release (owner 2026-12-11; code in archive/replay/): no way in anywhere.
test('Replay is unreachable: no tile, row, card, view, route or script', async ({ page }) => {
  await page.evaluate(() => goToView('profile'));
  await page.waitForTimeout(600);
  await expect(page.locator('[data-yd-go="replay"], [data-pf="replay"], [data-go="replay"], #view-replay, #rp-home-card, #rp-story, #rx')).toHaveCount(0);
  expect(await page.evaluate(() => [typeof window.Replay, typeof window.RxReplay])).toEqual(['undefined', 'undefined']);
  const before = await page.evaluate(() => window.currentMode);
  await page.evaluate(() => goToView('replay'));
  expect(await page.evaluate(() => window.currentMode)).toBe(before);
  const more = page.locator('#pt-more');
  if (await more.isVisible()) { await more.click(); await expect(page.locator('#pt-menu')).not.toContainText('Replay'); await page.keyboard.press('Escape'); }
  await page.goto('/?replay=live#replay');
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => location.search + location.hash)).toBe('');
  await expect(page.locator('#rx, #rp-story')).toHaveCount(0);
  expect((await page.request.get('/replay.html')).status()).not.toBe(200);
});

test('the Rate record turns from where it is and settles on a whole turn', async ({ page }) => {
  await page.evaluate(() => goToView('home'));
  const rate = page.locator('#modes .nav-rate');
  await expect(rate.locator('.nr-rim')).toHaveCount(1);
  await rate.dispatchEvent('pointerdown');
  await page.waitForTimeout(150);
  const mid = await page.evaluate(() => window.__rateTurn());
  expect(mid.now).toBeGreaterThan(0);                       // the press swung it forward
  await page.evaluate(() => goToView('rate'));
  await page.waitForTimeout(30);
  const arr = await page.evaluate(() => window.__rateTurn());
  expect(arr.now).toBeGreaterThanOrEqual(mid.now - 1);      // the arrival starts where the press was: no snap to 0
  expect(arr.target % 360).toBe(0);
  await page.evaluate(() => goToView('home'));               // leaving mid-turn lets it finish
  await page.waitForTimeout(2000);
  const end = await page.evaluate(() => window.__rateTurn());
  expect(end.running).toBe(false);
  expect(end.now).toBe(arr.target);
});

test('For You: the actions sit beside the title, never on the sleeve', async ({ page }) => {
  await page.evaluate(() => goToView('foryou'));
  const card = page.locator('#fy-feed .fy-card[data-i="0"]');
  await expect(card).toBeVisible({ timeout: 15000 });
  const m = await card.evaluate(c => {
    const art = c.querySelector('.fy-art').getBoundingClientRect(), acts = c.querySelector('.fy-acts').getBoundingClientRect();
    const title = c.querySelector('.fy-title'), rate = c.querySelector('.fy-rate').getBoundingClientRect();
    const nav = document.querySelector('nav.modes').getBoundingClientRect();
    return { below: acts.top >= art.bottom - 1, actsH: acts.height, titlePx: parseFloat(getComputedStyle(title).fontSize), rateH: rate.height, clear: rate.bottom <= nav.top };
  });
  expect(m.below).toBe(true);
  expect(m.actsH).toBeLessThanOrEqual(46);
  expect(m.titlePx).toBeLessThanOrEqual(24);
  expect(m.rateH).toBeLessThanOrEqual(100);
  expect(m.clear).toBe(true);
});

test('Your music is one fixed screen on the For You card; ‹ › move, release rates', async ({ page }) => {
  await page.evaluate(() => goToView('yourmusic'));
  const card = page.locator('#ym-card.fy-card');
  await expect(card).toBeVisible();
  const r = await page.evaluate(() => { const se = document.scrollingElement; return { fixed: getComputedStyle(document.documentElement).overflowY, over: se.scrollHeight - se.clientHeight,
    rateBottom: document.querySelector('#ym-card .fy-rate').getBoundingClientRect().bottom, nav: document.querySelector('nav.modes').getBoundingClientRect().top }; });
  expect(r.fixed).toBe('hidden');
  expect(r.rateBottom).toBeLessThanOrEqual(r.nav);
  const title = () => card.locator('.fy-title').textContent();
  const first = await title();
  await card.locator('[data-ym-act="skip"]').click();
  const second = await title();
  expect(second).not.toBe(first);
  await card.locator('[data-ym-act="prev"]').click();
  expect(await title()).toBe(first);
  await page.evaluate(() => { const s = document.getElementById('ym-slider'); s.value = 8; s.dispatchEvent(new Event('input', { bubbles: true })); });
  await card.locator('[data-ym-act="rate2"]').click();
  await expect.poll(() => page.evaluate(n => Object.values(JSON.parse(localStorage.getItem('crate_songs_v1') || '{}')).some(s => s.name === n && s.score === 8), first)).toBe(true);
  // leaving gives the page its scroll back
  await page.evaluate(() => goToView('rewards'));
  await page.waitForTimeout(400);
  expect((await scrolls(page)).y).toBeGreaterThan(0);
});
