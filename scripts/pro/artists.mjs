// Builds assets/pro-artists.json: the artist signatures behind "Which artist
// are you?" (VINALL Pro). Wikidata only — CC0 — and only facts: genre (P136,
// collapsed to families), country (P495, else P27), career start (P2031 /
// P571, else birth + 20) and sitelink count as a reach proxy. No MusicBrainz
// tags or ratings (CC BY-NC-SA), no Apple metadata, no photos.
//
//   node scripts/pro/artists.mjs            (about two minutes)
//
// Re-run to refresh; the output is deterministic for a given Wikidata state.
import { writeFileSync } from 'node:fs';

const UA = 'VINALL-Lab-dataset/1.0 (offline build script)';
const MIN_SITELINKS = 22;
const CLASSES = {
  group: ['Q215380', 'Q5741069', 'Q9212979', 'Q2088357', 'Q281643'],
  person: ['Q177220', 'Q639669', 'Q2252262', 'Q488205', 'Q130857', 'Q183945', 'Q753110', 'Q855091']
};

async function sparql(q, tries = 4) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(q),
        { headers: { 'User-Agent': UA, Accept: 'application/sparql-results+json' } });
      if (r.ok) return (await r.json()).results.bindings;
    } catch (e) { /* dropped socket: retry */ }
    await new Promise(res => setTimeout(res, 3000 * (i + 1)));
  }
  throw new Error('sparql failed');
}

// Genre label -> family index. Order matters: first match wins, so the
// specific words come before the general ones ("pop punk" is punk, "synth-pop" pop).
export const FAMILIES = ['Hip-hop', 'R&B & soul', 'Pop', 'Rock', 'Indie & alternative', 'Electronic', 'Metal', 'Punk',
  'Jazz', 'Blues', 'Folk & singer-songwriter', 'Country', 'Classical & score', 'Reggae & Caribbean', 'Latin',
  'African', 'East Asian pop', 'Experimental', 'Gospel', 'Dance & disco'];
const RULES = [
  [16, /\b(k-pop|j-pop|j-rock|c-pop|mandopop|cantopop|city pop|anison|enka|visual kei)\b/],
  [6, /metal|grindcore|deathcore/],
  [0, /hip[ -]?hop|\brap\b|trap music|\btrap\b|\bdrill\b(?! and| ?'?n'? bass)|grime|boom bap|crunk|horrorcore/],
  [7, /punk|hardcore(?! techno)|oi!/],
  [15, /afrobeat|highlife|amapiano|afro|juju|\bsoukous|mbalax|kwaito|gqom|bongo flava/],
  [13, /reggae|dancehall|\bska\b|\bdub\b|soca|calypso|rocksteady/],
  [14, /latin|reggaeton|salsa|bossa|samba|tango|bachata|cumbia|flamenco|merengue|mariachi|ranchera|sertanejo|\bmpb\b|corrido|banda|nueva/],
  [18, /gospel|christian|worship|spiritual/],
  [8, /jazz|bebop|swing music|big band/],
  [9, /blues/],
  [11, /country|bluegrass|honky|americana|western/],
  [12, /classical|opera|baroque|romantic music|symphon|film score|soundtrack|chamber|minimalism|choral|art song/],
  [17, /experimental|avant|noise|art rock|art pop|progressive|krautrock|industrial|no wave/],
  [19, /disco|\bdance music|eurodance|hi-nrg|italo/],
  [5, /electronic|house|techno|ambient|idm|edm|drum and bass|dubstep|trance|electro|synth|downtempo|trip hop|breakbeat|garage|chillwave|vaporwave|uk funky|bass music/],
  [1, /r&b|rhythm and blues|soul|funk|motown|new jack|quiet storm/],
  [4, /indie|alternative|shoegaze|post-punk|britpop|emo\b|dream pop|grunge|lo-fi|new wave|post-rock|math rock|madchester|bedroom/],
  [10, /folk|singer-songwriter|acoustic|chanson|celtic/],
  [3, /rock|psychedel|surf|rockabilly|glam/],
  [2, /pop|ballad|schlager|adult contemporary|easy listening|vocal music|cabaret/]
];
export function familyOf(label) {
  const l = String(label || '').toLowerCase();
  for (const [i, re] of RULES) if (re.test(l)) return i;
  return -1;
}

async function ids() {
  const out = new Map();
  for (const c of CLASSES.group) {
    const rows = await sparql(`SELECT ?a ?sl WHERE { ?a wdt:P31 wd:${c}; wikibase:sitelinks ?sl. FILTER(?sl >= ${MIN_SITELINKS}) }`);
    rows.forEach(b => out.set(b.a.value.split('/').pop(), +b.sl.value));
    console.log('group', c, rows.length);
  }
  for (const c of CLASSES.person) {
    const rows = await sparql(`SELECT ?a ?sl WHERE { ?a wdt:P106 wd:${c}; wdt:P31 wd:Q5; wikibase:sitelinks ?sl. FILTER(?sl >= ${MIN_SITELINKS + 3}) }`);
    rows.forEach(b => out.set(b.a.value.split('/').pop(), +b.sl.value));
    console.log('person', c, rows.length);
  }
  return out;
}

async function details(qids) {
  const rows = await sparql(`SELECT ?a ?name ?gl ?cc ?st ?inc ?born WHERE {
    VALUES ?a { ${qids.map(q => 'wd:' + q).join(' ')} }
    ?a rdfs:label ?name FILTER(lang(?name) IN ('en', 'mul'))
    ?a wdt:P136 ?g. ?g rdfs:label ?gl FILTER(lang(?gl) IN ('en', 'mul'))
    OPTIONAL { ?a wdt:P495 ?c1. ?c1 wdt:P297 ?cc1 }
    OPTIONAL { ?a wdt:P27 ?c2. ?c2 wdt:P297 ?cc2 }
    BIND(COALESCE(?cc1, ?cc2) AS ?cc)
    OPTIONAL { ?a wdt:P2031 ?st }
    OPTIONAL { ?a wdt:P571 ?inc }
    OPTIONAL { ?a wdt:P569 ?born }
  }`);
  const by = {};
  rows.forEach(b => {
    const q = b.a.value.split('/').pop();
    const r = by[q] || (by[q] = { name: b.name.value, fam: {}, cc: {}, start: null });
    // Wikidata keeps many names only as the multilingual (mul) label; English wins where both exist.
    if (b.name['xml:lang'] === 'en') r.name = b.name.value;
    const f = familyOf(b.gl.value); if (f >= 0) r.fam[f] = 1;
    if (b.cc) r.cc[b.cc.value] = (r.cc[b.cc.value] || 0) + 1;
    const yr = v => v ? parseInt(v.value.slice(0, 4), 10) : null;
    const s = yr(b.st) || yr(b.inc) || (yr(b.born) ? yr(b.born) + 20 : null);
    if (s && s > 1500 && s < 2030 && (r.start == null || s < r.start)) r.start = s;
  });
  return by;
}

const all = await ids();
const list = [...all.keys()];
console.log('candidates', list.length);
const sig = [];
for (let i = 0; i < list.length; i += 100) {
  const by = await details(list.slice(i, i + 100));
  for (const q of Object.keys(by)) {
    const r = by[q], fam = Object.keys(r.fam).map(Number).sort((a, b) => a - b);
    if (!fam.length || !r.start || r.start < 1900) continue; // a classical-era composer is not a rating-app answer
    const cc = Object.keys(r.cc).sort((a, b) => r.cc[b] - r.cc[a])[0] || '';
    sig.push({ q, n: r.name, f: fam, c: cc, y: r.start, sl: all.get(q) });
  }
  process.stdout.write('.');
}
// Reach: percentile of sitelinks within the set (0..100).
const sorted = sig.map(s => s.sl).sort((a, b) => a - b);
sig.forEach(s => { s.r = Math.round(100 * sorted.findIndex(v => v >= s.sl) / sorted.length); delete s.sl; });
sig.sort((a, b) => a.n.localeCompare(b.n));
writeFileSync(new URL('../../assets/pro-artists.json', import.meta.url),
  JSON.stringify({ v: 1, built: new Date().toISOString().slice(0, 10), source: 'Wikidata (CC0)', families: FAMILIES,
    a: sig.map(s => [s.n, s.f, s.c, s.y, s.r, s.q]) }));
console.log('\nwrote', sig.length, 'artists');
