// Invariants of assets/foryou-rank.js (the For You ranker). `node scripts/foryou.selfcheck.mjs`; no network, no private data.
import assert from 'node:assert/strict';
import '../assets/foryou-rank.js';
import { rng, makeWorld, session, metrics } from './foryou/world.mjs';
const FY = globalThis.FyRank, DAY = 864e5, NOW = Date.UTC(2026, 11, 4);
const ctxOf = (inp) => { const c = { owned: {}, songsByAlbum: {}, seenAlbums: {}, plays: {}, seed: 1 }; FY.addProfile(c, { now: NOW, ...inp }); return c; };
const alb = (artist, score, extra = {}) => ({ artist, score, t: NOW - 10 * DAY, ...extra });
const cand = (artist, extra = {}) => ({ id: 'c-' + artist, artist, name: 'x', ...extra });
const sig = (key, c, ctx) => FY.SIGNALS.find((s) => s.key === key).score(c, ctx);

// 1. A generous rater's 80 is "no opinion", and an unknown artist is no worse than an average one (1.00 read (mean-50)/50).
{
  const rated = ['A', 'B', 'C', 'D', 'E', 'F'].flatMap((a, i) => [alb(a, 70 + 4 * i), alb(a, 74 + 4 * i), alb(a, 72 + 4 * i)]);
  const ctx = ctxOf({ albums: rated });
  const mid = sig('artist', cand('C'), ctx), top = sig('artist', cand('F'), ctx), low = sig('artist', cand('A'), ctx), none = sig('artist', cand('Nobody'), ctx);
  assert.ok(top > 0.3 && low < -0.2 && Math.abs(mid) < 0.25 && none === 0, `z-scored affinity ${low}/${mid}/${top}/${none}`);
}

// 2. Few ratings steer less than many: as a seed, four 90s outrank one 100 (the 1.00 seeds took the raw mean, so one 100 won).
{
  const ctx = ctxOf({ albums: [alb('Once', 100), alb('Often', 90), alb('Often', 90, { t: NOW - 20 * DAY }), alb('Often', 92), alb('Often', 90), alb('Filler', 60), alb('Filler2', 55)] });
  const p = ctx.fy.artists;
  assert.ok(p.often.aff * p.often.conf > p.once.aff * p.once.conf && FY.seeds(ctx.fy, rng(1))[0].name === 'Often');
}

// 3. Negatives. "Not for me" is absolute for 240 days and fades out; a confident low affinity avoids too; a skipped artist is soft.
{
  const ctx = ctxOf({ albums: [alb('Bad', 20), alb('Bad', 15), alb('Bad', 25), alb('Fine', 80), alb('Fine', 85), alb('Fine', 75)], avoid: { nope: { t: NOW - 5 * DAY }, old: { t: NOW - 300 * DAY } }, skips: { skipped: { n: 3, t: NOW - DAY } } });
  assert.ok(FY.avoided('Bad', ctx) && FY.avoided('Nope', ctx) && !FY.avoided('Old', ctx) && !FY.avoided('Fine', ctx));
  assert.ok(sig('avoid', cand('Nope'), ctx) > 0.9 && FY.rank(cand('Nope'), ctx) < -4, 'avoid sinks even if a filter is missed');
  assert.ok(sig('skip', cand('Skipped'), ctx) > 0.7 && !FY.avoided('Skipped', ctx), 'a skip is a penalty, not a ban');
  const later = ctxOf({ albums: [], skips: { s: { n: 3, t: NOW - 90 * DAY } }, shown: { s: { n: 4, t: NOW - 21 * DAY } } });
  assert.ok(sig('skip', cand('S'), later) < 0.3 && sig('fatigue', cand('S'), later) < 0.15, 'skips and fatigue fade');
}

// 4. Credits: an artist credited on songs you rated highly, whom you never rated yourself, is adjacent; a rated one is known, not adjacent.
{
  const songs = [1, 2, 3, 4].map((i) => ({ artist: 'Star, Guest', score: 9, t: NOW - i * DAY })).concat([{ artist: 'Star, Known', score: 9, t: NOW - DAY }, { artist: 'Dull', score: 5, t: NOW - DAY }, { artist: 'Dull2', score: 5, t: NOW - DAY }]);
  const ctx = ctxOf({ songs, albums: [alb('Known', 70)] });
  assert.ok(sig('adjacent', cand('Guest'), ctx) > 0.2 && sig('adjacent', cand('Known'), ctx) === 0 && sig('adjacent', cand('Stranger'), ctx) === 0);
  assert.deepEqual(FY.credits('Drake & 21 Savage'), ['Drake', '21 Savage']);
  assert.deepEqual(FY.credits('A feat. B, C'), ['A', 'B', 'C']);
}

// 5. Genre: tokens, so spelling order does not matter; a genre taught by a catalogue lookup counts for cold-start picks.
{
  assert.deepEqual(FY.genreTokens('Hip-Hop/Rap').sort(), FY.genreTokens('Rap/Hip Hop').sort());
  const ctx = ctxOf({ picks: ['Pick'], albums: [] });
  assert.equal(sig('genre', cand('X', { genre: 'Jazz' }), ctx), 0, 'no genre known yet');
  assert.ok(FY.noteArtistGenre(ctx.fy, 'Pick', 'Jazz') && sig('genre', cand('X', { genre: 'Jazz' }), ctx) > 0.1 && sig('genre', cand('X', { genre: 'Metal' }), ctx) === 0);
  assert.ok(!FY.noteArtistGenre(ctx.fy, 'Pick', 'Metal'), 'an artist keeps the genre it already has');
}

// 6. Onboarding picks: a named artist starts positive (0.25), is a seed, and real ratings out-argue it.
{
  const ctx = ctxOf({ picks: ['Named'] });
  assert.ok(Math.abs(ctx.fy.artists.named.aff - 0.25) < 1e-9 && FY.seeds(ctx.fy, rng(1)).some((s) => s.name === 'Named' && s.kind === 'pick'));
  const rated = ctxOf({ picks: ['Named'], albums: [alb('Named', 30), alb('Named', 25), alb('Named', 35), alb('Other', 90), alb('Other2', 85)] });
  assert.ok(rated.fy.artists.named.aff < 0);
}

// 7. Seeds: never more lookups than 1.00 spent (6), at most two collaborators, avoided artists out, played-but-unrated artists eligible, varies by draw.
{
  const albums = Array.from({ length: 20 }, (_, i) => alb('Art' + i, 60 + i)).flatMap((a) => [a, { ...a, t: a.t - DAY }]);
  const plays = [{ artist: 'Played', plays: 500 }, { artist: 'Art19', plays: 50 }];
  const songs = [1, 2, 3].map((i) => ({ artist: 'Art19, Collab' + i, score: 10, t: NOW - i * DAY }));
  const ctx = ctxOf({ albums, plays, songs, avoid: { art18: { t: NOW } } });
  const a = FY.seeds(ctx.fy, rng(1)), names = a.map((s) => s.name);
  assert.ok(a.length <= 6 && a.filter((s) => s.kind === 'collab').length <= 2 && !names.includes('Art18') && names.includes('Art19'));
  assert.deepEqual(names, FY.seeds(ctx.fy, rng(1)).map((s) => s.name), 'same draw, same seeds');
  const union = new Set(Array.from({ length: 8 }, (_, i) => FY.seeds(ctx.fy, rng(i + 10)).map((s) => s.name)).flat());
  assert.ok(union.size > 6, 'sessions vary: ' + union.size);
  assert.ok(FY.seeds(ctxOf({ plays: [{ artist: 'OnlyPlayed', plays: 90 }] }).fy, rng(1)).some((s) => s.name === 'OnlyPlayed'), 'played but never rated is a seed');
}

// 8. Diversity: six records by one artist cannot lead the list; relevance order is kept otherwise.
{
  const L = [...Array(6)].map((_, i) => ({ id: 'a' + i, artist: 'Same', genre: 'Pop', _score: 5 - i * 0.05 })).concat([{ id: 'b', artist: 'B', genre: 'Rock', _score: 4.9 }, { id: 'c', artist: 'C', genre: 'Jazz', _score: 4.8 }]);
  assert.deepEqual(FY.diversify(L).slice(0, 3).map((x) => x.artist).sort(), ['B', 'C', 'Same']);
  assert.deepEqual(FY.diversify([{ id: '1', artist: 'X', _score: 3 }, { id: '2', artist: 'Y', _score: 2 }]).map((x) => x.id), ['1', '2']);
}

// 9. Jitter: stable for a seed, different between seeds.
assert.equal(FY.jitterOf('id', 5), FY.jitterOf('id', 5));
assert.notEqual(FY.jitterOf('id', 5), FY.jitterOf('id', 6));

// 10. Behaviour on the synthetic world: a hard no never appears, unfamiliar liked records rise, sessions differ, no extra lookups.
{
  const w = makeWorld(7), run = (algo) => metrics(Array.from({ length: 12 }, (_, i) => session(algo, w, i)), w), o = run('old'), n = run('new');
  assert.equal(n.hardNoPer20, 0);
  assert.ok(n.unfamiliarLikedPer20 > o.unfamiliarLikedPer20 + 1, `${n.unfamiliarLikedPer20} vs ${o.unfamiliarLikedPer20}`);
  assert.ok(n.sessionOverlap < o.sessionOverlap && n.distinctPer20 > o.distinctPer20);
  assert.ok(n.lookups <= o.lookups);
}

console.log('foryou selfcheck ok (10 groups)');
