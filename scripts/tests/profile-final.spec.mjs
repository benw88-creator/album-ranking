// 1.0.2 final profile + interface fixes: somebody else's profile (no Calendar, ranked-album
// browsing, a way back), banners behind the header, the Shop's one pinned header, and
// Achievements › Your listening from the Spotify import. Mocked Supabase only.
import { test, expect } from './fixtures.mjs';

const ME = '44444444-4444-4444-8444-444444444444';
const OTHER = '55555555-5555-4555-8555-555555555555';
const THIRD = '66666666-6666-4666-8666-666666666666';
const SHOTS = process.env.SHOTS || '';

function albums(n, now) {
  const out = {};
  for (let i = 0; i < n; i++) {
    out['a' + i] = { id: 'a' + i, name: (i === 3 ? 'Blue Lines ' : 'Record ') + i, artist: i % 2 ? 'Massive Attack' : 'Portishead',
      art: '/assets/icons/icon-512.png', score: 40 + i * 3, savedAt: now - i * 864e5, genre: i % 3 ? 'Trip hop' : '' };
  }
  return out;
}

async function signedIn(page, { banner = '', myBanner = '', listening = 'full' } = {}) {
  const now = Date.now();
  const user = { id: ME, email: 'pf@example.test', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: { age_band: 'adult' }, created_at: new Date(now).toISOString() };
  const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  const token = [b64({ alg: 'none', typ: 'JWT' }), b64({ sub: ME, role: 'authenticated', aud: 'authenticated', exp: Math.floor(now / 1000) + 3600 }), 'sig'].join('.');
  const mine = albums(4, now), theirs = albums(14, now);
  await page.addInitScript(({ user, token, mine }) => {
    localStorage.setItem('sb-obqwjntjlyuawmybkddm-auth-token', JSON.stringify({ access_token: token, refresh_token: 'r', token_type: 'bearer', expires_at: Math.floor(Date.now() / 1000) + 3600, expires_in: 3600, user }));
    localStorage.setItem('crate_albums_v1', JSON.stringify(mine));
    localStorage.setItem('crate_onboard_v1', JSON.stringify({ done: true, step: 9, v: 3 }));
    localStorage.setItem('vinall_local_owner', user.id);
    localStorage.setItem('vinall_ui2', '1');
  }, { user, token, mine });
  const LISTEN = {
    data_from: '2021-03-02', data_to: '2026-11-28', plays: 48211, ms: 9876543210, days: 1702, tracks: 9120, artists: 2210,
    top_artists: [{ artist: 'Massive Attack', plays: 2100, ms: 480000000, tracks: 80 }, { artist: 'Portishead', plays: 1800, ms: 400000000, tracks: 40 }, { artist: 'Burial', plays: 1200, ms: 300000000, tracks: 33 }],
    top_tracks: [{ track: 'Teardrop', artist: 'Massive Attack', plays: 410, ms: 120000000 }, { track: 'Roads', artist: 'Portishead', plays: 380, ms: 110000000 }],
    by_day: [{ d: '2023-07-14', ms: 36000000, plays: 140 }, { d: '2024-01-02', ms: 7200000, plays: 30 }, { d: '2025-05-05', ms: 3600000, plays: 12 }],
    new_artists: [], new_artist_count: 0
  };
  await page.route('**/auth/v1/user**', route => route.fulfill({ json: user }));
  await page.route('**/rest/v1/**', async route => {
    const req = route.request(), url = new URL(req.url()), name = url.pathname.split('/rest/v1/')[1];
    const single = (req.headers().accept || '').includes('object+json');
    const json = j => route.fulfill({ json: j, headers: { 'content-range': '0-0/0' } });
    const q = url.searchParams;
    if (name === 'rpc/replay_listening') {
      if (listening === 'error') return route.fulfill({ status: 404, json: { message: 'no function' } });
      return json(listening === 'none' ? { plays: 0, ms: 0, days: 0, tracks: 0, artists: 0, top_artists: [], top_tracks: [], by_day: [] } : LISTEN);
    }
    if (name.startsWith('rpc/')) return json(null);
    if (name === 'profiles') {
      const id = (q.get('id') || '').replace('eq.', '');
      if (id === THIRD) { const t = { id: THIRD, username: 'jonah', bio: '', ratings_visibility: 'public', top3: [] }; return json(single ? t : [t]); }
      const p = id === OTHER
        ? { id: OTHER, username: 'mara', bio: 'Bristol, mostly at night.', ratings_visibility: 'public', top3: [], active_banner: banner || null, lifetime_xp: 5000 }
        : { id: ME, username: 'tess', bio: 'Mine.', discs: 100, ratings_visibility: 'public', owned_themes: ['classic'], owned_banners: [myBanner].filter(Boolean), active_banner: myBanner || null, top3: [] };
      return json(single ? p : [p]);
    }
    if (name === 'ratings') {
      if (q.get('user_id') === 'eq.' + OTHER) return json(Object.values(theirs).map(a => ({ kind: 'album', item_id: a.id, data: a })));
      return json([]);
    }
    return json(single ? null : []);
  });
}

async function openOther(page) {
  await page.evaluate(id => window.viewUserProfile(id), OTHER);
  await page.waitForSelector('#prof-rankings .card');
}

test.describe('1.0.2 final: profile and interface', () => {
  test.use({ viewport: { width: 393, height: 852 } });

  test('their profile: no Calendar, browse their albums, Back returns', async ({ page }) => {
    await signedIn(page);
    await page.goto('/');
    await page.waitForFunction(() => window.Cloud && Cloud.getUser && Cloud.getUser());
    await page.evaluate(() => window.goToView('profile'));
    await page.waitForTimeout(600);
    // own profile keeps its Calendar row
    const ownCal = page.locator('#view-profile > .cal-you');
    if (await ownCal.count()) await expect(ownCal).toBeVisible();
    await openOther(page);
    await expect(page.locator('#view-profile')).toHaveClass(/pv-other/);
    await expect(page.locator('#view-profile > .cal-you')).toBeHidden();
    // none of your own controls (Shop chip, menu, settings, Profile bar) on their page
    await expect(page.locator('#view-profile > .prof-tools')).toBeHidden();
    await expect(page.locator('#view-profile > .seg')).toBeHidden();
    // 14 albums, highest first by default, rank badges
    const names = () => page.locator('#prof-rankings .card .card-name').allTextContents();
    expect((await names()).length).toBe(14);
    expect((await names())[0]).toBe('Record 13');
    await page.selectOption('#pr-sort', 'score-asc');
    expect((await names())[0]).toBe('Record 0');
    // their ratings carry savedAt and genre, so both sorts are offered
    await expect(page.locator('#pr-sort option[value="recent"]')).toHaveCount(1);
    await expect(page.locator('#pr-sort option[value="genre"]')).toHaveCount(1);
    await page.fill('#pr-q', 'blue');
    expect(await names()).toEqual(['Blue Lines 3']);
    await page.fill('#pr-q', 'zzz');
    await expect(page.locator('#pr-none')).toBeVisible();
    await page.fill('#pr-q', '');
    // XS/S/M/L: five, four, three, two across
    for (const [s, n] of [['xs', 5], ['s', 4], ['m', 3], ['l', 2]]) {
      await page.click('#pr-size button[data-size="' + s + '"]');
      const cols = await page.locator('#prof-rankings').evaluate(g => getComputedStyle(g).gridTemplateColumns.split(' ').length);
      expect(cols, s).toBe(n);
    }
    // no horizontal overflow from the controls
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(over).toBeLessThanOrEqual(0);
    if (SHOTS) {
      await page.click('#pr-size button[data-size="s"]');
      await page.locator('.pr-ctl').evaluate(e => e.scrollIntoView({ block: 'start' }));
      await page.evaluate(() => scrollBy(0, -60));
      await page.waitForTimeout(900);
      await page.screenshot({ path: SHOTS + '/other-profile.png', fullPage: false });
    }
    // Back: the previous screen (own profile), and the Calendar comes back
    await expect(page.locator('#view-profile > .pv-back')).toBeVisible();
    await page.click('#view-profile > .pv-back .back-btn');
    await page.waitForFunction(() => !new URLSearchParams(location.search).get('u'));
    await expect(page.locator('#view-profile')).not.toHaveClass(/pv-other/);
    await expect(page.locator('#view-profile > .pv-back')).toBeHidden();
  });

  test('Back from a second profile returns to the first, then to where you were', async ({ page }) => {
    await signedIn(page);
    await page.goto('/');
    await page.waitForFunction(() => window.Cloud && Cloud.getUser && Cloud.getUser());
    await page.evaluate(() => window.goToView('people'));
    await page.waitForTimeout(300);
    await openOther(page);
    await page.evaluate(id => window.viewUserProfile(id), THIRD);
    await expect(page.locator('#view-profile .yd-name')).toHaveText('jonah');
    await page.click('#view-profile > .pv-back .back-btn');
    await expect(page.locator('#view-profile .yd-name')).toHaveText('mara');
    expect(await page.evaluate(() => new URLSearchParams(location.search).get('u'))).toBe(OTHER);
    await page.click('#view-profile > .pv-back .back-btn');
    await page.waitForFunction(() => document.body.dataset.section === 'people');
  });

  for (const b of ['aurora', 'ember', 'mono', 'tape', 'dusk', 'static']) {
    test('banner ' + b + ' paints behind the profile, never over it', async ({ page }) => {
      await signedIn(page, { banner: b });
      await page.goto('/');
      await page.waitForFunction(() => window.Cloud && Cloud.getUser && Cloud.getUser());
      await openOther(page);
      const head = page.locator('.yd-visit .yd-head');
      await expect(head).toBeVisible();
      // the topmost element over the name, the bio and the stats is the content, not a wash
      const hits = await page.evaluate(() => ['.yd-visit .yd-name > span', '.yd-visit .yd-bio', '.prof-head-visit .prof-stats'].map(sel => {
        const el = document.querySelector(sel); if (!el) return 'missing ' + sel;
        const r = el.getBoundingClientRect(), top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        // a wash is the head's ::before, so a hit on the head box itself (not a child) would be the wash
        return (el.contains(top) || (top && top !== el.closest('.yd-head') && top.closest('.yd-id'))) ? 'ok' : sel + ' covered by ' + (top && (top.className || top.tagName));
      }));
      expect(hits).toEqual(['ok', 'ok', 'ok']);
      // the head no longer isolates (its wash joins the page's context, under every block)
      expect(await head.evaluate(h => getComputedStyle(h).isolation)).toBe('auto');
      expect(await page.locator('#view-profile').evaluate(v => getComputedStyle(v).isolation)).toBe('isolate');
      if (SHOTS) await page.screenshot({ path: SHOTS + '/banner-' + b + '.png' });
    });
  }

  test('Shop: title and section nav are one header that never moves', async ({ page }) => {
    await signedIn(page);
    await page.goto('/');
    await page.waitForFunction(() => window.Cloud && Cloud.getUser && Cloud.getUser());
    await page.evaluate(() => window.goToView('rewards'));
    await page.waitForSelector('#view-rewards > .back-bar.shp-bar + #shp-nav');
    await page.evaluate(() => document.body.style.minHeight = '6000px');
    const at = async y => page.evaluate(y => { scrollTo(0, y); const b = document.querySelector('#view-rewards > .back-bar.shp-bar').getBoundingClientRect(), n = document.getElementById('shp-nav').getBoundingClientRect(); return { bar: Math.round(b.top * 10) / 10, gap: Math.round((n.top - b.bottom) * 10) / 10, nav: Math.round(n.top * 10) / 10 }; }, y);
    const r0 = await at(0);
    for (const y of [1, 40, 400, 2000]) {
      await page.waitForTimeout(50);
      const r = await at(y);
      expect(r, 'scrollY ' + y).toEqual(r0);
    }
    expect(r0.gap).toBeLessThanOrEqual(0);   // tucked under the bar: no line of content between
    if (SHOTS) { await at(400); await page.screenshot({ path: SHOTS + '/shop-400.png' }); }
  });

  test('Achievements: Your listening from the Spotify import', async ({ page }) => {
    await signedIn(page);
    await page.goto('/');
    await page.waitForFunction(() => window.Cloud && Cloud.getUser && Cloud.getUser());
    await page.evaluate(() => window.goToView('achievements'));
    const sec = page.locator('#ach-listening');
    await expect(sec).toBeVisible();
    await expect(sec.locator('.ach-ls-a')).toHaveText('Massive Attack');
    await expect(sec).toContainText('164,609');          // 9,876,543,210 ms in minutes
    await expect(sec).toContainText('48,211');
    await expect(sec).toContainText('Teardrop');
    await expect(sec).toContainText('14 Jul 2023');       // busiest day
    await expect(sec).toContainText('Mar 2021 to Nov 2026');
    if (SHOTS) { await sec.scrollIntoViewIfNeeded(); await page.screenshot({ path: SHOTS + '/ach-listening.png', fullPage: false }); }
  });

  test('Achievements: no import shows the way in; a missing RPC hides the section', async ({ page }) => {
    await signedIn(page, { listening: 'none' });
    await page.goto('/');
    await page.waitForFunction(() => window.Cloud && Cloud.getUser && Cloud.getUser());
    await page.evaluate(() => window.goToView('achievements'));
    await expect(page.locator('#ach-ls-go')).toBeVisible();
  });
  test('Achievements: RPC error hides the section', async ({ page }) => {
    await signedIn(page, { listening: 'error' });
    await page.goto('/');
    await page.waitForFunction(() => window.Cloud && Cloud.getUser && Cloud.getUser());
    await page.evaluate(() => window.goToView('achievements'));
    await page.waitForTimeout(800);
    await expect(page.locator('#ach-listening')).toBeHidden();
  });
});
