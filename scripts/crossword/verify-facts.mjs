// Confirms every song and album answer in the clue bank exists under the artist
// its clue names, on Deezer's public catalogue (text search, read only).
// Run: node scripts/crossword/verify-facts.mjs  (about a minute; network)
import { BANK } from './bank.mjs';
const fold = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]/g, '');
const pause = ms => new Promise(r => setTimeout(r, ms));
async function dz(path) {
  for (let i = 0; i < 4; i++) {
    const r = await fetch('https://api.deezer.com' + path); const j = await r.json();
    if (j && j.error) { await pause(3000); continue; }
    return j;
  }
  return {};
}
const bad = [];
let n = 0;
for (const [text, clue, kind, artist] of BANK) {
  if (kind !== 's' && kind !== 'a') continue;
  n++;
  // Ed Sheeran's albums are titled with the symbol itself.
  const ALIAS = { Divide: '\u00f7', Multiply: 'x', Subtract: '-', Plus: '+' };
  const q = encodeURIComponent(artist + ' ' + text);
  const j = await dz('/search/' + (kind === 's' ? 'track' : 'album') + '?limit=25&q=' + q);
  const want = fold(text), wa = fold(artist), alt = ALIAS[text] || null;
  const ok = (j.data || []).some(x => {
    const t = fold((x.title_short || x.title || '').replace(/\s*[([].*$/, '').replace(/\s+-\s+.*$/, ''));
    const a = fold(x.artist && x.artist.name);
    const raw = String(x.title || '').trim().split(/\s/)[0];
    return (t === want || t.startsWith(want) || (alt && raw === alt)) && (a === wa || a.includes(wa) || wa.includes(a));
  });
  if (!ok) bad.push(kind + ' ' + text + ' / ' + artist + ' -> ' + (j.data || []).slice(0, 3).map(x => x.title + ' by ' + (x.artist && x.artist.name)).join(' | '));
  await pause(450);
}
console.log('checked ' + n + ', not found ' + bad.length);
bad.forEach(b => console.log('  ' + b));
process.exit(bad.length ? 1 : 0);
