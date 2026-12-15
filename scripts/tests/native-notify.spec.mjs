// 1.0.2 Native/Notifications/Badges: the routine-reminder scheduler (one a
// day, quiet hours, recent activity, lapsed streaks, switches), the update
// prompt's decision, the Missions / Calendar pulses and reduced motion, the
// new notification types' text, and Top Critic as a stored badge.
import { test, expect, start } from './fixtures.mjs';
test.use({ timezoneId: 'Europe/London' });

// Saturday 12 December 2026, 10:00 in London (GMT, so UTC too).
const SAT10 = '2026-12-12T10:00:00Z';

async function boot(page, { at = SAT10, wallet = null, ready = false, prefs = null, seen = 0 } = {}) {
  await page.clock.setFixedTime(new Date(at));
  await page.addInitScript(({ prefs, seen }) => {
    if (prefs) localStorage.setItem('vx_notify_v1', JSON.stringify(prefs));
    localStorage.setItem('vx_notify_seen', String(seen));
  }, { prefs, seen });
  await start(page, { seeded: true });
  await page.waitForFunction(() => window.Notify && window.AppStore);
  await page.evaluate(({ wallet, ready }) => {
    if (wallet) window.Wallet.get = () => wallet;
    const dm = document.getElementById('dm-toggle');
    if (dm) dm.classList.toggle('ready', !!ready);
  }, { wallet, ready });
}
const planned = page => page.evaluate(() => Notify._t.capped(Notify._t.plan(new Date(), { spinNext: Date.parse('2026-12-13T13:10:00Z') })).map(x => ({ cat: x.cat, at: x.at.toISOString(), title: x.title, body: x.body, link: x.link })));
const raw = (page, opts = { spinNext: Date.parse('2026-12-13T13:10:00Z') }) => page.evaluate(o => Notify._t.plan(new Date(), o).map(x => ({ cat: x.cat, at: x.at.toISOString() })), opts);

test('streak: four hours before the UTC reset, the most useful reminder wins the day', async ({ page }) => {
  await boot(page, { wallet: { login_streak: 5, login_last_date: '2026-12-11', spin_free_date: '2026-12-12' }, ready: true });
  const all = await raw(page);
  const today = all.filter(x => x.at.startsWith('2026-12-12'));
  expect(today.map(x => x.cat).sort()).toEqual(['missions', 'streak']);
  const p = await planned(page);
  const sat = p.filter(x => x.at.startsWith('2026-12-12'));
  expect(sat).toHaveLength(1);
  expect(sat[0]).toMatchObject({ cat: 'streak', at: '2026-12-12T20:00:00.000Z', title: 'Keep your 5-day streak', link: 'streak' });
  // Never two on one local day, across the whole plan.
  const days = p.map(x => new Date(x.at).toDateString());
  expect(new Set(days).size).toBe(days.length);
  // Free spin used: exactly when the next one is ready (six-hour cooldown).
  expect(all.find(x => x.cat === 'spin')).toMatchObject({ at: '2026-12-13T13:10:00.000Z' });
});

test('streak claimed today: tomorrow evening; a lapsed streak is never "kept"', async ({ page }) => {
  await boot(page, { wallet: { login_streak: 6, login_last_date: '2026-12-12' } });
  expect((await raw(page)).find(x => x.cat === 'streak')).toMatchObject({ at: '2026-12-13T20:00:00.000Z' });
  await page.evaluate(() => { window.Wallet.get = () => ({ login_streak: 9, login_last_date: '2026-12-09' }); });
  expect((await raw(page)).find(x => x.cat === 'streak')).toBeUndefined();
});

test('quiet hours, recent use and switched-off categories', async ({ page }) => {
  // Used the app at 19:00: nothing before 21:00; quiet from 20:00 moves the
  // streak reminder earlier, which is now too soon, so it is dropped.
  await boot(page, { at: '2026-12-12T19:00:00Z', seen: Date.parse('2026-12-12T19:00:00Z'),
    wallet: { login_streak: 5, login_last_date: '2026-12-11' },
    prefs: { on: true, off: ['foryou'], quiet: { on: true, from: 20, to: 8 } } });
  const all = await raw(page);
  expect(all.find(x => x.cat === 'streak')).toBeUndefined();
  expect(all.find(x => x.cat === 'foryou')).toBeUndefined();
  const q = await page.evaluate(() => {
    const p = { quiet: { on: true, from: 22, to: 8 } };
    return [Notify._t.placeable(new Date('2026-12-12T23:30:00Z'), p).toISOString(), Notify._t.quietAt(new Date('2026-12-12T07:59:00Z'), p), Notify._t.quietAt(new Date('2026-12-12T08:00:00Z'), p)];
  });
  expect(q).toEqual(['2026-12-12T21:30:00.000Z', true, false]);
});

test('weekly summary is personal, and absent when there is nothing to sum up', async ({ page }) => {
  await boot(page, { wallet: { login_streak: 0 } });
  await page.evaluate(() => { window.loadAlbums = () => ({}); });
  expect((await raw(page)).find(x => x.cat === 'weekly')).toBeUndefined();
  await page.evaluate(() => {
    const t = Date.parse('2026-12-10T12:00:00Z'), old = Date.parse('2026-12-01T12:00:00Z'), A = {};
    ['a1', 'a2', 'a3', 'a4'].forEach((id, i) => { A[id] = { id, name: 'Rec ' + id, artist: 'Art', score: 60 + i * 10, ratedAt: t }; });
    A.z = { id: 'z', name: 'Last week', artist: 'Old', score: 99, ratedAt: old };
    window.loadAlbums = () => A;
  });
  const p = await page.evaluate(() => Notify._t.plan(new Date()).filter(x => x.cat === 'weekly').map(x => ({ at: x.at.toISOString(), body: x.body })));
  expect(p).toHaveLength(1);
  expect(p[0].at).toBe('2026-12-13T18:30:00.000Z');
  expect(p[0].body).toContain('4 records rated');
  expect(p[0].body).toContain('Rec a4');
});

test('update prompt: only a released, compatible, settled, newer version is offered', async ({ page }) => {
  await boot(page);
  const r = await page.evaluate(() => {
    const d = AppStore._t.decide, now = Date.parse('2026-12-12T10:00:00Z'), info = { version: '1.0.1' };
    const hit = (o) => Object.assign({ version: '1.0.2', trackId: 123, minimumOsVersion: '16.0', currentVersionReleaseDate: '2026-12-10T08:00:00Z' }, o);
    return {
      offer: d(info, hit({}), now, null, '18.2.0'),
      same: d(info, hit({ version: '1.0.1' }), now, null, '18.2.0'),
      older: d({ version: '1.1' }, hit({}), now, null, '18.2.0'),
      os: d(info, hit({ minimumOsVersion: '19.0' }), now, null, '18.2.0'),
      fresh: d(info, hit({ currentVersionReleaseDate: '2026-12-12T01:00:00Z' }), now, null, '18.2.0'),
      notNow: d(info, hit({}), now, { v: '1.0.2', t: now - 86400e3 }, '18.2.0'),
      notNowOld: d(info, hit({}), now, { v: '1.0.2', t: now - 4 * 86400e3 }, '18.2.0'),
      notNowOther: d(info, hit({ version: '1.0.3' }), now, { v: '1.0.2', t: now - 3600e3 }, '18.2.0'),
      noListing: d(info, undefined, now, null, '18.2.0'),
      tenVsNine: d({ version: '1.0.9' }, hit({ version: '1.0.10' }), now, null, '18.2.0')
    };
  });
  expect(r).toEqual({ offer: 'offer', same: 'current', older: 'current', os: 'os', fresh: 'offer', notNow: 'dismissed',
    notNowOld: 'offer', notNowOther: 'offer', noListing: 'none', tenVsNine: 'offer' });
});

test('Missions pulses only while claimable; the Calendar pill while today is blank; reduced motion stills both', async ({ page }) => {
  await boot(page, { ready: true });
  const anim = () => page.evaluate(() => {
    const dm = document.getElementById('dm-toggle');
    const hb = document.querySelector('.cal-hb .cal-hb-f');
    return { dm: dm ? getComputedStyle(dm).animationName : 'absent', hb: hb ? getComputedStyle(hb).animationName : 'absent', due: !!document.querySelector('.cal-hb.due') };
  });
  const a = await anim();
  expect(a.dm).toContain('ndgRing');
  if (a.hb !== 'absent' && a.due) expect(a.hb).toContain('ndgRim');
  await page.evaluate(() => document.getElementById('dm-toggle').classList.remove('ready'));
  expect((await anim()).dm).not.toContain('ndgRing');
  await page.evaluate(() => document.getElementById('dm-toggle').classList.add('ready'));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const b = await anim();
  expect(b.dm).not.toContain('ndgRing');
  expect(b.hb).not.toContain('ndgRim');
  await page.evaluate(() => document.documentElement.setAttribute('data-motion', 'none'));
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  expect((await anim()).dm).not.toContain('ndgRing');
});

test('Calendar pill breathes while today is blank (home, unconditional)', async ({ page }) => {
  await boot(page);
  await page.evaluate(() => goToView('home'));
  await expect(page.locator('.cal-hb')).toHaveClass(/due/);
  expect(await page.evaluate(() => getComputedStyle(document.querySelector('.cal-hb .cal-hb-f')).animationName)).toBe('ndgRim');
});

test('Missions: a real claim stops the pulse before the wallet round trip ends', async ({ page }) => {
  await boot(page);
  await page.evaluate(() => {
    goToView('home');
    window.__claims = 0;
    const status = { missions: [
      { key: 'rate3', label: 'Rate 3 records', reward: 500, done: true, claimed: false, progress: 3, target: 3 },
      { key: 'play1', label: 'Play a game', reward: 300, done: false, claimed: false, progress: 0, target: 1 }] };
    Cloud.isOn = () => true;
    Cloud.client = () => ({ rpc: async (n) => {
      if (n === 'daily_missions_status') return { data: status };
      if (n === 'daily_missions_claim') { window.__claims++; status.missions[0].claimed = true; return { data: { ok: true } }; }
      return { data: null };
    } });
    Wallet.load = () => new Promise(r => setTimeout(r, 3000));   // a slow round trip
  });
  await page.locator('#dm-toggle').click();
  const claim = page.locator('[data-dm-claim="rate3"]');
  await expect(claim).toBeEnabled();
  await expect(page.locator('#dm-toggle')).toHaveClass(/ready/);
  expect(await page.evaluate(() => getComputedStyle(document.getElementById('dm-toggle')).animationName)).toBe('ndgRing');
  await claim.click();
  await expect(page.locator('#dm-toggle')).not.toHaveClass(/ready/, { timeout: 600 });
  expect(await page.evaluate(() => window.__claims)).toBe(1);
  expect(await page.evaluate(() => getComputedStyle(document.getElementById('dm-toggle')).animationName)).not.toBe('ndgRing');
});

test('new notification types read properly; Top Critic comes only from the stored badge', async ({ page }) => {
  await boot(page);
  const r = await page.evaluate(() => ({
    beat: notifText({ type: 'score_beaten', data: { username: 'sam', game: 'blitz', score: 4120, yours: 3900 } }),
    reach: notifText({ type: 'reach_paid', data: { award: 25000 } }),
    critic: notifText({ type: 'badge', data: { badge: 'critic' } }),
    fifty: computeBadges({ id: 'x', badges: ['og'] }, 60, false),
    stored: computeBadges({ id: 'x', badges: ['og', 'critic'] }, 3, false)
  }));
  expect(r.beat).toBe('sam beat your <b>Cover Fire</b> score: 4,120 to your 3,900');
  expect(r.reach).toBe('A friend joined with your code: <b>+25,000 Discs</b>');
  expect(r.critic).toContain('Top Critic');
  expect(r.fifty).toEqual(['og']);
  expect(r.stored).toEqual(['og', 'critic']);
});

test('web: the native Notifications group stays hidden; Reminders keeps its API', async ({ page }) => {
  await boot(page);
  const r = await page.evaluate(() => ({ api: ['isOn', 'setOn', 'sync', 'requestPermission'].every(k => typeof Reminders[k] === 'function'), on: Reminders.isOn() }));
  expect(r).toEqual({ api: true, on: false });
  await page.evaluate(() => window.openSettings && openSettings());
  await expect(page.locator('#set-reminders-group')).toBeHidden();
});
