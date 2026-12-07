/* SEARCH SUGGESTIONS + BARCODES for the Apple build (1.0.1 build 6).

   Why this exists. On the phone the catalogue is Apple's iTunes Search API,
   which (a) matches whole words only ("nit" never reaches NITROUS), (b) misses
   some releases its own lookup has (A$AP Rocky "Don't Be Dumb"), (c) gives no
   popularity, and (d) allows ~20 calls a minute per device. Build 5 spent up to
   eight of those twenty on one album query (two searches, an artist
   completion, an artist search + discography per hint), so three quick
   queries emptied the minute and the next search waited for it to roll over.

   This route does the candidate retrieval and the popularity ranking on our
   server, where none of Apple's per-device budget is spent:
   - Apple's own most-played charts (public marketing RSS, GB + US, albums and
     songs): Apple ids, names and sleeves, matched by word prefix. Current hits
     ("nit" -> NITROUS) without any Apple Search call.
   - Deezer's search (prefix matching, real popularity: track `rank`), used
     for NAMES and BARCODES only (title, artist, UPC). No Deezer image, id,
     link or preview reaches the Apple build.
   The app turns the barcodes into Apple records with ONE batched Apple
   `lookup?upc=a,b,c` (and the chart entries need none), so a query costs at
   most one Apple call instead of up to eight.

   path=upc maps records the app already holds (Deezer album ids, or names
   from Spotify-era ratings) to barcodes, so a whole library's Apple sleeves
   are a handful of batched lookups instead of two searches per record. */

const CHART_TTL = 3 * 3600 * 1000;
const FEEDS = [
  ['gb', 'albums'], ['us', 'albums'], ['gb', 'songs'], ['us', 'songs'],
];
let chart = null, chartAt = 0, chartP = null;
// (loadChart is started at module load, below, so a cold instance has it by its second request.)

const fold = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/&/g, ' and ').replace(/\$/g, 's').replace(/[^a-z0-9]+/g, ' ').trim();
const compact = s => fold(s).replace(/ /g, '');
const key = (a, t) => compact(String(a || '').split(/\s*(?:,|&|\bfeat\.?|\bft\.?)\s*/i)[0]) + '|' + compact(String(t || '').replace(/\s*[([][^)\]]*[)\]]/g, '').replace(/\s+-\s+.*$/, ''));

async function feed(cc, kind, UA) {
  const r = await fetch('https://rss.marketingtools.apple.com/api/v2/' + cc + '/music/most-played/100/' + kind + '.json',
    { signal: AbortSignal.timeout(4000), headers: { 'User-Agent': UA } });
  if (!r.ok) throw new Error('rss ' + r.status);
  const j = await r.json();
  return (j.feed && j.feed.results) || [];
}
/* The four feeds, merged: best chart place across GB/US. A failed feed keeps
   the last good copy (the GB feed 504s for minutes at a time). */
function loadChart(UA) {
  if (chart && Date.now() - chartAt < CHART_TTL) return Promise.resolve(chart);
  if (chartP) return chartP;
  chartP = Promise.allSettled(FEEDS.map(([cc, k]) => feed(cc, k, UA))).then((rs) => {
    const albums = new Map(), songs = new Map(), albumName = new Map();
    rs.forEach((r, i) => {
      if (r.status !== 'fulfilled') return;
      const kind = FEEDS[i][1];
      r.value.forEach((x, pos) => {
        if (!x || !x.id || !x.name || !x.artistName) return;
        const m = kind === 'albums' ? albums : songs;
        const prev = m.get(x.id);
        if (prev && prev.pos <= pos) return;
        const albumId = kind === 'songs' ? (String(x.url || '').match(/\/album\/[^/]*\/(\d+)/) || [])[1] || '' : '';
        m.set(x.id, { id: String(x.id), name: x.name, artist: x.artistName, artistId: String(x.artistId || ''),
          art: x.artworkUrl100 || '', date: x.releaseDate || '', pos, albumId });
        if (kind === 'albums') albumName.set(String(x.id), x.name);
      });
    });
    if (!albums.size && !songs.size) { if (chart) return chart; throw new Error('chart empty'); }
    songs.forEach(s => { s.album = albumName.get(s.albumId) || ''; });
    chart = { albums: [...albums.values()], songs: [...songs.values()] };
    chartAt = Date.now();
    return chart;
  }).finally(() => { chartP = null; });
  return chartP;
}

/* Word-prefix match: every query word but the last is a whole word of the
   record (title, album or artist), the last is the start of one; or the
   query without spaces starts the title ("dontbe"). */
function hits(term, words) {
  const qw = fold(term).split(' ').filter(Boolean);
  if (!qw.length) return false;
  const qn = qw.join('');
  if (words.compact.startsWith(qn) && qn.length >= 2) return true;
  const last = qw[qw.length - 1], rest = qw.slice(0, -1);
  return rest.every(w => words.set.has(w)) && words.list.some(w => w.startsWith(last));
}
function wordsOf(...parts) {
  const list = fold(parts.join(' ')).split(' ').filter(Boolean);
  return { list, set: new Set(list), compact: compact(parts[0]) };
}

// Popularity on Deezer's track-rank scale (0..1,000,000): chart #1 = 1,000,000, #100 = 700,000.
const chartPop = pos => 1000000 - pos * 3000;

const UPC = new Map();   // deezer album id -> upc ('' = none), per warm instance
async function upcOf(dz, id) {
  id = String(id);
  if (UPC.has(id)) return UPC.get(id);
  let u = '';
  // A failed call (quota, timeout) is null and never remembered; a record Deezer no longer has is ''.
  try { const a = await dz('/album/' + encodeURIComponent(id)); u = (a && a.upc) ? String(a.upc) : ''; }
  catch (e) { if (/deezer (DataException|error)/.test(String(e && e.message))) u = ''; else return null; }
  if (UPC.size > 20000) UPC.clear();
  UPC.set(id, u);
  return u;
}

/* -> { items: [{ name, artist, album?, kind?, pop, am?, art?, albumAm?, upcs? }] }
   `am`/`art` (Apple id + sleeve) only on chart entries; `upcs` only on Deezer
   ones. Items are already ranked best first; `pop` rides along for the app's
   own merge with Apple's answer. */
export async function suggest({ term, type, dz, SR, UA, n = 10 }) {
  const song = type === 'track';
  const chartP2 = Promise.race([loadChart(UA).catch(() => null), new Promise(ok => setTimeout(() => ok(null), 1500))]);
  const [dj, ch] = await Promise.all([
    dz((song ? '/search/track?limit=50' : '/search/album?limit=25') + '&q=' + encodeURIComponent(term)).catch(() => null),
    chartP2,
  ]);
  const byKey = new Map();
  const add = (it) => {
    const k = key(it.artist, it.name);
    const ex = byKey.get(k);
    if (!ex) { byKey.set(k, it); return; }
    // One row per record: chart identity (Apple id + sleeve) wins, the better popularity is kept, every edition's barcode too.
    ex.pop = Math.max(ex.pop || 0, it.pop || 0);
    if (it.am && !ex.am) { ex.am = it.am; ex.art = it.art; ex.albumAm = it.albumAm; ex.name = it.name; ex.artist = it.artist; ex.date = it.date; }
    if (it._dz) (ex._dzs = ex._dzs || []).push(it._dz);
  };
  if (ch) {
    if (song) {
      const perAlbum = {};
      ch.songs.forEach((s) => {
        const byTitle = hits(term, wordsOf(s.name, s.artist));
        const byAlbum = !byTitle && s.album && hits(term, wordsOf(s.album, s.artist));
        if (!byTitle && !byAlbum) return;
        // A chart album matched by name brings its three biggest songs, not the whole record.
        if (byAlbum && (perAlbum[s.albumId] = (perAlbum[s.albumId] || 0) + 1) > 3) return;
        add({ name: s.name, artist: s.artist, album: s.album, pop: chartPop(s.pos), am: 'am' + s.id, art: s.art,
          albumAm: s.albumId ? 'am' + s.albumId : '', artistAm: s.artistId ? 'am' + s.artistId : '', date: s.date });
      });
    } else {
      ch.albums.forEach((a) => {
        if (!hits(term, wordsOf(a.name, a.artist))) return;
        add({ name: a.name, artist: a.artist, kind: 'album', pop: chartPop(a.pos), am: 'am' + a.id, art: a.art,
          artistAm: a.artistId ? 'am' + a.artistId : '', date: a.date });
      });
    }
  }
  ((dj && dj.data) || []).forEach((x, i) => {
    if (!x || !x.title || !x.artist || !x.artist.name) return;
    if (song) add({ name: x.title, artist: x.artist.name, album: (x.album && x.album.title) || '', pop: x.rank || 0, _dz: x.album && x.album.id });
    // Deezer's album search has no popularity number; its order is popularity-led. Its first answer sits just under chart #100.
    else add({ name: x.title, artist: x.artist.name, kind: x.record_type || '', pop: Math.round(680000 / (1 + i / 4)), _dz: x.id });
  });
  const list = [...byKey.values()].map(it => ({ it, title: it.name, artist: it.artist, album: it.album, kind: it.kind, pop: it.pop }));
  const ranked = SR.rank(list, term, { kind: song ? 'song' : 'album', albumTier: song }).map(x => x.it).slice(0, n);
  // Barcodes for what will be shown and has no Apple id yet: one Deezer album call each, in parallel, cached per instance.
  // Capped: a slow barcode never holds the whole answer (a row without one is simply not resolved this time; the next ask hits the cache).
  await Promise.race([new Promise(ok => setTimeout(ok, 700)), Promise.all(ranked.slice(0, 8).map(async (it) => {
    const ids = [it._dz].concat(it._dzs || []).filter(Boolean).slice(0, 3);
    delete it._dz; delete it._dzs;
    if (it.am || !ids.length) return;
    const u = (await Promise.all(ids.map(id => upcOf(dz, id)))).filter(Boolean);
    if (u.length) it.upcs = [...new Set(u)];
  }))]);
  ranked.forEach(it => { delete it._dz; delete it._dzs; });
  return { items: ranked, chart: !!ch };
}

/* path=upc: barcodes for records the app holds.
   dz = comma list of Deezer album ids (<= 25); na = JSON [[title, artist], ...] (<= 10),
   each found through Deezer's album search (same rule as the web build's pickAlbum).
   -> { dz: { id: [upc] }, na: [[upc] ...] } */
export async function upcs({ dzIds, names, dz, pickAlbum }) {
  // null = could not ask (the app tries again later; the answer is not cached); [] = no barcode.
  const out = { dz: {}, na: [], failed: false };
  await Promise.all(dzIds.map(async (id) => { const u = await upcOf(dz, id); if (u === null) out.failed = true; out.dz[id] = u === null ? null : u ? [u] : []; }));
  out.na = await Promise.all(names.map(async ([t, a]) => {
    try {
      const b = await pickAlbum(String(t || ''), String(a || ''));
      if (!b) return [];
      const u = await upcOf(dz, b.id);
      if (u === null) { out.failed = true; return null; }
      return u ? [u] : [];
    } catch (e) { out.failed = true; return null; }
  }));
  return out;
}

// A cold instance starts the chart at once: by the next request it is there.
loadChart('VINALL/1.0').catch(() => {});
