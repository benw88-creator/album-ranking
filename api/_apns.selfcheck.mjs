// node api/_apns.selfcheck.mjs: the APNs JWT verifies with the key's public
// half, the payload and headers are what Apple documents, and the HTTP/2
// sender reports a fake gateway's 200 / 410 / 400 BadDeviceToken honestly.
import crypto from 'node:crypto';
import http2 from 'node:http2';
import assert from 'node:assert/strict';
import { apnsJwt, apnsPayload, apnsHeaders, sendApns, apnsConfig } from './_apns.js';

const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const pem = privateKey.export({ type: 'pkcs8', format: 'pem' });
const cfg = apnsConfig({ APNS_KEY: pem.replace(/\n/g, '\\n'), APNS_KEY_ID: 'ABC123DEFG', APNS_TEAM_ID: 'TEAM123456' });
assert.ok(cfg, 'config from env with escaped newlines');

const jwt = apnsJwt(cfg, 1_800_000_000_000);
const [h, b, sig] = jwt.split('.');
const dec = (x) => JSON.parse(Buffer.from(x.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString());
assert.deepEqual(dec(h), { alg: 'ES256', kid: 'ABC123DEFG' });
assert.deepEqual(dec(b), { iss: 'TEAM123456', iat: 1_800_000_000 });
assert.ok(crypto.verify('sha256', Buffer.from(h + '.' + b), { key: publicKey, dsaEncoding: 'ieee-p1363' },
  Buffer.from(sig.replace(/-/g, '+').replace(/_/g, '/'), 'base64')), 'JWT signature verifies');
assert.equal(apnsJwt(cfg, 1_800_000_000_000 + 49 * 60e3), jwt, 'JWT reused inside 50 minutes');
assert.notEqual(apnsJwt(cfg, 1_800_000_000_000 + 51 * 60e3), jwt, 'JWT renewed after 50 minutes');

const loud = apnsPayload({ title: 'Sam followed you', url: '/?notif=1', nid: '1', thread: 'friends' });
assert.equal(loud.aps.sound, 'default'); assert.equal(loud.aps['interruption-level'], 'active');
assert.equal(loud.aps['thread-id'], 'friends'); assert.equal(loud.url, '/?notif=1');
const quiet = apnsPayload({ title: 'x', body: 'y' }, { passive: true });
assert.equal(quiet.aps.sound, undefined); assert.equal(quiet.aps['interruption-level'], 'passive');
const hd = apnsHeaders({ token: 'ab'.repeat(32), bundle: 'xyz.wildcrate.vinall' }, { tag: 'n-1' }, 'J', { passive: true, now: 0 });
assert.equal(hd['apns-topic'], 'xyz.wildcrate.vinall'); assert.equal(hd['apns-push-type'], 'alert');
assert.equal(hd['apns-priority'], '5'); assert.equal(hd['apns-collapse-id'], 'n-1'); assert.equal(hd.authorization, 'bearer J');

// A fake gateway (h2c on localhost) that answers per token.
const seen = [];
const srv = http2.createServer();
srv.on('stream', (stream, headers) => {
  let body = ''; stream.setEncoding('utf8'); stream.on('data', (c) => { body += c; });
  stream.on('end', () => {
    seen.push({ path: headers[':path'], auth: headers.authorization, topic: headers['apns-topic'], body: JSON.parse(body) });
    const t = headers[':path'].split('/').pop();
    if (t.startsWith('aa')) { stream.respond({ ':status': 200, 'apns-id': 'id-ok' }); stream.end(); }
    else if (t.startsWith('bb')) { stream.respond({ ':status': 410, 'apns-id': 'id-gone' }); stream.end(JSON.stringify({ reason: 'Unregistered' })); }
    else { stream.respond({ ':status': 400, 'apns-id': 'id-bad' }); stream.end(JSON.stringify({ reason: 'BadDeviceToken' })); }
  });
});
await new Promise((r) => srv.listen(0, r));
const url = 'http://localhost:' + srv.address().port;
const res = await sendApns([
  { token: 'aa'.repeat(32), env: 'sandbox', bundle: 'xyz.wildcrate.vinall' },
  { token: 'bb'.repeat(32), env: 'production', bundle: 'xyz.wildcrate.vinall' },
  { token: 'cc'.repeat(32), env: 'sandbox', bundle: 'xyz.wildcrate.vinall', passive: true },
], { title: 'Hi', url: '/?notif=9', tag: 'n-9' }, { ...cfg, hosts: { sandbox: url, production: url } });
srv.close();
assert.deepEqual(res.map((r) => [r.status, r.apnsId, r.reason, r.gone]), [
  [200, 'id-ok', '', false], [410, 'id-gone', 'Unregistered', true], [400, 'id-bad', 'BadDeviceToken', true]]);
assert.equal(seen.length, 3);
assert.ok(seen.every((s) => s.auth.startsWith('bearer ') && s.body.url === '/?notif=9'));
assert.equal(seen.find((s) => s.path.endsWith('cc'.repeat(32))).body.aps['interruption-level'], 'passive');
console.log('apns selfcheck: ok');
