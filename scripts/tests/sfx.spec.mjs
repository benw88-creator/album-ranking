// VINALL 1.01 Sonic Identity: the five sounds, where they play, and where they
// must not. Every assertion reads the engine's own play log (Sfx._log, kept
// only under __vinallTest), which records each request with its outcome: ok,
// or why it was refused (off, hidden, music, session, ctx, loading, cooldown,
// group). The log proves the triggers and the policy; it cannot prove what a
// speaker sounds like (see scripts/sfx/README.md for the listening pass).
import { test, expect, start, openForYou } from './fixtures.mjs';

const ME = '00000000-0000-4000-8000-000000000001';
const FIVE = ['like', 'rate', 'discs', 'mission', 'fire'];

async function signIn(page) {
  const user = { id: ME, email: 'tester@example.test', aud: 'authenticated', role: 'authenticated', user_metadata: { age_band: 'adult' } };
  await page.route(/supabase\.co\/auth\/v1\/user/, r => r.fulfill({ json: user }));
  await page.route(/supabase\.co\/rest\/v1\/profiles/, r => {
    const row = { id: ME, username: 'tester', discs: 26432, age_band: 'adult', ratings_visibility: 'public' };
    return r.fulfill({ json: r.request().headers().accept?.includes('object+json') ? row : [row] });
  });
  await page.addInitScript(u => {
    const now = Math.floor(Date.now() / 1000);
    localStorage.setItem('sb-cqfxyebejpkyhswolrwi-auth-token', JSON.stringify({ access_token: 'test.' + btoa(JSON.stringify({ sub: u.id, exp: now + 3600 })) + '.x', token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, refresh_token: 'test', user: u }));
    localStorage.setItem('vinall_local_owner', u.id);
    localStorage.setItem('crate_onboard_v1', JSON.stringify({ done: true, at: Date.now(), step: 99 }));
  }, user);
}
// A real gesture starts the context; then wait until the idle four are decoded.
async function ready(page, names = ['like', 'rate', 'discs', 'mission']) {
  await page.mouse.click(2, 2);
  await expect.poll(() => page.evaluate(n => { const s = Sfx._state(); return s.ctx === 'running' && n.every(x => s.decoded.includes(x)); }, names), { timeout: 10000 }).toBe(true);
}
const played = page => page.evaluate(() => Sfx._log.filter(e => e.ok).map(e => e.name));
const clear = page => page.evaluate(() => { Sfx._log.length = 0; });

test('the engine knows five sounds and nothing else; the files load and decode', async ({ page }) => {
  await start(page);
  await ready(page);
  expect(await page.evaluate(() => Sfx.names().sort())).toEqual([...FIVE].sort());
  await page.evaluate(() => Sfx.preload('fire'));
  await expect.poll(() => page.evaluate(() => Sfx._state().decoded.includes('fire'))).toBe(true);
  // every legacy name is now a silent no-op, not an error
  const r = await page.evaluate(() => ['correct', 'fail', 'celebrate', 'levelUp', 'tap', 'tick', 'success', 'open'].map(n => Sfx.play(n, { v: 1 })));
  expect(r.every(x => x === false)).toBe(true);
  expect(await played(page)).toEqual([]);
  // no sound starts by itself after load
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => Sfx._log.length)).toBe(0);
});

test('For You: confirming a rating plays rate once; skip, a repeat press and rating elsewhere are silent', async ({ page }) => {
  await start(page, { seeded: true });
  await openForYou(page);
  await expect(page.locator('.fy-card[data-i="0"]')).toBeVisible();
  await ready(page);
  const rateTo = (v) => page.evaluate(v => {
    const card = document.querySelector('.fy-card[data-i="0"]'), sl = card.querySelector('[data-rate="0"]');
    card.classList.remove('fy-unset'); sl.value = String(v); sl.dispatchEvent(new Event('input', { bubbles: true }));
  }, v);
  const save = page.locator('.fy-card[data-i="0"] [data-save="0"]');
  await clear(page);
  await rateTo(7); await save.click();
  expect(await played(page)).toEqual(['rate']);
  await page.waitForTimeout(300);
  await save.click();                                 // "Rated 7" again: changes nothing, says nothing
  expect(await played(page)).toEqual(['rate']);
  await rateTo(9); await save.click();                // a change of mind is a rating
  expect(await played(page)).toEqual(['rate', 'rate']);
  await page.waitForTimeout(300);
  await rateTo(0); await save.click();                // a skip is not a rating
  expect(await played(page)).toEqual(['rate', 'rate']);
  // Rating anywhere else (album page, Rate sheet, imports, custom songs) goes through saveSong/saveAlbum: silent.
  await clear(page);
  await page.evaluate(() => {
    saveSong({ id: 'x1', name: 'Other', artists: [{ name: 'A', id: '' }] }, 8, { id: 'a1', name: 'Alb', art: '' });
    saveAlbum({ id: 'a2', name: 'Alb 2', artist: 'A', art: '' }, 80);
  });
  expect(await page.evaluate(() => Sfx._log.length)).toBe(0);
});

test('For You: liking plays like, unliking is silent, rapid taps never stack', async ({ page }) => {
  await start(page, { seeded: true });
  await openForYou(page);
  const heart = page.locator('.fy-card[data-i="0"] [data-like="0"]');
  await expect(heart).toBeVisible();
  await ready(page);
  await clear(page);
  await heart.click();
  await expect(heart).toHaveClass(/(^|\s)liked(\s|$)/);
  expect(await played(page)).toEqual(['like']);
  await page.waitForTimeout(150);
  await heart.click();                                // unlike
  await expect(heart).not.toHaveClass(/(^|\s)liked(\s|$)/);
  expect(await played(page)).toEqual(['like']);
  // twenty taps as fast as the page takes them
  await clear(page);
  for (let i = 0; i < 20; i++) await heart.click({ delay: 0 });
  const log = await page.evaluate(() => Sfx._log.slice());
  const ok = log.filter(e => e.ok);
  expect(ok.every(e => e.name === 'like')).toBe(true);
  expect(ok.length).toBeLessThanOrEqual(10);          // only likes sound, at most one per like
  for (let i = 1; i < ok.length; i++) expect(ok[i].t - ok[i - 1].t).toBeGreaterThanOrEqual(100);
  expect((await page.evaluate(() => Sfx._state().live)).length).toBeLessThanOrEqual(1);   // one voice, never a pile
});

test('Missions: a claim plays the mission sound and only that, after the server agrees', async ({ page }) => {
  await signIn(page);
  let claimed = false, fail = true;
  await page.route(/rest\/v1\/rpc\/daily_missions_status/, r => r.fulfill({ json: { missions: [
    { key: 'a', label: 'Rate 3', progress: 3, target: 3, reward: 500, done: true, claimed },
    { key: 'b', label: 'Rate 5', progress: 5, target: 5, reward: 500, done: true, claimed: false }] } }));
  await page.route(/rest\/v1\/rpc\/daily_missions_claim/, r => {
    if (fail) return r.fulfill({ status: 400, json: { message: 'not yet' } });
    claimed = true; return r.fulfill({ json: { earned: 500, discs: 26932 } });
  });
  await page.route(/rest\/v1\/rpc\/wallet_state|rest\/v1\/rpc\/wallet_get/, r => r.fulfill({ json: { discs: 26932 } }));
  await start(page, { seeded: true });
  await page.evaluate(() => Cloud.ready);
  await ready(page);
  await page.evaluate(() => goToView('home'));
  await page.evaluate(() => document.getElementById('dm-toggle').click());
  const btn = page.locator('#dm-panel [data-dm-claim="a"]');
  await expect(btn).toBeVisible();
  await clear(page);
  await btn.click();                                  // refused by the server: no sound
  await page.waitForTimeout(400);
  expect(await page.evaluate(() => Sfx._log.length)).toBe(0);
  fail = false;
  await btn.click();
  await expect.poll(() => played(page)).toEqual(['mission']);
  await page.waitForTimeout(1200);                    // the wallet reload and re-render that follow are silent
  expect(await played(page)).toEqual(['mission']);
  expect(await page.evaluate(() => Sfx._log.filter(e => e.name === 'discs').length)).toBe(0);
});

test('Discs: a milestone claim plays discs once; a reward right after another never doubles up', async ({ page }) => {
  await signIn(page);
  await page.route(/rest\/v1\/rpc\/wallet_claim_milestone/, r => r.fulfill({ json: { earned: 1000, discs: 27432 } }));
  await start(page, { seeded: true });
  await page.evaluate(() => Cloud.ready);
  await ready(page);
  await clear(page);
  // not awaited: the claim resolves only after the ~1.5 s disc flight
  await page.evaluate(() => { Wallet.claimMilestone('albums:1', document.body); });
  await expect.poll(() => played(page)).toEqual(['discs']);
  // a second Disc payout inside the cooldown (e.g. the daily claim and a streak goal landing together)
  await page.evaluate(() => Sfx.play('discs'));
  expect(await played(page)).toEqual(['discs']);
  // a mission straight after a Disc reward does not stack on it
  await page.evaluate(() => Sfx.play('mission'));
  expect(await played(page)).toEqual(['discs']);
  expect(await page.evaluate(() => Sfx._log.map(e => e.why).filter(Boolean))).toEqual(['cooldown', 'group']);
});

test('silent mode: effects follow the ambient session; only like/rate play over VINALL\'s own preview', async ({ page }) => {
  await start(page);
  await ready(page);
  await page.waitForTimeout(1000);
  // Pretend to be WebKit/the app: the session can be chosen, so .playback is gated.
  const r = await page.evaluate(async () => {
    const out = {};
    const realGated = AudioMode.gated;
    AudioMode.gated = () => AudioMode.mode() !== 'ambient';
    // 1. the grace period: session still .playback, nothing audible → nothing plays, not even like/rate
    AudioMode.claim();
    out.grace = ['like', 'rate', 'discs', 'mission'].map(n => { const ok = Sfx.play(n); return n + ':' + (ok ? 'ok' : Sfx._log[Sfx._log.length - 1].why); });
    // 2. VINALL's preview audibly playing
    const a = new Audio('/test-preview.wav'); a.loop = true;
    await a.play().catch(() => {});
    await new Promise(res => setTimeout(res, 300));
    Sfx._log.length = 0;
    out.music = ['like', 'rate', 'discs', 'mission'].map(n => { const ok = Sfx.play(n); return n + ':' + (ok ? 'ok' : Sfx._log[Sfx._log.length - 1].why); });
    out.over = Sfx._log.filter(e => e.ok).every(e => e.over);
    a.pause();
    AudioMode.gated = realGated;
    return out;
  });
  expect(r.grace).toEqual(['like:session', 'rate:session', 'discs:session', 'mission:session']);
  expect(r.music).toEqual(['like:ok', 'rate:ok', 'discs:music', 'mission:music']);
  expect(r.over).toBe(true);
});

test('Settings switch: off is silent, persists after reload and after logout, on again plays', async ({ page }) => {
  await start(page);
  await ready(page);
  const cb = page.locator('#set-sfx-on');
  expect(await cb.evaluate(el => el.checked)).toBe(true);
  await cb.evaluate(el => { el.checked = false; el.dispatchEvent(new Event('change', { bubbles: true })); });
  await clear(page);
  expect(await page.evaluate(n => n.map(x => Sfx.play(x)), FIVE)).toEqual([false, false, false, false, false]);
  expect(await page.evaluate(() => Sfx._log.every(e => e.why === 'off'))).toBe(true);
  await page.evaluate(() => Cloud.logout({ force: true }).catch(() => {}));
  await page.reload();
  await page.waitForFunction(() => typeof window.goToView === 'function');
  expect(await page.evaluate(() => localStorage.getItem('vinall_sfx'))).toBe('off');
  expect(await page.locator('#set-sfx-on').evaluate(el => el.checked)).toBe(false);
  expect(await page.evaluate(() => Sfx.enabled())).toBe(false);
  // nothing is even fetched while off
  await page.mouse.click(2, 2); await page.waitForTimeout(1500);
  expect(await page.evaluate(() => Sfx._state().fetched)).toEqual([]);
  await page.locator('#set-sfx-on').evaluate(el => { el.checked = true; el.dispatchEvent(new Event('change', { bubbles: true })); });
  await ready(page);
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => Sfx.play('like'))).toBe(true);   // and switching on plays nothing by itself before that
  expect(await page.evaluate(() => Sfx._log.filter(e => e.ok).length)).toBe(1);
});

test('lifecycle: hiding the app fades what is sounding and refuses new sounds', async ({ page }) => {
  await start(page);
  await ready(page);
  await page.evaluate(() => Sfx.preload('fire'));
  await expect.poll(() => page.evaluate(() => Sfx._state().decoded.includes('fire'))).toBe(true);
  expect(await page.evaluate(() => Sfx.play('fire'))).toBe(true);
  expect(await page.evaluate(() => Sfx._state().live)).toEqual(['fire']);
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
  expect(await page.evaluate(() => Sfx._state().live)).toEqual([]);
  expect(await page.evaluate(() => Sfx.play('like'))).toBe(false);
  await expect.poll(() => page.evaluate(() => Sfx._state().ctx)).toBe('suspended');
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')); });
  await expect.poll(() => page.evaluate(() => Sfx._state().ctx)).toBe('running');
  expect(await page.evaluate(() => Sfx.play('like'))).toBe(true);
});

async function toIgnite(page) {
  await start(page);
  await page.evaluate(() => { window.__onbHold = true; Onb2._preview('ignite'); });
  await expect(page.locator('#onb2-tap')).toBeVisible();
  await ready(page, ['fire']);
  await clear(page);
}

test('onboarding: the flame plays fire once at ignition and the sound settles out by itself', async ({ page }) => {
  await toIgnite(page);
  await page.locator('#onb2-tap').click();
  expect(await played(page)).toEqual(['fire']);
  expect(await page.evaluate(() => Sfx._state().live)).toEqual(['fire']);
  // Enter, more taps on the lit flame: already lit, nothing more
  await page.locator('#onb2-ign').press('Enter').catch(() => {});
  await page.mouse.click(200, 400);
  expect(await played(page)).toEqual(['fire']);
  // once, never looped: it has finished within 5 s of the ignition
  await expect.poll(() => page.evaluate(() => Sfx._state().live), { timeout: 6000 }).toEqual([]);
  // Continue onto the streak screen (the flame lives on there): no second sound
  await page.locator('#onb2-go').click();
  await page.waitForTimeout(800);
  expect(await played(page)).toEqual(['fire']);
});

test('onboarding: leaving the flame early (Back) fades the fire out', async ({ page }) => {
  await toIgnite(page);
  await page.locator('#onb2-tap').click();
  expect(await page.evaluate(() => Sfx._state().live)).toEqual(['fire']);
  await page.waitForTimeout(500);
  await page.locator('#onb2-back').click();            // back to the album step: the flame is torn down
  await expect.poll(() => page.evaluate(() => Sfx._state().live), { timeout: 1500 }).toEqual([]);
  expect(await played(page)).toEqual(['fire']);
});

test('Discs: the daily ladder claim plays discs; at a cold open (no gesture yet) it stays silent and never plays late', async ({ page }) => {
  await signIn(page);
  const day = () => new Date().toISOString().slice(0, 10);
  await page.route(/rest\/v1\/rpc\/wallet_daily_login/, r => r.fulfill({ json: { earned: 1500, discs: 27932, login_streak: 2, login_last_date: day(), granted: {} } }));
  await start(page, { seeded: true });
  await page.evaluate(() => Cloud.ready);
  // the automatic claim at app open has run before any tap: refused (no running context), not queued
  await expect.poll(() => page.evaluate(() => Sfx._log.filter(e => e.name === 'discs').length), { timeout: 15000 }).toBeGreaterThan(0);
  expect(await played(page)).toEqual([]);
  await ready(page);
  await page.waitForTimeout(800);
  expect(await played(page)).toEqual([]);                    // nothing arrives late once the context runs
  await clear(page);
  await page.evaluate(() => Wallet.dailyLogin());
  expect(await played(page)).toEqual(['discs']);
});

test('Discs: a reached streak goal plays discs once, even when it lands with the daily claim', async ({ page }) => {
  await signIn(page);
  await page.route(/rest\/v1\/rpc\/streak_goal_state/, r => r.fulfill({ json: { ready: true } }));
  await page.route(/rest\/v1\/rpc\/streak_goal_claim/, r => r.fulfill({ json: { claimed: true, goal: 7, earned: 10000 } }));
  await page.route(/rest\/v1\/rpc\/wallet_daily_login/, r => r.fulfill({ json: { earned: 1500, discs: 27932, login_streak: 7, login_last_date: new Date().toISOString().slice(0, 10), granted: {} } }));
  await start(page, { seeded: true });
  await page.evaluate(() => Cloud.ready);
  await ready(page);
  await page.waitForTimeout(3000);                      // let the automatic daily claim (and its cooldown) pass
  await clear(page);
  const res = await page.evaluate(() => StreakGoal.check());
  expect(res, JSON.stringify(await page.evaluate(() => Sfx._log))).toBeTruthy();
  expect(await played(page), JSON.stringify(await page.evaluate(() => Sfx._log))).toEqual(['discs']);
  await page.waitForTimeout(1000);
  // the end of onboarding: the daily claim and the goal claim back to back
  await clear(page);
  await page.evaluate(() => Promise.all([Wallet.dailyLogin(), StreakGoal.check()]));
  expect(await played(page)).toEqual(['discs']);
});

test('Settings: "Sound effects" is reachable from the profile and switching it off silences everything', async ({ page }) => {
  await signIn(page);
  await start(page, { seeded: true });
  await page.evaluate(() => Cloud.ready);
  await ready(page);
  await page.evaluate(() => goToView('profile'));
  await page.locator('#pt-settings').click();
  await expect(page.locator('#settings-modal')).toHaveClass(/open/);
  const row = page.locator('#settings-modal .set-row', { has: page.locator('#set-sfx-on') });
  await row.scrollIntoViewIfNeeded();
  await expect(row).toBeVisible();
  await expect(row.locator('.set-name')).toHaveText('Sound effects');
  await row.locator('#set-sfx-on').click({ force: true });
  expect(await page.evaluate(() => localStorage.getItem('vinall_sfx'))).toBe('off');
  expect(await page.evaluate(() => Sfx.play('mission'))).toBe(false);
});

// The iPhone app: Capacitor serves mp3/wav as a plain URLResponse, which WebKit
// reports as status 0 (ok false) with the bytes intact. Measured on a 1.0.2
// device 2026-12-16 ("sfx like 0"): all five sounds were discarded. Status 0
// with bytes must decode; status 0 with nothing must not.
test('the app answer (status 0, bytes intact) decodes; an empty one does not', async ({ page }) => {
  await page.addInitScript(() => {
    const real = window.fetch.bind(window);
    window.fetch = (u, o) => {
      const url = String(u && u.url || u);
      if (url.indexOf('/assets/sfx/') === -1) return real(u, o);
      return real(u, o).then(r => r.arrayBuffer()).then(ab => ({
        ok: false, status: 0, arrayBuffer: () => Promise.resolve(/mission/.test(url) ? new ArrayBuffer(0) : ab) }));
    };
  });
  await start(page);
  await page.waitForFunction(() => window.Sfx);
  await ready(page, ['like', 'rate', 'discs']);
  expect(await page.evaluate(() => Sfx._state().decoded.includes('mission'))).toBe(false);
});
