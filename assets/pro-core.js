/* ================================================================
   VINALL PRO — the arithmetic behind Taste Type, Which Artist Are You?,
   the Taste Timeline and the Monthly Pressing. Pure: no DOM, no network,
   no storage. `node scripts/pro.selfcheck.mjs` holds it to account.

   Rules (VINALL_PRO_MONETISATION_STRATEGY.md §7):
     * Every claim carries the numbers behind it. These describe how
       somebody RATES, never who they are.
     * Only first-party data (ratings, score history, community scores) and
       CC0 facts (Wikidata artist signatures, release years). Never the
       catalogue's genre field (Apple metadata in the iOS build), never
       artwork, never MusicBrainz tags or ratings.
     * Below a data floor the answer is "not yet", with what is missing.
   Reuses TasteCore's fold / firstArtist / z-score prep.
   ================================================================ */
(function (root) {
  'use strict';
  var T = root.TasteCore;
  var DAY = 864e5;
  function mean(a) { return a.length ? a.reduce(function (x, y) { return x + y; }, 0) / a.length : 0; }
  function clamp(x, lo, hi) { return Math.max(lo, Math.min(hi, x)); }
  function round(x) { return Math.round(x); }
  function plural(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }
  var _dn = null;
  function country(cc) {
    var the = { US: 'the US', GB: 'the UK', AE: 'the UAE', NL: 'the Netherlands', PH: 'the Philippines', CZ: 'the Czech Republic', DO: 'the Dominican Republic' };
    if (the[cc]) return the[cc];
    try { _dn = _dn || new Intl.DisplayNames(['en-GB'], { type: 'region' }); return _dn.of(cc) || cc; } catch (e) { return cc; }
  }
  function artistKey(a) { return T.fold(T.firstArtist(a)).replace(/^the /, ''); }

  /* Score history, settled. A slider drag writes a history row per step
     (measured: eight rows inside 150ms), so rows less than 30 minutes apart
     are one sitting and only its last value counts. */
  var SITTING = 30 * 60e3;
  function settle(it) {
    var h = (it && Array.isArray(it.history) ? it.history : []).filter(function (x) { return x && typeof x.s === 'number' && x.t; })
      .slice().sort(function (a, b) { return a.t - b.t; });
    if (!h.length && it && Number(it.score) > 0) h = [{ s: Number(it.score), t: it.savedAt || it.ratedAt || 0 }];
    var out = [];
    h.forEach(function (x) {
      var last = out[out.length - 1];
      if (last && x.t - last.t < SITTING) { last.s = x.s; last.t = x.t; } else out.push({ s: x.s, t: x.t });
    });
    // A sitting that ends where the last one did is not a change of mind.
    return out.filter(function (x, i) { return i === 0 || x.s !== out[i - 1].s; });
  }

  /* The crate as it stood at time t: records first rated before t, at the
     score they had then. Used so a Pressing for March says what you thought
     in March. */
  function asOf(map, t) {
    var o = {};
    Object.keys(map || {}).forEach(function (id) {
      var it = map[id], h = settle(it), s = null, first = h[0];
      h.forEach(function (x) { if (x.t < t) s = x.s; });
      if (s == null || !first) return;
      o[id] = Object.assign({}, it, { score: s, history: h.filter(function (x) { return x.t < t; }) });
    });
    return o;
  }

  /* ================================================================
     ARTIST INDEX — assets/pro-artists.json (Wikidata, CC0)
     ================================================================ */
  function index(json) {
    if (!json || !Array.isArray(json.a)) return null;
    var by = {};
    var list = json.a.map(function (r) {
      var e = { name: r[0], fam: r[1], cc: r[2], y: r[3], reach: r[4], q: r[5] };
      var k = artistKey(e.name);
      // Two artists, one name: the better known one (trap 4's cousin — and
      // the same rule the Deezer artist resolver uses).
      if (!by[k] || by[k].reach < e.reach) by[k] = e;
      return e;
    });
    return { families: json.families || [], list: list, by: by };
  }
  function lookup(ix, artist) { return ix ? ix.by[artistKey(artist)] || null : null; }

  /* ================================================================
     TASTE TYPE — four axes, sixteen names
     Each axis is a z-score against a PRIOR for the VINALL population. The
     community is too small to estimate these from data yet, so the priors
     are fixed and stated here; re-centre them from a population read (an
     admin tile) once there are a few hundred eligible accounts.
     ================================================================ */
  // ponytail: fixed priors, re-centre from real accounts once ~300 have 20+ albums.
  var PRIOR = {
    range: { mu: 0.55, sd: 0.17 },    // artist evenness (+ genre-family evenness)
    compass: { mu: 0.25, sd: 0.20 },  // share of dated albums released before 2000
    signal: { mu: 11, sd: 4 },        // mean points from the VINALL average, records with 3+ other raters
    reach: { mu: 55, sd: 18 },        // Signal's fallback: Wikidata reach of the artists you love (inverted)
    scale: { mu: 72, sd: 8 }          // your mean score
  };
  var CLEAR = 0.5, MIN_TYPE = 20, MIN_ARTISTS = 6;
  var POLES = {
    range: ['Specialist', 'Explorer'], compass: ['Present', 'Past'],
    signal: ['Consensus', 'Contrarian'], scale: ['Exacting', 'Generous']
  };
  // [range][compass][signal][scale] -> name, one line. Index 1 = the high pole above.
  var NAMES = {
    'S P C E': ['The Archivist', 'A narrow shelf, old records, your own verdicts, and a hard marker.'],
    'S P C G': ['The Devotee', 'A few artists from way back, loved more than most people do.'],
    'S P N E': ['The Canon Keeper', 'The classics, judged by the book and strictly.'],
    'S P N G': ['The Loyalist', 'The records that made you, and you rate them like it.'],
    'S N C E': ['The Scene Critic', 'Close to the action now, and nobody tells you what to think of it.'],
    'S N C G': ['The Insider', 'Deep in what is happening now, hearing more in it than others do.'],
    'S N N E': ['The Purist', 'Today\'s music, a tight circle, and very little gets full marks.'],
    'S N N G': ['The Superfan', 'Your artists, right now, and you are all in.'],
    'E P C E': ['The Record Digger', 'Everywhere, mostly old, judged your own way and harshly.'],
    'E P C G': ['The Treasure Hunter', 'Always digging back, and finding gold others walk past.'],
    'E P N E': ['The Historian', 'A wide sweep of the past, weighed carefully.'],
    'E P N G': ['The Time Traveller', 'You go anywhere in the last sixty years and enjoy the trip.'],
    'E N C E': ['The Tastemaker', 'Across everything new, with opinions the room does not share yet.'],
    'E N C G': ['The Scout', 'First to new music, and you hear the good in it early.'],
    'E N N E': ['The Selector', 'A wide net, and only the best of what is current makes it.'],
    'E N N G': ['The Open Ear', 'Anything new, from anywhere, with a generous ear.']
  };

  function entropyEven(counts) {
    var ks = Object.keys(counts), n = ks.reduce(function (t, k) { return t + counts[k]; }, 0);
    if (ks.length < 2 || !n) return 0;
    var H = 0; ks.forEach(function (k) { var p = counts[k] / n; if (p > 0) H -= p * Math.log(p); });
    return H / Math.log(ks.length);
  }

  function axis(key, z, value, evidence, source) {
    var a = { key: key, z: Math.round(z * 100) / 100, value: value, evidence: evidence, source: source || '',
      clear: Math.abs(z) >= CLEAR, lean: z >= 0 ? 1 : 0 };
    a.pole = POLES[key][a.lean];
    a.label = a.clear ? a.pole : 'Balanced';
    // 0..100 position on the dial, ±2 sd at the ends.
    a.pos = round(clamp(50 + z * 25, 2, 98));
    return a;
  }

  function tasteType(albumsMap, opts) {
    opts = opts || {};
    var A = T.prep(albumsMap), ix = opts.index || null, comm = opts.community || null;
    var artists = {}; A.forEach(function (x) { var k = artistKey(x.artist); if (k) artists[k] = (artists[k] || 0) + 1; });
    var nArt = Object.keys(artists).length;
    var res = { albums: A.length, artists: nArt, ready: A.length >= MIN_TYPE && nArt >= MIN_ARTISTS, axes: {} };
    res.need = Math.max(0, MIN_TYPE - A.length);
    res.needArtists = Math.max(0, MIN_ARTISTS - nArt);
    res.confidence = Math.round((1 - Math.exp(-A.length / 12)) * 100) / 100;
    if (!res.ready) return res;

    // RANGE — how evenly your albums spread over artists (and, where the
    // Wikidata set knows the artist, over genre families).
    var H = 0; Object.keys(artists).forEach(function (k) { var p = artists[k] / A.length; H -= p * Math.log(p); });
    var eff = Math.exp(H) / A.length, fam = {}, famN = 0;
    if (ix) A.forEach(function (x) { var e = lookup(ix, x.artist); if (e) { famN++; e.fam.forEach(function (f) { fam[f] = (fam[f] || 0) + 1 / e.fam.length; }); } });
    var useFam = famN >= A.length * 0.6 && Object.keys(fam).length >= 2;
    var rv = useFam ? 0.5 * eff + 0.5 * entropyEven(fam) : eff;
    res.axes.range = axis('range', (rv - PRIOR.range.mu) / PRIOR.range.sd, rv,
      nArt + ' artists across ' + A.length + ' albums' + (useFam ? ', ' + Object.keys(fam).length + ' genre families' : ''),
      useFam ? 'ratings + Wikidata genres' : 'ratings');

    // COMPASS — share released before 2000. Album years first; where too
    // few albums carry one, the artist's career start from Wikidata stands
    // in, and the evidence says so.
    var dated = A.filter(function (x) { return x.year > 1900; }), byArtistYear = false;
    if (dated.length < A.length * 0.6 && ix) {
      var est = A.map(function (x) { var e = lookup(ix, x.artist); return x.year > 1900 ? x.year : (e ? e.y + 5 : null); }).filter(Boolean);
      if (est.length >= A.length * 0.6) { dated = est.map(function (y) { return { year: y }; }); byArtistYear = true; }
    }
    if (dated.length >= Math.max(12, A.length * 0.6)) {
      var pre = dated.filter(function (x) { return x.year < 2000; }).length / dated.length;
      var yrs = dated.map(function (x) { return x.year; }).sort(function (a, b) { return a - b; }), med = yrs[yrs.length >> 1];
      res.axes.compass = axis('compass', (pre - PRIOR.compass.mu) / PRIOR.compass.sd, pre,
        Math.round(pre * 100) + '% of your albums are from before 2000; your median year is ' + med + (byArtistYear ? ' (by artist era)' : ''),
        byArtistYear ? 'Wikidata career starts' : 'release years');
    }

    // SIGNAL — how far you sit from the room. Community scores where enough
    // of your records have them; otherwise the reach of what you love.
    var gaps = [];
    if (comm) A.forEach(function (x) { var c = comm[x.id]; if (c && c.n >= 3 && c.mean != null) gaps.push({ x: x, d: x.s - c.mean }); });
    if (gaps.length >= 8) {
      var g = mean(gaps.map(function (p) { return Math.abs(p.d); })), hot = gaps.filter(function (p) { return Math.abs(p.d) >= 20; }).length;
      res.axes.signal = axis('signal', (g - PRIOR.signal.mu) / PRIOR.signal.sd, g,
        'On ' + gaps.length + ' records others rate too, you sit ' + round(g) + ' points from the VINALL average' + (hot ? '; ' + plural(hot, 'hot take') + ' of 20+' : ''),
        'VINALL community');
    } else if (ix) {
      var loved = A.filter(function (x) { return x.z >= 0.5; }).map(function (x) { return lookup(ix, x.artist); }).filter(Boolean);
      if (loved.length >= 6) {
        var r = mean(loved.map(function (e) { return e.reach; }));
        res.axes.signal = axis('signal', (PRIOR.reach.mu - r) / PRIOR.reach.sd, r,
          'The artists you rate highest sit at the ' + ord(round(r)) + ' percentile of how widely known they are',
          'Wikidata reach, until ' + (8 - gaps.length) + ' more of your records have 3+ raters here');
      }
    }

    // SCALE — your own marking.
    var mu = A.mean;
    res.axes.scale = axis('scale', (mu - PRIOR.scale.mu) / PRIOR.scale.sd, mu,
      'Your average is ' + round(mu) + ' (VINALL typical: ' + PRIOR.scale.mu + '), spread ±' + round(A.sd), 'ratings');

    var keys = ['range', 'compass', 'signal', 'scale'], clear = keys.filter(function (k) { return res.axes[k] && res.axes[k].clear; });
    var all = keys.every(function (k) { return res.axes[k]; });
    if (all && clear.length >= 3) {
      var code = [res.axes.range.lean ? 'E' : 'S', res.axes.compass.lean ? 'P' : 'N', res.axes.signal.lean ? 'C' : 'N', res.axes.scale.lean ? 'G' : 'E'].join(' ');
      var nm = NAMES[code];
      res.type = { code: code.replace(/ /g, ''), name: nm[0], line: nm[1] };
    } else {
      var sorted = keys.filter(function (k) { return res.axes[k]; }).sort(function (p, q) { return Math.abs(res.axes[q].z) - Math.abs(res.axes[p].z); });
      res.type = { code: 'PRESS', name: 'Still pressing', pressing: true,
        line: sorted.length ? 'Clearest so far: ' + sorted.slice(0, 2).map(function (k) { return res.axes[k].pole.toLowerCase(); }).join(' and ') + '.' : 'Not enough to read yet.' };
    }
    return res;
  }
  function ord(n) { var s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }

  /* ================================================================
     WHICH ARTIST ARE YOU?
     Blocks (cold start: no fan-taste block yet, the card says so):
       genre .45  era .25  reach .15  origin .15
     then a LIFT against the generic: an artist close to the average of the
     whole reference set is close to everybody, so that closeness is taken
     back off. That is what stops every crate coming out as the same three
     superstars.
     ================================================================ */
  var MIN_ART = { albums: 25, artists: 8, matched: 12 };
  var W = { fam: 0.45, era: 0.25, reach: 0.15, origin: 0.15 }, LIFT = 0.5;
  function decVec(center, sd) { var v = {}; for (var d = 1900; d <= 2030; d += 10) { var w = Math.exp(-Math.pow((d + 5 - center) / sd, 2) / 2); if (w > 0.02) v[d] = w; } return v; }
  function addTo(o, k, w) { o[k] = (o[k] || 0) + w; }
  function cos(a, b) { var dot = 0, na = 0, nb = 0, k; for (k in a) { na += a[k] * a[k]; if (b[k]) dot += a[k] * b[k]; } for (k in b) nb += b[k] * b[k]; return na && nb ? dot / Math.sqrt(na * nb) : 0; }
  function artVec(e) { var f = {}; e.fam.forEach(function (i) { f[i] = 1 / e.fam.length; }); return { fam: f, era: decVec(e.y + 10, 12), reach: e.reach, cc: e.cc }; }
  function sim(u, a) {
    return W.fam * cos(u.fam, a.fam) + W.era * cos(u.era, a.era) + W.reach * (1 - Math.abs(u.reach - a.reach) / 100) + W.origin * (u.cc[a.cc] || 0);
  }
  var _centroid = null;
  function centroid(ix) {
    if (_centroid && _centroid.ix === ix) return _centroid.v;
    var c = { fam: {}, era: {}, reach: 0, cc: {} }, n = ix.list.length;
    ix.list.forEach(function (e) { var v = artVec(e); Object.keys(v.fam).forEach(function (k) { addTo(c.fam, k, v.fam[k] / n); }); Object.keys(v.era).forEach(function (k) { addTo(c.era, k, v.era[k] / n); }); c.reach += e.reach / n; addTo(c.cc, e.cc, 1 / n); });
    _centroid = { ix: ix, v: c };
    return c;
  }

  function whichArtist(albumsMap, ix, opts) {
    opts = opts || {};
    var A = T.prep(albumsMap);
    var arts = {}; A.forEach(function (x) { var k = artistKey(x.artist); if (k) (arts[k] = arts[k] || []).push(x); });
    var decs = {}; A.forEach(function (x) { if (x.year > 1900) decs[Math.floor(x.year / 10)] = 1; });
    var matched = A.filter(function (x) { return lookup(ix, x.artist); });
    var res = { albums: A.length, artists: Object.keys(arts).length, matched: matched.length, coverage: A.length ? Math.round(100 * matched.length / A.length) : 0 };
    res.ready = !!ix && A.length >= MIN_ART.albums && res.artists >= MIN_ART.artists && matched.length >= MIN_ART.matched;
    res.need = Math.max(0, MIN_ART.albums - A.length);
    res.needArtists = Math.max(0, MIN_ART.artists - res.artists);
    res.needMatched = Math.max(0, MIN_ART.matched - matched.length);
    if (!res.ready) return res;

    // You, as a vector: each album weighted by how much you love it RELATIVE
    // TO YOUR OWN SCALE (z + 1, floored at 0), so a harsh marker's 70 counts.
    var u = { fam: {}, era: {}, reach: 0, cc: {} }, wsum = 0, famScore = {};
    matched.forEach(function (x) {
      var e = lookup(ix, x.artist), w = Math.max(0, x.z + 1);
      e.fam.forEach(function (f) { addTo(u.fam, f, w / e.fam.length); (famScore[f] = famScore[f] || []).push(x.s); });
      var yv = decVec(x.year > 1900 ? x.year : e.y + 5, 6); Object.keys(yv).forEach(function (k) { addTo(u.era, k, w * yv[k]); });
      u.reach += w * e.reach; addTo(u.cc, e.cc, w); wsum += w;
    });
    if (!wsum) return Object.assign(res, { ready: false });
    u.reach /= wsum; Object.keys(u.cc).forEach(function (k) { u.cc[k] /= wsum; });

    var cen = centroid(ix), heavy = {};
    Object.keys(arts).forEach(function (k) { if (arts[k].length >= 3) heavy[k] = 1; });
    var scored = ix.list.filter(function (e) { return e.reach >= 15 && !heavy[artistKey(e.name)]; }).map(function (e) {
      var v = artVec(e), s = sim(u, v) - LIFT * sim(cen, v);
      return { e: e, v: v, s: s };
    }).sort(function (p, q) { return q.s - p.s; });

    // Your north star: the artist you love most, by summed relative score.
    var star = Object.keys(arts).map(function (k) { var L = arts[k]; return { name: T.firstArtist(L[0].artist), n: L.length, z: L.reduce(function (t, x) { return t + x.z; }, 0), avg: round(mean(L.map(function (x) { return x.s; }))) }; })
      .sort(function (p, q) { return q.z - p.z; })[0];

    var top = scored[0].s, fams = ix.families;
    var famRel = {}; Object.keys(famScore).forEach(function (f) { if (famScore[f].length >= 3) famRel[f] = { d: mean(famScore[f]) - A.mean, n: famScore[f].length }; });
    var eraC = (function () { var ks = Object.keys(u.era), tw = 0, s = 0; ks.forEach(function (k) { tw += u.era[k]; s += u.era[k] * (+k + 5); }); return tw ? s / tw : 2000; })();
    function receipts(c) {
      var out = [], e = c.e;
      var fr = e.fam.filter(function (f) { return famRel[f]; }).sort(function (p, q) { return famRel[q].d - famRel[p].d; })[0];
      if (fr != null) {
        var d = round(famRel[fr].d), g = fams[fr].toLowerCase(), nf = famRel[fr].n;
        out.push({ k: 'genre', t: d >= 3 ? 'You rate ' + g + ' ' + d + ' points above your own average. It is ' + e.name + '’s home ground.'
          : g.charAt(0).toUpperCase() + g.slice(1) + ' is your heartland, ' + nf + ' of your albums, and it is ' + e.name + '’s too.' });
      }
      out.push({ k: 'era', t: 'Your favourites centre on the ' + (Math.floor(eraC / 10) * 10) + 's. ' + e.name + ' started in ' + e.y + '.' });
      var cs = e.cc && u.cc[e.cc];
      if (cs >= 0.2) out.push({ k: 'origin', t: round(cs * 100) + '% of what you love comes from ' + country(e.cc) + ', like ' + e.name + '.' });
      else out.push({ k: 'reach', t: Math.abs(u.reach - e.reach) <= 12 ? e.name + ' is about as widely known as the artists you love most.' : (e.reach > u.reach ? e.name + ' is better known than most of your favourites.' : e.name + ' is a deeper cut than most of your favourites.') });
      return out;
    }
    res.top = scored.slice(0, 3).map(function (c, i) { return { name: c.e.name, q: c.e.q, match: round(clamp(100 * c.s / Math.max(top, 1e-6), 0, 100)), receipts: i === 0 ? receipts(c) : receipts(c).slice(0, 1) }; });
    res.star = star;
    res.coldStart = true;
    res.confidence = Math.round((1 - Math.exp(-matched.length / 15)) * 100) / 100;
    return res;
  }

  /* ================================================================
     TASTE TIMELINE — how your opinions moved
     ================================================================ */
  function timeline(albumsMap, opts) {
    opts = opts || {};
    var now = opts.now || Date.now();
    var rows = Object.keys(albumsMap || {}).map(function (id) {
      var it = albumsMap[id], h = settle(it); if (!h.length) return null;
      return { id: id, name: it.name || '', artist: T.firstArtist(it.artist || ''), year: parseInt(it.year, 10) || null, h: h, first: h[0], last: h[h.length - 1] };
    }).filter(Boolean);
    var res = { albums: rows.length };
    var moved = rows.filter(function (r) { return r.h.length > 1; });
    var considered = moved.filter(function (r) { return r.last.t - r.first.t >= 30 * DAY; });
    res.moved = moved.length; res.considered = considered.length;
    res.ready = considered.length >= 10;
    res.need = Math.max(0, 10 - considered.length);
    function mv(r) { return { id: r.id, name: r.name, artist: r.artist, from: r.first.s, to: r.last.s, d: r.last.s - r.first.s, since: r.first.t, days: round((r.last.t - r.first.t) / DAY), steps: r.h.map(function (x) { return x.s; }) }; }
    var M = moved.map(mv);
    res.climbers = M.filter(function (m) { return m.d > 0; }).sort(function (p, q) { return q.d - p.d; }).slice(0, 5);
    res.fallers = M.filter(function (m) { return m.d < 0; }).sort(function (p, q) { return p.d - q.d; }).slice(0, 5);
    var old = rows.filter(function (r) { return now - r.first.t >= 30 * DAY; });
    res.secondThoughts = old.length ? { rate: round(100 * old.filter(function (r) { return r.h.length > 1; }).length / old.length), of: old.length,
      up: M.filter(function (m) { return m.d > 0; }).length, down: M.filter(function (m) { return m.d < 0; }).length,
      avgMove: M.length ? Math.round(mean(M.map(function (m) { return Math.abs(m.d); })) * 10) / 10 : 0 } : null;

    // Quarters: the mean FIRST score of records met that quarter (is your
    // marking getting harsher?) and the median release year (are you
    // drifting older or newer?). A quarter needs five records to count.
    var Q = {};
    rows.forEach(function (r) { var d = new Date(r.first.t), k = d.getFullYear() + ' Q' + (Math.floor(d.getMonth() / 3) + 1); (Q[k] = Q[k] || []).push(r); });
    res.quarters = Object.keys(Q).sort().filter(function (k) { return Q[k].length >= 5; }).map(function (k) {
      var L = Q[k], ys = L.map(function (r) { return r.year; }).filter(function (y) { return y > 1900; }).sort(function (a, b) { return a - b; });
      return { k: k, n: L.length, first: round(mean(L.map(function (r) { return r.first.s; }))), year: ys.length >= 3 ? ys[ys.length >> 1] : null };
    });
    if (res.quarters.length >= 2) {
      var a = res.quarters[0], b = res.quarters[res.quarters.length - 1];
      res.inflation = { from: a.first, to: b.first, d: b.first - a.first, fromQ: a.k, toQ: b.k };
      if (a.year && b.year) res.drift = { from: a.year, to: b.year, fromQ: a.k, toQ: b.k };
    }
    // Anniversaries: first rated a year or more ago, within a week of today's date.
    var today = new Date(now);
    res.anniversaries = rows.filter(function (r) {
      var d = new Date(r.first.t), yrs = today.getFullYear() - d.getFullYear();
      if (yrs < 1) return false;
      var ann = new Date(d); ann.setFullYear(today.getFullYear());
      return Math.abs(ann - today) <= 7 * DAY;
    }).map(function (r) { return { id: r.id, name: r.name, artist: r.artist, then: r.first.s, now: r.last.s, years: today.getFullYear() - new Date(r.first.t).getFullYear(), at: r.first.t }; }).slice(0, 4);
    return res;
  }

  /* ================================================================
     THE MONTHLY PRESSING — a month, read back
     Computed from score history, so any past month can be pressed again
     and comes out the same (scores as they stood at the month's end).
     ================================================================ */
  function monthRange(y, m) { return { start: new Date(y, m, 1).getTime(), end: new Date(y, m + 1, 1).getTime() }; }
  function months(albumsMap, songsMap) {
    var seen = {};
    [albumsMap, songsMap].forEach(function (map) {
      Object.keys(map || {}).forEach(function (id) { settle(map[id]).forEach(function (x) { var d = new Date(x.t); seen[d.getFullYear() * 12 + d.getMonth()] = 1; }); });
    });
    return Object.keys(seen).map(Number).sort(function (a, b) { return b - a; }).map(function (k) { return { y: Math.floor(k / 12), m: k % 12 }; });
  }
  function hashStr(s) { var x = 2166136261; for (var i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619); } return (x >>> 0).toString(36).toUpperCase().slice(0, 4); }

  function pressing(albumsMap, songsMap, y, m, opts) {
    opts = opts || {};
    var R = monthRange(y, m), comm = opts.community || null;
    var label = new Date(y, m, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
    var firstEver = Infinity;
    var newA = [], reA = [];
    Object.keys(albumsMap || {}).forEach(function (id) {
      var it = albumsMap[id], h = settle(it); if (!h.length) return;
      firstEver = Math.min(firstEver, h[0].t);
      var inM = h.filter(function (x) { return x.t >= R.start && x.t < R.end; }); if (!inM.length) return;
      var before = h.filter(function (x) { return x.t < R.start; }), endS = inM[inM.length - 1].s;
      var rec = { id: id, name: it.name || '', artist: T.firstArtist(it.artist || ''), s: endS };
      if (!before.length) newA.push(rec); else if (before[before.length - 1].s !== endS) reA.push(Object.assign(rec, { from: before[before.length - 1].s, d: endS - before[before.length - 1].s }));
    });
    var newS = Object.keys(songsMap || {}).filter(function (id) { var h = settle(songsMap[id]); return h.length && h[0].t >= R.start && h[0].t < R.end; }).length;
    var issue = isFinite(firstEver) ? (y * 12 + m) - (new Date(firstEver).getFullYear() * 12 + new Date(firstEver).getMonth()) + 1 : 1;
    var res = { y: y, m: m, label: label, issue: Math.max(1, issue), matrix: 'VNL-' + y + String(m + 1).padStart(2, '0') + '-' + hashStr(label + newA.length + reA.length),
      numbers: { albums: newA.length, songs: newS, changed: reA.length, avg: newA.length ? round(mean(newA.map(function (r) { return r.s; }))) : null } };
    res.quiet = newA.length + reA.length + newS < 5;
    newA.sort(function (p, q) { return q.s - p.s; });
    res.top = newA.slice(0, 3);
    res.low = newA.length >= 4 ? newA[newA.length - 1] : null;
    res.moves = reA.sort(function (p, q) { return Math.abs(q.d) - Math.abs(p.d); }).slice(0, 3);
    if (comm) {
      var withC = newA.map(function (r) { var c = comm[r.id]; return c && c.n >= 3 && c.mean != null ? Object.assign({ room: round(c.mean), n: c.n, gap: round(r.s - c.mean) }, r) : null; }).filter(Boolean)
        .sort(function (p, q) { return Math.abs(q.gap) - Math.abs(p.gap); });
      if (withC[0] && Math.abs(withC[0].gap) >= 12) res.contrarian = withC[0];
      var alone = newA.filter(function (r) { return comm[r.id] && comm[r.id].n === 0 && r.s >= 70; });
      if (alone.length) res.only = alone[0];
    }
    // Who you were at the end of the month.
    var then = asOf(albumsMap, R.end);
    res.type = tasteType(then, { index: opts.index, community: comm });
    if (opts.index) res.artist = whichArtist(then, opts.index);
    if (opts.prevType) res.typeChanged = res.type.type && opts.prevType.type && res.type.type.code !== opts.prevType.type.code ? { from: opts.prevType.type.name, to: res.type.type.name } : null;
    res.nudge = nudge(res.type);
    return res;
  }
  function nudge(tt) {
    if (!tt.ready) return 'Rate ' + plural(Math.max(tt.need, 1), 'more album') + ' and your Taste Type presses.';
    var ax = tt.axes, near = ['compass', 'range', 'scale', 'signal'].filter(function (k) { return ax[k] && !ax[k].clear; })
      .sort(function (p, q) { return Math.abs(ax[q].z) - Math.abs(ax[p].z); })[0];
    if (!near) return 'Every axis is clear. Next month will tell you whether it holds.';
    var tips = {
      compass: ax.compass && ax.compass.lean ? 'Rate a few more from before 2000 and your Compass clears to Past.' : 'Rate a few more from this decade and your Compass clears to Present.',
      range: ax.range && ax.range.lean ? 'A few artists you have never rated would clear your Range to Explorer.' : 'Go deeper on artists you already rate and your Range clears to Specialist.',
      scale: 'Your Scale sits near the middle. It clears as your marks settle one way.',
      signal: 'Rate records others rate too and your Signal reads off the room, not reach.'
    };
    return tips[near];
  }

  root.ProCore = { settle: settle, asOf: asOf, index: index, lookup: lookup, tasteType: tasteType, whichArtist: whichArtist,
    timeline: timeline, pressing: pressing, months: months, PRIOR: PRIOR, NAMES: NAMES, POLES: POLES };
})(typeof window !== 'undefined' ? window : globalThis);
