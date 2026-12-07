/* SEARCH RANKING (1.01, 2026-12-07): one pure ranker for song and album search,
   shared by the web catalogue route (api/catalogue.js, Deezer), the on-device
   Apple search (assets/apple.js) and the Rate search (index.html doSearch).
   `node scripts/search/check.mjs` runs it against recorded catalogue answers.

   Score = text tier + W x popularity - penalties, where:
   - TEXT TIER says how the words meet the record. A query naming the artist
     AND the title (either order) is its own tier above everything, so a niche
     record is always one "artist title" away; an exact title beats a title
     that merely starts with the words, which beats words found anywhere.
   - POPULARITY is only what the provider gave: Deezer's track `rank` and the
     artist's `nb_fan` (normalised against the best in this answer), or, where
     a provider gives no number (Apple), its own result order. `boost` lets a
     caller add a real signal it holds (the Apple UK chart). Nothing invented.
   - W is large for a short single word ("sick"): somebody still typing means
     the record everybody means (SICKO MODE) rather than an obscure exact
     "Sick". It is small for several words, where the text says what they want.
   - Karaoke, tribute and "in the style of" recordings sink (unless asked for);
     remixes, live, sped-up and similar versions sink a little (unless asked for).
   - `prior` (0..1), where given, stands in for the provider's order: records
     an artist completion added (completion() below) carry their place in
     the artist's own best-known-first list, not the bottom of this one.
   Never a filter: everything the provider returned is still in the list. */
(function (root) {
  'use strict';

  function fold(s) {
    return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
      .replace(/&/g, ' and ').replace(/\$/g, 's').replace(/[^a-z0-9]+/g, ' ').trim();
  }
  function compact(s) { return fold(s).replace(/ /g, ''); }
  // The title without credits and edition tails: "Sick (feat. X) - 2011 Remaster" -> "Sick".
  function baseTitle(t) {
    return String(t || '')
      .replace(/\s*[([](feat|ft|with|featuring)\.?\s[^)\]]*[)\]]/gi, '')
      .replace(/\s+-\s+.*\b(remaster(ed)?|version|edit|mix|mono|stereo|deluxe|edition|anniversary|single|ep|live|acoustic|demo)\b.*$/i, '')
      .replace(/\s*[([][^)\]]*\b(remaster(ed)?|version|edit|deluxe|edition|anniversary|expanded|bonus|mono|stereo)\b[^)\]]*[)\]]/gi, '')
      .trim() || String(t || '');
  }

  var JUNK = /\b(karaoke|tribute|in the style of|made famous|originally performed|as performed by|cover version|backing track|lullaby|rockabye baby|vitamin string quartet|piano tribute|8 bit|8-bit|workout mix|re-?recorded by)\b/i;
  var EDIT = /\b(remix|rmx|sped up|slowed|nightcore|reverb|live|acoustic|demo|instrumental|a cappella|acapella|radio edit|extended|mashup|bootleg|cover)\b/i;

  var T = { COMBINED_EXACT: 7, COMBINED_PREFIX: 6, COMBINED_WORDS: 5.5, EXACT: 4, PREFIX_WORD: 3.5, PREFIX: 3.3, ARTIST: 3.2,
            ARTIST_PREFIX: 2.6, WORDS: 2.5, CONTAINS: 1.6, OTHER: 0.6 };

  /* Where in the query the artist's name sits (as whole words), or null.
     "The" is optional either way: "weeknd blinding lights" names The Weeknd. */
  function artistSpan(qw, artist) {
    var an = compact(artist), an2 = an.replace(/^the/, '');
    if (!an) return null;
    for (var s = 0; s < qw.length; s++) {
      var acc = '';
      for (var e = s; e < qw.length; e++) {
        acc += qw[e];
        if (acc === an || (an2.length > 2 && acc === an2)) return [s, e];
        if (acc.length >= an.length) break;
      }
    }
    return null;
  }

  function tier(q, it, albumTier) {
    var qf = fold(q), qn = qf.replace(/ /g, ''), qw = qf ? qf.split(' ') : [];
    var bt = baseTitle(it.title), tf = fold(bt), tn = tf.replace(/ /g, ''), an = compact(it.artist);
    if (!qn) return T.OTHER;
    var span = qw.length > 1 ? artistSpan(qw, it.artist) : null;
    if (span) {
      var rw = qw.slice(0, span[0]).concat(qw.slice(span[1] + 1));
      if (rw.length) {
        var rest = rw.join('');
        if (rest === tn) return T.COMBINED_EXACT;
        if (tn.indexOf(rest) === 0 && rest.length >= 2) return T.COMBINED_PREFIX;
        var tws = tf.split(' ');
        if (rw.every(function (w) { return tws.indexOf(w) >= 0; })) return T.COMBINED_WORDS;
      }
    }
    if (tn === qn || compact(it.title) === qn) return T.EXACT;
    if (tn.indexOf(qn) === 0) return (tf + ' ').indexOf(qf + ' ') === 0 ? T.PREFIX_WORD : T.PREFIX;
    if (an === qn || an.replace(/^the/, '') === qn) return T.ARTIST;
    if (qn.length >= 3 && an.indexOf(qn) === 0) return T.ARTIST_PREFIX;
    var words = (fold(it.title) + ' ' + fold(it.artist)).split(' ');   // the full title: "karaoke" may be in the tail
    if (qw.length && qw.every(function (w) { return words.indexOf(w) >= 0; })) return T.WORDS;
    if (tn.indexOf(qn) >= 0) return T.CONTAINS;
    /* albumTier (songs, 1.0.1 build 6): the words start the song's ALBUM
       ("nit" -> the songs of NITROUS). Ranked with an artist's partial name. */
    if (albumTier && it.album) {
      var al = fold(baseTitle(it.album)), aln = al.replace(/ /g, '');
      if (qn.length >= 2 && (aln.indexOf(qn) === 0 || (al + ' ').indexOf(qf) === 0)) return T.ARTIST_PREFIX;
    }
    return T.OTHER;
  }

  /* How many times the provider returned this recording (same artist, same
     title once every bracket and " - " tail is gone: album, single, live,
     remix). Apple gives no popularity number, but it lists a hit on every
     release it appears on: Queen x6 for "bohemian", The Weeknd x4 for
     "blinding lights", the covers once each. Counted on the RAW answer, before
     the caller removes duplicates. Returns key -> count; keyOf(item) reads it. */
  function songKey(title, artist) {
    var t = compact(String(title || '').replace(/\s*[([][^)\]]*[)\]]/g, '').replace(/\s+-\s+.*$/, '')) || compact(title);
    var a = compact(String(artist || '').split(/\s*(?:,|&|\bfeat\.?|\bft\.?|\bwith\b|\bx\b)\s*/i)[0]);
    return a + '|' + t;
  }
  function copies(list) {
    var n = {};
    (list || []).forEach(function (it) { if (it) { var k = songKey(it.title, it.artist); n[k] = (n[k] || 0) + 1; } });
    return n;
  }

  function weight(q) {
    var w = fold(q).split(' ').filter(Boolean);
    if (w.length <= 1) return (w[0] || '').length <= 6 ? 2.2 : 1.8;
    return w.length === 2 ? 1.3 : 1.0;
  }

  /* Popularity in [0, 1] for each item. Numbers when the provider gave them
     (normalised against this answer's best), otherwise the provider's order. */
  function popularity(list) {
    var maxPop = 0, maxFans = 0, havePop = false, haveFans = false;
    list.forEach(function (it) {
      if (it.pop != null) { havePop = true; maxPop = Math.max(maxPop, +it.pop || 0); }
      if (it.fans != null) { haveFans = true; maxFans = Math.max(maxFans, +it.fans || 0); }
    });
    var n = list.length;
    return list.map(function (it, i) {
      var pos = n > 1 ? 1 - i / (n - 1) : 1;
      /* No number from the provider: its own order (steeper, so its first
         answers count for most) and how many copies of the recording it gave. */
      var p = havePop && maxPop > 0 ? (+it.pop || 0) / maxPop
        : (it.prior != null ? +it.prior : 0.6 / (1 + i / 4)) + 0.4 * Math.max(0, Math.min(1, ((+it.copies || 1) - 3) / 6));   // 2-3 copies is any old song on a compilation; 9+ is a hit
      if (haveFans && maxFans > 0) {
        var f = Math.log10((+it.fans || 0) + 1) / Math.log10(maxFans + 1);
        p = havePop ? 0.7 * p + 0.3 * f : 0.6 * pos + 0.4 * f;
      }
      return p;
    });
  }

  /* items: [{ title, artist, album?, kind?, pop?, fans?, ... }] in the provider's
     order. Returns a new array of the same objects, best first.
     opts.kind: 'song' | 'album'; opts.boost(item) -> 0..1 (a real signal the caller holds);
     opts.complete: completion() for this query, so a partial name's artist ranks as if typed in full. */
  function rank(items, query, opts) {
    opts = opts || {};
    var list = (items || []).filter(Boolean);
    if (list.length < 2 || !fold(query)) return list.slice();
    var W = weight(query), pop = popularity(list);
    var wantsJunk = JUNK.test(query), wantsEdit = EDIT.test(query);
    var album = opts.kind === 'album';
    // The query IS an artist's name and the answer is full of them: they mean the artist.
    var byArtist = {};
    list.forEach(function (it) { if (it.prior != null) return; var k = compact(it.artist); byArtist[k] = (byArtist[k] || 0) + 1; });   // the provider's answer only
    var done = opts.complete && opts.complete.partial && !opts.complete.rest ? compact(opts.complete.name) : null;
    return list.map(function (it, i) {
      var tr = tier(query, it, !!opts.albumTier);
      if (!album && tr === T.ARTIST && byArtist[compact(it.artist)] >= 3) tr = T.EXACT + 0.3;
      if (done && compact(String(it.artist || '').split(/\s*(?:,|&|\bfeat\.?|\bft\.?|\bwith\b)\s*/i)[0]) === done) tr = Math.max(tr, T.EXACT + 0.3);
      var s = tr + W * pop[i];
      if (opts.boost) s += 0.4 * Math.max(0, Math.min(1, +opts.boost(it) || 0));
      var text = [it.title, it.album || '', it.artist].join(' ');
      if (!wantsJunk && JUNK.test(text)) s -= 4;
      else if (!wantsEdit && EDIT.test(String(it.title || ''))) s -= 0.5;
      if (album) {
        var k = String(it.kind || '').toLowerCase();
        if (/^various/i.test(it.artist || '') && !/various/i.test(query)) s -= 0.8;
        else if (k === 'compilation') s -= 0.4;
        else if (k === 'single') s -= 0.2;
        else if (k === 'album') s += 0.3;
      }
      return { it: it, s: s, i: i };
    }).sort(function (a, b) { return (b.s - a.s) || (a.i - b.i); }).map(function (x) { return x.it; });
  }

  /* ARTIST COMPLETION (2026-12-07). Apple's song index matches whole words,
     so "radioh" as a song search drifts to Lady Gaga and "frank ocean nik"
     never reaches Nikes; its ARTIST index completes partial names ("radioh"
     -> Radiohead) and rides the same request (entity=musicArtist,song).
     `completion` reads those artist answers: the query is the start of an
     artist's name (3+ letters), or starts with an artist's whole name and
     has words left (`rest`). Apple's artist index answers best-known first
     ("bohemian" -> Queen, "hello" -> Adele, "stay" -> Rihanna: measured), so
     a partial name is completed only from its FIRST artist; a whole name the
     query starts with may be any of them. Returns { id, name, rest, partial } or null. */
  function completion(query, artists) {
    var qf = fold(query), qn = qf.replace(/ /g, ''), qw = qf ? qf.split(' ') : [];
    if (qn.length < 3) return null;
    var list = (artists || []).filter(function (a) { return a && a.name; });
    for (var i = 0; i < Math.min(1, list.length); i++) {
      var a = list[i], an = compact(a.name), an2 = an.replace(/^the/, '');
      if (an === qn || an2 === qn) return { id: a.id, name: a.name, rest: '', partial: false };
      var af = fold(a.name), af2 = af.replace(/^the /, '');
      if ((af + ' ').indexOf(qf) === 0 || (af2 + ' ').indexOf(qf) === 0 || an.indexOf(qn) === 0) return { id: a.id, name: a.name, rest: '', partial: true };
    }
    for (var j = 0; j < list.length; j++) {
      var sp = artistSpan(qw, list[j].name);
      if (sp && sp[0] === 0 && sp[1] < qw.length - 1) return { id: list[j].id, name: list[j].name, rest: qw.slice(sp[1] + 1).join(' '), partial: false };
    }
    return null;
  }
  /* Whether the answer already holds what the completion points at, so the
     one extra lookup (the artist's popular songs / discography, batched and
     cached) is only spent when it adds something: a partial name with fewer
     than 5 of the artist's records, a title still being typed that none of
     the artist's records start with. A query that IS a name ("drake",
     "fancy") never expands: Apple's own answer is about that word. */
  function needsExpansion(c, items) {
    if (!c || (!c.partial && !c.rest)) return false;
    var an = compact(c.name), mine = (items || []).filter(function (it) { return compact(it.artist) === an || compact(String(it.artist || '').split(/\s*(?:,|&|\bfeat\.?|\bft\.?|\bwith\b)\s*/i)[0]) === an; });
    if (!c.rest) return mine.length < 5;
    var rn = compact(c.rest), rw = fold(c.rest).split(' ');
    return !mine.some(function (it) {
      var tf = fold(baseTitle(it.title)), tws = tf.split(' ');
      return tf.replace(/ /g, '').indexOf(rn) === 0 || rw.every(function (w) { return tws.some(function (t) { return t.indexOf(w) === 0; }); });
    });
  }

  root.SearchRank = { completion: completion, needsExpansion: needsExpansion, copies: copies, songKey: songKey, fold: fold, compact: compact, baseTitle: baseTitle, tier: tier, weight: weight, rank: rank, JUNK: JUNK, EDIT: EDIT, T: T };
})(typeof window !== 'undefined' ? window : globalThis);
