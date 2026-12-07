import { test, expect, start } from './fixtures.mjs';

// A local audio transport (the fixture signs nobody in).
async function boot(page) {
  await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => {
    if (!window.VinalAudio) return;
    VinalAudio.register('spec', {
      label: 'Spec transport', link: () => null,
      resolve: t => Promise.resolve({ url: 'test:' + (t.dzId || t.title), ms: 30000 }),
      play: function () { this.t = performance.now(); return Promise.resolve(true); },
      stop: function () { this.t = null; },
      position: function () { return this.t == null ? 0 : (performance.now() - this.t) / 1000; }
    });
    VinalAudio.use('spec');
  }));
  await start(page);
}

async function toFirstRecord(page) {
  await page.evaluate(() => {
    Cloud.saveProfile = async f => ({ data: f });
    localStorage.removeItem('crate_onboard_v1');
    Onboard.restart();
  });
  await page.locator('#onb-go').click();           // get started
  await page.locator('#onb-u').fill('tester_1');
  await page.locator('#onb-go').click();
  await page.locator('#onb-foot #onb-go').click({ timeout: 4000 });
  await expect(page.locator('.onb-alb h3')).toBeVisible();
}

test('one album, a swap when you do not know it, and an optional search that rates anything', async ({ page }) => {
  await boot(page);
  const searched = [];
  page.on('request', r => { const u = new URL(r.url()); if (u.pathname === '/api/catalogue' && u.searchParams.get('q')) searched.push(u.searchParams.get('q')); });
  await toFirstRecord(page);
  // The catalogue is mocked, so the card's name is whatever resolve() picked;
  // what matters is which record it went looking for.
  await expect.poll(() => searched.some(q => /thriller/i.test(q))).toBe(true);
  await page.locator('#onb-alt').click();          // Don't know it
  await expect.poll(() => searched.some(q => /graduation/i.test(q))).toBe(true);
  await expect(page.locator('.onb-alb h3')).toBeVisible();

  await page.locator('.onb-find-link').click();
  await expect(page.locator('.onb-find')).toBeVisible();
  await page.locator('#onb-q').fill('record');
  await expect(page.locator('.onb-hit').first()).toBeVisible();
  await page.locator('.onb-hit').first().click();
  await page.locator('#onb-go').click();           // Save it
  await expect(page.locator('#onb-go')).toHaveText(/Done · 1 rated/, { timeout: 6000 });
  const rated = await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('crate_albums_v1') || '{}')).length);
  expect(rated).toBe(1);
  // Done counts the searched album as the album beat and moves on.
  await page.locator('#onb-go').click();
  await expect(page.locator('#onb-spin')).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('crate_onboard_v1')).step)).toBe(3);
});

test('sign-in draws every provider; one that is switched off says so instead of failing', async ({ page }) => {
  await page.route('**/auth/v1/settings', r => r.fulfill({ json: { external: { email: true, apple: true, google: false } } }));
  await start(page);
  await page.evaluate(() => document.getElementById('auth-modal').classList.add('open'));
  await expect(page.locator('#auth-apple')).toBeVisible();
  await expect(page.locator('#auth-google')).toBeVisible();
  await page.locator('#auth-google').click();
  await expect(page.locator('#auth-wnote')).toContainText(/Google sign-in isn/);
});

test('a cancelled Apple/Google return opens the sign-in screen with a note, not the password-reset screen', async ({ page }) => {
  await page.addInitScript(() => { try { sessionStorage.setItem('vinall_oauth_pending', 'apple'); } catch (e) {} });
  await page.goto('/#error=access_denied&error_description=user+cancelled');
  await expect(page.locator('#auth-modal.open')).toHaveCount(1, { timeout: 8000 });
  await expect(page.locator('#auth-view-welcome')).toBeVisible();
  await expect(page.locator('#auth-wnote')).toHaveText('Sign-in was cancelled.');
});

// OG numbers: the username beat shows the OG badge with its number beside it,
// as one beat (no extra screen). An account past #999 gets the badge alone.
for (const [n, shown] of [[42, '#042'], [null, null]]) {
  test(`the username beat shows the OG badge${shown ? ' with ' + shown : ' alone past #999'}`, async ({ page }) => {
    await boot(page);
    await page.evaluate((n) => {
      Cloud.saveProfile = async (f) => ({ data: f });
      Cloud.getUser = () => ({ id: '00000000-0000-4000-8000-0000000000aa' });
      const real = Cloud.client;
      Cloud.client = () => ({ from: (t) => t === 'og_numbers'
        ? { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: n ? { n } : null }) }) }) }
        : real().from(t) });
      localStorage.removeItem('crate_onboard_v1');
      Onboard.restart();
    }, n);
    await page.locator('#onb-go').click();
    await page.locator('#onb-u').fill('tester_og');
    await page.locator('#onb-go').click();
    await expect(page.locator('#onb-badge')).toBeVisible();
    if (shown) await expect(page.locator('.onb-name .ogn')).toHaveText(shown);
    else await expect(page.locator('.onb-name .ogn')).toHaveCount(0);
    if (shown && process.env.SHOTS) { await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(1600); await page.screenshot({ path: process.env.SHOTS + '/onb-og.png' }); }
    await expect(page.locator('#onb-foot #onb-go')).toBeVisible({ timeout: 4000 });   // same beat, then Continue
  });
}

test('the tutorial has no game beat: after the song it goes straight to the finale', async ({ page }) => {
  await boot(page);
  await page.evaluate(() => { localStorage.removeItem('crate_onboard_v1'); Onboard.restart(); });
  await page.evaluate(() => Onboard._go('finale'));
  await expect(page.locator('.onb-fin')).toBeVisible();
  await expect(page.locator('.onb-fin-stats > div')).toHaveCount(3);
  expect(await page.evaluate(() => document.getElementById('onb').innerHTML.toLowerCase().includes('recall'))).toBe(false);
  // The rail has five beats now.
  await expect(page.locator('#onb .onb-rail i')).toHaveCount(5);
});
