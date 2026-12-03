/* RocketRun rules — one file for the game (browser module) and /api/rocketrun.
 *
 * Every prompt is a list of conditions over MusicBrainz facts (CC0 core data):
 * release-group title, primary/secondary type, first-release-date and the
 * credited artists' type and country; for artist prompts the artist's name,
 * "Artist name" aliases, type, country and begin date. Nothing subjective
 * (cover colours, genres, "best") is ever asked, because nothing here could
 * check it.
 *
 * evaluate() answers true / false / null. null means MusicBrainz does not say
 * (no release date, no country) and is never scored as wrong.
 *
 * The server evaluates with fresh lookups and is the only judge; the browser
 * runs the same function on search results to say "doesn't fit" instantly.
 * Rarity, grades and distance are decided in SQL (rr_submit), not here.
 */

export const EPOCH = Date.UTC(2020, 0, 1);
// Same numbering as Boards.day() and game_bests.day, but on the UTC calendar:
// the server owns the day, so everybody in every zone plays the same five.
export function dayNumber(ms = Date.now()) { return Math.floor((ms - EPOCH) / 86400000); }
export function dayLabel(day) {
  // Before the server has said which day it is, today (UTC): never "Invalid Date".
  if (!Number.isFinite(day)) day = dayNumber();
  return new Date(EPOCH + day * 86400000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

export function fold(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[‘’ʼ`]/g, "'").replace(/ø/g, 'o').replace(/æ/g, 'ae').replace(/ß/g, 'ss');
}
export function squash(s) { return fold(s).replace(/&/g, 'and').replace(/[^a-z0-9]/g, ''); }
// Words as a person would count them: "OK Computer" 2, "22, A Million" 3, "÷" 0.
export function words(s) { return fold(s).replace(/['.]/g, '').split(/[^a-z0-9]+/).filter(Boolean); }
const ARTICLE = /^(the|a|an)\s+/;
// "The Wall" starts with W; said so in every starts-with prompt.
export function firstLetter(s) {
  const t = fold(s).trim().replace(ARTICLE, '').replace(/^[^a-z0-9]+/, '');
  return t.charAt(0).toUpperCase();
}

const NUMBER_WORDS = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty thirty forty fifty sixty seventy eighty ninety hundred thousand million'.split(' ');
export const COLOURS = ['red', 'orange', 'yellow', 'green', 'blue', 'purple', 'violet', 'indigo', 'pink', 'black', 'white', 'grey', 'gray', 'brown', 'gold', 'silver', 'scarlet', 'crimson'];
export function hasNumber(t) { return /\d/.test(t) || words(t).some((w) => NUMBER_WORDS.includes(w)); }
export function hasColour(t) { return words(t).some((w) => COLOURS.includes(w)); }

// Compilations are not albums for this game; live, soundtrack, remix and
// mixtape albums are. Every album prompt's hint says so.
const NOT_ALBUM = ['Compilation', 'DJ-mix', 'Interview', 'Audiobook', 'Audio drama', 'Spokenword', 'Field recording', 'Demo'];
export function isAlbum(f) { return f && f.type === 'Album' && !(f.secondary || []).some((s) => NOT_ALBUM.includes(s)); }

export const COUNTRIES = {
  GB: 'the UK', US: 'the US', CA: 'Canada', AU: 'Australia', IE: 'Ireland', FR: 'France', DE: 'Germany',
  SE: 'Sweden', JP: 'Japan', JM: 'Jamaica', IS: 'Iceland', NG: 'Nigeria', NZ: 'New Zealand', NO: 'Norway',
  KR: 'South Korea', BR: 'Brazil', IT: 'Italy', NL: 'the Netherlands', ZA: 'South Africa', MX: 'Mexico'
};

/* ---- facts ---------------------------------------------------------------- */

function year(d) { const m = /^(\d{4})/.exec(d || ''); return m ? +m[1] : null; }
function artistBits(a) {
  return { id: a.id, name: a.name, type: a.type || null, country: a.country || null };
}
// A release-group from search or lookup (inc=artist-credits+ratings).
export function albumFacts(rg) {
  const ac = rg['artist-credit'] || [];
  return {
    kind: 'album', id: rg.id, title: rg.title,
    type: rg['primary-type'] || null, secondary: rg['secondary-types'] || [],
    year: year(rg['first-release-date']),
    credit: ac.map((c) => (c.name || (c.artist && c.artist.name) || '') + (c.joinphrase || '')).join('').trim(),
    artists: ac.filter((c) => c.artist).map((c) => artistBits(c.artist)),
    votes: rg.rating && rg.rating['votes-count'] != null ? rg.rating['votes-count'] : null,
    releases: rg.count != null ? rg.count : null
  };
}
function countryOf(a) {
  if (a.country) return a.country;
  const ar = a.area || {};
  if ((ar['iso-3166-1-codes'] || [])[0]) return ar['iso-3166-1-codes'][0];
  const sub = (ar['iso-3166-2-codes'] || [])[0];
  return sub ? sub.slice(0, 2) : null;
}
// An artist from search or lookup (inc=aliases+ratings).
export function artistFacts(a) {
  const ls = a['life-span'] || {};
  return {
    kind: 'artist', id: a.id, name: a.name, type: a.type || null, country: countryOf(a),
    begin: year(ls.begin), disambiguation: a.disambiguation || '',
    aliases: (a.aliases || []).filter((x) => x.type === 'Artist name' || x.primary).map((x) => x.name).slice(0, 12),
    votes: a.rating && a.rating['votes-count'] != null ? a.rating['votes-count'] : null
  };
}

/* ---- conditions ------------------------------------------------------------ */

const DECADE = (d) => `the ${d}s`;
function names(f) { return [f.name, ...(f.aliases || [])]; }
// A credited artist settles it if ANY credited artist meets it (a duet with a
// British singer is "by an artist from the UK"). Unknown only if nobody is known.
function anyArtist(f, test) {
  const as = f.artists || [];
  let unknown = false;
  for (const a of as) { const r = test(a); if (r === true) return true; if (r == null) unknown = true; }
  return unknown || !as.length ? null : false;
}

const OPS = {
  album: { test: (f) => isAlbum(f), why: () => 'isn’t an album (compilations and singles don’t count)' },
  year: { test: (f, [y]) => (f.year == null ? null : f.year === y), why: (f) => `came out in ${f.year}` },
  between: { test: (f, [a, b]) => (f.year == null ? null : f.year >= a && f.year <= b), why: (f) => `came out in ${f.year}` },
  before: { test: (f, [y]) => (f.year == null ? null : f.year < y), why: (f) => `came out in ${f.year}` },
  after: { test: (f, [y]) => (f.year == null ? null : f.year > y), why: (f) => `came out in ${f.year}` },
  starts: { test: (f, [l]) => firstLetter(f.kind === 'album' ? f.title : f.name) === l || (f.kind === 'artist' && (f.aliases || []).some((n) => firstLetter(n) === l)), why: (f) => `starts with ${firstLetter(f.kind === 'album' ? f.title : f.name) || 'a symbol'}` },
  words: { test: (f, [n]) => (f.kind === 'album' ? words(f.title).length === n : names(f).some((x) => words(x).length === n)), why: (f) => { const n = words(f.kind === 'album' ? f.title : f.name).length; return `has ${n} word${n === 1 ? '' : 's'}`; } },
  number: { test: (f) => (f.kind === 'album' ? hasNumber(f.title) : names(f).some(hasNumber)), why: () => 'has no number in it' },
  colour: { test: (f) => hasColour(f.title), why: () => 'has no colour word in it' },
  selfTitled: { test: (f) => (f.artists || []).some((a) => squash(a.name) === squash(f.title)), why: () => 'isn’t named after its artist' },
  live: { test: (f) => (f.secondary || []).includes('Live'), why: () => 'isn’t a live album' },
  byCountry: { test: (f, [c]) => anyArtist(f, (a) => (a.country ? a.country === c : null)), why: (f) => { const c = (f.artists || []).map((a) => a.country).filter(Boolean)[0]; return c ? `is by an artist from ${COUNTRIES[c] || c}` : 'has no country on MusicBrainz'; } },
  byGroup: { test: (f) => anyArtist(f, (a) => (a.type ? a.type === 'Group' : null)), why: () => 'is by a solo artist' },
  bySolo: { test: (f) => anyArtist(f, (a) => (a.type ? a.type === 'Person' : null)), why: () => 'is by a band' },
  country: { test: (f, [c]) => (f.country ? f.country === c : null), why: (f) => `is from ${COUNTRIES[f.country] || f.country}` },
  group: { test: (f) => (f.type ? f.type === 'Group' : null), why: () => 'isn’t a band' },
  person: { test: (f) => (f.type ? f.type === 'Person' : null), why: () => 'is a band, not a solo artist' },
  formed: { test: (f, [a, b]) => (f.begin == null ? null : f.begin >= a && f.begin <= b), why: (f) => `started in ${f.begin}` }
};
const UNKNOWN = {
  year: 'MusicBrainz has no release date for it', between: 'MusicBrainz has no release date for it',
  before: 'MusicBrainz has no release date for it', after: 'MusicBrainz has no release date for it',
  byCountry: 'MusicBrainz doesn’t say where its artist is from', country: 'MusicBrainz doesn’t say where they’re from',
  byGroup: 'MusicBrainz doesn’t say whether it’s a band', bySolo: 'MusicBrainz doesn’t say whether it’s a band',
  group: 'MusicBrainz doesn’t say whether they’re a band', person: 'MusicBrainz doesn’t say whether they’re a band',
  formed: 'MusicBrainz has no start date for them'
};

// -> { ok: true|false|null, why }  (why is a phrase about the answer)
export function evaluate(q, f) {
  if (!f || f.kind !== q.kind) return { ok: false, why: q.kind === 'album' ? 'isn’t an album' : 'isn’t an artist' };
  const conds = q.kind === 'album' ? [['album'], ...q.conds] : q.conds;
  let unknown = null;
  for (const [op, ...args] of conds) {
    const r = OPS[op].test(f, args);
    if (r === false) return { ok: false, why: OPS[op].why(f, args) };
    if (r == null && !unknown) unknown = UNKNOWN[op] || 'MusicBrainz can’t confirm it';
  }
  return unknown ? { ok: null, why: unknown } : { ok: true, why: '' };
}

/* ---- the daily five ---------------------------------------------------------- */

function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const pick = (r, xs) => xs[Math.floor(r() * xs.length)];
const EASY_L = 'ABCDLMPRST'.split('');
const MID_L = 'BCDFGHLMNPRSTW'.split('');
const BIG_C = ['GB', 'US', 'CA', 'AU', 'SE', 'IE', 'FR', 'DE', 'JP', 'JM'];
const SMALL_C = ['IS', 'NG', 'NZ', 'NO', 'KR', 'BR', 'IT', 'NL', 'ZA', 'MX'];
const ALBUM_HINT = 'Studio, live and soundtrack albums count. Compilations don’t.';
const LETTER_HINT = '“The”, “A” and “An” at the start don’t count.';

// Each template: tier 1 (huge answer pool) to 3 (narrower, still thousands).
const TEMPLATES = [
  { id: 'year', tier: 1, kind: 'album', make: (r) => { const y = 1967 + Math.floor(r() * 57); return { text: `Name an album first released in ${y}.`, hint: ALBUM_HINT, conds: [['year', y]] }; } },
  { id: 'decade', tier: 1, kind: 'album', make: (r) => { const d = pick(r, [1960, 1970, 1980, 1990, 2000, 2010]); return { text: `Name an album from ${DECADE(d)}.`, hint: ALBUM_HINT, conds: [['between', d, d + 9]] }; } },
  { id: 'oneword', tier: 1, kind: 'album', make: () => ({ text: 'Name an album with a one-word title.', hint: 'Numbers count as words. ' + ALBUM_HINT, conds: [['words', 1]] }) },
  { id: 'aletter', tier: 1, kind: 'artist', make: (r) => { const l = pick(r, EASY_L); return { text: `Name an artist whose name starts with ${l}.`, hint: LETTER_HINT + ' Solo artists and bands both count.', conds: [['starts', l]] }; } },
  { id: 'band', tier: 1, kind: 'album', make: () => ({ text: 'Name an album by a band.', hint: 'A group, not a solo artist. ' + ALBUM_HINT, conds: [['byGroup']] }) },
  { id: 'before', tier: 2, kind: 'album', make: (r) => { const y = pick(r, [1975, 1980, 1985]); return { text: `Name an album released before ${y}.`, hint: ALBUM_HINT, conds: [['before', y]] }; } },
  { id: 'tletter', tier: 2, kind: 'album', make: (r) => { const l = pick(r, MID_L); return { text: `Name an album whose title starts with ${l}.`, hint: LETTER_HINT + ' ' + ALBUM_HINT, conds: [['starts', l]] }; } },
  { id: 'colour', tier: 2, kind: 'album', make: () => ({ text: 'Name an album with a colour in its title.', hint: 'The word itself: red, blue, black, white, gold, grey… ' + ALBUM_HINT, conds: [['colour']] }) },
  { id: 'self', tier: 2, kind: 'album', make: () => ({ text: 'Name a self-titled album.', hint: 'The title is the artist’s own name. ' + ALBUM_HINT, conds: [['selfTitled']] }) },
  { id: 'number', tier: 2, kind: 'album', make: () => ({ text: 'Name an album with a number in its title.', hint: 'Digits or words: 21, Seven, A Hundred… ' + ALBUM_HINT, conds: [['number']] }) },
  { id: 'acountry', tier: 2, kind: 'album', make: (r) => { const c = pick(r, BIG_C); return { text: `Name an album by an artist from ${COUNTRIES[c]}.`, hint: 'Where MusicBrainz says the artist is from. ' + ALBUM_HINT, conds: [['byCountry', c]] }; } },
  { id: 'arcountry', tier: 2, kind: 'artist', make: (r) => { const c = pick(r, BIG_C); return { text: `Name an artist from ${COUNTRIES[c]}.`, hint: 'Solo artists and bands both count.', conds: [['country', c]] }; } },
  { id: 'formed', tier: 2, kind: 'artist', make: (r) => { const d = pick(r, [1960, 1970, 1980, 1990, 2000]); return { text: `Name a band that formed in ${DECADE(d)}.`, hint: 'A group, not a solo artist, going by when MusicBrainz says it began.', conds: [['group'], ['formed', d, d + 9]] }; } },
  { id: 'decletter', tier: 3, kind: 'album', make: (r) => { const d = pick(r, [1970, 1980, 1990, 2000, 2010]); const l = pick(r, 'BCDLMPST'.split('')); return { text: `Name an album from ${DECADE(d)} whose title starts with ${l}.`, hint: LETTER_HINT + ' ' + ALBUM_HINT, conds: [['between', d, d + 9], ['starts', l]] }; } },
  { id: 'live', tier: 3, kind: 'album', make: (r) => { const d = pick(r, [1960, 1970, 1980, 1990]); return { text: `Name a live album from ${DECADE(d)}.`, hint: 'Recorded in front of an audience, going by MusicBrainz.', conds: [['live'], ['between', d, d + 9]] }; } },
  { id: 'smallcountry', tier: 3, kind: 'album', make: (r) => { const c = pick(r, SMALL_C); return { text: `Name an album by an artist from ${COUNTRIES[c]}.`, hint: 'Where MusicBrainz says the artist is from. ' + ALBUM_HINT, conds: [['byCountry', c]] }; } },
  { id: 'threewords', tier: 3, kind: 'album', make: (r) => { const d = pick(r, [1970, 1980, 1990, 2000, 2010]); return { text: `Name an album from ${DECADE(d)} with exactly three words in its title.`, hint: ALBUM_HINT, conds: [['between', d, d + 9], ['words', 3]] }; } },
  { id: 'soloafter', tier: 3, kind: 'album', make: (r) => { const y = pick(r, [1995, 2005, 2015]); return { text: `Name an album by a solo artist released after ${y}.`, hint: 'One person, not a band. ' + ALBUM_HINT, conds: [['bySolo'], ['after', y]] }; } },
  { id: 'colourold', tier: 3, kind: 'album', make: () => ({ text: 'Name an album released before 1990 with a colour in its title.', hint: 'The word itself: red, blue, black, white, gold, grey…', conds: [['before', 1990], ['colour']] }) },
  { id: 'countryletter', tier: 3, kind: 'artist', make: (r) => { const c = pick(r, ['GB', 'US']); const l = pick(r, MID_L); return { text: `Name an artist from ${COUNTRIES[c]} whose name starts with ${l}.`, hint: LETTER_HINT, conds: [['country', c], ['starts', l]] }; } }
];

// v1 generator: kept for days before ANCHOR, which are already frozen in rr_days.
function legacyQuestionsFor(day) {
  const r = rng(day * 2654435761 + 7);
  const tiers = [1, 1, 2, 2, 3];
  for (let attempt = 0; attempt < 50; attempt++) {
    const used = new Set();
    const out = tiers.map((t) => {
      const pool = TEMPLATES.filter((x) => x.tier === t && !used.has(x.id));
      const tpl = pick(r, pool); used.add(tpl.id);
      return { tpl: tpl.id, tier: t, kind: tpl.kind, ...tpl.make(r) };
    });
    const artists = out.filter((q) => q.kind === 'artist').length;
    const both = (a, b) => used.has(a) && used.has(b);
    if (artists >= 1 && artists <= 2 && !both('year', 'decade') && !both('colour', 'colourold')) return out;
  }
  throw new Error('questionsFor: no valid set');
}

/* ---- the answer box ---------------------------------------------------------- */
// 30 seconds a question. MIRRORS rr_limit_ms() in *_rocketrun_timer.sql; the
// server owns the clock, this only draws it.
export const TIME_LIMIT_MS = 30000;

function lev(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 3;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}
export const labelOf = (f) => (f.kind === 'album' ? f.title : f.name);
/* Ranks MusicBrainz results against what was typed. `facts` arrive best-first
 * (MusicBrainz score, then how many editions a record has).
 *   list  what to show: exact matches first, never more than five
 *   pick  the one exact match that clearly is the answer, or null
 *         (several records with one title and no clear favourite: null)
 *   fix   a near-spelling worth offering as "did you mean", or null
 * Nothing here submits: the caller only ever SELECTS, visibly. */
export function rankAnswers(text, facts) {
  const t = squash(text);
  if (!t) return { list: [], pick: null, fix: null };
  const keys = (f) => {
    const own = squash(labelOf(f)), out = [own];
    if (f.kind === 'album' && f.credit) { const c = squash(f.credit); out.push(c + own, own + c); }
    if (f.kind === 'artist') (f.aliases || []).forEach((a) => out.push(squash(a)));
    return out;
  };
  const scored = facts.map((f, i) => {
    const k = keys(f), own = k[0];
    let tier = 4;
    if (k.includes(t)) tier = 0;
    else if (own.startsWith(t) && t.length >= 2) tier = 1;
    else if (t.length >= 4 && lev(own, t) <= (t.length >= 8 ? 2 : 1)) tier = 2;
    else if (own.includes(t)) tier = 3;
    return { f, i, tier };
  }).sort((a, b) => a.tier - b.tier || a.i - b.i);
  const exact = scored.filter((x) => x.tier === 0);
  const list = (exact.length ? exact.slice(0, 4).concat(scored.filter((x) => x.tier > 0).slice(0, 1)) : scored.slice(0, 5)).map((x) => x.f);
  let pick = null;
  if (exact.length === 1) pick = exact[0].f;
  else if (exact.length > 1) {
    const [a, b] = exact.map((x) => x.f.releases || 0);
    if (exact[0].f.kind === 'album' && a >= 4 && a >= 3 * b) pick = exact[0].f;   // one famous record, a few namesakes
  }
  const fix = !exact.length && scored[0] && scored[0].tier === 2 && !(scored[1] && scored[1].tier === 2) ? scored[0].f : null;
  return { list, pick, fix };
}

/* Typed answers with no list (2026-11-17). The box shows no suggestions: the
 * player types, presses LAUNCH, and this decides which MusicBrainz entity they
 * meant. Forgiving about HOW it is written, strict about WHAT:
 *   exact   the title or name, ignoring case, accents, punctuation and a
 *           leading "The"/"A"/"An"; "title by artist", "artist title",
 *           "title artist"; an artist's alias.
 *   typo    one slip from 5 letters, two from 8, numbers must agree; a
 *           short name (Blur, Blue) has to be spelt right.
 *   prefix  the head of a long title ("Sgt Peppers" for the full name):
 *           6+ letters and at least half of it, only when unique.
 * Namesakes (several exact matches) are settled by the game first — the one
 * this prompt would accept, if any — and then by popularity (`facts` arrive
 * best-first). Popularity never beats an exact match with a typo, and two
 * DIFFERENT names that are equally close come back 'ambiguous', never guessed.
 *   { status: 'ok', answer, how: 'exact'|'typo'|'prefix', namesakes }
 *   { status: 'ambiguous', options } | { status: 'none' } | { status: 'empty' } */
const bare = (s) => squash(fold(s).trim().replace(ARTICLE, ''));
const nums = (s) => (fold(s).match(/\d+/g) || []).join(',');
export function resolveAnswer(text, facts, prompt) {
  const t = squash(text), tb = bare(text);
  if (!t) return { status: 'empty' };
  const exactKeys = (f) => {
    const L = labelOf(f), own = squash(L), out = [own, bare(L)];
    if (f.kind === 'album' && f.credit) { const c = squash(f.credit); out.push(c + own, own + c, own + 'by' + c, bare(L) + 'by' + c); }
    if (f.kind === 'artist') (f.aliases || []).forEach((a) => out.push(squash(a), bare(a)));
    return out;
  };
  const tierOf = (f) => {
    const k = exactKeys(f);
    if (k.includes(t) || k.includes(tb)) return 0;
    const own = bare(labelOf(f));
    if (nums(text) === nums(labelOf(f)) && tb.length >= 5 && lev(own, tb) <= (tb.length >= 8 ? 2 : 1)) return 1;
    if (tb.length >= 6 && own.startsWith(tb) && tb.length >= own.length / 2) return 2;
    return 9;
  };
  const scored = (facts || []).map((f, i) => ({ f, i, tier: tierOf(f) })).filter((x) => x.tier < 9);
  if (!scored.length) return { status: 'none' };
  const best = Math.min(...scored.map((x) => x.tier));
  const group = scored.filter((x) => x.tier === best).sort((a, b) => a.i - b.i).map((x) => x.f);
  // Close but different names ("Nevermind" / "Never Mind") are not namesakes.
  if (best > 0 && new Set(group.map((f) => bare(labelOf(f)))).size > 1) return { status: 'ambiguous', options: group.slice(0, 3) };
  const fits = prompt ? group.filter((f) => evaluate(prompt, f).ok !== false) : group;
  const answer = (fits.length ? fits : group)[0];
  return { status: 'ok', answer, how: ['exact', 'typo', 'prefix'][best], namesakes: group.length - 1 };
}

/* ---- display only ---------------------------------------------------------- */
// Gains MIRROR rr_grade() in supabase/migrations/*_rocketrun.sql: the server
// decides grade and distance; these are for the help sheet and the reveal.
export const GRADES = [
  { name: 'COMMON', color: '#d8d3e8', gain: 500, power: 0.28 },
  { name: 'UNCOMMON', color: '#9de279', gain: 1200, power: 0.45 },
  { name: 'RARE', color: '#e599ff', gain: 2500, power: 0.65 },
  { name: 'LEGENDARY', color: '#ffd17d', gain: 5000, power: 0.85 },
  { name: 'MYTHIC', color: '#ff9be4', gain: 9000, power: 1 }
];

/* ---- the daily five, v2 (1.1, from 2026-11-17) --------------------------------
 * v1 asked spelling puzzles (title starts with B, three words, a number) and
 * exact years nobody knows, and every day was drawn on its own, so "an album
 * from the 1990s" could come back three days running. v2 asks what a music fan
 * actually knows: eras, bands vs solo artists, where people are from, live and
 * self-titled records. Every prompt is judged by the same MusicBrainz facts,
 * and a day remembers the fortnight before it:
 *   - no template used in the last few days, the window sized to its tier's
 *     pool so it can always hold (easy 2 days, medium 4, hard 5),
 *   - no exact parametrised prompt ("…from the 1990s") in the last 10 days,
 *   - a family (era, place, shape, title, type) at most twice a day and never
 *     in two slots running, and slot 1 never leads with yesterday's family.
 * Days chain from ANCHOR, so a day's set is still a pure function of the day.
 * Days before ANCHOR keep v1; the server froze those in rr_days already. */
export const ANCHOR = 2512;   // 2026-11-17 UTC
export const VERSION = 2;
const DECS = [1970, 1980, 1990, 2000, 2010];
const EASY_DECS = [1980, 1990, 2000, 2010];
const MAIN_C = ['GB', 'US'];
const NEAR_C = ['CA', 'AU', 'IE', 'SE', 'FR', 'DE', 'JM'];
const FAR_C = ['JP', 'KR', 'IS', 'NG', 'NZ', 'NO', 'BR', 'IT', 'NL', 'ZA', 'MX'];
const ADJ = { GB: 'British', US: 'American', CA: 'Canadian', AU: 'Australian', IE: 'Irish', SE: 'Swedish', FR: 'French', DE: 'German', JM: 'Jamaican' };
const an = (w) => (/^[AEIOU]/.test(w) ? 'an ' : 'a ') + w;
const ANY = 'Studio, live and soundtrack albums count. Compilations don’t.';
const T2 = [
  // tier 1: thousands of famous answers each
  { id: 'v2decade', tier: 1, fam: 'era', kind: 'album', make: (r) => { const d = pick(r, EASY_DECS); return { text: `Name an album from ${DECADE(d)}.`, hint: ANY, conds: [['between', d, d + 9]] }; } },
  { id: 'v2since', c: 'recent', tier: 1, fam: 'era', kind: 'album', fixed: true, make: () => ({ text: 'Name an album released since 2010.', hint: ANY, conds: [['after', 2009]] }) },
  { id: 'v2aband', c: 'band', tier: 1, fam: 'shape', kind: 'artist', fixed: true, make: () => ({ text: 'Name a band.', hint: 'Any group, from anywhere, any era.', conds: [['group']] }) },
  { id: 'v2band', c: 'bandalbum', tier: 1, fam: 'shape', kind: 'album', fixed: true, make: () => ({ text: 'Name an album by a band.', hint: 'A group, not a solo artist. ' + ANY, conds: [['byGroup']] }) },
  { id: 'v2solo', c: 'soloalbum', tier: 1, fam: 'shape', kind: 'album', fixed: true, make: () => ({ text: 'Name an album by a solo artist.', hint: 'One person, not a band. ' + ANY, conds: [['bySolo']] }) },
  { id: 'v2from', c: 'from', tier: 1, fam: 'place', kind: 'artist', make: (r) => { const c = pick(r, MAIN_C); return { text: `Name an artist from ${COUNTRIES[c]}.`, hint: 'Solo artists and bands both count.', conds: [['country', c]] }; } },
  { id: 'v2albumfrom', c: 'albumfrom', tier: 1, fam: 'place', kind: 'album', make: (r) => { const c = pick(r, MAIN_C); return { text: `Name ${an(ADJ[c])} album.`, hint: 'By an artist from ' + COUNTRIES[c] + '. ' + ANY, conds: [['byCountry', c]] }; } },
  // tier 2: one fact most fans know about the record they pick
  { id: 'v2window', tier: 2, fam: 'era', kind: 'album', make: (r) => { const y = 1965 + 5 * Math.floor(r() * 11); return { text: `Name an album released between ${y} and ${y + 4}.`, hint: 'Its first release, not a reissue. ' + ANY, conds: [['between', y, y + 4]] }; } },
  { id: 'v2banddec', c: 'bandalbum', tier: 2, fam: 'era', kind: 'album', make: (r) => { const d = pick(r, DECS); return { text: `Name an album by a band from ${DECADE(d)}.`, hint: 'A group, not a solo artist. ' + ANY, conds: [['byGroup'], ['between', d, d + 9]] }; } },
  { id: 'v2solodec', c: 'soloalbum', tier: 2, fam: 'era', kind: 'album', make: (r) => { const d = pick(r, DECS); return { text: `Name an album by a solo artist from ${DECADE(d)}.`, hint: 'One person, not a band. ' + ANY, conds: [['bySolo'], ['between', d, d + 9]] }; } },
  { id: 'v2formed', c: 'band', tier: 2, fam: 'era', kind: 'artist', make: (r) => { const d = pick(r, [1960, 1970, 1980, 1990, 2000]); return { text: `Name a band that formed in ${DECADE(d)}.`, hint: 'A group, not a solo artist, going by when MusicBrainz says it began.', conds: [['group'], ['formed', d, d + 9]] }; } },
  { id: 'v2bandfrom', c: 'band', tier: 2, fam: 'place', kind: 'artist', make: (r) => { const c = pick(r, ['GB', 'US', 'IE', 'AU', 'CA']); return { text: `Name a band from ${COUNTRIES[c]}.`, hint: 'A group, not a solo artist.', conds: [['group'], ['country', c]] }; } },
  { id: 'v2solofrom', c: 'from', tier: 2, fam: 'place', kind: 'artist', make: (r) => { const c = pick(r, ['GB', 'US', 'CA', 'AU']); return { text: `Name a solo artist from ${COUNTRIES[c]}.`, hint: 'One person, not a band.', conds: [['person'], ['country', c]] }; } },
  { id: 'v2near', c: 'from', tier: 2, fam: 'place', kind: 'artist', make: (r) => { const c = pick(r, NEAR_C); return { text: `Name ${an(ADJ[c])} artist.`, hint: 'Solo artists and bands both count.', conds: [['country', c]] }; } },
  { id: 'v2self', c: 'self', tier: 2, fam: 'title', kind: 'album', fixed: true, make: () => ({ text: 'Name a self-titled album.', hint: 'The title is the artist’s own name, like “Led Zeppelin” or “Beyoncé”. ' + ANY, conds: [['selfTitled']] }) },
  { id: 'v2oneword', tier: 2, fam: 'title', kind: 'album', fixed: true, make: () => ({ text: 'Name an album with a one-word title.', hint: 'Like “Thriller” or “Rumours”. ' + ANY, conds: [['words', 1]] }) },
  { id: 'v2colour', tier: 2, fam: 'title', kind: 'album', fixed: true, make: () => ({ text: 'Name an album with a colour in its title.', hint: 'The word itself: red, blue, black, white, gold, grey… ' + ANY, conds: [['colour']] }) },
  { id: 'v2live', c: 'live', tier: 2, fam: 'type', kind: 'album', fixed: true, make: () => ({ text: 'Name a live album.', hint: 'Recorded in front of an audience, going by MusicBrainz.', conds: [['live']] }) },
  // tier 3: two facts at once, still with well-known answers
  { id: 'v2placedec', c: 'albumfrom', tier: 3, fam: 'place', kind: 'album', make: (r) => { const c = pick(r, ['GB', 'US', 'CA', 'AU', 'IE']); const d = pick(r, DECS); return { text: `Name ${an(ADJ[c])} album from ${DECADE(d)}.`, hint: 'By an artist from ' + COUNTRIES[c] + '. ' + ANY, conds: [['byCountry', c], ['between', d, d + 9]] }; } },
  { id: 'v2far', c: 'albumfrom', tier: 3, fam: 'place', kind: 'album', make: (r) => { const c = pick(r, FAR_C); return { text: `Name an album by an artist from ${COUNTRIES[c]}.`, hint: 'Where MusicBrainz says the artist is from. ' + ANY, conds: [['byCountry', c]] }; } },
  { id: 'v2ukold', c: 'band', tier: 3, fam: 'place', kind: 'artist', make: (r) => { const d = pick(r, [1960, 1970, 1980, 1990]); return { text: `Name a British band that formed in ${DECADE(d)}.`, hint: 'A group from the UK, going by when MusicBrainz says it began.', conds: [['group'], ['country', 'GB'], ['formed', d, d + 9]] }; } },
  { id: 'v2old', tier: 3, fam: 'era', kind: 'album', make: (r) => { const y = pick(r, [1970, 1975, 1980]); return { text: `Name an album released before ${y}.`, hint: 'Its first release, not a reissue. ' + ANY, conds: [['before', y]] }; } },
  { id: 'v2newsolo', c: 'soloalbum', tier: 3, fam: 'era', kind: 'album', make: (r) => { const y = pick(r, [2005, 2010, 2015]); return { text: `Name an album by a solo artist released after ${y}.`, hint: 'One person, not a band. ' + ANY, conds: [['bySolo'], ['after', y]] }; } },
  { id: 'v2livedec', c: 'live', tier: 3, fam: 'type', kind: 'album', make: (r) => { const d = pick(r, [1970, 1980, 1990, 2000]); return { text: `Name a live album from ${DECADE(d)}.`, hint: 'Recorded in front of an audience, going by MusicBrainz.', conds: [['live'], ['between', d, d + 9]] }; } },
  { id: 'v2selfband', c: 'self', tier: 3, fam: 'title', kind: 'album', fixed: true, make: () => ({ text: 'Name a self-titled album by a band.', hint: 'Named after the band, like “Weezer” or “Metallica”. ' + ANY, conds: [['selfTitled'], ['byGroup']] }) }
];
export const TEMPLATES_V2 = T2;
const TIERS = [1, 1, 2, 2, 3];
/* level 0 is every rule; each level up gives one away (text, then the lead
   family, then the lookback shrinks to yesterday only). Never drops "not the
   same template as yesterday" unless nothing else is possible. */
function drawDay(day, prev, level) {
  const r = rng(day * 2654435761 + 7 + level);
  const strict = level < 4;
  const LOOK = level >= 3 ? { 1: 1, 2: 1, 3: 1 } : { 1: 2, 2: 4, 3: 5 };
  const lastUse = {}, recentText = new Set();
  prev.forEach((qs, i) => qs.forEach((q) => { if (lastUse[q.tpl] == null) lastUse[q.tpl] = i; if (i < 10) recentText.add(q.text); }));
  const tooSoon = (x) => lastUse[x.id] != null && lastUse[x.id] < LOOK[x.tier];
  const lead = prev[0] && prev[0][0] && prev[0][0].fam;
  for (let attempt = 0; attempt < 400; attempt++) {
    const used = new Set(), fams = {}, out = [], concepts = new Set();
    let okDay = true;
    for (let s = 0; s < TIERS.length && okDay; s++) {
      const last = out.length ? out[out.length - 1].fam : null;
      const pool = T2.filter((x) => x.tier === TIERS[s] && !used.has(x.id) && (fams[x.fam] || 0) < 2 && x.fam !== last
        && !concepts.has(x.c || x.id) && !(strict && tooSoon(x)) && !(level < 2 && s === 0 && x.fam === lead));
      if (!pool.length) { okDay = false; break; }
      const tpl = pick(r, pool), q = tpl.make(r);
      if (level < 1 && !tpl.fixed && recentText.has(q.text)) { okDay = false; break; }
      used.add(tpl.id); concepts.add(tpl.c || tpl.id); fams[tpl.fam] = (fams[tpl.fam] || 0) + 1;
      out.push({ tpl: tpl.id, tier: TIERS[s], kind: tpl.kind, fam: tpl.fam, ...q });
    }
    if (!okDay) continue;
    const artists = out.filter((q) => q.kind === 'artist').length;
    if (artists >= 1 && artists <= 2) return out;
  }
  return null;
}
const _chain = new Map();
export function questionsFor(day) {
  if (day < ANCHOR) return legacyQuestionsFor(day);
  if (_chain.has(day)) return _chain.get(day);
  let d = ANCHOR; while (_chain.has(d) && d < day) d++;
  for (; d <= day; d++) {
    const prev = []; for (let k = 1; k <= 14; k++) { const p = _chain.get(d - k); if (p) prev.push(p); }
    let qs = null; for (let lv = 0; lv <= 4 && !qs; lv++) qs = drawDay(d, prev, lv);
    if (!qs) throw new Error('questionsFor: no valid set for day ' + d);
    _chain.set(d, qs);
  }
  return _chain.get(day);
}
