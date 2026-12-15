// Search Snipe daily (1.0.2): five records for the day, the same for everybody,
// with each one's English Wikipedia readers over the twelve complete months
// before the day (readersYear, Wikimedia pageviews: public, CC0). Served by
// GET /api/bid-war-create?path=daily&d=YYYY-MM-DD (the route is a Hobby slot
// already; this adds no route).
//
// The pool is Time Machine's checked list (assets/tm-albums.json: famous records,
// MusicBrainz CC0 years, sleeves swapped for Apple under Rights by the client).
// The order is seeded by the day alone, so every region and every retry deals the
// same five; the figures are fixed by the day (readersYear(title, day)), and the
// answer is edge-cached for the day. A record with no article or less than a full
// year is skipped, never estimated.
//
// What this does not do: seal the figures. They are in the response (and public on
// Wikimedia anyway); the daily pays nothing and has no board. One completed run a
// day is enforced on the device and across devices by the synced crate_snipe_v1.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { articleFor, readersYear } from './_streams.js';

const NEEDED = 5, BATCH = 6, BUDGET_MS = 22000;

export function londonDay(d) {
  try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d || new Date()); }
  catch (e) { return (d || new Date()).toISOString().slice(0, 10); }
}
// The client's day (ArcadeKit.day(), Europe/London) or either neighbour: a phone a
// few minutes either side of midnight still gets its own day's deal.
export function dayOk(day, now) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(day || ''))) return false;
  const t = Date.parse(day + 'T12:00:00Z'), today = Date.parse(londonDay(now) + 'T12:00:00Z');
  return isFinite(t) && Math.abs(t - today) <= 86400000;
}
function seed(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(a) { a = a >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export function seededOrder(n, day) {
  const r = rng(seed('snipe|' + day)), out = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

let POOL = null;
function pool() {
  if (POOL) return POOL;
  // Vercel compiles api/ to CommonJS, so no import.meta here: the function's cwd is
  // /var/task, where vercel.json includeFiles puts assets/tm-albums.json.
  const f = [join(process.cwd(), 'assets/tm-albums.json'), join(process.cwd(), '..', 'assets/tm-albums.json')].find(existsSync);
  const j = JSON.parse(readFileSync(f, 'utf8'));
  POOL = (j.r || []).map((r) => ({ name: r[0], artist: r[1], art: r[3] || '' })).filter((r) => r.name && r.artist);
  return POOL;
}

export async function dealDay(day) {
  const list = pool(), order = seededOrder(list.length, day), at = new Date(day + 'T12:00:00Z');
  const chosen = [], seenArtist = {};
  let period = null;
  const t0 = Date.now();
  for (let i = 0; i < order.length && chosen.length < NEEDED && Date.now() - t0 < BUDGET_MS; i += BATCH) {
    const batch = order.slice(i, i + BATCH).map((k) => list[k]);
    const looked = await Promise.all(batch.map(async (p) => {
      try {
        const title = await articleFor(p.name, p.artist);
        if (!title) return null;
        const y = await readersYear(title, at);
        return y && y.views > 0 ? { p, title, y } : null;
      } catch (e) { return null; }
    }));
    for (const l of looked) {
      if (!l || chosen.length >= NEEDED) continue;
      const key = l.p.artist.toLowerCase();
      if (seenArtist[key]) continue;
      if (!period) period = l.y.from + '/' + l.y.to;
      if (l.y.from + '/' + l.y.to !== period) continue;
      seenArtist[key] = 1;
      chosen.push({ name: l.p.name, artist: l.p.artist, art: l.p.art, article: l.title, value: l.y.views });
    }
  }
  if (chosen.length < NEEDED) return null;
  const [from, to] = period.split('/');
  return { day, from, to, records: chosen };
}

export async function snipeDaily(req, res) {
  const day = String((req.query && req.query.d) || '');
  if (!dayOk(day, new Date())) { res.status(400).json({ error: 'bad_day' }); return; }
  try {
    const out = await dealDay(day);
    if (!out) { res.setHeader('Cache-Control', 'no-store'); res.status(503).json({ error: 'not_ready' }); return; }
    // Fixed for the day: cache at the edge for a day, never in a shared browser cache longer.
    res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=86400');
    res.status(200).json(out);
  } catch (e) {
    res.setHeader('Cache-Control', 'no-store');
    res.status(500).json({ error: 'deal_failed' });
  }
}
