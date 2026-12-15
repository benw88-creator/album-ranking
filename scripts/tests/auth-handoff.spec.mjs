// Sign-in hand-off (1.01 auth/onb final). Reproduced on the iPhone: (a) a sign-in made on the cold-start gate
// dissolved the screen and it came straight back (html.vx-gate stayed), app + tutorial invisible until a relaunch;
// (b) after a logout, a new account saw Home before the tutorial. Every frame is sampled here.
import { test, expect } from '@playwright/test';

const LAB = 'https://vinall-lab.vercel.app';
const ME = '00000000-0000-4000-8000-0000000000a1';
test.use({ viewport: { width: 393, height: 852 }, hasTouch: true, serviceWorkers: 'block' });

async function lab(page, { cloud = [], user = {} } = {}) {
  const local = test.info().project.use.baseURL || `http://127.0.0.1:${process.env.PORT || 4173}`;
  const u = { id: ME, email: 'new@example.test', aud: 'authenticated', role: 'authenticated', created_at: new Date().toISOString(), user_metadata: {}, identities: [{ id: 'x' }], ...user };
  const calls = { token: 0 };
  await page.context().routeWebSocket('**/*', s => s.close());
  await page.context().route('**/*', async r => {
    const url = new URL(r.request().url());
    if (url.origin === LAB) {
      const res = await fetch(local + url.pathname + url.search).catch(() => null);
      if (!res) return r.abort();
      return r.fulfill({ status: res.status, headers: Object.fromEntries(res.headers), body: Buffer.from(await res.arrayBuffer()) });
    }
    if (url.hostname.endsWith('supabase.co')) {
      const t = Math.floor(Date.now() / 1000);
      if (/\/auth\/v1\/token/.test(url.pathname)) { calls.token++; return r.fulfill({ json: { access_token: 'test.' + Buffer.from(JSON.stringify({ sub: ME, exp: t + 3600 })).toString('base64') + '.x', token_type: 'bearer', expires_in: 3600, expires_at: t + 3600, refresh_token: 'r', user: u } }); }
      if (/\/auth\/v1\/user/.test(url.pathname)) return r.fulfill({ json: u });
      if (/\/auth\/v1\/settings/.test(url.pathname)) return r.fulfill({ json: { external: {} } });
      if (/app_state/.test(url.pathname)) { await new Promise(z => setTimeout(z, 400)); return r.fulfill({ json: r.request().method() === 'GET' ? cloud : [] }); }
      const single = r.request().headers().accept?.includes('object+json');
      return r.fulfill({ json: single ? null : [], headers: { 'content-range': '0-0/0' } });
    }
    if (url.hostname.includes('apple.com') || url.pathname.startsWith('/api/')) return r.fulfill({ json: {} });
    if (url.origin !== local) return r.abort();
    return r.continue();
  });
  await page.addInitScript(() => { window.__vinallTest = true; window.__vinallGate = true; window.__onbNoFx = true; });
  return calls;
}
async function sample(page) {
  await page.evaluate(() => {
    window.__fr = []; const t0 = performance.now();
    const op = el => { if (!el) return 0; const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden') return 0; let o = 1; for (let n = el; n && n.nodeType === 1; n = n.parentElement) o *= +getComputedStyle(n).opacity; return o; };
    (function f() { window.__fr.push({ t: performance.now() - t0, auth: op(document.getElementById('auth-modal')), onb: op(document.getElementById('onb2')), gate: document.documentElement.classList.contains('vx-gate') });
      if (performance.now() - t0 < 4500) requestAnimationFrame(f); })();
  });
}
async function emailLogin(page) {
  await page.locator('#auth-email-open').click();
  await expect(page.locator('#auth-view-main')).toBeVisible();
  await page.fill('#auth-email', 'new@example.test'); await page.fill('#auth-pass', 'password123');
}

for (const gate of [true, false]) {
  test(`new account (${gate ? 'cold-start gate' : 'after a logout'}): the screen dissolves onto the tutorial, never Home, and stays gone`, async ({ page }) => {
    await lab(page);
    await page.goto(LAB + '/');
    await emailLogin(page);
    if (!gate) await page.evaluate(() => document.documentElement.classList.remove('vx-gate'));   // requireAuth()'s state
    await sample(page);
    await page.locator('#auth-submit').click();
    await page.waitForTimeout(4700);
    const fr = await page.evaluate(() => window.__fr);
    const fading = fr.filter(f => f.auth < 0.999);
    expect(fading.length).toBeGreaterThan(0);
    for (const f of fading) expect(f.onb, `frame at ${Math.round(f.t)} ms: auth ${f.auth.toFixed(2)}, tutorial ${f.onb.toFixed(2)}`).toBeGreaterThan(0.999);
    expect(fr.at(-1).auth).toBe(0);              // and it does not come back
    expect(fr.at(-1).gate).toBe(false);
    await expect(page.locator('#onb2.open')).toBeVisible();
    await expect(page.locator('#onb2-name')).toBeVisible();
  });
}

test('returning account: the screen dissolves onto the app, no tutorial', async ({ page }) => {
  await lab(page, { cloud: [{ key: 'crate_onboard_v1', value: { v: 3, f: 2, done: true, step: 6, at: 1 }, updated_at: new Date().toISOString() }] });
  await page.goto(LAB + '/');
  await emailLogin(page);
  await page.locator('#auth-submit').click();
  await expect(page.locator('#auth-modal')).toBeHidden({ timeout: 6000 });
  await page.waitForTimeout(800);
  await expect(page.locator('#auth-modal')).toBeHidden();
  await expect(page.locator('html')).not.toHaveClass(/vx-gate/);
  await expect(page.locator('#onb2.open')).toHaveCount(0);
  await expect(page.locator('body > .wrap')).toBeVisible();
});

test('a session that arrives with nobody handing it off (lost native callback) still leaves the sign-in screen', async ({ page }) => {
  await lab(page, { cloud: [{ key: 'crate_onboard_v1', value: { v: 3, f: 2, done: true, step: 6, at: 1 }, updated_at: new Date().toISOString() }] });
  await page.goto(LAB + '/');
  await expect(page.locator('#auth-modal.open')).toBeVisible();
  await page.waitForTimeout(600);
  // the provider finished and stored a session, but the promise that would have handed it off never resolved
  await page.evaluate(() => Cloud.client().auth.signInWithPassword({ email: 'new@example.test', password: 'password123' }));
  await expect(page.locator('#auth-modal')).toBeHidden({ timeout: 8000 });
  await expect(page.locator('html')).not.toHaveClass(/vx-gate/);
  expect(await page.evaluate(() => !!Cloud.getUser())).toBe(true);
});

test('a duplicate callback joins the hand-off already running (one onAuthed, screen closes once)', async ({ page }) => {
  await lab(page, { cloud: [{ key: 'crate_onboard_v1', value: { v: 3, f: 2, done: true, step: 6, at: 1 }, updated_at: new Date().toISOString() }] });
  await page.goto(LAB + '/');
  await emailLogin(page);
  await page.evaluate(() => { window.__authed = 0; addEventListener('vinall-viewer-change', () => window.__authed++); });
  await page.locator('#auth-submit').click();
  await page.evaluate(async () => { const r = await Cloud.client().auth.getSession(); if (r.data.session && window.__vxAuthCallback) await window.__vxAuthCallback('xyz.wildcrate.vinall.lab://auth#error=used'); });
  await expect(page.locator('#auth-modal')).toBeHidden({ timeout: 6000 });
  expect(await page.evaluate(() => window.__authed)).toBe(1);
});
