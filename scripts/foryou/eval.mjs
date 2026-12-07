// For You benchmark: the 1.00 ranker (scripts/foryou/legacy.mjs, frozen) against the new one (assets/foryou-rank.js).
//   node scripts/foryou/eval.mjs                         synthetic-world behaviour only (no private data needed)
//   VINALL_EVAL_RATINGS=<ratings.json> node scripts/foryou/eval.mjs   + chronological holdout on ONE real ratings history
// ratings.json = rows {user_id, kind:'album'|'song', item_id, data, updated_at} from the Lab `ratings` table of one
// account. It is private: never commit it (the repo is public).
import fs from 'node:fs';
import '../../assets/foryou-rank.js';
import { legacyContext, legacyRank, norm } from './legacy.mjs';
import { makeWorld, session, metrics, rng } from './world.mjs';
const FY = globalThis.FyRank;

function auc(pos, neg) {   // P(score_pos > score_neg), ties half
  if (!pos.length || !neg.length) return NaN;
  let w = 0; for (const p of pos) for (const n of neg) w += p > n ? 1 : p === n ? 0.5 : 0;
  return w / (pos.length * neg.length);
}
function boot(items, fn, B = 2000, seed = 3) {
  const R = rng(seed), out = [];
  for (let b = 0; b < B; b++) { const s = []; for (let i = 0; i < items.length; i++) s.push(items[Math.floor(R() * items.length)]); const v = fn(s); if (isFinite(v)) out.push(v); }
  out.sort((a, b) => a - b); return [out[Math.floor(out.length * 0.025)], out[Math.floor(out.length * 0.975)]];
}
const f2 = (x) => (x == null || !isFinite(x) ? '  n/a' : x.toFixed(2));

// ---------- 1. synthetic world --------------------------------------------------------------------------
console.log('=== SYNTHETIC WORLD (mechanism checks; the latent taste is shared with the new code, so NOT an accuracy claim) ===');
const w = makeWorld(7), S = 20;
const base = (() => { const u = w.artists.filter((a) => !w.known.has(a.i)).flatMap((a) => a.albums); return u.filter((a) => a.liked).length / u.length; })();
console.log('base rate: an unfamiliar record in this world is liked with p =', f2(base));
const rows = {};
for (const algo of ['pop', 'old', 'new']) rows[algo] = metrics(Array.from({ length: S }, (_, i) => session(algo, w, i)), w);
const cold = {}; for (const algo of ['old', 'new']) cold[algo] = metrics(Array.from({ length: S }, (_, i) => session(algo, w, i, { picksOnly: true })), w);
const noG = makeWorld(7, { genreOnCandidates: false }); const noGenre = metrics(Array.from({ length: S }, (_, i) => session('new', noG, i)), noG);
console.log('metric (per 20 cards, mean of ' + S + ' sessions)'.padEnd(10), '   chart    old    new   new(no genre on candidates)');
const line = (k, p, a, b, c) => console.log(k.padEnd(52), f2(p).padStart(6), f2(a).padStart(6), f2(b).padStart(6), c == null ? '' : f2(c).padStart(8));
[['likedPer20', 'ALL cards the person would like (higher better)'], ['familiarLikedRate', 'liked rate among cards by artists you rate'], ['hardNoPer20', 'rated-low / not-for-me artists shown (lower better)'], ['skippedPer20', 'skipped artists shown (lower better)'], ['unfamiliarShare', 'cards by artists you do not rate'],
  ['unfamiliarLikedPer20', 'liked unfamiliar cards (higher better)'], ['unfamiliarLikedRate', 'precision among unfamiliar cards'], ['collabPer20', 'collaborators of loved artists surfaced'],
  ['distinctPer20', 'distinct artists in 20 cards'], ['topArtistShare', 'share of the most frequent artist'], ['sessionOverlap', 'Jaccard overlap between sessions (lower = fresher)'], ['union5', 'artists seen across 5 sessions'], ['lookups', 'catalogue discography lookups per build']]
  .forEach(([k, label]) => line(label, rows.pop[k], rows.old[k], rows.new[k], noGenre[k]));
// The diversity trade-off, as its own table: the MMR penalty buys distinct artists with hits. The shipped default is the 0.4 row.
const orig = FY.diversify; console.log('\nDiversity trade-off (new; MMR artist/genre penalty):  liked/20  distinct  unfamiliar share  precision(unfamiliar)  session overlap');
for (const [aw, gw] of [[0.9, 0.25], [0.6, 0.25], [0.4, 0.15], [0.25, 0.1], [0, 0]]) { FY.diversify = (l) => orig(l, { artist: aw, genre: gw }); const m = metrics(Array.from({ length: S }, (_, i) => session('new', w, i)), w);
  console.log('  ' + (aw + '/' + gw).padEnd(10) + (aw === 0.4 ? ' <- shipped' : '').padEnd(46), f2(m.likedPer20).padStart(6), f2(m.distinctPer20).padStart(9), f2(m.unfamiliarShare).padStart(15), f2(m.unfamiliarLikedRate).padStart(20), f2(m.sessionOverlap).padStart(16)); }
FY.diversify = orig;
console.log('cold start (3 named artists, no ratings): liked unfamiliar per 20  old', f2(cold.old.unfamiliarLikedPer20), ' new', f2(cold.new.unfamiliarLikedPer20), '| precision old', f2(cold.old.unfamiliarLikedRate), ' new', f2(cold.new.unfamiliarLikedRate), '| lookups', cold.new.lookups);

// ---------- 2. THE SCORECARD (see docs/handover/FORYOU-1.01.md for how it was arrived at and what moved after the first look) -------------
// Six dimensions from the brief, 100 points. Each is weight x a linear map of ONE measured value, from a floor (chance or
// the popularity chart) to full marks. Parts resting on one person's history or on the synthetic world also get a
// CONSERVATIVE score counting only half of the old-to-new gain: neither can establish accuracy for real people (real: n=1 and
// the 95% interval of the AUC difference includes zero at 3 of 4 cutoffs; synthetic: the latent is shared with the code).
// 'mech' parts (negatives buried, sessions differ) are properties of the mechanism, so they count in full.
const clamp01 = (x) => Math.max(0, Math.min(1, x));
function scorecard(real) {
  const lin = (v, lo, hi) => (v == null || !isFinite(v) ? null : clamp01((v - lo) / (hi - lo)));
  const parts = (who) => {
    const m = rows[who], c = cold[who], r = real && real[who];
    return [
      ['A', 20, 'real: AUC, liking of later records, all records, 0.5 to 0.8', lin(r && r.aucAll, 0.5, 0.8), 'real'],
      ['B1', 10, 'real: AUC among known-artist records, 0.5 to 0.9', lin(r && r.aucKnown, 0.5, 0.9), 'real'],
      ['B2', 5, 'real: share of new-artist records a genre/credit signal fires on, 0 to 1', r && r.coverage, 'real'],
      ['C', 15, 'synthetic: where planted negatives land among same-kind records, chance 0.5 to buried/removed 1.0', lin(m.negDepth, 0.5, 1), 'mech'],
      ['D', 10, 'synthetic: AUC liked-vs-not among unfamiliar records after 3 named artists, 0.5 to 0.8', lin(c.unfamAuc, 0.5, 0.8), 'syn'],
      ['E1', 10, 'synthetic: the same AUC with a full history, 0.5 to 0.8', lin(m.unfamAuc, 0.5, 0.8), 'syn'],
      ['E2', 10, 'real: AUC among new-artist records, 0.5 to 0.8', lin(r && r.aucNew, 0.5, 0.8), 'real'],
      ['F', 20, 'synthetic: mean of distinct artists/20, 1 - session overlap, artists over 5 sessions/30', (clamp01(m.distinctPer20 / 20) + clamp01(1 - m.sessionOverlap) + clamp01(m.union5 / 30)) / 3, 'mech'],
    ];
  };
  const O = parts('old'), N = parts('new');
  console.log('\n=== SCORECARD (out of 100) ===');
  console.log('dim  max   old    new   conservative-new  basis  measure');
  let to = 0, tn = 0, tc = 0;
  N.forEach((n, i) => {
    const o = O[i], wgt = n[1], so = o[3] == null ? 0 : o[3], sn = n[3] == null ? 0 : n[3];
    const po = so * wgt, pn = sn * wgt, pc = n[4] === 'mech' ? pn : po + 0.5 * (pn - po);
    to += po; tn += pn; tc += pc;
    console.log(n[0].padEnd(4), String(wgt).padStart(3), f2(po).padStart(6), f2(pn).padStart(6), f2(pc).padStart(10), '       ', n[4].padEnd(5), n[2] + (n[3] == null ? '  [no real data supplied: scored 0]' : ''));
  });
  console.log('TOTAL', '100', f2(to).padStart(6), f2(tn).padStart(6), f2(tc).padStart(10), '       (old / new / conservative new)');
}

// ---------- 3. real history, chronological holdout ----------------------------------------------------------
const file = process.env.VINALL_EVAL_RATINGS;
if (!file) { console.log('\n(set VINALL_EVAL_RATINGS to add the real-history holdout)'); scorecard(null); process.exit(0); }
const txt = fs.readFileSync(file, 'utf8'), rowsR = JSON.parse(txt.slice(txt.indexOf('{'))).rows;
const ev = rowsR.map((r) => ({ kind: r.kind, d: r.data, t: +r.data.savedAt || Date.parse(r.updated_at) })).filter((e) => isFinite(e.t) && e.d.score != null).sort((a, b) => a.t - b.t);
console.log(`\n=== REAL HISTORY: ${ev.length} ratings (${ev.filter((e) => e.kind === 'album').length} albums, ${ev.filter((e) => e.kind === 'song').length} songs), one person, ${new Set(ev.map((e) => norm(FY.credits(e.d.artist)[0]))).size} artists ===`);
function holdout(frac) {
  const T = ev[Math.floor(ev.length * frac)].t, train = ev.filter((e) => e.t < T), test = ev.filter((e) => e.t >= T);
  const trainIds = new Set(train.map((e) => e.kind === 'album' ? e.d.id : e.d.albumId));
  const recs = {};
  test.forEach((e) => {
    const id = e.kind === 'album' ? e.d.id : e.d.albumId; if (!id || trainIds.has(id)) return;
    const r = recs[id] || (recs[id] = { id, name: e.d.albumName || e.d.name, artist: null, year: '', genre: '', album: null, songs: [] });
    if (e.kind === 'album') { r.album = +e.d.score; r.artist = e.d.artist; r.year = e.d.year || ''; r.genre = e.d.genre || ''; } else { r.songs.push(+e.d.score * 10); if (!r.artist) r.artist = FY.credits(e.d.artist)[0]; }
  });
  const R = Object.values(recs).map((r) => ({ ...r, y: r.album != null ? r.album : r.songs.reduce((a, b) => a + b, 0) / r.songs.length })).filter((r) => r.artist && isFinite(r.y));
  const albums = train.filter((e) => e.kind === 'album').map((e) => ({ id: e.d.id, name: e.d.name, artist: e.d.artist, artistId: e.d.artistId, genre: e.d.genre || '', year: e.d.year, score: +e.d.score, t: e.t }));
  const songs = train.filter((e) => e.kind === 'song').map((e) => ({ artist: e.d.artist, artistId: e.d.artistId, albumId: e.d.albumId, score: +e.d.score, t: e.t }));
  const lctx = legacyContext({ albums, songs }); lctx.now = T;
  const nctx = { owned: {}, songsByAlbum: {}, seenAlbums: {}, plays: {}, maxPlays: 1, seed: 1 };
  FY.addProfile(nctx, { albums, songs, plays: [], picks: [], now: T });
  const realRandom = Math.random; Math.random = rng(11);
  const knownA = new Set(Object.keys(nctx.fy.artists).filter((k) => nctx.fy.artists[k].n));
  const S = R.map((r) => {
    const cOld = { id: r.id, artist: r.artist, genre: '', year: r.year }, cNew = { id: r.id, artist: r.artist, genre: r.genre, year: r.year };
    return { y: r.y, known: knownA.has(FY.fold(FY.credits(r.artist)[0])), old: legacyRank(cOld, lctx), neu: FY.rank(cNew, nctx),
      oldArtist: ((a) => a && a.n ? ((a.sum / a.n - 50) / 50) * Math.min(1, a.n / 4) : 0)(lctx.artistName[norm(r.artist)]),
      adj: FY.SIGNALS.find((x) => x.key === 'adjacent').score(cNew, nctx), gen: FY.SIGNALS.find((x) => x.key === 'genre').score(cNew, nctx),
      newArtist: ((a) => a && a.sw ? Math.max(-1, Math.min(1, a.aff)) : 0)(nctx.fy.artists[FY.fold(FY.credits(r.artist)[0])]) };
  });
  Math.random = realRandom;
  return { T, trainN: train.length, S };
}
function spearman(xs, ys) {
  const rk = (a) => { const o = a.map((v, i) => [v, i]).sort((p, q) => p[0] - q[0]), r = Array(a.length); for (let i = 0; i < o.length;) { let j = i; while (j + 1 < o.length && o[j + 1][0] === o[i][0]) j++; for (let k = i; k <= j; k++) r[o[k][1]] = (i + j) / 2; i = j + 1; } return r; };
  const a = rk(xs), b = rk(ys), n = a.length, ma = a.reduce((s, v) => s + v, 0) / n, mb = b.reduce((s, v) => s + v, 0) / n;
  let c = 0, va = 0, vb = 0; for (let i = 0; i < n; i++) { c += (a[i] - ma) * (b[i] - mb); va += (a[i] - ma) ** 2; vb += (b[i] - mb) ** 2; } return c / Math.sqrt(va * vb);
}
console.log('Task: rank records the person rated AFTER the cutoff, using only what they had rated before. "liked" = record score >= 80.');
console.log('cutoff  train  test  liked%  |  AUC old  AUC new  diff [95% CI]        | rho old  rho new | known-artist n  AUC old/new | new-artist n  AUC old/new');
for (const frac of [0.5, 0.6, 0.7, 0.8]) {
  const { S, trainN } = holdout(frac), liked = (s) => s.y >= 80;
  const A = (f, set) => auc(set.filter(liked).map(f), set.filter((s) => !liked(s)).map(f));
  const dfn = (set) => (A((s) => s.neu, set) - A((s) => s.old, set));
  const d = dfn(S), ci = boot(S, dfn), K = S.filter((s) => s.known), N = S.filter((s) => !s.known);
  console.log(`${String(Math.round(frac * 100)).padStart(4)}%  ${String(trainN).padStart(5)}  ${String(S.length).padStart(4)}  ${f2(S.filter(liked).length / S.length * 100).padStart(5)}   |  ${f2(A((s) => s.old, S)).padStart(7)}  ${f2(A((s) => s.neu, S)).padStart(7)}  ${(d >= 0 ? '+' : '') + f2(d)} [${f2(ci[0])}, ${f2(ci[1])}] | ${f2(spearman(S.map((s) => s.old), S.map((s) => s.y))).padStart(6)}  ${f2(spearman(S.map((s) => s.neu), S.map((s) => s.y))).padStart(6)} | ${String(K.length).padStart(6)} ${f2(A((s) => s.old, K))}/${f2(A((s) => s.neu, K))} | ${String(N.length).padStart(6)} ${f2(A((s) => s.old, N))}/${f2(A((s) => s.neu, N))}`);
}

// Where does the gain come from? Pooled over the four cutoffs (test sets overlap, so this is descriptive, not independent evidence).
const pooled = [0.5, 0.6, 0.7, 0.8].flatMap((f) => holdout(f).S), lk = (s) => s.y >= 80;
const P = (f, set) => auc(set.filter(lk).map(f), set.filter((s) => !lk(s)).map(f));
const NN = pooled.filter((s) => !s.known), KK = pooled.filter((s) => s.known);
console.log('\nAblation, pooled cutoffs (descriptive). AUC; 0.50 = chance. coverage = share of records where the signal is non-zero');
console.log('  all records      old formula', f2(P((s) => s.old, pooled)), '| old artist term only', f2(P((s) => s.oldArtist, pooled)), '| new artist term only', f2(P((s) => s.newArtist, pooled)), '| new full', f2(P((s) => s.neu, pooled)));
console.log('  known artists    old artist', f2(P((s) => s.oldArtist, KK)), ' new artist', f2(P((s) => s.newArtist, KK)), '  (n=' + KK.length + ')');
console.log('  new artists      old formula', f2(P((s) => s.old, NN)), ' new full', f2(P((s) => s.neu, NN)), '(n=' + NN.length + ', the records a graph-free ranker cannot discriminate)');
console.log('  new artists      adjacent', f2(P((s) => s.adj, NN)), '(coverage ' + f2(NN.filter((s) => s.adj).length / NN.length) + ')  genre', f2(P((s) => s.gen, NN)), '(coverage ' + f2(NN.filter((s) => s.gen).length / NN.length) + ')  (n=' + NN.length + ')');

scorecard({
  old: { aucAll: P((s) => s.old, pooled), aucKnown: P((s) => s.oldArtist, KK), aucNew: P((s) => s.old, NN), coverage: 0 },   // 1.00 dropped catalogue genre and never read credits
  new: { aucAll: P((s) => s.neu, pooled), aucKnown: P((s) => s.newArtist, KK), aucNew: P((s) => s.neu, NN), coverage: NN.filter((s) => s.adj || s.gen).length / Math.max(1, NN.length) },
});
