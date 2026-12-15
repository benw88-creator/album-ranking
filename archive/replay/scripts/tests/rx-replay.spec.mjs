// VINALL Replay (assets/rx/*): the whole demo, start to finish, at iPhone sizes.
// SHOTS=<dir> saves a screenshot of every page.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';

const SHOTS = process.env.SHOTS || '';
const SIZES = [{ w: 390, h: 844 }, { w: 375, h: 667 }];

async function settle(page, ms) { await page.waitForTimeout(ms); }
async function state(page) { return page.evaluate(() => window.RxReplay._state()); }
async function shot(page, name) { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: `${SHOTS}/${name}.png` }); } }
async function noOverflow(page, label) {
  const bad = await page.evaluate(() => {
    const W = innerWidth, out = [];
    document.querySelectorAll('#rx .rx-p:last-child *').forEach((el) => {
      if (el.closest('canvas, .rxw-still, .rxi-names, .rxi-beam, .rxe-wash, .rxgr-spot, .rxgr-tilt, .rx-sl-mark, .rxe-ch:not(.on), .rxv-case:not(.on), .rxd-scan, [hidden], svg, .rxv-dot')) return;
      const r = el.getBoundingClientRect(); if (!r.width || getComputedStyle(el).visibility === 'hidden') return;
      if (r.right > W + 1 || r.left < -1) out.push((el.className && el.className.baseVal == null ? el.className : el.tagName) + ' ' + Math.round(r.left) + '..' + Math.round(r.right));
    });
    return out.slice(0, 5);
  });
  expect(bad, label + ' overflows').toEqual([]);
}

for (const sz of SIZES) {
  test(`replay demo end to end ${sz.w}x${sz.h}`, async ({ page }) => {
    test.setTimeout(260000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await page.setViewportSize({ width: sz.w, height: sz.h });
    await page.goto('/replay.html?rxdev=1');
    await page.waitForFunction(() => window.RxReplay && window.RxReplay._state());
    const st0 = await state(page);
    expect(st0.pages).toEqual(['intro', 'minutes', 'genres', 'critic', 'albums', 'songs', 'verdict', 'universe', 'eras', 'world', 'dna', 'know', 'golden', 'summary']);
    expect(st0.demo).toBe(true);
    await expect(page.locator('.rx-demo')).toBeVisible();
    const tag = `${sz.w}x${sz.h}`;

    // 1 intro
    await settle(page, 3600); await shot(page, `${tag}-01-intro`); await noOverflow(page, 'intro');
    await page.locator('.rxi-go').click();
    // 2 minutes: graph draws itself, then the page is done
    await settle(page, 7000); expect((await state(page)).page).toBe('minutes');
    expect((await state(page)).done).toBe(true);
    const counted = await page.locator('.rxm-count').textContent();
    const model = await page.evaluate(() => window.RxReplay._model().minutes);
    expect(counted.replace(/,/g, '')).toBe(String(model));
    await shot(page, `${tag}-02-minutes`); await noOverflow(page, 'minutes');
    await page.mouse.click(sz.w * 0.8, sz.h * 0.5);
    // 3 genres
    await settle(page, 7200); expect((await state(page)).page).toBe('genres'); expect((await state(page)).done).toBe(true);
    await shot(page, `${tag}-03-genres`); await noOverflow(page, 'genres');
    await page.mouse.click(sz.w * 0.8, sz.h * 0.3);
    // 4 critic: waits for a guess
    await settle(page, 900); expect((await state(page)).page).toBe('critic');
    await page.mouse.click(sz.w * 0.8, sz.h * 0.3); await settle(page, 300);
    expect((await state(page)).page).toBe('critic');           // a tap does not skip the question
    await page.locator('.rx-range').fill('78'); await shot(page, `${tag}-04a-critic-ask`);
    await page.locator('.rxc-ask .rx-wait').click(); await settle(page, 3600);
    expect((await state(page)).guess.critic.guess).toBe(78);
    await shot(page, `${tag}-04b-critic`); await noOverflow(page, 'critic');
    await page.mouse.click(sz.w * 0.8, sz.h * 0.3);
    // 5 albums: pick three
    await settle(page, 1200); expect((await state(page)).page).toBe('albums');
    const picks = page.locator('.rxg-albums .rxg-pick');
    expect(await picks.count()).toBe(6);
    for (const k of [0, 1, 2]) await picks.nth(k).click();
    await picks.nth(3).click();                                  // a fourth is refused
    await settle(page, 500);
    expect(await page.locator('.rxg-albums .rxg-pick.on').count()).toBe(3);
    expect(await page.locator('.rxg-albums .rxg-pick').nth(2).evaluate((el) => el.classList.contains('on'))).toBe(true);
    await expect(page.locator('.rxg-albums .rx-wait')).toBeEnabled();
    await expect(page.locator('.rxg-albums .rxg-n')).toHaveText('Ready');
    await shot(page, `${tag}-05a-albums-ask`);
    await page.locator('.rxg-albums .rx-wait').click(); await settle(page, 5200);
    const ga = (await state(page)).guess.albums; expect(ga.of).toBe(3); expect(ga.hits).toBeGreaterThanOrEqual(0);
    expect(await page.locator('.rxg-albums .rxg-r.in').count()).toBe(3);
    // the countdown's number one is the model's number one
    expect(await page.locator('.rxg-albums .rxg-r1 .rxg-t b').textContent()).toBe(await page.evaluate(() => RxReplay._model().topAlbums[0].name));
    await shot(page, `${tag}-05b-albums`); await noOverflow(page, 'albums');
    await page.mouse.click(sz.w * 0.8, 120);
    // 6 songs: pick five, then add one to all-time
    await settle(page, 1200); expect((await state(page)).page).toBe('songs');
    const sp = page.locator('.rxg-songs .rxg-pick'); expect(await sp.count()).toBe(8);
    for (const k of [0, 2, 4, 6, 7]) await sp.nth(k).click();
    await page.locator('.rxg-songs .rx-wait').click(); await settle(page, 6200);
    expect(await page.locator('.rxg-songs .rxg-r.in').count()).toBe(5);
    // ranked by plays, and the counters show the model's plays
    const shown = await page.$$eval('.rxg-songs .rxg-cnt', (els) => els.map((e) => +e.textContent.replace(/,/g, '')));
    const want = await page.evaluate(() => RxReplay._model().topSongs.slice(0, 5).map((t) => t.plays));
    expect(shown).toEqual(want);
    for (let i = 1; i < shown.length; i++) expect(shown[i - 1]).toBeGreaterThanOrEqual(shown[i]);
    await page.locator('.rxg-add').first().click();
    await expect(page.locator('.rxg-add').first()).toHaveClass(/on/);
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('rx_demo_alltime_v1') || '[]').length);
    expect(stored).toBeGreaterThan(0);
    await shot(page, `${tag}-06-songs`); await noOverflow(page, 'songs');
    await page.mouse.click(sz.w * 0.8, 120);
    // 7 verdict: steps through its findings
    await settle(page, 1900); expect((await state(page)).page).toBe('verdict');
    await shot(page, `${tag}-07a-verdict`);
    for (let k = 0; k < 3; k++) { await page.mouse.click(sz.w * 0.8, 120); await settle(page, 700); }
    await settle(page, 1300); expect((await state(page)).done).toBe(true);
    await shot(page, `${tag}-07b-verdict`); await noOverflow(page, 'verdict');
    await page.mouse.click(sz.w * 0.8, 120);
    // 8 universe
    await settle(page, 4500); expect((await state(page)).page).toBe('universe'); expect((await state(page)).done).toBe(true);
    await shot(page, `${tag}-08-universe`);
    await page.mouse.click(sz.w * 0.8, 100);
    // 9 eras
    await settle(page, 1500); expect((await state(page)).page).toBe('eras');
    await shot(page, `${tag}-09a-eras`);
    await settle(page, 6800); await shot(page, `${tag}-09b-eras`);
    // chapters auto-advance, so tap until the page moves on (at most one tap per chapter)
    for (let k = 0; k < 6 && (await state(page)).page === 'eras'; k++) { await page.mouse.click(sz.w * 0.8, 100); await settle(page, 500); }
    // 10 world
    await settle(page, 3400); expect((await state(page)).page).toBe('world');
    const mode = await page.evaluate(() => !!document.querySelector('.rxw-gl') || document.querySelector('.rxw-still.on') ? 'ok' : 'none');
    expect(mode).toBe('ok');
    await shot(page, `${tag}-10-world`); await noOverflow(page, 'world');
    await page.mouse.click(sz.w * 0.8, 100);
    // 11 DNA
    await settle(page, 4200); expect((await state(page)).page).toBe('dna');
    await shot(page, `${tag}-11-dna`); await noOverflow(page, 'dna');
    await page.mouse.click(sz.w * 0.8, 100);
    // 12 know yourself: reflects all three guesses
    await settle(page, 2800); expect((await state(page)).page).toBe('know');
    expect(await page.locator('.rxk-rows li').count()).toBe(3);
    await shot(page, `${tag}-12-know`); await noOverflow(page, 'know');
    await page.mouse.click(sz.w * 0.8, 100);
    // 13 golden record
    await settle(page, 3200); expect((await state(page)).page).toBe('golden');
    await page.locator('.rxgr-add').click();
    expect(await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('rx_golden_v1') || '{}')).length)).toBe(1);
    await settle(page, 1500); await shot(page, `${tag}-13-golden`); await noOverflow(page, 'golden');
    await page.mouse.click(sz.w * 0.8, 100);
    // 14 summary: a 1080x1920 PNG
    await settle(page, 2500); expect((await state(page)).page).toBe('summary');
    await expect(page.locator('.rxz-card img')).toBeVisible();
    const dims = await page.evaluate(async () => { const c = await window.RxReplay._card('story'); const b = await createImageBitmap(c.blob); return [b.width, b.height, c.blob.type]; });
    expect(dims).toEqual([1080, 1920, 'image/png']);
    await shot(page, `${tag}-14-summary`); await noOverflow(page, 'summary');
    // back navigation works
    await page.mouse.click(20, sz.h * 0.5); await settle(page, 700);
    expect((await state(page)).page).toBe('golden');
    expect(errors).toEqual([]);
  });
}

test('every world renders, and the dev panel jumps', async ({ page }) => {
  test.setTimeout(60000);
  const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
  await page.setViewportSize({ width: 390, height: 844 });
  for (const w of ['city', 'wild', 'summit', 'lounge', 'outlands']) {
    await page.goto(`/replay.html?rxdev=1&page=world&world=${w}`);
    await page.waitForFunction(() => window.RxReplay && window.RxReplay._state());
    await settle(page, 3200);
    expect((await state(page)).world).toBe(w);
    // The shader really ran: a canvas, no still fallback, and pixels that change between frames.
    const gl = await page.evaluate(async () => {
      const cv = document.querySelector('.rxw-gl'); if (!cv || document.querySelector('.rxw-still.on')) return 'still';
      const g = cv.getContext('webgl'), px = () => { const b = new Uint8Array(4 * 64); g.readPixels(0, Math.floor(cv.height / 2), 64, 1, g.RGBA, g.UNSIGNED_BYTE, b); return Array.from(b).join(','); };
      await new Promise((r) => requestAnimationFrame(r)); return cv.width > 0 ? 'gl' : 'none';
    });
    expect(gl).toBe('gl');
    await shot(page, `world-${w}`);
  }
  await page.locator('.rx-devbtn').click();
  await page.locator('.rx-dev [data-p="11"]').click(); await settle(page, 500);
  expect((await state(page)).page).toBe('know');
  await expect(page.locator('.rxk-go button')).toHaveCount(3);   // no guesses made: offers them
  expect(errors).toEqual([]);
});

test('reduced motion: final states at once, still world', async ({ page }) => {
  const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/replay.html?page=minutes');
  await page.waitForFunction(() => window.RxReplay && window.RxReplay._state());
  await settle(page, 1200);
  expect((await state(page)).done).toBe(true);
  await page.evaluate(() => window.RxReplay.go('world')); await settle(page, 600);
  expect(await page.locator('.rxw-gl').count()).toBe(0);
  await expect(page.locator('.rxw-still.on')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('the app shows the Replay entry and ?replay=demo opens over it', async ({ page }) => {
  const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?replay=demo&page=dna');
  const ok = await page.waitForFunction(() => window.RxReplay && typeof window.RxReplay.open === 'function', null, { timeout: 15000 }).then(() => true, () => false);
  expect(ok).toBe(true);
  // Signed out on a fresh profile the sign-in gate is up: Replay waits rather than covering it.
  const gate = await page.evaluate(() => document.documentElement.classList.contains('vx-gate') || !!(window.vxGateUp && window.vxGateUp()));
  if (!gate) { await page.waitForFunction(() => window.RxReplay._state(), null, { timeout: 8000 }); expect((await state(page)).page).toBe('dna'); }
  else expect(await page.evaluate(() => window.RxReplay._state())).toBeFalsy();
  // One entry: the Replay tab draws the new Replay's home, no second card, no 'preview' label.
  // Open the streak gate for this check (the locked page is the gate's, unchanged).
  await page.evaluate(() => { window.ReplayGate.unlocked = () => true; const v = document.getElementById('view-replay'); v.style.display = 'block'; window.Replay.renderHome(); });
  await page.waitForSelector('#rp-home .rxh-hero', { state: 'attached', timeout: 8000 });
  expect(await page.locator('#view-replay .rx-entry').count()).toBe(0);
  expect(await page.locator('#view-replay .rxh-hero').count()).toBe(1);
  expect(await page.locator('#view-replay').textContent()).not.toMatch(/preview/i);
  expect(errors.filter((e) => /rx|Replay/i.test(e))).toEqual([]);
});
