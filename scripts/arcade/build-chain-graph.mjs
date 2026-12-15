#!/usr/bin/env node
/* Chain Reaction: builds assets/chain-graph.json from Deezer's own credits.

   NOTHING HERE IS TYPED BY HAND EXCEPT THE ARTIST NAMES. An edge exists only
   when Deezer credits BOTH artist ids as contributors on the same track
   (`/artist/{id}/top?limit=100`, every track carries `contributors`). Ids, not
   names, so the two Daves / Futures / Nirvanas of this world never cross.
   Remixes, live cuts, karaoke and "Various Artists" never count. Every edge
   keeps one evidence track (title, Deezer track id, album, album art) so the
   game can show where the link comes from.

   Run (network, ~3 min):  node scripts/arcade/build-chain-graph.mjs
   Then:                   node scripts/arcade/chain.selfcheck.mjs
   Text only goes into the app: names, titles, ids. The album art URL is a
   Deezer cover, shown only through the Rights swap like every other game. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'assets/chain-graph.json');
const CACHE = path.join(process.env.TMPDIR || '/tmp', 'vinall-chain-cache.json');

/* The cast. Picked for a game, not for completeness: people a VINALL user can
   name, in the scenes where features are the culture (rap, R&B, pop, dance,
   grime, Latin, K-pop crossovers), plus the rock/soul/legacy names who did
   famous duets, so a chain can travel from Dua Lipa to Elton John honestly. */
const ARTISTS = `
Drake|Rihanna|Kanye West|Jay-Z|Beyoncé|Kendrick Lamar|J. Cole|Travis Scott|Future|21 Savage|Metro Boomin|The Weeknd|Nicki Minaj|Lil Wayne|Eminem|Dr. Dre|Snoop Dogg|50 Cent|Ice Cube|Kid Cudi|Pharrell Williams|Chris Brown|Usher|Ludacris|T.I.|T-Pain|Akon|Lil Jon|Pitbull|Flo Rida|Sean Paul|Missy Elliott|Timbaland|Justin Timberlake|Nelly|Kelly Rowland|Ciara|Ne-Yo|Jason Derulo|Ty Dolla $ign|Post Malone|Swae Lee|Young Thug|Gunna|Lil Baby|DaBaby|Roddy Ricch|Lil Uzi Vert|A$AP Rocky|Tyler, The Creator|Frank Ocean|Childish Gambino|SZA|Doja Cat|Megan Thee Stallion|Cardi B|Offset|Quavo|Migos|Lil Nas X|Jack Harlow|Juice WRLD|Khalid|Halsey|Lizzo|Ariana Grande|Justin Bieber|Selena Gomez|Taylor Swift|Ed Sheeran|Shawn Mendes|Camila Cabello|Dua Lipa|Charli xcx|Troye Sivan|Sabrina Carpenter|Olivia Rodrigo|Billie Eilish|Lorde|Lana Del Rey|Katy Perry|Lady Gaga|Bruno Mars|Mark Ronson|Anderson .Paak|Silk Sonic|Miley Cyrus|Demi Lovato|Sia|David Guetta|Calvin Harris|Avicii|Martin Garrix|The Chainsmokers|Marshmello|Diplo|Major Lazer|DJ Snake|Skrillex|Zedd|Kygo|Alesso|Swedish House Mafia|Tiësto|Fred again..|Disclosure|Sam Smith|Kim Petras|Clean Bandit|Jess Glynne|Rita Ora|Anne-Marie|Little Mix|Jax Jones|Rudimental|Ella Henderson|Ellie Goulding|Years & Years|Rag'n'Bone Man|Calum Scott|Lewis Capaldi|James Arthur|Zara Larsson|Tove Lo|MØ|Raye|Stormzy|Dave|Central Cee|Skepta|Headie One|AJ Tracey|Aitch|J Hus|Burna Boy|Wizkid|Tems|Rema|Davido|Little Simz|Ed Sheeran|Dizzee Rascal|Tinie Tempah|Wiley|Kano|Bugzy Malone|Krept & Konan|Mabel|Jorja Smith|Bad Bunny|J Balvin|Daddy Yankee|Ozuna|Rosalía|Karol G|Anuel AA|Shakira|Maluma|Luis Fonsi|Nicky Jam|Becky G|Enrique Iglesias|Jennifer Lopez|Marc Anthony|Ricky Martin|Rauw Alejandro|Peso Pluma|BTS|BLACKPINK|Jungkook|LISA|Coldplay|Chris Martin|Gwyneth Paltrow|Elton John|Paul McCartney|Stevie Wonder|Michael Jackson|Janet Jackson|Whitney Houston|Mariah Carey|Boyz II Men|Queen|David Bowie|Freddie Mercury|Mick Jagger|The Rolling Stones|Tina Turner|Bryan Adams|Rod Stewart|George Michael|Aretha Franklin|Annie Lennox|Eurythmics|Kylie Minogue|Robbie Williams|Nick Cave & The Bad Seeds|Dolly Parton|Kenny Rogers|Willie Nelson|Johnny Cash|Kacey Musgraves|Morgan Wallen|Luke Combs|Chris Stapleton|Kane Brown|Florida Georgia Line|Bebe Rexha|Maren Morris|Lil Durk|Polo G|NBA YoungBoy|Moneybagg Yo|Rod Wave|Kodak Black|Tory Lanez|PARTYNEXTDOOR|Bryson Tiller|6LACK|H.E.R.|Daniel Caesar|Brent Faiyaz|Summer Walker|Jhené Aiko|Big Sean|Kehlani|Normani|Mary J. Blige|Alicia Keys|John Legend|Common|Lupe Fiasco|Mos Def|Talib Kweli|Busta Rhymes|Method Man|Redman|Wu-Tang Clan|Ghostface Killah|Raekwon|Nas|The Notorious B.I.G.|2Pac|Diddy|Faith Evans|Lil' Kim|Mase|Fat Joe|Ja Rule|Ashanti|DMX|Swizz Beatz|Eve|Gwen Stefani|No Doubt|Fergie|Black Eyed Peas|will.i.am|Shaggy|Damian Marley|Bob Marley & The Wailers|Lauryn Hill|Fugees|Wyclef Jean|Outkast|André 3000|Big Boi|Killer Mike|Run The Jewels|El-P|Gorillaz|Damon Albarn|De La Soul|MF DOOM|Madlib|Danny Brown|Earl Sweatshirt|Vince Staples|Mac Miller|Schoolboy Q|Ab-Soul|Jay Rock|Isaiah Rashad|Baby Keem|Thundercat|Flying Lotus|Kamasi Washington|Robert Glasper|Erykah Badu|D'Angelo|Q-Tip|A Tribe Called Quest|Pusha T|Clipse|Rick Ross|Meek Mill|Wale|French Montana|Lil Yachty|Playboi Carti|Don Toliver|Sheck Wes|Kodak Black|YG|Tyga|Wiz Khalifa|Charlie Puth|Mac DeMarco|Jack Antonoff|Bleachers|Phoebe Bridgers|boygenius|Bon Iver|The National|Aaron Dessner|Florence + The Machine|Hozier|Mumford & Sons|Arctic Monkeys|Alex Turner|The Last Shadow Puppets|Miles Kane|Noel Gallagher's High Flying Birds|Liam Gallagher|Paul Weller|Blur|Pet Shop Boys|Dusty Springfield|New Order|Daft Punk|Nile Rodgers|Chic|Kavinsky|Justice|The Chemical Brothers|Fatboy Slim|Basement Jaxx|Groove Armada|Massive Attack|Tricky|Portishead|Björk|Thom Yorke|Radiohead|Jamie xx|The xx|Romy|Four Tet|Burial|Caribou|Kaytranada|Channel Tripping|Mura Masa|Aluna|AlunaGeorge|Flume|Kimbra|Gotye|Lily Allen|Mark Morrison|Craig David|Artful Dodger|Sugababes|Girls Aloud|Cheryl|Spice Girls|Mel B|Victoria Beckham|Take That|Gary Barlow|One Direction|Harry Styles|Zayn|Niall Horan|Louis Tomlinson|Liam Payne|Jonas Brothers|Nick Jonas|Joe Jonas|DNCE|Sean Kingston|Iyaz|Jordin Sparks|Kelly Clarkson|Christina Aguilera|Britney Spears|Pink|Nelly Furtado|Missy Elliott|Lil Mama|Keyshia Cole|Fantasia|Jennifer Hudson|Leona Lewis|Alexandra Burke|JLS|Olly Murs|Professor Green|Example|Labrinth|Emeli Sandé|Naughty Boy|Sam Fender|Yungblud|Machine Gun Kelly|Travis Barker|blink-182|Avril Lavigne|Paramore|Fall Out Boy|Panic! At The Disco|Twenty One Pilots|Linkin Park|Jay Park|Steve Aoki|Kid Ink|Bebe Rexha|G-Eazy|Logic|Russ|NF|Jessie J|Ariana Grande|Nicki Minaj|Iggy Azalea|Charli XCX|Tove Lo|Icona Pop|Robyn|Röyksopp|Ava Max|Kesha|Macklemore|Ryan Lewis|Mary Lambert|Lukas Graham|Shaggy|OMI|Mr. Probz|Kiesza
`.split('|').map(s => s.trim()).filter(Boolean);

const BAD_TITLE = /\b(remix|rmx|mix\)|edit\)|live|karaoke|instrumental|acapella|a cappella|sped up|slowed|tribute|cover|re-?recorded|mashup|medley|version\))/i;
const VARIOUS = new Set([5080]);

const sleep = ms => new Promise(r => setTimeout(r, ms));
let cache = {};
try { cache = JSON.parse(fs.readFileSync(CACHE, 'utf8')); } catch {}
let last = 0;
async function dz(url) {
  if (cache[url]) return cache[url];
  for (let tries = 0; tries < 5; tries++) {
    const wait = Math.max(0, last + 130 - Date.now()); if (wait) await sleep(wait); last = Date.now();
    try {
      const r = await fetch(url, { headers: { 'User-Agent': 'album-graph-build/1.0' } });
      const j = await r.json();
      if (j && j.error) { if (j.error.code === 4) { await sleep(2500); continue; } return null; }
      cache[url] = j; return j;
    } catch { await sleep(1000); }
  }
  return null;
}
const fold = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
/* Deezer spells some names its own way: search for ours, accept theirs */
const ALIAS = { 'jay-z': ['JAŸ-Z', 'JAY-Z', 'JAY Z'], 'pink': ['P!nk'], 'machine gun kelly': ['mgk'], 'nba youngboy': ['YoungBoy Never Broke Again'], 'lauryn hill': ['Ms. Lauryn Hill'] };

const names = [...new Map(ARTISTS.map(n => [fold(n), n])).values()];
const nodes = [];           // {id, n, fans}
const byId = new Map();
for (const name of names) {
  const accept = [name].concat(ALIAS[name.toLowerCase()] || []);
  let hits = [];
  for (const q of accept) { const j = await dz('https://api.deezer.com/search/artist?q=' + encodeURIComponent(q) + '&limit=25'); hits = hits.concat((j && j.data) || []); }
  // exact folded name only (ours or Deezer's spelling); most fans wins among exact matches
  const exact = hits.filter(h => accept.some(a => fold(h.name) === fold(a))).sort((a, b) => b.nb_fan - a.nb_fan)[0];
  if (!exact) { console.warn('  no exact artist match:', name, '→', hits.slice(0, 3).map(h => h.name).join(' / ')); continue; }
  if (byId.has(exact.id)) continue;
  if (exact.nb_fan < 20000) { console.warn('  too small, skipped:', name, exact.nb_fan); continue; }
  const node = { id: exact.id, n: name, dz: exact.name, fans: exact.nb_fan };
  nodes.push(node); byId.set(exact.id, node);
}
console.log('artists resolved:', nodes.length, 'of', names.length);

const edges = new Map();    // "a|b" (a<b) -> {a,b,t,tid,al,art,rank}
for (const node of nodes) {
  const j = await dz('https://api.deezer.com/artist/' + node.id + '/top?limit=100');
  for (const t of (j && j.data) || []) {
    const title = t.title || '';
    if (BAD_TITLE.test(title) || BAD_TITLE.test((t.album && t.album.title) || '')) continue;
    const ids = [...new Set((t.contributors || []).map(c => c.id))].filter(id => byId.has(id) && !VARIOUS.has(id));
    for (let i = 0; i < ids.length; i++) for (let k = i + 1; k < ids.length; k++) {
      const a = Math.min(ids[i], ids[k]), b = Math.max(ids[i], ids[k]);
      const key = a + '|' + b, prev = edges.get(key);
      if (!prev || (t.rank || 0) > prev.rank) edges.set(key, { a, b, t: t.title_short || title, tid: t.id, al: (t.album && t.album.title) || '', art: (t.album && t.album.cover_xl) || '', rank: t.rank || 0 });
    }
  }
}
fs.writeFileSync(CACHE, JSON.stringify(cache));

// keep the giant component only: every artist offered can reach every other
const adj = new Map(nodes.map(n => [n.id, new Set()]));
for (const e of edges.values()) { adj.get(e.a).add(e.b); adj.get(e.b).add(e.a); }
let best = [];
const seen = new Set();
for (const n of nodes) {
  if (seen.has(n.id)) continue;
  const comp = [], q = [n.id]; seen.add(n.id);
  while (q.length) { const x = q.shift(); comp.push(x); for (const y of adj.get(x)) if (!seen.has(y)) { seen.add(y); q.push(y); } }
  if (comp.length > best.length) best = comp;
}
const keep = new Set(best);
const outNodes = nodes.filter(n => keep.has(n.id)).sort((a, b) => b.fans - a.fans);
const idx = new Map(outNodes.map((n, i) => [n.id, i]));
const outEdges = [...edges.values()].filter(e => keep.has(e.a) && keep.has(e.b))
  .map(e => [idx.get(e.a), idx.get(e.b), e.t, e.tid, ((e.art.match(/\/cover\/([0-9a-f]{32})\//) || [])[1]) || '', e.al]);

console.log('giant component:', outNodes.length, 'artists,', outEdges.length, 'collaborations');
console.log('dropped (no links inside the cast):', nodes.filter(n => !keep.has(n.id)).map(n => n.n).join(', '));
const out = {
  v: 1, built: new Date().toISOString().slice(0, 10),
  source: 'Deezer track contributors (/artist/{id}/top), both artist ids credited on the same track',
  art: 'https://cdn-images.dzcdn.net/images/cover/{h}/250x250-000000-80-0-0.jpg',
  a: outNodes.map(n => fold(n.dz) === fold(n.n) ? [n.n, n.id, n.fans] : [n.n, n.id, n.fans, n.dz]),
  e: outEdges
};
fs.writeFileSync(OUT, JSON.stringify(out));
console.log('wrote', path.relative(ROOT, OUT), (fs.statSync(OUT).size / 1024).toFixed(1) + ' KB');
