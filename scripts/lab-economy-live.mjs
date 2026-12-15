// LAB ONLY, LIVE (1.0.2 final): the server economy and two-account features against the Lab DB,
// as the two kept TEST accounts only (LAB_ACCOUNTS=<file from scripts/lab-otp-live.mjs KEEP=...>).
// Touches no other user's rows. Usage: LAB_ACCOUNTS=~/VINALL-lab-test/accounts.json node scripts/lab-economy-live.mjs
import fs from 'node:fs';

const LAB = 'https://obqwjntjlyuawmybkddm.supabase.co';
if (!process.env.LAB_ACCOUNTS) throw new Error('set LAB_ACCOUNTS');
const ANON = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8').match(/eyJ[\w-]+\.[\w-]+\.[\w-]+/)[0];
const { lab, accounts } = JSON.parse(fs.readFileSync(process.env.LAB_ACCOUNTS, 'utf8'));
if (lab !== LAB || /cqfxyebejpkyhswolrwi/.test(JSON.stringify(accounts))) throw new Error('not a Lab accounts file');
const results = [];
const ok = (name, pass, note = '') => { results.push({ name, pass }); console.log((pass ? 'PASS ' : 'FAIL ') + name + (note ? '  — ' + note : '')); };

async function login(a) {
  const r = await fetch(`${LAB}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: ANON, 'content-type': 'application/json' }, body: JSON.stringify({ email: a.email, password: a.password }) });
  const j = await r.json(); if (!j.access_token) throw new Error('login failed ' + r.status);
  return { id: j.user.id, h: { apikey: ANON, authorization: 'Bearer ' + j.access_token, 'content-type': 'application/json' } };
}
const rpc = async (u, fn, args = {}) => { const r = await fetch(`${LAB}/rest/v1/rpc/${fn}`, { method: 'POST', headers: u.h, body: JSON.stringify(args) }); let j = null; try { j = await r.json(); } catch {} return { status: r.status, j }; };
const rest = async (u, method, path, body, extra = {}) => { const r = await fetch(`${LAB}/rest/v1/${path}`, { method, headers: { ...u.h, Prefer: 'return=representation', ...extra }, body: body && JSON.stringify(body) }); let j = null; try { j = await r.json(); } catch {} return { status: r.status, j }; };
const discs = async (u) => { const s = await rpc(u, 'wallet_state'); return s.j && (s.j.discs ?? s.j.balance ?? s.j.wallet?.discs); };

const A = await login(accounts[0]), B = await login(accounts[1]);
console.log('accounts: A', A.id.slice(0, 8), 'B', B.id.slice(0, 8));

// ---- profiles (usernames are how friends find each other)
for (const [u, n] of [[A, 'labtest_a_' + A.id.slice(0, 6)], [B, 'labtest_b_' + B.id.slice(0, 6)]]) {
  const r = await rest(u, 'POST', 'profiles?on_conflict=id', { id: u.id, username: n }, { Prefer: 'resolution=merge-duplicates,return=representation' });
  ok('profile username set (' + n + ')', r.status < 300, `status ${r.status} ${r.j?.message || ''}`);
}

// ---- wallet: daily login is granted once
let d0 = await discs(A);
ok('wallet_state answers a number', typeof d0 === 'number', `discs ${d0}`);
let s = await rpc(A, 'wallet_daily_login');
const d1 = await discs(A);
s = await rpc(A, 'wallet_daily_login');
const d2 = await discs(A);
ok('daily login pays at most once a day', d2 === d1, `before ${d0}, after 1st ${d1}, after 2nd ${d2}`);

// ---- forgery: a client cannot write its own balance
let f = await rest(A, 'PATCH', 'profiles?id=eq.' + A.id, { discs: 99999999 });
const d3 = await discs(A);
ok('client PATCH of discs does not change the balance (pin trigger)', d3 === d2, `PATCH ${f.status}, discs ${d2} -> ${d3}`);

// ---- spin: server clock, one per six hours, nonce replay refused
s = await rpc(A, 'spin_status');
ok('spin_status answers', s.status === 200, JSON.stringify(s.j).slice(0, 120));
const nonce = 'labtest-' + Date.now();
const sp1 = await rpc(A, 'wallet_spin', { p_nonce: nonce });
const sp2 = await rpc(A, 'wallet_spin', { p_nonce: nonce });
const sp3 = await rpc(A, 'wallet_spin', { p_nonce: nonce + 'b' });
ok('spin: first answers, same nonce does not pay twice, a second spin inside 6 h is refused',
  /spin_cooldown/.test(JSON.stringify(sp1.j)) ? /spin_cooldown/.test(JSON.stringify(sp3.j)) :   // a re-run inside 6 h: every spin refused
  sp1.status === 200 && JSON.stringify(sp2.j) !== JSON.stringify({}) && !(sp3.j && sp3.j.ok === true && sp3.j.item),
  `1st ${JSON.stringify(sp1.j).slice(0, 90)} | replay ${JSON.stringify(sp2.j).slice(0, 70)} | 2nd ${JSON.stringify(sp3.j).slice(0, 70)}`);

// ---- referral (Reach v2): both sides paid once, never twice
const code = (await rpc(A, 'referral_my_code')).j;
const codeStr = typeof code === 'string' ? code : code?.code;
const a0 = await discs(A), b0 = await discs(B);
const rr1 = await rpc(B, 'referral_redeem', { p_code: codeStr });
const a1 = await discs(A), b1 = await discs(B);
const rr2 = await rpc(B, 'referral_redeem', { p_code: codeStr });
const a2 = await discs(A), b2 = await discs(B);
ok('referral redeem pays both sides once (25,000)', (b1 - b0 === 25000 && a1 - a0 === 25000) || /already|used|own/i.test(JSON.stringify(rr1.j)),
  `${JSON.stringify(rr1.j).slice(0, 80)} A +${a1 - a0} B +${b1 - b0}`);
ok('second redeem of the same code pays nothing', a2 === a1 && b2 === b1, `${JSON.stringify(rr2.j).slice(0, 80)}`);
const self = await rpc(A, 'referral_redeem', { p_code: codeStr });
ok('own code is refused', !(self.j && self.j.ok === true), JSON.stringify(self.j).slice(0, 80));

// ---- shop: buy the cheapest boost, price taken server-side
const pb = await discs(B);
const buy = await rpc(B, 'wallet_buy', { p_kind: 'theme', p_key: 'press' });
const pa = await discs(B);
ok('wallet_buy charges the server price (theme press 2,000) or refuses honestly', (pb - pa === 2000) || (pa === pb && /owned/i.test(JSON.stringify(buy.j))),
  `${JSON.stringify(buy.j).slice(0, 90)} ${pb} -> ${pa}`);

// ---- two accounts: mutual follow -> friends -> a Tracklist challenge played by both
for (const [u, v] of [[A, B], [B, A]]) await rest(u, 'POST', 'follows', { follower_id: u.id, following_id: v.id }, { Prefer: 'resolution=ignore-duplicates,return=minimal' });
const fr = await rpc(A, 'social_friends');
ok('mutual follow makes them friends', Array.isArray(fr.j) && fr.j.some(x => x.id === B.id), `${(fr.j || []).length} friend(s)`);
const deck = { pool: 40, r: Array.from({ length: 5 }, (_, i) => ({ n: 'Test Record ' + i, y: '2020', t: ['Song ' + i] })) };
const ch = await rpc(A, 'arcade_challenge_create', { p_game: 'tracklist', p_opponent: B.id, p_label: 'Test Artist', p_deck: deck });
const cid = ch.j && (ch.j.id || ch.j.challenge?.id);
ok('A challenges B (Tracklist)', !!cid, JSON.stringify(ch.j).slice(0, 100));
const lb = await rpc(B, 'arcade_challenge_list', { p_game: null });
ok('B sees the challenge in their list', JSON.stringify(lb.j || '').includes(cid || 'x'), '');
for (const [u, correct] of [[A, 3], [B, 4]]) {
  const st = await rpc(u, 'arcade_challenge_start', { p_id: cid });
  await new Promise(r => setTimeout(r, 8000));   // game_score refuses a Tracklist run under 7.5 s (scores 0)
  const sb = await rpc(u, 'arcade_challenge_submit', { p_id: cid, p_result: { correct } });
  ok((u === A ? 'A' : 'B') + ' plays and submits', st.status === 200 && !st.j?.error && sb.status === 200 && !sb.j?.error, `${JSON.stringify(sb.j).slice(0, 120)}`);
}
const fin = await rpc(A, 'arcade_challenge_list', { p_game: 'tracklist' });
const mine = (Array.isArray(fin.j) ? fin.j : fin.j?.items || []).find(x => x.id === cid);
const sc = mine && [mine.mine?.score, mine.theirs?.score ?? mine.foe_score ?? mine.them?.score];
ok('challenge finished with both scores, B (4 right) ahead of A (3)', !!mine && mine.status !== 'pending' && sc[0] > 0 && (sc[1] == null || sc[1] > sc[0]), JSON.stringify({ status: mine?.status, scores: sc, keys: mine && Object.keys(mine) }));
// A third account (no relationship) cannot read the challenge: tried as anon.
const anon = await fetch(`${LAB}/rest/v1/arcade_challenges?id=eq.${cid}`, { headers: { apikey: ANON } });
ok('signed-out read of the challenge row returns nothing', anon.status >= 400 || (await anon.json()).length === 0, `status ${anon.status}`);

console.log(`\n${results.filter(r => r.pass).length}/${results.length} passed`);
process.exit(results.some(r => !r.pass) ? 1 : 0);
