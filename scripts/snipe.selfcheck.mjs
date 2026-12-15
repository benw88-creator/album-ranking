// Search Snipe daily scoring (assets/snipe-score.js) and the server deal's seeding
// (api/_snipe.js). Run: node scripts/snipe.selfcheck.mjs
import '../assets/snipe-score.js';
import { seededOrder, londonDay, dayOk } from '../api/_snipe.js';
const S = globalThis.SnipeScore;
let bad = 0;
const ok = (c, m) => { if (!c) { bad++; console.log('FAIL ' + m); } };

ok(S.points(1000, 1000) === 100, 'spot on is 100');
ok(S.points(2000, 1000) === 70 && S.points(500, 1000) === 70, 'double and half both 70 (symmetric on the log scale)');
ok(S.points(10000, 1000) === 0 && S.points(100, 1000) === 0, 'ten times out is 0');
ok(S.points(1e9, 1000) === 0, 'never negative');
ok(S.points(1250, 1000) >= 90, 'within 25% is 90+');
ok(S.points(0, 1000) === 0 && S.points(-5, 1000) === 0 && S.points(NaN, 1000) === 0, 'no guess scores 0');
ok(S.points(1000, 0) === 0, 'no real figure scores 0');
ok(S.points(1100, 1000) === S.points(1100, 1000), 'deterministic');
ok(S.total([1000, 2000, 0, 100, 1000], [1000, 1000, 1000, 1000, 1000]) === 270, 'total adds the five');
ok(S.OUT_OF === 500, 'out of 500');
for (let v = 120; v < 2e7; v *= 3.7) {
  let last = 101;
  for (let g = v; g < v * 12; g *= 1.3) { const p = S.points(g, v); ok(p <= last, 'monotonic away from the real figure ' + v); last = p; }
}

// The deal: one order per day, the same on every call, different between days.
const a = seededOrder(173, '2026-12-13'), b = seededOrder(173, '2026-12-13'), c = seededOrder(173, '2026-12-14');
ok(a.join() === b.join(), 'same day, same order');
ok(a.join() !== c.join(), 'next day, new order');
ok(new Set(a).size === 173 && Math.min(...a) === 0 && Math.max(...a) === 172, 'a permutation');
ok(/^\d{4}-\d{2}-\d{2}$/.test(londonDay(new Date('2026-06-30T23:30:00Z'))) && londonDay(new Date('2026-06-30T23:30:00Z')) === '2026-07-01', 'London day in BST');
ok(londonDay(new Date('2026-12-31T23:30:00Z')) === '2026-12-31', 'London day in GMT');
const now = new Date('2026-12-13T12:00:00Z');
ok(dayOk('2026-12-13', now) && dayOk('2026-12-12', now) && dayOk('2026-12-14', now), 'today and either neighbour accepted');
ok(!dayOk('2026-12-10', now) && !dayOk('2027-01-01', now) && !dayOk('nope', now), 'other days refused');

if (bad) { console.log(bad + ' snipe check(s) failed'); process.exit(1); }
console.log('snipe selfcheck ok');

// Vercel compiles api/*.js to CommonJS: import.meta there is a SyntaxError that takes the whole route down.
import { readdirSync, readFileSync as rf } from 'node:fs';
const apiDir = new URL('../api/', import.meta.url);
for (const f of readdirSync(apiDir).filter(f => f.endsWith('.js'))) {
  if (/\bimport\.meta\b/.test(rf(new URL(f, apiDir), 'utf8').replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, ''))) { console.error('api/' + f + ' uses import.meta (breaks on Vercel)'); process.exit(1); }
}
console.log('snipe selfcheck: no import.meta in api/');
