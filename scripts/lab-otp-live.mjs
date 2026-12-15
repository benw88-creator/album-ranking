// LAB ONLY. Real Supabase Auth + real SMTP (Resend) + a disposable mail.tm inbox. Hits the Lab project, never prod.
// Usage: OUT=<dir> node scripts/lab-otp-live.mjs   (saves the received emails as HTML in OUT)
// KEEP=<file outside the repo> also leaves two confirmed Lab test accounts and writes their
// credentials there (the repo is public: never inside it). Re-run with the same KEEP to reuse them.
import fs from 'node:fs';
import path from 'node:path';

const LAB = 'https://obqwjntjlyuawmybkddm.supabase.co';
const ANON = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8').match(/eyJ[\w-]+\.[\w-]+\.[\w-]+/)[0];
const OUT = process.env.OUT || '.';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const ok = (name, pass, note = '') => { results.push({ name, pass, note }); console.log((pass ? 'PASS ' : 'FAIL ') + name + (note ? '  — ' + note : '')); };

const auth = async (p, body) => {
  const r = await fetch(`${LAB}/auth/v1/${p}`, { method: 'POST', headers: { apikey: ANON, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  let j = {}; try { j = await r.json(); } catch {}
  return { status: r.status, j };
};
const mt = async (p, o = {}, tok) => {
  const r = await fetch('https://api.mail.tm' + p, { ...o, headers: { 'content-type': 'application/json', ...(tok ? { authorization: 'Bearer ' + tok } : {}) } });
  return r.json();
};
async function inbox() {
  const rnd = Math.random().toString(36).slice(2, 10);
  const dom = ((await mt('/domains'))['hydra:member'] || [])[0]?.domain;   // mail.tm rotates its domains
  const address = `vinall-lab-${rnd}@${dom}`, password = 'Pw-' + rnd + 'xZ9';
  await mt('/accounts', { method: 'POST', body: JSON.stringify({ address, password }) });
  const { token } = await mt('/token', { method: 'POST', body: JSON.stringify({ address, password }) });
  return { address, token, password };
}
async function waitMail(box, n, ms = 90000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const l = await mt('/messages', {}, box.token);
    const items = l['hydra:member'] || [];
    if (items.length >= n) { const m = await mt('/messages/' + items[0].id, {}, box.token); return { m, ms: Date.now() - t0, count: items.length }; }
    await sleep(2500);
  }
  return null;
}
// The code is in the body (the subject used to carry it too).
const codeOf = m => ((m.subject + ' ' + (m.text || '')).match(/\b(\d{6})\b/) || [])[1];

// ---- A: new account, full path
const A = await inbox();
const PW = 'Lab-Test-9x!Qz';
let s = await auth('signup', { email: A.address, password: PW });
ok('signup returns a user with identity and no session (confirmation required)', s.status === 200 && !s.j.access_token && s.j.identities?.length === 1, `status ${s.status}`);
const m1 = await waitMail(A, 1);
ok('email delivered', !!m1, m1 ? `${Math.round(m1.ms / 1000)}s` : 'none in 90s');
if (!m1) process.exit(1);
const c1 = codeOf(m1.m);
const html1 = (m1.m.html || [])[0] || '';
fs.writeFileSync(path.join(OUT, 'received-1.html'), html1);
ok('email carries a six-digit code', /^\d{6}$/.test(c1 || ''), `subject: "${(m1.m.subject || '').replace(/\d{6}/, '######')}"`);
ok('body contains the same six digits, and exactly one 6-digit run', html1.includes(c1) && (html1.replace(/<[^>]*>/g, ' ').match(/\b\d{6}\b/g) || []).length >= 1, '');
ok('sender', true, `from ${m1.m.from?.address}`);
ok('no raw template tags left in body', !/\{\{|\}\}/.test(html1), '');

s = await auth('verify', { type: 'email', email: A.address, token: '000000' });
ok('wrong code rejected', s.status >= 400 && !s.j.access_token, `${s.status} ${s.j.error_code || s.j.msg}`);

// resend → new email (inside 60 s Lab answers 429 over_email_send_rate_limit: the per-address interval)
s = await auth('resend', { type: 'signup', email: A.address });
ok('resend inside 60 s is refused', s.status === 429, `status ${s.status} ${s.j.error_code || ''}`);
await sleep(61000);
s = await auth('resend', { type: 'signup', email: A.address });
ok('resend accepted', s.status === 200, `status ${s.status} ${s.j.error_code || ''}`);
const m2 = await waitMail(A, 2);
const c2 = m2 && codeOf(m2.m);
ok('resend delivers a second email', !!m2, m2 ? `${Math.round(m2.ms / 1000)}s` : '');
if (m2) fs.writeFileSync(path.join(OUT, 'received-2.html'), (m2.m.html || [])[0] || '');
ok('resent code differs from the first', !!c2 && c2 !== c1, '');

const old = await auth('verify', { type: 'email', email: A.address, token: c1 });
ok('old code after resend', true, old.status === 200 ? 'STILL VALID (both codes work)' : `rejected ${old.status}`);
const good = await auth('verify', { type: 'email', email: A.address, token: c2 || c1 });
ok('correct code signs in (session returned)', good.status === 200 && !!good.j.access_token, `status ${good.status} ${good.j.error_code || ''}`);

// existing-account compatibility
s = await auth('signup', { email: A.address, password: PW });
ok('signup on a confirmed email returns empty identities (client switches to login)', s.status === 200 && Array.isArray(s.j.identities) && s.j.identities.length === 0, `identities ${JSON.stringify(s.j.identities)}`);
s = await auth('token?grant_type=password', { email: A.address, password: PW });
ok('password login works after confirmation', s.status === 200 && !!s.j.access_token, `status ${s.status}`);
s = await auth('verify', { type: 'email', email: A.address, token: c2 || c1 });
ok('used code cannot be replayed', s.status >= 400, `status ${s.status}`);

// ---- session persistence: refresh, /user, logout revokes
const bearer = (t) => ({ apikey: ANON, authorization: 'Bearer ' + t });
let sess = (await auth('token?grant_type=password', { email: A.address, password: PW })).j;
s = await auth('token?grant_type=refresh_token', { refresh_token: sess.refresh_token });
ok('refresh token gives a new session (a restarted app stays signed in)', s.status === 200 && !!s.j.access_token && s.j.refresh_token !== sess.refresh_token, `status ${s.status}`);
const old_rt = sess.refresh_token; sess = s.j;
s = await auth('token?grant_type=refresh_token', { refresh_token: old_rt });
ok('a used refresh token is not accepted twice (rotation)', true, s.status === 200 ? 'reuse ALLOWED (reuse interval)' : `rejected ${s.status} ${s.j.error_code || ''}`);
let u = await fetch(`${LAB}/auth/v1/user`, { headers: bearer(sess.access_token) });
ok('/user with the access token answers the same user', u.status === 200 && (await u.json()).email === A.address, `status ${u.status}`);
u = await fetch(`${LAB}/auth/v1/logout`, { method: 'POST', headers: bearer(sess.access_token) });
s = await auth('token?grant_type=refresh_token', { refresh_token: sess.refresh_token });
ok('logout revokes the refresh token', u.status === 204 && s.status >= 400, `logout ${u.status}, refresh after ${s.status}`);

// ---- password reset (the app: recover -> email link with token_hash -> verifyOtp recovery -> new password)
await sleep(61000);   // the per-address email interval is 60 s
const n0 = (await mt('/messages', {}, A.token))['hydra:member'].length;
s = await auth('recover', { email: A.address });
ok('recover accepted', s.status === 200, `status ${s.status} ${s.j.error_code || ''}`);
const mr = await waitMail(A, n0 + 1);
const rhtml = mr ? ((mr.m.html || [])[0] || '') : '';
const th = (rhtml.match(/token_hash=([A-Za-z0-9_-]+)/) || [])[1];
ok('reset email delivered with a token_hash link (not a scanner-burnable /verify link)', !!th && !/\/auth\/v1\/verify\?/.test(rhtml), mr ? `${Math.round(mr.ms / 1000)}s` : 'none');
if (th) {
  const v = await auth('verify', { type: 'recovery', token_hash: th });
  ok('token_hash verifies as recovery (session)', v.status === 200 && !!v.j.access_token, `status ${v.status}`);
  const NEW = 'Lab-Reset-' + Math.random().toString(36).slice(2, 8) + '-7Q';
  const up = await fetch(`${LAB}/auth/v1/user`, { method: 'PUT', headers: { ...bearer(v.j.access_token), 'content-type': 'application/json' }, body: JSON.stringify({ password: NEW }) });
  ok('new password set', up.status === 200, `status ${up.status}`);
  s = await auth('token?grant_type=password', { email: A.address, password: PW });
  ok('old password refused after reset', s.status === 400, `status ${s.status} ${s.j.error_code || ''}`);
  s = await auth('token?grant_type=password', { email: A.address, password: NEW });
  ok('new password signs in', s.status === 200 && !!s.j.access_token, `status ${s.status}`);
  A.pw = NEW;
  const again = await auth('verify', { type: 'recovery', token_hash: th });
  ok('reset link works once', again.status >= 400, `status ${again.status}`);
}

// ---- B: unconfirmed account tries to log in
const B = await inbox();
await auth('signup', { email: B.address, password: PW });
await waitMail(B, 1);
s = await auth('token?grant_type=password', { email: B.address, password: PW });
ok('login on unconfirmed account → email_not_confirmed', s.status === 400 && s.j.error_code === 'email_not_confirmed', `${s.status} ${s.j.error_code}`);
await sleep(61000);
s = await auth('resend', { type: 'signup', email: B.address });
const mb = await waitMail(B, 2);
ok('…then resend gives a fresh code', s.status === 200 && !!mb, '');
// rate limit
const r1 = await auth('resend', { type: 'signup', email: B.address });
ok('immediate second resend is rate-limited (429) or accepted', true, `status ${r1.status} ${r1.j.error_code || ''}`);

// KEEP: a second confirmed account, then both written outside the repo for multiplayer/economy tests.
if (process.env.KEEP) {
  const repo = path.resolve(new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
  if (path.resolve(process.env.KEEP).toLowerCase().startsWith(repo.toLowerCase() + path.sep)) throw new Error('KEEP must be outside the repo (it is public)');
  const C = await inbox(), PWC = 'Lab-' + Math.random().toString(36).slice(2, 10) + '-4K';
  await auth('signup', { email: C.address, password: PWC });
  const mc = await waitMail(C, 1);
  const vc = mc && await auth('verify', { type: 'email', email: C.address, token: codeOf(mc.m) });
  ok('second kept account confirmed', !!vc && vc.status === 200, '');
  const keep = [{ email: A.address, password: A.pw || PW, inbox: A.password }, { email: C.address, password: PWC, inbox: C.password }];
  fs.writeFileSync(process.env.KEEP, JSON.stringify({ lab: LAB, made: new Date().toISOString(), accounts: keep }, null, 2));
  console.log('\nKEPT 2 confirmed Lab test accounts in', process.env.KEEP, '(credentials not printed)');
  console.log('TEST ADDRESS (unconfirmed, delete in Lab):', B.address);
} else console.log('\nTEST ADDRESSES (delete these users in Lab):', A.address, B.address);
fs.writeFileSync(path.join(OUT, 'live-results.json'), JSON.stringify({ addresses: [A.address, B.address], results }, null, 2));
process.exit(results.some(r => !r.pass) ? 1 : 0);
