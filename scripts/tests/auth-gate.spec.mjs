import { test, expect } from './fixtures.mjs';

// The sign-in screen is the gate for signed-out people. Tests normally run
// with it off (fixtures.start); these switch it on with __vinallGate.
const gateOn = (page, extra = '') => page.addInitScript(`window.__vinallTest = true; window.__vinallGate = true; ${extra}`);
const settings = (page, external) => page.route('**/auth/v1/settings', r => r.fulfill({ json: { external }, headers: { 'access-control-allow-origin': '*' } }));

test('signed out: the sign-in screen is up from the first paint and cannot be dismissed', async ({ page }) => {
  await gateOn(page);
  await page.goto('/');
  const gate = page.locator('#auth-modal');
  await expect(gate).toHaveClass(/open/);
  await expect(page.locator('html')).toHaveClass(/vx-gate/);
  await expect(page.locator('#auth-view-welcome')).toBeVisible();
  await expect(page.locator('.vx-btn')).toHaveCount(3);
  await expect(page.locator('body > .wrap')).toBeHidden();            // the app is not showing behind it
  await expect(page.locator('#auth-close')).toBeHidden();      // no close control on the gate
  await page.keyboard.press('Escape');
  await page.mouse.click(5, 5);
  await page.evaluate(() => { history.pushState({ vinall: 1 }, ''); history.back(); });
  await page.waitForTimeout(400);
  await expect(gate).toHaveClass(/open/);
  // no splash, no GO
  await expect(page.locator('#splash-gate, #splash-cta')).toHaveCount(0);
});

test('Google: always drawn; unavailable says so, and enabled goes to the provider', async ({ page }) => {
  await gateOn(page);
  await settings(page, { apple: false, google: false });
  await page.goto('/');
  await expect(page.locator('#auth-google')).toBeVisible();
  await page.locator('#auth-google').click();
  await expect(page.locator('#auth-wnote')).toContainText(/Google sign-in isn.t available/);
  await page.locator('#auth-apple').click();
  await expect(page.locator('#auth-wnote')).toContainText(/Apple sign-in isn.t available/);
});

test('Google enabled: Continue with Google starts the provider flow', async ({ page }) => {
  await gateOn(page);
  await settings(page, { apple: true, google: true });
  const req = page.waitForRequest(r => /\/auth\/v1\/authorize\?.*provider=google/.test(r.url()), { timeout: 8000 });
  await page.goto('/');
  await page.locator('#auth-google').click();
  await req;
});

test('Last used appears only with real sign-in history', async ({ page }) => {
  await gateOn(page);
  await page.goto('/');
  await expect(page.locator('.vx-last:visible')).toHaveCount(0);
  await page.evaluate(() => localStorage.setItem('vinall_last_auth', 'email'));
  await page.reload();
  await expect(page.locator('#auth-email-open .vx-last')).toBeVisible();
  await expect(page.locator('#auth-google .vx-last')).toBeHidden();
  await page.evaluate(() => localStorage.setItem('vinall_last_auth', 'junk'));
  await page.reload();
  await expect(page.locator('.vx-last:visible')).toHaveCount(0);
});

test('email: welcome → email → create account → back, one continuous screen', async ({ page }) => {
  await gateOn(page);
  await page.goto('/');
  await page.locator('#auth-email-open').click();
  await expect(page.locator('#auth-view-main')).toBeVisible();
  await expect(page.locator('#auth-view-welcome')).toBeHidden();
  await expect(page.locator('#auth-title')).toHaveText('Welcome back');
  await page.locator('#auth-toggle').click();
  await expect(page.locator('#auth-title')).toHaveText('Create your account');
  await expect(page.locator('#auth-submit')).toHaveText('Sign up');
  await page.locator('#auth-submit').click();                  // empty: a message, not a crash
  await expect(page.locator('#auth-error')).toContainText(/Enter an email/);
  await page.locator('#auth-forgot-link').click();
  await expect(page.locator('#auth-view-forgot')).toBeVisible();
  await page.locator('#auth-back-login').click();
  await page.locator('#auth-back').click();
  await expect(page.locator('#auth-view-welcome')).toBeVisible();
});

test('a stored session opens the app at once: no sign-in screen painted first', async ({ page }) => {
  await gateOn(page, `
    localStorage.setItem('sb-lab-auth-token', JSON.stringify({ access_token: 'a', refresh_token: 'r', expires_at: 4102444800, user: { id: 'u1' } }));
    window.__first = null;
    new MutationObserver(() => { var w = document.body && document.querySelector('body > .wrap'); if (!window.__first && w) window.__first = { cls: document.documentElement.className, vis: getComputedStyle(w).visibility }; }).observe(document, { childList: true, subtree: true });
  `);
  await page.goto('/');
  const first = await page.evaluate(() => window.__first);
  expect(first.cls).toContain('vx-session');
  expect(first.cls).not.toContain('vx-gate');
  expect(first.vis).toBe('visible');
});

test('with no stored session the app never shows before the gate', async ({ page }) => {
  await gateOn(page, `document.addEventListener('DOMContentLoaded', () => { window.__first = { open: document.getElementById('auth-modal').classList.contains('open'), vis: getComputedStyle(document.querySelector('body > .wrap')).visibility }; });`);
  await page.goto('/');
  const first = await page.evaluate(() => window.__first);
  expect(first.open).toBe(true);
  expect(first.vis).toBe('hidden');
});

test('reduced motion: still frame, no loop, still usable', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await gateOn(page);
  await page.goto('/');
  await expect(page.locator('#auth-email-open')).toBeVisible();
  await page.locator('#auth-email-open').click();
  await expect(page.locator('#auth-email')).toBeVisible();
});

test('failed sign-in then back to welcome: the record is still drawn, and survives a stop/start and a lost context', async ({ page }) => {
  await gateOn(page);
  await page.route('**/auth/v1/token?**', r => r.fulfill({ status: 400, json: { code: 'invalid_credentials', msg: 'Invalid login credentials' }, headers: { 'access-control-allow-origin': '*' } }));
  await page.goto('/');
  const live = () => page.evaluate(() => { const c = document.getElementById('vx-canvas'); let lost = true; try { lost = c.getContext('webgl2').isContextLost(); } catch (e) {} return VxScene.running() && !lost; });
  await page.locator('#auth-email-open').click();
  await page.locator('#auth-email').fill('a@example.test');
  await page.locator('#auth-pass').fill('wrong-pass');
  await page.locator('#auth-submit').click();
  await expect(page.locator('#auth-error')).toContainText(/don.t match/);
  await expect(page.locator('#auth-submit')).toBeEnabled();
  await page.locator('#auth-back').click();
  await expect(page.locator('#auth-view-welcome')).toBeVisible();
  expect(await live()).toBe(true);
  await page.evaluate(() => { VxScene.stop(); VxScene.start(); });
  await expect.poll(live).toBe(true);
  await page.evaluate(() => document.getElementById('vx-canvas').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext());
  await expect.poll(live, { timeout: 5000 }).toBe(true);
  await expect(page.locator('#auth-modal')).toHaveClass(/vx-live/);
});
