// node scripts/stats.selfcheck.mjs
// About You statistics (assets/stats-core.js): every figure traceable to the person's own
// ratings, every statistic has a floor and says what it is based on, small libraries get
// honest incomplete states, and nothing depends on other people.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const ctx = {}; ctx.globalThis = ctx;
vm.runInNewContext(fs.readFileSync(path.join(here, '../assets/stats-core.js'), 'utf8'), ctx);
const S = ctx.StatsCore;
const J = x => JSON.parse(JSON.stringify(x));
let n = 0; const ok = (name, fn) => { try { fn(); n++; } catch (e) { console.error('FAIL', name); throw e; } };
const DAY = 864e5, NOW = Date.UTC(2026, 11, 12);
const A = (list) => Object.fromEntries(list.map((x, i) => [String(i), { id: String(i), name: 'R' + i, artist: x.a || 'Artist ' + i, score: x.s, year: x.y, genre: x.g, savedAt: x.t, history: x.h }]));

ok('empty library: nothing is ready, nothing throws, every gate says what it needs', () => {
  const r = J(S.all({}, {}, { now: NOW }));
  assert.deepEqual(r.counts, { albums: 0, songs: 0, artists: 0, withYear: 0, withGenre: 0 });
  for (const k of ['scale', 'decades', 'era', 'genres', 'artists', 'time', 'evolution']) {
    assert.equal(r[k].ready, false, k);
    assert.ok(r[k].need >= 1 && typeof r[k].why === 'string', k);
  }
});

ok('unrated, zero and junk rows are ignored', () => {
  const r = S.all({ a: { score: 0 }, b: null, c: 'x', d: { score: 'n/a' }, e: { score: 70, artist: 'X' } }, {});
  assert.equal(r.counts.albums, 1);
});

ok('scale: floor 5; bins, mean, median, band and high/low shares from own scores only', () => {
  assert.equal(S.all(A([{ s: 70 }, { s: 80 }, { s: 90 }, { s: 60 }]), {}).scale.need, 1);
  const r = S.all(A([{ s: 95 }, { s: 82 }, { s: 70 }, { s: 64 }, { s: 40 }]), {}).scale;
  assert.equal(r.ready, true); assert.equal(r.n, 5);
  assert.deepEqual(J(r.bins), [0, 0, 0, 0, 1, 0, 1, 1, 1, 1]);
  assert.equal(r.mean, 70); assert.equal(r.median, 70);
  assert.equal(r.high, 2); assert.equal(r.low, 1);
  assert.deepEqual(J(r.band), [64, 82]);
  assert.equal(r.top, 95); assert.equal(r.bottom, 40);
  assert.equal(r.bins.reduce((a, b) => a + b, 0), r.n);
});

ok('a 100 lands in the top bin', () => {
  const r = S.all(A([{ s: 100 }, { s: 100 }, { s: 100 }, { s: 100 }, { s: 100 }]), {}).scale;
  assert.equal(r.bins[9], 5);
});

ok('decades: only dated albums count, coverage is reported, best decade needs 3 albums', () => {
  const r = S.all(A([{ s: 90, y: '1971' }, { s: 60, y: 1994 }, { s: 62, y: 1997 }, { s: 64, y: 1999 }, { s: 70, y: 2016 }, { s: 80 }]), {}).decades;
  assert.equal(r.ready, true); assert.equal(r.n, 5); assert.equal(r.of, 6);
  assert.equal(r.most.decade, 1990); assert.equal(r.most.n, 3);
  assert.equal(r.best.decade, 1990, 'the 1970s has one 90: it cannot be the best decade');
  const few = S.all(A([{ s: 90, y: 1971 }, { s: 60 }, { s: 60 }, { s: 60 }, { s: 60 }]), {}).decades;
  assert.equal(few.ready, false); assert.equal(few.need, 4);
});

ok('decades: absurd years are not years', () => {
  const r = S.all(A([{ s: 70, y: '0' }, { s: 70, y: 1850 }, { s: 70, y: 3000 }, { s: 70, y: 'abc' }, { s: 70, y: '2001-05-04' }]), {});
  assert.equal(r.counts.withYear, 1);
});

ok('era centre: median year of what you rate at or above your own average, middle half as span', () => {
  const r = S.all(A([{ s: 90, y: 1990 }, { s: 85, y: 1995 }, { s: 80, y: 2000 }, { s: 75, y: 2005 }, { s: 75, y: 2010 }, { s: 20, y: 1960 }, { s: 20, y: 1961 }]), {}).era;
  assert.equal(r.ready, true); assert.equal(r.n, 5);
  assert.equal(r.year, 2000); assert.deepEqual(J(r.span), [1995, 2005]);
  assert.equal(r.oldest, 1990, 'the low-rated 1960s records do not pull the centre');
});

ok('genres: aliases merge Deezer/Apple spellings; effective count is exp(entropy)', () => {
  const r = S.all(A([{ s: 70, g: 'Hip Hop' }, { s: 70, g: 'Rap/Hip Hop' }, { s: 70, g: 'Hip-Hop/Rap' }, { s: 70, g: 'Rock' }]), {}).genres;
  assert.equal(r.ready, true);
  assert.equal(r.list[0].genre, 'Hip-Hop'); assert.equal(r.list[0].n, 3);
  assert.equal(r.count, 2);
  const even = S.all(A([{ s: 70, g: 'Rock' }, { s: 70, g: 'Pop' }, { s: 70, g: 'Jazz' }]), {}).genres;
  assert.equal(even.effective, 3); assert.equal(even.evenness, 1);
  const one = S.all(A([{ s: 70, g: 'Rock' }, { s: 70, g: 'Rock' }, { s: 70, g: 'Rock' }]), {}).genres;
  assert.equal(one.effective, 1); assert.equal(one.evenness, 0);
});

ok('genre range waits for 8 tagged albums: three albums in three genres is not a range', () => {
  const r = S.all(A([{ s: 70, g: 'Rock' }, { s: 70, g: 'Pop' }, { s: 70, g: 'Jazz' }]), {}).genres;
  assert.equal(r.ready, true, 'the DNA legend can show'); assert.equal(r.range, false); assert.equal(r.rangeNeed, 5);
});

ok('genres: placeholder genres ("Music", empty) are not genres; floor 3', () => {
  const r = S.all(A([{ s: 70, g: 'Music' }, { s: 70, g: '' }, { s: 70, g: 'Rock' }, { s: 70, g: 'Pop' }]), {});
  assert.equal(r.counts.withGenre, 2); assert.equal(r.genres.ready, false); assert.equal(r.genres.need, 1);
});

ok('artists: lead artist folded across albums and songs; one-offs are not favourites', () => {
  const r = S.all(A([{ s: 90, a: 'Beyoncé' }, { s: 80, a: 'Beyonce feat. JAY-Z' }, { s: 50, a: 'Solo' }]), { s1: { score: 70, artist: 'BEYONCÉ', name: 'Song' } }).artists;
  assert.equal(r.ready, true); assert.equal(r.list.length, 1);
  assert.equal(r.list[0].n, 3); assert.equal(r.list[0].albums, 2); assert.equal(r.list[0].avg, 80);
  assert.equal(r.total, 2);
  const none = S.all(A([{ s: 90 }, { s: 80 }]), {}).artists;
  assert.equal(none.ready, false); assert.equal(none.total, 2);
});

ok('artists: names with commas and ampersands stay whole; only feat. splits', () => {
  const r = S.all(A([{ s: 90, a: 'Tyler, The Creator' }, { s: 80, a: 'Tyler, The Creator feat. Kali Uchis' }, { s: 70, a: 'Simon & Garfunkel' }, { s: 72, a: 'Simon & Garfunkel' }, { s: 60, a: 'Earth, Wind & Fire' }, { s: 61, a: 'Earth, Wind & Fire' }]), {});
  assert.deepEqual(J(r.artists.list.map(x => x.name)).sort(), ['Earth, Wind & Fire', 'Simon & Garfunkel', 'Tyler, The Creator']);
  assert.equal(r.counts.artists, 3);
});

ok('a genre that is not a string is no genre', () => {
  assert.equal(S.genreOf({ id: 1, name: 'Rock' }), ''); assert.equal(S.genreOf('R&B/Soul'), 'R&B'); assert.equal(S.genreOf('Hip-Hop/Rap'), 'Hip-Hop');
});

ok('over time: months under a year, quarters over; needs two periods of 3+', () => {
  const t0 = NOW - 100 * DAY;
  const rows = [];
  for (let i = 0; i < 4; i++) rows.push({ s: 60, t: t0 + i * DAY, g: 'Rock', y: 1990 });
  for (let i = 0; i < 4; i++) rows.push({ s: 80, t: t0 + 40 * DAY + i * DAY, g: 'Pop', y: 2010 });
  const r = S.all(A(rows), {}, { now: NOW }).time;
  assert.equal(r.ready, true); assert.equal(r.unit, 'month');
  assert.equal(r.list.length, 2); assert.equal(r.list[0].genre, 'Rock'); assert.equal(r.list[1].avg, 80);
  const old = S.all(A(rows.map((x, i) => ({ ...x, t: NOW - (400 - i * 40) * DAY }))), {}, { now: NOW }).time;
  assert.equal(old.unit, 'quarter');
  const lumpy = S.all(A(rows.map(x => ({ ...x, t: t0 }))), {}, { now: NOW }).time;
  assert.equal(lumpy.ready, false, 'one burst of ratings is not a trend');
});

ok('evolution: only real re-scores; climber, faller and net from first to latest score', () => {
  const r = S.all(A([
    { s: 90, h: [{ t: 1, s: 70 }, { t: 2, s: 90 }] },
    { s: 50, h: [{ t: 1, s: 80 }, { t: 2, s: 60 }, { t: 3, s: 50 }] },
    { s: 70, h: [{ t: 1, s: 70 }] }, { s: 70 }]), {}).evolution;
  assert.equal(r.ready, true); assert.equal(r.n, 2); assert.equal(r.of, 4);
  assert.equal(r.climber.delta, 20); assert.equal(r.faller.delta, -30); assert.equal(r.faller.changes, 2);
  assert.equal(r.net, -5);
  assert.equal(S.all(A([{ s: 70, h: [{ t: 1, s: 70 }] }]), {}).evolution.ready, false);
});

ok('nothing in the output compares the person with anyone else', () => {
  const src = fs.readFileSync(path.join(here, '../assets/stats-core.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.ok(!/percentile|community|raters|others|minutes|ms_played/i.test(src));
});

console.log(`stats selfcheck: ${n} checks ok`);
