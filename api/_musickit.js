// MusicKit developer token (ES256 JWT), served as /api/catalogue?path=musickit-token.
// DISABLED: answers 404 unless MUSICKIT_ENABLED=1, 503 unless all three secrets are set.
// Nothing in the app calls this while assets/musickit.js's ENABLED is false.
// Env (Vercel): MUSICKIT_TEAM_ID, MUSICKIT_KEY_ID, MUSICKIT_PRIVATE_KEY (the .p8 text, \n allowed).
import { createSign } from 'node:crypto';

const b64 = (b) => Buffer.from(b).toString('base64url');
export function signDeveloperToken({ teamId, keyId, privateKey, now = Math.floor(Date.now() / 1000), ttl = 3600 * 12 }) {
  const head = b64(JSON.stringify({ alg: 'ES256', kid: keyId, typ: 'JWT' }));
  const body = b64(JSON.stringify({ iss: teamId, iat: now, exp: now + ttl }));
  const sig = createSign('SHA256').update(head + '.' + body).sign({ key: privateKey.replace(/\n/g, '\n'), dsaEncoding: 'ieee-p1363' });
  return head + '.' + body + '.' + b64(sig);
}
export function musickitToken(req, res) {
  if (process.env.MUSICKIT_ENABLED !== '1') return res.status(404).json({ error: 'not-enabled' });
  const { MUSICKIT_TEAM_ID: teamId, MUSICKIT_KEY_ID: keyId, MUSICKIT_PRIVATE_KEY: privateKey } = process.env;
  if (!teamId || !keyId || !privateKey) return res.status(503).json({ error: 'not-configured' });
  try {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ token: signDeveloperToken({ teamId, keyId, privateKey }) });
  } catch (e) { return res.status(500).json({ error: 'sign-failed' }); }
}
