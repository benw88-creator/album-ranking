// Records raw catalogue answers for the search-ranking fixtures (scripts/search/fixtures/*.json).
//   node search/record.mjs deezer|apple
// Public catalogue endpoints only; no account data. Apple: ~20 calls a minute per IP, so it paces 3.5 s.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { QUERIES } from './queries.mjs';
import '../../assets/search-rank.js';
const here = path.dirname(fileURLToPath(import.meta.url)), dir = path.join(here, 'fixtures');
fs.mkdirSync(dir, { recursive: true });
const which = process.argv[2] || 'deezer';
// Only the fields the ranker reads: no artwork, previews or links are kept.
const strip = (list) => list.map((o) => {
  const pick = (ks) => Object.fromEntries(ks.filter((k) => k in o).map((k) => [k, o[k]]));
  if (which === 'apple') return pick(['wrapperType', 'kind', 'artistId', 'trackId', 'trackName', 'artistName', 'collectionId', 'collectionName', 'collectionArtistName', 'trackCount', 'releaseDate']);
  const out = pick(['title', 'rank', 'record_type', 'name', 'id', 'nb_fan']);
  if (o.artist) out.artist = { name: o.artist.name }; if (o.album) out.album = { title: o.album.title };
  return out;
});
const out = {}, seenQ = new Set(), ua = { headers: { 'User-Agent': 'VINALL/1.01' } }, wait = () => new Promise((r) => setTimeout(r, 3500));
for (const q of QUERIES) {
  if (seenQ.has(q.q)) continue; seenQ.add(q.q);
  if (which === 'deezer') {
    const [t, a, r] = await Promise.all(['track', 'album', 'artist'].map((k) =>
      fetch('https://api.deezer.com/search/' + k + '?limit=50&q=' + encodeURIComponent(q.q)).then((x) => x.json())));
    if (!t.data || !a.data || !r.data) throw new Error('Deezer refused "' + q.q + '" (quota?): ' + JSON.stringify((t.error || a.error || r.error) || {}));
    out[q.q] = { track: strip(t.data), album: strip(a.data), artist: strip(r.data) };
    await new Promise((ok) => setTimeout(ok, 600));   // Deezer allows ~50 calls per 5 s
  } else {
    // As apple.js: the song search also asks for artists (entity=musicArtist,song), and where
    // SearchRank.completion points at one, its popular songs and discography (the expansion lookups).
    const get = (entity, limit) => fetch('https://itunes.apple.com/search?' + new URLSearchParams({ media: 'music', entity, limit, term: q.q, country: 'gb' }), ua).then((x) => x.json());
    const look = (id, entity, limit) => fetch('https://itunes.apple.com/lookup?' + new URLSearchParams({ id, entity, limit, country: 'gb' }), ua).then((x) => x.json());
    const s = await get('musicArtist,song', '50'); await wait();
    const al = await get('album', '25'); await wait();
    const res = s.results || [], artists = res.filter((r) => r.wrapperType === 'artist').map((r) => ({ id: String(r.artistId), name: r.artistName }));
    const c = globalThis.SearchRank.completion(q.q, artists), o = { song: strip(res.filter((r) => r.wrapperType !== 'artist')), album: strip(al.results || []), artists };
    if (c) {
      o.expandSongs = strip((await look(c.id, 'song', '100')).results || []); await wait();
      o.expandAlbums = strip((await look(c.id, 'album', '200')).results || []); await wait();
    }
    out[q.q] = o;
  }
  process.stdout.write('.');
}
fs.writeFileSync(path.join(dir, which + '.json'), JSON.stringify(out));
console.log('\nwrote', which, Object.keys(out).length);
