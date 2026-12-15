// Builds assets/crossword-puzzles.json: one free-form, fully interlocking music
// crossword per day from the clue bank. Deterministic (seeded); re-running gives
// the same file. Run: node scripts/crossword/build.mjs
import { BANK } from './bank.mjs';
import { letters, enumeration, validate } from './grid.mjs';
import fs from 'node:fs';
const DAYS = 120, SIZE = 9, START = '2026-12-01', RECENT = 12, MIN_WORDS = 9, TARGET = 12;
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
// One entry per answer; several clues for one answer are alternatives.
const byAnswer = new Map();
for (const [text, clue, kind, artist] of BANK) {
  const a = letters(text);
  if (a.length < 3 || a.length > SIZE) continue;
  if (!byAnswer.has(a)) byAnswer.set(a, { a, text, kind, clues: [] });
  byAnswer.get(a).clues.push(clue);
}
const WORDS = [...byAnswer.values()];

function attempt(pool, R) {
  const N = 15, grid = Array.from({ length: N }, () => Array(N).fill(null)); // canvas; box must stay <= SIZE
  const placed = [];
  let box = { r0: N, r1: -1, c0: N, c1: -1 };
  const at = (r, c) => (r >= 0 && c >= 0 && r < N && c < N) ? grid[r][c] : null;
  function fits(w, r, c, d) {
    const dr = d === 'd' ? 1 : 0, dc = d === 'a' ? 1 : 0, L = w.a.length;
    const nb = { r0: Math.min(box.r0, r), r1: Math.max(box.r1, r + dr * (L - 1)), c0: Math.min(box.c0, c), c1: Math.max(box.c1, c + dc * (L - 1)) };
    if (r < 0 || c < 0 || r + dr * (L - 1) >= N || c + dc * (L - 1) >= N) return -1;
    if (nb.r1 - nb.r0 + 1 > SIZE || nb.c1 - nb.c0 + 1 > SIZE) return -1;
    if (at(r - dr, c - dc) || at(r + dr * L, c + dc * L)) return -1;
    let cross = 0;
    for (let i = 0; i < L; i++) {
      const rr = r + dr * i, cc = c + dc * i, x = at(rr, cc);
      if (x) { if (x.ch !== w.a[i] || x[d]) return -1; cross++; continue; }
      // a new letter may not touch anything side-on
      if (at(rr + dc, cc + dr) || at(rr - dc, cc - dr)) return -1;
    }
    return cross;
  }
  function put(w, r, c, d) {
    const dr = d === 'd' ? 1 : 0, dc = d === 'a' ? 1 : 0;
    for (let i = 0; i < w.a.length; i++) { const rr = r + dr * i, cc = c + dc * i; grid[rr][cc] = grid[rr][cc] || { ch: w.a[i] }; grid[rr][cc][d] = 1; }
    box = { r0: Math.min(box.r0, r), r1: Math.max(box.r1, r + dr * (w.a.length - 1)), c0: Math.min(box.c0, c), c1: Math.max(box.c1, c + dc * (w.a.length - 1)) };
    placed.push({ w, r, c, d });
  }
  const first = pool.filter(w => w.a.length >= 6 && w.a.length <= SIZE)[Math.floor(R() * 20)];
  if (!first) return null;
  put(first, 7, 7 - Math.floor(first.a.length / 2), 'a');
  const used = new Set([first.a]);
  while (placed.length < TARGET) {
    let best = null, bs = -1;
    for (const w of pool) {
      if (used.has(w.a)) continue;
      for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
        const x = grid[r][c]; if (!x) continue;
        for (const d of ['a', 'd']) {
          if (x[d]) continue;
          for (let i = 0; i < w.a.length; i++) {
            if (w.a[i] !== x.ch) continue;
            const sr = d === 'd' ? r - i : r, sc = d === 'a' ? c - i : c;
            const k = fits(w, sr, sc, d);
            if (k < 1) continue;
            const score = k * 10 + w.a.length * 0.6 + R() * 6;
            if (score > bs) { bs = score; best = [w, sr, sc, d]; }
          }
        }
      }
    }
    if (!best) break;
    put(...best); used.add(best[0].a);
  }
  return { placed, box };
}

function puzzleFor(day, recent) {
  const R = rng(0x5EED + day * 7919);
  let bestP = null, bestScore = -1;
  for (let t = 0; t < 60; t++) {
    const pool = WORDS.filter(w => !recent.has(w.a)).map(w => [R(), w]).sort((x, y) => x[0] - y[0]).map(x => x[1]).slice(0, 140);
    const res = attempt(pool, R);
    if (!res || res.placed.length < MIN_WORDS) continue;
    if (validate(shape(res, day)).length) continue;
    const kinds = new Set(res.placed.map(p => p.w.kind));
    const cells = new Set(); let letterCount = 0;
    res.placed.forEach(p => { for (let i = 0; i < p.w.a.length; i++) { cells.add((p.r + (p.d === 'd' ? i : 0)) + ',' + (p.c + (p.d === 'a' ? i : 0))); letterCount++; } });
    const crossings = letterCount - cells.size;
    const score = res.placed.length * 10 + crossings * 6 + kinds.size * 8 + cells.size;
    if (score > bestScore) { bestScore = score; bestP = res; }
  }
  if (!bestP) throw new Error('no grid for day ' + day);
  const p = shape(bestP, day);
  // Reading order: across then down, each top-left first.
  p.e.sort((x, y) => (x.d === y.d ? 0 : x.d === 'a' ? -1 : 1) || x.r - y.r || x.c - y.c);
  const errs = validate(p);
  if (errs.length) throw new Error('day ' + day + ': ' + errs.join('; '));
  return p;
}
function shape({ placed, box }, day) {
  return {
    n: day + 1, w: box.c1 - box.c0 + 1, h: box.r1 - box.r0 + 1,
    e: placed.map(({ w, r, c, d }) => ({ a: w.a, text: w.text, d, r: r - box.r0, c: c - box.c0, en: enumeration(w.text), clue: w.clues[day % w.clues.length], k: w.kind }))
  };
}

const out = [], hist = [];
for (let d = 0; d < DAYS; d++) {
  const recent = new Set(hist.slice(-RECENT).flat());
  const p = puzzleFor(d, recent);
  out.push(p); hist.push(p.e.map(e => e.a));
}
const file = { v: 1, start: START, puzzles: out };
fs.writeFileSync(new URL('../../assets/crossword-puzzles.json', import.meta.url), JSON.stringify(file));
const words = out.map(p => p.e.length), uses = {};
out.forEach(p => p.e.forEach(e => { uses[e.a] = (uses[e.a] || 0) + 1; }));
console.log(DAYS + ' puzzles; words ' + Math.min(...words) + '-' + Math.max(...words) + ', mean ' + (words.reduce((a, b) => a + b) / DAYS).toFixed(1) +
  '; sizes ' + [...new Set(out.map(p => p.w + 'x' + p.h))].join(' ') + '; distinct answers ' + Object.keys(uses).length + '; max reuse ' + Math.max(...Object.values(uses)));
