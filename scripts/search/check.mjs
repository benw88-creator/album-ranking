// Search ranking against recorded catalogue answers (scripts/search/fixtures, made by record.mjs).
//   node search/check.mjs [--show]      no network
// Each query's expectation (queries.mjs) must hold on every provider that returns the record at all;
// a record the provider never returned is reported as RECALL, not as a ranking failure.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import '../../assets/search-rank.js';
import { QUERIES } from './queries.mjs';
import { rankArtists } from '../../api/_artists.js';   // the route's artist ranking (Deezer), unchanged by this work
const SR = globalThis.SearchRank;
const here = path.dirname(fileURLToPath(import.meta.url));
const show = process.argv.includes('--show');
const load = (n) => { try { return JSON.parse(fs.readFileSync(path.join(here, 'fixtures', n + '.json'), 'utf8')); } catch (e) { return null; } };
let QQ = '', KK = null, EXP = 0;   // the query being adapted; expansion lookups spent
const prior = (j) => 0.6 / (1 + j / 4);   // apple.js prior()
const FX = { deezer: load('deezer'), apple: load('apple') };

// The same mappings api/catalogue.js and assets/apple.js hand the ranker.
const adapt = {
  deezer: {
    song: (raw) => raw.track.map((t) => ({ title: t.title, artist: t.artist && t.artist.name, album: t.album && t.album.title, pop: t.rank || 0 })),
    album: (raw) => raw.album.map((a) => ({ title: a.title, artist: a.artist && a.artist.name, kind: a.record_type })),
    artist: (raw) => raw.artist.map((a) => ({ title: '', artist: a.name })),
  },
  apple: {
    // As apple.js: entity=musicArtist,song, then the artist completion's popular songs where the answer lacks them.
    song: (raw) => { let r = raw.song.filter((t) => t.trackId);
      const k = SR.completion(QQ, raw.artists || []); KK = k;
      if (k && SR.needsExpansion(k, r.map((t) => ({ title: t.trackName, artist: t.artistName })))) { EXP++;
        r = r.concat((raw.expandSongs || []).filter((t) => t.wrapperType === 'track' && String(t.artistId) === k.id).map((t, j) => ({ ...t, prior: prior(j) }))); }
      const c = SR.copies(r.map((t) => ({ title: t.trackName, artist: t.artistName })));
      return r.map((t) => ({ title: t.trackName, artist: t.artistName, album: t.collectionName, copies: c[SR.songKey(t.trackName, t.artistName)], prior: t.prior })); },
    // As apple.js albumSearch: the collections of the matching songs first, then the album index.
    album: (raw) => { const seen = new Set(), out = [];
      let ex = [];
      const all = raw.song.concat(raw.album), k = SR.completion(QQ, raw.artists || []); KK = k;
      if (k && SR.needsExpansion(k, all.filter((c) => c.collectionId).map((c) => ({ title: c.collectionName, artist: c.collectionArtistName || c.artistName })))) { EXP++;
        ex = (raw.expandAlbums || []).filter((c) => c.wrapperType === 'collection' && String(c.artistId) === k.id).map((c, j) => ({ ...c, prior: prior(j) })); }
      all.concat(ex).forEach((c) => { if (!c.collectionId || seen.has(c.collectionId)) return; seen.add(c.collectionId);
        out.push({ prior: c.prior, title: (c.collectionName || '').replace(/ - (Single|EP)$/i, ''), artist: c.collectionArtistName || c.artistName,
          kind: /- single$/i.test(c.collectionName || '') || c.trackCount <= 3 ? 'single' : /- ep$/i.test(c.collectionName || '') ? 'ep' : c.collectionArtistName === 'Various Artists' ? 'compilation' : 'album' }); });
      return out; },
    artist: null,
  },
};
const dedupe = (list) => { const seen = new Set(); return list.filter((x) => { const k = SR.compact(x.artist) + '|' + SR.compact(SR.baseTitle(x.title)); if (seen.has(k)) return false; seen.add(k); return true; }); };
const hit = (x, top) => (!top.t || top.t.test(x.title || '')) && (!top.a || top.a.test(x.artist || ''));

let pass = 0, fail = 0, recall = 0;
for (const q of QUERIES) {
  for (const prov of ['deezer', 'apple']) {
    const fx = FX[prov]; if (!fx || !fx[q.q] || !adapt[prov][q.kind]) continue;
    if (q.providers && !q.providers.includes(prov)) { /* recall-limited provider: reported only */ }
    QQ = q.q; KK = null; const items = dedupe(adapt[prov][q.kind](fx[q.q]));
    const ranked = q.kind === 'artist' ? rankArtists(fx[q.q].artist, q.q, { keepAll: true }).map((r) => ({ title: '', artist: r.artist.name }))
      : SR.rank(items, q.q, { kind: q.kind, complete: prov === 'apple' ? KK : null });
    // The Rate album list ranks the answer a second time (index.html sortAlbumResults), with the answer's completion.
    if (q.kind === 'album') { const again = SR.rank(ranked, q.q, { kind: 'album', complete: prov === 'apple' ? KK : null }); ranked.splice(0, ranked.length, ...again); }
    const before = items.findIndex((x) => hit(x, q.top)), after = ranked.findIndex((x) => hit(x, q.top));
    const tag = `${prov.padEnd(6)} ${q.kind.padEnd(5)} "${q.q}"`;
    if (after < 0) { recall++; console.log(`RECALL ${tag}: provider returned no match in ${items.length}`); continue; }
    const ok = after < q.within;
    if (ok) pass++; else fail++;
    console.log(`${ok ? 'ok    ' : 'FAIL  '} ${tag}: #${before + 1} -> #${after + 1}` + (ok ? '' : '  top: ' + ranked.slice(0, 3).map((x) => x.title + ' / ' + x.artist).join(' | ')));
    if (show) ranked.slice(0, 5).forEach((x, i) => console.log('        ' + (i + 1) + '. ' + x.title + ' / ' + x.artist));
  }
}
// Invariants that need no fixtures.
const inv = [
  ['combined artist+title beats a hugely popular exact title', SR.rank([
    { title: 'Sick', artist: 'Famous', pop: 900000 }, { title: 'Sick', artist: 'The Twilight Sad', pop: 1000 }], 'twilight sad sick')[0].artist === 'The Twilight Sad'],
  ['karaoke sinks unless asked for', SR.rank([{ title: 'Hello (Karaoke Version)', artist: 'Sing King', pop: 9e5 }, { title: 'Hello', artist: 'Adele', pop: 5e5 }], 'hello')[0].artist === 'Adele'],
  ['karaoke kept first when asked for', SR.rank([{ title: 'Hello', artist: 'Adele', pop: 9e5 }, { title: 'Hello (Karaoke Version)', artist: 'Sing King', pop: 5e5 }], 'hello karaoke')[0].artist === 'Sing King'],
  ['completion: only Apple\'s first artist completes a partial word', SR.completion('bohemian', [{ id: '9', name: 'Queen' }, { id: '8', name: 'Bohemian Club' }]) === null],
  ['no expansion for a query that is a whole name', !SR.needsExpansion({ id: '1', name: 'Drake', rest: '', partial: false }, [])],
  ['completion: a partial name completes', (SR.completion('radioh', [{ id: '1', name: 'Radiohead' }]) || {}).partial === true],
  ['completion: artist + title being typed', (SR.completion('frank ocean nik', [{ id: '2', name: 'Frank Ocean' }]) || {}).rest === 'nik'],
  ['completion: no artist named, no completion', SR.completion('hello', [{ id: '3', name: 'Adele' }]) === null],
  ['completion: two letters are not enough', SR.completion('ra', [{ id: '1', name: 'Radiohead' }]) === null],
  ['no expansion when the answer already has the title', !SR.needsExpansion({ id: '2', name: 'Frank Ocean', rest: 'nik', partial: false }, [{ title: 'Nikes', artist: 'Frank Ocean' }])],
  ['expanded records never outrank a combined exact niche match', SR.rank([
    { title: 'Sick', artist: 'The Twilight Sad' }, { title: 'Hit', artist: 'The Twilight Sad', prior: 0.6, copies: 12 }], 'twilight sad sick')[0].title === 'Sick'],
  ['nothing is dropped', SR.rank([{ title: 'a', artist: 'b' }, { title: 'c', artist: 'd' }, { title: 'e', artist: 'f' }], 'zz').length === 3],
  ['provider order kept when nothing tells them apart', SR.rank([{ title: 'x1', artist: 'a' }, { title: 'x2', artist: 'b' }], 'q')[0].title === 'x1'],
];
inv.forEach(([n, ok]) => { console.log((ok ? 'ok     ' : 'FAIL   ') + 'invariant: ' + n); ok ? pass++ : fail++; });
console.log(`\nsearch ranking: ${pass} ok, ${fail} fail, ${recall} recall-limited; Apple expansion lookups: ${EXP}`);
process.exit(fail ? 1 : 0);
