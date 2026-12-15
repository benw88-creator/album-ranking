/* ================================================================
   FOR YOU RANKING — the arithmetic behind which records For You offers. Pure: no DOM, no network, no storage,
   so the page and `scripts/foryou/eval.mjs` run the SAME code. `node scripts/foryou.selfcheck.mjs` holds it to account.

   Everything here is the person's own data (ratings, plays, picks, skips, "not for me") plus fields the catalogue
   already returns (artist, genre, year). No provider, no key, nothing leaves the device.

   What it adds over the 1.00 signals:
     artist     z-scored against the person's OWN scale, recency-weighted, shrunk by how few ratings there are
                (1.00 read the raw mean, so a generous rater's 80 looked like love and one 100 beat 28 x 88)
     genre      the same shrunk affinity per genre token, now fed: discography items carry `genres`
     adjacent   an artist credited on songs you rated highly but never rated yourself (zero network neighbours)
     skip       quick skips persist per artist and fade (1.00 forgot them when the tab closed)
     fatigue    an artist dealt a lot lately steps back, so the same six names do not own every session
     avoid      "not for me" and a confident dislike are absolute for discovery, not a small penalty
   plus seeded jitter, MMR diversification and seed selection that includes what you PLAY and what you PICKED.
   ================================================================ */
(function (root) {
  'use strict';
  var DAY = 864e5;

  function fold(s) {
    return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
      .replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '');
  }
  function clamp(x, lo, hi) { return Math.max(lo, Math.min(hi, x)); }
  /* "Drake, 21 Savage" / "Drake & 21 Savage" / "Drake feat. X" -> ["Drake", "21 Savage", "X"] */
  function credits(s) {
    return String(s || '').split(/\s*,\s+|\s+&\s+|\s+feat\.?\s+|\s+ft\.?\s+|\s+featuring\s+|\s+with\s+|\s+x\s+/i)
      .map(function (x) { return x.trim(); }).filter(Boolean);
  }
  /* "Hip-Hop/Rap" and "Rap/Hip Hop" are one genre: tokens, not strings. */
  function genreTokens(g) {
    return String(g || '').split(/[\/,;]+/).map(fold).filter(Boolean);
  }

  var DEFAULTS = {
    k: 6,   // phantom ratings at z=0: how much evidence an artist needs before it steers
    kg: 3,           // the same for a genre
    tau: 540,        // days: ratings fade with this time constant
    sdFloor: 8,      // never divide by less than this spread (a person who rates everything 85 has no scale)
    albumWeight: 3,  // an album rating counts as this many song ratings
    featShare: 0.35, // weight a rated song gives to the artists it merely features
    pickZ: 1,        // an artist you named at onboarding counts as this z...
    pickN: 2,        // ...from this many phantom ratings (so it starts at aff 0.25 and real ratings take over)
    hardFloor: 50,   // a confident low affinity only BANS an artist if their weighted mean score is below this (0-100); above it, the soft artist signal does the work
    avoidDays: 240,  // "not for me" lasts this long (half-life 120)
    skipHalf: 45,    // days
    shownHalf: 7,    // days
    seeds: 6, anchors: 3, collabSeeds: 2, // discography lookups per build: the same count 1.00 spent
  };
  function cfg(o) { var c = {}, k; for (k in DEFAULTS) c[k] = DEFAULTS[k]; if (o) for (k in o) c[k] = o[k]; return c; }

  /* ---- THE PROFILE ----------------------------------------------------------------------------------
     in:  albums [{artist, artistId, genre, year, score 0-100, t ms}]
          songs  [{artist (full credit), score 0-10, t ms}]
          plays  [{artist, plays}]          picks [name]
          avoid  {foldedArtist: {t}}        skips {foldedArtist: {n, t}}      shown {foldedArtist: {n, t}}
     out: {artists:{k:{name,aff,conf,n,plays,lp}}, feat:{k:{name,aff}}, genre:{token:aff}, mu, sd, avoid:{k:0..1}, ...} */
  function profile(inp, opts) {
    var c = cfg(opts), now = inp.now || Date.now();
    var albums = inp.albums || [], songs = inp.songs || [], A = {}, F = {}, G = {}, ageOf = function (t) { return Math.max(0, (now - (t || now)) / DAY); };
    var sum = 0, sq = 0, n = 0;
    albums.forEach(function (a) { var s = +a.score; if (isFinite(s)) { sum += s; sq += s * s; n++; } });
    songs.forEach(function (a) { var s = (+a.score) * 10; if (isFinite(s)) { sum += s; sq += s * s; n++; } });
    var mu = n ? sum / n : 60, sd = Math.max(c.sdFloor, n > 1 ? Math.sqrt(Math.max(0, sq / n - mu * mu)) : c.sdFloor);

    function art(name) {
      var k = fold(name); if (!k) return null;
      return A[k] || (A[k] = { name: name, k: k, sw: 0, sz: 0, sr: 0, n: 0, plays: 0, aff: 0, conf: 0, lp: 0, genres: {} });
    }
    var artistGenre = {};   // an artist's genre is whatever its rated records say (songs carry none)
    albums.forEach(function (r) {
      var cr = credits(r.artist), a = art(cr[0]); if (!a) return;
      var z = ((+r.score) - mu) / sd, w = c.albumWeight * Math.exp(-ageOf(r.t) / c.tau);
      a.sw += w; a.sz += w * z; a.sr += w * (+r.score); a.n++;
      genreTokens(r.genre).forEach(function (g) {
        a.genres[g] = (a.genres[g] || 0) + 1;
        var e = G[g] || (G[g] = { sw: 0, sz: 0 }); e.sw += w; e.sz += w * z;
      });
    });
    songs.forEach(function (r) {
      var cr = credits(r.artist), a = art(cr[0]); if (!a) return;
      var z = ((+r.score) * 10 - mu) / sd, w = Math.exp(-ageOf(r.t) / c.tau);
      a.sw += w; a.sz += w * z; a.sr += w * (+r.score) * 10; a.n++;
      cr.slice(1).forEach(function (nm) {
        var k = fold(nm); if (!k) return;
        var f = F[k] || (F[k] = { name: nm, sw: 0, sz: 0 }); f.sw += c.featShare * w; f.sz += c.featShare * w * z;
      });
    });
    // Songs inherit their primary artist's genres, so a record-less artist you rate by songs still teaches a genre.
    songs.forEach(function (r) {
      var a = A[fold(credits(r.artist)[0])]; if (!a) return;
      var z = ((+r.score) * 10 - mu) / sd, w = Math.exp(-ageOf(r.t) / c.tau);
      Object.keys(a.genres).forEach(function (g) {
        var e = G[g] || (G[g] = { sw: 0, sz: 0 }), share = a.genres[g] / Math.max(1, a.n);
        e.sw += w * Math.min(1, share) * 0.5; e.sz += w * Math.min(1, share) * 0.5 * z;
      });
    });
    // Artists the person NAMED: a stated taste. It seeds, and real ratings out-argue it.
    (inp.picks || []).forEach(function (p) {
      var a = art(p && p.name || p); if (!a) return;
      a.picked = true; a.sw += c.pickN; a.sz += c.pickN * c.pickZ; a.sr += c.pickN * 80;
    });
    var maxP = 1;
    (inp.plays || []).forEach(function (r) {
      var nm = credits(r.artist)[0], k = fold(nm); if (!k || !(r.plays > 0)) return;
      var a = A[k] || (A[k] = { name: nm, k: k, sw: 0, sz: 0, n: 0, plays: 0, aff: 0, conf: 0, lp: 0, genres: {} });
      a.plays += +r.plays; if (a.plays > maxP) maxP = a.plays;
    });
    Object.keys(A).forEach(function (k) {
      var a = A[k];
      a.aff = a.sw ? a.sz / (a.sw + c.k) : 0;
      a.conf = a.sw / (a.sw + c.k);
      a.lp = a.plays ? Math.log(1 + a.plays) / Math.log(1 + maxP) : 0;
    });
    Object.keys(F).forEach(function (k) { F[k].aff = F[k].sz / (F[k].sw + c.k); F[k].conf = F[k].sw / (F[k].sw + c.k); });
    var genre = {};
    Object.keys(G).forEach(function (g) { genre[g] = G[g].sz / (G[g].sw + c.kg); });

    // Negatives. An explicit "not for me" lasts avoidDays and fades; a confident low affinity avoids too.
    var avoid = {}, av = inp.avoid || {};
    Object.keys(av).forEach(function (k) {
      var d = ageOf(av[k].t);
      if (d < c.avoidDays) avoid[k] = Math.pow(0.5, d / (c.avoidDays / 2));
    });
    Object.keys(A).forEach(function (k) { var a = A[k]; if (a.n >= 2 && a.aff <= -0.4 && a.conf >= 0.4 && a.sr / a.sw < c.hardFloor) avoid[k] = Math.max(avoid[k] || 0, clamp(-a.aff, 0, 1)); });
    function decayed(map, half) {
      var o = {}; Object.keys(map || {}).forEach(function (k) { var e = map[k]; o[k] = (e.n || 0) * Math.pow(0.5, ageOf(e.t) / half); }); return o;
    }
    return { artists: A, feat: F, genre: genre, _G: G, mu: mu, sd: sd, avoid: avoid, nRatings: n, now: now, maxPlays: maxP,
      skip: decayed(inp.skips, c.skipHalf), shown: decayed(inp.shown, c.shownHalf), cfg: c };
  }

  /* ---- THE SIGNALS ----------------------------------------------------------------------------------
     Each scores a RECORD, 0..1 (negative ones are weighted negative; artist/genre/adjacent may be negative:
     disliked is evidence against). `ctx` is the For You context plus `ctx.fy` (the profile). */
  function lookup(c, ctx) { return ctx.fy && ctx.fy.artists[fold(credits(c.artist)[0])]; }
  var SIGNALS = [
    { key: 'artist', weight: 3.0, note: 'how you rate this artist, against your own scale',
      score: function (c, ctx) { var a = lookup(c, ctx); return a && a.sw ? clamp(a.aff, -1, 1) : 0; } },

    { key: 'partial', weight: 3.4, note: 'songs of it you have already rated',
      score: function (c, ctx) { var n = ctx.songsByAlbum[c.id] || 0; return n ? Math.min(1, n / 6) : 0; } },

    { key: 'pushed', weight: 1.8, note: 'other people pushed it',
      score: function (c) { var b = Number(c.backers) || 0; return b ? Math.min(1, b / 5) : 0; } },

    { key: 'listening', weight: 2.2, note: 'what you actually play',
      score: function (c, ctx) {
        var a = lookup(c, ctx); if (a && a.lp) return a.lp;
        var k = (root.VinalListening && root.VinalListening.keyOf) ? root.VinalListening.keyOf(c.artist, '').split('|')[0] : fold(c.artist);
        var n = (ctx.plays || {})[k] || 0; return n ? Math.min(1, Math.log(1 + n) / Math.log(1 + (ctx.maxPlays || n))) : 0;
      } },

    { key: 'genre', weight: 1.2, note: 'genres you rate highly',
      score: function (c, ctx) {
        var t = genreTokens(c.genre), best = null;
        t.forEach(function (g) { var v = ctx.fy && ctx.fy.genre[g]; if (v != null && (best == null || v > best)) best = v; });
        return best == null ? 0 : clamp(best, -1, 1);
      } },

    { key: 'adjacent', weight: 1.5, note: 'credited alongside artists you rate highly',
      score: function (c, ctx) {
        var k = fold(credits(c.artist)[0]), f = ctx.fy && ctx.fy.feat[k], a = ctx.fy && ctx.fy.artists[k];
        if (!f || (a && a.n)) return 0;                       // an artist you rated yourself is not adjacent, it is known
        return clamp(f.aff * 2, -1, 1);
      } },

    { key: 'jitter', weight: 0.5, note: 'a little noise, so the order is not fixed',
      score: function (c, ctx) { return jitterOf(c && c.id, ctx && ctx.seed); } },

    { key: 'collection', weight: 1.4, note: 'you own it and have never rated it',
      score: function (c, ctx) { return ctx.owned[c.id] ? 1 : 0; } },

    { key: 'community', weight: 1.2, note: 'how the community is scoring it',
      score: function (c) { return c.communityScore == null ? 0 : Math.max(0, c.communityScore - 55) / 45; } },

    { key: 'fresh', weight: 0.7, note: 'recent',
      score: function (c, ctx) {
        var y = parseInt(String(c.year || '').slice(0, 4), 10); if (!y) return 0;
        var age = new Date((ctx && ctx.now) || Date.now()).getFullYear() - y;
        return age <= 0 ? 1 : Math.max(0, 1 - age / 12);
      } },

    { key: 'repeat', weight: -2.5, note: 'shown before',
      score: function (c, ctx) {
        var at = (ctx.seenAlbums || {})[c.id]; if (!at) return 0;
        return Math.max(0, 1 - (((ctx.now || Date.now()) - at) / DAY) / 30);
      } },

    { key: 'fatigue', weight: -1.2, note: 'this artist has been dealt a lot lately',
      score: function (c, ctx) { var v = ctx.fy && ctx.fy.shown[fold(credits(c.artist)[0])]; return v ? Math.min(1, v / 4) : 0; } },

    { key: 'skip', weight: -2.0, note: 'you skipped this artist',
      score: function (c, ctx) { var v = ctx.fy && ctx.fy.skip[fold(credits(c.artist)[0])]; return v ? Math.min(1, v / 3) : 0; } },

    { key: 'avoid', weight: -6, note: 'you said not for me',
      score: function (c, ctx) { return (ctx.fy && ctx.fy.avoid[fold(credits(c.artist)[0])]) || 0; } },
  ];

  /* Same seed, same id -> same noise; a new seed (one per session) re-orders near-ties between visits. */
  function jitterOf(id, seed) {
    var h = (seed | 0) ^ 0x9e3779b9, str = String(id || '');
    for (var i = 0; i < str.length; i++) { h = Math.imul(h ^ str.charCodeAt(i), 0x85ebca6b); h ^= h >>> 13; }
    return ((h >>> 0) % 100000) / 100000;
  }
  function rank(c, ctx) {
    var t = 0; for (var i = 0; i < SIGNALS.length; i++) t += SIGNALS[i].weight * (SIGNALS[i].score(c, ctx) || 0);
    return t;
  }
  function explain(c, ctx) {
    return SIGNALS.map(function (s) { var v = s.score(c, ctx) || 0; return { key: s.key, raw: +v.toFixed(3), weighted: +(s.weight * v).toFixed(3), note: s.note }; })
      .filter(function (r) { return r.weighted !== 0; }).sort(function (a, b) { return Math.abs(b.weighted) - Math.abs(a.weighted); });
  }
  /* Is this artist off the table for discovery? (the filter; the `avoid` signal is the backstop) */
  function avoided(name, ctx) { return !!(ctx.fy && (ctx.fy.avoid[fold(credits(name)[0])] || 0) >= 0.25); }

  /* ---- DIVERSITY: greedy maximal marginal relevance over artist and genre. A record's penalty is how much of what
     it is (same artist, same genre) is already in the list, so six albums by one artist cannot lead a pool. */
  function diversify(list, opts) {
    var o = opts || {}, aw = o.artist == null ? 0.4 : o.artist, gw = o.genre == null ? 0.15 : o.genre;   // a point on the measured trade-off (docs/handover/FORYOU-1.01.md section 3)
    var pool = list.slice(), out = [], seenA = {}, seenG = {};
    while (pool.length) {
      var bi = 0, bs = -Infinity;
      for (var i = 0; i < Math.min(pool.length, 60); i++) {
        var x = pool[i], ak = fold(credits(x.artist)[0]), gt = genreTokens(x.genre);
        var gp = gt.length ? Math.max.apply(null, gt.map(function (g) { return seenG[g] || 0; })) : 0;
        var s = x._score - aw * (seenA[ak] || 0) - gw * gp;
        if (s > bs) { bs = s; bi = i; }
      }
      var p = pool.splice(bi, 1)[0], k = fold(credits(p.artist)[0]);
      seenA[k] = (seenA[k] || 0) + 1;
      genreTokens(p.genre).forEach(function (g) { seenG[g] = (seenG[g] || 0) + 1; });
      out.push(p);
    }
    return out;
  }

  /* ---- SEEDS: whose discographies to fetch this build. Same count as 1.00 (the Apple build's search budget is
     ~20 calls/min), but chosen from what you rate AND play AND picked, with the strongest always in and the rest
     drawn by strength so sessions do not all start from the same six names. rnd: () -> [0,1). */
  function seeds(prof, rnd, opts) {
    var c = cfg(opts), now = prof.now, list = [];
    Object.keys(prof.artists).forEach(function (k) {
      var a = prof.artists[k]; if (prof.avoid[k] >= 0.25) return;
      var s = Math.max(0, a.aff) * a.conf + 0.8 * a.lp * (a.n && a.aff < 0 ? 0.3 : 1) + (a.picked ? 0.3 : 0);
      if (s > 0.02) list.push({ k: k, name: a.name, strength: s, kind: a.n ? 'rated' : a.picked ? 'pick' : 'played' });
    });
    list.sort(function (x, y) { return y.strength - x.strength; });
    var collab = [];
    Object.keys(prof.feat).forEach(function (k) {
      var f = prof.feat[k], a = prof.artists[k];
      if ((a && a.n) || prof.avoid[k] >= 0.25) return;
      var s = Math.max(0, f.aff) * f.conf; if (s > 0.05) collab.push({ k: k, name: f.name, strength: s * 0.8, kind: 'collab' });
    });
    collab.sort(function (x, y) { return y.strength - x.strength; });
    var want = c.seeds - Math.min(c.collabSeeds, collab.length), main = list.slice(0, Math.min(c.anchors, want)), rest = list.slice(main.length);
    rest.forEach(function (x) { x._key = Math.pow(Math.max(1e-12, rnd ? rnd() : 0.5), 1 / Math.max(0.05, x.strength * x.strength)); });
    rest.sort(function (x, y) { return y._key - x._key; });
    return main.concat(rest.slice(0, want - main.length)).concat(collab.slice(0, c.collabSeeds));
  }

  /* A genre the catalogue reports for an artist's records (discography items carry one) teaches the profile that artist's
   genre when its own rated records did not say: most rated records carry none, and an artist you only NAMED carries none at
   all. It counts at half the artist's evidence, so a cold-start pick still leans toward its genre without out-arguing ratings. */
function noteArtistGenre(prof, artist, genre) {
  var a = prof.artists[fold(credits(artist)[0])], toks = genreTokens(genre);
  if (!a || !a.sw || !toks.length || Object.keys(a.genres).length) return false;
  toks.forEach(function (g) {
    a.genres[g] = 1;
    var e = prof._G[g] || (prof._G[g] = { sw: 0, sz: 0 }); e.sw += a.sw * 0.5; e.sz += a.sz * 0.5;
    prof.genre[g] = e.sz / (e.sw + prof.cfg.kg);
  });
  return true;
}

/* Plain data in, profile out: the shape the page and the eval both use. */
  function addProfile(ctx, inp, opts) { ctx.fy = profile(inp, opts); ctx.now = ctx.fy.now; return ctx; }

  root.FyRank = { fold: fold, credits: credits, genreTokens: genreTokens, DEFAULTS: DEFAULTS, cfg: cfg, profile: profile, addProfile: addProfile, noteArtistGenre: noteArtistGenre,
    SIGNALS: SIGNALS, rank: rank, explain: explain, avoided: avoided, diversify: diversify, seeds: seeds, jitterOf: jitterOf };
})(typeof window !== 'undefined' ? window : globalThis);
