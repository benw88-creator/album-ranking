/* Per-key request limit (2026-12-15). Answers 429 and returns true when `key`
   has made `max` requests in the last `windowMs`. Only uncached requests reach a
   function (the edge answers the rest), so the limits are loose: they stop one
   client hammering a shared upstream quota (Deezer, YouTube), not normal use
   behind a shared mobile-carrier IP.
   ponytail: memory per warm instance, so N instances allow N×max; a Vercel
   Firewall rate-limit rule (dashboard) or a DB counter if that ever matters. */
const hits = new Map();

export function clientIp(req) {
  return String(req.headers['x-real-ip'] || (req.headers['x-forwarded-for'] || '').split(',')[0] || 'unknown').trim();
}

export function limited(res, key, max, windowMs) {
  const now = Date.now();
  let h = hits.get(key);
  if (!h || now - h.t > windowMs) { h = { t: now, n: 0 }; hits.set(key, h); }
  h.n++;
  if (hits.size > 5000) for (const [k, v] of hits) if (now - v.t > windowMs) hits.delete(k);
  if (h.n <= max) return false;
  res.setHeader('Retry-After', String(Math.ceil((h.t + windowMs - now) / 1000)));
  res.setHeader('Cache-Control', 'no-store');
  res.status(429).json({ error: 'Too many requests. Try again in a moment.' });
  return true;
}

/* selfcheck: node api/_limit.js */
if (process.argv[1] && process.argv[1].endsWith('_limit.js')) {
  const res = { h: {}, setHeader(k, v) { this.h[k] = v; }, status(c) { this.c = c; return this; }, json() {} };
  for (let i = 0; i < 3; i++) if (limited(res, 'k', 3, 1000)) throw new Error('limited early');
  if (!limited(res, 'k', 3, 1000) || res.c !== 429) throw new Error('not limited');
  if (limited(res, 'other', 3, 1000)) throw new Error('keys not separate');
  console.log('ok _limit');
}
