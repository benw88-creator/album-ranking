// Onboarding v3, screen 1 (name): validation, persistence + resume, existing users bypass.
import { test, expect } from '@playwright/test';
import { setup } from './ios-setup.mjs';

const KEY = 'crate_onboard_v1';
const state = page => page.evaluate(k => JSON.parse(localStorage.getItem(k) || 'null'), KEY);

test.use({ viewport: { width: 393, height: 852 }, hasTouch: true });

test('new account: opens, validates, saves the name, resumes after reload', async ({ page }) => {
  await setup(page);
  // setup() stamps 'done' on every load; a real browser would keep the saved state, so mirror it across the reload.
  await page.addInitScript(k => { const m = sessionStorage.getItem('mirror'); if (m) localStorage.setItem(k, m); else localStorage.removeItem(k); localStorage.removeItem('crate_albums_v1'); }, KEY);
  await page.goto('/?onb=2');
  await expect(page.locator('#onb2.open')).toBeVisible();          // via Onboard.maybeStart, not the preview hook
  const go = page.locator('#onb2-go'), inp = page.locator('#onb2-name');
  await expect(go).toBeDisabled();
  await inp.fill('   ');           await expect(go).toBeDisabled();
  await inp.fill('1234 !!');       await expect(go).toBeDisabled();   // needs a letter
  await inp.fill('  Ben   Wild '); await expect(go).toBeEnabled();
  await expect(page.locator('#onb2-note')).toContainText(/Ben Wild\.$/);
  await expect(page.locator('.onb2-rail i.now')).toHaveCount(1);
  await inp.press('Enter');
  await expect.poll(async () => (await state(page))?.step).toBe(1);
  const s = await state(page);
  expect(s).toMatchObject({ v: 3, name: 'Ben Wild', done: false });
  // the shell is the same element; the rail moved
  await expect(page.locator('.onb2-rail i.on')).toHaveCount(1);
  await page.evaluate(k => sessionStorage.setItem('mirror', localStorage.getItem(k)), KEY);
  await page.reload();
  await expect(page.locator('#onb2.open')).toBeVisible();
  await expect(page.locator('#onb2-name')).toHaveCount(0);          // resumed past the name
});

test('finished accounts never see it', async ({ page }) => {
  await setup(page);                                                // setup() marks onboarding done
  await page.goto('/?onb=2');
  await page.waitForTimeout(1200);
  await expect(page.locator('#onb2.open')).toHaveCount(0);
});
