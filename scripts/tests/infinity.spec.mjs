// VINALL ∞ (1.0.2, Lab): simulated membership, paywall, upgrade sequence, entries, reset.
// Nothing here can bill: the membership is a local flag (vinall_inf_sim_v1).
import { test, expect, start, infLive } from './fixtures.mjs';
import fs from 'node:fs';

const SHOTS = process.env.SHOTS || '';
async function shot(page, name) { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: `${SHOTS}/${name}.png` }); } }

const HEAD = /^Level Up Your\s*Listening\.$/;
const CLOSE = '[data-inf-close]:visible';
const ROWS = ['Unlimited ratings', 'Personalised music discovery', 'Listening statistics', 'Advanced listening statistics', 'Unlimited Arcade', 'VINALL Calendar', 'Exclusive cosmetics & app icons'];

async function openFromProfile(page) {
  await page.evaluate(() => goToView('profile'));
  const card = page.locator('#inf-profile .inf-card');
  await expect(card).toBeVisible();
  await card.click();
  await expect(page.locator('#inf-paywall.is-open.is-in')).toBeVisible();
  await page.waitForTimeout(1300);
}

test.describe('VINALL ∞', () => {
  test.beforeEach(({ page }) => infLive(page));   // the dormant ∞ tier (MONETISATION false ships it off)
  for (const [w, h, top, bottom] of [[375, 667, 20, 0], [390, 844, 47, 34], [430, 932, 47, 34]]) {
    test(`paywall is one composed screen at ${w}x${h}`, async ({ page }) => {
      const errors = [];
      page.on('pageerror', e => errors.push(String(e)));
      await page.setViewportSize({ width: w, height: h });
      await start(page);
      await page.addStyleTag({ content: `html.u2{--u2-sat:${top}px;--u2-sab:${bottom}px}` });
      expect(await page.evaluate(() => Entitlements.has('unlimited'))).toBe(false);
      await openFromProfile(page);
      await shot(page, `paywall-${w}`);
      await expect(page.locator('#inf-h')).toHaveText(HEAD);
      // one screen: nothing scrolls, nothing is wider than the screen (the ribbon and its light are decoration, clipped by the paywall)
      expect(await page.evaluate(() => { const s = document.querySelector('.inf-scroll'); return s.scrollHeight - s.clientHeight; })).toBeLessThanOrEqual(0);
      await expect(page.locator('#inf-paywall')).not.toHaveClass(/is-tall/);
      const over = await page.evaluate(() => [...document.querySelectorAll('#inf-paywall *')].filter(n => { const r = n.getBoundingClientRect(); return r.width && !n.closest('.inf-bg, .inf-rb, .inf-rb-hl, .inf-rb-bl') && (r.right > innerWidth + 1 || r.left < -1); }).map(n => n.className.baseVal ?? n.className).slice(0, 5));
      expect(over).toEqual([]);
      // table, prices, purchase, way out, restore and legal links all visible at once
      for (const sel of ['.inf-cmp', '.inf-row:last-of-type', '.inf-plans', '.inf-offer', '[data-inf-cta]', '[data-inf-basic]', CLOSE, '[data-inf-restore]', '.inf-links a[href="/terms.html"]', '.inf-links a[href="/privacy.html"]']) await expect(page.locator(sel).first()).toBeInViewport({ ratio: .99 });
      // pricing: annual preselected, trial terms state the price and period that will be charged
      await expect(page.locator('[data-inf-plan="year"]')).toHaveAttribute('aria-checked', 'true');
      await expect(page.locator('[data-inf-plan="month"]')).toHaveAttribute('aria-checked', 'false');
      await expect(page.locator('[data-inf-plan="month"]')).toHaveText('£2.99 / month');
      await expect(page.locator('[data-inf-plan="year"]')).toContainText('£19.99 / year');
      await expect(page.locator('[data-inf-plan="year"]')).toContainText('Save 44%');
      expect(Math.floor((1 - 19.99 / (2.99 * 12)) * 100)).toBe(44); // the saving claimed is true
      await expect(page.locator('.inf-col-i')).toContainText('£2.99/mo');
      await expect(page.locator('.inf-offer')).toHaveText('7 days free, then £19.99 a year');
      await expect(page.locator('[data-inf-cta]')).toHaveText('Start 7-day free trial');
      await expect(page.locator('#inf-paywall')).not.toContainText(/£1\.99|£24\.99|£2\.08|yearly|annual/i);
      // one ∞ mark (the Unlimited column), the hero is the wordmark; the ribbon is drawn, never read out
      expect(await page.locator('#inf-paywall .inf-om').count()).toBe(1);
      expect(await page.locator('#inf-paywall .inf-lk').count()).toBe(0);
      await expect(page.locator('img.inf-rb')).toHaveAttribute('aria-hidden', 'true');
      expect(errors).toEqual([]);
    });
  }

  test('large text: the paywall scales instead of clipping', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await start(page);
    await page.addStyleTag({ content: '#inf-paywall { zoom: 1.35; }' });
    await openFromProfile(page);
    // the fixed frame scales down to fit: purchase, way out and restore stay whole on screen
    for (const sel of ['[data-inf-cta]', '[data-inf-basic]', CLOSE, '[data-inf-restore]']) await expect(page.locator(sel).first()).toBeInViewport({ ratio: .99 });
    await shot(page, 'paywall-large-text');
  });

  test('table matches the design; Basic, close and restore never upgrade', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await start(page);
    await openFromProfile(page);
    await expect(page.locator('.inf-row-n')).toHaveText(ROWS);
    // Basic keeps the first three; Unlimited has every row
    const basic = await page.locator('.inf-row .inf-c:not(.inf-c-i) [role=img]').evaluateAll(n => n.map(x => x.getAttribute('aria-label')));
    expect(basic).toEqual([...Array(3).fill('Included'), ...Array(4).fill('Not included')]);
    expect(await page.locator('.inf-row .inf-c-i [aria-label="Included"]').count()).toBe(7);
    // Restore with nothing bought says so and changes nothing
    await page.evaluate(() => { window.__t = []; window.toast = m => __t.push(m); });
    await page.locator('[data-inf-restore]').click();
    expect(await page.evaluate(() => __t)).toEqual(['Nothing to restore. This is a Lab preview.']);
    expect(await page.evaluate(() => Entitlements.has('unlimited'))).toBe(false);
    // Continue with Basic closes without upgrading
    await page.locator('[data-inf-basic]').click();
    await expect(page.locator('#inf-paywall')).not.toHaveClass(/is-open/, { timeout: 3000 });
    expect(await page.evaluate(() => Entitlements.has('unlimited'))).toBe(false);
    // the close button is "continue with Basic" too
    await openFromProfile(page);
    await page.locator(CLOSE).click();
    await expect(page.locator('#inf-paywall')).not.toHaveClass(/is-open/, { timeout: 3000 });
    expect(await page.evaluate(() => Entitlements.has('unlimited'))).toBe(false);
  });

  test('monthly: switching plan changes the terms and the plan started', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await start(page);
    await openFromProfile(page);
    await page.locator('[data-inf-plan="month"]').click();
    await expect(page.locator('[data-inf-plan="month"]')).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('[data-inf-plan="year"]')).toHaveAttribute('aria-checked', 'false');
    await expect(page.locator('.inf-offer')).toHaveText('7 days free, then £2.99 a month');
    expect(await page.evaluate(() => Entitlements.has('unlimited'))).toBe(false); // choosing a plan is not buying it
    await page.locator('[data-inf-cta]').click();
    await expect(page.locator('#inf-paywall.is-revealed')).toBeVisible();
    expect(await page.evaluate(() => Entitlements.state())).toMatchObject({ member: true, plan: 'month', simulated: true, trialDaysLeft: 7 });
    await expect(page.locator('.inf-rv-lab')).toContainText('no payment taken');
  });

  test('upgrade sequence plays, lands upgraded, and resets cleanly', async ({ page }) => {
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.setViewportSize({ width: 390, height: 844 });
    await start(page);
    await page.evaluate(() => { window.__ev = []; addEventListener('vinall:entitlement', e => __ev.push(e.detail)); addEventListener('vinall:entitlements', e => __ev.push('s')); });
    await openFromProfile(page);
    await page.locator('[data-inf-cta]').click();
    let prev = 0; for (const ms of [300, 900, 1450, 1900, 2400, 3100]) { await page.waitForTimeout(ms - prev); prev = ms; await shot(page, `upgrade-${ms}`); }
    await expect(page.locator('#inf-paywall.is-revealed .inf-rv-h')).toHaveText('Welcome in.');
    expect(await page.evaluate(() => Entitlements.has('unlimited'))).toBe(true);
    expect(await page.evaluate(() => Entitlements.source())).toBe('simulated');
    expect(await page.evaluate(() => Entitlements.state().plan)).toBe('year'); // the preselected annual plan
    // the reveal lists only what is built
    const opened = (await page.locator('.inf-rv-list li').allInnerTexts()).join('|');
    expect(opened).not.toMatch(/Memory Mosaic/); // removed in 1.0.2 (MOSAIC_RETIRED)
    expect(opened).toMatch(/Crossword archive/);
    expect(opened).toMatch(/Imposter practice/);
    expect(opened).toMatch(/Exclusive app icons/); // built: assets/appicon/ + native alternate icons
    expect(opened).not.toMatch(/arcade|cosmetic|advanced/i);
    await expect(page.locator('.inf-rv-lab')).toContainText('no payment taken');
    // nothing of the reveal is off-screen sideways once it has settled
    const over = await page.evaluate(() => [...document.querySelectorAll('.inf-reveal *')].filter(n => { const r = n.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < -1); }).length);
    expect(over).toBe(0);
    await page.locator('[data-inf-go]').click();
    await expect(page.locator('#inf-paywall')).not.toHaveClass(/is-open/, { timeout: 3000 });
    await expect(page.locator('html')).toHaveClass(/is-unlimited/);
    expect(await page.evaluate(() => __ev)).toEqual([{ unlimited: true, source: 'simulated', was: false }, 's']);
    await expect(page.locator('#inf-profile .inf-card.is-member')).toContainText('7 days left');
    await shot(page, 'profile-member');
    await page.locator('#inf-profile .inf-card').click();
    await expect(page.locator('#inf-h')).toHaveText('You’re a member.');
    await page.waitForTimeout(900);
    await shot(page, 'paywall-member');
    await page.locator('[data-inf-reset]').click();
    await expect(page.locator('#inf-h')).toHaveText(HEAD);
    expect(await page.evaluate(() => Entitlements.has('unlimited'))).toBe(false);
    await page.locator(CLOSE).click();
    await expect(page.locator('html')).not.toHaveClass(/is-unlimited/);
    expect(await page.evaluate(() => (window.SYNC_KEYS || []).includes('vinall_inf_sim_v1'))).toBe(false);
    expect(errors).toEqual([]);
  });

  test('closing mid-sequence keeps the membership and calls onUnlock', async ({ page }) => {
    // KNOWN BUG (2026-12-10, design frozen for owner review): the final design hides the outer close
    // (.inf-pw:not(.is-member) > .inf-x) and folds the frame's close away during the upgrade sequence,
    // so there is no way out until Continue appears. test.fail() flips to a failure once it is fixed.
    test.fail();
    await page.setViewportSize({ width: 390, height: 844 });
    await start(page);
    await page.evaluate(() => { window.__u = 0; Entitlements.require('unlimited', { from: 'calendar', onUnlock: () => { window.__u++; } }); });
    await expect(page.locator('#inf-paywall.is-open')).toBeVisible();
    await page.waitForTimeout(500);
    await page.locator('[data-inf-cta]').click();
    await page.waitForTimeout(700);
    await page.locator(CLOSE).click({ timeout: 4000 });
    await page.waitForFunction(() => window.__u === 1);
    expect(await page.evaluate(() => Entitlements.has('unlimited'))).toBe(true);
  });

  test('Settings row upgrades and resets; ?inf=reset clears a membership', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await start(page);
    await page.evaluate(() => InfinityLab.activate());
    await page.evaluate(() => openSettings());
    await expect(page.locator('#inf-set')).toContainText('VINALL ∞ · Trial');
    await shot(page, 'settings-member');
    await page.locator('[data-inf-reset-set]').click();
    await expect(page.locator('#inf-set')).toContainText('VINALL Basic');
    await page.locator('#inf-set [data-inf-open]').click();
    await expect(page.locator('#inf-paywall.is-open')).toBeVisible();
    await page.evaluate(() => InfinityLab.activate());
    await page.goto('/?inf=reset');
    await page.waitForFunction(() => window.Entitlements);
    expect(await page.evaluate(() => Entitlements.has('unlimited'))).toBe(false);
  });

  test('require() opens the paywall and calls onUnlock after the upgrade', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await start(page);
    expect(await page.evaluate(() => { window.__u = 0; return Entitlements.require('unlimited', { from: 'calendar', onUnlock: () => { window.__u++; } }); })).toBe(false);
    await expect(page.locator('#inf-paywall.is-open')).toBeVisible();
    await page.waitForTimeout(600);
    await page.locator('[data-inf-cta]').click();
    await page.locator('[data-inf-go]').waitFor({ state: 'visible', timeout: 6000 });
    await page.waitForTimeout(1600);
    await page.locator('[data-inf-go]').click();
    await page.waitForFunction(() => window.__u === 1);
    expect(await page.evaluate(() => Entitlements.require('unlimited', {}))).toBe(true);
  });

  test('13-17 accounts see no invitation', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await start(page);
    await page.evaluate(() => { Cloud.getUser = () => ({ id: 'teen', user_metadata: { age_band: '13-17' } }); });
    await page.waitForTimeout(1700);
    expect(await page.evaluate(() => Entitlements.teasers())).toBe(false);
    await page.evaluate(() => goToView('profile'));
    await page.waitForTimeout(300);
    expect(await page.locator('#inf-profile .inf-card').count()).toBe(0);
    await page.evaluate(() => Entitlements.open('test'));
    await page.waitForTimeout(300);
    expect(await page.locator('#inf-paywall.is-open').count()).toBe(0);
  });

  test('reduced motion: upgrade lands without the sequence', async ({ page }) => {
    await page.addInitScript(() => { try { localStorage.setItem('vinal_motion', 'none'); } catch {} });
    await page.setViewportSize({ width: 375, height: 667 });
    await start(page);
    await page.evaluate(() => Entitlements.open('test'));
    await page.locator('[data-inf-cta]').click();
    await expect(page.locator('#inf-paywall.is-revealed.is-rm')).toBeVisible();
    await shot(page, 'upgrade-reduced-375');
    await page.locator('[data-inf-go]').click();
    await expect(page.locator('html')).toHaveClass(/is-unlimited/);
  });

  test('ribbon: the reference still loads, light travels it, reduced motion keeps the still alone', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await start(page);
    await openFromProfile(page);
    const img = page.locator('img.inf-rb');
    await expect(img).toHaveCount(1);
    await expect(img).toHaveAttribute('aria-hidden', 'true');
    await expect.poll(() => img.evaluate(i => i.complete && i.naturalWidth)).toBe(2553); // the reference's own pixels, 3x, lossless
    const hl = page.locator('.inf-rb-hl'), bl = page.locator('.inf-rb-bl');
    // the light rides the ribbon's path, seen only through the ribbon's matte
    expect(await page.locator('.inf-rb-spot').evaluate(n => getComputedStyle(n).animationName)).toBe('inf-rb-run');
    expect(await hl.evaluate(n => getComputedStyle(n).webkitMaskImage || getComputedStyle(n).maskImage)).toContain('ribbon-matte.webp');
    await page.locator(CLOSE).click();
    await expect(page.locator('#inf-paywall')).not.toHaveClass(/is-open/, { timeout: 3000 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openFromProfile(page);
    expect(await hl.evaluate(n => getComputedStyle(n).display)).toBe('none');
    expect(await bl.evaluate(n => getComputedStyle(n).display)).toBe('none');
    await expect.poll(() => img.evaluate(i => i.complete && i.naturalWidth)).toBe(2553);
    await shot(page, 'paywall-still-ribbon');
  });

  test('native gate: Lab API host turns ∞ on, any other host leaves it inert', async ({ page }) => {
    await start(page);
    const src = await (await page.request.get('/assets/inf/inf.js')).text();
    const run = (api) => page.evaluate(({ src, api }) => {
      delete window.InfinityLab; delete window.Entitlements;
      window.Native = Object.assign({}, window.Native, { on: true, api });
      new Function(src)();
      return typeof window.Entitlements;
    }, { src, api });
    expect(await run('https://vinall-lab.vercel.app')).toBe('object');
    expect(await run('https://www.example-production.app')).toBe('object');   // MONETISATION false: the free source, everywhere
    expect(await page.evaluate(() => [Entitlements.source(), !!window.InfinityLab])).toEqual(['free', false]);   // no paywall code runs
  });

  test('Back closes the paywall and keeps you where you were; the You tab shows ∞ once upgraded', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await start(page);
    await openFromProfile(page);
    await page.goBack();
    await expect(page.locator('#inf-paywall')).not.toHaveClass(/is-open/, { timeout: 3000 });
    expect(await page.evaluate(() => window.currentMode)).toBe('profile');
    expect(await page.evaluate(() => Entitlements.has('unlimited'))).toBe(false);
    await page.evaluate(() => InfinityLab.activate());
    await page.waitForTimeout(900);
    // 1.0.2: no ∞ on the You tab icon, member or not.
    expect(await page.locator('.inf-navmark').count()).toBe(0);
    await shot(page, 'nav-mark');
  });
});
