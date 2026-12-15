// node api/_push.selfcheck.mjs: /api/push's decisions with Supabase stubbed:
// a switched-off category sends nothing, the hourly cap holds, safety notices
// ignore both, quiet hours make the APNs push passive, a dead token is
// deleted, and `sent` counts only what a gateway accepted.
// NET=1 also sends one push to Apple's REAL sandbox gateway with a throwaway
// key: Apple must answer 403 InvalidProviderToken, reported as such, not "sent".
import crypto from 'node:crypto';
import assert from 'node:assert/strict';

const { privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
process.env.APNS_KEY = privateKey.export({ type: 'pkcs8', format: 'pem' });
process.env.APNS_KEY_ID = 'ABC123DEFG'; process.env.APNS_TEAM_ID = 'TEAM123456';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service';
delete process.env.VAPID_PUBLIC_KEY; delete process.env.VAPID_PRIVATE_KEY;

const apns = await import('./_apns.js');
let gateway = [];   // what the stubbed sendApns was asked to send
const realSend = apns.sendApns;

function world({ type = 'follow', prefs = null, devices = [], recent = 1, answer = 200 } = {}) {
  const calls = [];
  globalThis.fetch = async (url, opts = {}) => {
    const u = String(url), m = (opts.method || 'GET');
    calls.push(m + ' ' + u.replace(/^https:\/\/[^/]+\/rest\/v1\//, ''));
    const json = (b, h = {}) => ({ ok: true, json: async () => b, headers: new Headers(h) });
    if (m === 'PATCH' && u.includes('notifications?id=eq.n1')) return json([{ id: 'n1', user_id: 'u1', actor_id: 'a1', type, data: { username: 'x' } }]);
    if (u.includes('profiles?select=username')) return json([{ username: 'sam' }]);
    if (u.includes('notify_prefs?')) return json(prefs ? [prefs] : []);
    if (u.includes('push_devices?select')) return json(devices);
    if (u.includes('notifications?select=id')) return json([], { 'content-range': '0-0/' + recent });
    if (m === 'DELETE') return json([]);
    return json([]);
  };
  return calls;
}
async function run(opts, send) {
  const calls = world(opts);
  gateway = [];
  const mod = await import('./push.js?' + Math.random());
  // Stub the gateway unless a real one is wanted.
  const out = { status: 0, body: null };
  const res = { setHeader() {}, status(s) { out.status = s; return this; }, json(b) { out.body = b; return this; }, end() {} };
  const req = { method: 'POST', headers: { origin: 'https://www.vinall.xyz' }, body: { table: 'notifications', id: 'n1' } };
  if (send) globalThis.__apnsSend = send;
  await mod.default(req, res);
  return { ...out, calls };
}

// Route the module's sendApns through a stub by pointing it at a fake config host map.
import http2 from 'node:http2';
const srv = http2.createServer();
srv.on('stream', (s, h) => {
  let b = ''; s.setEncoding('utf8'); s.on('data', (c) => { b += c; });
  s.on('end', () => {
    const t = h[':path'].split('/').pop(); gateway.push({ token: t, body: JSON.parse(b), prio: h['apns-priority'] });
    if (t.startsWith('dd')) { s.respond({ ':status': 410, 'apns-id': 'gone' }); s.end('{"reason":"Unregistered"}'); }
    else { s.respond({ ':status': 200, 'apns-id': 'ok-' + t.slice(0, 4) }); s.end(); }
  });
});
await new Promise((r) => srv.listen(0, r));
process.env.__APNS_TEST_HOST = 'http://localhost:' + srv.address().port;

const dev = (t, tz = 'Europe/London') => ({ token: t.repeat(32), env: 'sandbox', bundle: 'xyz.wildcrate.vinall', tz });

// 1. A category switched off: nothing sent, the row stays in the app.
let r = await run({ type: 'score_beaten', prefs: { off: ['scores'] }, devices: [dev('aa')] });
assert.equal(r.body.sent, 0); assert.match(r.body.why, /category off: scores/); assert.equal(gateway.length, 0);
// 2. Safety notices ignore the switches and the cap.
r = await run({ type: 'content_removed', prefs: { off: ['friends', 'ratings', 'scores', 'challenges', 'achievements'] }, devices: [dev('aa')], recent: 99 });
assert.equal(r.body.sent, 1); assert.equal(gateway.length, 1);
// 3. Hourly cap.
r = await run({ type: 'follow', devices: [dev('aa')], recent: 13 });
assert.equal(r.body.sent, 0); assert.match(r.body.why, /hourly cap/);
// 4. Normal: accepted counts, dead token deleted, url is the row.
r = await run({ type: 'follow', prefs: { quiet_on: false }, devices: [dev('aa'), dev('dd')] });
assert.equal(r.body.sent, 1);
assert.deepEqual(r.body.accepted.apns.map((x) => x.status).sort(), [200, 410]);
assert.ok(r.calls.some((c) => c.startsWith('DELETE push_devices?token=eq.' + 'dd'.repeat(32))));
assert.equal(gateway.find((g) => g.token.startsWith('aa')).body.url, '/?notif=n1');
assert.equal(gateway.find((g) => g.token.startsWith('aa')).body.aps['interruption-level'], 'active');
// 5. Quiet hours in the DEVICE's zone: always-quiet window -> passive, priority 5.
r = await run({ type: 'follow', prefs: { quiet_on: true, quiet_from: 0, quiet_to: 23 }, devices: [dev('aa', 'Pacific/Kiritimati')] });
const h = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: 'Pacific/Kiritimati' }).format(new Date());
if (+h < 23) { assert.equal(gateway[0].body.aps['interruption-level'], 'passive'); assert.equal(gateway[0].prio, '5'); }
srv.close();

// 6. Apple's real sandbox gateway, throwaway key: refused, and reported as refused.
// 6a. An unreachable gateway fails its requests, never the function.
const dead = await realSend([{ token: 'ab'.repeat(32), env: 'sandbox', bundle: 'xyz.wildcrate.vinall' }], { title: 'x' }, apns.apnsConfig());
assert.equal(dead[0].status, 0); assert.match(dead[0].reason, /^network/);
delete process.env.__APNS_TEST_HOST;
if (process.env.NET === '1') {
  const res = await realSend([{ token: 'ab'.repeat(32), env: 'sandbox', bundle: 'xyz.wildcrate.vinall' }], { title: 'selfcheck' }, apns.apnsConfig());
  assert.equal(res[0].status, 403); assert.equal(res[0].reason, 'InvalidProviderToken');
  console.log('apple sandbox answered', res[0].status, res[0].reason, 'apns-id', res[0].apnsId ? 'present' : 'absent');
}
console.log('push route selfcheck: ok');
