// /api/album-streams?album=<spotify album id>  (or ?q=<search text>)
//
// Returns exactly what the Bid War valuation would compute for an album,
// including which tracks matched and which did not. It exists so a wrong
// number can be diagnosed in one request rather than guessed at — the first
// time these totals looked wrong there was no way to tell whether the
// algorithm, the cache or the stored war was at fault.
//
// Add &debug=1 for the per-track breakdown.
//
// ---------------------------------------------------------------------------
// This used to be public, and that quietly unsealed Bid Wars
// ---------------------------------------------------------------------------
// A war hides what each record is worth. This endpoint returned exactly that
// number for any album id, to anyone — so a player could price all five
// records on their own board before bidding, and the seal only held against
// whoever did not think to check the network tab.
//
// Two rules now:
//
//   * A Supabase JWT is required. Anonymous callers get nothing.
//   * An album sitting on one of the caller's own pending boards is refused,
//     via my_sealed_albums(). Other people's wars are none of your business
//     and are not consulted — the function only ever sees your own.
//
// Higher or Lower is unaffected in practice: it prices records from your own
// crate, and the rare overlap with a live board comes back `sealed` and is
// dropped from the pool like any other unusable album.

import { spotifyToken, valueAlbum, SOURCE } from './_streams.js';
import { cors } from './_cors.js';

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://cqfxyebejpkyhswolrwi.supabase.co';
// Defaulted rather than required, like SUPABASE_URL above. The anon key is
// public by design and is already inlined in index.html; depending on an env
// var that has never been set in Vercel would break this route on deploy.
const SUPABASE_ANON = process.env.SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNxZnh5ZWJlanBreWhzd29scndpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODEyMDI0MTYsImV4cCI6MjA5Njc3ODQxNn0.x9zL_qKAt465D-5Vw6bu8IIn-RxgUdfVbUoe1i4rsZs';

// How many albums one batch request will value. The ceiling is there because
// each unmatched artist costs a kworb page fetch, and a serverless function
// that runs for thirty seconds is a serverless function that times out.
const BATCH_MAX = 12;
const STALE_DAYS = 14;
const SERVICE = () => process.env.SUPABASE_SERVICE_ROLE_KEY;

// album_plays is service-role only (RLS on, no policies). Without the key this
// quietly does nothing and every album is valued live, as before.
async function cachedTotals(ids) {
  const key = SERVICE(), out = {};
  if (!key || !ids.length) return out;
  try {
    const since = new Date(Date.now() - STALE_DAYS * 86400000).toISOString();
    const list = ids.map((id) => '"' + String(id).replace(/"/g, '') + '"').join(',');
    const r = await fetch(SUPABASE_URL + '/rest/v1/album_plays?select=album_id,plays&source=eq.vinall-value&plays=gt.0' +
      '&fetched_at=gt.' + encodeURIComponent(since) + '&album_id=in.(' + encodeURIComponent(list) + ')',
      { headers: { apikey: key, Authorization: 'Bearer ' + key } });
    if (!r.ok) return out;
    (await r.json()).forEach((row) => { if (row && row.plays) out[row.album_id] = Number(row.plays); });
  } catch (e) {}
  return out;
}
async function storeTotals(vals) {
  const key = SERVICE();
  if (!key || !vals.length) return;
  try {
    await fetch(SUPABASE_URL + '/rest/v1/album_plays', {
      method: 'POST',
      headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json',
                 Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify(vals.map((v) => ({ album_id: v.album_id, name: v.album || null, artist: v.artist || null,
        plays: v.total, source: SOURCE, fetched_at: new Date().toISOString() }))),
    });
  } catch (e) {}
}

// The ids this caller may not price, because they are live on a board of
// theirs. Returns null when the lookup errors; the handler then refuses (503)
// rather than answer with every war unsealed.
async function sealedFor(jwt) {
  try {
    const r = await fetch(SUPABASE_URL + '/rest/v1/rpc/my_sealed_albums', {
      method: 'POST',
      headers: {
        apikey: SUPABASE_ANON,
        Authorization: 'Bearer ' + jwt,
        'Content-Type': 'application/json',
      },
      body: '{}',
    });
    if (!r.ok) return null;
    const rows = await r.json();
    const set = new Set();
    (Array.isArray(rows) ? rows : []).forEach((x) => {
      const id = typeof x === 'string' ? x : (x && x.album_id);
      if (id) set.add(id);
    });
    return set;
  } catch (e) { return null; }
}

export default async function handler(req, res) {
  // Answers the preflight and stops. Must be first: the method checks below
  // would 405 an OPTIONS, and three of these routes have one.
  if (cors(req, res)) return;
  const q = (req.query && (req.query.q || req.query.album || req.query.albums)) || '';
  if (!q) { res.status(400).json({ error: 'Pass ?album=<id>, ?albums=<id,id,…> or ?q=<search>' }); return; }

  // Signed in, or nothing.
  const jwt = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!jwt) { res.status(401).json({ error: 'Sign in to check a valuation' }); return; }
  let userId = null;
  try {
    const u = await fetch(SUPABASE_URL + '/auth/v1/user', {
      headers: { apikey: SUPABASE_ANON, Authorization: 'Bearer ' + jwt },
    });
    if (!u.ok) { res.status(401).json({ error: 'Session expired — log in again' }); return; }
    const uj = await u.json();
    userId = uj && uj.id;
  } catch (e) { res.status(502).json({ error: 'Could not verify your session' }); return; }
  if (!userId) { res.status(401).json({ error: 'Not signed in' }); return; }

  const sealed = await sealedFor(jwt);
  // Security audit 2026-12-15: unknown seals refuse rather than unseal a live war.
  if (sealed === null) { res.status(503).json({ error: 'Valuations are unavailable right now' }); return; }

  const token = await spotifyToken();
  if (!token) { res.status(502).json({ error: 'Could not reach Spotify' }); return; }

  /* Batch. Higher or Lower needs a pool of values before the first round, and
     asking for them one request at a time is a dozen cold starts and a visible
     wait. Valuing them together also shares one `cache` object across the
     whole batch, so albums by the same artist fetch that artist's kworb table
     once rather than once each — which for a personal library, where the same
     artists recur constantly, is most of the cost. */
  if (req.query.albums) {
    const ids = String(req.query.albums).split(',')
      .map((s) => s.trim()).filter(Boolean).slice(0, BATCH_MAX);
    if (!ids.length) { res.status(400).json({ error: 'No album ids' }); return; }
    const cache = {};
    const results = [];
    // Optional: what each id IS, [[name, artist], …] in the same order, from the
    // caller's own crate. A record rated privately has no public feed row to be
    // named from, and VINALL Value needs the name.
    let names = [];
    try { names = JSON.parse(String(req.query.names || '[]')); } catch (e) { names = []; }
    const hintOf = {};
    ids.forEach((id, i) => { const n = Array.isArray(names[i]) ? names[i] : null; if (n && n[0]) hintOf[id] = { name: String(n[0]).slice(0, 200), artist: String(n[1] || '').slice(0, 200) }; });
    const open = ids.filter((id) => !(sealed && sealed.has(id)));
    ids.forEach((id) => {
      // On one of your own boards. Higher or Lower drops it from the pool
      // like any other album it cannot price.
      if (sealed && sealed.has(id)) results.push({ album_id: id, ok: false, reason: 'sealed' });
    });
    /* WARM FIRST, THEN FOUR AT A TIME. This used to value every album one
       after another and never looked at album_plays, so a Higher or Lower run
       cold-scraped kworb twelve times in a row — the 10-15 seconds before the
       first round. The Market already keeps album_plays fresh for fourteen
       days; anything in it is answered from there, the rest valued with a
       little concurrency, and every new total written back for next time. */
    const warm = await cachedTotals(open);
    const cold = open.filter((id) => !warm[id]);
    open.forEach((id) => { if (warm[id]) results.push({ album_id: id, ok: true, total: warm[id], cached: true }); });
    const fresh = [];
    let next = 0;
    async function worker() {
      while (next < cold.length) {
        const id = cold[next++];
        try {
          const v = await valueAlbum(id, token, cache, hintOf[id]);
          v.album_id = id;
          delete v.missed;
          results.push(v);
          if (v.ok && v.total > 0 && v.trusted !== false) fresh.push(v);
        } catch (e) {
          results.push({ album_id: id, ok: false, reason: 'failed' });
        }
      }
    }
    await Promise.all([worker(), worker(), worker(), worker()]);
    await storeTotals(fresh);
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({ results: results });
    return;
  }

  // ?q=<album name>&artist=<artist> values a record by name, for the admin
  // health check. No catalogue search: VINALL Value needs only the name.
  const albumId = req.query.album || '';
  const hint = albumId ? null : { name: String(q).slice(0, 200), artist: String(req.query.artist || '').slice(0, 200) };

  if (albumId && sealed && sealed.has(albumId)) {
    res.status(403).json({
      ok: false, reason: 'sealed', album_id: albumId,
      error: 'That record is in one of your live Search Snipes. Finish it first.',
    });
    return;
  }

  const out = await valueAlbum(albumId || 'q', token, {}, hint);
  if (!req.query.debug) { delete out.missed; }
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json(out);
}
