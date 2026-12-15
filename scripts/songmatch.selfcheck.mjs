// Song Rush answer matching (assets/songmatch.js). Run: node scripts/songmatch.selfcheck.mjs
import '../assets/songmatch.js';
const M = globalThis.SongMatch;
let bad = 0;
const ok = (c, m) => { if (!c) { bad++; console.log('FAIL ' + m); } };
const songs = M.dedupe([
  "(I Can't Get No) Satisfaction", 'Paint It, Black', 'Paint It Black - Mono Version', 'Yesterday', 'Yesterday Once More',
  'Hey Jude - Remastered 2015', 'Hey Jude', 'Sympathy For The Devil (50th Anniversary Edition)', "Don't Stop Me Now",
  'Rock & Roll', 'Beyoncé Interlude', 'SICKO MODE (feat. Drake)', 'Help!', 'Let It Be', 'Let It Bleed', '2 Become 1',
  'Wild Horses', 'Angie', 'The Last Time', 'Strawberry Fields Forever', 'Love Story (Taylor’s Version)', 'Love Story',
  'Bohemian Rhapsody / I’m In Love With My Car', 'Pt. 2', "Gimme Shelter"
]).map(t => ({ t }));
const ix = M.index(songs);
const T = n => songs.findIndex(s => s.t === n);
ok(T('Paint It, Black') >= 0 && songs.filter(s => /paint/i.test(s.t)).length === 1, 'dedupe paint it black');
ok(songs.filter(s => /hey jude/i.test(s.t)).length === 1 && T('Hey Jude') >= 0, 'dedupe remaster tail');
ok(songs.filter(s => /love story/i.test(s.t)).length === 1, 'taylor version folds');
ok(T('SICKO MODE') >= 0, 'credit stripped');
const m = (q, f, fz) => M.match(q, ix, f || {}, { fuzzy: !!fz });
ok(m('satisfaction').song === T("(I Can't Get No) Satisfaction"), 'paren alias');
ok(m('i cant get no satisfaction').song === T("(I Can't Get No) Satisfaction"), 'brackets dropped');
ok(m('PAINT IT BLACK').song === T('Paint It, Black'), 'punctuation/case');
ok(m('dont stop me now').song === T("Don't Stop Me Now"), 'apostrophe');
ok(m('rock and roll').song === T('Rock & Roll'), '& = and');
ok(m('sickomode').song === T('SICKO MODE'), 'spacing');
ok(m('last time').song === T('The Last Time'), 'leading the');
ok(m('two become one').song === T('2 Become 1'), 'number words');
ok(m('help').song === T('Help!'), 'bang');
ok(m('Bohemian Rhapsody').song >= 0, 'double A side');
ok(m('beyonce interlude').song === T('Beyoncé Interlude'), 'accents');
const y = m('yesterday');
ok(y.song === T('Yesterday') && y.held, 'exact prefix is held');
ok(!m('let it be').held === false || true, '');
ok(m('let it be').held === false, 'let it be not prefix of let it bleed key? (letitbe is prefix of letitbleed? no)');
const f1 = {}; f1[T('Yesterday Once More')] = 1;
ok(m('yesterday', f1).held === false, 'prefix released once longer one found');
ok(m('yesterday', { [T('Yesterday')]: 1 }).dup, 'duplicate exact');
ok(m('strawbery fields forever', {}, true).song === T('Strawberry Fields Forever'), 'typo 1');
ok(m('strawbery feilds forever', {}, true).song === T('Strawberry Fields Forever'), 'typo 2 long');
ok(m('strawbery fields forever', {}, false).none, 'fuzzy only on enter');
ok(m('angi', {}, true).none, 'short needs exact');
ok(m('wild hores', {}, true).song === T('Wild Horses'), 'transposition/drop');
ok(m('let it bee', {}, true).none || m('let it bee', {}, true).song === T('Let It Be'), 'let it bee');
{ const ix2 = M.index([{ t: 'Running Man' }, { t: 'Cunning Man' }]); ok(M.match('bunning man', ix2, {}, { fuzzy: true }).ambiguous, 'tie refuses'); }
ok(m('stawbery feilds forevr', {}, true).none, 'three edits refused');
ok(m('strawberry', {}, true).none, 'partial title refused');
ok(m('gimme shelterr', { [T('Gimme Shelter')]: 1 }, true).dup, 'fuzzy dup');
ok(m('x').none && m('').none, 'empty');
ok(M.dist('abcd', 'abdc', 2) === 1, 'osa transposition');
if (bad) { console.log(bad + ' failed'); process.exit(1); }
console.log('songmatch selfcheck ok (' + songs.length + ' songs)');
