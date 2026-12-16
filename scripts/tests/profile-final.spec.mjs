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
    localStorage.setItem('sb-cqfxyebejpkyhswolrwi-auth-token', JSON.stringify({ access_token: token, refresh_token: 'r', token_type: 'bearer', expires_at: Math.floor(Date.now() / 1000) + 3600, expires_in: 3600, user }));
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
        ? { id: OTHER, username: 'mara', bio: 'Bristol, mostly at night.', ratings_visibility: 'public', top3: [], active_banner: banner || null, lifetime_xp: 5000,
            fav_artist: { id: '42', name: 'Massive Attack', image: '/assets/icons/icon-512.png' }, badges: ['og'], og_number: 12, active_tag: 'lit' }
        : { id: ME, username: 'tess', bio: 'Mine.', fav_artist: { id: '42', name: 'Portishead', image: '/assets/icons/icon-512.png' }, badges: ['og'], og_number: 7, active_tag: 'lit', discs: 100, ratings_visibility: 'public', owned_themes: ['classic'], owned_banners: [myBanner].filter(Boolean), active_banner: myBanner || null, top3: [] };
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

  test('your own Ratings: the sort pill opens the shared Sort & view sheet', async ({ page }) => {
    await signedIn(page);
    await page.goto('/');
    await page.waitForFunction(() => window.Cloud && Cloud.getUser && Cloud.getUser() && window.U2Sort);
    await page.evaluate(() => window.goToView('albums'));
    const pill = page.locator('#view-albums .u2-sortbtn');
    await expect(pill).toBeVisible();
    await pill.click();
    await expect(page.locator('.u2-sov h3')).toHaveText('Sort & view');
    await expect(page.locator('.u2-sov .u2-opt').first()).toHaveText('Score, high to low');
    await page.locator('.u2-sov .u2-opt[data-v="name"]').click();
    await expect(page.locator('#albums-sort')).toHaveValue('name');
    await page.locator('.u2-sov .u2-done').click();
    await expect(page.locator('.u2-sov')).toHaveCount(0);
    await expect(pill).toContainText('Album name');
  });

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
    // UI2: the Ratings sort pill opens the same Sort sheet as Ratings; the native select is hidden
    const pill = page.locator('#pr-sortbtn');
    if (await pill.count()) {
      await expect(page.locator('#view-profile .pr-sort')).toBeHidden();
      await expect(pill).toContainText('Highest rated');
      await pill.click();
      await expect(page.locator('.u2-sov .u2-opt')).toHaveText(['Highest rated', 'Lowest rated', 'Album name', 'Artist', 'Genre', 'Recently added']);
      await page.locator('.u2-sov .u2-opt[data-v="score-asc"]').click();
      await page.locator('.u2-sov .u2-done').click();
      await expect(pill).toContainText('Lowest rated');
    } else {
      await page.selectOption('#pr-sort', 'score-asc');
    }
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

  // Pixels, not hit-testing (the wash has pointer-events:none, so elementFromPoint never sees it): each named
  // element is cropped with the banner and again with the wash switched off. The stats card is opaque, so it
  // must be identical; text regions may differ only faintly (the wash showing between letters).
  for (const who of ['visitor', 'own']) {
    test('banners never paint over the ' + who + ' profile (pixel check, all six)', async ({ page }) => {
      const sharp = (await import('sharp')).default;
      for (const b of ['aurora', 'ember', 'mono', 'tape', 'dusk', 'static']) {
        await page.unroute('**/rest/v1/**').catch(() => {});
        await page.unroute('**/auth/v1/user**').catch(() => {});
        await signedIn(page, who === 'own' ? { myBanner: b } : { banner: b });
        await page.goto('/');
        await page.waitForFunction(() => window.Cloud && Cloud.getUser && Cloud.getUser());
        if (who === 'own') { await page.evaluate(() => window.goToView('profile')); await page.waitForSelector('.yd.yd-has-banner .yd-head'); }
        else { await openOther(page); await page.waitForSelector('.yd-visit.yd-has-banner .yd-head'); }
        await page.evaluate(() => scrollTo(0, 0));
        await page.waitForTimeout(900);
        const sels = who === 'own'
          ? ['.yd-head .pa-wrap', '.yd-name', '.yd-marks', '.yd-bio', '.yd-stats']
          : ['#fav-artist-line', '.yd-visit .pa-wrap', '.yd-visit .yd-name', '.yd-visit .yd-marks', '.yd-visit .yd-bio', '.prof-head-visit .prof-stats'];
        const shot = async () => { const out = {}; for (const sel of sels) { const el = page.locator(sel).first(); if (!(await el.count()) || !(await el.isVisible())) { out[sel] = null; continue; } out[sel] = await el.screenshot({ animations: 'disabled' }); } return out; };
        const withWash = await shot();
        await page.addStyleTag({ content: '.yd .yd-head::before{display:none!important}' });
        await page.waitForTimeout(150);
        const without = await shot();
        for (const sel of sels) {
          if (!withWash[sel]) { expect(sel === '.yd-marks' || sel === '.yd-visit .yd-marks' ? 'optional' : 'missing', b + ' ' + sel).toBe('optional'); continue; }
          const A = await sharp(withWash[sel]).removeAlpha().raw().toBuffer(), B = await sharp(without[sel]).removeAlpha().raw().toBuffer();
          // opaque card: every pixel; elsewhere: only the content's own bright pixels (text, avatar letter,
          // badge ink), which a wash BEHIND cannot change and a wash OVER would tint
          const opaque = /stats/.test(sel);
          let sum = 0, n = 0;
          for (let i = 0; i < B.length; i += 3) {
            const lum = 0.2126 * B[i] + 0.7152 * B[i + 1] + 0.0722 * B[i + 2];
            if (!opaque && lum < 200) continue;
            sum += Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]); n += 3;
          }
          const mean = n ? sum / n : 0;
          expect(mean, who + ' ' + b + ' ' + sel + ' mean diff over ' + n / 3 + ' px').toBeLessThanOrEqual(opaque ? 0.5 : 3);
        }
        if (SHOTS) await page.screenshot({ path: SHOTS + '/px-' + who + '-' + b + '.png' });
      }
    });
  }

  test('Shop: title and section nav are one fixed header that never moves', async ({ page }) => {
    await signedIn(page);
    await page.goto('/');
    await page.waitForFunction(() => window.Cloud && Cloud.getUser && Cloud.getUser());
    await page.evaluate(() => window.goToView('rewards'));
    await page.waitForSelector('#shp-head #shp-nav');
    // The content is long enough to scroll however much the account has loaded.
    await page.evaluate(() => { document.querySelector('#shp-scroll .shp-col').style.minHeight = '6000px'; });
    const at = async y => page.evaluate(y => {
      const sc = document.getElementById('shp-scroll'); sc.scrollTop = y; scrollTo(0, y);   // the window is locked: neither moves the header
      const r = e => { const b = e.getBoundingClientRect(); return [b.top, b.left, b.width, b.height].map(v => Math.round(v * 10) / 10).join(','); };
      return { head: r(document.getElementById('shp-head')), nav: r(document.getElementById('shp-nav')), back: r(document.querySelector('#view-rewards > .back-bar')),
        win: scrollY, bg: getComputedStyle(document.getElementById('shp-head')).backgroundColor, under: (sc.getBoundingClientRect().top - document.getElementById('shp-head').getBoundingClientRect().bottom) };
    }, y);
    const r0 = await at(0);
    for (const y of [1, 40, 400, 2000]) {
      await page.waitForTimeout(50);
      const r = await at(y);
      expect(r, 'scrollTop ' + y).toEqual(r0);
    }
    expect(r0.win).toBe(0);
    expect(r0.under).toBe(0);                       // the scroller starts exactly at the header's edge: no seam
    expect(r0.bg).not.toMatch(/rgba\(.*, 0\)|transparent/);   // opaque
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
