// FROZEN COPY of the For You ranking shipped in VINALL 1.00 (index.html on `main`, 5df4675). It exists only so the
// benchmark runs the old code against the new, not a description of it. Do not "improve" this file.
// Differences from the page, all forced by running outside a browser: plain data in, `Math.random` jitter (the
// eval swaps in a seeded generator), no `window.VinalListening` (the page's own fallback, norm(), is used).
export function norm(x) {
  return String(x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
}
// ---- buildContext (main:index.html ~39719): artist sums, genre counts, songs per album ----
export function legacyContext({ albums, songs, plays, picks }) {
  const ctx = { artist: {}, artistName: {}, genre: {}, owned: {}, plays: {}, ratedAlbum: {}, ratedSong: {}, seenAlbums: {}, songsByAlbum: {}, maxPlays: 1 };
  function addArtist(id, name, val) {
    const k = id || ('name:' + norm(name));
    ctx.artist[k] = ctx.artist[k] || { sum: 0, n: 0, name: name || '' };
    if (!ctx.artist[k].name && name) ctx.artist[k].name = name;
    ctx.artist[k].sum += val; ctx.artist[k].n++;
    const nk = norm(name);
    if (nk) { ctx.artistName[nk] = ctx.artistName[nk] || { sum: 0, n: 0 }; ctx.artistName[nk].sum += val; ctx.artistName[nk].n++; }
  }
  (albums || []).forEach((a) => {
    addArtist(a.artistId, a.artist, a.score || 0);
    if (a.genre) { const g = String(a.genre).toLowerCase(); ctx.genre[g] = (ctx.genre[g] || 0) + ((a.score || 0) >= 60 ? 2 : 1); }
    ctx.ratedAlbum[a.id] = true; ctx.ratedAlbum[norm(a.name) + '|' + norm(a.artist)] = true;
  });
  (songs || []).forEach((so) => {
    addArtist(so.artistId, so.artist, (so.score || 0) * 10);
    if (so.albumId) ctx.songsByAlbum[so.albumId] = (ctx.songsByAlbum[so.albumId] || 0) + 1;
  });
  // onboarding picks count as one 85 each when the artist has nothing else (main: remotePools)
  (picks || []).forEach((a) => { if (a && a.id && a.name && !ctx.artist[a.id]) addArtist(a.id, a.name, 85); });
  (plays || []).forEach((p) => { const k = norm(p.artist); ctx.plays[k] = (ctx.plays[k] || 0) + p.plays; });
  Object.keys(ctx.plays).forEach((k) => { if (ctx.plays[k] > ctx.maxPlays) ctx.maxPlays = ctx.plays[k]; });
  return ctx;
}
// ---- SIGNALS (main:index.html 39786-39878, verbatim logic) ----
export const SIGNALS = [
  { key: 'artist', weight: 3.0, score(c, ctx) { const a = ctx.artist[c.artistId] || ctx.artistName[norm(c.artist)]; if (!a || !a.n) return 0; const mean = a.sum / a.n, conf = Math.min(1, a.n / 4); return ((mean - 50) / 50) * conf; } },
  { key: 'partial', weight: 3.4, score(c, ctx) { const n = ctx.songsByAlbum[c.id] || 0; return n ? Math.min(1, n / 6) : 0; } },
  { key: 'pushed', weight: 1.8, score(c) { const b = Number(c.backers) || 0; return b ? Math.min(1, b / 5) : 0; } },
  { key: 'listening', weight: 2.2, score(c, ctx) { const n = ctx.plays[norm(c.artist)] || 0; if (!n) return 0; return Math.min(1, Math.log(1 + n) / Math.log(1 + ctx.maxPlays)); } },
  { key: 'genre', weight: 1.6, score(c, ctx) { if (!c.genre) return 0; const g = ctx.genre[String(c.genre).toLowerCase()] || 0; let top = 1; Object.keys(ctx.genre).forEach((k) => { if (ctx.genre[k] > top) top = ctx.genre[k]; }); return Math.min(1, g / top); } },
  { key: 'jitter', weight: 0.5, score() { return Math.random(); } },
  { key: 'collection', weight: 1.4, score(c, ctx) { return ctx.owned[c.id] ? 1 : 0; } },
  { key: 'community', weight: 1.2, score(c) { return c.communityScore == null ? 0 : Math.max(0, c.communityScore - 55) / 45; } },
  { key: 'fresh', weight: 0.7, score(c, ctx) { const y = parseInt(String(c.year || '').slice(0, 4), 10); if (!y) return 0; const age = new Date(ctx.now || Date.now()).getFullYear() - y; return age <= 0 ? 1 : Math.max(0, 1 - age / 12); } },
  { key: 'repeat', weight: -2.5, score(c, ctx) { const at = ctx.seenAlbums[c.id]; if (!at) return 0; return Math.max(0, 1 - ((Date.now() - at) / 86400000) / 30); } },
];
export function legacyRank(c, ctx) { let t = 0; for (const s of SIGNALS) t += s.weight * (s.score(c, ctx) || 0); return t; }
// ---- seeds (main: remotePools): the six best artists by RAW mean rating, always the same six ----
export function legacySeeds(ctx) {
  return Object.keys(ctx.artist)
    .map((k) => ({ k, name: ctx.artist[k].name, avg: ctx.artist[k].sum / ctx.artist[k].n }))
    .filter((a) => a.k.indexOf('name:') !== 0)
    .sort((a, b) => b.avg - a.avg).slice(0, 6);
}
