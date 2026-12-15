// /api/bid-war-create — starts a Bid War: five records from The Crate, each with
// a sealed figure the players cannot see until the war settles.
//
// Why the figure is fetched here and not in Postgres or the browser:
//   * Postgres cannot make the HTTP calls this needs.
//   * The browser must not: the figure is what the game hides.
//
// Modes (bid_war_create_from checks them too):
//   guess    1.0.2 and later. Players guess how many times each record's English
//            Wikipedia article was read over the twelve complete months named on
//            the board (Wikimedia pageviews, user agent, CC0). The figure is the
//            raw count from readersYear(): no VINALL Value uplift, no floor. A
//            record with no article, or less than a full year of history, is
//            never dealt, so no number is ever made up. Closest guess takes the
//            record (bid_war_submit).
//   streams  the old sealed-bid chip game on VINALL Value, kept only so installed
//            builds that still send it keep working. Score mode ('market',
//            Discogs) was removed in 1.0.2.
//
// Env vars (Vercel → Settings → Environment Variables):
//   SUPABASE_SERVICE_ROLE_KEY                  — service role, server-side only
//   SUPABASE_URL                               — optional, defaults below

import { valueAlbum, articleFor, readersYear, SOURCE } from './_streams.js';
import { cors } from './_cors.js';
import { snipeDaily } from './_snipe.js';

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://cqfxyebejpkyhswolrwi.supabase.co';
const STALE_DAYS = 14;
const NEEDED = 5;
const MODES = ['guess', 'streams'];
const BATCH = 6;   // candidates looked up at once: a cold deal is ~2 round trips, not 10

function svcHeaders(key, extra) {
  return Object.assign({
    apikey: key,
    Authorization: 'Bearer ' + key,
    'Content-Type': 'application/json',
  }, extra || {});
}

/* guess: the first five records whose article has a full year of readers, all on
   the same twelve months (a war's board names one period). */
async function dealGuess(pool, rejected) {
  const chosen = [];
  let period = null;
  const t0 = Date.now();   // ponytail: 25 s budget so a niche crate gets the honest "could not find five" answer, not a function timeout
  for (let i = 0; i < pool.length && chosen.length < NEEDED && Date.now() - t0 < 25000; i += BATCH) {
    const batch = pool.slice(i, i + BATCH);
    const looked = await Promise.all(batch.map(async (p) => {
      try {
        const title = await articleFor(p.name, p.artist);
        if (!title) return { p, why: 'no-article' };
        const y = await readersYear(title);
        if (!y || !(y.views > 0)) return { p, why: 'no-full-year' };
        return { p, title, y };
      } catch (e) { return { p, why: 'lookup-failed' }; }
    }));
    for (const l of looked) {
      if (chosen.length >= NEEDED) break;
      if (!l.y) { rejected.push({ album: l.p.name, reason: l.why }); continue; }
      if (!period) period = l.y.from + '/' + l.y.to;
      if (l.y.from + '/' + l.y.to !== period) { rejected.push({ album: l.p.name, reason: 'other-period' }); continue; }
      chosen.push({
        album_id: l.p.album_id, name: l.p.name, artist: l.p.artist, art: l.p.art || '',
        article: l.title, from: l.y.from, to: l.y.to, value: l.y.views,
      });
    }
  }
  return chosen;
}

/* streams (installed builds only): VINALL Value, cached in album_plays. */
async function dealStreams(pool, rejected, SERVICE) {
  const idList = pool.map(function (p) { return '"' + p.album_id + '"'; }).join(',');
  const cached = {};
  try {
    const cacheRes = await fetch(SUPABASE_URL
      + '/rest/v1/album_plays?select=album_id,plays,fetched_at,source&album_id=in.(' + idList + ')',
      { headers: svcHeaders(SERVICE) });
    const cacheRows = await cacheRes.json();
    if (Array.isArray(cacheRows)) {
      const cutoff = Date.now() - STALE_DAYS * 86400000;
      cacheRows.forEach(function (r) {
        if (r.plays && r.source === SOURCE && new Date(r.fetched_at).getTime() > cutoff) cached[r.album_id] = r.plays;
      });
    }
  } catch (e) { /* a cold cache is slow, not broken */ }

  const chosen = [];
  const toCache = [];
  for (let i = 0; i < pool.length && chosen.length < NEEDED; i++) {
    const p = pool[i];
    let value = cached[p.album_id];
    if (!value) {
      const v = await valueAlbum(p.album_id, null, {}, { name: p.name, artist: p.artist });
      if (v.ok) {
        value = v.total;
        toCache.push({ album_id: p.album_id, name: p.name, artist: p.artist, plays: value, source: SOURCE, fetched_at: new Date().toISOString() });
      } else {
        rejected.push({ album: p.name, reason: v.reason });
      }
    }
    if (value) chosen.push({ album_id: p.album_id, name: p.name, artist: p.artist, art: p.art || '', value: value });
  }
  if (toCache.length) {
    // Best effort: a failed cache write must not fail the war.
    try {
      await fetch(SUPABASE_URL + '/rest/v1/album_plays', {
        method: 'POST',
        headers: svcHeaders(SERVICE, { Prefer: 'resolution=merge-duplicates,return=minimal' }),
        body: JSON.stringify(toCache),
      });
    } catch (e) {}
  }
  return chosen;
}

export default async function handler(req, res) {
  // Answers the preflight and stops. Must be first: the method checks below
  // would 405 an OPTIONS.
  if (cors(req, res)) return;
  // Search Snipe daily (1.0.2): GET ?path=daily&d=YYYY-MM-DD, public, no account needed.
  if (req.method === 'GET' && req.query && req.query.path === 'daily') return snipeDaily(req, res);
  if (req.method !== 'POST') { res.status(405).json({ error: 'POST only' }); return; }

  const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!SERVICE) { res.status(500).json({ error: 'Server not configured: missing SUPABASE_SERVICE_ROLE_KEY' }); return; }

  const auth = req.headers.authorization || '';
  const jwt = auth.replace(/^Bearer\s+/i, '');
  if (!jwt) { res.status(401).json({ error: 'Not signed in' }); return; }

  let userId = null;
  try {
    const u = await fetch(SUPABASE_URL + '/auth/v1/user', {
      headers: { apikey: SERVICE, Authorization: 'Bearer ' + jwt },
    });
    if (!u.ok) { res.status(401).json({ error: 'Session expired — log in again' }); return; }
    const uj = await u.json();
    userId = uj && uj.id;
  } catch (e) { res.status(502).json({ error: 'Could not verify your session' }); return; }
  if (!userId) { res.status(401).json({ error: 'Not signed in' }); return; }

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  const opponentId = body && body.opponent_id;
  if (!opponentId) { res.status(400).json({ error: 'No opponent given' }); return; }
  if (opponentId === userId) { res.status(400).json({ error: 'You cannot challenge yourself' }); return; }

  const mode = (body && body.mode) || 'guess';
  if (MODES.indexOf(mode) === -1) { res.status(400).json({ error: 'That mode has gone. Update VINALL to play.' }); return; }

  try {
    const poolRes = await fetch(SUPABASE_URL + '/rest/v1/rpc/bid_war_pool', {
      method: 'POST', headers: svcHeaders(SERVICE), body: JSON.stringify({ p_limit: 24 }),
    });
    const pool = await poolRes.json();
    if (!Array.isArray(pool) || !pool.length) {
      res.status(400).json({ error: 'No rated records yet — rate some albums first' });
      return;
    }

    const rejected = [];
    const chosen = mode === 'guess' ? await dealGuess(pool, rejected) : await dealStreams(pool, rejected, SERVICE);
    if (chosen.length < NEEDED) {
      res.status(400).json({
        error: mode === 'guess'
          ? 'Could not find five records with a full year on Wikipedia — try again in a moment'
          : 'Could not value enough records — try again in a moment',
        rejected: rejected.slice(0, 8),
      });
      return;
    }

    const mk = await fetch(SUPABASE_URL + '/rest/v1/rpc/bid_war_create_from', {
      method: 'POST', headers: svcHeaders(SERVICE),
      body: JSON.stringify({ p_initiator: userId, p_opponent: opponentId, p_records: chosen, p_mode: mode }),
    });
    const war = await mk.json();
    if (!mk.ok) {
      res.status(400).json({ error: (war && (war.message || war.hint)) || 'Could not start that war' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json(war);
  } catch (e) {
    res.status(500).json({ error: 'Could not start that Search Snipe: ' + String((e && e.message) || e) });
  }
}
