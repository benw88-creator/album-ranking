// Music Crossword structure: letters, enumeration, numbering and validation.
// Shared by build.mjs (generator) and ../crossword.selfcheck.mjs.
export const letters = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z]/g, '');
// UK enumeration: "Penny Lane" (5,4), "Anti-Hero" (4-4), "AC/DC" (2/2).
export function enumeration(s) {
  const t = String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/['’.!]/g, '');
  let out = '', n = 0;
  for (const ch of t) {
    if (/[A-Za-z0-9]/.test(ch)) n++;
    else if (/[\s\-/]/.test(ch) && n) { out += n + (ch === '-' ? '-' : ch === '/' ? '/' : ','); n = 0; }
  }
  return '(' + out + n + ')';
}
// Entries -> { grid: rows of letters/'' , numbered entries }. Numbering is the
// standard one: a cell that starts an across or a down run gets the next number,
// reading row by row.
export function layout(p) {
  const g = Array.from({ length: p.h }, () => Array(p.w).fill(''));
  for (const e of p.e) for (let i = 0; i < e.a.length; i++) {
    const r = e.r + (e.d === 'd' ? i : 0), c = e.c + (e.d === 'a' ? i : 0);
    g[r][c] = e.a[i];
  }
  const nums = {}; let n = 0;
  for (let r = 0; r < p.h; r++) for (let c = 0; c < p.w; c++) {
    if (!g[r][c]) continue;
    const a = (c === 0 || !g[r][c - 1]) && c + 1 < p.w && g[r][c + 1];
    const d = (r === 0 || !g[r - 1][c]) && r + 1 < p.h && g[r + 1][c];
    if (a || d) nums[r + ',' + c] = ++n;
  }
  return { g, nums };
}
export function validate(p) {
  const errs = [];
  if (!(p.w >= 3 && p.w <= 9 && p.h >= 3 && p.h <= 9)) errs.push('size ' + p.w + 'x' + p.h);
  const seen = new Set();
  for (const e of p.e) {
    if (!/^[A-Z]{3,9}$/.test(e.a)) errs.push('answer ' + e.a);
    if (seen.has(e.a)) errs.push('repeat ' + e.a); seen.add(e.a);
    if (!e.clue || e.clue.length < 4) errs.push('clue ' + e.a);
    if (letters(e.text || e.a) !== e.a) errs.push('text ' + e.a);
    const endR = e.r + (e.d === 'd' ? e.a.length - 1 : 0), endC = e.c + (e.d === 'a' ? e.a.length - 1 : 0);
    if (e.r < 0 || e.c < 0 || endR >= p.h || endC >= p.w) errs.push('bounds ' + e.a);
  }
  if (errs.length) return errs;
  // Crossing letters agree.
  const cell = {};
  for (const e of p.e) for (let i = 0; i < e.a.length; i++) {
    const k = (e.r + (e.d === 'd' ? i : 0)) + ',' + (e.c + (e.d === 'a' ? i : 0));
    if (cell[k] && cell[k].ch !== e.a[i]) errs.push('clash at ' + k + ' ' + e.a);
    (cell[k] = cell[k] || { ch: e.a[i], by: [] }).by.push(e);
  }
  // Every run of 2+ letters in the grid, across and down, is exactly one entry.
  const { g } = layout(p);
  const want = new Set(p.e.map(e => e.d + e.r + ',' + e.c + ':' + e.a));
  const runs = new Set();
  for (let r = 0; r < p.h; r++) for (let c = 0; c < p.w; c++) {
    if (!g[r][c]) continue;
    if ((c === 0 || !g[r][c - 1])) { let s = ''; for (let k = c; k < p.w && g[r][k]; k++) s += g[r][k]; if (s.length > 1) runs.add('a' + r + ',' + c + ':' + s); }
    if ((r === 0 || !g[r - 1][c])) { let s = ''; for (let k = r; k < p.h && g[k][c]; k++) s += g[k][c]; if (s.length > 1) runs.add('d' + r + ',' + c + ':' + s); }
  }
  for (const x of runs) if (!want.has(x)) errs.push('stray run ' + x);
  for (const x of want) if (!runs.has(x)) errs.push('entry not a run ' + x);
  // Every entry crosses another; the whole grid is one piece.
  for (const e of p.e) {
    let x = 0; for (let i = 0; i < e.a.length; i++) { const k = (e.r + (e.d === 'd' ? i : 0)) + ',' + (e.c + (e.d === 'a' ? i : 0)); if (cell[k].by.length > 1) x++; }
    if (!x) errs.push('uncrossed ' + e.a);
  }
  const adj = new Map(p.e.map(e => [e, new Set()]));
  Object.values(cell).forEach(v => { if (v.by.length > 1) { adj.get(v.by[0]).add(v.by[1]); adj.get(v.by[1]).add(v.by[0]); } });
  const stack = [p.e[0]], got = new Set([p.e[0]]);
  while (stack.length) for (const n of adj.get(stack.pop())) if (!got.has(n)) { got.add(n); stack.push(n); }
  if (got.size !== p.e.length) errs.push('not connected');
  // No clue gives away an answer in the same grid (its own or another's), as a whole word.
  const words = c => ' ' + String(c).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ') + ' ';
  for (const e of p.e) for (const o of p.e) {
    const w = words(e.clue);
    if (w.includes(' ' + o.a + ' ') || (o.text && w.includes(words(o.text)))) errs.push('clue for ' + e.a + ' names ' + o.a);
  }
  // No empty row or column inside the box.
  for (let r = 0; r < p.h; r++) if (!g[r].some(Boolean)) errs.push('empty row ' + r);
  for (let c = 0; c < p.w; c++) if (!g.some(row => row[c])) errs.push('empty col ' + c);
  return errs;
}
