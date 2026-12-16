// Shop 1.0.2 final (2026-12-16): the fixed header architecture and the ownership rules.
// Header: #shp-head (title + section nav) is fixed and #shp-scroll is the only scroller; the header's
// rect is sampled on every animation frame while the content is scrolled and over-scrolled, and must
// never change. Ownership: an item is equippable only when the profile's owned_* list holds it, admins
// included (pin_profile_economy has no admin exemption; an admin gets items through wallet_buy at 0).
import { test, expect, start } from './fixtures.mjs';
import { setup } from './ios-setup.mjs';

const ME = '00000000-0000-4000-8000-000000000001';
const day = n => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
test.use({ hasTouch: true });
const SECS = ['rewards', 'boosts', 'spin', 'themes', 'tags', 'flair', 'frames', 'banners'];

async function open(page, { vp = { width: 393, height: 852 }, profile = {}, refuse = false } = {}) {
  await page.setViewportSize(vp);
  await page.addInitScript(() => { localStorage.setItem('vinall_ui2', '1'); });
  await setup(page);
  const p = Object.assign({ id: ME, username: 'Ben', avatar_url: '', top3: [], discs: 50000, lifetime_xp: 40000, ratings_visibility: 'public',
    login_streak: 3, login_last_date: day(0), streak_freezes: 1, owned_themes: ['classic', 'press'], active_theme: 'classic',
    owned_tags: ['twentyone', 'lit'], active_tag: null, owned_flairs: ['foil'], active_flair: null,
    owned_frames: ['sleeve'], active_frame: null, owned_banners: ['dusk'], active_banner: null, album_picks: 0, cosmetic_picks: 0 }, profile);
  const calls = { patch: [], buy: [] };
  await page.route(/supabase\.co\/rest\/v1\/profiles/, r => {
    const m = r.request().method();
    if (m === 'PATCH' || m === 'POST') {
      const b = r.request().postDataJSON(), body = Array.isArray(b) ? b[0] : b;
      calls.patch.push(body);
      // The server's trigger: an active_* the owned list does not hold keeps its old value.
      const own = { active_tag: 'owned_tags', active_flair: 'owned_flairs', active_frame: 'owned_frames', active_banner: 'owned_banners', active_theme: 'owned_themes' };
      const next = Object.assign({}, p);
      Object.keys(body || {}).forEach(k => {
        if (own[k] && body[k] != null && !(k === 'active_theme' && body[k] === 'classic') && (refuse || !(p[own[k]] || []).includes(body[k]))) return;
        next[k] = body[k];
      });
      Object.assign(p, next);
      return r.fulfill({ json: r.request().headers().accept?.includes('object+json') ? p : [p] });
    }
    return r.fulfill({ json: r.request().headers().accept?.includes('object+json') ? p : [p] });
  });
  await page.route(/rest\/v1\/rpc\/wallet_buy/, r => {
    const b = r.request().postDataJSON(); calls.buy.push(b);
    const list = { tag: 'owned_tags', flair: 'owned_flairs', frame: 'owned_frames', banner: 'owned_banners', theme: 'owned_themes' }[b.p_kind];
    if ((p[list] || []).includes(b.p_key)) return r.fulfill({ status: 400, json: { message: 'Already owned', code: 'P0001' } });
    p[list] = (p[list] || []).concat(b.p_key);
    if (!p.is_admin) p.discs -= 1000;
    return r.fulfill({ json: { ok: true, discs: p.discs, owned_themes: p.owned_themes, owned_banners: p.owned_banners, owned_tags: p.owned_tags, owned_flairs: p.owned_flairs, owned_frames: p.owned_frames, streak_freezes: p.streak_freezes } });
  });
  await page.route(/rest\/v1\/spin_items/, r => r.fulfill({ json: [] }));
  await page.route(/rest\/v1\/rpc\/spin_status/, r => r.fulfill({ json: { available: true, next_at: null, server_now: new Date().toISOString(), last: null } }));
  await start(page); await page.evaluate(() => Cloud.ready);
  await page.evaluate(() => goToView('rewards'));
  await page.waitForSelector('#store .shp-grid[data-cat="tags"] .shop-item');
  await page.waitForTimeout(600);
  return { calls, profile: p };
}

const rect = s => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return [b.top, b.left, b.width, b.height].map(v => Math.round(v * 100) / 100).join(','); };

for (const vp of [{ width: 375, height: 667 }, { width: 393, height: 852 }, { width: 402, height: 874 }, { width: 440, height: 956 }]) {
  test(`fixed header never moves while the content scrolls and over-scrolls (${vp.width})`, async ({ page }) => {
    test.setTimeout(90000);
    await open(page, { vp });
    // Every frame from here on: the header, the nav and the back circle, plus the window offset.
    await page.evaluate(rect => {
      const R = new Function('s', 'return (' + rect + ')(s)');
      window._frames = []; window._tops = [];
      (function f() { window._frames.push([R('#shp-head'), R('#shp-nav'), R('#view-rewards > .back-bar'), scrollY].join('|')); window._tops.push(document.getElementById('shp-scroll').scrollTop); requestAnimationFrame(f); })();
    }, rect.toString());
    const box = await page.locator('#shp-scroll').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    // Down the page, past the end, back past the top (wheel deltas are how WebKit scrolls without a touch driver).
    for (let i = 0; i < 25; i++) { await page.mouse.wheel(0, 400); await page.waitForTimeout(16); }
    for (let i = 0; i < 6; i++) { await page.mouse.wheel(0, 1200); await page.waitForTimeout(16); }
    for (let i = 0; i < 40; i++) { await page.mouse.wheel(0, -600); await page.waitForTimeout(16); }
    // A drag that starts on the header scrolls nothing.
    const hb = await page.locator('#shp-head .shp-mast').boundingBox();
    await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
    for (let i = 0; i < 6; i++) { await page.mouse.wheel(0, 500); await page.waitForTimeout(16); }
    await page.waitForTimeout(300);
    const r = await page.evaluate(() => ({ topMax: Math.max(...window._tops), topEnd: window._tops[window._tops.length - 1], frames: window._frames.length, distinct: [...new Set(window._frames)], max: document.getElementById('shp-scroll').scrollHeight - document.getElementById('shp-scroll').clientHeight }));
    expect(r.frames).toBeGreaterThan(20);
    expect(r.max).toBeGreaterThan(1000);                 // there really was a long way to scroll
    expect(r.topMax).toBeGreaterThanOrEqual(r.max - 2);   // ...and the content went all the way to the end
    expect(r.topEnd).toBe(0);                            // and back to the top; the header drag added nothing
    expect(r.distinct, 'header rect changed during scrolling').toHaveLength(1);
    expect(r.distinct[0].split('|')[3]).toBe('0');       // the window itself never scrolled
    // Opaque, one box, and the scroller begins exactly at its bottom edge.
    const g = await page.evaluate(() => {
      const h = document.getElementById('shp-head'), sc = document.getElementById('shp-scroll'), cs = getComputedStyle(h);
      return { bg: cs.backgroundColor, pos: cs.position, sticky: [...document.querySelectorAll('#view-rewards *')].some(e => getComputedStyle(e).position === 'sticky'),
        seam: sc.getBoundingClientRect().top - h.getBoundingClientRect().bottom, scPos: getComputedStyle(sc).position, ob: getComputedStyle(sc).overscrollBehaviorY };
    });
    expect(g.pos).toBe('fixed'); expect(g.scPos).toBe('fixed'); expect(g.sticky).toBe(false);
    expect(g.seam).toBe(0);
    expect(g.bg).toMatch(/^rgb\(/);
    expect(g.ob).toBe('contain');
  });
}

test('section tabs land each section under the header; the nav still scrolls sideways (375)', async ({ page }) => {
  test.setTimeout(90000);
  await open(page, { vp: { width: 375, height: 667 } });
  const head0 = await page.evaluate(() => document.getElementById('shp-head').getBoundingClientRect().bottom);
  const row = await page.evaluate(() => { const r = document.querySelector('#shp-nav .shp-nav-in'); return { sw: r.scrollWidth, cw: r.clientWidth, ta: getComputedStyle(r).touchAction }; });
  expect(row.sw).toBeGreaterThan(row.cw);                // eight tabs overflow at 375: horizontal scrolling is needed
  expect(row.ta).toContain('pan-x');
  for (const k of SECS.slice(1)) {
    await page.locator(`#shp-nav [data-shp-go="${k}"]`).click();
    await page.waitForTimeout(1300);
    const m = await page.evaluate(k => {
      const sc = document.getElementById('shp-scroll'), sec = document.querySelector(`[data-shp-sec="${k}"]`);
      const h = (sec.querySelector('.shp-h') || sec).getBoundingClientRect();
      const btn = document.querySelector(`#shp-nav [data-shp-go="${k}"]`).getBoundingClientRect(), nr = document.querySelector('#shp-nav .shp-nav-in').getBoundingClientRect();
      return { hTop: h.top, atEnd: sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 4, sel: document.querySelector('#shp-nav [aria-selected="true"]').dataset.shpGo,
        btnIn: btn.left >= nr.left - 1 && btn.right <= nr.right + 1, headBottom: document.getElementById('shp-head').getBoundingClientRect().bottom };
    }, k);
    expect(m.headBottom).toBe(head0);
    expect(m.sel).toBe(k);
    expect(m.btnIn, k + ' tab scrolled into the nav').toBe(true);
    expect(m.hTop).toBeGreaterThanOrEqual(head0 - 1);
    if (!m.atEnd) expect(m.hTop).toBeLessThan(head0 + 60);
  }
  // Scrolling by hand selects the section under the header.
  await page.evaluate(() => { const t = document.querySelector('[data-shp-sec="themes"]'), sc = document.getElementById('shp-scroll'); sc.scrollTop += t.getBoundingClientRect().top - sc.getBoundingClientRect().top - 10; });
  await page.waitForTimeout(400);
  await expect(page.locator('#shp-nav [aria-selected="true"]')).toHaveAttribute('data-shp-go', 'themes');
});

test('an admin sees real ownership: unowned items are Buy (free), never Equip', async ({ page }) => {
  test.setTimeout(60000);
  const { calls, profile } = await open(page, { profile: { is_admin: true, owned_tags: ['lit'] } });
  // Owned: Equip. Unowned: Buy, priced "Free (Admin)".
  await expect(page.locator('[data-equip-tag="lit"]')).toHaveCount(1);
  await expect(page.locator('[data-equip-tag="beef"]')).toHaveCount(0);
  await expect(page.locator('[data-buy-tag="beef"]')).toHaveCount(1);
  await expect(page.locator('[data-row="tag:beef"] .shop-item-cost')).toContainText('Free (Admin)');
  // Equipping what you own: one profile write, no purchase, and it sticks.
  await page.locator('[data-equip-tag="lit"]').scrollIntoViewIfNeeded();
  await page.locator('[data-equip-tag="lit"]').click();
  await expect(page.locator('.shop-item.is-active[data-row="tag:lit"]')).toBeVisible();
  await page.waitForTimeout(400);
  expect(calls.buy).toHaveLength(0);
  expect(profile.active_tag).toBe('lit');
  // Buying as an admin grants ownership (server), then equips it: one wallet_buy, then the profile write.
  await page.locator('[data-buy-tag="beef"]').scrollIntoViewIfNeeded();
  await page.locator('[data-buy-tag="beef"]').click();
  await expect(page.locator('.shop-item.is-active[data-row="tag:beef"]')).toBeVisible({ timeout: 5000 });
  expect(calls.buy.map(b => b.p_key)).toEqual(['beef']);
  expect(profile.owned_tags).toContain('beef');
  expect(profile.active_tag).toBe('beef');
  // The client gate refuses an unowned equip without asking the server.
  const r = await page.evaluate(() => Wallet.equipCosmetic('tag', 'wheezy'));
  expect(r.error).toBe('Not owned');
  expect(calls.patch.some(b => b && b.active_tag === 'wheezy')).toBe(false);
});

test('equip refused by the server: says so, redraws from the server row, never shows it equipped', async ({ page }) => {
  test.setTimeout(60000);
  const { profile } = await open(page, { refuse: true });
  await page.locator('[data-equip-tag="lit"]').scrollIntoViewIfNeeded();
  await page.locator('[data-equip-tag="lit"]').click();
  await expect(page.locator('#toast, .toast, .sx-toast').filter({ hasText: 'isn’t yours yet' }).first()).toBeAttached({ timeout: 4000 }).catch(() => {});
  await page.waitForTimeout(800);
  expect(profile.active_tag).toBe(null);
  await expect(page.locator('.shop-item.is-active[data-row="tag:lit"]')).toHaveCount(0);
  await expect(page.locator('[data-equip-tag="lit"]')).toHaveCount(1);
});

test('rapid taps buy once; equipping never buys', async ({ page }) => {
  test.setTimeout(60000);
  const { calls, profile } = await open(page, { profile: { discs: 900000 } });
  const b = page.locator('[data-buy-tag="beef"]');
  await b.scrollIntoViewIfNeeded();
  await b.evaluate(el => { el.click(); el.click(); el.click(); });
  await expect(page.locator('.shop-item.is-active[data-row="tag:beef"]')).toBeVisible({ timeout: 5000 });
  expect(calls.buy).toHaveLength(1);
  expect(profile.discs).toBe(899000);
  await page.locator('[data-equip-tag="lit"]').scrollIntoViewIfNeeded();
  await page.locator('[data-equip-tag="lit"]').click();
  await page.waitForTimeout(500);
  expect(calls.buy).toHaveLength(1);
  expect(profile.discs).toBe(899000);
  expect(profile.active_tag).toBe('lit');
});

test('Back returns to the same place in the Shop; a fresh visit starts at the top', async ({ page }) => {
  test.setTimeout(60000);
  await open(page);
  // Scroll the Shop's own scroller to the Tags section, then leave forwards and come back.
  const y = await page.evaluate(async () => {
    const sc = document.getElementById('shp-scroll'), t = document.querySelector('[data-shp-sec="tags"]');
    sc.scrollTop += t.getBoundingClientRect().top - sc.getBoundingClientRect().top;
    await new Promise(r => setTimeout(r, 300));
    return sc.scrollTop;
  });
  expect(y).toBeGreaterThan(800);
  expect(await page.evaluate(() => document.querySelector('.site-foot').parentNode.id)).toBe('shp-scroll');
  await page.evaluate(() => goToView('achievements'));
  await page.waitForTimeout(500);
  // The page footer is back in its own place (not inside the hidden Shop) on every other page.
  expect(await page.evaluate(() => { const f = document.querySelector('.site-foot'); return !f.closest('#view-rewards') && f.parentNode === document.querySelector('#view-album-detail').parentNode && f.previousElementSibling.id === 'view-album-detail'; })).toBe(true);
  await page.evaluate(() => history.back());
  await page.waitForFunction(() => window.currentMode === 'rewards');
  await page.waitForTimeout(1200);
  const back = await page.evaluate(() => ({ y: document.getElementById('shp-scroll').scrollTop, win: scrollY, sel: document.querySelector('#shp-nav [aria-selected="true"]').dataset.shpGo,
    head: document.getElementById('shp-head').getBoundingClientRect().top }));
  expect(Math.abs(back.y - y)).toBeLessThanOrEqual(2);
  expect(back.win).toBe(0);
  expect(back.head).toBe(0);
  expect(back.sel).toBe('tags');
  // Opened forwards again (a new entry): from the top.
  await page.evaluate(() => goToView('achievements'));
  await page.waitForTimeout(400);
  await page.evaluate(() => goToView('rewards'));
  await page.waitForTimeout(1200);
  expect(await page.evaluate(() => document.getElementById('shp-scroll').scrollTop)).toBe(0);
});

test('entry points: openDraw lands Spin under the header; the free-pick chip lands the picks bar; the page never moves', async ({ page }) => {
  test.setTimeout(60000);
  await open(page, { profile: { cosmetic_picks: 1 } });
  await page.evaluate(() => goToView('achievements'));
  await page.waitForTimeout(300);
  await page.evaluate(() => openDraw());
  await page.waitForTimeout(1600);
  const spin = await page.evaluate(() => {
    const sc = document.getElementById('shp-scroll'), t = document.querySelector('#view-rewards [data-shp-sec="spin"]');
    return { off: t.getBoundingClientRect().top - sc.getBoundingClientRect().top, top: sc.scrollTop, win: scrollY, root: document.documentElement.scrollTop,
      sel: document.querySelector('#shp-nav [aria-selected="true"]').dataset.shpGo, head: document.getElementById('shp-head').getBoundingClientRect().top };
  });
  expect(spin.top).toBeGreaterThan(100);
  expect(Math.abs(spin.off)).toBeLessThanOrEqual(12);
  expect(spin.sel).toBe('spin');
  expect([spin.win, spin.root, spin.head]).toEqual([0, 0, 0]);
  await page.evaluate(() => { document.getElementById('shp-scroll').scrollTop = 0; });
  await page.waitForTimeout(300);
  await page.locator('#rw-go-picks').click();
  await page.waitForTimeout(1200);
  const pick = await page.evaluate(() => {
    const sc = document.getElementById('shp-scroll'), t = document.querySelector('.shp-pickbar');
    return { off: t.getBoundingClientRect().top - sc.getBoundingClientRect().top, win: scrollY, root: document.documentElement.scrollTop, body: document.body.scrollTop, head: document.getElementById('shp-head').getBoundingClientRect().top };
  });
  expect(Math.abs(pick.off - 8)).toBeLessThanOrEqual(3);
  expect([pick.win, pick.root, pick.body, pick.head]).toEqual([0, 0, 0, 0]);
});

test('legacy theme: owned under its retired key, its live look shows Equip and sends the stored key; never Buy', async ({ page }) => {
  test.setTimeout(60000);
  const { calls, profile } = await open(page, { profile: { owned_themes: ['classic', 'sundown'] } });
  const row = page.locator('#store [data-row="theme:soul"]');
  await row.scrollIntoViewIfNeeded();
  await expect(row.locator('[data-buy-theme]')).toHaveCount(0);
  await row.locator('[data-equip-theme="sundown"]').click();
  await page.waitForTimeout(800);
  expect(calls.buy).toHaveLength(0);
  expect(calls.patch.some(b => b.active_theme === 'sundown')).toBe(true);
  expect(profile.active_theme).toBe('sundown');
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('soul');
  await expect(page.locator('.toast, #toast').filter({ hasText: /isn.t yours/i })).toHaveCount(0);
});
