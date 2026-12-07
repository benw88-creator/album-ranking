// A small SYNTHETIC world and a feed simulator, so the old (1.00) and new For You rankers can be compared on the
// behaviours that matter and that a one-person ratings history cannot show: dislikes never return, unfamiliar artists
// that fit the person surface, sessions differ, one artist does not own the feed.
// Honesty: tastes are generated from a latent the NEW code also reads (genre, credits), so accuracy numbers here
// show that the mechanisms work, NOT how accurate the ranker is on real people. Real-data numbers live in eval.mjs.
import '../../assets/foryou-rank.js';
import { legacyContext, legacyRank, legacySeeds, norm } from './legacy.mjs';
const FY = globalThis.FyRank;

export function rng(seed) { let s = (seed >>> 0) || 1; return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296; }
const GENRES = ['Rap/Hip Hop', 'Rock', 'Pop', 'Electro', 'Jazz', 'Country'];
const TASTE = { 'Rap/Hip Hop': 1.0, Electro: 0.5, Jazz: 0.2, Rock: 0.0, Pop: -0.1, Country: -1.0 };   // the person's hidden latent per genre
const DAY = 864e5, NOW = Date.UTC(2026, 11, 4);

export function makeWorld(seed = 7, { genreOnCandidates = true } = {}) {
  const r = rng(seed), gauss = () => { let s = 0; for (let i = 0; i < 6; i++) s += r(); return (s - 3) / 0.7071; };
  const artists = [];
  for (let i = 0; i < 48; i++) {
    const genre = GENRES[i % 6], latent = TASTE[genre] + 0.6 * gauss();
    artists.push({ i, id: 'A' + i, name: 'Artist ' + String.fromCharCode(65 + (i % 26)) + (i >= 26 ? '2' : ''), genre, latent, fans: Math.round(Math.exp(9 + 3 * r())), albums: [] });
  }
  artists.forEach((a) => {
    const n = 4 + Math.floor(r() * 6);
    for (let j = 0; j < n; j++) {
      const q = a.latent + 0.3 * gauss();
      a.albums.push({ id: a.id + '-' + j, name: a.name + ' Vol ' + (j + 1), artist: a.name, artistId: a.id, year: String(2004 + Math.floor(r() * 22)), genre: a.genre, q, liked: q > 0.35 });
    }
  });
  const byG = (g) => artists.filter((a) => a.genre === g);
  // who the person already knows (rated), who they dislike, and the planted unfamiliar structure
  const rap = byG('Rap/Hip Hop'), elec = byG('Electro'), country = byG('Country'), rock = byG('Rock'), pop = byG('Pop');
  const loved = rap.slice(0, 5).concat(elec.slice(0, 3)), disliked = country.slice(0, 3), meh = [rock[0]];
  const known = new Set(loved.concat(disliked, meh).map((a) => a.i));
  const collab = [rap[6], elec[4], rock[3]];                 // unfamiliar, credited on songs of two loved rappers; boost their latent (collaborators tend to fit)
  collab.forEach((a) => { a.latent += 0.7; a.albums.forEach((al) => { al.q += 0.7; al.liked = al.q > 0.35; }); });
  const skipped = [pop[2], country[4]], notForMe = rock[5];  // unfamiliar; the not-for-me one is genre-neutral but would otherwise be reachable
  const played = [elec[6], pop[4]];                          // unfamiliar, heavily played
  const sc = (al, a) => Math.max(5, Math.min(100, Math.round(60 + 25 * a.latent + 8 * gauss())));
  const albums = [], songs = [];
  [...loved, ...disliked, ...meh].forEach((a) => a.albums.slice(0, 3).forEach((al, j) => albums.push({
    id: al.id, name: al.name, artist: a.name, artistId: a.id, year: al.year, genre: r() < 0.35 ? a.genre : '', score: sc(al, a),
    t: NOW - (400 - 30 * (a.i % 10) - 8 * j) * DAY })));
  [rap[0], rap[1]].forEach((a, k) => { for (let j = 0; j < 8; j++) {
    const feat = collab[(j + k) % 3];
    songs.push({ artist: j % 2 === 0 ? a.name + ', ' + feat.name : a.name, artistId: a.id, albumId: a.albums[0].id, score: 8 + (j % 2), t: NOW - (60 - j) * DAY, name: 's' + k + j });
  } });
  // a little real taste in songs too
  [...loved].forEach((a, k) => songs.push({ artist: a.name, artistId: a.id, albumId: a.albums[0].id, score: Math.max(1, Math.min(10, Math.round(6 + 3 * a.latent))), t: NOW - (100 + k) * DAY, name: 'x' + k }));
  const plays = [...played.map((a, k) => ({ artist: a.name, plays: k === 0 ? 300 : 40 })), ...loved.map((a) => ({ artist: a.name, plays: 120 }))];
  const now = NOW;
  const avoid = { [FY.fold(notForMe.name)]: { t: NOW - 5 * DAY } };
  const skips = Object.fromEntries(skipped.map((a) => [FY.fold(a.name), { n: 3, t: NOW - 2 * DAY }]));
  // the chart is popularity, not taste: it also contains the not-for-me and skipped artists, which is what makes them a test
  const tempt = new Set([notForMe.i, ...skipped.map((a) => a.i)]);
  const chart = artists.filter((a) => !known.has(a.i)).sort((a, b) => (tempt.has(b.i) - tempt.has(a.i)) || (b.fans - a.fans)).slice(0, 20).map((a) => ({ ...a.albums[0], communityScore: 60 + Math.round(30 * r()), artist: a.name }));
  const disc = (name) => { const a = artists.find((x) => x.name === name); return a ? a.albums.map((al) => ({ ...al, genre: genreOnCandidates ? al.genre : '' })) : []; };
  const picksOnly = [rap[2], rap[3], elec[1]].map((a) => ({ id: a.id, name: a.name }));
  return { artists, albums, songs, plays, avoid, skips, chart, disc, known, disliked, loved, collab, skipped, notForMe, played, picksOnly, now };
}

// Relevant = the person would like it (hidden latent) AND it is by an artist they do not yet rate.
export const familiarOf = (w) => (al) => w.known.has(+al.artistId.slice(1));
export const hardNo = (w) => new Set(w.disliked.concat([w.notForMe]).map((a) => a.name));   // rated low, or said not for me
export const skippedSet = (w) => new Set(w.skipped.map((a) => a.name));            // quick skips: a soft signal

// Build one session's candidate pool and ranking for an algorithm, then deal 20 cards the way drawFrom does
// (one record at a time, never the same artist twice running, at most two in any nine).
export function session(algo, w, sid, { picksOnly = false, oldSeesGenre = false } = {}) {
  const R = rng(1000 + sid);
  const data = picksOnly ? { albums: [], songs: [], plays: [], picks: w.picksOnly } : { albums: w.albums, songs: w.songs, plays: w.plays, picks: [] };
  let cands, rankFn, seedNames, all = null;
  const seen = new Set(), add = (list) => list.forEach((c) => { if (!seen.has(c.id) && !(data.albums || []).some((a) => a.id === c.id)) { seen.add(c.id); cands.push({ ...c }); } });
  cands = [];
  if (algo === 'pop') {   // no personalisation at all: the chart by community score (the floor every score is measured from)
    add(w.chart); cands.forEach((c) => { c._score = c.communityScore; }); cands.sort((x, y) => y._score - x._score); seedNames = [];
  } else if (algo === 'old') {
    const realRandom = Math.random; Math.random = rng(5000 + sid);   // legacy jitter is Math.random
    const ctx = legacyContext(data); ctx.now = w.now;
    const seeds = legacySeeds(ctx); seedNames = seeds.map((s) => s.name);
    add(w.chart); seeds.forEach((s) => add(w.disc(s.name)));
    // 1.00's remotePools dropped the catalogue's genre when it mapped discography items, so as shipped the old ranker sees none
    cands.forEach((c) => { if (!oldSeesGenre) c.genre = ''; c._score = legacyRank(c, ctx); });
    Math.random = realRandom;
    cands.sort((x, y) => y._score - x._score);
  } else {
    const ctx = { owned: {}, songsByAlbum: {}, seenAlbums: {}, plays: {}, maxPlays: 1, seed: 1000 + sid };
    FY.addProfile(ctx, { albums: data.albums, songs: data.songs, plays: data.plays, picks: data.picks, avoid: picksOnly ? {} : w.avoid, skips: picksOnly ? {} : w.skips, now: w.now });
    const seeds = FY.seeds(ctx.fy, R); seedNames = seeds.map((s) => s.name);
    add(w.chart); seeds.forEach((s) => { const d = w.disc(s.name); add(d); if (d[0]) FY.noteArtistGenre(ctx.fy, s.name, d[0].genre); });
    all = cands.slice();
    cands = cands.filter((c) => !FY.avoided(c.artist, ctx));
    cands.forEach((c) => { c._score = FY.rank(c, ctx); });
    cands.sort((x, y) => y._score - x._score);
    cands = FY.diversify(cands);
  }
  // Where do the planted negatives (rated low, not-for-me, skipped) land? For each, the share of same-kind records
  // (familiar-artist or unfamiliar-artist) that outrank it: 0 = top of its kind, 1 = bottom; removed from the pool = 1. 0.5 is chance.
  const negs = new Set([...hardNo(w), ...skippedSet(w)]), src = all || cands, fam = familiarOf(w), neg = [];
  src.forEach((c) => {
    if (!negs.has(c.artist)) return;
    if (!cands.some((x) => x.id === c.id)) { neg.push(1); return; }
    const same = cands.filter((x) => !negs.has(x.artist) && fam(x) === fam(c));
    if (same.length) neg.push(same.filter((x) => x._score > c._score).length / same.length);
  });
  // Discrimination: among the UNFAMILIAR records in the pool, does the score put the ones the person would like first? (AUC)
  const U = cands.filter((c) => !familiarOf(w)(c)), P = U.filter((c) => c.liked), N = U.filter((c) => !c.liked);
  let aw = 0; P.forEach((p) => N.forEach((n) => { aw += p._score > n._score ? 1 : p._score === n._score ? 0.5 : 0; }));
  const unfamAuc = P.length && N.length ? aw / (P.length * N.length) : NaN;
  const cards = [], recent = [];
  const pool = cands.slice();
  while (cards.length < 20 && pool.length) {
    let pick = -1;
    for (let i = 0; i < pool.length; i++) {
      const k = norm(pool[i].artist);
      if (k === recent[recent.length - 1]) continue;
      if (recent.filter((x) => x === k).length >= 2) continue;
      pick = i; break;
    }
    if (pick < 0) pick = 0;
    const c = pool.splice(pick, 1)[0]; cards.push(c); recent.push(norm(c.artist)); if (recent.length > 9) recent.shift();
  }
  return { cards, seedNames, lookups: seedNames.length, neg, unfamAuc, poolUnfamiliar: U.length };
}

export function metrics(sessions, w) {
  const fam = familiarOf(w), bad = hardNo(w), skp = skippedSet(w), loved = new Set(w.loved.map((a) => a.name));
  let liked = 0, famLiked = 0, disliked = 0, skipped = 0, unfam = 0, unfamLiked = 0, known = 0, distinct = 0, maxRun = 0, topShare = 0, collabHit = 0, cards = 0;
  const sets = [];
  sessions.forEach((s) => {
    const names = s.cards.map((c) => c.artist); cards += names.length;
    disliked += names.filter((n) => bad.has(n)).length; skipped += names.filter((n) => skp.has(n)).length;
    s.cards.forEach((c) => { if (c.liked) liked++; if (fam(c) && c.liked) famLiked++; if (fam(c)) known++; else { unfam++; if (c.liked) unfamLiked++; if (w.collab.some((a) => a.name === c.artist)) collabHit++; } });
    const cnt = {}; names.forEach((n) => { cnt[n] = (cnt[n] || 0) + 1; });
    distinct += Object.keys(cnt).length; topShare += Math.max(...Object.values(cnt)) / names.length;
    sets.push(new Set(names));
  });
  let jac = 0, pairs = 0; for (let i = 0; i < sets.length; i++) for (let j = i + 1; j < sets.length; j++) { const inter = [...sets[i]].filter((x) => sets[j].has(x)).length; jac += inter / (sets[i].size + sets[j].size - inter); pairs++; }
  const negAll = sessions.flatMap((s) => s.neg), negDepth = negAll.length ? negAll.reduce((a, b) => a + b, 0) / negAll.length : NaN;
  const n = sessions.length, union5 = new Set(sets.slice(0, 5).flatMap((s) => [...s])).size;
  return { likedPer20: liked / n, familiarLikedRate: known ? famLiked / known : NaN, unfamAuc: sessions.reduce((a, s) => a + s.unfamAuc, 0) / sessions.length, poolUnfam: sessions.reduce((a, s) => a + s.poolUnfamiliar, 0) / sessions.length, negDepth, hardNoPer20: disliked / n, skippedPer20: skipped / n, unfamiliarShare: unfam / cards, unfamiliarLikedRate: unfam ? unfamLiked / unfam : 0, unfamiliarLikedPer20: unfamLiked / n,
    collabPer20: collabHit / n, distinctPer20: distinct / n, topArtistShare: topShare / n, sessionOverlap: pairs ? jac / pairs : 0, union5, lookups: sessions[0].lookups };
}
