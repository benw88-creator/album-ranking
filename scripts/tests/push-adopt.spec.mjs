// 1.0.2 final: somebody who already allowed VINALL in iOS but never touched the
// in-app switch is registered for push on launch (notify.js adopt()); an
// explicit no (stored switch off, 1.0.1 reminders off) or no iOS permission is
// left alone. The iOS bridge and Supabase are faked; nothing leaves the page.
import { test, expect } from './fixtures.mjs';

const ME = '77777777-7777-4777-8777-777777777777';
const TOKEN = 'ab'.repeat(32);

async function app(page, { perm = 'granted', prefs = null, legacy = null } = {}) {
  const now = Date.now();
  const user = { id: ME, email: 'pa@example.test', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: { age_band: 'adult' }, created_at: new Date(now).toISOString() };
  const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  const token = [b64({ alg: 'none', typ: 'JWT' }), b64({ sub: ME, role: 'authenticated', aud: 'authenticated', exp: Math.floor(now / 1000) + 3600 }), 'sig'].join('.');
  await page.addInitScript(({ user, token, perm, prefs, legacy, TOKEN }) => {
    localStorage.setItem('sb-obqwjntjlyuawmybkddm-auth-token', JSON.stringify({ access_token: token, refresh_token: 'r', token_type: 'bearer', expires_at: Math.floor(Date.now() / 1000) + 3600, expires_in: 3600, user }));
    localStorage.setItem('crate_onboard_v1', JSON.stringify({ done: true, step: 9, v: 3 }));
    localStorage.setItem('vinall_local_owner', user.id);
    if (prefs) localStorage.setItem('vx_notify_v1', JSON.stringify(prefs));
    if (legacy !== null) localStorage.setItem('crate_reminders_on', legacy);
    const calls = window.__native = [], ls = {};
    window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', platform: 'ios', Plugins: {},
      PluginHeaders: [{ name: 'PushNotifications' }, { name: 'LocalNotifications' }, { name: 'VinallNative' }, { name: 'App' }],
      addListener: (p, ev, fn) => { ls[p + ':' + ev] = fn; return { remove() {} }; },
      nativeCallback: () => {},
      nativePromise: (p, m) => {
        calls.push(p + '.' + m);
        if (m === 'checkPermissions') return Promise.resolve({ receive: perm, display: perm });
        if (p === 'PushNotifications' && m === 'register') { setTimeout(() => ls['PushNotifications:registration'] && ls['PushNotifications:registration']({ value: TOKEN }), 50); return Promise.resolve({}); }
        if (p === 'VinallNative' && m === 'pushEnv') return Promise.resolve({ env: 'sandbox', bundle: 'xyz.wildcrate.vinall.lab' });
        return Promise.resolve({});
      } };
  }, { user, token, perm, prefs, legacy, TOKEN });
  const seen = { upsert: [], register: [] };
  await page.route(/^https:\/\/(www\.)?vinall/, r => r.fulfill({ status: 503, json: {} }));
  await page.route('**/auth/v1/**', r => r.fulfill({ json: user }));
  await page.route('**/rest/v1/**', async r => {
    const u = new URL(r.request().url());
    if (u.pathname.endsWith('/rpc/push_device_register')) { seen.register.push(r.request().postDataJSON()); return r.fulfill({ status: 204, body: '' }); }
    if (u.pathname.endsWith('/notify_prefs') && r.request().method() === 'POST') { seen.upsert.push(r.request().postDataJSON()); return r.fulfill({ status: 201, json: [] }); }
    const single = /vnd\.pgrst\.object/.test(r.request().headers()['accept'] || '');
    return r.fulfill({ json: single ? null : [] });
  });
  await page.goto('/');
  await page.waitForFunction(() => window.Notify && window.Cloud && Cloud.getUser && Cloud.getUser());
  return seen;
}

test('iOS already allows VINALL, switch never touched: switch on, prefs saved, token registered', async ({ page }) => {
  const seen = await app(page);
  await expect.poll(() => seen.register.length, { timeout: 8000 }).toBe(1);
  expect(seen.register[0]).toMatchObject({ p_token: TOKEN, p_env: 'sandbox' });
  expect(seen.upsert.length).toBe(1);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('vx_notify_v1')).on)).toBe(true);
});

test('switched off in VINALL: never adopted, never registered', async ({ page }) => {
  const seen = await app(page, { prefs: { on: false, off: [], quiet: { on: true, from: 22, to: 8 } } });
  await page.waitForTimeout(3500);
  expect(seen.register.length).toBe(0);
  expect(await page.evaluate(() => window.__native.includes('PushNotifications.register'))).toBe(false);
});

test('1.0.1 reminders turned off: never adopted', async ({ page }) => {
  const seen = await app(page, { legacy: '0' });
  await page.waitForTimeout(3500);
  expect(seen.register.length).toBe(0);
  expect(await page.evaluate(() => localStorage.getItem('vx_notify_v1'))).toBeNull();
});

test('iOS has not been asked: nothing is adopted and no prompt is raised', async ({ page }) => {
  const seen = await app(page, { perm: 'prompt' });
  await page.waitForTimeout(3500);
  expect(seen.register.length).toBe(0);
  expect(await page.evaluate(() => [localStorage.getItem('vx_notify_v1'), window.__native.includes('PushNotifications.requestPermissions')])).toEqual([null, false]);
});
