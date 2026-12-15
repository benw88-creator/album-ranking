// Music Crossword: every shipped puzzle is structurally valid and solvable
// (assets/crossword-puzzles.json, built by scripts/crossword/build.mjs).
import fs from 'node:fs';
import { validate, letters, enumeration } from './crossword/grid.mjs';
import { BANK } from './crossword/bank.mjs';
const f = JSON.parse(fs.readFileSync(new URL('../assets/crossword-puzzles.json', import.meta.url)));
const clueOk = new Set(BANK.map(b => letters(b[0]) + '|' + b[1]));
let bad = 0;
const fail = m => { bad++; console.log('FAIL ' + m); };
if (!/^\d{4}-\d{2}-\d{2}$/.test(f.start)) fail('start date');
if (!Array.isArray(f.puzzles) || f.puzzles.length < 60) fail('fewer than 60 puzzles');
f.puzzles.forEach((p, i) => {
  if (p.n !== i + 1) fail('number ' + i);
  validate(p).forEach(e => fail('No. ' + p.n + ': ' + e));
  if (p.e.length < 9) fail('No. ' + p.n + ': only ' + p.e.length + ' entries');
  p.e.forEach(e => {
    if (!clueOk.has(e.a + '|' + e.clue)) fail('No. ' + p.n + ': clue not from the bank for ' + e.a);
    if (e.en !== enumeration(e.text)) fail('No. ' + p.n + ': enumeration ' + e.a);
  });
  // Solvable without guessing: every square is in at least one clued entry
  // (validate proves every run is an entry), and every entry has a clue.
});
// No answer two days running.
for (let i = 1; i < f.puzzles.length; i++) {
  const prev = new Set(f.puzzles[i - 1].e.map(e => e.a));
  f.puzzles[i].e.forEach(e => { if (prev.has(e.a)) fail('No. ' + (i + 1) + ' repeats ' + e.a + ' from the day before'); });
}
if (bad) { console.log(bad + ' crossword problems'); process.exit(1); }
console.log('crossword selfcheck ok (' + f.puzzles.length + ' puzzles from ' + f.start + ')');
