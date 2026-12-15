/* SONG MATCH (1.02): the one answer matcher for Song Rush, shared by the
   catalogue route (api/catalogue.js ?path=artist-songs, which dedupes an
   artist's songs with it) and the game (assets/songrush.js, which marks a
   typed answer with it). `node scripts/songmatch.selfcheck.mjs` pins the
   behaviour. Pure, no DOM, no network.

   A song is { t: display title, k: [keys] }. A key is the title folded to
   lowercase letters and digits with no spaces (accents folded, & = and,
   $ = s, a leading "the"/"a" dropped), so punctuation, spacing and case never
   decide anything. A song carries several keys because one song has several
   legitimate names: "(I Can't Get No) Satisfaction" is also "Satisfaction"
   and "I Can't Get No Satisfaction".

   match(input, index, found, opts):
   - exact: the input's key is one of a song's keys.
   - fuzzy (only when opts.fuzzy, i.e. on Enter): Damerau-Levenshtein
     (optimal string alignment) against every key, allowed 0 edits up to 4
     characters, 1 for 5-8, 2 for 9+; taken only when exactly one song sits
     at the best distance and the input is at least 60% of that key's length.
   - a song already found answers { dup } rather than scoring twice.
   - `held` is true when an exact match is also the start of another unfound
     song's key ("Yesterday" / "Yesterday Once More"): the game waits for
     Enter or a pause before taking it, so typing on is never cut short. */
(function (root) {
  'use strict';

  function fold(s) {
    return String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      .replace(/&/g, ' and ').replace(/\$/g, 's').replace(/['\u2018\u2019`]/g, '')
      .replace(/[^a-z0-9]+/g, ' ').trim();
  }
  function key(s) {
    var f = fold(s);
    var k = f.replace(/^(the|a) (?=\S)/, '').replace(/ /g, '');
    return k || f.replace(/ /g, '');
  }

  var VERSION = '(remaster(ed)?|re-?master|version|edit|mix|remix|mono|stereo|deluxe|edition|anniversary|single|live|acoustic|demo|instrumental|radio|bonus|explicit|clean|session|sessions|take|recorded|unplugged|re-?recorded|from|soundtrack|ost|original|extended|reprise|interlude|sped up|slowed)';
  var CREDIT = /\s*[([](feat|ft|featuring|with|prod|starring)\.?\s[^)\]]*[)\]]/gi;
  var TAIL = new RegExp('\\s+[-\u2013\u2014]\\s+.*\\b' + VERSION + '\\b.*$', 'i');
  var BRACKET_VERSION = new RegExp('\\s*[([][^)\\]]*\\b' + VERSION + '\\b[^)\\]]*[)\\]]', 'gi');
  var TAIL_CREDIT = /\s+[-\u2013\u2014]?\s*\b(feat|ft|featuring)\.?\s.*$/i;

  /* The title as a person would name it: credits and edition tails gone,
     anything else (a real parenthetical) kept. "Sick (feat. X) - 2011
     Remaster" -> "Sick". */
  function clean(t) {
    var s = String(t == null ? '' : t).replace(/\s+/g, ' ').trim();
    var out = s.replace(CREDIT, '').replace(TAIL, '').replace(BRACKET_VERSION, '').replace(TAIL_CREDIT, '').trim();
    return out || s;
  }

  /* Every legitimate name for one (already clean) title. */
  function keysFor(title) {
    var t = clean(title), out = [];
    function add(s) { var k = key(s); if (k && k.length >= 1 && out.indexOf(k) < 0) out.push(k); }
    add(t);
    // Brackets dropped, words kept: "(I Can't Get No) Satisfaction" -> "I Can't Get No Satisfaction".
    add(t.replace(/[()[\]]/g, ' '));
    // Bracketed words dropped: -> "Satisfaction". Only when something real is left.
    var bare = t.replace(/\s*[([][^)\]]*[)\]]\s*/g, ' ').trim();
    if (bare && key(bare).length >= 3) add(bare);
    // "Title / Other Title" double A-sides and medleys: each half is a name.
    if (t.indexOf(' / ') > 0) t.split(' / ').forEach(function (p) { if (key(p).length >= 3) add(p); });
    // "Part 1"/"Pt. 1" and "Number"/"No." spellings.
    var alt = t.replace(/\bpt\.?\s*(\d)/gi, 'Part $1').replace(/\bno\.\s*(\d)/gi, 'Number $1');
    if (alt !== t) add(alt);
    // Digits and words for small numbers ("2 Become 1" / "Two Become One").
    var W = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
    var spelled = t.replace(/\b(10|[0-9])\b/g, function (d) { return W[+d]; });
    if (spelled !== t) add(spelled);
    var digits = t.replace(new RegExp('\\b(' + W.join('|') + ')\\b', 'gi'), function (w) { return String(W.indexOf(w.toLowerCase())); });
    if (digits !== t) add(digits);
    return out;
  }

  /* Optimal string alignment distance with an early exit past `max`. */
  function dist(a, b, max) {
    var la = a.length, lb = b.length;
    if (Math.abs(la - lb) > max) return max + 1;
    if (!la) return lb; if (!lb) return la;
    var prev2 = null, prev = new Array(lb + 1), cur = new Array(lb + 1), j;
    for (j = 0; j <= lb; j++) prev[j] = j;
    for (var i = 1; i <= la; i++) {
      cur[0] = i; var rowMin = i;
      for (j = 1; j <= lb; j++) {
        var cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
        var v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
        if (prev2 && i > 1 && j > 1 && a.charCodeAt(i - 1) === b.charCodeAt(j - 2) && a.charCodeAt(i - 2) === b.charCodeAt(j - 1)) v = Math.min(v, prev2[j - 2] + 1);
        cur[j] = v; if (v < rowMin) rowMin = v;
      }
      if (rowMin > max) return max + 1;
      var tmp = prev2 || new Array(lb + 1); prev2 = prev; prev = cur; cur = tmp;
    }
    return prev[lb];
  }
  function allowance(n) { return n <= 4 ? 0 : (n <= 8 ? 1 : 2); }

  /* songs: [{ t, k? }] -> an index the matcher can use. */
  function index(songs) {
    var byKey = Object.create(null), list = [];
    (songs || []).forEach(function (s, i) {
      var ks = (s.k && s.k.length) ? s.k : keysFor(s.t);
      list.push({ i: i, k: ks });
      ks.forEach(function (k) { (byKey[k] = byKey[k] || []).push(i); });
    });
    return { byKey: byKey, list: list, n: list.length };
  }

  function match(input, idx, found, opts) {
    found = found || {};
    var q = key(input);
    if (!q || q.length < 2 && !(idx.byKey[q])) return { none: true, q: q };
    var hits = idx.byKey[q];
    if (hits) {
      var open = hits.filter(function (i) { return !found[i]; });
      if (!open.length) return { dup: true, song: hits[0], exact: true, q: q };
      var song = open[0];
      var held = idx.list.some(function (e) {
        if (found[e.i] || e.i === song) return false;
        return e.k.some(function (k) { return k.length > q.length && k.indexOf(q) === 0; });
      });
      return { song: song, exact: true, held: held, q: q };
    }
    if (!(opts && opts.fuzzy)) return { none: true, q: q };
    var max = allowance(q.length);
    if (!max) return { none: true, q: q };
    var best = max + 1, at = [];
    idx.list.forEach(function (e) {
      var d = max + 1;
      e.k.forEach(function (k) {
        if (q.length < Math.ceil(k.length * 0.6)) return;
        var lim = Math.min(max, allowance(k.length));
        if (!lim) return;
        var x = dist(q, k, lim);
        if (x <= lim && x < d) d = x;
      });
      if (d < best) { best = d; at = [e.i]; }
      else if (d === best && d <= max) at.push(e.i);
    });
    if (best > max) return { none: true, q: q };
    var openAt = at.filter(function (i) { return !found[i]; });
    if (!openAt.length) return at.length === 1 ? { dup: true, song: at[0], fuzzy: true, q: q } : { none: true, q: q };
    if (openAt.length > 1) return { none: true, ambiguous: true, q: q };
    return { song: openAt[0], fuzzy: true, q: q };
  }

  /* An artist's raw titles, most popular first -> one entry per song.
     Used by the catalogue route; the game trusts what it is given. */
  function dedupe(titles) {
    var out = [], seen = Object.create(null);
    (titles || []).forEach(function (raw) {
      var t = clean(raw);
      var k = key(t);
      if (!k || seen[k]) return;
      var ks = keysFor(t);
      // A later pressing under another of this song's names is the same song.
      if (ks.some(function (x) { return seen[x] && seen[x].main; })) return;
      seen[k] = { main: true };
      ks.forEach(function (x) { if (!seen[x]) seen[x] = { main: false }; });
      out.push(t);
    });
    return out;
  }

  var api = { fold: fold, key: key, clean: clean, keysFor: keysFor, dist: dist, allowance: allowance, index: index, match: match, dedupe: dedupe };
  root.SongMatch = api;
})(typeof window !== 'undefined' ? window : globalThis);
