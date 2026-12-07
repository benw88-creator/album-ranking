// VINALL 1.1 sprint (2026-11-17): For You rated-song exclusion, the Rate
// control, the favourite-artist gap, the iTunes credit.
// Every request is answered locally; nothing reaches Supabase.
// SHOTS=<dir> writes phone screenshots.
import { test, expect, start } from './fixtures.mjs';
import path from 'node:path';

const SHOTS = process.env.SHOTS;
async function shot(page, name, full) { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: !!full }); }
test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true });

const ME = '00000000-0000-4000-8000-000000000001';
async function signIn(page, extra = {}) {
  const user = { id: ME, email: 'tester@example.test', aud: 'authenticated', role: 'authenticated', user_metadata: { age_band: 'adult' } };
  await page.route(/supabase\.co\/auth\/v1\/user/, r => r.fulfill({ json: user }));
  await page.route(/supabase\.co\/rest\/v1\/profiles/, r => {
    const row = Object.assign({ id: ME, username: 'tester', bio: '', avatar_url: '', top3: [], discs: 26432, lifetime_xp: 40000, age_band: 'adult', ratings_visibility: 'public' }, extra);
    const single = r.request().headers().accept?.includes('object+json');
    return r.fulfill({ json: single ? row : [row] });
  });
  await page.addInitScript(u => {
    const now = Math.floor(Date.now() / 1000);
    const session = { access_token: 'test.' + btoa(JSON.stringify({ sub: u.id, exp: now + 3600 })) + '.x', token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, refresh_token: 'test', user: u };
    localStorage.setItem('sb-cqfxyebejpkyhswolrwi-auth-token', JSON.stringify(session));
    localStorage.setItem('vinall_local_owner', u.id);
    localStorage.setItem('crate_onboard_v1', JSON.stringify({ done: true, at: Date.now(), step: 99 }));
  }, user);
}
async function settle(page) {
  await page.evaluate(() => Cloud.ready);
  const gate = page.locator('#age-gate [data-band="adult"]');
  if (await gate.isVisible().catch(() => false)) await gate.click();
}

// The favourite-artist hero was removed from Home (owner, 2026-12-06): it arrived late, grew above
// the header and pushed Home off the screen for accounts that had one. Home must stay put.
test('home: a favourite artist never appears on Home and never moves it', async ({ page }) => {
  await signIn(page, { fav_artist: { id: '42', name: 'Test Artist', image: '/assets/icons/icon-512.png' } });
  await start(page, { seeded: true });
  await settle(page);
  await page.evaluate(() => goToView('home'));
  const before = await page.evaluate(() => { const h = document.querySelector('#u2-home, header'); return h ? Math.round(h.getBoundingClientRect().top) : 0; });
  await page.waitForTimeout(2500);   // the hero used to land after a profile read
  const m = await page.evaluate(() => { const h = document.getElementById('artist-hero'), t = document.querySelector('#u2-home, header');
    return { shown: !!h && getComputedStyle(h).display !== 'none' && h.getBoundingClientRect().height > 0, top: t ? Math.round(t.getBoundingClientRect().top) : 0,
      text: /Favourite artist/i.test(document.getElementById('view-home').innerText) }; });
  expect(m.shown).toBe(false);
  expect(m.text).toBe(false);
  expect(m.top).toBe(before);
  await shot(page, 'home-artist-390');
});

test('for you: never deals a song rated elsewhere under another credit, title tail or id', async ({ page }) => {
  await page.addInitScript(() => {
    const songs = {};
    for (let a = 100; a < 106; a++) for (let i = 0; i < 16; i++) {
      const tail = [' - Remastered 2011', ' (feat. Guest)', '', ' [Live]'][i % 4];
      songs['am' + a + '0' + i] = { id: 'am' + a + '0' + i, name: `Song ${a}-${i}` + tail, artist: i % 2 ? 'Test Artist, Guest' : 'Test Artist & Guest', albumId: 'am' + a, album: 'Record ' + a, score: 7, savedAt: Date.now() - 9e9, ratedAt: Date.now() - 9e9 };
    }
    localStorage.setItem('crate_songs_v1', JSON.stringify(songs));
  });
  await start(page, { seeded: true });
  await page.evaluate(() => goToView('foryou'));
  await expect.poll(() => page.locator('#fy-feed .fy-card').count(), { timeout: 15000 }).toBeGreaterThan(3);
  const titles = await page.locator('#fy-feed .fy-card .fy-title').allTextContents();
  const rated = titles.filter(t => /^Song 10[0-5]-/.test(t.trim()));
  expect(rated, 'already-rated songs dealt: ' + rated.join(', ')).toEqual([]);
});

test('rate control: lens fill is a layer that fades, never a background swap', async ({ page }) => {
  await start(page);
  const lens = await page.evaluate(() => {
    const l = document.querySelector('#modes .nav-lens');
    return { trans: getComputedStyle(l).transitionProperty, bg: getComputedStyle(l).backgroundImage, before: getComputedStyle(l, '::before').transitionProperty };
  });
  expect(lens.bg).toBe('none');
  expect(lens.trans).toContain('border-color');
  expect(lens.before).toContain('opacity');
  // Hammer it: the end state must match the last tap, every time.
  for (let i = 0; i < 9; i++) await page.locator('#modes button[data-mode="' + (i % 2 ? 'home' : 'rate') + '"]').click({ delay: 0 });
  await page.waitForTimeout(800);
  const end = await page.evaluate(() => ({ active: document.querySelector('#modes button.active').dataset.mode, op: getComputedStyle(document.querySelector('#modes .nav-lens'), '::before').opacity }));
  expect(end.active).toBe('rate');
  expect(Number(end.op)).toBe(1);
});
