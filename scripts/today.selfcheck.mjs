// The Today question library (index.html, Lore module) held to its rules.
// node scripts/today.selfcheck.mjs
import fs from 'node:fs';
import assert from 'node:assert/strict';

const src = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const anchor = src.indexOf('// ---- stance: a verdict, usually with someone watching');
const start = src.lastIndexOf('var QUESTIONS = [', anchor);
const end = src.indexOf('\n  ];', anchor);
assert.ok(anchor > 0 && start > 0 && end > 0, 'QUESTIONS block not found');
const QUESTIONS = Function('return ' + src.slice(start + 'var QUESTIONS = '.length, end + 4))();

const fxStart = src.indexOf('var OPT_FX = {', end);
const OPT_FX = Function('return ' + src.slice(fxStart + 'var OPT_FX = '.length, src.indexOf('};', fxStart) + 1))();

const BANNED = /\b(aux|vibes?|banger|w\b|chatting|elite|slaps|lowkey|literally|honestly|be honest)\b/i;
const ids = new Set();
const allOpts = new Set();
for (const q of QUESTIONS) {
  assert.ok(!ids.has(q.id), 'duplicate id ' + q.id); ids.add(q.id);
  assert.ok(['stance', 'habit', 'origin', 'attachment', 'structure'].includes(q.tone), q.id + ' tone');
  assert.ok(q.kinds.length && q.kinds.every(k => k === 'album' || k === 'song'), q.id + ' kinds');
  assert.ok(q.text.length <= 64, q.id + ' text too long (' + q.text.length + ')');
  assert.ok(!BANNED.test(q.text), q.id + ' text uses a banned word');
  assert.ok(q.opts.length >= 3 && q.opts.length <= 5, q.id + ' needs 3-5 options');
  const lower = q.opts.map(o => o.toLowerCase());
  assert.equal(new Set(lower).size, lower.length, q.id + ' repeats an option');
  for (const o of q.opts) {
    assert.ok(o.length <= 28, q.id + ': option too long: ' + o);
    assert.ok(!BANNED.test(o), q.id + ': option uses a banned word: ' + o);
    assert.ok(!/[\u{1F300}-\u{1FAFF}]/u.test(o), q.id + ': emoji in an option');
    allOpts.add(o.toLowerCase());
  }
}
for (const k of Object.keys(OPT_FX)) assert.ok(allOpts.has(k), 'OPT_FX key matches no option: ' + k);
// Every finder asks for tones by kind; each tone must have questions for both kinds
// except structure (albums lean on it) and origin (shared).
for (const kind of ['album', 'song']) {
  for (const tone of ['stance', 'habit', 'origin', 'attachment', 'structure']) {
    assert.ok(QUESTIONS.some(q => q.tone === tone && q.kinds.includes(kind)), 'no ' + tone + ' question for ' + kind);
  }
}
console.log('today.selfcheck: ' + QUESTIONS.length + ' questions ok');
