// Onboarding v3 gate (2026-12-06): on by default on the Lab host with no stored flag, ?onb=0 is a lasting
// opt-out, and an unfinished OLD-tutorial state (same key, also v:3, step 2 = its Thriller card) starts v3
// from the beginning, locally and when it comes back down from the cloud. The local build is served under
// https://vinall-lab.vercel.app so the hostname rule is the one the iPhone (remote mode) runs.
import { test, expect } from '@playwright/test';
import { setup } from './ios-setup.mjs';

const LAB = 'https://vinall-lab.vercel.app';
const KEY = 'crate_onboard_v1';
const OLD = { v: 3, step: 2, done: false, at: 1764979200000, first: 'Thriller' };   // the old tutorial, frozen on Thriller
test.use({ viewport: { width: 393, height: 852 }, hasTouch: true });

async function labHost(page, { cloud = [], ageBand = 'adult' } = {}) {
  await setup(page);
  const local = test.info().project.use.baseURL || `http://localhost:${process.env.PORT || 4173}`;
  if (!process.env.LIVE_LAB) await page.route(LAB + '/**', async r => {
    const u = new URL(r.request().url());
    try {
      const res = await fetch(local + u.pathname + u.search);
      const body = Buffer.from(await res.arrayBuffer());
      await r.fulfill({ status: res.status, headers: Object.fromEntries(res.headers), body });
    } catch (e) { /* the page navigated away mid-request */ }
  });
  await page.route(/supabase\.co\/auth\/v1\/user/, r => r.fulfill({ json: { id: '00000000-0000-4000-8000-000000000001', email: 't@example.test', aud: 'authenticated', role: 'authenticated', user_metadata: ageBand ? { age_band: ageBand } : {} } }));
  await page.route(/supabase\.co\/rest\/v1\/app_state/, r => r.request().method() === 'GET' ? r.fulfill({ json: cloud }) : r.fulfill({ status: 201, json: [] }));
  await page.route(/supabase\.co\/rest\/v1\/rating_deletions/, r => r.fulfill({ json: [] }));
  await page.addInitScript(() => { window.__onbNoFx = true; localStorage.removeItem('crate_albums_v1'); });
}
const state = page => page.evaluate(k => JSON.parse(localStorage.getItem(k) || 'null'), KEY);

test('Lab host, no stored flag: a new account gets onboarding v3, never the old tutorial', async ({ page }) => {
  await labHost(page);
  await page.addInitScript(k => { localStorage.removeItem('vinall_onb2'); localStorage.removeItem(k); }, KEY);
  await page.goto(LAB + '/');
  await expect(page.locator('#onb2.open')).toBeVisible({ timeout: 15000 });
  await expect(page.locator('#onb2-name')).toBeVisible();
  await expect(page.locator('#onb.open')).toHaveCount(0);
  expect(await state(page)).toMatchObject({ v: 3, f: 2, step: 0, done: false });
});

test('?onb=0 is a lasting opt-out on the Lab host (old tutorial, also after a plain reload)', async ({ page }) => {
  await labHost(page);
  await page.addInitScript(k => { if (!sessionStorage.getItem('s')) { localStorage.removeItem('vinall_onb2'); sessionStorage.setItem('s', '1'); } localStorage.removeItem(k); }, KEY);
  await page.goto(LAB + '/?onb=0');
  await expect(page.locator('#onb.open')).toBeVisible({ timeout: 15000 });
  await expect(page.locator('#onb2.open')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('vinall_onb2'))).toBe('0');
  await page.goto(LAB + '/');
  await expect(page.locator('#onb.open')).toBeVisible({ timeout: 15000 });
  await expect(page.locator('#onb2.open')).toHaveCount(0);
});

test('an old tutorial stuck on Thriller (local AND cloud) starts v3 from the name, and the cloud copy cannot pull it back', async ({ page }) => {
  await labHost(page, { cloud: [{ key: KEY, value: OLD, updated_at: new Date().toISOString() }] });
  // setup() stamps onboarding done on every load; a real phone keeps what was saved, so mirror it across the reload.
  await page.addInitScript(([k, old]) => {
    if (!sessionStorage.getItem('s')) { localStorage.removeItem('vinall_onb2'); sessionStorage.setItem('s', '1'); localStorage.setItem(k, JSON.stringify(old)); }
    else localStorage.setItem(k, sessionStorage.getItem('mirror'));
  }, [KEY, OLD]);
  await page.goto(LAB + '/');
  await expect(page.locator('#onb2.open')).toBeVisible({ timeout: 15000 });
  await expect(page.locator('#onb2-name')).toBeVisible();
  await page.locator('#onb2-name').fill('Ben');
  await page.locator('#onb2-name').press('Enter');
  await expect.poll(async () => (await state(page))?.step).toBe(1);
  await page.evaluate(k => sessionStorage.setItem('mirror', localStorage.getItem(k)), KEY);
  // next launch: the cloud still holds the old step-2 state; the v3 state (f:2) must win the merge
  await page.goto(LAB + '/');
  await expect(page.locator('#onb2.open')).toBeVisible({ timeout: 15000 });
  await expect(page.locator('.onb2-age')).toBeVisible();
  expect(await state(page)).toMatchObject({ f: 2, step: 1, name: 'Ben' });
});

test('v3 never resumes past the age question without a band', async ({ page }) => {
  await labHost(page, { ageBand: null });
  await page.addInitScript(k => {
    localStorage.removeItem('vinall_onb2');
    localStorage.setItem(k, JSON.stringify({ v: 3, f: 2, step: 3, done: false, name: 'Ben', at: 1 }));
    const tk = Object.keys(localStorage).find(x => /^sb-.*-auth-token$/.test(x)), t = JSON.parse(localStorage.getItem(tk));
    t.user.user_metadata = {}; localStorage.setItem(tk, JSON.stringify(t));   // an account with no age answer on record
  }, KEY);
  await page.goto(LAB + '/');
  await expect(page.locator('#onb2.open')).toBeVisible({ timeout: 15000 });
  await expect(page.locator('.onb2-age')).toBeVisible();
  expect((await state(page)).step).toBe(1);
});
