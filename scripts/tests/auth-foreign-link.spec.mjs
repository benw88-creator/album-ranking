// Security 2026-12-15: a link from someone else's inbox never switches a signed-in device to their
// account (login CSRF): neither an implicit #access_token fragment nor a magic/sign-up token_hash.
// The token_hash test failed on the pre-fix code (ec76aac). The two fragment tests already passed there
// (supabase-js did not adopt the fragment over a stored session); they guard the defence-in-depth checks.
import { test, expect } from '@playwright/test';

const LAB = 'https://vinall-lab.vercel.app';
const KEY = 'sb-cqfxyebejpkyhswolrwi-auth-token';
const ME = '00000000-0000-4000-8000-0000000000a1';
const THEM = '00000000-0000-4000-8000-0000000000b2';
const jwt = (sub) => 'h.' + Buffer.from(JSON.stringify({ sub, exp: Math.floor(Date.now() / 1000) + 3600, role: 'authenticated' })).toString('base64url') + '.s';
test.use({ viewport: { width: 393, height: 852 }, serviceWorkers: 'block' });

async function lab(page) {
  const local = test.info().project.use.baseURL || `http://127.0.0.1:${process.env.PORT || 4173}`;
  const calls = { verify: 0 };
  await page.context().routeWebSocket('**/*', s => s.close());
  await page.context().route('**/*', async r => {
    const url = new URL(r.request().url());
    if (url.origin === LAB) {
      const res = await fetch(local + url.pathname + url.search).catch(() => null);
      if (!res) return r.abort();
      return r.fulfill({ status: res.status, headers: Object.fromEntries(res.headers), body: Buffer.from(await res.arrayBuffer()) });
    }
    if (url.hostname.endsWith('supabase.co')) {
      if (/\/auth\/v1\/verify/.test(url.pathname)) { calls.verify++; return r.fulfill({ status: 400, json: { msg: 'no' } }); }
      if (/\/auth\/v1\/user/.test(url.pathname)) {
        const sub = JSON.parse(Buffer.from((r.request().headers().authorization || '').split('.')[1] || 'e30', 'base64url').toString()).sub || ME;
        return r.fulfill({ json: { id: sub, aud: 'authenticated', role: 'authenticated', email: sub.slice(-2) + '@example.test', user_metadata: { age_band: 'adult' } } });
      }
      if (/\/auth\/v1\/settings/.test(url.pathname)) return r.fulfill({ json: { external: {} } });
      const single = r.request().headers().accept?.includes('object+json');
      return r.fulfill({ json: single ? null : [], headers: { 'content-range': '0-0/0' } });
    }
    if (url.hostname.includes('apple.com') || url.pathname.startsWith('/api/')) return r.fulfill({ json: {} });
    if (url.origin !== local) return r.abort();
    return r.continue();
  });
  await page.addInitScript(([KEY, ME, at]) => {
    window.__vinallTest = true; window.__onbNoFx = true;
    if (!sessionStorage.getItem('seeded')) {
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem(KEY, JSON.stringify({ access_token: at, refresh_token: 'rA', token_type: 'bearer', expires_in: 3600,
        expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: ME, aud: 'authenticated', role: 'authenticated', email: 'a1@example.test' } }));
    }
  }, [KEY, ME, jwt(ME)]);
  return calls;
}
const storedUser = (page) => page.evaluate((k) => { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v && v.user && v.user.id; }, KEY);

test('signed in: a #access_token fragment for another account is ignored', async ({ page }) => {
  await lab(page);
  await page.goto(LAB + '/#access_token=' + jwt(THEM) + '&refresh_token=rB&expires_in=3600&token_type=bearer');
  await page.waitForTimeout(2500);
  expect(await storedUser(page)).toBe(ME);
  expect(await page.evaluate(() => location.hash)).toBe('');
});

test('signed in: a magic-link token_hash is not exchanged', async ({ page }) => {
  const calls = await lab(page);
  await page.goto(LAB + '/?token_hash=abc123&type=magiclink');
  await page.waitForTimeout(2500);
  expect(calls.verify).toBe(0);
  expect(await storedUser(page)).toBe(ME);
});

test('signed in: reset.html refuses a fragment session for another account', async ({ page }) => {
  await lab(page);
  await page.goto(LAB + '/reset.html#access_token=' + jwt(THEM) + '&refresh_token=rB&type=recovery');
  await page.waitForTimeout(2000);
  expect(await storedUser(page)).toBe(ME);
});
