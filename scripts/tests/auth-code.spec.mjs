import { test, expect } from './fixtures.mjs';

// Email-code verification. Supabase is mocked at the network edge: real client, real UI, no real mail.
// Simulated typing/paste only: native iOS "From Mail" AutoFill is NOT exercised here (needs a physical iPhone).
const gateOn = page => page.addInitScript('window.__vinallTest = true; window.__vinallGate = true;');
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
const user = { id: 'u-1', email: 'new@example.com', aud: 'authenticated', role: 'authenticated', identities: [{ id: 'i' }], user_metadata: {}, app_metadata: {}, created_at: '2026-12-04T00:00:00Z' };
const session = { access_token: 'a.b.c', token_type: 'bearer', expires_in: 3600, expires_at: 9999999999, refresh_token: 'r', user };

async function mock(page, o = {}) {
  const calls = { verify: 0, resend: 0, signup: 0, bodies: [] };
  await page.route('**/auth/v1/**', async route => {
    const req = route.request(), url = req.url();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const body = (() => { try { return JSON.parse(req.postData() || '{}'); } catch { return {}; } })();
    const json = (j, status = 200) => route.fulfill({ status, json: j, headers: CORS });
    if (/\/settings/.test(url)) return json({ external: { apple: true, google: true, email: true }, mailer_autoconfirm: false });
    if (/\/signup/.test(url) && o.signup500) { calls.signup++; return json({ code: 500, error_code: 'unexpected_failure', msg: 'Error sending confirmation email' }, 500); }
    if (/\/signup/.test(url)) { calls.signup++; calls.bodies.push(body); return json(o.signup || { ...user, identities: [{ id: 'i' }] }); }
    if (/\/verify/.test(url)) {
      calls.verify++; calls.bodies.push({ ...body, token: '[redacted]' });
      if (o.verifyDelay) await new Promise(r => setTimeout(r, o.verifyDelay));
      const bad = o.verify ? !o.verify(body.token, calls.verify) : false;
      return bad ? json({ code: 403, error_code: 'otp_expired', msg: 'Token has expired or is invalid' }, 403) : json(session);
    }
    if (/\/resend/.test(url)) { calls.resend++; return o.resend429 ? json({ code: 429, error_code: 'over_email_send_rate_limit', msg: 'rate' }, 429) : json({ message_id: 'm' }); }
    if (/\/token\?grant_type=password/.test(url)) return json(o.login || session, o.loginStatus || 200);
    return json({});
  });
  return calls;
}
async function toCode(page, email = 'new@example.com') {
  await page.goto('/');
  await page.locator('#auth-email-open').click();
  await page.locator('#auth-toggle').click();            // Create an account
  await page.locator('#auth-email').fill(email);
  await page.locator('#auth-pass').fill('hunter22');
  await page.locator('#auth-submit').click();
  await expect(page.locator('#auth-view-code')).toBeVisible();
}

test('signup with confirmation on: code screen, input is a real one-time-code field', async ({ page }) => {
  await gateOn(page); await mock(page);
  await toCode(page);
  const inp = page.locator('#auth-code');
  await expect(inp).toHaveAttribute('autocomplete', 'one-time-code');
  await expect(inp).toHaveAttribute('inputmode', 'numeric');
  await expect(page.locator('#auth-code-sub')).toContainText('new@example.com');
  await expect(page.locator('#auth-code-resend')).toBeDisabled();
  await expect(page.locator('#auth-code-resend')).toContainText(/Resend code in \d+s/);
});

test('typing six digits submits once and signs in', async ({ page }) => {
  await gateOn(page); const c = await mock(page, { verifyDelay: 300 });
  await toCode(page);
  await page.locator('#auth-code').pressSequentially('123456', { delay: 20 });
  await page.keyboard.type('7');                           // a stray extra digit while verifying
  await expect(page.locator('#auth-modal')).not.toHaveClass(/open/, { timeout: 5000 });
  expect(c.verify).toBe(1);
  expect(c.signup).toBe(1);
  expect(c.bodies.find(b => b.token === '[redacted]' && b.type === 'email')).toBeTruthy();   // verifyOtp type per Supabase JS reference
});

test('paste with spaces submits; AutoFill-style single input event submits', async ({ page }) => {
  await gateOn(page); const c = await mock(page);
  await toCode(page);
  await page.locator('#auth-code').evaluate(el => { el.value = '123 456'; el.dispatchEvent(new Event('input', { bubbles: true })); });
  await expect(page.locator('#auth-modal')).not.toHaveClass(/open/, { timeout: 5000 });
  expect(c.verify).toBe(1);
});

test('wrong code: honest error, cleared, focus kept, can retry and succeed', async ({ page }) => {
  await gateOn(page); const c = await mock(page, { verify: (t, n) => n > 1 });
  await toCode(page);
  await page.locator('#auth-code').fill('000000');
  await expect(page.locator('#auth-code-error')).toContainText(/didn.t work/);
  await expect(page.locator('#auth-code')).toHaveValue('');
  await expect(page.locator('#auth-code')).toBeFocused();
  await expect(page.locator('#auth-view-code')).toBeVisible();
  await page.locator('#auth-code').fill('654321');
  await expect(page.locator('#auth-modal')).not.toHaveClass(/open/, { timeout: 5000 });
  expect(c.verify).toBe(2);
});

test('expired code reads the same recoverable way', async ({ page }) => {
  await gateOn(page); await mock(page, { verify: () => false });
  await toCode(page);
  await page.locator('#auth-code').fill('111111');
  await expect(page.locator('#auth-code-error')).toContainText(/expired/);
  await expect(page.locator('#auth-code-resend')).toBeDisabled();        // countdown still running
});

test('resend: countdown then one request; 429 is answered kindly', async ({ page }) => {
  await gateOn(page); const c = await mock(page, { resend429: true });
  await page.clock.install();
  await toCode(page);
  await page.clock.fastForward(61000);
  await expect(page.locator('#auth-code-resend')).toBeEnabled();
  await page.locator('#auth-code-resend').dblclick();                    // double tap = one request
  await expect(page.locator('#auth-code-error')).toContainText(/wait a moment/);
  expect(c.resend).toBe(1);
  await expect(page.locator('#auth-code-resend')).toBeDisabled();
});

test('wrong email? goes back to the form with the address kept', async ({ page }) => {
  await gateOn(page); await mock(page);
  await toCode(page, 'typo@exmaple.com');
  await page.locator('#auth-code-change').click();
  await expect(page.locator('#auth-view-main')).toBeVisible();
  await expect(page.locator('#auth-email')).toHaveValue('typo@exmaple.com');
  await expect(page.locator('#auth-title')).toHaveText('Create your account');
});

test('existing confirmed account still switches to log in (no code screen)', async ({ page }) => {
  await gateOn(page); await mock(page, { signup: { ...user, identities: [] } });
  await page.goto('/');
  await page.locator('#auth-email-open').click();
  await page.locator('#auth-toggle').click();
  await page.locator('#auth-email').fill('old@example.com');
  await page.locator('#auth-pass').fill('hunter22');
  await page.locator('#auth-submit').click();
  await expect(page.locator('#auth-error')).toContainText(/already exists/);
  await expect(page.locator('#auth-view-code')).toBeHidden();
});

test('confirmation OFF (session returned): straight in, no code screen', async ({ page }) => {
  await gateOn(page); await mock(page, { signup: session });
  await page.goto('/');
  await page.locator('#auth-email-open').click();
  await page.locator('#auth-toggle').click();
  await page.locator('#auth-email').fill('new@example.com');
  await page.locator('#auth-pass').fill('hunter22');
  await page.locator('#auth-submit').click();
  await expect(page.locator('#auth-modal')).not.toHaveClass(/open/, { timeout: 5000 });
});

test('login on an unconfirmed account sends a code and opens the code screen', async ({ page }) => {
  await gateOn(page);
  const c = await mock(page, { login: { code: 400, error_code: 'email_not_confirmed', msg: 'Email not confirmed' }, loginStatus: 400 });
  await page.goto('/');
  await page.locator('#auth-email-open').click();
  await page.locator('#auth-email').fill('half@example.com');
  await page.locator('#auth-pass').fill('hunter22');
  await page.locator('#auth-submit').click();
  await expect(page.locator('#auth-view-code')).toBeVisible();
  await expect.poll(() => c.resend).toBe(1);
});

test('mail server down (signup 500): plain wording, stays on the form, no code screen', async ({ page }) => {
  await gateOn(page); await mock(page, { signup500: true });
  await page.goto('/');
  await page.locator('#auth-email-open').click();
  await page.locator('#auth-toggle').click();
  await page.locator('#auth-email').fill('new@example.com');
  await page.locator('#auth-pass').fill('hunter22');
  await page.locator('#auth-submit').click();
  await expect(page.locator('#auth-error')).toContainText(/couldn.t send your code/);
  await expect(page.locator('#auth-error')).not.toContainText(/Error sending/);
  await expect(page.locator('#auth-view-code')).toBeHidden();
  await expect(page.locator('#auth-submit')).toBeEnabled();
});

test('login hitting a 500 does not claim a code was involved', async ({ page }) => {
  await gateOn(page); await mock(page, { login: { code: 500, error_code: 'unexpected_failure', msg: 'boom' }, loginStatus: 500 });
  await page.goto('/');
  await page.locator('#auth-email-open').click();
  await page.locator('#auth-email').fill('old@example.com');
  await page.locator('#auth-pass').fill('hunter22');
  await page.locator('#auth-submit').click();
  await expect(page.locator('#auth-error')).toContainText(/went wrong on our side/);
  await expect(page.locator('#auth-error')).not.toContainText(/code/);
});

test('the code is never written to the console', async ({ page }) => {
  await gateOn(page); await mock(page);
  const logs = []; page.on('console', m => logs.push(m.text()));
  await toCode(page);
  await page.locator('#auth-code').fill('482913');
  await expect(page.locator('#auth-modal')).not.toHaveClass(/open/, { timeout: 5000 });
  expect(logs.join('\n')).not.toContain('482913');
});
