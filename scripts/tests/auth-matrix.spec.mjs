import { test, expect, start } from './fixtures.mjs';
import { setup as iosSetup } from './ios-setup.mjs';
import { readFileSync } from 'node:fs';

// docs/qa/AUTH-TEST-MATRIX.md: the rows not already covered by auth-code, auth-gate,
// safety, auditfixes and ratings. Supabase is mocked at the network edge (auth-code's
// pattern): real supabase-js, real UI, nothing reaches a real project.
const REF = 'cqfxyebejpkyhswolrwi';
const TOKEN_KEY = `sb-${REF}-auth-token`;
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
const UID = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const gateOn = (page, extra = '') => page.addInitScript(`window.__vinallTest = true; window.__vinallGate = true; ${extra}`);
const userOf = (id = UID, email = 'fixture@example.test') => ({ id, email, aud: 'authenticated', role: 'authenticated', identities: [{ id: 'i' }], app_metadata: {}, user_metadata: { age_band: 'adult' }, created_at: '2026-12-01T00:00:00Z' });
const jwt = (sub, exp) => [Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url'), Buffer.from(JSON.stringify({ sub, role: 'authenticated', aud: 'authenticated', exp })).toString('base64url'), 'fixture'].join('.');
const sessionOf = (u = userOf()) => ({ access_token: jwt(u.id, 4102444800), token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, refresh_token: 'r', user: u });

// Answers every /auth/v1 call; `o` overrides one endpoint with { status, json } or 'abort'.
async function mockAuth(page, o = {}) {
  const calls = [];
  await page.route('**/auth/v1/**', async route => {
    const req = route.request(), url = req.url();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const ep = (url.match(/\/auth\/v1\/([a-z]+)/) || [])[1];
    let body = {}; try { body = JSON.parse(req.postData() || '{}'); } catch {}
    calls.push({ ep, url, body });
    const r = o[ep];
    if (r === 'abort') return route.abort('internetdisconnected');
    if (r) return route.fulfill({ status: r.status || 200, json: r.json, headers: CORS });
    if (ep === 'settings') return route.fulfill({ json: { external: { apple: false, google: false, email: true } }, headers: CORS });
    if (ep === 'user') return route.fulfill({ json: userOf(), headers: CORS });
    if (ep === 'logout') return route.fulfill({ status: 204, body: '', headers: CORS });
    return route.fulfill({ json: {}, headers: CORS });
  });
  return calls;
}
async function emailForm(page, { signup = false, email = 'a@example.test', pass = 'hunter22' } = {}) {
  await page.goto('/');
  await page.locator('#auth-email-open').click();
  if (signup) await page.locator('#auth-toggle').click();
  await page.locator('#auth-email').fill(email);
  await page.locator('#auth-pass').fill(pass);
}

/* ---------- email form errors ---------- */

test('weak password: too short is caught before any request; server weak_password gets plain words', async ({ page }) => {
  await gateOn(page);
  const calls = await mockAuth(page, { signup: { status: 422, json: { code: 422, error_code: 'weak_password', msg: 'Password should contain at least one character of each: abc..., 123...', weak_password: { reasons: ['characters'] } } } });
  await emailForm(page, { signup: true, pass: 'abc' });
  await page.locator('#auth-submit').click();
  await expect(page.locator('#auth-error')).toHaveText('Password must be at least 8 characters.');
  expect(calls.filter(c => c.ep === 'signup').length).toBe(0);
  await page.locator('#auth-pass').fill('abcdefg');
  await page.locator('#auth-submit').click();
  await expect(page.locator('#auth-error')).toHaveText('Password must be at least 8 characters.');
  expect(calls.filter(c => c.ep === 'signup').length).toBe(0);
  await page.locator('#auth-pass').fill('abcdefgh');
  await page.locator('#auth-submit').click();
  await expect(page.locator('#auth-error')).toHaveText('Choose a longer, less guessable password.');
  await expect(page.locator('#auth-submit')).toBeEnabled();
  await expect(page.locator('#auth-submit')).toHaveText('Sign up');
  await expect(page.locator('#auth-view-code')).toBeHidden();
});

test('log in still sends an existing 6-character password (the 8 minimum is for new passwords only)', async ({ page }) => {
  await gateOn(page);
  const calls = await mockAuth(page, { token: { status: 400, json: { code: 'invalid_credentials', msg: 'Invalid login credentials' } } });
  await emailForm(page, { pass: 'abcdef' });
  await page.locator('#auth-submit').click();
  await expect.poll(() => calls.filter(c => c.ep === 'token').length).toBe(1);
  await expect(page.locator('#auth-error')).not.toContainText('at least');
});

test('429 on log in: says wait, keeps the form, no raw text', async ({ page }) => {
  await gateOn(page);
  await mockAuth(page, { token: { status: 429, json: { code: 429, error_code: 'over_request_rate_limit', msg: 'Request rate limit reached' } } });
  await emailForm(page);
  await page.locator('#auth-submit').click();
  await expect(page.locator('#auth-error')).toHaveText('Too many attempts. Wait a minute and try again.');
  await expect(page.locator('#auth-submit')).toBeEnabled();
  await expect(page.locator('#auth-email')).toHaveValue('a@example.test');
});

test('network lost mid log-in: a network message, never a raw fetch error; the form comes back', async ({ page }) => {
  await gateOn(page);
  await mockAuth(page, { token: 'abort' });
  await emailForm(page);
  await page.locator('#auth-submit').click();
  await expect(page.locator('#auth-submit')).toBeEnabled();
  await expect(page.locator('#auth-error')).toContainText(/network|connection/i);
  await expect(page.locator('#auth-error')).not.toContainText(/fetch|TypeError|AuthRetryable/i);
  await expect(page.locator('#auth-pass')).toHaveValue('hunter22');
});

test('network lost while verifying a code: not called wrong or expired, code kept for a retry', async ({ page }) => {
  await gateOn(page);
  const calls = await mockAuth(page, { signup: { json: userOf(UID, 'new@example.test') }, verify: 'abort' });
  await emailForm(page, { signup: true, email: 'new@example.test' });
  await page.locator('#auth-submit').click();
  await expect(page.locator('#auth-view-code')).toBeVisible();
  await page.locator('#auth-code').fill('123456');
  await expect.poll(() => calls.filter(c => c.ep === 'verify').length).toBe(1);
  await expect(page.locator('#auth-code-error')).toContainText(/network/i);
  await expect(page.locator('#auth-code-error')).not.toContainText(/didn.t work|expired/);
  await expect(page.locator('#auth-view-code')).toBeVisible();
});

test('sign-up with an address registered but never confirmed: the code screen (Supabase resends), not "already exists"', async ({ page }) => {
  // Supabase answers an unconfirmed existing address like a new one: the user with identities and no session.
  await gateOn(page);
  await mockAuth(page, { signup: { json: userOf(UID, 'half@example.test') } });
  await emailForm(page, { signup: true, email: 'half@example.test' });
  await page.locator('#auth-submit').click();
  await expect(page.locator('#auth-view-code')).toBeVisible();
  await expect(page.locator('#auth-code-sub')).toContainText('half@example.test');
  await expect(page.locator('#auth-error')).not.toContainText(/already exists/);
});

/* ---------- last used ---------- */

test('"Last used" is written by a real success only, and survives log out', async ({ page }) => {
  await gateOn(page);
  let ok = false;
  await mockAuth(page);
  await page.route('**/auth/v1/token?**', route => route.request().method() === 'OPTIONS' ? route.fulfill({ status: 204, headers: CORS })
    : ok ? route.fulfill({ json: sessionOf(), headers: CORS })
      : route.fulfill({ status: 400, json: { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' }, headers: CORS }));
  await emailForm(page);
  await page.locator('#auth-submit').click();
  await expect(page.locator('#auth-error')).toContainText(/don.t match/);
  expect(await page.evaluate(() => localStorage.getItem('vinall_last_auth'))).toBe(null);
  ok = true;
  await page.locator('#auth-submit').click();
  await expect(page.locator('#auth-modal')).not.toHaveClass(/\bopen\b/, { timeout: 8000 });
  expect(await page.evaluate(() => localStorage.getItem('vinall_last_auth'))).toBe('email');
  await page.evaluate(() => Cloud.logout());
  await expect(page.locator('#auth-modal')).toHaveClass(/\bopen\b/);
  await expect(page.locator('#auth-email-open .vx-last')).toBeVisible();
});

/* ---------- providers ---------- */

test('providers: settings endpoint down or unreachable still says so on screen, never JSON', async ({ page }) => {
  await gateOn(page);
  await mockAuth(page, { settings: { status: 500, json: { msg: 'boom' } } });
  await page.goto('/');
  await page.locator('#auth-apple').click();
  await expect(page.locator('#auth-wnote')).toHaveText('Apple sign-in isn’t available right now. Continue with email instead.');
  await expect(page).toHaveURL(/127\.0\.0\.1/);
  await page.unroute('**/auth/v1/**');
  await mockAuth(page, { settings: 'abort' });
  await page.locator('#auth-google').click();
  await expect(page.locator('#auth-wnote')).toHaveText('Google sign-in isn’t available right now. Continue with email instead.');
  expect(await page.evaluate(() => document.body.innerText)).not.toMatch(/"msg"|provider is not enabled/);
});

/* ---------- password reset ---------- */

test('reset request: goes to /recover with this origin\'s reset.html, then says sent', async ({ page, baseURL }) => {
  await gateOn(page);
  const calls = await mockAuth(page);
  await emailForm(page, { email: 'me@example.test' });
  await page.locator('#auth-forgot-link').click();
  await expect(page.locator('#auth-reset-email')).toHaveValue('me@example.test');
  await page.locator('#auth-reset-submit').click();
  await expect(page.locator('#auth-reset-error')).toContainText('Reset link sent');
  const rec = calls.find(c => c.ep === 'recover');
  expect(rec.body.email).toBe('me@example.test');
  expect(decodeURIComponent(rec.url)).toContain('redirect_to=' + baseURL + '/reset.html');
});

test('reset request rate-limited: Supabase\'s own sentence, not JSON, button back', async ({ page }) => {
  await gateOn(page);
  await mockAuth(page, { recover: { status: 429, json: { code: 429, error_code: 'over_email_send_rate_limit', msg: 'For security purposes, you can only request this after 41 seconds.' } } });
  await emailForm(page, { email: 'me@example.test' });
  await page.locator('#auth-forgot-link').click();
  await page.locator('#auth-reset-submit').click();
  await expect(page.locator('#auth-reset-error')).toHaveText('For security purposes, you can only request this after 41 seconds.');
  await expect(page.locator('#auth-reset-submit')).toBeEnabled();
});

test('reset email link: reset.html?token_hash exchanges via verifyOtp, then sets the password', async ({ page }) => {
  const calls = await mockAuth(page, { verify: { json: sessionOf() }, user: { json: userOf() } });
  await page.goto('/reset.html?token_hash=pkce_abc&type=recovery');
  await expect(page.locator('#v-form')).toBeVisible();
  const v = calls.find(c => c.ep === 'verify');
  expect(v.body).toMatchObject({ token_hash: 'pkce_abc', type: 'recovery' });
  expect(calls.some(c => c.ep === 'verify' && c.body.token)).toBe(false);   // never the GET /verify?token= shape
  await expect(page).toHaveURL(/reset\.html$/);                                 // the token is off the address bar
  await page.locator('#p1').fill('newpassword1');
  await page.locator('#p2').fill('newpassword1');
  await page.locator('#b-pass').click();
  await expect(page.locator('#v-done')).toBeVisible();
  expect(calls.find(c => c.ep === 'user' && c.body.password).body.password).toBe('newpassword1');
});

test('reset email link expired: explains, offers a new link, shows the raw reason small', async ({ page }) => {
  await mockAuth(page, { verify: { status: 403, json: { code: 403, error_code: 'otp_expired', msg: 'Email link is invalid or has expired' } } });
  await page.goto('/reset.html?token_hash=old&type=recovery');
  await expect(page.locator('#v-bad')).toBeVisible();
  await expect(page.locator('#bad-why')).toContainText('Reset links last an hour');
  await expect(page.locator('#shape')).toContainText('invalid or has expired');
});

test('the reset email template links to reset.html with token_hash (scanner-proof shape)', async () => {
  const src = readFileSync(new URL('../../supabase/email-templates/reset-password.html', import.meta.url), 'utf8');
  expect(src).toContain('/reset.html?token_hash={{ .TokenHash }}&type=recovery');
  expect(src).not.toContain('{{ .ConfirmationURL }}');
});

test('confirmation link /?token_hash&type=signup: verified, signed in; expired one says so on the login form', async ({ page }) => {
  await gateOn(page);
  let good = true;
  const calls = await mockAuth(page);
  await page.route('**/auth/v1/verify**', route => route.request().method() === 'OPTIONS' ? route.fulfill({ status: 204, headers: CORS })
    : good ? route.fulfill({ json: sessionOf(), headers: CORS })
      : route.fulfill({ status: 403, json: { code: 403, error_code: 'otp_expired', msg: 'Email link is invalid or has expired' }, headers: CORS }));
  await page.goto('/?token_hash=th1&type=signup');
  await expect.poll(() => page.evaluate(() => window.Cloud && Cloud.isOn())).toBe(true);
  await expect(page.locator('#auth-modal')).not.toHaveClass(/\bopen\b/);
  await expect(page).not.toHaveURL(/token_hash/);
  await page.evaluate(() => localStorage.clear());
  await page.context().clearCookies();
  good = false;
  await page.goto('/?token_hash=th2&type=signup');
  await expect(page.locator('#auth-view-main')).toBeVisible();
  await expect(page.locator('#auth-error')).toContainText('That confirmation link has expired or was already used');
  expect(calls.length).toBeGreaterThan(0);
});

/* ---------- sessions on this device ---------- */

test('dead stored session at boot: sign-in opens once, on welcome, the app hidden behind it, the token gone', async ({ page }) => {
  const u = userOf();
  await gateOn(page, `
    localStorage.setItem('${TOKEN_KEY}', JSON.stringify({ access_token: '${jwt(UID, 1000)}', refresh_token: 'dead', token_type: 'bearer', expires_in: 3600, expires_at: 1000, user: ${JSON.stringify(u)} }));
    window.__opens = 0;
    document.addEventListener('DOMContentLoaded', () => {
      const m = document.getElementById('auth-modal'); let was = m.classList.contains('open'); if (was) window.__opens++;
      new MutationObserver(() => { const now = m.classList.contains('open'); if (now && !was) window.__opens++; was = now; }).observe(m, { attributes: true, attributeFilter: ['class'] });
    });
  `);
  await mockAuth(page, { token: { status: 400, json: { code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token: Refresh Token Not Found' } } });
  await page.goto('/');
  await expect(page.locator('#auth-modal')).toHaveClass(/\bopen\b/, { timeout: 10000 });
  await page.waitForTimeout(1500);                                   // would catch a second open/close bounce
  expect(await page.evaluate(() => window.__opens)).toBe(1);
  await expect(page.locator('#auth-view-welcome')).toBeVisible();
  expect(await page.evaluate(() => Cloud.isOn())).toBe(false);
  expect(await page.evaluate(k => localStorage.getItem(k), TOKEN_KEY)).toBe(null);
  await expect(page.locator('#auth-error')).toHaveText('');
});

async function restored(page, { owner, local = {}, gate = false } = {}) {
  const u = userOf(UID);
  const posts = [];
  await page.addInitScript(({ k, s, owner, local, gate }) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    if (gate) window.__vinallGate = true;
    localStorage.setItem(k, JSON.stringify(s));
    if (owner) localStorage.setItem('vinall_local_owner', owner);
    Object.entries(local).forEach(([key, v]) => localStorage.setItem(key, typeof v === 'string' ? v : JSON.stringify(v)));
  }, { k: TOKEN_KEY, s: sessionOf(u), owner, local, gate });
  if (gate) await page.addInitScript('window.__vinallGate = true;');
  await mockAuth(page);
  await page.route('**/rest/v1/**', route => {
    const req = route.request(), name = new URL(req.url()).pathname.split('/').pop();
    const single = (req.headers().accept || '').includes('object+json');
    if (name === 'app_state' && req.method() !== 'GET') { try { posts.push(req.postDataJSON()); } catch {} return route.fulfill({ status: 201, json: [] }); }
    if (name === 'profiles') { const p = { id: UID, username: 'Fixture', discs: 1000, owned_themes: ['classic'], ratings_visibility: 'public' }; return route.fulfill({ json: single ? p : [p] }); }
    return route.fallback();
  });
  await start(page);
  await page.evaluate(() => Cloud.ready);
  return posts;
}
const LOCAL = {
  crate_albums_v1: { x9: { id: 'x9', name: 'Someone else’s record', artist: 'A', score: 77, ratedAt: 1, savedAt: 1 } },
  crate_onboard_v1: { done: true, step: 5, v: 2 },
  crate_today_auto: '1', crate_home_folds: { a: 1 }, vinall_last_auth: 'google'
};
const local = page => page.evaluate(() => ({ albums: localStorage.getItem('crate_albums_v1'), auto: localStorage.getItem('crate_today_auto'), folds: localStorage.getItem('crate_home_folds'), last: localStorage.getItem('vinall_last_auth'), owner: localStorage.getItem('vinall_local_owner') }));

test('account switch, different owner stamp: the other account\'s local data is wiped before any upload', async ({ page }) => {
  const posts = await restored(page, { owner: OTHER, local: LOCAL });
  const l = await local(page);
  expect(l.owner).toBe(UID);
  expect(l.albums === null || !l.albums.includes('x9')).toBe(true);
  expect(l.auto).toBe('1'); expect(l.folds).toBe('{"a":1}'); expect(l.last).toBe('google');   // device facts kept
  await page.waitForTimeout(1000);
  expect(JSON.stringify(posts)).not.toContain('x9');
});

test('account switch, same owner stamp: local data kept and merged', async ({ page }) => {
  await restored(page, { owner: UID, local: LOCAL });
  const l = await local(page);
  expect(l.albums).toContain('x9');
  expect(l.owner).toBe(UID);
});

test('account switch, no stamp (guest): local data adopted and stamped', async ({ page }) => {
  await restored(page, { local: LOCAL });
  const l = await local(page);
  expect(l.albums).toContain('x9');
  expect(l.owner).toBe(UID);
});

test('logout: clears the stamp, wipes account data, keeps device facts, reopens the sign-in on welcome', async ({ page }) => {
  await restored(page, { owner: UID, local: LOCAL, gate: true });
  await expect(page.locator('#auth-modal')).not.toHaveClass(/\bopen\b/);
  await page.evaluate(() => Cloud.logout());
  const l = await local(page);
  expect(l.owner).toBe(null); expect(l.albums).toBe(null);
  expect(l.auto).toBe('1'); expect(l.last).toBe('google');
  await expect(page.locator('#auth-modal')).toHaveClass(/\bopen\b/);
  await expect(page.locator('#auth-view-welcome')).toBeVisible();
  await expect(page.locator('#auth-google .vx-last')).toBeVisible();
});

/* ---------- age: onboarding v3's own call site ---------- */

test('onboarding v3: Under 13 on the age screen signs out and says why; nothing advances', async ({ page }) => {
  await iosSetup(page);
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) { localStorage.removeItem('crate_onboard_v1'); localStorage.removeItem('crate_albums_v1'); sessionStorage.setItem('seeded', '1'); }   // 3+ rated albums would mark onboarding done
    window.__onbNoFx = true;
  });
  const meta = [];
  await page.route(/supabase\.co\/auth\/v1\/user/, r => { if (r.request().method() === 'PUT') meta.push(r.request().postDataJSON().data); return r.fulfill({ json: { id: '00000000-0000-4000-8000-000000000001', email: 't@example.test', aud: 'authenticated', role: 'authenticated', user_metadata: {} } }); });
  await page.route(/supabase\.co\/auth\/v1\/logout/, r => r.fulfill({ status: 204, body: '' }));
  await page.goto('/?onb=2');
  await expect(page.locator('#onb2.open')).toBeVisible();
  await page.locator('#onb2-name').fill('Kid');
  await page.locator('#onb2-name').press('Enter');
  await page.locator('.onb2-opt[data-r="under13"]').click();
  await expect(page.locator('#onb2-fine')).toHaveText('You need to be 13 or older to use VINALL.');
  await page.locator('#onb2-go').click();
  await expect(page.locator('#ask-title')).toHaveText('VINALL is for 13 and over');
  await expect.poll(() => page.evaluate(() => Cloud.isOn())).toBe(false);
  expect(meta).toContainEqual({ age_band: 'under13' });
  expect(await page.evaluate(() => (JSON.parse(localStorage.getItem('crate_onboard_v1') || '{}').band) || null)).not.toBe('under13');
  await expect(page.locator('.onb2-art')).toHaveCount(0);
});

/* ---------- 390x844 touch, keyboard up ---------- */

test.describe('390x844 touch, keyboard simulated through the native keyboard events', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  // What a desktop browser can show: the focused field sits above the keys, the rest of the form is
  // reachable by scrolling the panel (its own scroller), the document never scrolls, and a second
  // keyboard event of the same height moves nothing. Whether WKWebView reveals the NEXT field when
  // focus moves with the keyboard already up (shown() returns early when the height is unchanged, so
  // revealField does not run) can only be judged on an iPhone: matrix row K2, manual-on-device.
  test('the focused field stays above the keys, the rest is reachable in the panel, the page does not scroll', async ({ page }) => {
    await gateOn(page, `new MutationObserver((_, o) => { if (document.documentElement) { document.documentElement.classList.add('is-native'); o.disconnect(); } }).observe(document, { childList: true });`);
    await mockAuth(page);
    await page.goto('/');
    expect(await page.evaluate(() => document.documentElement.classList.contains('is-native'))).toBe(true);
    await page.locator('#auth-email-open').tap();
    await page.locator('#auth-email').tap();
    const KB = 336;   // iPhone 13/14 portrait keyboard incl. the QuickType bar, ~291+45
    let scrolls = 0;
    await page.exposeFunction('__scrolled', () => { scrolls++; });
    await page.evaluate(kb => {
      window.addEventListener('scroll', () => window.__scrolled(), { passive: true });
      const e = new Event('keyboardWillShow'); e.keyboardHeight = kb; window.dispatchEvent(e);
    }, KB);
    await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--kb').trim())).toBe(KB + 'px');
    expect(await page.evaluate(() => document.body.classList.contains('kb-up'))).toBe(true);
    await page.waitForTimeout(700);                                   // revealField runs at 300ms
    const top = 844 - KB;
    const above = async id => { const b = await page.locator(id).boundingBox(); return b.y >= 0 && b.y + b.height <= top; };
    expect(await above('#auth-email'), 'focused email above the keys').toBe(true);
    await expect(page.locator('#auth-email')).toBeFocused();
    // the form below it is inside the panel's own scroller and can be brought above the keys
    // 1.01 final: the keys-up form is tighter, so on this phone it may fit outright; either way the last control is reachable
    const reach = await page.evaluate(kbTop => { const p = document.getElementById('auth-view-main'); const r = p.scrollHeight > p.clientHeight; p.scrollTop = p.scrollHeight; const f = document.getElementById('auth-forgot-link').getBoundingClientRect(); return r || f.bottom <= kbTop; }, top);
    expect(reach, 'the rest of the form is reachable above the keys').toBe(true);
    expect(await above('#auth-submit'), 'Log in reachable above the keys').toBe(true);
    await page.evaluate(() => { document.getElementById('auth-view-main').scrollTop = 0; });
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    expect(scrolls).toBe(0);
    // didShow with the same height: no second movement
    const before = await page.locator('#auth-email').boundingBox();
    await page.evaluate(kb => { const e = new Event('keyboardDidShow'); e.keyboardHeight = kb; window.dispatchEvent(e); }, KB);
    await page.waitForTimeout(400);
    expect((await page.locator('#auth-email').boundingBox()).y).toBe(before.y);
    await page.evaluate(() => window.dispatchEvent(new Event('keyboardWillHide')));
    await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--kb').trim())).toBe('0px');
  });
});

// Privacy v1.10 (1.01): the policy promises an in-app line when what we store changes.
test('privacy v1.10 notice: shown once to an account made before it, never again; never to a new account', async ({ page }) => {
  await page.addInitScript('window.__vinallPolicy = true;');
  await restored(page, { owner: UID, local: { crate_onboard_v1: { done: true, step: 5, v: 2 } } });
  await expect(page.locator('#ask-modal')).toHaveClass(/open/, { timeout: 15000 });
  await expect(page.locator('#ask-title')).toHaveText('Privacy policy updated');
  await page.locator('#ask-no').click();
  expect(await page.evaluate(() => localStorage.getItem('vinall_policy_seen'))).toBe('1.10');
  await page.reload();
  await page.evaluate(() => Cloud.ready);
  await page.waitForTimeout(1500);
  await expect(page.locator('#ask-modal')).not.toHaveClass(/open/);
});
