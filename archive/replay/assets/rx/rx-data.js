/* ================================================================
   VINALL REPLAY 1.0.2 — the data seam (window.RxData).

   ONE PURE FUNCTION, TWO SOURCES. compute(input, rows, period, who) turns
     input — the crate exactly as localStorage holds it ({ albums, songs, liked },
             albums scored 0–100, songs 0–10, each with a score history), and
     rows  — listening_days rows ({ day, artist, track, album, plays, ms }) from
             the user's own Spotify export,
   into everything Replay shows. The demo source fabricates both in those exact
   shapes; the live source reads them from localStorage and listening_days.
   Swapping source is the only difference, so live data replaces the demo
   without touching a page.

   Honesty rules carried over from Replay: minutes/plays come only from
   listening rows, never estimated from ratings; there is no hour-of-day in
   the data, so nothing here claims time-of-day habits; genres come from the
   user's own rated albums (an artist takes the genre of their rated albums).
   ================================================================ */
(function (root) {
  'use strict';
  var R = root.ReplayCore;
  var DAY = 864e5;
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  function rng(seed) { var s = seed >>> 0 || 1; return function () { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
  function fold(s) { return R ? R.foldName(s) : String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
  function firstArtist(s) { return R ? R.firstArtist(s) : String(s || ''); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function dayKey(ms) { var d = new Date(ms); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function dayStart(s) { var p = String(s).split('-'); return new Date(+p[0], +p[1] - 1, +p[2]).getTime(); }
  function mean(a) { return a.length ? a.reduce(function (x, y) { return x + y; }, 0) / a.length : 0; }
  function sd(a) { var m = mean(a); return a.length > 1 ? Math.sqrt(mean(a.map(function (x) { return (x - m) * (x - m); }))) : 0; }
  function hash(s) { var h = 2166136261; s = String(s); for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

  /* Genre families: the crate's genre strings vary ("Hip Hop", "Rap/Hip Hop",
     "Alternative"), Replay talks in eight families with fixed colours. */
  var FAMILIES = [
    { id: 'electronic', name: 'Electronic', color: '#4fd1ff', re: /electr|dance|house|techno|jungle|drum|garage|ambient|idm|dubstep|edm/ },
    { id: 'hiphop', name: 'Hip-Hop', color: '#ff6a3d', re: /hip|rap|grime|drill|trap/ },
    { id: 'rnb', name: 'R&B & Soul', color: '#c77dff', re: /r&b|rnb|soul|funk|neo/ },
    { id: 'jazz', name: 'Jazz', color: '#ffb340', re: /jazz|swing|bebop|fusion/ },
    { id: 'indie', name: 'Indie & Alt', color: '#7ee081', re: /indie|alt|psych|shoegaze|post/ },
    { id: 'rock', name: 'Rock', color: '#ff3b5c', re: /rock|punk|metal|grunge|britpop/ },
    { id: 'folk', name: 'Folk', color: '#e8d5a8', re: /folk|singer|country|acoustic|americana/ },
    { id: 'pop', name: 'Pop', color: '#ff7ac6', re: /pop/ }
  ];
  function family(g) {
    g = String(g || '').toLowerCase(); if (!g) return null;
    for (var i = 0; i < FAMILIES.length; i++) if (FAMILIES[i].re.test(g)) return FAMILIES[i];
    return null;
  }
  var FAM = {}; FAMILIES.forEach(function (f) { FAM[f.id] = f; });

  /* ---- the demo -----------------------------------------------------------
     Real records (metadata only, no artwork anywhere), invented ratings and
     invented listening, for an invented listener. Marked DEMO everywhere. */
  // [album, artist, year, genre, [tracks], score(0-100), taste]
  // taste: which era pulls it, 'core' = all year, 'guilty'/'shelf' = Verdict cases
  var CAT = [
    ['Actual Life 3 (January 1 - September 9 2022)', 'Fred again..', 2022, 'Electronic', ['Delilah (pull me out of this)', 'Kyle (i found you)', 'Turn On The Lights again..'], 94, 'night'],
    ['In Waves', 'Jamie xx', 2024, 'Electronic', ['Baddy On The Floor', 'Life', 'Treat Each Other Right'], 88, 'night'],
    ['Isles', 'Bicep', 2021, 'Electronic', ['Apricots', 'Atlas', 'Saku'], 86, 'night'],
    ['Untrue', 'Burial', 2007, 'Electronic', ['Archangel', 'Untrue', 'Near Dark'], 97, 'night'],
    ['Mezzanine', 'Massive Attack', 1998, 'Trip Hop Electronic', ['Teardrop', 'Angel', 'Inertia Creeps'], 92, 'night'],
    ['Silence Is Loud', 'Nia Archives', 2024, 'Jungle', ['Silence Is Loud', 'Crowded Roomz', 'Unfinished Business'], 73, 'night'],
    ['99.9%', 'Kaytranada', 2016, 'Electronic', ['Glowed Up', 'Lite Spots', 'Bus Ride'], 79, 'night'],
    ['Discovery', 'Daft Punk', 2001, 'Dance', ['Digital Love', 'One More Time', 'Harder, Better, Faster, Stronger'], 95, 'core'],
    ['BRAT', 'Charli xcx', 2024, 'Pop', ['360', 'Von dutch', 'Sympathy is a knife', 'Apple'], 91, 'summer'],
    ["Short n' Sweet", 'Sabrina Carpenter', 2024, 'Pop', ['Espresso', 'Please Please Please', 'Taste'], 63, 'guilty'],
    ['The Rise and Fall of a Midwest Princess', 'Chappell Roan', 2023, 'Pop', ['Pink Pony Club', 'Hot To Go!', 'Casual'], 81, 'summer'],
    ['RENAISSANCE', 'Beyoncé', 2022, 'Dance Pop', ['CUFF IT', 'BREAK MY SOUL', 'ALIEN SUPERSTAR'], 89, 'summer'],
    ['The Tortured Poets Department', 'Taylor Swift', 2024, 'Pop', ['Fortnight', 'Down Bad', 'So Long, London'], 52, 'guilty'],
    ['Moon Music', 'Coldplay', 2024, 'Pop', ['feelslikeimfallinginlove', 'WE PRAY', 'GOOD FEELiNGS'], 41, 'guilty'],
    ['HIT ME HARD AND SOFT', 'Billie Eilish', 2024, 'Pop', ['BIRDS OF A FEATHER', 'LUNCH', 'WILDFLOWER'], 74, 'summer'],
    ['For Emma, Forever Ago', 'Bon Iver', 2007, 'Folk', ['Skinny Love', 'Flume', 're: Stacks'], 93, 'cold'],
    ['Punisher', 'Phoebe Bridgers', 2020, 'Indie Folk', ['Kyoto', 'Garden Song', 'I Know The End'], 90, 'cold'],
    ['Pink Moon', 'Nick Drake', 1972, 'Folk', ['Pink Moon', 'Place To Be', 'Road'], 96, 'cold'],
    ['Blue', 'Joni Mitchell', 1971, 'Folk', ['A Case Of You', 'River', 'California'], 100, 'shelf'],
    ['Be the Cowboy', 'Mitski', 2018, 'Indie', ['Nobody', 'Geyser', 'Washing Machine Heart'], 87, 'cold'],
    ['xx', 'The xx', 2009, 'Indie', ['Intro', 'Crystalised', 'VCR'], 88, 'cold'],
    ['Two Star & The Dream Police', 'Mk.gee', 2024, 'Alternative', ['Are You Looking Up', 'Alesis', 'Dream Police'], 90, 'cold'],
    ['In Rainbows', 'Radiohead', 2007, 'Alternative', ['Weird Fishes/Arpeggi', 'Reckoner', 'Nude'], 100, 'shelf'],
    ['Currents', 'Tame Impala', 2015, 'Psychedelic', ['Let It Happen', 'The Less I Know The Better', 'Eventually'], 76, 'core'],
    ['Romance', 'Fontaines D.C.', 2024, 'Post-Punk Rock', ['Starburster', 'Favourite', 'In The Modern World'], 89, 'core'],
    ['AM', 'Arctic Monkeys', 2013, 'Rock', ['Do I Wanna Know?', 'Arabella', "Why'd You Only Call Me When You're High?"], 74, 'guilty'],
    ['Rumours', 'Fleetwood Mac', 1977, 'Rock', ['Dreams', 'The Chain', 'Go Your Own Way'], 98, 'shelf'],
    ["(What's the Story) Morning Glory?", 'Oasis', 1995, 'Britpop Rock', ['Champagne Supernova', "Don't Look Back In Anger", 'Wonderwall'], 70, 'core'],
    ['Parklife', 'Blur', 1994, 'Britpop', ['This Is A Low', 'Girls & Boys', 'Parklife'], 86, 'shelf'],
    ['Wet Leg', 'Wet Leg', 2022, 'Indie Rock', ['Chaise Longue', 'Ur Mum', 'Wet Dream'], 66, 'summer'],
    ['Sometimes I Might Be Introvert', 'Little Simz', 2021, 'Hip Hop', ['Introvert', 'Woman', 'I Love You, I Hate You'], 99, 'core'],
    ['GNX', 'Kendrick Lamar', 2024, 'Hip Hop', ['luther', 'squabble up', 'tv off'], 92, 'summer'],
    ['Blonde', 'Frank Ocean', 2016, 'R&B', ['Nights', 'Pink + White', 'Self Control', 'Ivy'], 100, 'core'],
    ['SOS', 'SZA', 2022, 'R&B', ['Kill Bill', 'Snooze', 'Nobody Gets Me'], 78, 'summer'],
    ['Back to Black', 'Amy Winehouse', 2006, 'Soul', ['Back To Black', 'Tears Dry On Their Own', 'Rehab'], 95, 'smoke'],
    ['Untitled (Black Is)', 'SAULT', 2020, 'Soul', ['Wildfires', 'Hard Life', "Don't Shoot Guns Down"], 91, 'smoke'],
    ['Baduizm', 'Erykah Badu', 1997, 'Neo Soul', ['On & On', 'Next Lifetime', 'Appletree'], 90, 'smoke'],
    ["Dance, No One's Watching", 'Ezra Collective', 2024, 'Jazz', ['God Gave Me Feet For Dancing', 'Ajala', 'Hear My Cry'], 93, 'smoke'],
    ['Could We Be More', 'Kokoroko', 2022, 'Jazz', ["We Give Thanks", "Something's Going On", 'Dide O'], 88, 'smoke'],
    ['Endlessness', 'Nala Sinephro', 2024, 'Jazz', ['Continuum 1', 'Continuum 3', 'Continuum 6'], 100, 'smoke'],
    ['Promises', 'Floating Points, Pharoah Sanders & LSO', 2021, 'Jazz', ['Movement 1', 'Movement 6', 'Movement 9'], 100, 'smoke'],
    ['Black Sands', 'Bonobo', 2010, 'Electronic', ['Kiara', 'Kong', 'Black Sands'], 69, 'smoke']
  ];
  // Era weights by month (0 = Jan): which 'taste' each month leans on.
  var ERA_PLAN = [
    { cold: 5, night: 1 }, { cold: 5, night: 1.4 }, { cold: 3.5, night: 2.5 },
    { night: 5, cold: 1 }, { night: 5.5, summer: 0.8 }, { night: 4, summer: 2.6 },
    { summer: 6, night: 1 }, { summer: 6.5 }, { smoke: 3, summer: 2.5 },
    { smoke: 5.5, night: 1 }, { smoke: 6, cold: 0.6 }, { smoke: 5.5, cold: 1.4 }
  ];
  var DEMO_PRE = ['Kendrick Lamar', 'SZA', 'Beyoncé', 'Billie Eilish', 'Kaytranada', 'Bicep', 'Bonobo', 'Mitski', 'Phoebe Bridgers', 'Jamie xx', 'Sabrina Carpenter', 'Bon Iver', 'Radiohead', 'Frank Ocean', 'Daft Punk', 'Fleetwood Mac', 'Massive Attack', 'Joni Mitchell', 'Arctic Monkeys', 'Oasis', 'Blur', 'Amy Winehouse', 'Burial', 'Tame Impala', 'Little Simz', 'The xx', 'Taylor Swift', 'Coldplay'];

  function demoSource(year, untilMs) {
    var rnd = rng(20260 + year);
    var start = new Date(year, 0, 1).getTime();
    var end = Math.min(new Date(year + 1, 0, 1).getTime(), untilMs || Date.now());
    var albums = {}, songs = {}, rows = [];
    var pre = {}; DEMO_PRE.forEach(function (a) { pre[a] = 1; });
    // Ratings: a record already known is rated before the year; a discovery is
    // rated a few weeks into its era. A handful change their mind mid-year.
    CAT.forEach(function (c, i) {
      var id = 'rxd' + i, eraMonth = { cold: 1, night: 4, summer: 6, smoke: 9, core: 0, guilty: 5, shelf: 0 }[c[6]];
      var t = pre[c[1]] ? start - (200 + Math.floor(rnd() * 900)) * DAY : start + ((eraMonth * 30.4) + 10 + rnd() * 30) * DAY;
      var h = [{ s: c[5], t: t }];
      if (c[1] === 'Joni Mitchell' || c[1] === 'Radiohead') h = [{ s: 96, t: t }, { s: 100, t: start + (40 + rnd() * 200) * DAY }];
      else if (pre[c[1]] && i % 3 === 0) h = [{ s: Math.max(30, c[5] - 6), t: t }, { s: c[5], t: start + (20 + rnd() * 300) * DAY }];
      else if (i % 7 === 3) { h = [{ s: Math.max(30, c[5] - 14), t: t }, { s: c[5], t: Math.min(end - DAY, t + (60 + rnd() * 90) * DAY) }]; }
      albums[id] = { id: id, name: c[0], artist: c[1], year: String(c[2]), genre: c[3], art: '', score: c[5], history: h };
      c[4].forEach(function (tr, j) {
        var s10 = Math.max(3, Math.min(10, Math.round(c[5] / 10 + (j === 0 ? 0.4 : -0.3) + (rnd() - 0.5) * 1.6)));
        if (tr === 'Espresso') s10 = 6; if (tr === 'Fortnight') s10 = 5; if (tr === 'feelslikeimfallinginlove') s10 = 4;
        var sid = id + 't' + j;
        songs[sid] = { id: sid, name: tr, artist: c[1], albumName: c[0], albumId: id, art: '', score: s10, history: [{ s: s10, t: t + DAY }] };
      });
    });
    // Listening: one day at a time. Minutes swell at weekends, the summer and
    // one festival weekend; picks lean on the month's era.
    var trackPool = [];
    CAT.forEach(function (c) { c[4].forEach(function (tr, j) { trackPool.push({ c: c, track: tr, j: j }); }); });
    var albumW = CAT.map(function (c) {
      var base = c[5] / 100; if (c[6] === 'guilty') base = 1.8; if (c[6] === 'shelf') base = 0.07;
      if (c[1] === 'Fred again..') base = 2.4; if (c[1] === 'Charli xcx') base = 2.2;
      return base;
    });
    for (var d = start, n = 0; d < end; d += DAY, n++) {
      var dt = new Date(d), mo = dt.getMonth(), dow = dt.getDay(), plan = ERA_PLAN[mo];
      var mins = 70 + 28 * Math.sin((n / 365) * Math.PI * 2 - 1.2) + (dow === 0 || dow === 6 ? 46 : 0) + (rnd() - 0.4) * 60;
      if (mo === 6 && dt.getDate() >= 17 && dt.getDate() <= 19) mins += 260;     // festival weekend
      if (mo === 11 && dt.getDate() <= 8) mins += 20;
      if (rnd() < 0.035) mins = 8 + rnd() * 15;                                   // quiet day
      mins = Math.max(4, mins);
      var picked = {}, left = mins * 60000;
      while (left > 0) {
        // weighted pick: era weight × album affinity × track position
        var tot = 0, ws = trackPool.map(function (p) {
          var ci = CAT.indexOf(p.c), era = plan[p.c[6]] || (p.c[6] === 'core' ? 1.3 : p.c[6] === 'guilty' ? 1.1 : 0.12);
          var w = era * albumW[ci] * (p.j === 0 ? 2.2 : p.j === 1 ? 1.1 : 0.6); tot += w; return w;
        });
        var r = rnd() * tot, k = 0; while (r > ws[k]) { r -= ws[k]; k++; }
        var p = trackPool[Math.min(k, trackPool.length - 1)], len = (2.6 + (hash(p.track) % 260) / 100) * 60000;
        var key = p.c[1] + '\u0001' + p.track;
        if (!picked[key]) picked[key] = { day: dayKey(d), artist: p.c[1], track: p.track, album: p.c[0], plays: 0, ms: 0 };
        picked[key].plays++; picked[key].ms += Math.round(len); left -= len;
      }
      Object.keys(picked).forEach(function (k) { rows.push(picked[k]); });
    }
    // The demo listener's earlier years: the artists they already played before this one.
    return { input: { albums: albums, songs: songs, liked: {} }, rows: rows, demo: true, from: start, to: end, name: 'Sam', history: { from: start - 3 * 365 * DAY, known: DEMO_PRE } };
  }

  /* ---- live ----------------------------------------------------------------
     The crate from localStorage; listening_days for the period (RLS: own rows
     only). Rules learnt the hard way:
       * PostgREST caps a read at 1000 rows, so it is paged, and the pages are
         ordered by the table's own key (day, k). Ordering by day alone is not
         unique: rows of one day can come back in a different order for each
         page, so a page boundary duplicated some rows and dropped others, and
         the totals changed from one open to the next.
       * The exact row count is asked for first and every row is fetched; if
         that is impossible the model says so (truncated) rather than quietly
         losing the end of the year.
       * "New artist" needs the person's EARLIER listening, which is not in
         this period's rows. replay_listening() answers it on the server from
         the whole history; it is only believed when that history starts well
         before the period. */
  function lsJSON(k) { try { return JSON.parse(localStorage.getItem(k)) || null; } catch (e) { return null; } }
  var MAX_ROWS = 250000;
  function liveSource(year) {
    var input = {
      albums: (typeof root.loadAlbums === 'function' ? root.loadAlbums() : lsJSON('crate_albums_v1')) || {},
      songs: (typeof root.loadSongs === 'function' ? root.loadSongs() : lsJSON('crate_songs_v1')) || {},
      liked: lsJSON('crate_liked_songs_v1') || {}
    };
    var start = new Date(year, 0, 1).getTime(), end = Math.min(new Date(year + 1, 0, 1).getTime(), Date.now() + DAY);
    var cl = root.Cloud && Cloud.client ? Cloud.client() : null;
    var user = root.Cloud && Cloud.getUser ? Cloud.getUser() : null;
    var name = (user && (user.user_metadata && (user.user_metadata.username || user.user_metadata.name))) || '';
    var base = { input: input, rows: [], demo: false, from: start, to: end, name: name, summary: null, truncated: false };
    if (!cl || !user) return Promise.resolve(base);
    var lo = dayKey(start), hi = dayKey(end);
    function q() { return cl.from('listening_days').select('day,k,artist,track,album,plays,ms').gte('day', lo).lt('day', hi); }
    var PAGE = 1000;
    var count = Promise.resolve(cl.from('listening_days').select('day', { count: 'exact', head: true }).gte('day', lo).lt('day', hi))
      .then(function (r) { if (r.error) throw r.error; return r.count == null ? null : +r.count; });
    var rows = [];
    function page(off, want) {
      return Promise.resolve(q().order('day', { ascending: true }).order('k', { ascending: true }).range(off, off + PAGE - 1)).then(function (r) {
        if (r.error) throw r.error;
        var d = r.data || []; rows = rows.concat(d);
        var more = want != null ? rows.length < want : d.length === PAGE;
        return more && d.length && rows.length < MAX_ROWS ? page(off + PAGE, want) : rows;
      });
    }
    // The server's own summary of the period and of the whole history: discovery and a cross-check.
    var summ = Promise.resolve(cl.rpc('replay_listening', { p_from: lo, p_to: dayKey(end - DAY) }))
      .then(function (r) { return r && !r.error ? r.data : null; }, function () { return null; });
    return count.then(function (want) {
      return page(0, want).then(function (rs) {
        return summ.then(function (sm) {
          return { input: input, rows: rs, demo: false, from: start, to: end, name: name, summary: sm,
            truncated: (want != null && rs.length < want) || rs.length >= MAX_ROWS, expected: want };
        });
      });
    });
  }

  /* ---- keys ----------------------------------------------------------------
     One song is one `k`: the importer's key (VinalListening.keyOf), which folds
     "feat." credits and "- Remastered 2011"-style suffixes so every version of
     a song is one song. Replay used to re-key rows by raw title, which split a
     song into several entries with smaller, disagreeing play counts. Rows that
     predate `k` (and the demo) get the same key from the same rule. */
  function norm(s) {
    var t = String(s || '')
      .replace(/\((feat|with)[^)]*\)/gi, '')
      .replace(/\[(feat|with)[^\]]*\]/gi, '')
      .replace(/-\s*(feat|with)\b.*$/i, '')
      .replace(/-\s*(\d{4}\s*)?(remaster|remastered|remix|radio edit|single version|album version|mono|stereo)\b.*$/i, '')
      .replace(/[^a-z0-9]/gi, '')
      .toLowerCase();
    if (t) return t;
    return String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
  }
  function trackKey(r) { return r.k || (norm(r.artist) + '|' + norm(r.track)); }
  // An artist is the whole artist credit as Spotify writes it ("Simon & Garfunkel"
  // is one act, not "Simon"), folded the way the server folds it.
  function artistKey(s) { return fold(s); }
  // Album and song titles from the crate vs the export: editions are one record.
  function ed(s) {
    return fold(String(s || '')
      .replace(/\s*[\(\[][^\)\]]*(deluxe|remaster|edition|expanded|anniversary|version|bonus|explicit|mono|stereo|live)[^\)\]]*[\)\]]/gi, '')
      .replace(/\s+-\s+.*(deluxe|remaster|edition|version|mono|stereo).*$/i, ''));
  }

  /* ---- the arithmetic ------------------------------------------------------ */
  function hist(it) { return R ? R.hist(it) : (it.history || []); }
  function scoreAt(it, t) { return R ? R.scoreAt(it, t) : it.score; }
  function round1(x) { return Math.round(x * 10) / 10; }

  function compute(src, opts) {
    opts = opts || {};
    var input = src.input, rows = src.rows || [], start = src.from, end = src.to;
    var year = new Date(start).getFullYear();
    var albums = Object.keys(input.albums || {}).map(function (k) { return input.albums[k]; }).filter(Boolean);
    var songs = Object.keys(input.songs || {}).map(function (k) { return input.songs[k]; }).filter(Boolean);

    // Ratings as they stood at the period's end.
    var arows = albums.map(function (a) { return { id: a.id, name: a.name, artist: a.artist, year: +a.year || null, genre: a.genre, fam: family(a.genre), score: scoreAt(a, end), first: (hist(a)[0] || {}).t || 0, h: hist(a) }; })
      .filter(function (a) { return typeof a.score === 'number' && !isNaN(a.score); });
    var srows = songs.map(function (s) { return { id: s.id, name: s.name, artist: s.artist, album: s.albumName || s.album || '', albumId: s.albumId, score: scoreAt(s, end), first: (hist(s)[0] || {}).t || 0 }; })
      .filter(function (s) { return typeof s.score === 'number' && !isNaN(s.score); });
    var ratedIn = arows.filter(function (a) { return a.h.some(function (x) { return x.t >= start && x.t < end; }); });

    // Artist -> genre family, from the user's own rated albums. Keyed by the whole
    // credit and by its first name, so "Floating Points, Pharoah Sanders & LSO"
    // still finds Floating Points.
    var artFam = {};
    arows.forEach(function (a) { if (!a.fam) return; [artistKey(a.artist), artistKey(firstArtist(a.artist))].forEach(function (k) { if (k && !artFam[k]) artFam[k] = a.fam; }); });
    function famOf(raw) { return artFam[artistKey(raw)] || artFam[artistKey(firstArtist(raw))] || null; }
    var albumScore = {}; arows.forEach(function (a) { albumScore[ed(a.name) + '|' + artistKey(firstArtist(a.artist))] = a; });
    var songScore = {}; srows.forEach(function (s) { songScore[norm(s.artist).split('|')[0] + '|' + norm(s.name)] = s; songScore['f|' + ed(s.name) + '|' + artistKey(firstArtist(s.artist))] = s; });
    function songRated(t) { return songScore[trackKey(t)] || songScore['f|' + ed(t.name) + '|' + artistKey(firstArtist(t.artist))] || null; }

    /* Listening: one pass, one key per song, per artist, per album. */
    var lastDay = -1;
    rows.forEach(function (r) { var i = Math.round((dayStart(r.day) - start) / DAY); if (i > lastDay) lastDay = i; });
    var spanDays = Math.max(1, Math.round((end - start) / DAY));
    var nDays = Math.max(1, Math.min(spanDays, lastDay + 1));
    var byDay = new Array(nDays).fill(0), artists = {}, tracks = {}, albs = {}, monthMs = new Array(12).fill(0), monthFam = [], monthArt = [], monthTrk = [];
    for (var m = 0; m < 12; m++) { monthFam.push({}); monthArt.push({}); monthTrk.push({}); }
    var totalMs = 0, totalPlays = 0, coveredMs = 0;
    rows.forEach(function (r) {
      var t = dayStart(r.day), i = Math.round((t - start) / DAY); if (i < 0 || i >= nDays) return;
      var ms = +r.ms || 0, pl = +r.plays || 0, ak = artistKey(r.artist), mo = new Date(t).getMonth(), tk = trackKey(r);
      byDay[i] += ms; totalMs += ms; totalPlays += pl; monthMs[mo] += ms;
      var A = artists[ak] || (artists[ak] = { key: ak, name: r.artist, ms: 0, plays: 0, first: t, tracks: {} });
      A.ms += ms; A.plays += pl; if (t < A.first) A.first = t; A.tracks[tk] = 1;
      var T = tracks[tk] || (tracks[tk] = { key: tk, names: {}, name: r.track, artist: r.artist, album: r.album || '', ms: 0, plays: 0, days: 0 });
      T.ms += ms; T.plays += pl; T.days++; T.names[r.track] = (T.names[r.track] || 0) + pl; if (!T.album && r.album) T.album = r.album;
      if (r.album) { var bk = ed(r.album) + '|' + ak, B = albs[bk] || (albs[bk] = { key: bk, name: r.album, artist: r.artist, ms: 0, plays: 0, tracks: {} }); B.ms += ms; B.plays += pl; B.tracks[tk] = 1; }
      var f = famOf(r.artist); if (f) { monthFam[mo][f.id] = (monthFam[mo][f.id] || 0) + ms; coveredMs += ms; }
      monthArt[mo][ak] = (monthArt[mo][ak] || 0) + ms;
      monthTrk[mo][tk] = (monthTrk[mo][tk] || 0) + pl;
    });
    // A song's name is the version played most.
    Object.keys(tracks).forEach(function (k) { var T = tracks[k], best = 0; Object.keys(T.names).forEach(function (nm) { if (T.names[nm] > best) { best = T.names[nm]; T.name = nm; } }); });
    var hasListening = totalMs > 0;
    var minutes = Math.round(totalMs / 60000);
    var cumMs = [], acc = 0; byDay.forEach(function (v) { acc += v; cumMs.push(acc); });
    var cum = cumMs.map(function (v) { return Math.round(v / 60000); });
    var bestDay = 0; byDay.forEach(function (v, i) { if (v > byDay[bestDay]) bestDay = i; });
    var streak = 0, run = 0, activeDays = 0; byDay.forEach(function (v) { if (v > 0) activeDays++; run = v > 0 ? run + 1 : 0; if (run > streak) streak = run; });
    var milestones = [];
    if (hasListening) {
      // Round thresholds that suit this listener: a quarter, half and three-quarters of the year's total, rounded to something worth saying.
      var marks = [], niceSteps = [1000, 2500, 5000, 10000, 25000, 50000, 100000, 250000];
      var step = niceSteps.filter(function (s) { return minutes / s >= 2.2; }).pop() || 0;
      if (step) for (var mk = step; mk < minutes * 0.97; mk += step) marks.push(mk);
      if (marks.length > 4) marks = marks.filter(function (x, k) { return (k + 1) % Math.ceil(marks.length / 4) === 0; });
      marks.forEach(function (mk) { var i = cum.findIndex(function (c) { return c >= mk; }); if (i >= 0) milestones.push({ i: i, kind: 'mark', label: fmtK(mk), text: n0(mk) + ' minutes', date: fmtDate(start + i * DAY) }); });
      // A round-number pin within a fortnight of the biggest day would sit on top of it.
      milestones = milestones.filter(function (m) { return Math.abs(m.i - bestDay) > 14; });
      milestones.push({ i: bestDay, kind: 'peak', label: 'Biggest day', text: n0(Math.round(byDay[bestDay] / 60000)) + ' minutes', date: fmtDate(start + bestDay * DAY) });
      milestones.sort(function (a, b) { return a.i - b.i; });
    }

    var months = monthMs.map(function (ms, i) {
      var tt = monthTrk[i], top = Object.keys(tt).sort(function (a, b) { return tt[b] - tt[a]; })[0];
      return { m: i, label: MON[i], name: MONTHS[i], ms: ms, min: Math.round(ms / 60000), song: top ? { name: tracks[top].name, artist: tracks[top].artist } : null };
    }).filter(function (x, i) { return new Date(year, i, 1).getTime() < start + nDays * DAY; });

    /* Genres — weighted by listening where the artist has a family, else by ratings.
       coverage = the share of all minutes whose artist we could place in a family. */
    var gms = {}, gTot = 0;
    Object.keys(artists).forEach(function (k) { var f = famOf(artists[k].name); if (f) { gms[f.id] = (gms[f.id] || 0) + artists[k].ms; gTot += artists[k].ms; } });
    var genreBasis = 'listening';
    if (!gTot || gTot / Math.max(1, totalMs) < 0.12) {
      // Too little of the listening can be placed: say it from the ratings instead of pretending.
      genreBasis = 'ratings'; gms = {}; gTot = 0;
      (ratedIn.length >= 3 ? ratedIn : arows).forEach(function (a) { if (a.fam) { gms[a.fam.id] = (gms[a.fam.id] || 0) + 1; gTot++; } });
    }
    var genres = Object.keys(gms).map(function (id) {
      var f = FAM[id], rated = arows.filter(function (a) { return a.fam === f; });
      return { id: id, name: f.name, color: f.color, share: gms[id] / gTot, min: genreBasis === 'listening' ? Math.round(gms[id] / 60000) : 0, avg: rated.length ? Math.round(mean(rated.map(function (a) { return a.score; }))) : null, rated: rated.length, top: topArtistIn(id) };
    }).sort(function (a, b) { return b.share - a.share; });
    function topArtistIn(fid) {
      var best = null;
      if (genreBasis === 'listening') Object.keys(artists).forEach(function (k) { var f = famOf(artists[k].name); if (f && f.id === fid && (!best || artists[k].ms > best.ms)) best = artists[k]; });
      else arows.forEach(function (a) { if (a.fam && a.fam.id === fid && (!best || a.score > best.score)) best = { name: a.artist, score: a.score }; });
      return best ? best.name : '';
    }
    var H = 0; genres.forEach(function (g) { if (g.share > 0) H -= g.share * Math.log(g.share); });
    var breadth = genres.length > 1 ? H / Math.log(FAMILIES.length) : 0;
    var genreCoverage = genreBasis === 'listening' ? gTot / Math.max(1, totalMs) : null;

    /* The Critic — every album rated in the period */
    var cs = ratedIn.map(function (a) { return a.score; });
    var avg = cs.length ? mean(cs) : 0, spread = sd(cs);
    var dist = new Array(10).fill(0); cs.forEach(function (s) { dist[Math.min(9, Math.floor(s / 10))]++; });
    var perfect = ratedIn.filter(function (a) { return a.score === 100; });
    // A comparison only when a real, server-made aggregate came with the source. Never a constant.
    var community = src.community && src.community.avg != null && src.community.n >= 30 ? round1(src.community.avg) : null;
    var critic = {
      n: cs.length, avg: round1(avg), sd: round1(spread), dist: dist, perfect: perfect.map(pick),
      lowest: ratedIn.slice().sort(function (a, b) { return a.score - b.score; })[0] || null,
      highest: ratedIn.slice().sort(function (a, b) { return b.score - a.score; })[0] || null,
      community: community, lean: community != null ? round1(avg - community) : null,
      persona: persona(avg, spread, perfect.length / Math.max(1, cs.length)),
      changed: ratedIn.filter(function (a) { return a.h.length > 1; }).map(function (a) { var f = a.h[0].s, l = a.h[a.h.length - 1].s; return { name: a.name, artist: a.artist, from: f, to: l, d: l - f }; })
        .filter(function (c) { return c.d !== 0; }).sort(function (a, b) { return Math.abs(b.d) - Math.abs(a.d); }),
      mode: dist.indexOf(Math.max.apply(null, dist))
    };
    // Judged on the person's own scale, not against an invented room.
    function persona(a, s, pf) {
      if (a >= 84) return { id: 'romantic', name: 'The Romantic', line: 'You walk in wanting to love it, and usually do.' };
      if (a >= 76) return pf >= 0.08 ? { id: 'believer', name: 'The Believer', line: 'Generous, and not shy with a perfect score.' } : { id: 'generous', name: 'The Generous Ear', line: 'Kind to most. A 100 still has to earn it.' };
      if (a >= 67) return s >= 16 ? { id: 'decisive', name: 'The Decisive', line: 'Loves and hates, rarely shrugs.' } : { id: 'fair', name: 'The Fair Witness', line: 'Measured. When you go high, it means something.' };
      if (a >= 57) return { id: 'hard', name: 'The Hard Marker', line: 'Records owe you something before they start.' };
      return { id: 'exec', name: 'The Executioner', line: 'Most records leave your crate with a scar.' };
    }
    function pick(a) { return { name: a.name, artist: a.artist, score: a.score, genre: a.fam ? a.fam.name : '' }; }

    /* Top albums (by minutes) and songs (by plays). These two lists are the only
       rankings: every page, the summary and the share card read them. */
    var albList = Object.keys(albs).map(function (k) { var a = albs[k], sc = albumScore[k.split('|')[0] + '|' + artistKey(firstArtist(a.artist))] || albumScore[k]; return { key: k, name: a.name, artist: a.artist, plays: a.plays, ms: a.ms, min: Math.round(a.ms / 60000), songs: Object.keys(a.tracks).length, score: sc ? sc.score : null, fam: sc && sc.fam ? sc.fam.id : (famOf(a.artist) || {}).id || null, id: sc ? sc.id : null }; })
      .sort(function (a, b) { return b.ms - a.ms || b.plays - a.plays || (a.name < b.name ? -1 : 1); });
    var trList = Object.keys(tracks).map(function (k) { var t = tracks[k], sc = songRated(t); return { key: k, name: t.name, artist: t.artist, album: t.album, plays: t.plays, ms: t.ms, min: Math.round(t.ms / 60000), days: t.days, score: sc ? sc.score : null, id: sc ? sc.id : null, fam: (famOf(t.artist) || {}).id || null }; })
      .sort(function (a, b) { return b.plays - a.plays || b.ms - a.ms || (a.name < b.name ? -1 : 1); });
    albList.forEach(function (a, i) { a.rank = i + 1; }); trList.forEach(function (t, i) { t.rank = i + 1; });
    var seed = rng(hash(year + ':' + (src.name || '')));
    function candidates(list, top, total) {
      var answer = list.slice(0, top), decoys = [];
      var near = list.slice(top, top + 5), loved = list.slice(top + 5).filter(function (x) { return x.score != null && (x.score >= 90 || (x.score <= 10 && x.score >= 9)); }).slice(0, 3);
      near.concat(loved).forEach(function (x) { if (decoys.length < total - top && decoys.indexOf(x) < 0) decoys.push(x); });
      list.slice(top).forEach(function (x) { if (decoys.length < total - top && decoys.indexOf(x) < 0) decoys.push(x); });
      var all = answer.concat(decoys);
      for (var i = all.length - 1; i > 0; i--) { var j = Math.floor(seed() * (i + 1)); var t = all[i]; all[i] = all[j]; all[j] = t; }
      return { answer: answer, board: all };
    }
    var guessAlbums = albList.length >= 6 ? candidates(albList, 3, 6) : null;
    var guessSongs = trList.length >= 8 ? candidates(trList, 5, 8) : null;

    /* The Verdict — plays against ratings */
    var verdict = null;
    if (hasListening) {
      var rated = albList.filter(function (a) { return a.score != null; });
      var maxMin = rated.reduce(function (m, a) { return Math.max(m, a.min); }, 1);
      var pts = rated.map(function (a) { return { name: a.name, artist: a.artist, score: a.score, min: a.min, x: Math.sqrt(a.min / maxMin), y: a.score / 100, fam: a.fam }; });
      var medMin = median(rated.map(function (a) { return a.min; }));
      var guilty = rated.filter(function (a) { return a.min > medMin * 1.5 && a.score < 75; }).sort(function (a, b) { return (b.min / Math.max(1, b.score)) - (a.min / Math.max(1, a.score)); });
      var byKey = {}; albList.forEach(function (x) { if (x.id) byKey[x.id] = x; });
      var shelf = arows.filter(function (a) { return a.score >= 90; }).map(function (a) { var l = byKey[a.id]; return { name: a.name, artist: a.artist, score: a.score, min: l ? l.min : 0 }; })
        .sort(function (a, b) { return a.min - b.min || b.score - a.score; });
      var trueLove = rated.filter(function (a) { return a.score >= 88; }).sort(function (a, b) { return b.min - a.min; })[0] || null;
      var guiltySong = trList.filter(function (t) { return t.score != null && t.score <= 6; }).sort(function (a, b) { return b.plays - a.plays; })[0] || null;
      var xs = rated.map(function (a) { return Math.log(1 + a.min); }), ys = rated.map(function (a) { return a.score; });
      var mx = mean(xs), my = mean(ys), num = 0, dx = 0, dy = 0;
      for (var q = 0; q < xs.length; q++) { num += (xs[q] - mx) * (ys[q] - my); dx += (xs[q] - mx) * (xs[q] - mx); dy += (ys[q] - my) * (ys[q] - my); }
      var r = dx && dy ? num / Math.sqrt(dx * dy) : 0;
      verdict = { pts: pts, n: rated.length, guilty: guilty.slice(0, 3), shelf: shelf.slice(0, 3), trueLove: trueLove, guiltySong: guiltySong, r: Math.round(r * 100) / 100, agree: Math.round(Math.max(0, Math.min(1, (r + 1) / 2)) * 100) };
    }

    /* Artist Universe + discovery */
    var artList = Object.keys(artists).map(function (k) { var a = artists[k]; return { key: k, name: a.name, ms: a.ms, min: Math.round(a.ms / 60000), plays: a.plays, first: a.first, tracks: Object.keys(a.tracks).length, fam: (famOf(a.name) || {}).id || null, isNew: false }; })
      .sort(function (a, b) { return b.ms - a.ms || (a.name < b.name ? -1 : 1); });
    var disc = discovery(src, start, artList);
    if (disc.valid) { var nk = {}; disc.keys.forEach(function (k) { nk[k] = 1; }); artList.forEach(function (a) { a.isNew = !!nk[a.key]; }); }
    var discoveries = artList.filter(function (a) { return a.isNew; });
    var topMs = artList.slice(0, 5).reduce(function (s, a) { return s + a.ms; }, 0);
    var universe = {
      total: artList.length, fresh: disc.valid ? disc.count : null, discoveryValid: disc.valid, since: disc.since,
      list: artList.slice(0, 48), top: artList.slice(0, 5), bestNew: discoveries[0] || null, newList: discoveries.slice(0, 5),
      loyal: totalMs ? Math.round(topMs / totalMs * 100) : 0,
      oneTimers: artList.filter(function (a) { return a.plays <= 2; }).length
    };

    /* Eras — months grouped by their dominant family */
    var ERA_NAMES = {
      electronic: ['Night Shift', 'After the strobe lights, the bassline stayed.'],
      hiphop: ['Bars & Bass', 'Every word counted, every drum hit harder.'],
      rnb: ['Velvet Hours', 'Slow, warm, and entirely on your terms.'],
      jazz: ['Smoke & Brass', 'You stopped skipping and started listening.'],
      indie: ['Long Walks Home', 'Guitars, headphones and the long way round.'],
      rock: ['Loud & Clear', 'Volume up, windows down.'],
      folk: ['The Quiet Season', 'Wooden rooms, cold air, close voices.'],
      pop: ['Main Character', 'Hooks first, apologies never.']
    };
    var eraMonths = months.map(function (mo) {
      var fm = monthFam[mo.m], top = Object.keys(fm).sort(function (a, b) { return fm[b] - fm[a]; })[0] || null;
      var am = monthArt[mo.m], ta = Object.keys(am).sort(function (a, b) { return am[b] - am[a]; })[0];
      return { m: mo.m, fam: top, artist: ta ? artists[ta].name : '', akey: ta || '', min: mo.min, song: mo.song };
    }).filter(function (em) { return em.min > 0; });
    for (var e = 1; e < eraMonths.length - 1; e++) if (eraMonths[e - 1].fam === eraMonths[e + 1].fam && eraMonths[e].fam !== eraMonths[e - 1].fam) eraMonths[e].fam = eraMonths[e - 1].fam;
    var eras = [];
    eraMonths.forEach(function (em) {
      var last = eras[eras.length - 1];
      if (last && last.fam === em.fam) { last.to = em.m; last.min += em.min; last.months.push(em); }
      else eras.push({ fam: em.fam, from: em.m, to: em.m, min: em.min, months: [em] });
    });
    if (eras.length > 2 && eras[eras.length - 1].months.length === 1) { var tl = eras.pop(), pv = eras[eras.length - 1]; pv.to = tl.to; pv.min += tl.min; pv.months = pv.months.concat(tl.months); }
    // The same name twice reads like a bug: the second keeps the family, takes "Part II".
    var usedNames = {};
    eras = eras.filter(function (x) { return x.fam; }).map(function (x) {
      var nm = ERA_NAMES[x.fam] || ['Era', ''], f = FAM[x.fam], title = nm[0];
      usedNames[title] = (usedNames[title] || 0) + 1; if (usedNames[title] > 1) title += ' II';
      var ac = {}; x.months.forEach(function (mm) { if (mm.akey) ac[mm.akey] = (ac[mm.akey] || 0) + mm.min; });
      var lead = Object.keys(ac).sort(function (a, b) { return ac[b] - ac[a]; })[0] || '';
      // The anthem: the most-played song of the era by its lead artist, counted inside the era's months.
      var tc = {}; rows.forEach(function (r) { var mo = new Date(dayStart(r.day)).getMonth(); if (mo >= x.from && mo <= x.to && artistKey(r.artist) === lead) { var k = trackKey(r); tc[k] = (tc[k] || 0) + (+r.plays || 0); } });
      var tk = Object.keys(tc).sort(function (a, b) { return tc[b] - tc[a]; })[0];
      return { fam: x.fam, color: f.color, genre: f.name, name: title, line: nm[1], from: x.from, to: x.to, range: MON[x.from] + (x.to !== x.from ? ' – ' + MON[x.to] : ''),
        min: x.min, artist: lead ? artists[lead].name : '', anthem: tk ? tracks[tk].name : '', anthemPlays: tk ? tc[tk] : 0, months: x.months.map(function (mm) { return mm.m; }) };
    });

    /* World — five worlds, scored on what the data really says */
    var share = {}; genres.forEach(function (g) { share[g.id] = g.share; });
    var perDay = minutes / nDays;
    var fresh = disc.valid && universe.total ? disc.count / universe.total : null;
    var traits = {
      intensity: Math.min(1, perDay / 160),
      breadth: breadth,
      discovery: fresh,
      generosity: cs.length ? Math.max(0, Math.min(1, (avg - 55) / 40)) : null,
      harshness: cs.length ? Math.max(0, Math.min(1, (72 - avg) / 22)) : 0,
      loyalty: universe.loyal / 100
    };
    var WORLDS = [
      { id: 'city', score: 1.6 * ((share.electronic || 0) + (share.hiphop || 0)) + 0.8 * traits.intensity, why: [pctTxt(share.electronic, 'Electronic'), pctTxt(share.hiphop, 'Hip-Hop'), hasListening ? Math.round(perDay) + ' minutes a day' : ''] },
      { id: 'wild', score: 1.3 * (fresh || 0) + 1.1 * breadth + 0.4 * ((share.indie || 0) + (share.folk || 0)), why: [fresh != null && disc.count ? n0(disc.count) + ' artists new to you' : '', genres.length > 1 ? genres.length + ' genres in rotation' : '', pctTxt(share.folk, 'Folk')] },
      { id: 'summit', score: 1.4 * (traits.generosity || 0) + 0.7 * (perfect.length / Math.max(1, critic.n)) * 5 + 0.6 * ((share.pop || 0) + (share.rock || 0)), why: [cs.length ? 'Average score ' + Math.round(avg) : '', perfect.length ? perfect.length + ' perfect score' + (perfect.length === 1 ? '' : 's') : '', pctTxt(share.pop, 'Pop')] },
      { id: 'lounge', score: 1.9 * ((share.jazz || 0) + (share.rnb || 0)) + 0.5 * (1 - traits.intensity) + 0.3 * traits.loyalty, why: [pctTxt(share.jazz, 'Jazz'), pctTxt(share.rnb, 'R&B & Soul'), hasListening ? 'Top five artists: ' + universe.loyal + '% of your time' : ''] },
      { id: 'outlands', score: 1.4 * ((share.rock || 0) + (share.indie || 0)) + 1.0 * traits.harshness + 0.6 * traits.loyalty, why: [pctTxt(share.rock, 'Rock'), pctTxt(share.indie, 'Indie & Alt'), cs.length ? critic.persona.name : ''] }
    ];
    WORLDS.forEach(function (w) { w.why = w.why.filter(function (x) { return x && !/^0% /.test(x); }); });
    function pctTxt(s, nm) { return s ? Math.round(s * 100) + '% ' + nm : ''; }
    WORLDS.sort(function (a, b) { return b.score - a.score; });

    /* Music DNA — eight measured axes. An axis with no honest measurement is left
       out rather than filled with a guess (discovery without earlier history,
       agreement without listening, generosity without ratings). */
    var axes = [
      { k: 'Intensity', v: hasListening ? traits.intensity : null, d: hasListening ? n0(Math.round(perDay)) + ' min a day' : '' },
      { k: 'Breadth', v: genres.length ? breadth : null, d: genres.length + ' genre' + (genres.length === 1 ? '' : 's') },
      { k: 'Discovery', v: fresh != null ? Math.min(1, fresh * 1.6) : null, d: fresh != null ? Math.round(fresh * 100) + '% new artists' : '' },
      { k: 'Generosity', v: traits.generosity, d: cs.length ? 'avg ' + Math.round(avg) : '' },
      { k: 'Conviction', v: cs.length >= 3 ? Math.min(1, spread / 18) : null, d: cs.length >= 3 ? '±' + Math.round(spread) + ' spread' : '' },
      { k: 'Loyalty', v: hasListening ? traits.loyalty : null, d: hasListening ? 'top 5 = ' + universe.loyal + '%' : '' },
      { k: 'Agreement', v: verdict && verdict.n >= 6 ? verdict.agree / 100 : null, d: verdict && verdict.n >= 6 ? verdict.agree + '% ears/pen' : '' },
      { k: 'Nostalgia', v: arows.some(function (a) { return a.year; }) ? Math.min(1, mean(arows.filter(function (a) { return a.year; }).map(function (a) { return Math.max(0, year - a.year); })) / 30) : null, d: '' }
    ];
    var nostalgiaYrs = arows.filter(function (a) { return a.year; }).map(function (a) { return a.year; });
    if (nostalgiaYrs.length) axes[7].d = 'median year ' + median(nostalgiaYrs);
    var dna = { axes: axes.filter(function (a) { return a.v != null; }), all: axes, genres: genres.slice(0, 5) };
    dna.code = 'VN-' + axes.map(function (a) { return a.v == null ? '·' : Math.min(15, Math.round(a.v * 15)).toString(16).toUpperCase(); }).join('');
    var ax = dna.axes.slice().sort(function (a, b) { return b.v - a.v; });
    dna.title = ax.length ? ({ Intensity: 'Always On', Breadth: 'The Polyglot', Discovery: 'The Explorer', Generosity: 'The Romantic', Conviction: 'The Decisive', Loyalty: 'The Devoted', Agreement: 'True to Your Word', Nostalgia: 'The Archivist' })[ax[0].k] : 'Just Getting Started';
    dna.strong = ax.slice(0, 3).map(function (a) { return a.k; });

    /* Headlines for the summary: the most interesting true things, ranked. */
    var heads = [];
    if (trList[0]) heads.push({ k: 'song', w: 10, label: 'Song of the year', big: trList[0].name, sub: trList[0].artist, val: n0(trList[0].plays) + ' plays' });
    if (artList[0]) heads.push({ k: 'artist', w: 9, label: 'Artist of the year', big: artList[0].name, sub: n0(artList[0].min) + ' minutes', val: '' });
    if (albList[0]) heads.push({ k: 'album', w: 8, label: 'Album of the year', big: albList[0].name, sub: albList[0].artist, val: n0(albList[0].min) + ' min' });
    if (universe.bestNew && universe.bestNew.min >= 30) heads.push({ k: 'new', w: 7, label: 'Best discovery', big: universe.bestNew.name, sub: n0(universe.bestNew.min) + ' minutes, new this year', val: '' });
    if (verdict && verdict.guilty[0]) heads.push({ k: 'guilty', w: 6, label: 'Guilty pleasure', big: verdict.guilty[0].name, sub: 'rated ' + verdict.guilty[0].score + ', played ' + n0(verdict.guilty[0].min) + ' min', val: '' });
    if (critic.n >= 3) heads.push({ k: 'critic', w: 5, label: 'The critic', big: critic.persona.name, sub: 'average ' + critic.avg.toFixed(1) + (perfect.length ? ' · ' + perfect.length + ' perfect' : ''), val: '' });

    return {
      demo: !!src.demo, year: year, kind: opts.kind || 'year', label: String(year), name: src.name || '',
      from: start, to: end, range: fmtDate(start) + ' – ' + fmtDate(start + (nDays - 1) * DAY), days: nDays,
      truncated: !!src.truncated, coverageNote: src.summary && src.summary.data_to && dayStart(src.summary.data_to) < end - 3 * DAY && dayStart(src.summary.data_to) >= start ? 'Your Spotify file runs to ' + fmtDate(dayStart(src.summary.data_to)) : '',
      hasListening: hasListening, minutes: minutes, ms: totalMs, plays: totalPlays, perDay: Math.round(perDay), activeDays: activeDays, cum: cum, cumMs: cumMs, byDay: byDay.map(function (v) { return Math.round(v / 60000); }), byDayMs: byDay,
      bestDay: { i: bestDay, date: fmtDate(start + bestDay * DAY), min: Math.round(byDay[bestDay] / 60000), song: bestDaySong() }, streak: streak, milestones: milestones, months: months,
      genres: genres, genreBasis: genreBasis, genreCoverage: genreCoverage, breadth: breadth,
      critic: critic, guessAlbums: guessAlbums, guessSongs: guessSongs, topAlbums: albList.slice(0, 10), topSongs: trList.slice(0, 10), songCount: trList.length, albumCount: albList.length,
      verdict: verdict, universe: universe, eras: eras, worlds: WORLDS, world: WORLDS[0].id, dna: dna, traits: traits, heads: heads,
      topArtist: artList[0] || null, ratedCount: critic.n, ratedTotal: arows.length
    };
    function bestDaySong() {
      var day = dayKey(start + bestDay * DAY), best = null;
      rows.forEach(function (r) { if (r.day === day && (!best || +r.plays > +best.plays)) best = r; });
      return best ? { name: best.track, artist: best.artist, plays: +best.plays } : null;
    }
  }

  /* Discovery. Valid only when the person's listening history starts at least
     90 days before the period (otherwise the first months of any export call
     everything new). Live: replay_listening's new_artist_count / new_artists,
     made on the server from the whole history. Demo: its invented prior years. */
  function discovery(src, start, artList) {
    var sm = src.summary;
    if (src.history) {
      var known = {}; (src.history.known || []).forEach(function (a) { known[artistKey(a)] = 1; });
      var keys = artList.filter(function (a) { return !known[a.key]; }).map(function (a) { return a.key; });
      return { valid: src.history.from <= start - 90 * DAY, count: keys.length, keys: keys, since: src.history.from };
    }
    if (sm && sm.data_from && dayStart(sm.data_from) <= start - 90 * DAY && sm.new_artist_count != null) {
      return { valid: true, count: +sm.new_artist_count, keys: (sm.new_artists || []).map(function (a) { return artistKey(a.artist); }), since: dayStart(sm.data_from) };
    }
    return { valid: false, count: null, keys: [], since: sm && sm.data_from ? dayStart(sm.data_from) : null };
  }
  function median(a) { if (!a.length) return 0; var b = a.slice().sort(function (x, y) { return x - y; }); var h = b.length >> 1; return b.length % 2 ? b[h] : (b[h - 1] + b[h]) / 2; }
  function n0(x) { return Math.round(x).toLocaleString('en-GB'); }
  function fmtK(x) { return x >= 1000 ? (x % 1000 ? (x / 1000).toFixed(1) : x / 1000) + 'k' : String(x); }
  function fmtDate(ms) { var d = new Date(ms); return d.getDate() + ' ' + MON[d.getMonth()]; }

  root.RxData = {
    FAMILIES: FAMILIES, MONTHS: MONTHS, MON: MON,
    demo: function (year) { return Promise.resolve(demoSource(year || new Date().getFullYear())); },
    live: liveSource,
    compute: compute, norm: norm, trackKey: trackKey,
    _hash: hash, _rng: rng
  };
})(typeof window !== 'undefined' ? window : globalThis);
