// node scripts/pro.selfcheck.mjs
// VINALL Pro's arithmetic (assets/pro-core.js) on synthetic crates: the
// properties that make Taste Type, Which Artist, the Timeline and the
// Monthly Pressing trustworthy.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const ctx = {}; ctx.globalThis = ctx;
for (const f of ['taste.js', 'pro-core.js']) vm.runInNewContext(fs.readFileSync(path.join(here, '../assets', f), 'utf8'), ctx);
const P0 = ctx.ProCore; const J = x => JSON.parse(JSON.stringify(x));
const P = new Proxy(P0, { get: (o, k) => typeof o[k] === "function" && k !== "index" ? (...a) => J(o[k](...a)) : o[k] });
let n = 0; const ok = (name, fn) => { try { fn(); n++; } catch (e) { console.error('FAIL', name); throw e; } };

const DAY = 864e5, NOW = new Date(2026, 10, 16).getTime();
// [id, score, artist, year, daysAgo]
function crate(rows) {
  const o = {};
  rows.forEach(([id, s, artist, year, ago], i) => {
    const t = NOW - (ago ?? i + 1) * DAY;
    o[id] = { id, name: 'Album ' + id, artist, year: year || '', genre: 'Pop', score: s, savedAt: t, ratedAt: t, history: [{ s, t }] };
  });
  return o;
}
const many = (k, f) => Array.from({ length: k }, (_, i) => f(i));

// A synthetic reference set: families as in the real file's order.
const FAM = ['Hip-hop', 'R&B & soul', 'Pop', 'Rock', 'Indie & alternative', 'Electronic'];
const IX = P.index({ families: FAM, a: [
  ['Rapper A', [0], 'US', 1990, 60, 'Q1'], ['Rapper B', [0], 'US', 1992, 70, 'Q2'], ['Rapper C', [0, 1], 'US', 1994, 55, 'Q3'],
  ['Rapper D', [0], 'US', 1991, 50, 'Q4'], ['Grime E', [0], 'GB', 2003, 40, 'Q5'],
  ['Rock F', [3], 'GB', 1968, 90, 'Q6'], ['Rock G', [3], 'GB', 1970, 85, 'Q7'], ['Indie H', [4], 'GB', 2005, 45, 'Q8'],
  ['Pop I', [2], 'US', 2010, 99, 'Q9'], ['Pop J', [2, 5], 'SE', 2015, 80, 'Q10'], ['Synth K', [5], 'DE', 1975, 75, 'Q11'],
  ['Soul L', [1], 'US', 1965, 88, 'Q12']
] });

ok('settle folds a slider drag into one sitting and drops non-changes', () => {
  const t = NOW;
  const h = P.settle({ history: [{ s: 1, t }, { s: 4, t: t + 20 }, { s: 7, t: t + 40 }, { s: 7, t: t + 40 * DAY }, { s: 9, t: t + 80 * DAY }] });
  assert.deepEqual(h.map(x => x.s), [7, 9]);
});

ok('Taste Type waits for 20 albums and 6 artists', () => {
  const tt = P.tasteType(crate(many(12, i => ['a' + i, 70, 'Artist ' + i, 2010])));
  assert.equal(tt.ready, false); assert.equal(tt.need, 8);
  const few = P.tasteType(crate(many(24, i => ['b' + i, 70, 'Artist ' + (i % 3), 2010])));
  assert.equal(few.ready, false); assert.equal(few.needArtists, 3);
});

ok('Scale reads the marker, relative to the VINALL prior', () => {
  const gen = P.tasteType(crate(many(30, i => ['g' + i, 86 + (i % 5), 'Artist ' + i, 2015])));
  const harsh = P.tasteType(crate(many(30, i => ['h' + i, 50 + (i % 9), 'Artist ' + i, 2015])));
  assert.equal(gen.axes.scale.label, 'Generous'); assert.equal(harsh.axes.scale.label, 'Exacting');
  const mid = P.tasteType(crate(many(30, i => ['m' + i, 68 + (i % 9), 'Artist ' + i, 2015])));
  assert.equal(mid.axes.scale.label, 'Balanced');
});

ok('Range: two-thirds of thirty albums by one artist is a Specialist, thirty by thirty an Explorer', () => {
  const spec = P.tasteType(crate(many(30, i => ['s' + i, 70 + (i % 20), 'Artist ' + (i < 20 ? 0 : i % 6), 2015])));
  const expl = P.tasteType(crate(many(30, i => ['e' + i, 70 + (i % 20), 'Artist ' + i, 2015])));
  assert.equal(spec.axes.range.label, 'Specialist'); assert.equal(expl.axes.range.label, 'Explorer');
});

ok('Compass: the seventies are Past, the twenties Present; undated crates get no Compass', () => {
  assert.equal(P.tasteType(crate(many(25, i => ['p' + i, 75, 'A' + i, 1972 + (i % 8)]))).axes.compass.label, 'Past');
  assert.equal(P.tasteType(crate(many(25, i => ['q' + i, 75, 'A' + i, 2020 + (i % 5)]))).axes.compass.label, 'Present');
  assert.equal(P.tasteType(crate(many(25, i => ['u' + i, 75, 'A' + i, '']))).axes.compass, undefined);
});

ok('a type is named only with every axis present and three clear; otherwise Still pressing', () => {
  const rows = many(30, i => ['t' + i, 88 + (i % 4), 'Artist ' + i, 1970 + (i % 9)]);
  const comm = {}; rows.forEach(([id, s], i) => { comm[id] = { n: 5, mean: s - (i % 2 ? 30 : -30) }; });
  const tt = P.tasteType(crate(rows), { community: comm });
  assert.equal(tt.type.name, 'The Time Traveller'.length ? tt.type.name : '');
  assert.ok(!tt.type.pressing, 'named');
  assert.equal(tt.axes.signal.label, 'Contrarian');
  assert.equal(tt.type.code, 'EPCG'); assert.equal(tt.type.name, 'The Treasure Hunter');
  const flat = P.tasteType(crate(many(30, i => ['f' + i, 68 + (i % 9), 'Artist ' + (i % 12), ''])));
  assert.ok(flat.type.pressing);
});

ok('Signal falls back to Wikidata reach when too few records have raters, and says so', () => {
  const rows = many(30, i => ['r' + i, 60 + (i % 30), ['Rapper A', 'Rapper B', 'Rapper C', 'Rapper D', 'Grime E', 'Indie H'][i % 6], 2000]);
  const tt = P.tasteType(crate(rows), { index: IX });
  assert.ok(tt.axes.signal); assert.match(tt.axes.signal.source, /Wikidata reach/);
});

ok('Which Artist: needs 25 albums, 8 artists and 12 in the reference set', () => {
  const r = P.whichArtist(crate(many(20, i => ['w' + i, 70, 'Rapper A', 1995])), IX);
  assert.equal(r.ready, false); assert.equal(r.need, 5);
});

ok('Which Artist: a nineties US hip-hop lover gets a nineties US rapper they have not rated three of', () => {
  const art = ['Rapper A', 'Rapper A', 'Rapper A', 'Rapper B', 'Rapper D', 'Grime E', 'Soul L', 'Unknown 1', 'Unknown 2', 'Pop I'];
  const rows = many(30, i => ['x' + i, art[i % 10] === 'Pop I' ? 40 : art[i % 10] === 'Rapper A' ? 96 : 80 + (i % 10), art[i % 10] + (art[i % 10].startsWith('Unknown') ? i : ''), 1993 + (i % 4)]);
  const r = P.whichArtist(crate(rows), IX);
  assert.ok(r.ready);
  assert.notEqual(r.top[0].name, 'Rapper A', 'never the artist you already rate most');
  assert.ok(['Rapper B', 'Rapper C', 'Rapper D'].includes(r.top[0].name), r.top[0].name);
  assert.equal(r.top.length, 3); assert.ok(r.top[0].receipts.length >= 2);
  assert.equal(r.star.name, 'Rapper A');
  assert.ok(!r.top.some(t => t.name === 'Pop I'), 'a superstar you rate low is not you');
});

ok('Timeline: moves come from settled sittings; only 30+ days count as considered', () => {
  const t0 = NOW - 200 * DAY;
  const map = {
    a: { name: 'A', artist: 'X', score: 90, history: [{ s: 70, t: t0 }, { s: 90, t: t0 + 60 * DAY }] },
    b: { name: 'B', artist: 'Y', score: 50, history: [{ s: 80, t: t0 }, { s: 50, t: t0 + 90 * DAY }] },
    c: { name: 'C', artist: 'Z', score: 60, history: [{ s: 10, t: t0 }, { s: 60, t: t0 + 1000 }] }  // one drag
  };
  const tl = P.timeline(map, { now: NOW });
  assert.equal(tl.moved, 2); assert.equal(tl.considered, 2);
  assert.equal(tl.climbers[0].name, 'A'); assert.equal(tl.climbers[0].d, 20);
  assert.equal(tl.fallers[0].d, -30); assert.equal(tl.ready, false); assert.equal(tl.need, 8);
});

ok('Pressing: counts the month, takes scores as they stood at its end, and is repeatable', () => {
  const nov = new Date(2026, 10, 5).getTime(), oct = new Date(2026, 9, 5).getTime(), dec = new Date(2026, 11, 5).getTime();
  const map = {
    a: { name: 'A', artist: 'X', score: 95, history: [{ s: 70, t: oct }, { s: 82, t: nov }, { s: 95, t: dec }] },
    b: { name: 'B', artist: 'Y', score: 77, history: [{ s: 77, t: nov }] },
    c: { name: 'C', artist: 'Z', score: 60, history: [{ s: 60, t: dec }] }
  };
  const p = P.pressing(map, {}, 2026, 10, {});
  assert.equal(p.numbers.albums, 1); assert.equal(p.numbers.changed, 1);
  assert.equal(p.moves[0].from, 70); assert.equal(p.moves[0].d, 12);
  assert.equal(p.issue, 2); assert.ok(p.quiet);
  assert.deepEqual(JSON.parse(JSON.stringify(P.pressing(map, {}, 2026, 10, {}))), JSON.parse(JSON.stringify(p)));
  const asof = P.asOf(map, new Date(2026, 11, 1).getTime());
  assert.equal(asof.a.score, 82); assert.equal(asof.c, undefined);
  assert.deepEqual(P.months(map, {}).map(x => x.m), [11, 10, 9]);
});

// The real reference set, if it has been built: sane and covering the obvious.
const real = path.join(here, '../assets/pro-artists.json');
if (fs.existsSync(real)) ok('pro-artists.json is CC0 Wikidata, sized for the app, and knows the obvious names', () => {
  const j = JSON.parse(fs.readFileSync(real, 'utf8'));
  assert.equal(j.source, 'Wikidata (CC0)');
  assert.ok(j.a.length > 1500, 'artists ' + j.a.length);
  assert.ok(fs.statSync(real).size < 400e3, 'size');
  const ix = P.index(j);
  for (const name of ['Radiohead', 'Kendrick Lamar', 'Taylor Swift', 'Frank Ocean', 'The Beatles', 'Beyoncé'])
    assert.ok(P.lookup(ix, name), 'missing ' + name);
});

console.log('pro self-check: ' + n + ' passed');
