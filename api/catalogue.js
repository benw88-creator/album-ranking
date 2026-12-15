// /api/catalogue — Deezer, wearing the Spotify Web API's response shape.
//
// ---------------------------------------------------------------------------
// Why this exists
// ---------------------------------------------------------------------------
// "Spotify Content" is defined in the Developer Terms as "any content, data,
// information or material made available through the Spotify Platform ...
// cover art, musical works, podcasts, artist biographies, song lyrics,
// METADATA, playlists". Album names and artist names are Spotify Content.
//
// That single definition is what keeps four separate clauses live no matter
// how much artwork gets moved:
//
//   - "Do not create a game, including trivia quizzes."
//   - "Do not create any product or service which is integrated with streams
//      or content from another service."
//   - "Do not analyze the Spotify Content ... creating new or derived
//      listenership metrics ... or building profiles of users."
//   - "Do not store Spotify Content indefinitely." (Local caching is limited
//      to TEMPORARY caching of metadata and cover art.)
//
// VINALL is a ranking app. It has games, it computes Taste Match across
// people, and it must remember what you rated forever - those are not
// features that can be trimmed to fit, they are the product. So the only
// coherent answer is that the metadata stops being Spotify's.
//
// None of those clauses has a "unless you receive Spotify's written approval"
// carve-out. The games one especially: ringtones have that escape hatch,
// mimicking a core experience has it, trivia quizzes do not. There is nothing
// to ask for.
//
// ---------------------------------------------------------------------------
// Why it mimics Spotify's shape instead of changing the client
// ---------------------------------------------------------------------------
// index.html funnels every catalogue request through one function,
// spotifyGet(path), and reads Spotify's field names at a few dozen call
// sites. Rewriting those is a large diff across a 1.2MB single file with no
// tests, for no behaviour change. Emitting Spotify's shape from Deezer's data
// makes the switch one constant, and makes reverting it one constant too.
//
// The shape is a translation for compatibility, not an attempt to pass
// anything off as Spotify's - nothing here calls Spotify or claims to be it.
//
// ---------------------------------------------------------------------------
// Legacy ids
// ---------------------------------------------------------------------------
// Every record already in somebody's crate is keyed by a Spotify base62 id,
// and Deezer has never heard of it. Those ids stay as opaque keys - name,
// artist and artwork are already stored on the record, so ratings, the
// Collection and Certification keep working untouched. When a legacy album
// page is opened the client passes ?name=&artist= and this resolves it by
// name instead. New records get Deezer's numeric ids.
//
// That is what makes this a switch rather than a migration: no table is
// re-keyed and nobody's crate is rewritten.

const UA = 'VINALL/1.0 (+https://vinall.xyz)';
const WEEK = 'public, s-maxage=604800, stale-while-revalidate=86400';
const DAY  = 'public, s-maxage=86400, stale-while-revalidate=3600';
/* For any response carrying a Deezer preview url. Those are SIGNED and live
   about ten minutes (?hdnea=exp=<unix>), so a cache longer than that serves
   links that 403 — and deliberately NO stale-while-revalidate, because
   serving a stale copy here means serving an expired signature, which is
   precisely the failure. Four minutes leaves every url at least five of its
   ten remaining when it reaches somebody. */
const CLIP = 'public, s-maxage=240';

/* K1: Deezer allows about 50 requests per 5 s per IP and answers over it
   with HTTP 200 + error code 4 ("Quota limit exceeded"). One discography is
   up to 41 calls (the list + 40 album lookups), so a cold load asking for a
   few at once spent the quota and the list call came back 502. Calls from
   this instance are now paced under the limit; a quota answer waits and is
   tried again; one that still cannot get through throws `busy`, which the
   handler answers with 429 + Retry-After — the client's catalogue queue
   already pauses every call and retries on exactly that.
   ponytail: per-instance window; instances sharing an egress IP can still
   meet the quota, which the retry and the 429 absorb. */
const DZ_WINDOW = 5000, DZ_MAX = 45, DZ_WAIT = 3000, _dzAt = [];
const pause = ms => new Promise(r => setTimeout(r, ms));
function busyError() { const e = new Error('deezer busy'); e.busy = true; return e; }
async function dzSlot() {
  const start = Date.now();
  for (;;) {
    const now = Date.now();
    while (_dzAt.length && now - _dzAt[0] >= DZ_WINDOW) _dzAt.shift();
    if (_dzAt.length < DZ_MAX) { _dzAt.push(now); return; }
    const wait = _dzAt[0] + DZ_WINDOW - now + 5;
    if (now + wait - start > DZ_WAIT) throw busyError();
    await pause(wait);
  }
}
async function dz(path) {
  for (let attempt = 0; ; attempt++) {
    await dzSlot();
    const r = await fetch('https://api.deezer.com' + path, { signal: AbortSignal.timeout(8000), headers: { 'User-Agent': UA } });
    let j = null, busy = r.status === 429 || r.status >= 500;
    if (r.ok) {
      j = await r.json();
      busy = !!(j && j.error && (j.error.code === 4 || /quota/i.test(j.error.message || '')));
    }
    if (busy && attempt < 2) { await pause(800 * (attempt + 1) + Math.random() * 400); continue; }
    if (busy) throw busyError();
    if (!r.ok) throw new Error('deezer ' + r.status);
    if (j && j.error) throw new Error('deezer ' + (j.error.type || 'error'));
    return j;
  }
}

// Titles that are not a studio record however Deezer types them.
// `demos` and `sessions` only count at the END or in brackets — see the note
// on RE_OTHER in _artists.js. Matching them anywhere dropped "Demos Before
// Prom" out of a discography with nothing anywhere saying it had.
const NOT_STUDIO = /\b(live|unplugged|in concert|at the|karaoke|tribute|instrumental|remix(es|ed)?|commentary|b-?sides|rarities|greatest hits|best of|the collection|anthology|box ?set)\b|\((demos?|sessions?)\)|\b(demos?|sessions?)\s*$/i;

const loose = s => String(s || '')
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/\([^)]*\)|\[[^\]]*\]/g, '')
  .replace(/[^a-z0-9]+/g, '');

// Deezer gives four fixed cover sizes; Spotify's consumers expect a widest-first
// images array, which is what index.html reads as images[0].url.
function images(o) {
  return [
    o.cover_xl && { url: o.cover_xl, width: 1000, height: 1000 },
    o.cover_big && { url: o.cover_big, width: 500, height: 500 },
    o.cover_medium && { url: o.cover_medium, width: 250, height: 250 }
  ].filter(Boolean);
}

function albumLite(a) {
  return {
    id: String(a.id),
    name: a.title,
    // `_kind` when the discography path has classified it properly, and
    // record_type otherwise. The client prints an "EP" chip off this, so it
    // must never be a guess dressed as a fact — album_type stays the coarse
    // Spotify-shaped field every existing caller reads, and `kind` is the new
    // precise one.
    album_type: (a.record_type === 'single' ? 'single' : a.record_type === 'compilation' ? 'compilation' : 'album'),
    kind: a._kind || null,
    kind_confident: a._confident === undefined ? null : !!a._confident,
    total_tracks: a.nb_tracks || a._tracks || 0,
    // Deezer's own fan count for the release: the popularity signal the
    // favourite-artist strip orders by. Absent on some paths; 0 means unknown.
    fans: a.fans || 0,
    release_date: a.release_date || '',
    images: images(a),
    artists: a.artist ? [{ id: String(a.artist.id), name: a.artist.name }] : [],
    // external_urls.spotify is the field name the client already reads; `link`
    // is the honest one. Both carry the DEEZER url.
    external_urls: { spotify: a.link || '' },
    link: a.link || '',
    uri: 'deezer:album:' + a.id,
    source: 'deezer'
  };
}

function trackItem(t, i, artistFallback) {
  return {
    id: String(t.id),
    name: t.title_short || t.title,
    duration_ms: (t.duration || 0) * 1000,
    track_number: t.track_position || (i + 1),
    disc_number: t.disk_number || 1,
    preview_url: t.preview || null,          // Deezer ships the clip with the tracklist
    artists: [{ id: String((t.artist && t.artist.id) || ''), name: (t.artist && t.artist.name) || artistFallback || '' }],
    uri: 'deezer:track:' + t.id
  };
}

async function pickAlbum(name, artist) {
  const q = (artist ? artist + ' ' : '') + name;
  const found = await dz('/search/album?limit=15&q=' + encodeURIComponent(q));
  const wa = loose(name), war = loose(artist);
  let best = null, bs = 0;
  for (const r of (found.data || [])) {
    const t = loose(r.title), a = loose(r.artist && r.artist.name);
    let s = 0;
    if (t === wa) s += 5; else if (t.startsWith(wa) || wa.startsWith(t)) s += 3; else continue;
    if (!war) s += 1;
    else if (a === war) s += 3;
    else if (a.includes(war) || war.includes(a)) s += 2;
    else continue;
    if (s > bs) { bs = s; best = r; }
  }
  return best;
}

async function fullAlbum(id) {
  const a = await dz('/album/' + encodeURIComponent(id));
  const out = albumLite(a);
  out.genres = ((a.genres && a.genres.data) || []).map(g => g.name);
  out.label = a.label || '';
  out.tracks = {
    items: ((a.tracks && a.tracks.data) || []).map((t, i) => trackItem(t, i, a.artist && a.artist.name)),
    total: a.nb_tracks || 0
  };
  return out;
}

import { cors } from './_cors.js';
import { limited, clientIp } from './_limit.js';
// The one search ranker, shared with the app (assets/search-rank.js sets globalThis.SearchRank).
import '../assets/search-rank.js';
const SR = globalThis.SearchRank;
// The Song Rush matcher (assets/songmatch.js sets globalThis.SongMatch).
import '../assets/songmatch.js';
const SM = globalThis.SongMatch;
import { spotifyMatch } from './_spotify-match.js';
import { suggest, upcs } from './_suggest.js';
import { musickitToken } from './_musickit.js';
import {
  pickArtist, classifyRelease, dedupeReleases, countsForCompletion, dedupeArtists, rankArtists,
} from './_artists.js';

/* Artist audience sizes for song-search ranking (see rankTracks). nb_fan is a
   public count with no signature in it, so it can live as long as the warm
   instance does — a day here — and a repeat search spends nothing on it. */
const FANS = new Map();
// Capped at FANS_WAIT: whatever has answered by then is used and the rest
// rank on the track alone, so a slow Deezer never makes the search slow.
const FANS_WAIT = 700;
async function fansFor(ids) {
  const now = Date.now(), out = {};
  const all = Promise.all(ids.map(async (id) => {
    const c = FANS.get(id);
    if (c && now - c.at < 86400000) { out[id] = c.n; return; }
    try {
      const a = await dz('/artist/' + id);
      const n = (a && a.nb_fan) || 0;
      FANS.set(id, { n, at: now }); out[id] = n;
    } catch (e) { /* ranks on the track alone, never a failed search */ }
  }));
  await Promise.race([all, new Promise(r => setTimeout(r, FANS_WAIT))]);
  return { ...out };
}

export default async function handler(req, res) {
  // Answers the preflight and stops. Must be first: the method checks below
  // would 405 an OPTIONS, and three of these routes have one.
  if (cors(req, res)) return;
  if (limited(res, 'cat:' + clientIp(req), 300, 60000)) return;
  const q = req.query || {};
  const path = String(q.path || '');
  // Spotify data-download matching lives here rather than in its own route:
  // Vercel Hobby caps a project at twelve functions.
  if (path === 'spotify-match') return spotifyMatch(req, res);
  if (path === 'musickit-token') return musickitToken(req, res);
  try {
    // ---- album -----------------------------------------------------------
    // /api/catalogue?path=album&id=<deezer id>
    // /api/catalogue?path=album&id=<legacy spotify id>&name=..&artist=..
    if (path === 'album') {
      const id = String(q.id || '');
      const numeric = /^\d+$/.test(id);
      let dzId = numeric ? id : null;
      if (!dzId) {
        if (!q.name) { res.status(400).json({ error: { status: 400, message: 'name required to resolve a legacy id' } }); return; }
        const m = await pickAlbum(String(q.name), String(q.artist || ''));
        if (!m) { res.setHeader('Cache-Control', DAY); res.status(404).json({ error: { status: 404, message: 'not found' } }); return; }
        dzId = m.id;
      }
      const out = await fullAlbum(dzId);
      out.legacy_id = numeric ? null : id;      // so the client keeps its key
      // CLIP, not WEEK, and this is the whole reason CLIP exists. Everything
      // else about an album is immutable and cached for a week; the
      // preview_url on each track is not — Deezer signs it with an expiry
      // about ten minutes out (?hdnea=exp=...), after which it 403s. Cached
      // for a week, every record in the app went silent ten minutes after
      // somebody first opened it and stayed silent for seven days.
      res.setHeader('Cache-Control', CLIP);
      res.status(200).json(out);
      return;
    }

    // ---- search hints for the Apple build (1.0.1 build 5) ----------------
    // Apple's Search API matches whole words only and its index misses some
    // releases a lookup can find. The app asks this for the few best NAMES
    // (title + artist, text only: no Deezer image, id or link reaches the
    // Apple build) and resolves each to Apple's own record on the device.
    if (path === 'hints') {
      const term = String(q.q || '').slice(0, 120).trim();
      if (!term) { res.status(400).json({ error: { status: 400, message: 'q required' } }); return; }
      // api/_suggest.js: Apple chart + Deezer names/barcodes, ranked by popularity (build 6). Build 5 reads name/artist/album/kind only.
      const out = await suggest({ term, type: String(q.type || 'album') === 'track' ? 'track' : 'album', dz, SR, UA });
      // Without the chart (cold instance, feed slow) the answer is kept a minute, not six hours.
      res.setHeader('Cache-Control', out.chart ? 'public, s-maxage=21600, stale-while-revalidate=3600' : 'public, s-maxage=60');
      res.status(200).json(out);
      return;
    }

    // ---- barcodes for records the app holds (Apple build artwork, build 6) ----
    if (path === 'upc') {
      const dzIds = String(q.dz || '').split(',').filter(x => /^\d{1,12}$/.test(x)).slice(0, 25);
      let names = [];
      try { names = JSON.parse(String(q.na || '[]')); } catch (e) { names = []; }
      names = (Array.isArray(names) ? names : []).filter(x => Array.isArray(x) && x[0]).slice(0, 10).map(x => [String(x[0]).slice(0, 200), String(x[1] || '').slice(0, 200)]);
      if (!dzIds.length && !names.length) { res.status(400).json({ error: { status: 400, message: 'dz or na required' } }); return; }
      const out = await upcs({ dzIds, names, dz, pickAlbum });
      // A barcode never changes: a week at the edge, shared by every device. Not when a lookup failed.
      res.setHeader('Cache-Control', out.failed ? 'no-store' : WEEK);
      res.status(200).json(out);
      return;
    }

    // ---- search ----------------------------------------------------------
    if (path === 'search') {
      const term = String(q.q || '').slice(0, 200);
      // Deezer's limit is generous; Spotify dev mode caps at 10, and the
      // client already assumes small pages, so this keeps the same feel.
      const limit = Math.min(parseInt(q.limit, 10) || 10, 25);
      if (!term) { res.status(400).json({ error: { status: 400, message: 'q required' } }); return; }
      const type = String(q.type || 'album');
      const out = {};
      if (/album/.test(type)) {
        const j = await dz('/search/album?limit=' + Math.max(limit, 25) + '&q=' + encodeURIComponent(term));   // same one call, more to rank
        /* Ranked by the shared ranker (assets/search-rank.js): Deezer's album
           order mixed singles and namesakes in. Popularity is Deezer's order,
           plus artist audiences when every one is already cached. */
        /* Only audiences ALREADY cached on this instance (FANS, filled by song
           searches): fetching them here measured +150-800 ms and twice the
           Deezer calls per uncached album search. All or nothing, as below. */
        const raw = j.data || [];
        const aids = [...new Set(raw.slice(0, 12).map(a => a.artist && a.artist.id).filter(Boolean))].slice(0, 8);
        const now = Date.now(), afans = {};
        aids.forEach((id) => { const c = FANS.get(id); if (c && now - c.at < 86400000) afans[id] = c.n; });
        const allFans = aids.length > 0 && aids.every(id => id in afans);
        const ranked = SR.rank(raw.map(a => ({ a, title: a.title, artist: a.artist && a.artist.name, kind: a.record_type,
          fans: allFans && a.artist ? (afans[a.artist.id] || 0) : null })), term, { kind: 'album' }).map(x => x.a);
        const items = ranked.slice(0, limit).map(albumLite);
        // Deezer's album SEARCH carries no release_date — only /album/{id}
        // does — so search results had no year at all, and VINALL prints the
        // year beside every record it suggests. The top few are enriched in
        // parallel: one extra call each, only for what somebody will actually
        // look at, and the whole response is edge-cached per query so a repeat
        // of the same search costs nothing.
        await Promise.all(items.slice(0, 6).map(async (a) => {
          try {
            const d = await dz('/album/' + a.id);
            if (d && d.release_date) a.release_date = d.release_date;
          } catch (e) { /* a year is worth one try, never a failed search */ }
        }));
        out.albums = { items, total: j.total || 0 };
      }
      if (/track/.test(type)) {
        /* THE TRACK BRANCH DID NOT EXIST, so `searchItems(q, 'song')` — the
           only way into "push a song to For You" — asked for `type=track`, got
           `{}` back, read `data.tracks` as undefined and printed "No results"
           for every query ever typed into it. The feature has never worked
           since the catalogue moved.

           Deezer's own relevance order is NOT always right — "Fancy" led with
           Iggy Azalea over Drake — so results are re-ranked by rankTracks
           (title match first, then track and artist popularity). It also needs DEDUPING: the
           same recording comes back off a single, an album and a deluxe, and a
           picker showing one song four times is a picker nobody trusts. Keyed
           on artist+title with `rank` — Deezer's popularity field — deciding
           the winner, which is the same rule `nb_fan` plays for artists. */
        const j = await dz('/search/track?limit=50&q=' + encodeURIComponent(term));
        const byKey = new Map();
        (j.data || []).forEach((t) => {
          if (!t || !t.id || !t.title) return;
          const k = loose((t.artist && t.artist.name) || '') + '|' + loose(t.title);
          const ex = byKey.get(k);
          if (!ex || (t.rank || 0) > (ex.rank || 0)) byKey.set(k, t);
        });
        // A first pass without audiences picks whose audience is worth asking
        // about: the artists of the strongest few matches, at most eight
        // parallel lookups, each cached.
        /* The shared ranker (assets/search-rank.js), 2026-12-07: rankTracks let
           an exact title win however obscure ("sick" led with a 400k-rank
           "Sick" over SICKO MODE at 885k); popularity now weighs in, most for
           a short single word, and an artist + title query still wins outright. */
        const asItem = (t, f) => ({ t, title: t.title, artist: t.artist && t.artist.name, album: t.album && t.album.title,
          pop: t.rank || 0, fans: f ? (f[t.artist && t.artist.id] || 0) : null });
        let ranked = SR.rank([...byKey.values()].map(t => asItem(t)), term).map(x => x.t);
        const ids = [...new Set(ranked.slice(0, 10).map(t => t.artist && t.artist.id).filter(Boolean))].slice(0, 8);
        // All or nothing: one artist missing would count as zero fans and sink
        // exactly the big name whose lookup happened to be slow.
        const fans = await fansFor(ids);
        if (ids.every(id => id in fans)) ranked = SR.rank(ranked.map(t => asItem(t, fans)), term).map(x => x.t);
        out.tracks = {
          items: ranked.slice(0, limit).map(t => ({
            id: String(t.id),
            name: t.title,
            duration_ms: (t.duration || 0) * 1000,
            preview_url: t.preview || '',
            artists: t.artist ? [{ id: String(t.artist.id), name: t.artist.name }] : [],
            album: t.album ? {
              id: String(t.album.id), name: t.album.title,
              images: [
                t.album.cover_xl && { url: t.album.cover_xl, width: 1000, height: 1000 },
                t.album.cover_big && { url: t.album.cover_big, width: 500, height: 500 },
                t.album.cover_medium && { url: t.album.cover_medium, width: 250, height: 250 },
              ].filter(Boolean),
            } : { id: '', name: '', images: [] },
            external_urls: { spotify: t.link || '' },
            link: t.link || '',
            uri: 'deezer:track:' + t.id,
            source: 'deezer',
          })),
          total: j.total || 0,
        };
      }
      if (/artist/.test(type)) {
        /* DEEZER RETURNS THESE IN ITS OWN ORDER AND FILES SEVERAL ARTISTS UNDER
           ONE NAME. Searching "Drake" put four different Drakes above the one
           everybody meant — the same defect pickArtist exists to stop, on the
           surface where a person is the one choosing. So the search results go
           through the SAME dedupe and the SAME ranking: exact normalised name
           first, then prefix, then substring, and `nb_fan` decides among
           equals (277,980 against 395 for the two Steve Lacys).

           `keepAll` is the one difference from pickArtist: a resolver may
           refuse everything, a search box may not. A result that matched
           nothing sorts to the bottom on fans rather than disappearing. */
        const j = await dz('/search/artist?limit=' + Math.max(limit, 20) + '&q=' + encodeURIComponent(term));
        const ranked = rankArtists(j.data || [], term, { keepAll: true });
        out.artists = {
          items: ranked.slice(0, limit).map(r => ({
            id: String(r.artist.id), name: r.artist.name, source: 'deezer',
            fans: r.artist.nb_fan || 0, match: r.how,
            images: [r.artist.picture_xl && { url: r.artist.picture_xl, width: 1000, height: 1000 }].filter(Boolean)
          })),
          total: j.total || 0
        };
      }
      /* A TRACK RESULT CARRIES SIGNED PREVIEW URLS (?hdnea=exp=…), which live
         about ten minutes — so a track search cannot take the day-long cache
         the album and artist searches do. A url with a signature in it is a
         credential, not metadata. */
      res.setHeader('Cache-Control', /track/.test(type) ? CLIP : DAY);
      res.status(200).json(out);
      return;
    }

    // ---- one track ---------------------------------------------------------
    // Community Choice stores a Deezer track id and an offset into that
    // track's clip, never the clip url — the url is signed and dies in about
    // ten minutes. So playing a pick means asking for this exact recording
    // again, and an exact id is the only way to be sure the offset lands on
    // the same audio somebody chose; a search by name could return a
    // different pressing with a different clip.
    //
    // `contributors` is the honest source for "whose part is it" on a
    // feature, and it is incomplete (SICKO MODE credits Travis Scott alone),
    // which is why the client also reads `(feat. …)` and accepts a typed name.
    if (path === 'track') {
      const id = String(q.id || '');
      if (!/^\d{1,20}$/.test(id)) { res.status(400).json({ error: { status: 400, message: 'numeric track id required' } }); return; }
      const t = await dz('/track/' + id);
      res.setHeader('Cache-Control', CLIP);
      res.status(200).json({
        id: String(t.id),
        name: t.title_short || t.title,
        title: t.title,
        duration_ms: (t.duration || 0) * 1000,
        preview_url: t.preview || null,
        artists: (t.contributors && t.contributors.length ? t.contributors : (t.artist ? [t.artist] : []))
          .map(a => ({ id: String(a.id), name: a.name, role: a.role || 'Main' })),
        album: t.album ? { id: String(t.album.id), name: t.album.title, images: images(t.album) } : null,
        link: t.link || '',
        source: 'deezer'
      });
      return;
    }

    // ---- artist ----------------------------------------------------------
    if (path === 'artist') {
      let aid = String(q.id || '');
      // A legacy Spotify artist id resolves by name here exactly as it does
      // for an album and for the discography below. This branch was the one
      // that did not, so a fav_artist saved before the catalogue moved was
      // handed to Deezer as a base62 string, dz() threw, and the artist hero
      // lost its background to a 502 that named nothing useful.
      if (!/^\d+$/.test(aid)) {
        if (!q.name) { res.status(400).json({ error: { status: 400, message: 'name required to resolve a legacy artist id' } }); return; }
        // RANKED, not `.find`. Deezer files two artists under the exact string
        // "Steve Lacy" — 395 fans and 277,980 — and first-hit-wins took the
        // wrong one, which put somebody else's photograph on the hero and
        // somebody else's records in the completion list, with no error
        // anywhere. See api/_artists.js.
        const fa = await dz('/search/artist?limit=20&q=' + encodeURIComponent(String(q.name)));
        const picked = pickArtist(fa.data || [], String(q.name));
        picked.log.forEach(l => console.log('[catalogue:artist] ' + l));
        const hitA = picked.artist;
        // No match is a real answer: an artist with no picture, which the
        // caller already handles. It is not an error and must not gate the page.
        if (!hitA) {
          res.setHeader('Cache-Control', DAY);
          res.status(200).json({ id: aid, name: String(q.name), source: 'deezer', images: [], external_urls: { spotify: '' } });
          return;
        }
        aid = String(hitA.id);
      }
      const a = await dz('/artist/' + encodeURIComponent(aid));
      res.setHeader('Cache-Control', WEEK);
      res.status(200).json({
        id: String(a.id), name: a.name, source: 'deezer',
        images: [a.picture_xl && { url: a.picture_xl, width: 1000, height: 1000 }].filter(Boolean),
        external_urls: { spotify: a.link || '' }
      });
      return;
    }

    // ---- popular artists -------------------------------------------------
    // Deezer's own chart. The minigames needed a "pick one of these" list to
    // stand beside typing a name, and the alternative was baking one — which
    // would be a hand-maintained list of who is popular, wrong within a
    // season and wrong in a way nobody would notice.
    //
    // Cached for a DAY rather than a week: a chart that is a week stale is a
    // chart, but the whole point of it is being current.
    if (path === 'chart-artists' && q.source === 'apple') {
      /* The Apple build (assets/apple.js). Apple's UK most-played albums feed,
         from its public marketing RSS, folded to artists in chart order. The
         feed sends no CORS header, so it comes through here; it is not the
         rate-limited Search API. It carries no artist photographs, and the
         app draws a placeholder for a name with no picture. */
      const limit = Math.min(parseInt(q.limit, 10) || 24, 50);
      const r = await fetch('https://rss.marketingtools.apple.com/api/v2/gb/music/most-played/100/albums.json',
        { signal: AbortSignal.timeout(8000), headers: { 'User-Agent': UA } });
      if (!r.ok) throw new Error('apple rss ' + r.status);
      const j = await r.json();
      const seen = new Set(), items = [];
      for (const a of ((j.feed && j.feed.results) || [])) {
        if (!a.artistId || seen.has(a.artistId)) continue;
        seen.add(a.artistId);
        items.push({ id: 'am' + a.artistId, name: a.artistName, fans: 0, images: [] });
        if (items.length >= limit) break;
      }
      res.setHeader('Cache-Control', DAY);
      res.status(200).json({ items, source: 'apple' });
      return;
    }

    if (path === 'chart-artists') {
      const limit = Math.min(parseInt(q.limit, 10) || 24, 50);
      // `genre` is a Deezer genre id (digits only, so nothing else can reach the URL); 0 = the overall chart.
      const genre = /^\d{1,4}$/.test(String(q.genre || '')) ? String(q.genre) : '0';
      const j = await dz('/chart/' + genre + '/artists?limit=' + limit);
      // Through the same dedupe as everything else, so the list cannot show
      // one artist twice under two ids.
      const { artists, merges } = dedupeArtists(j.data || []);
      merges.forEach(m => console.log('[catalogue:chart-artists] merged ' + JSON.stringify(m)));
      res.setHeader('Cache-Control', DAY);
      res.status(200).json({
        items: artists.map(a => ({
          id: String(a.id), name: a.name, fans: a.nb_fan || 0,
          images: [a.picture_medium && { url: a.picture_medium, width: 250, height: 250 }].filter(Boolean),
        })),
      });
      return;
    }

    // ---- artist songs (Song Rush) -----------------------------------------
    // Every song an artist is the main artist on, one entry per song, most
    // popular first, TEXT ONLY: no previews (signed credentials) and no
    // images, so the answer can sit in the edge cache for a week. Titles are
    // folded into one per song by the same matcher the game marks answers
    // with (assets/songmatch.js). Sources: the artist's top 100 (popularity
    // order) unioned with the tracklists of their albums, EPs and singles,
    // studio releases first, at most SONGS_ALBUMS lookups so one cold artist
    // stays under Deezer's 50-per-5s quota. A list built with failed lookups
    // is cached five minutes, not a week. Never an Apple id: a non-numeric id
    // resolves by name, as the discography does.
    if (path === 'artist-songs') {
      const name = String(q.name || '').slice(0, 120);
      let id = String(q.id || '');
      if (!/^\d{1,20}$/.test(id)) {
        if (!name) { res.status(400).json({ error: { status: 400, message: 'name or numeric id required' } }); return; }
        const f = await dz('/search/artist?limit=20&q=' + encodeURIComponent(name));
        const hit = pickArtist(f.data || [], name).artist;
        if (!hit) { res.setHeader('Cache-Control', DAY); res.status(200).json({ artist: null, songs: [], total: 0 }); return; }
        id = String(hit.id);
      }
      const SONGS_ALBUMS = 32, BATCH = 8;
      const [art, top, albs] = await Promise.all([
        dz('/artist/' + id), dz('/artist/' + id + '/top?limit=100'), dz('/artist/' + id + '/albums?limit=100'),
      ]);
      const mine = t => t && t.artist && String(t.artist.id) === id;
      const SKIP = /^(intro|outro|interlude|skit|prelude|untitled|hidden track|bonus track)$|\bskit\b|\bcommentary\b|\bvoice ?memo\b/i;
      const pool = new Map();   // raw title -> best popularity
      let order = 0;
      const take = (t, topAt) => {
        const title = t.title_short || t.title || '';
        const clean = SM.clean(title);
        if (!clean || SKIP.test(clean)) return;
        const pop = topAt != null ? 1e9 - topAt : (t.rank || 0);
        const prev = pool.get(title);
        if (!prev || prev.pop < pop) pool.set(title, { pop, n: prev ? prev.n : order++ });
      };
      (top.data || []).forEach((t, i) => {
        const credited = mine(t) || (t.contributors || []).some(c => String(c.id) === id && /main/i.test(c.role || 'Main'));
        if (credited) take(t, i);
      });
      const rel = (albs.data || []).filter(a => !NOT_STUDIO.test(a.title || '') && a.record_type !== 'compilation');
      const rankType = a => (a.record_type === 'album' ? 0 : a.record_type === 'ep' ? 1 : 2);
      rel.sort((a, b) => rankType(a) - rankType(b) || (b.fans || 0) - (a.fans || 0));
      const heads = rel.slice(0, SONGS_ALBUMS);
      let degraded = false;
      for (let i = 0; i < heads.length; i += BATCH) {
        const got = await Promise.all(heads.slice(i, i + BATCH).map(a =>
          dz('/album/' + a.id + '/tracks?limit=200').catch(() => { degraded = true; return null; })));
        got.forEach(j => ((j && j.data) || []).forEach(t => { if (mine(t)) take(t, null); }));
      }
      const ranked = [...pool.entries()].sort((a, b) => b[1].pop - a[1].pop || a[1].n - b[1].n).map(e => e[0]);
      const songs = SM.dedupe(ranked);
      res.setHeader('Cache-Control', degraded ? 'public, s-maxage=300' : WEEK);
      res.status(200).json({
        artist: { id: String(art.id), name: art.name },
        songs, total: songs.length, releases: heads.length, degraded, source: 'deezer',
      });
      return;
    }

    // ---- artist albums (the Completion list) -----------------------------
    if (path === 'artist-albums') {
      let id = String(q.id || '');
      // A legacy SPOTIFY artist id means nothing to Deezer, and every artist
      // in a crate from before the catalogue moved carries one. Without this
      // the discography 404s, the Completion list comes back empty, and every
      // record you have already rated reads as unrated. So the caller sends
      // the artist name too and it is resolved the same way a legacy album is.
      if (!/^\d+$/.test(id)) {
        if (!q.name) { res.status(400).json({ error: { status: 400, message: 'name required to resolve a legacy artist id' } }); return; }
        // Same ranking as the artist path — a discography resolved to the
        // wrong one of two identically named artists is the worse half of
        // that bug, because it silently reports records as unrated.
        const f = await dz('/search/artist?limit=20&q=' + encodeURIComponent(String(q.name)));
        const picked = pickArtist(f.data || [], String(q.name));
        picked.log.forEach(l => console.log('[catalogue:artist-albums] ' + l));
        const hit = picked.artist;
        if (!hit) { res.setHeader('Cache-Control', DAY); res.status(200).json({ items: [], total: 0 }); return; }
        id = String(hit.id);
      }
      const j = await dz('/artist/' + encodeURIComponent(id) + '/albums?limit=' + Math.min(parseInt(q.limit, 10) || 100, 100));
      let items = (j.data || []);
      // A list classified without some of its lookups is right enough to show
      // but must not sit in the edge cache for a week.
      let degraded = false;

      if (String(q.include_groups || 'album') === 'album') {
        /* THE TRACK COUNT IS THE EVIDENCE AND record_type IS ONLY A HINT.
           Measured on Travis Scott: `durag activity` is ONE TRACK AND THREE
           MINUTES and Deezer types it `album`, so the old
           `record_type === 'album'` filter put a single in the Completion
           list and asked somebody to go and rate it.

           /artist/{id}/albums does not carry nb_tracks — the field is simply
           absent — which is why nothing downstream could ever tell. So the
           cheap filters run first, and only the survivors are enriched.

           The cost is bounded and small: after dropping the singles and the
           live/remix/compilation titles by name, a big discography is a dozen
           or two releases, they go in parallel batches, the whole response is
           edge-cached for a week per artist, and a release whose lookup fails
           keeps its unconfident classification rather than disappearing. */
        const rough = items.filter((a) => {
          const c = classifyRelease(a);
          if (c.kind === 'single') return false;              // Deezer is right about these
          return countsForCompletion(c.kind) || !c.confident; // keep anything still in doubt
        }).filter(a => !NOT_STUDIO.test(a.title || ''));

        const ENRICH_CAP = 40, BATCH = 8;
        const heads = rough.slice(0, ENRICH_CAP);
        const full = new Map();
        for (let i = 0; i < heads.length; i += BATCH) {
          const slice = heads.slice(i, i + BATCH);
          const got = await Promise.all(slice.map(a =>
            dz('/album/' + a.id).catch(() => { degraded = true; return null; })));
          got.forEach((d, k) => { if (d && d.id) full.set(String(slice[k].id), d); });
        }

        const dropped = [];
        items = rough.filter((a) => {
          const d = full.get(String(a.id));
          const c = classifyRelease(d ? Object.assign({}, a, {
            nb_tracks: d.nb_tracks, duration: d.duration,
          }) : a);
          a._kind = c.kind;
          a._tracks = c.tracks;
          a._confident = c.confident;
          if (d && d.fans && !a.fans) a.fans = d.fans;
          if (!countsForCompletion(c.kind)) { dropped.push(a.title + ' — ' + c.kind + ' [' + c.why.join('; ') + ']'); return false; }
          return true;
        });
        if (dropped.length) console.log('[catalogue:artist-albums] dropped ' + dropped.length + ': ' + dropped.join(' | '));

        // One entry per work: a deluxe and its plain pressing are one record
        // somebody rates once.
        const dd = dedupeReleases(items);
        dd.merges.forEach(m => console.log('[catalogue:artist-albums] merged edition: kept ' + m.kept + ', dropped ' + m.dropped + ' (' + m.why + ')'));
        items = dd.releases;
      }
      res.setHeader('Cache-Control', degraded ? 'public, s-maxage=300' : WEEK);
      res.status(200).json({ items: items.map(albumLite), total: items.length });
      return;
    }

    res.status(400).json({ error: { status: 400, message: 'unknown path' } });
  } catch (e) {
    // Mirror Spotify's error envelope so the client's existing handling works.
    res.setHeader('Cache-Control', 'no-store');
    if (e && e.busy) {
      res.setHeader('Retry-After', '5');
      res.status(429).json({ error: { status: 429, message: 'catalogue busy, try again shortly' } });
      return;
    }
    res.status(502).json({ error: { status: 502, message: String((e && e.message) || e) } });
  }
}
