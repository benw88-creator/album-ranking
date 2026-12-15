#!/usr/bin/env node
/* Time Machine + Chain Reaction data and logic checks (no network).
   Loads the real client files (arcade-kit.js, chain.js) in a VM so the puzzle
   generator and validator under test are the shipped ones. */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.error('FAIL', m); } };

/* ---- Time Machine data ---- */
const tm = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/tm-albums.json'), 'utf8'));
ok(tm.r.length >= 150, 'Time Machine has at least 150 records (' + tm.r.length + ')');
const seen = new Set();
const now = new Date().getFullYear();
for (const r of tm.r) {
  const [t, a, d, art, mbid] = r;
  ok(t && a, 'title and artist: ' + JSON.stringify(r));
  ok(/^\d{4}(-\d{2}(-\d{2})?)?$/.test(d), 'date shape ' + t + ' ' + d);
  const y = +d.slice(0, 4); ok(y >= 1950 && y <= now, 'year in range ' + t + ' ' + y);
  ok(/^https:\/\/cdn-images\.dzcdn\.net\/images\/cover\/[0-9a-f]{32}\//.test(art), 'Deezer cover ' + t);
  ok(/^[0-9a-f-]{36}$/.test(mbid), 'MusicBrainz id ' + t);
  const k = (t + '|' + a).toLowerCase(); ok(!seen.has(k), 'duplicate ' + k); seen.add(k);
}
for (let i = 1; i < tm.r.length; i++) ok(tm.r[i - 1][2] <= tm.r[i][2], 'sorted by date at ' + i);
const decades = {}; tm.r.forEach(r => { const dd = r[2].slice(0, 3); decades[dd] = (decades[dd] || 0) + 1; });
ok(Object.keys(decades).length >= 6, 'spread over six decades or more ' + JSON.stringify(decades));
// the pace curve needs same-year pairs late in a run (the fair-tie rule is exercised)
const years = {}; tm.r.forEach(r => { years[r[2].slice(0, 4)] = (years[r[2].slice(0, 4)] || 0) + 1; });
ok(Object.values(years).some(n => n >= 2), 'some years hold two or more records');

/* ---- the tie rule, as timemachine.js states it ---- */
const fits = (l, y, r) => (l == null || l <= y) && (r == null || y <= r);
ok(fits(1977, 1977, 1980) && fits(1975, 1977, 1977) && fits(1977, 1977, 1977), 'same year counts on either side');
ok(!fits(1978, 1977, 1980) && !fits(1970, 1977, 1976), 'out of order is wrong');

/* ---- Chain Reaction graph ---- */
const g = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/chain-graph.json'), 'utf8'));
const N = g.a.length;
ok(N >= 250, 'at least 250 artists (' + N + ')');
const ids = new Set(g.a.map(a => a[1])); ok(ids.size === N, 'Deezer artist ids unique');
const names = new Set(g.a.map(a => a[0].toLowerCase())); ok(names.size === N, 'artist names unique');
const pairs = new Set();
for (const e of g.e) {
  ok(e[0] !== e[1] && e[0] >= 0 && e[1] >= 0 && e[0] < N && e[1] < N, 'edge endpoints ' + JSON.stringify(e));
  ok(typeof e[2] === 'string' && e[2].length > 0 && Number.isInteger(e[3]) && e[3] > 0, 'edge evidence track ' + JSON.stringify(e));
  ok(!/\bremix\b|\blive\b|karaoke/i.test(e[2]), 'no remix/live evidence ' + e[2]);
  const k = Math.min(e[0], e[1]) + '|' + Math.max(e[0], e[1]); ok(!pairs.has(k), 'duplicate edge ' + k); pairs.add(k);
}

/* ---- the shipped client, in a VM ---- */
const noop = () => {};
const el = { classList: { add: noop, remove: noop, toggle: noop, contains: () => false }, addEventListener: noop };
const win = {
  document: { readyState: 'complete', getElementById: () => null, addEventListener: noop, documentElement: el, querySelector: () => null },
  addEventListener: noop, localStorage: { getItem: () => null, setItem: noop }, performance: { now: () => 0 },
  matchMedia: () => ({ matches: false }), Intl, Date, Math, JSON, Map, Int16Array, Promise, console
};
win.window = win; win.fetch = () => Promise.resolve({ ok: true, json: () => Promise.resolve(g) });
const ctx = vm.createContext(win);
for (const f of ['assets/arcade-kit.js', 'assets/chain.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
const T = win.ChainReaction._test;
await T.load();
const PAR = { easy: 2, medium: 3, hard: 4 };
let made = 0;
for (const level of Object.keys(PAR)) {
  for (let seed = 1; seed <= 300; seed++) {
    const p = T.puzzle(level, seed);
    ok(p, level + ' seed ' + seed + ' made a puzzle');
    if (!p) continue;
    made++;
    ok(p.par === PAR[level], 'par ' + level);
    ok(T.dist(p.a, p.b) === p.par, 'shortest distance equals par ' + p.a + ' → ' + p.b);
    ok(p.sol.length === p.par + 1 && p.sol[0] === p.a && p.sol[p.sol.length - 1] === p.b, 'solution runs start to target');
    for (let i = 1; i < p.sol.length; i++) ok(T.edge(p.sol[i - 1], p.sol[i]), 'every solution link is a credited collaboration: ' + p.sol[i - 1] + ' / ' + p.sol[i]);
  }
}
console.log('puzzles verified:', made);

console.log(fails ? fails + ' failure(s)' : 'arcade selfcheck ok: ' + tm.r.length + ' records, ' + N + ' artists, ' + g.e.length + ' collaborations');
process.exit(fails ? 1 : 0);
