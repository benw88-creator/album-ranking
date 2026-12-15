// APNs, by hand, on Node's own http2 and crypto (no package.json in this repo).
//
// Token-based auth: an ES256 JWT signed with the team's .p8 key, reused for
// up to 50 minutes (Apple refuses one older than an hour and throttles one
// minted more often than every 20 minutes). One HTTP/2 connection per gateway
// per invocation. `node api/_apns.selfcheck.mjs` checks the JWT verifies and
// the payload/headers are what Apple documents.
//
// Env: APNS_KEY (the .p8 file's text; literal "\n" is accepted), APNS_KEY_ID,
// APNS_TEAM_ID. The topic is each device row's bundle id, which the database
// only accepts from an allow-list (push_device_register).
//
// Honest reporting: send() returns Apple's own status, apns-id and reason for
// every device. 200 means APNs ACCEPTED the notification, which is as far as
// any server can know; nothing here claims it was displayed.

import http2 from 'node:http2';
import crypto from 'node:crypto';

const HOSTS = { production: 'https://api.push.apple.com', sandbox: 'https://api.sandbox.push.apple.com' };
const b64u = (buf) => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export function apnsConfig(env = process.env) {
  const key = String(env.APNS_KEY || '').replace(/\\n/g, '\n').trim();
  if (!key || !env.APNS_KEY_ID || !env.APNS_TEAM_ID) return null;
  return { key, keyId: String(env.APNS_KEY_ID).trim(), teamId: String(env.APNS_TEAM_ID).trim() };
}

let cached = { at: 0, kid: '', jwt: '' };
export function apnsJwt(cfg, now = Date.now()) {
  if (cached.jwt && cached.kid === cfg.keyId && now - cached.at < 50 * 60 * 1000) return cached.jwt;
  const head = b64u(JSON.stringify({ alg: 'ES256', kid: cfg.keyId }));
  const body = b64u(JSON.stringify({ iss: cfg.teamId, iat: Math.floor(now / 1000) }));
  const sig = crypto.sign('sha256', Buffer.from(head + '.' + body), { key: cfg.key, dsaEncoding: 'ieee-p1363' });
  cached = { at: now, kid: cfg.keyId, jwt: head + '.' + body + '.' + b64u(sig) };
  return cached.jwt;
}

// What the phone receives. `passive` (quiet hours): no sound, no screen wake,
// straight into Notification Centre. `url` is the in-app destination the page
// routes to when the notification is tapped (assets/notify.js).
export function apnsPayload(msg, { passive = false } = {}) {
  const aps = { alert: { title: String(msg.title || 'VINALL').slice(0, 120) }, 'interruption-level': passive ? 'passive' : 'active' };
  if (msg.body) aps.alert.body = String(msg.body).slice(0, 240);
  if (!passive) aps.sound = 'default';
  if (msg.thread) aps['thread-id'] = String(msg.thread).slice(0, 64);
  return { aps, url: msg.url || '/', nid: msg.nid || undefined };
}

export function apnsHeaders(device, msg, jwt, { passive = false, now = Date.now() } = {}) {
  const h = {
    ':method': 'POST',
    ':path': '/3/device/' + device.token,
    authorization: 'bearer ' + jwt,
    'apns-topic': device.bundle,
    'apns-push-type': 'alert',
    'apns-priority': passive ? '5' : '10',
    'apns-expiration': String(Math.floor(now / 1000) + 24 * 3600),
  };
  // Same id again (a retry, a replay) replaces rather than stacks.
  if (msg.tag) h['apns-collapse-id'] = String(msg.tag).slice(0, 64);
  return h;
}

function post(session, headers, body) {
  return new Promise((resolve) => {
    let status = 0, apnsId = '', data = '';
    const req = session.request(headers);
    req.setEncoding('utf8');
    req.on('response', (h) => { status = h[':status']; apnsId = h['apns-id'] || ''; });
    req.on('data', (c) => { data += c; });
    req.on('end', () => {
      let reason = '';
      try { reason = data ? JSON.parse(data).reason || '' : ''; } catch (e) {}
      resolve({ status, apnsId, reason });
    });
    req.on('error', (e) => resolve({ status: 0, apnsId: '', reason: 'network: ' + (e.code || e.message) }));
    session.once('close', () => resolve({ status: 0, apnsId: '', reason: 'network: closed' }));
    req.setTimeout(8000, () => { req.close(); resolve({ status: 0, apnsId: '', reason: 'timeout' }); });
    req.end(JSON.stringify(body));
  });
}

// devices: [{ token, env, bundle, passive }]. Returns one result per device:
// { token, status, apnsId, reason, gone } where gone = the token is dead for
// this topic/gateway and its row should be deleted.
export async function sendApns(devices, msg, cfg) {
  if (!devices.length) return [];
  const jwt = apnsJwt(cfg);
  const sessions = {};
  try {
    return await Promise.all(devices.map(async (d) => {
      // cfg.hosts / __APNS_TEST_HOST: the self-checks' local fake gateway (never set on Vercel).
      const test = process.env.__APNS_TEST_HOST;
      const hosts = cfg.hosts || (test ? { production: test, sandbox: test } : HOSTS);
      const host = hosts[d.env] || hosts.production;
      let s = sessions[host];
      if (!s) {
        s = sessions[host] = http2.connect(host, cfg.connect || {});
        // A gateway that cannot be reached must fail its requests, not the
        // function: an unhandled session 'error' would crash the invocation.
        s.on('error', () => {});
      }
      const r = await post(s, apnsHeaders(d, msg, jwt, { passive: d.passive }), apnsPayload(msg, { passive: d.passive }));
      const gone = r.status === 410 || (r.status === 400 && /BadDeviceToken|DeviceTokenNotForTopic/.test(r.reason));
      return { token: d.token, ...r, gone };
    }));
  } finally {
    Object.values(sessions).forEach((s) => { try { s.close(); } catch (e) {} });
  }
}
