// Shop 1.0.2 (view-rewards), signed in on a mocked wallet: one continuous page,
// fixed header (title + section nav) over its own scroller, free spin every six hours, every cosmetic section, and
// the money paths against mocked server answers. SHOTS=<dir> writes screenshots.
import { test, expect, start } from './fixtures.mjs';
import { setup } from './ios-setup.mjs';
const POOL = [
  { key: 'c_discs', kind: 'discs', label: '3,000 Discs', amount: 3000, ref: null, weight: 450, tier: 'common' },
  { key: 'r_discs', kind: 'discs', label: '6,000 Discs', amount: 6000, ref: null, weight: 150, tier: 'rare' },
  { key: 'fr_sleeve', kind: 'frame', label: 'Card Sleeve', amount: 17500, ref: 'sleeve', weight: 65, tier: 'rare' },
  { key: 't_canopy', kind: 'theme', label: 'Jade', amount: 18000, ref: 'canopy', weight: 65, tier: 'rare' },
  { key: 'e_discs', kind: 'discs', label: '12,000 Discs', amount: 12000, ref: null, weight: 90, tier: 'epic' },
  { key: 'fl_foil', kind: 'flair', label: 'Gold Foil', amount: 22500, ref: 'foil', weight: 40, tier: 'epic' },
  { key: 'fr_groove', kind: 'frame', label: 'Groove', amount: 22500, ref: 'groove', weight: 40, tier: 'epic' },
  { key: 'l_discs', kind: 'discs', label: '30,000 Discs', amount: 30000, ref: null, weight: 35, tier: 'legendary' },
  { key: 't_bop', kind: 'theme', label: 'Midnight', amount: 25000, ref: 'bop', weight: 25, tier: 'legendary' },
  { key: 'd_20k', kind: 'discs', label: '20,000 Discs', amount: 20000, ref: null, weight: 25, tier: 'legendary' },
  { key: 'tag', kind: 'tag', label: 'Producer tag', amount: 50000, ref: null, weight: 8, tier: 'mythic' },
  { key: 'm_discs', kind: 'discs', label: '100,000 Discs', amount: 100000, ref: null, weight: 4, tier: 'mythic' },
  { key: 'd_75k', kind: 'discs', label: '75,000 Discs', amount: 75000, ref: null, weight: 3, tier: 'mythic' }
];
const ME = '00000000-0000-4000-8000-000000000001';
const day = n => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
const iso = ms => new Date(Date.now() + ms).toISOString();
const SECS = ['rewards', 'boosts', 'spin', 'themes', 'tags', 'flair', 'frames', 'banners'];

async function open(page, { vp = { width: 393, height: 852 }, profile = {}, status, spin, reduced } = {}) {
  await page.setViewportSize(vp);
  if (reduced) await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => { localStorage.setItem('vinall_ui2', '1'); });
  await setup(page);
  const p = Object.assign({ id: ME, username: 'Ben', avatar_url: '', top3: [], discs: 23710708, lifetime_xp: 40000, ratings_visibility: 'public',
    login_streak: 9, login_last_date: day(0), streak_freezes: 2, owned_themes: ['classic', 'press', 'bop', 'soul', 'velvet', 'canopy'], active_theme: 'velvet',
    owned_tags: ['twentyone', 'lit'], owned_flairs: ['foil', 'phosphor', 'bleed'], active_flair: 'phosphor',
    owned_frames: ['sleeve', 'splice', 'spindle'], active_frame: 'spindle', owned_banners: [], album_picks: 2 }, profile);
  const calls = { spin: [], patch: [] };
  await page.route(/supabase\.co\/rest\/v1\/profiles/, r => {
    const m = r.request().method(); if (m === 'PATCH' || m === 'POST') { const b = r.request().postDataJSON(); calls.patch.push(b); const row = Object.assign(p, Array.isArray(b) ? b[0] : b); return r.fulfill({ json: r.request().headers().accept?.includes('object+json') ? row : [row] }); }
    return r.fulfill({ json: r.request().headers().accept?.includes('object+json') ? p : [p] });
  });
  await page.route(/rest\/v1\/spin_items/, r => r.fulfill({ json: POOL }));
  await page.route(/rest\/v1\/rpc\/spin_status/, r => r.fulfill({ json: status || { available: true, next_at: null, server_now: new Date().toISOString(), last: null } }));
  await page.route(/rest\/v1\/rpc\/spin_free_available/, r => r.fulfill({ json: true }));
  await page.route(/rest\/v1\/rpc\/wallet_spin/, r => { calls.spin.push(r.request().postDataJSON()); return spin ? spin(r, calls.spin.length) : r.fulfill({ json: { key: 't_canopy', kind: 'theme', label: 'Jade', ref: 'canopy', tier: 'rare', gained: 0, granted: 'Jade', free: true, discs: p.discs, at: new Date().toISOString(), next_at: iso(6 * 3600e3), server_now: new Date().toISOString() } }); });
  await start(page); await page.evaluate(() => Cloud.ready);
  await page.evaluate(() => goToView('rewards'));
  await page.waitForTimeout(1200);
  return { calls, profile: p };
}
const shot = async (page, name) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); };

for (const vp of [{ width: 375, height: 667 }, { width: 393, height: 852 }, { width: 440, height: 956 }]) {
  test(`shop page renders as one scroll (${vp.width})`, async ({ page, browserName }) => {
    test.setTimeout(90000);
    await open(page, { vp });
    const tag = browserName + '-' + vp.width;
    await shot(page, tag + '-0-top');
    await expect(page.locator('#rewards-body .shp-stop')).toHaveCount(7);
    await expect(page.locator('#rewards-body .shp-seven')).toBeVisible();
    await expect(page.locator('#store-feat [data-buy-boost]')).toHaveCount(2);
    // The title and the nav are one fixed header; the nav lists every section in order.
    await expect(page.locator('#shp-head .shp-mast h2')).toHaveText('Shop');
    expect(await page.$$eval('#shp-nav [data-shp-go]', b => b.map(x => x.dataset.shpGo))).toEqual(SECS);
    expect(await page.$$eval('#view-rewards [data-shp-sec]', s => s.map(x => x.dataset.shpSec))).toEqual(SECS);
    for (const k of ['themes', 'tags', 'flair', 'frames', 'banners']) await expect(page.locator(`.shp-grid[data-cat="${k}"] .shop-item`).first()).toBeAttached();
    // Previews are drawn on the real name and avatar.
    await expect(page.locator('.shp-grid[data-cat="flair"] .sw-word').first()).toHaveText('Ben');
    await expect(page.locator('.shp-grid[data-cat="frames"] .sw-init').first()).toHaveText('B');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    // Each tab: the section's heading lands just under the pinned nav, never under it.
    for (const k of SECS.slice(1)) {
      await page.locator(`#shp-nav [data-shp-go="${k}"]`).click();
      await page.waitForTimeout(1300);
      const m = await page.evaluate(k => {
        const nav = document.getElementById('shp-nav').getBoundingClientRect();
        const sec = document.querySelector(`[data-shp-sec="${k}"]`);
        const h = (sec.querySelector('.shp-h') || sec).getBoundingClientRect();
        const bar = document.querySelector('#view-rewards > .back-bar').getBoundingClientRect();
        return { navTop: nav.top, navBottom: nav.bottom, barBottom: bar.bottom, hTop: h.top, atEnd: (s => s.scrollTop + s.clientHeight >= s.scrollHeight - 4)(document.getElementById('shp-scroll')),
          sel: document.querySelector('#shp-nav [aria-selected="true"]').dataset.shpGo };
      }, k);
      expect(m.navTop).toBeGreaterThanOrEqual(m.barBottom - 1);
      expect(m.hTop).toBeGreaterThanOrEqual(m.navBottom - 12);
      if (!m.atEnd) expect(m.hTop).toBeLessThan(m.navBottom + 60);
      expect(m.sel).toBe(k);
      await shot(page, `${tag}-${SECS.indexOf(k)}-${k}`);
    }
    // Scrolling by hand moves the selected tab.
    await page.evaluate(() => { const t = document.querySelector('[data-shp-sec="tags"]'); const sc = document.getElementById('shp-scroll'); sc.scrollTop += t.getBoundingClientRect().top - sc.getBoundingClientRect().top - 10; });
    await page.waitForTimeout(400);
    await expect(page.locator('#shp-nav [aria-selected="true"]')).toHaveAttribute('data-shp-go', 'tags');
    // The last card clears the floating tab bar.
    await page.evaluate(() => { const sc = document.getElementById('shp-scroll'); sc.scrollTop = sc.scrollHeight; });
    await page.waitForTimeout(300);
    const m = await page.evaluate(() => {
      const nav = [...document.querySelectorAll('.vx-tabbar, #modes, nav.modes, .nav-glass, .tabbar')].find(n => { const r = n.getBoundingClientRect(); return r.height > 20 && r.bottom > innerHeight - 140 && getComputedStyle(n).visibility !== 'hidden'; });
      const items = [...document.querySelectorAll('#store .shop-item')];
      return { nav: !!nav, navTop: nav && nav.getBoundingClientRect().top, lastBottom: items[items.length - 1].getBoundingClientRect().bottom };
    });
    expect(m.nav).toBe(true);
    expect(m.lastBottom).toBeLessThanOrEqual(m.navTop + 1);
  });
}

test('spin: free, lands on the server prize, then counts down', async ({ page, browserName }) => {
  test.setTimeout(60000);
  await open(page);
  await page.locator('#shp-nav [data-shp-go="spin"]').click();
  await page.waitForTimeout(1200);
  const go = page.locator('#draw-go');
  await expect(go).toHaveClass(/is-ready/);
  await expect(go).toContainText('Free Spin');
  await shot(page, browserName + '-spin-ready');
  await go.click();
  await expect(page.locator('#draw-window')).toHaveClass(/landed/, { timeout: 9000 });
  await expect(page.locator('#draw-result')).toContainText('Jade');
  const hit = await page.evaluate(() => {
    const w = document.getElementById('draw-window').getBoundingClientRect(), mid = w.left + w.width / 2;
    const t = [...document.querySelectorAll('#draw-strip .draw-tile')].find(x => { const r = x.getBoundingClientRect(); return r.left <= mid && r.right >= mid; });
    return t && t.classList.contains('dt-won') && t.textContent;
  });
  expect(hit).toContain('Jade');
  await expect(go).toBeDisabled();
  await expect(go).toContainText(/Next free spin\s*5:59:\d\d/);
  await page.waitForTimeout(800);
  await shot(page, browserName + '-spin-landed');
});

test('spin: cooldown is the server clock, not the device clock', async ({ page }) => {
  test.setTimeout(60000);
  // Server says 2h left; the device clock is 3 days ahead of the server.
  const serverNow = new Date(Date.now() - 3 * 86400e3);
  const { calls } = await open(page, { status: { available: false, next_at: new Date(serverNow.getTime() + 2 * 3600e3).toISOString(), server_now: serverNow.toISOString(), last: null } });
  const go = page.locator('#draw-go');
  await expect(go).toBeDisabled();
  await expect(go).toContainText(/1:59:\d\d|2:00:00/);
  await go.click({ force: true });
  expect(calls.spin.length).toBe(0);
});

test('spin: a dropped answer is retried with the same nonce and lands once', async ({ page }) => {
  test.setTimeout(60000);
  const { calls } = await open(page, { spin: (r, n) => n === 1 ? r.abort('failed')
    : r.fulfill({ json: { key: 'e_discs', kind: 'discs', label: '12,000 Discs', tier: 'epic', gained: 12000, granted: '12,000 Discs', replay: true, discs: 23722708, at: new Date().toISOString(), next_at: iso(6 * 3600e3), server_now: new Date().toISOString() } }) });
  await page.locator('#draw-go').click();
  await expect(page.locator('#draw-window')).toHaveClass(/landed/, { timeout: 12000 });
  expect(calls.spin.length).toBe(2);
  expect(calls.spin[0].p_nonce).toBeTruthy();
  expect(calls.spin[1].p_nonce).toBe(calls.spin[0].p_nonce);
  await expect(page.locator('#draw-result')).toContainText('12,000 Discs');
  expect(await page.evaluate(() => Wallet.get().discs)).toBe(23722708);
});

test('spin: a result missed while away is shown on return', async ({ page }) => {
  test.setTimeout(60000);
  await page.addInitScript(() => localStorage.setItem('crate_spin_seen_v1', '2026-01-01T00:00:00Z'));
  const last = { key: 'fl_foil', kind: 'flair', label: 'Gold Foil', tier: 'epic', granted: 'Gold Foil', gained: 0, at: new Date(Date.now() - 60e3).toISOString() };
  await open(page, { status: { available: false, next_at: iso(6 * 3600e3 - 60e3), server_now: new Date().toISOString(), last } });
  await expect(page.locator('#draw-result')).toContainText('Gold Foil');
  await expect(page.locator('#draw-window')).toHaveClass(/landed/);
});

test('shop buys, claims and equips', async ({ page }) => {
  test.setTimeout(60000);
  const { calls } = await open(page, { profile: { discs: 100000, login_streak: 10, login_last_date: day(1), owned_themes: ['classic', 'press'], active_theme: 'classic', owned_tags: [], owned_flairs: ['foil'], active_flair: null, owned_frames: [], active_frame: null } });
  let buys = 0;
  await page.route(/rest\/v1\/rpc\/wallet_buy/, async r => { buys++; await new Promise(f => setTimeout(f, 300)); const b = r.request().postDataJSON(); r.fulfill({ json: b.p_kind === 'flair' ? { discs: 95000, owned_flairs: ['foil', b.p_key] } : { discs: 95000, streak_freezes: 3 } }); });
  const until = new Date(Date.now() + 3 * 3600e3).toISOString();
  await page.route(/rest\/v1\/rpc\/wallet_activate_double/, r => r.fulfill({ json: { discs: 85000, boost_until: until } }));
  await page.route(/rest\/v1\/rpc\/wallet_daily_login/, r => r.fulfill({ json: { login_streak: 11, login_last_date: day(0), discs: 88000, earned: 3000 } }));
  await page.locator('[data-buy-boost="freeze"]').click();
  await expect(page.locator('.shp-boost-freeze .shp-boost-st')).toContainText('3 held', { timeout: 5000 });
  await page.locator('[data-buy-boost="double"]').click();
  await expect(page.locator('.shp-boost-double .shp-price.is-on')).toContainText('left', { timeout: 5000 });
  await page.evaluate(d => { Wallet.get().login_last_date = d; renderRewards(); }, day(1));
  await page.locator('#rewards-body button.shp-claim').click();
  await expect(page.locator('#rewards-body .shp-claimed')).toBeVisible({ timeout: 5000 });
  // Buy a flair: a double tap is ONE purchase; then it is worn.
  buys = 0;
  const chrome = page.locator('[data-buy-flair="chrome"]');
  await chrome.scrollIntoViewIfNeeded();
  await chrome.dblclick();
  await expect(page.locator('.shp-grid[data-cat="flair"] .shop-item.is-active[data-row="flair:chrome"]')).toBeVisible({ timeout: 6000 });
  expect(buys).toBe(1);
  // Short of Discs: the tap says so and the server is never asked.
  await page.evaluate(() => { Wallet.get().discs = 10; renderShop(); });
  const holo = page.locator('[data-buy-flair="holo"]');
  await holo.scrollIntoViewIfNeeded();
  await holo.click();
  await page.waitForTimeout(400);
  expect(buys).toBe(1);
  // Equip in place: the card is the same node and the page does not move.
  const theme = page.locator('[data-equip-theme="press"]');
  await theme.scrollIntoViewIfNeeded();
  const y0 = await page.evaluate(() => { window._n = document.querySelector('[data-row="theme:press"]'); return document.getElementById('shp-scroll').scrollTop; });
  await theme.click();
  await expect(page.locator('.shp-grid .shop-item.is-active[data-row="theme:press"]')).toBeVisible();
  const after = await page.evaluate(() => ({ y: document.getElementById('shp-scroll').scrollTop, same: window._n === document.querySelector('[data-row="theme:press"]'), theme: document.documentElement.dataset.theme }));
  expect(after.same).toBe(true);
  expect(Math.abs(after.y - y0)).toBeLessThanOrEqual(1);
  expect(after.theme).toBe('press');
  await expect(page.locator('.shp-grid .shop-item.is-active[data-row^="theme:"]')).toHaveCount(1);
  await page.waitForTimeout(300);
  expect(calls.patch.some(b => b && b.active_theme === 'press')).toBe(true);
  // Wearing None on flair writes null.
  await page.locator('[data-equip-flair="none"]').click();
  await page.waitForTimeout(300);
  expect(calls.patch.some(b => b && 'active_flair' in b && b.active_flair === null)).toBe(true);
  await expect(page.locator('.shp-grid[data-cat="flair"] .shop-item.is-active')).toHaveCount(1);
});

test('reduced motion: nav jumps, spin still lands', async ({ page }) => {
  test.setTimeout(60000);
  await open(page, { reduced: true });
  await page.locator('#shp-nav [data-shp-go="frames"]').click();
  await page.waitForTimeout(250);
  const top = await page.evaluate(() => document.querySelector('[data-shp-sec="frames"] .shp-h').getBoundingClientRect().top - document.getElementById('shp-nav').getBoundingClientRect().bottom);
  expect(top).toBeGreaterThanOrEqual(-12);
  expect(top).toBeLessThan(60);
  await page.locator('#shp-nav [data-shp-go="spin"]').click();
  await page.locator('#draw-go').click();
  await expect(page.locator('#draw-window')).toHaveClass(/landed/, { timeout: 9000 });
});

test('all six themes switch, paint and survive a reload', async ({ page, browserName }) => {
  test.setTimeout(120000);
  const { calls } = await open(page, { profile: { active_theme: 'velvet' } });
  const KEYS = { classic: '', press: 'press', bop: 'bop', soul: 'soul', velvet: 'velvet', canopy: 'canopy' };
  const seen = {};
  for (const [key, attr] of Object.entries(KEYS)) {
    const btn = page.locator(`[data-equip-theme="${key}"]`);
    const clicked = (await btn.count()) > 0; if (clicked) await btn.click();
    await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme || '')).toBe(attr);
    const look = await page.evaluate(() => {
      const cs = getComputedStyle(document.documentElement), b = getComputedStyle(document.body);
      const ar = document.createElement('div'); ar.className = 'hm-ar'; document.body.appendChild(ar);
      const arh = getComputedStyle(ar).getPropertyValue('--ar-h').trim(); ar.remove();
      return { accent: cs.getPropertyValue('--accent').trim(), bg: cs.getPropertyValue('--bg').trim(), img: getComputedStyle(document.body, '::after').backgroundImage, arh,
        sel: getComputedStyle(document.querySelector('#shp-nav button[aria-selected="true"]')).backgroundColor };
    });
    seen[key] = look;
    if (attr) { expect(look.img).toContain('gradient'); expect(look.arh).not.toBe(''); }
    else expect(look.img).toBe('none'); // Obsidian: plain black, as at boot
    if (clicked) expect(calls.patch.some(b => b && b.active_theme === key)).toBe(true);
    await page.evaluate(() => { document.getElementById('shp-scroll').scrollTop = 0; });
    await shot(page, `${browserName}-theme-${key}`);
  }
  // Six distinct accents and grounds.
  expect(new Set(Object.values(seen).map(s => s.accent)).size).toBe(6);
  expect(new Set(Object.values(seen).map(s => s.bg)).size).toBe(6);
  // Jade is equipped last: a cold reload paints it before any script runs.
  await page.reload(); await page.waitForTimeout(800);
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('canopy');
});

test('day-7 pick: every eligible item says Choose, one claim, the virji tag never', async ({ page }) => {
  test.setTimeout(60000);
  await open(page, { profile: { discs: 5, cosmetic_picks: 1, owned_tags: ['virji'], owned_flairs: [], active_flair: null } });
  let claims = [];
  await page.route(/rest\/v1\/rpc\/cosmetic_choice_claim/, async r => { claims.push(r.request().postDataJSON()); await new Promise(f => setTimeout(f, 300)); r.fulfill({ json: { ok: true, cosmetic_picks: 0, discs: 5, owned_flairs: ['chrome'] } }); });
  await expect(page.locator('.shp-pickbar')).toContainText('A free pick');
  await expect(page.locator('[data-pick-kind="theme"], [data-pick-kind="tag"]').first()).toBeVisible();
  await expect(page.locator('[data-buy-flair]')).toHaveCount(0); // short of Discs, still Choose
  await expect(page.locator('[data-pick-key="virji"], [data-pick-key="classic"], [data-pick-key="none"]')).toHaveCount(0);
  await shot(page, 'pick');
  const chrome = page.locator('[data-pick-kind="flair"][data-pick-key="chrome"]');
  await chrome.scrollIntoViewIfNeeded();
  await chrome.click();
  await page.locator('#ask-yes').click();
  await expect(page.locator('.shp-grid .shop-item.is-active[data-row="flair:chrome"]')).toBeVisible({ timeout: 6000 });
  expect(claims).toEqual([{ p_kind: 'flair', p_key: 'chrome' }]);
  await expect(page.locator('.shp-pickbar')).toHaveCount(0);
  await expect(page.locator('[data-pick-kind]')).toHaveCount(0);
});
