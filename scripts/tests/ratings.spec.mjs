import { test, expect, start } from './fixtures.mjs';
test('rating edits preserve history, and deletion requires confirmation', async ({ page }) => {
  await start(page, { seeded: true });
  await page.evaluate(() => goToView('albums'));
  await page.locator('.card[data-id="100"]').click();
  await page.locator('#rate-album-btn').click();
  // the album page opens the one rating sheet (RateSheet), the same as search and the Rate tab
  await expect(page.locator('#rs-modal')).toHaveClass(/open/);
  await page.locator('#rs-range').fill('90');
  await page.locator('#rs-note').fill('Local regression test');
  await page.locator('#rs-save').click();
  await expect(page.locator('#rs-modal')).not.toHaveClass(/open/);
  expect(await page.evaluate(() => loadAlbums()['100'].score)).toBe(90);
  expect(await page.evaluate(() => loadAlbums()['100'].note)).toBe('Local regression test');
  expect(await page.evaluate(() => loadAlbums()['100'].history.length)).toBeGreaterThan(0);
  await page.evaluate(() => goToView('albums'));
  await page.locator('.card[data-id="100"] [data-del]').click();
  await expect(page.locator('#ask-modal')).toHaveClass(/open/);
  await page.locator('#ask-no').click();
  expect(await page.evaluate(() => !!loadAlbums()['100'])).toBeTruthy();
  await page.locator('.card[data-id="100"] [data-del]').click();
  await page.locator('#ask-yes').click();
  await expect.poll(() => page.evaluate(() => !!loadAlbums()['100'])).toBeFalsy();
});
// Since the cinematic sign-in (2026-12-03) the sheet opens on its welcome view, and
// authMsg() turns the backend's invalid_credentials into plain words; the raw
// "Invalid login credentials" is never what a person reads.
test('a failed sign-in restores the form and shows the backend error', async ({ page }) => {
  await start(page);
  await page.evaluate(() => goToView('profile'));
  await page.locator('#prof-login').click();
  await page.locator('#auth-email-open').click();
  await page.locator('#auth-email').fill('local-test@example.test');
  await page.locator('#auth-pass').fill('wrong-password');
  await page.route('**/auth/v1/token?**', route => route.fulfill({ status: 400, json: { code: 'invalid_credentials', msg: 'Invalid login credentials' } }));
  await page.locator('#auth-submit').click();
  await expect(page.locator('#auth-error')).toContainText(/email and password don.t match/);
  await expect(page.locator('#auth-error')).not.toContainText('Invalid login credentials');
  await expect(page.locator('#auth-pass')).toHaveValue('wrong-password');
  await expect(page.locator('#auth-submit')).toBeEnabled();
  await page.keyboard.press('Escape');
  await expect(page.locator('#auth-modal')).not.toHaveClass(/open/);
});
test('nested confirmations keep their parent open and restore its focus', async ({ page }) => {
  await start(page);
  await page.evaluate(() => goToView('profile'));
  await page.locator('#prof-login').click();
  // The cinematic sign-in opens on its welcome view; the password field lives
  // in the email view behind "Continue with email".
  await page.locator('#auth-email-open').click();
  await expect(page.locator('#auth-pass')).toBeVisible();
  await page.locator('#auth-pass').focus();
  await expect(page.locator('#auth-pass')).toBeFocused();
  await page.evaluate(() => { window.confirmationAnswer = null; ask({ title: 'Local confirmation', danger: true }).then(v => { window.confirmationAnswer = v; }); });
  await expect(page.locator('#ask-no')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('#ask-modal')).not.toHaveClass(/open/);
  await expect(page.locator('#auth-modal')).toHaveClass(/open/);
  await expect(page.locator('#auth-pass')).toBeFocused();
  expect(await page.evaluate(() => confirmationAnswer)).toBe(false);
});
