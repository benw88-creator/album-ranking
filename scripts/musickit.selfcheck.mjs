// Checks the developer-token signer against a throwaway P-256 key, and that the route is inert by default.
import { generateKeyPairSync, createVerify } from 'node:crypto';
import assert from 'node:assert/strict';
import { signDeveloperToken, musickitToken } from '../api/_musickit.js';
const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const pem = privateKey.export({ type: 'pkcs8', format: 'pem' });
const t = signDeveloperToken({ teamId: 'TEAM123456', keyId: 'KEY1234567', privateKey: pem, now: 1000, ttl: 60 });
const [h, b, s] = t.split('.');
assert.deepEqual(JSON.parse(Buffer.from(h, 'base64url')), { alg: 'ES256', kid: 'KEY1234567', typ: 'JWT' });
assert.deepEqual(JSON.parse(Buffer.from(b, 'base64url')), { iss: 'TEAM123456', iat: 1000, exp: 1060 });
assert.equal(Buffer.from(s, 'base64url').length, 64); // raw r||s, as Apple requires
assert.ok(createVerify('SHA256').update(h + '.' + b).verify({ key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(s, 'base64url')));
const out = {}; const res = { status(c) { out.c = c; return this; }, json(j) { out.j = j; return this; }, setHeader() {} };
delete process.env.MUSICKIT_ENABLED; musickitToken({}, res); assert.equal(out.c, 404);
process.env.MUSICKIT_ENABLED = '1'; musickitToken({}, res); assert.equal(out.c, 503);
console.log('musickit.selfcheck ok');
