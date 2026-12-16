// VINALL Calendar 1.0.2: daily prompt, backfill/missed rules, weekly crown,
// edit/remove + sync merge, tiers (Basic / ∞ via a stub Entitlements),
// share cards, entry points and layout on common iPhone sizes.
// SHOTS=<dir> saves screenshots.
import { test, expect, start, settled, infLive } from './fixtures.mjs';
test.use({ timezoneId: 'Europe/London' });
const SHOTS = process.env.SHOTS;
const shot = (page, n) => SHOTS ? page.screenshot({ path: `${SHOTS}/${n}.png` }) : null;

const SONGS = [['Midnight City', 'M83'], ['Pink + White', 'Frank Ocean'], ['Teardrop', 'Massive Attack'], ['Dancing On My Own', 'Robyn'], ['Nights', 'Frank Ocean'], ['Heroes', 'David Bowie'], ['Motion Sickness', 'Phoebe Bridgers'], ['Myth', 'Beach House']];
const MOODS = ['euphoric', 'tender', 'calm', 'nostalgic', 'blue', 'fired', null];
function diary(days, extra = {}) {
  const d = {};
  days.forEach((k, i) => { const s = SONGS[i % SONGS.length]; d[k] = { s: { id: 't' + i, name: s[0], artist: s[1], art: '/assets/icons/icon-512.png' }, mood: MOODS[i % 7], at: 1000 + i }; });
  return { v: 1, d, w: {}, m: {}, ...extra };
}
async function boot(page, { at, cal, intro = true, ent = null, size = [390, 844] } = {}) {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|favicon/.test(m.text())) errors.push(m.text()); });
  await page.setViewportSize({ width: size[0], height: size[1] });
  if (at) await page.clock.setFixedTime(new Date(at));
  await page.addInitScript(({ cal, intro, ent }) => {
    if (cal) localStorage.setItem('crate_calendar_v1', JSON.stringify(cal));
    if (intro) localStorage.setItem('crate_cal_local_v1', JSON.stringify({ intro: 1, pd: 'x', pw: 'x' }));
    if (ent) {
      // Stand-in for the ∞ session's contract (assets/inf/): has / require / teasers / event.
      window.__ent = { on: ent === 'on', asked: 0 };
      window.Entitlements = {
        has: () => window.__ent.on, teasers: () => true,
        require: (k, o) => { if (window.__ent.on) return true; window.__ent.asked++; window.__ent.cb = o && o.onUnlock; return false; },
        _grant: () => { window.__ent.on = true; window.dispatchEvent(new CustomEvent('vinall:entitlement', { detail: { unlimited: true } })); if (window.__ent.cb) window.__ent.cb(); }
      };
    }
  }, { cal, intro, ent });
  await start(page, { seeded: true });
  await page.waitForFunction(() => window.Cal);
  return errors;
}
const store = page => page.evaluate(() => JSON.parse(localStorage.getItem('crate_calendar_v1') || '{}'));
async function noOverflow(page) {
  const o = await page.evaluate(() => { const els = [...document.querySelectorAll('.cal *, .cal-sheet.open *')]; const vw = innerWidth; return els.filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.right > vw + 1 || r.left < -1) && !e.closest('.cal-rec, .cal-press, .cal-hero-glow, .cal-pg.gone, .cal-sheet-bg'); }).map(e => e.className).slice(0, 5); });
  expect(o).toEqual([]);
}

test('8pm prompt: auto sheet, search pick, mood + note, kept on the right local day, entry points update', async ({ page }) => {
  const errors = await boot(page, { at: '2026-12-09T20:05:00Z', intro: true });
  await page.evaluate(() => { localStorage.setItem('crate_cal_local_v1', '{"intro":1}'); goToView('home'); });
  await page.evaluate(() => Cal.maybePrompt());
  await expect(page.locator('.cal-sheet.open')).toBeVisible();
  await expect(page.locator('.cal-sh-h')).toHaveText('Today’s song');
  await expect(page.locator('.cal-sh-later')).toHaveText('Not tonight');
  await shot(page, 'prompt-day');
  // Shown once a day: a second call does nothing.
  await page.locator('.cal-sh-later').click();
  await expect(page.locator('.cal-sheet.open')).toHaveCount(0);
  expect(await page.evaluate(() => Cal.maybePrompt())).toBe(false);
  // The picker opens above the sheet.
  await page.evaluate(() => Cal.pickDay(Cal._t.dk(new Date())));
  await page.locator('.cal-srch').click();
  await expect(page.locator('#ptop-modal.open')).toBeVisible();
  const z = await page.evaluate(() => [getComputedStyle(document.getElementById('ptop-modal')).zIndex, getComputedStyle(document.querySelector('.cal-sheet')).zIndex]);
  expect(+z[0]).toBeGreaterThan(+z[1]);
  await page.locator('#ptop-search').fill('song');
  await page.locator('.ptop-row').first().click();
  await expect(page.locator('.cal-press-go')).toBeVisible();
  expect(await page.locator('.cal-press-go').evaluate(b => getComputedStyle(b).backgroundColor)).toBe('rgb(255, 179, 64)');
  await page.locator('.cal-sheet .cal-mood[data-m="nostalgic"]').click();
  await page.locator('.cal-sheet .cal-note').fill('First snow of the year.');
  await shot(page, 'prompt-confirm');
  await page.locator('.cal-press-go').click();
  await expect(page.locator('.cal-sheet.open')).toHaveCount(0, { timeout: 4000 });
  const s = await store(page);
  expect(Object.keys(s.d)).toEqual(['2026-12-09']);
  expect(s.d['2026-12-09']).toMatchObject({ mood: 'nostalgic', note: 'First snow of the year.', s: { name: 'Song 100-0', artist: 'Test Artist' } });
  expect(JSON.stringify(s)).not.toMatch(/preview|wav/);
  await expect(page.locator('.cal-hb')).not.toHaveClass(/due/);
  await expect(page.locator('.cal-hb')).toHaveAttribute('aria-label', /Wednesday, today’s song kept/);
  await shot(page, 'home-after');
  expect(errors).toEqual([]);
});

test('a pick made at 00:30 BST belongs to the London day, not UTC', async ({ page }) => {
  await boot(page, { at: '2026-06-14T23:30:00Z' }); // 00:30 on 15 June in London
  expect(await page.evaluate(() => Cal._t.dk(new Date()))).toBe('2026-06-15');
  expect(await page.evaluate(() => Cal._t.wk(new Date(2026, 2, 29, 12)))).toBe('2026-03-23'); // clock-change Sunday: week starts Monday 23 March
});

test('missed days: today/yesterday open, 2-6 days late, older closed and quiet, future inert', async ({ page }) => {
  const errors = await boot(page, { at: '2026-12-16T13:00:00Z', cal: diary(['2026-12-01', '2026-12-02', '2026-12-08']) });
  await page.evaluate(() => Cal.open());
  await expect(page.locator('.cal-pg-month:not(.gone):not(.parked)')).toBeVisible();
  const st = await page.evaluate(() => ['2026-12-16', '2026-12-15', '2026-12-12', '2026-12-10', '2026-12-09', '2026-12-17'].map(k => Cal._t.dayState(k)));
  expect(st).toEqual(['open', 'open', 'late', 'late', 'closed', 'future']);
  await expect(page.locator('.cal-pg:not(.gone):not(.parked) .cal-c-today')).toHaveCount(1);
  await expect(page.locator('.cal-pg:not(.gone):not(.parked) .cal-c-fut')).toHaveCount(15);
  await expect(page.locator('.cal-pg:not(.gone):not(.parked) .cal-c-on')).toHaveCount(3);
  // A closed missed day explains itself, without a way to fill it.
  await page.locator('.cal-pg:not(.gone):not(.parked) .cal-c-miss').filter({ hasText: /^3$/ }).click();
  await expect(page.locator('.cal-empty b')).toHaveText('No song for this day.');
  await expect(page.locator('.cal-pg-day:not(.gone):not(.parked) [data-cal="pickday"]')).toHaveCount(0);
  await page.locator('.cal-back').click();
  // A late day takes a song, marked added later.
  await page.locator('.cal-pg:not(.gone):not(.parked) .cal-c-open').filter({ hasText: /^12$/ }).click();
  await expect(page.locator('.cal-sh-sub')).toHaveText('It will be marked as added later.');
  await page.locator('.cal-ch').first().click();
  await page.locator('.cal-press-go').click();
  await expect(page.locator('.cal-sheet.open')).toHaveCount(0, { timeout: 4000 });
  expect((await store(page)).d['2026-12-12'].late).toBe(1);
  // the rule holds in code too: a closed day cannot be written
  expect(await page.evaluate(() => Cal._t.setDay('2026-12-03', { name: 'x', artist: 'y' }))).toBe(false);
  await page.locator('.cal-pg:not(.gone):not(.parked) .cal-c-on').filter({ hasText: /^12$/ }).click();
  await expect(page.locator('.cal-pg:not(.gone):not(.parked) .cal-tag')).toContainText('Added later');
  await shot(page, 'day-late');
  expect(errors).toEqual([]);
});

test('Sunday evening: weekly prompt, crown from the week, star on the day; Monday grace', async ({ page }) => {
  const days = ['2026-12-07', '2026-12-08', '2026-12-10', '2026-12-12', '2026-12-13'];
  const errors = await boot(page, { at: '2026-12-13T19:30:00Z', cal: diary(days) });
  await page.evaluate(() => localStorage.setItem('crate_cal_local_v1', '{"intro":1}'));
  expect(await page.evaluate(() => Cal.dueNow().map(x => x.join(':')))).toEqual(['week:2026-12-07']);
  await page.evaluate(() => Cal.maybePrompt());
  await expect(page.locator('.cal-sh-h')).toHaveText('Song of the Week');
  await expect(page.locator('.cal-sheet .cal-ch')).toHaveCount(5);
  await shot(page, 'prompt-week');
  await page.locator('.cal-sheet .cal-ch').nth(2).click();
  await expect(page.locator('.cal-sheet.open')).toHaveCount(0, { timeout: 4000 });
  const s = await store(page);
  expect(s.w['2026-12-07']).toMatchObject({ from: '2026-12-10', s: { name: 'Teardrop' } });
  await page.evaluate(() => Cal.open('week', '2026-12-07'));
  await expect(page.locator('.cal-pg:not(.gone):not(.parked) .cal-crown b')).toHaveText('Teardrop');
  await expect(page.locator('.cal-pg:not(.gone):not(.parked) .cal-wr-star')).toHaveCount(1);
  await shot(page, 'week');
  await page.evaluate(() => Cal.open('month', '2026-12'));
  await expect(page.locator('.cal-pg:not(.gone):not(.parked) .cal-c-sotw')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('Monday: last week still uncrowned is offered; mid-week says it opens Sunday', async ({ page }) => {
  await boot(page, { at: '2026-12-14T10:00:00Z', cal: diary(['2026-12-08', '2026-12-09']) });
  await page.evaluate(() => localStorage.setItem('crate_cal_local_v1', '{"intro":1}'));
  expect(await page.evaluate(() => Cal.dueNow().map(x => x.join(':')))).toEqual(['week:2026-12-07']);
  expect(await page.evaluate(() => Cal._t.weekState('2026-12-14'))).toBe('soon');
  await page.evaluate(() => Cal.open('week', '2026-12-14'));
  await expect(page.locator('.cal-pg:not(.gone):not(.parked) .cal-crown b')).toHaveText('Opens Sunday evening.');
});

test('change and remove a song; removal survives a sync merge', async ({ page }) => {
  const errors = await boot(page, { at: '2026-12-09T12:00:00Z', cal: diary(['2026-12-08', '2026-12-09']) });
  await page.evaluate(() => Cal.open('day', '2026-12-09'));
  await expect(page.locator('.cal-done')).toHaveText('Edit');
  await expect(page.locator('.cal-pg-day:not(.gone):not(.parked) .cal-note, .cal-pg-day:not(.gone):not(.parked) .cal-mood')).toHaveCount(0);
  await page.locator('.cal-done').click();
  // No heading over the memory box: the placeholder asks about the song itself.
  await expect(page.locator('.cal-sheet .cal-note')).toHaveAttribute('placeholder', 'Why “Pink + White”?');
  await expect(page.locator('.cal-sheet .cal-sh-lbl', { hasText: /^Memory$/ })).toHaveCount(0);
  await expect(page.locator('.cal-sheet .cal-note')).toHaveAttribute('aria-label', 'Memory');
  await expect(page.locator('.cal-press-go')).toHaveText('Save song');
  await page.locator('.cal-press-back').click();
  await page.locator('.cal-sheet .cal-ch').first().click();
  await page.locator('.cal-press-go').click();
  await expect(page.locator('.cal-sheet.open')).toHaveCount(0, { timeout: 4000 });
  const s1 = await store(page);
  expect(s1.d['2026-12-09'].s.name).not.toBe('Pink + White');
  expect(s1.d['2026-12-09'].mood).toBe('tender'); // mood kept across a change
  // emotion and memory through Edit: eight emotions in two columns, old keys kept (calm = Peaceful)
  await page.locator('.cal-done').click();
  await expect(page.locator('.cal-sheet .cal-mood')).toHaveCount(8);
  expect(await page.locator('.cal-sheet .cal-moods').evaluate(g => getComputedStyle(g).gridTemplateColumns.split(' ').length)).toBe(2);
  await expect(page.locator('.cal-sheet .cal-mood[data-m="tender"]')).toHaveText('Romantic');
  await page.locator('.cal-sheet .cal-mood[data-m="calm"]').click();
  await expect(page.locator('.cal-sheet .cal-press-sl')).toHaveClass(/cal-gl/);
  await page.locator('.cal-sheet .cal-note').fill('Kept this one.');
  await page.locator('.cal-press-go').click();
  await expect(page.locator('.cal-sheet.open')).toHaveCount(0, { timeout: 4000 });
  expect((await store(page)).d['2026-12-09']).toMatchObject({ note: 'Kept this one.', mood: 'calm' });
  await expect(page.locator('.cal-pg-day:not(.gone):not(.parked) .cal-memo')).toHaveText('Kept this one.');
  await expect(page.locator('.cal-pg-day:not(.gone):not(.parked) .cal-tag-m')).toHaveText('Peaceful');
  await expect(page.locator('.cal-pg-day:not(.gone):not(.parked) .cal-rec-sl')).toHaveClass(/cal-gl/);
  // remove (ask dialog above the overlay)
  await page.locator('.cal-pg:not(.gone):not(.parked) .cal-del').click();
  await expect(page.locator('#ask-modal.open')).toBeVisible();
  await page.locator('#ask-yes').click();
  await expect(page.locator('.cal-pg-day:not(.gone):not(.parked) .cal-empty b')).toHaveText('No song for this day yet.');
  const s2 = await store(page);
  expect(s2.d['2026-12-09'].x).toBe(1);
  // the stale cloud copy (older stamp) must not resurrect it; a newer cloud day wins
  const m = await page.evaluate(([local]) => Cal.merge(local, { d: { '2026-12-09': { s: { name: 'Old' }, at: 5 }, '2026-12-01': { s: { name: 'Phone' }, at: 9 } }, w: {}, m: {} }), [s2]);
  expect(m.d['2026-12-09'].x).toBe(1);
  expect(m.d['2026-12-01'].s.name).toBe('Phone');
  expect(m.d['2026-12-08'].s.name).toBe('Midnight City');
  expect(errors).toEqual([]);
});

test('browsing history: months back, empty month, day stepping, intro once', async ({ page }) => {
  const days = ['2026-10-02', '2026-10-03', '2026-12-01', '2026-12-05'];
  const errors = await boot(page, { at: '2026-12-09T12:00:00Z', cal: diary(days), intro: false });
  await page.evaluate(() => { localStorage.removeItem('crate_cal_local_v1'); goToView('home'); });
  await page.locator('.cal-hb').click();
  await expect(page.locator('.cal-intro-h')).toBeVisible();
  await settled(page);
  await shot(page, 'intro');
  await page.locator('[data-cal="look"]').click();
  await expect(page.locator('.cal-pg-month:not(.gone):not(.parked) .cal-mname')).toContainText('December');
  await expect(page.locator('.cal-pg:not(.gone):not(.parked) [aria-label="Next month"]')).toBeDisabled();
  await page.locator('.cal-pg:not(.gone):not(.parked) [aria-label="Previous month"]').click();
  await expect(page.locator('.cal-pg-month:not(.gone):not(.parked) .cal-mname')).toContainText('November');
  await expect(page.locator('.cal-pg:not(.gone):not(.parked) .cal-empty-m b')).toHaveText('No songs in November.');
  await page.locator('.cal-pg:not(.gone):not(.parked) [aria-label="Previous month"]').click();
  await expect(page.locator('.cal-pg-month:not(.gone):not(.parked) .cal-mname')).toContainText('October');
  await expect(page.locator('.cal-pg:not(.gone):not(.parked) [aria-label="Previous month"]')).toBeDisabled(); // nothing before the first entry
  await expect(page.locator('.cal-pg:not(.gone):not(.parked) .cal-c-on')).toHaveCount(2);
  await page.locator('.cal-pg:not(.gone):not(.parked) .cal-c-on').first().click();
  await expect(page.locator('.cal-pg-day:not(.gone):not(.parked) h1')).toContainText('2 October');
  await page.locator('.cal-pg:not(.gone):not(.parked) [aria-label="Next day"]').click();
  await expect(page.locator('.cal-pg-day:not(.gone):not(.parked) h1')).toContainText('3 October');
  // an old day keeps its song, but its emotion and memory still change through Edit
  await page.locator('.cal-done').click();
  await expect(page.locator('.cal-sheet .cal-press-back')).toHaveCount(0);
  await page.locator('.cal-sheet .cal-mood[data-m="angry"]').click();
  await page.locator('.cal-press-go').click();
  await expect(page.locator('.cal-sheet.open')).toHaveCount(0, { timeout: 4000 });
  expect((await store(page)).d['2026-10-03']).toMatchObject({ mood: 'angry', s: { name: 'Pink + White' } });
  await page.locator('.cal-pg:not(.gone):not(.parked) [aria-label="Next day"]').click();
  await expect(page.locator('.cal-pg-day:not(.gone):not(.parked) .cal-empty b')).toHaveText('No song for this day.');
  await page.locator('.cal-done').click();
  await expect(page.locator('#cal')).toHaveCount(0);
  await page.locator('.cal-hb').click();
  await expect(page.locator('.cal-pg-month:not(.gone):not(.parked)')).toBeVisible(); // intro only once
  expect(errors).toEqual([]);
});

test('tiers: 13-17 (teasers false) see no ∞ surfaces at all, and Basic still shares a day', async ({ page }) => {
  await infLive(page);   // the dormant ∞ tier
  const days = Array.from({ length: 8 }, (_, i) => '2026-12-0' + (i + 1));
  let errors = await boot(page, { at: '2026-12-26T12:00:00Z', cal: diary(days) });
  await page.evaluate(() => { if (window.InfinityLab) InfinityLab.reset(); Entitlements.teasers = () => false; Cal.open(); });
  await page.locator('.cal-pg:not(.gone):not(.parked) .cal-more[data-cal="menu"]').click();
  await expect(page.locator('.cal-menu [data-cal="recap"], .cal-menu [data-cal="year"]')).toHaveCount(0);
  await expect(page.locator('.cal-pg:not(.gone):not(.parked) .cal-x')).toBeVisible();
  await page.evaluate(() => Cal.open('week', '2026-11-30'));
  await expect(page.locator('[data-v^="week:"]')).toHaveCount(0);
  // Basic still shares a day
  await page.evaluate(() => Cal.open('day', '2026-12-02'));
  await page.locator('[data-v="day:2026-12-02"]').click();
  await expect(page.locator('.cal-card img')).toBeVisible();
  const dim = await page.locator('.cal-card img').evaluate(i => i.decode().then(() => [i.naturalWidth, i.naturalHeight]));
  expect(dim).toEqual([1080, 1920]);
  await shot(page, 'share-day');
  expect(errors).toEqual([]);
});

test('tiers: locked then unlocked (stub ∞)', async ({ page }) => {
  const days = Array.from({ length: 20 }, (_, i) => '2026-12-' + String(i + 1).padStart(2, '0'));
  const errors = await boot(page, { at: '2026-12-26T12:00:00Z', cal: diary(days), ent: 'off' });
  await page.evaluate(() => Cal.open());
  // the recap and mosaic live in the ••• menu, marked ∞ while locked
  await page.locator('.cal-pg:not(.gone):not(.parked) .cal-more[data-cal="menu"]').click();
  await expect(page.locator('.cal-menu [data-cal="recap"]')).toContainText('∞');
  await shot(page, 'month-locked');
  await page.locator('.cal-menu [data-cal="recap"]').click();
  expect(await page.evaluate(() => window.__ent.asked)).toBe(1);
  await expect(page.locator('.cal-pg-recap:not(.gone):not(.parked)')).toHaveCount(0);
  await page.evaluate(() => Entitlements._grant());
  await expect(page.locator('.cal-pg-recap:not(.gone):not(.parked)')).toBeVisible(); // onUnlock continues to where they were going
  await expect(page.locator('.cal-pg:not(.gone):not(.parked) .cal-mos i[style]')).toHaveCount(20);
  await page.locator('[data-cal="pickmonth"]').click();
  await page.locator('.cal-sheet .cal-ch').nth(1).click();
  await expect(page.locator('.cal-sheet.open')).toHaveCount(0, { timeout: 4000 });
  expect((await store(page)).m['2026-12']).toMatchObject({ from: '2026-12-02' });
  await settled(page);
  await shot(page, 'recap');
  await page.locator('.cal-pg:not(.gone):not(.parked) [data-v="month:2026-12"]').click();
  await expect(page.locator('.cal-card img')).toBeVisible();
  await shot(page, 'share-month');
  await page.locator('.cal-sheet-bg').click({ position: { x: 10, y: 10 } });
  await page.evaluate(() => Cal.open('year', '2026'));
  await expect(page.locator('.cal-pg:not(.gone):not(.parked) .cal-ym')).toHaveCount(12);
  await settled(page);
  await shot(page, 'year');
  for (const k of [['week', '2026-12-14'], ['year', '2026'], ['day', '2026-12-03']]) {
    const ok = await page.evaluate(k => { const c = Cal._t.draw(k[0], k[1]); return c && c.toDataURL().length > 10000; }, k);
    expect(ok).toBe(true);
  }
  expect(errors).toEqual([]);
});

for (const size of [[375, 667], [390, 844], [430, 932]]) {
  test(`layout ${size[0]}x${size[1]}: month, day, week, sheet fit; entry points visible`, async ({ page }) => {
    const days = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08'];
    const errors = await boot(page, { at: '2026-12-09T21:00:00Z', cal: diary(days), size });
    await page.evaluate(() => goToView('home'));
    await expect(page.locator('.cal-hb')).toBeVisible();
    const hb = await page.locator('.cal-hb').boundingBox();
    expect(hb.y + hb.height).toBeLessThan(size[1]);
    // Home: no Calendar card, the day pill beside the wordmark, one still screen.
    await expect(page.locator('.cal-hc')).toHaveCount(0);
    await expect(page.locator('.cal-hb-d')).toHaveText('WEDNESDAY');
    const fit = await page.evaluate(() => { const hb = document.querySelector('.cal-hb').getBoundingClientRect(), wm = document.querySelector('.u2-wm').getBoundingClientRect(), a = document.querySelector('.u2-acts').getBoundingClientRect(), d = document.querySelector('.cal-hb-d'); return { gapL: hb.left - wm.right, gapR: a.left - hb.right, dy: Math.abs((hb.top + hb.bottom) / 2 - (wm.top + wm.bottom) / 2), text: d.scrollWidth <= d.clientWidth + 1, scroll: document.scrollingElement.scrollHeight - innerHeight }; });
    expect(fit.gapL).toBeGreaterThan(6); expect(fit.gapR).toBeGreaterThan(6); expect(fit.dy).toBeLessThan(1.5); expect(fit.text).toBe(true); expect(fit.scroll).toBeLessThanOrEqual(0);
    await page.evaluate(() => goToView('profile'));
    await expect(page.locator('.cal-you')).toBeVisible();
    await page.evaluate(() => Cal.open());
    await settled(page);
    await noOverflow(page);
    await shot(page, `month-${size[0]}`);
    await page.evaluate(() => Cal.open('day', '2026-12-02')); await settled(page); await noOverflow(page);
    await shot(page, `day-${size[0]}`);
    await page.evaluate(() => Cal.open('week', '2026-12-07')); await settled(page); await noOverflow(page);
    await page.evaluate(() => Cal.pickDay('2026-12-09')); await settled(page); await noOverflow(page);
    await shot(page, `sheet-${size[0]}`);
    expect(errors).toEqual([]);
  });
}

test('the 8pm prompt opens by itself after launch, once; not before 8pm', async ({ page }) => {
  await page.addInitScript(() => { window.__calAuto = true; });
  await boot(page, { at: '2026-12-09T20:05:00Z', intro: false });
  await expect(page.locator('.cal-sheet.open')).toBeVisible({ timeout: 8000 });
  await expect(page.locator('.cal-sh-h')).toHaveText('Today’s song');
  expect(await page.evaluate(() => Cal._t.local().pd)).toBe('2026-12-09');
});
test('no automatic prompt at 7pm on a weekday', async ({ page }) => {
  await page.addInitScript(() => { window.__calAuto = true; });
  await boot(page, { at: '2026-12-09T19:00:00Z', intro: false });
  await page.waitForTimeout(4500);
  await expect(page.locator('.cal-sheet.open')).toHaveCount(0);
});

test('with the real VINALL ∞ (assets/inf): locked card opens the ∞ paywall above the Calendar; membership unlocks the recap; Memory Mosaic is gone (1.0.2)', async ({ page }) => {
  await infLive(page);   // the dormant ∞ tier
  const days = Array.from({ length: 12 }, (_, i) => '2026-12-' + String(i + 1).padStart(2, '0'));
  const errors = await boot(page, { at: '2026-12-20T12:00:00Z', cal: diary(days) });
  await page.evaluate(() => InfinityLab.reset());
  expect(await page.evaluate(() => [Entitlements.has('unlimited'), Entitlements.teasers()])).toEqual([false, true]);
  await page.evaluate(() => Cal.open());
  await page.locator('.cal-pg:not(.gone):not(.parked) .cal-more[data-cal="menu"]').click();
  await expect(page.locator('.cal-menu [data-cal="year"]')).toHaveCount(0);
  await expect(page.locator('.cal-menu [data-cal="recap"]')).toContainText('∞');
  await page.locator('.cal-menu [data-cal="recap"]').click();
  await expect(page.locator('#inf-paywall.is-open')).toBeVisible();
  const z = await page.evaluate(() => [+getComputedStyle(document.getElementById('inf-paywall')).zIndex, +getComputedStyle(document.getElementById('cal')).zIndex]);
  expect(z[0]).toBeGreaterThan(z[1]);
  expect(await page.evaluate(() => Cal.maybePrompt())).toBe(false); // never stacks a prompt on the paywall
  await shot(page, 'real-paywall');
  await page.evaluate(() => { InfinityLab.close(); InfinityLab.activate('year'); });
  await page.locator('.cal-pg:not(.gone):not(.parked) .cal-more[data-cal="menu"]').click();
  await expect(page.locator('.cal-menu [data-cal="year"]')).toHaveCount(0);
  await page.evaluate(() => InfinityLab.reset());
  expect(errors).toEqual([]);
});

// Your charts: Top 5 / Top 10 history (noteTops is called by Cloud.saveProfile after a write).
const S = n => ({ id: 's' + n, name: 'Song ' + n, artist: 'Artist ' + n, art: '/assets/icons/icon-512.png' });
test('charts: committed changes recorded once a day per list, no-ops and round trips leave nothing, merge keeps both devices', async ({ page }) => {
  const errors = await boot(page, { at: '2026-12-09T12:00:00Z', cal: diary(['2026-12-08']) });
  const r = await page.evaluate(S => {
    const L = (...n) => n.map(i => ({ id: 's' + i, name: 'Song ' + i, artist: 'Artist ' + i }));
    const out = {};
    out.noop = Cal.noteTops({ top_songs_now: L(1, 2) }, { top_songs_now: L(1, 2) });                    // same order: nothing
    out.other = Cal.noteTops({ top_songs_now: L(1, 2) }, { bio: 'x' });                                  // not a top list: nothing
    out.a = Cal.noteTops({ top_songs_now: L(1, 2, 3) }, { top_songs_now: L(2, 1, 3) });                 // a move
    out.b = Cal.noteTops({ top_songs_now: L(2, 1, 3) }, { top_songs_now: L(2, 1, 4) });                 // same day: coalesced
    const d = JSON.parse(localStorage.getItem('crate_calendar_v1')).r;
    out.keys = Object.keys(d); out.from = d['2026-12-09:now'].from.map(x => x.id); out.to = d['2026-12-09:now'].to.map(x => x.id);
    Cal.noteTops({ top_songs_now: L(2, 1, 4) }, { top_songs_now: L(1, 2, 3) });                          // back where the day began
    out.tomb = JSON.parse(localStorage.getItem('crate_calendar_v1')).r['2026-12-09:now'];
    out.asof = Cal._t.rkAsOf('2026-12-09', 'now');
    const A = { v: 1, d: {}, w: {}, m: {}, r: { '2026-12-01:now': { from: [], to: L(1), at: 5 } } };
    const B = { v: 1, d: {}, w: {}, m: {}, r: { '2026-12-02:all': { from: [], to: L(9), at: 6 } } };
    out.merged = Object.keys(Cal.merge(A, B).r).sort();
    return out;
  }, []);
  expect(r.noop).toBe(false); expect(r.other).toBe(false); expect(r.a).toBe(true); expect(r.b).toBe(true);
  expect(r.keys).toEqual(['2026-12-09:now']);
  expect(r.from).toEqual(['s1', 's2', 's3']); expect(r.to).toEqual(['s2', 's1', 's4']);
  expect(r.tomb).toMatchObject({ x: 1 }); expect(r.asof).toBe(null);
  expect(r.merged).toEqual(['2026-12-01:now', '2026-12-02:all']);
  expect(errors).toEqual([]);
});

test('charts: day page shows the change, grid marks the day, history steps change to change, nothing before the first', async ({ page }) => {
  const r = {
    '2026-12-03:now': { from: [S(1), S(2), S(3)], to: [S(3), S(1), S(2)], at: 1 },
    '2026-12-03:all': { from: [S(11)], to: [S(11), S(12)], at: 2 },
    '2026-12-07:now': { from: [S(3), S(1), S(2)], to: [S(4), S(3), S(1)], at: 3 }
  };
  const errors = await boot(page, { at: '2026-12-09T12:00:00Z', cal: diary(['2026-12-07'], { r }) });
  await page.evaluate(() => Cal.open());
  // Recently Changed: the latest change of each list, newest first, dated from its previous change
  const rows = page.locator('.cal-pg:not(.gone):not(.parked) .cal-chg[data-cal="change"]');
  await expect(rows).toHaveCount(2);
  await expect(rows.locator('.cal-chg-t b')).toHaveText(['Top 5 Songs ATM', 'Top 10 Songs OAT']);
  await expect(rows.first().locator('.cal-chg-t em')).toHaveText('3 Dec7 Dec');
  await expect(rows.first().locator('.cal-chg-th')).toHaveCount(3);
  await expect(page.locator('.cal-pg:not(.gone):not(.parked) .cal-c-rk, .cal-pg:not(.gone):not(.parked) .cal-c-mood')).toHaveCount(0); // no dots on the grid
  // One change: after (with moves) and before (what dropped out)
  await rows.first().click();
  await expect(page.locator('.cal-pg-change:not(.gone):not(.parked) .cal-rk')).toHaveCount(2);
  await expect(page.locator('.cal-pg-change:not(.gone):not(.parked) .cal-rk').first().locator('.cal-rk-mv')).toHaveText(['New', '↓1', '↓1']);
  await expect(page.locator('.cal-pg-change:not(.gone):not(.parked) .cal-rk-before .cal-rk-t b')).toHaveText(['Song 3', 'Song 1', 'Song 2']);
  await page.locator('.cal-pg:not(.gone):not(.parked) [aria-label="Earlier change"]').click();
  await expect(page.locator('.cal-pg-change:not(.gone):not(.parked) h1')).toContainText('3 December');
  await expect(page.locator('.cal-pg:not(.gone):not(.parked) [aria-label="Earlier change"]')).toBeDisabled();
  // See All: every change
  await page.evaluate(() => Cal.open('changes'));
  await expect(page.locator('.cal-pg-changes:not(.gone):not(.parked) .cal-chg')).toHaveCount(3);
  await page.evaluate(() => Cal.open('day', '2026-12-07'));
  const card = page.locator('.cal-pg:not(.gone):not(.parked) .cal-rk');
  await expect(card).toHaveCount(1);
  await expect(card.locator('.cal-rk-h em')).toHaveText('1 new · 2 moved · 1 out');
  await expect(card.locator('.cal-rk-mv')).toHaveText(['New', '↓1', '↓1']);
  await expect(card.locator('.cal-rk-out b')).toHaveText('Song 2');
  await expect(page.locator('.cal-pg:not(.gone):not(.parked) [data-cal="place"]')).toBeVisible();
  await settled(page);
  await shot(page, 'charts-day');
  await noOverflow(page);
  // Both lists on a day with no change of its own: as they stood, no marks.
  await page.evaluate(() => Cal.open('charts', '2026-12-05'));
  await expect(page.locator('.cal-pg:not(.gone):not(.parked) .cal-rk')).toHaveCount(2);
  await expect(page.locator('.cal-pg:not(.gone):not(.parked) .cal-rk-mv')).toHaveCount(0);
  await expect(page.locator('.cal-pg:not(.gone):not(.parked) .cal-rk').first().locator('.cal-rk-t b')).toHaveText(['Song 3', 'Song 1', 'Song 2']);
  await page.locator('.cal-pg:not(.gone):not(.parked) [aria-label="Next change"]').click();
  await expect(page.locator('.cal-pg-charts:not(.gone):not(.parked) h1')).toContainText('7 December');
  await expect(page.locator('.cal-pg:not(.gone):not(.parked) [aria-label="Next change"]')).toBeDisabled();
  await page.locator('.cal-pg:not(.gone):not(.parked) [aria-label="Previous change"]').click();
  await expect(page.locator('.cal-pg-charts:not(.gone):not(.parked) h1')).toContainText('3 December');
  await settled(page);
  await shot(page, 'charts-history');
  await noOverflow(page);
  // Before the first change: never invented.
  await page.evaluate(() => Cal.open('charts', '2026-12-01'));
  await expect(page.locator('.cal-pg:not(.gone):not(.parked) .cal-empty b')).toHaveText('No chart history this far back.');
  await page.evaluate(() => Cal.open('day', '2026-12-01'));
  await expect(page.locator('.cal-pg:not(.gone):not(.parked) .cal-rk, .cal-pg:not(.gone):not(.parked) .cal-rk-link')).toHaveCount(0);
  await page.setViewportSize({ width: 375, height: 667 });
  for (const v of [['day', '2026-12-07'], ['charts', '2026-12-05'], ['month', '2026-12']]) { await page.evaluate(v => Cal.open(v[0], v[1]), v); await settled(page); await page.locator('.cal-body').evaluate(b => b.scrollTop = b.scrollHeight); await noOverflow(page); }
  expect(errors).toEqual([]);
});

test('day pill: quiet, themed rim follows the equipped theme at once, no bindings or halo', async ({ page }) => {
  const errors = await boot(page, { at: '2026-12-09T12:00:00Z' });
  await page.evaluate(() => goToView('home'));
  await expect(page.locator('.cal-hb')).toHaveClass(/due/);
  await expect(page.locator('.cal-hb-glow')).toHaveCount(0);
  const rim = () => page.evaluate(() => getComputedStyle(document.querySelector('.cal-hb-f')).boxShadow);
  const before = await rim();
  expect(before).toMatch(/255, 179, 64|1 0\.70\d* 0\.25/);
  const anim = await page.evaluate(() => [...document.querySelectorAll('.cal-hb, .cal-hb *')].flatMap(e => [getComputedStyle(e).animationName, getComputedStyle(e, '::before').animationName]).filter(n => n && n !== 'none'));
  // 1.0.2 (Native session, owner brief): while today is blank the rim breathes
  // (assets/nudge.css ndgRim); nothing else on the pill moves.
  expect(anim.filter(n => n !== 'ndgRim')).toEqual([]);
  await page.evaluate(() => { document.documentElement.dataset.theme = 'bop'; });
  const after = await rim();
  expect(after).not.toBe(before);
  const gold = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--gold').trim());
  expect(gold).not.toBe('#FFB340');
  await shot(page, 'pill-theme');
  await page.evaluate(() => { document.documentElement.dataset.theme = ''; });
  expect(errors).toEqual([]);
});

test('reference layout: Song of the Day plays, This Week strip, You card quick edit, sheet stands on the keyboard', async ({ page }) => {
  const days = ['2026-12-07', '2026-12-08', '2026-12-09'];
  const errors = await boot(page, { at: '2026-12-09T12:00:00Z', cal: diary(days), size: [390, 844] });
  await page.evaluate(() => Cal.open());
  const pg = page.locator('.cal-pg-month:not(.gone):not(.parked)');
  await expect(pg.locator('.cal-title')).toHaveText('Calendar');
  await expect(page.locator('.cal-bar')).toBeHidden();
  // saved moods keep their colours under the new names (tender = Romantic, pink)
  await expect(pg.locator('.cal-c-on').nth(1).locator('.cal-sl')).toHaveClass(/cal-gl/);
  expect(await pg.locator('.cal-c-on').nth(1).locator('.cal-sl').evaluate(e => e.style.getPropertyValue('--c'))).toBe('#FF6AA8');
  // Song of the Day: today's song, preview through VinalAudio, stopped when the Calendar closes
  await expect(pg.locator('.cal-sotd-t b')).toHaveText('Teardrop');
  await pg.locator('.cal-sotd-play').click();
  await expect(pg.locator('.cal-sotd-play')).toHaveClass(/is-playing/);
  await pg.locator('.cal-sotd-play').click();
  await expect(pg.locator('.cal-sotd-play')).not.toHaveClass(/is-playing/);
  // This Week: Monday to Sunday; future days only say they are not open yet
  await expect(pg.locator('.cal-wt')).toHaveCount(7);
  await expect(pg.locator('.cal-wt-on')).toHaveCount(3);
  await pg.locator('.cal-wt-fut').first().click();
  await expect(page.locator('.cal-sheet.open')).toHaveCount(0);
  // Close is a visible button beside •••
  await pg.locator('.cal-x').click();
  await expect(page.locator('#cal')).toHaveCount(0);
  // You: today's song opens straight into its editor
  await page.evaluate(() => goToView('profile'));
  const you = page.locator('.cal-you');
  await expect(you.locator('.cal-you-q')).toHaveCount(2);
  await expect(you.locator('[data-cy="day"] b')).toHaveText('Teardrop');
  await you.locator('[data-cy="day"]').click();
  await expect(page.locator('.cal-sheet.open .cal-press-go')).toHaveText('Save song');
  // the keyboard (--kb, published by index.html) lifts the sheet; the memory box stays above it
  await page.evaluate(() => { document.documentElement.style.setProperty('--kb', '320px'); document.body.classList.add('kb-up'); });
  await page.locator('.cal-sheet .cal-note').focus();
  await page.waitForTimeout(450);
  const m = await page.evaluate(() => { const p = document.querySelector('.cal-sheet-p').getBoundingClientRect(), t = document.querySelector('.cal-sheet .cal-note'); t.scrollIntoView({ block: 'nearest' }); return { p: p.bottom, t: t.getBoundingClientRect().bottom, h: innerHeight, y: scrollY }; });
  expect(Math.round(m.p)).toBe(m.h - 320);
  expect(m.t).toBeLessThanOrEqual(m.h - 320);
  expect(m.y).toBe(0);
  await page.locator('.cal-sheet .cal-note').fill('Rain on the bus window.');
  await page.locator('.cal-press-go').click();
  await expect(page.locator('.cal-sheet.open')).toHaveCount(0, { timeout: 4000 });
  expect((await store(page)).d['2026-12-09'].note).toBe('Rain on the bus window.');
  await expect(you.locator('[data-cy="day"] em')).toHaveText('Edit memory');
  expect(errors).toEqual([]);
});

// 1.0.2: square cells whatever the artwork's shape; rapid month changes leave one live page on
// the right month; a six-row month fits 375px; Song of the Day is a compact row under the grid.
test('grid: square cells with non-square art, rapid month taps, six-row month at 375, compact Song of the Day', async ({ page }) => {
  const cal = diary(['2026-08-01', '2026-08-31', '2026-09-15', '2026-10-03', '2026-11-20', '2026-12-08']);
  cal.d['2026-08-01'].s.art = '/assets/inf/ribbon.webp';     // 2553x1548
  cal.d['2026-12-08'].s.art = '/assets/auth-hero.webp';      // 1179x1276
  const errors = await boot(page, { at: '2026-12-09T12:00:00Z', cal, size: [375, 667] });
  await page.evaluate(() => Cal.open());
  const live = () => page.locator('.cal-pg-month:not(.gone):not(.parked)');
  const box = async sel => live().locator(sel).first().evaluate(e => { const r = e.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; });
  const c = await box('.cal-c-on .cal-sl');
  expect(c[0]).toBe(c[1]);
  const sotd = await box('.cal-sotd');
  expect(sotd[1]).toBeLessThan(80);
  // rapid taps: four months back as fast as the button allows
  for (let i = 0; i < 4; i++) await live().locator('.cal-mnav .cal-ico').first().click();
  await expect(live().locator('.cal-mname')).toHaveText('August 2026');
  await page.waitForTimeout(400);
  await expect(page.locator('.cal-pg')).toHaveCount(1);
  await expect(live().locator('.cal-mnav .cal-ico').first()).toBeDisabled();   // the diary begins in August
  // August 2026 starts on a Saturday: six rows, all inside 375px
  const rows = await live().locator('.cal-c').evaluateAll(cs => new Set(cs.map(e => Math.round(e.getBoundingClientRect().top))).size);
  expect(rows).toBe(6);
  const wide = await live().locator('.cal-c-on .cal-sl').first().evaluate(e => { const r = e.getBoundingClientRect(), i = e.querySelector('img'); return [Math.round(r.width), Math.round(r.height), getComputedStyle(i).objectFit]; });
  expect(wide[0]).toBe(wide[1]); expect(wide[2]).toBe('cover');
  await noOverflow(page);
  // and forward again to today, where the title carries the theme glow
  for (let i = 0; i < 4; i++) await live().locator('.cal-mnav .cal-ico').last().click();
  await expect(live().locator('.cal-mname')).toHaveText('December 2026');
  expect(await live().locator('.cal-title-t').evaluate(e => getComputedStyle(e).textShadow)).not.toBe('none');
  expect(errors).toEqual([]);
});

test('an app prompt never sits over the open Calendar', async ({ page }) => {
  const errors = await boot(page, { at: '2026-12-09T12:00:00Z' });
  await page.evaluate(() => { Cal.open('month'); Notice.show({ kind: 'prompt', kicker: 'Reward waiting', title: 'Test', action: { label: 'Claim', fn: () => {} } }); Notice.show({ title: 'Saved' }); });
  await expect(page.locator('.nt-prompt')).toBeHidden();
  await expect(page.locator('.nt-status').first()).toBeVisible();
  expect(errors).toEqual([]);
});
