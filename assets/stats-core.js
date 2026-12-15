/* ================================================================
   VINALL STATS (1.0.2): the statistics behind About You. Pure: no DOM,
   no network, no storage. `node scripts/stats.selfcheck.mjs` holds it to account.

   Rules (the brief, and Taste's own):
     * Every figure comes from the person's own ratings and can be traced back.
       Nothing compares them with other people: no percentiles, no "top x%".
     * Every statistic says what it is based on (n, and coverage where a field
       can be missing: genre and year are only known for some records) and has
       a floor. Below the floor it returns { ready:false, need, why } and the
       page shows an honest incomplete state, never a guess.
     * No personality labels. Words describe numbers ("most of what you love
       was released 1994-2016"), they never classify the person.
     * Listening minutes are NOT here: listening_plays is loaded as a top slice
       (1,500 rows, PostgREST caps at 1,000), so a sum would undercount. A true
       total needs a server aggregate (see docs/handover/STATS-1.02.md).

   Input: the albums and songs maps as loadAlbums()/loadSongs() keep them
   ({ id: { name, artist, art, score, year, genre, history:[{t,s}], ratedAt, savedAt } }).
   ================================================================ */
(function (root) {
  'use strict';

  var FLOOR = { scale: 5, decades: 5, era: 5, genres: 3, range: 8, artists: 2, time: 8, evolution: 1 };

  function fold(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim(); }
  // The lead artist, Passport's rule (assets/passport-core.js): split only on feat./ft./featuring/";",
  // never on commas, "&" or "x": Tyler, The Creator, Simon & Garfunkel and Earth, Wind & Fire are one artist each.
  function lead(s) { var t = String(s || '').trim(); return t.split(/\s*(?:;|\(?\bfeat\.?\s|\(?\bft\.?\s|\(?\bfeaturing\s)\s*/i)[0].trim() || t; }
  function mean(a) { return a.length ? a.reduce(function (x, y) { return x + y; }, 0) / a.length : 0; }
  function sd(a, m) { if (a.length < 2) return 0; m = m == null ? mean(a) : m; return Math.sqrt(mean(a.map(function (x) { return (x - m) * (x - m); }))); }
  function quant(sorted, q) { if (!sorted.length) return null; var i = (sorted.length - 1) * q, lo = Math.floor(i), hi = Math.ceil(i); return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo); }
  function r1(x) { return Math.round(x * 10) / 10; }
  function yearOf(v) { var y = parseInt(String(v || '').slice(0, 4), 10); var now = new Date().getFullYear(); return y >= 1900 && y <= now + 1 ? y : null; }
  // One display name per genre: Deezer and Apple spell the same genre differently.
  var ALIAS = { 'hip hop': 'Hip-Hop', 'hip hop rap': 'Hip-Hop', 'rap hip hop': 'Hip-Hop', 'rap': 'Hip-Hop', 'r and b': 'R&B', 'rnb': 'R&B', 'r and b soul': 'R&B', 'alternative': 'Alternative', 'indie': 'Indie', 'electro': 'Electronic', 'electronic': 'Electronic', 'dance': 'Dance', 'pop': 'Pop', 'rock': 'Rock', 'soul and funk': 'Soul & Funk', 'films games': 'Soundtrack', 'soundtrack': 'Soundtrack', 'singer songwriter': 'Singer/Songwriter', 'country': 'Country', 'jazz': 'Jazz', 'classical': 'Classical', 'metal': 'Metal', 'reggae': 'Reggae', 'latin': 'Latin', 'k pop': 'K-Pop', 'blues': 'Blues', 'folk': 'Folk' };
  function genreOf(g) {
    if (typeof g !== 'string') return '';
    var k = fold(g); if (!k || k === 'music' || k === 'all' || k === 'other') return '';
    if (ALIAS[k]) return ALIAS[k];
    return String(g).trim().replace(/\b([a-z])/g, function (m) { return m.toUpperCase(); });
  }

  /* Every rated item, normalised once. kind: 'album' | 'song'. */
  function items(map, kind) {
    var out = [];
    Object.keys(map || {}).forEach(function (id) {
      var v = map[id]; if (!v || typeof v !== 'object') return;
      var s = Number(v.score); if (!(s > 0)) return;
      var h = Array.isArray(v.history) ? v.history.filter(function (e) { return e && Number(e.s) > 0; }) : [];
      out.push({ id: String(v.id || id), kind: kind, name: v.name || '', artist: lead(v.artist), ak: fold(lead(v.artist)), art: v.art || '',
        s: s, year: yearOf(v.year), genre: genreOf(v.genre), t: (h[0] && h[0].t) || v.savedAt || v.ratedAt || 0, history: h });
    });
    return out;
  }
  function need(n, floor, why) { return { ready: false, need: Math.max(1, floor - n), why: why }; }

  /* ---- Your scale: how you use 0-100, read against your own numbers only ---- */
  function scale(A) {
    if (A.length < FLOOR.scale) return need(A.length, FLOOR.scale, 'albums rated');
    var sc = A.map(function (x) { return x.s; }).sort(function (a, b) { return a - b; });
    var bins = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    sc.forEach(function (s) { bins[Math.min(9, Math.floor(s / 10))]++; });
    var m = mean(sc), hi = sc.filter(function (s) { return s >= 80; }).length, lo = sc.filter(function (s) { return s < 50; }).length;
    var q1 = quant(sc, 0.25), q3 = quant(sc, 0.75);
    return { ready: true, n: sc.length, bins: bins, mean: Math.round(m), median: Math.round(quant(sc, 0.5)), sd: r1(sd(sc, m)),
      band: [Math.round(q1), Math.round(q3)], high: hi, highShare: hi / sc.length, low: lo, lowShare: lo / sc.length,
      top: sc[sc.length - 1], bottom: sc[0] };
  }

  /* ---- Decades: where your albums come from, and how you score each ---- */
  function decades(A) {
    var D = A.filter(function (x) { return x.year; });
    if (D.length < FLOOR.decades) return need(D.length, FLOOR.decades, 'albums with a release year');
    var by = {};
    D.forEach(function (x) { var d = Math.floor(x.year / 10) * 10; (by[d] = by[d] || []).push(x.s); });
    var list = Object.keys(by).map(Number).sort().map(function (d) { return { decade: d, n: by[d].length, avg: Math.round(mean(by[d])) }; });
    var most = list.slice().sort(function (a, b) { return b.n - a.n || b.avg - a.avg; })[0];
    // "Scored highest" only counts a decade with three or more albums, so one record cannot win it.
    var best = list.filter(function (d) { return d.n >= 3; }).sort(function (a, b) { return b.avg - a.avg || b.n - a.n; })[0] || null;
    return { ready: true, n: D.length, of: A.length, list: list, most: most, best: best };
  }

  /* ---- Era centre ("listening age", name for approval): the median release year of
     what you rate at or above your own average, with the middle half as a span. ---- */
  function era(A) {
    var m = mean(A.map(function (x) { return x.s; }));
    var L = A.filter(function (x) { return x.year && x.s >= m; }).map(function (x) { return x.year; }).sort(function (a, b) { return a - b; });
    if (L.length < FLOOR.era) return need(L.length, FLOOR.era, 'dated albums you rate at or above your average');
    return { ready: true, n: L.length, year: Math.round(quant(L, 0.5)), span: [Math.round(quant(L, 0.25)), Math.round(quant(L, 0.75))], oldest: L[0], newest: L[L.length - 1] };
  }

  /* ---- Genres + Music DNA: shares of the genres you rate, the fingerprint drawn from them.
     Diversity is the effective number of genres, exp(Shannon entropy): 3.0 means your
     spread is as even as rating three genres equally, whatever the raw count says. ---- */
  function genres(A) {
    var G = A.filter(function (x) { return x.genre; });
    if (G.length < FLOOR.genres) return need(G.length, FLOOR.genres, 'albums with a genre');
    var by = {};
    G.forEach(function (x) { (by[x.genre] = by[x.genre] || []).push(x); });
    var list = Object.keys(by).map(function (g) { var L = by[g]; return { genre: g, n: L.length, share: L.length / G.length, avg: Math.round(mean(L.map(function (x) { return x.s; }))) }; })
      .sort(function (a, b) { return b.n - a.n || b.avg - a.avg || (a.genre < b.genre ? -1 : 1); });
    var H = -list.reduce(function (t, g) { return t + g.share * Math.log(g.share); }, 0);
    // The range figure needs 8 tagged albums: three albums in three genres is not a range.
    return { ready: true, n: G.length, of: A.length, count: list.length, list: list, effective: r1(Math.exp(H)), evenness: list.length > 1 ? r1(H / Math.log(list.length)) : 0,
      range: G.length >= FLOOR.range, rangeNeed: Math.max(0, FLOOR.range - G.length) };
  }

  /* ---- Artists: the ones you return to (2+ records), by how many then how high ---- */
  function artists(all) {
    var by = {};
    all.forEach(function (x) { if (!x.ak) return; (by[x.ak] = by[x.ak] || { name: x.artist, items: [] }).items.push(x); });
    var keys = Object.keys(by), list = keys.map(function (k) {
      var L = by[k].items, best = L.slice().sort(function (a, b) { return b.s - a.s; })[0];
      return { name: by[k].name, n: L.length, albums: L.filter(function (x) { return x.kind === 'album'; }).length, avg: Math.round(mean(L.map(function (x) { return x.s; }))), art: (L.filter(function (x) { return x.kind === 'album' && x.art; })[0] || best).art };
    }).filter(function (a) { return a.n >= 2; }).sort(function (a, b) { return b.n - a.n || b.avg - a.avg; });
    if (list.length < 1) return { ready: false, need: 1, why: 'artist with two or more records rated', total: keys.length };
    return { ready: true, total: keys.length, list: list.slice(0, 8) };
  }

  /* ---- Over time: what you rated, period by period (quarters; months under a year).
     Needs two periods with three or more ratings each, or there is no "over time". ---- */
  function overTime(A, now) {
    var T = A.filter(function (x) { return x.t > 0; });
    if (T.length < FLOOR.time) return need(T.length, FLOOR.time, 'albums rated over time');
    var first = Math.min.apply(null, T.map(function (x) { return x.t; }));
    var months = ((now || Date.now()) - first) / (30.44 * 864e5) > 12 ? 3 : 1;
    function pk(t) { var d = new Date(t), m = d.getMonth(); return d.getFullYear() + '-' + (months === 3 ? 'Q' + (Math.floor(m / 3) + 1) : String(m + 1).padStart(2, '0')); }
    var by = {};
    T.forEach(function (x) { (by[pk(x.t)] = by[pk(x.t)] || []).push(x); });
    var list = Object.keys(by).sort().map(function (k) {
      var L = by[k], g = {};
      L.forEach(function (x) { if (x.genre) g[x.genre] = (g[x.genre] || 0) + 1; });
      var tg = Object.keys(g).sort(function (a, b) { return g[b] - g[a]; })[0] || '';
      var ys = L.map(function (x) { return x.year; }).filter(Boolean).sort(function (a, b) { return a - b; });
      return { period: k, n: L.length, avg: Math.round(mean(L.map(function (x) { return x.s; }))), genre: g[tg] >= 2 ? tg : '', year: ys.length >= 2 ? Math.round(quant(ys, 0.5)) : null };
    });
    var full = list.filter(function (p) { return p.n >= 3; });
    if (full.length < 2) return { ready: false, need: 1, why: 'more period with three ratings or more', unit: months === 3 ? 'quarter' : 'month' };
    return { ready: true, unit: months === 3 ? 'quarter' : 'month', list: list.slice(-8) };
  }

  /* ---- Taste evolution: what your score history says (every distinct re-score is kept) ---- */
  function evolution(all) {
    var moved = all.filter(function (x) { return x.history.length >= 2; }).map(function (x) {
      var h = x.history, a = Number(h[0].s), b = Number(h[h.length - 1].s);
      return { name: x.name, artist: x.artist, art: x.art, kind: x.kind, from: a, to: b, delta: b - a, changes: h.length - 1 };
    }).filter(function (x) { return x.changes > 0; });
    if (moved.length < FLOOR.evolution) return { ready: false, need: 1, why: 'record re-scored' };
    var up = moved.filter(function (x) { return x.delta > 0; }).sort(function (a, b) { return b.delta - a.delta; });
    var down = moved.filter(function (x) { return x.delta < 0; }).sort(function (a, b) { return a.delta - b.delta; });
    return { ready: true, n: moved.length, of: all.length, rises: up.length, falls: down.length, net: Math.round(mean(moved.map(function (x) { return x.delta; })) * 10) / 10,
      climber: up[0] || null, faller: down[0] || null };
  }

  function all(albumsMap, songsMap, opts) {
    opts = opts || {};
    var A = items(albumsMap, 'album'), S = items(songsMap, 'song'), X = A.concat(S);
    return {
      counts: { albums: A.length, songs: S.length, artists: Object.keys(X.reduce(function (o, x) { if (x.ak) o[x.ak] = 1; return o; }, {})).length,
        withYear: A.filter(function (x) { return x.year; }).length, withGenre: A.filter(function (x) { return x.genre; }).length },
      scale: scale(A), decades: decades(A), era: era(A), genres: genres(A), artists: artists(X),
      time: overTime(A, opts.now), evolution: evolution(X)
    };
  }

  root.StatsCore = { all: all, items: items, scale: scale, decades: decades, era: era, genres: genres, artists: artists, overTime: overTime, evolution: evolution, genreOf: genreOf, FLOOR: FLOOR };
})(typeof window !== 'undefined' ? window : globalThis);
