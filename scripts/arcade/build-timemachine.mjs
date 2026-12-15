#!/usr/bin/env node
/* Time Machine: builds assets/tm-albums.json.

   THE DATE IS THE GAME, SO NO DATE IS TYPED BY HAND. Every album's original
   release date is MusicBrainz's release-group `first-release-date` (the
   earliest release of that album anywhere: not Apple's or Deezer's date,
   which is often a remaster). A row whose MusicBrainz year disagrees with the
   year the app already ships (ALBUM_ROWS) is printed and LEFT OUT unless
   listed in AGREED below after a human looked at it; a row MusicBrainz cannot
   match exactly is left out too. Artwork: the Deezer cover the app already
   ships for that record, or Deezer's own album search; under Rights the
   client swaps it for Apple's like every other game.

   ALBUM_ROWS itself is never edited (Daily Drop and Cover Fire deal from it).

   Run (network, ~5 min, MusicBrainz asks for 1 request a second):
     node scripts/arcade/build-timemachine.mjs                                   */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'assets/tm-albums.json');
const CACHE = path.join(process.env.TMPDIR || '/tmp', 'vinall-tm-cache.json');
const UA = 'album-timeline-build/1.0';

/* the pool the app already ships, read straight out of index.html */
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const block = html.slice(html.indexOf('var ALBUM_ROWS = ['), html.indexOf('var SONG_ROWS = ['));
const shipped = [...block.matchAll(/\[\s*'((?:[^'\\]|\\.)*)',\s*'((?:[^'\\]|\\.)*)',\s*(\d{4}),\s*'[^']*',\s*\d+,\s*\d+,\s*'([^']+)'\s*\]/g)]
  .map(m => ({ t: m[1].replace(/\\'/g, "'"), a: m[2].replace(/\\'/g, "'"), y: +m[3], art: m[4] }));

/* more records, for spread across the decades (title | artist) */
const EXTRA = `
Pet Sounds|The Beach Boys
Revolver|The Beatles
Sgt. Pepper's Lonely Hearts Club Band|The Beatles
Highway 61 Revisited|Bob Dylan
Blonde on Blonde|Bob Dylan
The Velvet Underground & Nico|The Velvet Underground
Are You Experienced|The Jimi Hendrix Experience
Astral Weeks|Van Morrison
Let It Bleed|The Rolling Stones
Bridge over Troubled Water|Simon & Garfunkel
What's Going On|Marvin Gaye
Blue|Joni Mitchell
Hunky Dory|David Bowie
Harvest|Neil Young
Exile on Main St.|The Rolling Stones
Innervisions|Stevie Wonder
Songs in the Key of Life|Stevie Wonder
Horses|Patti Smith
Never Mind the Bollocks, Here's the Sex Pistols|Sex Pistols
London Calling|The Clash
Unknown Pleasures|Joy Division
Off the Wall|Michael Jackson
Remain in Light|Talking Heads
Hounds of Love|Kate Bush
The Queen Is Dead|The Smiths
Graceland|Paul Simon
The Joshua Tree|U2
Appetite for Destruction|Guns N' Roses
Sign o' the Times|Prince
Doolittle|Pixies
The Stone Roses|The Stone Roses
Blue Lines|Massive Attack
Screamadelica|Primal Scream
Achtung Baby|U2
The Chronic|Dr. Dre
Ten|Pearl Jam
Siamese Dream|The Smashing Pumpkins
Illmatic|Nas
Dummy|Portishead
Definitely Maybe|Oasis
Parklife|Blur
The Bends|Radiohead
Jagged Little Pill|Alanis Morissette
Ready to Die|The Notorious B.I.G.
Homework|Daft Punk
Urban Hymns|The Verve
The Miseducation of Lauryn Hill|Lauryn Hill
Mezzanine|Massive Attack
Play|Moby
Kid A|Radiohead
The Marshall Mathers LP|Eminem
Stankonia|Outkast
Is This It|The Strokes
Discovery|Daft Punk
The Blueprint|Jay-Z
A Rush of Blood to the Head|Coldplay
Elephant|The White Stripes
Speakerboxxx/The Love Below|Outkast
Get Rich or Die Tryin'|50 Cent
Funeral|Arcade Fire
American Idiot|Green Day
Hot Fuss|The Killers
Demon Days|Gorillaz
Whatever People Say I Am, That's What I'm Not|Arctic Monkeys
Back to Black|Amy Winehouse
In Rainbows|Radiohead
Graduation|Kanye West
For Emma, Forever Ago|Bon Iver
19|Adele
The Fame|Lady Gaga
Sound of Silver|LCD Soundsystem
xx|The xx
My Beautiful Dark Twisted Fantasy|Kanye West
21|Adele
Teenage Dream|Katy Perry
Born This Way|Lady Gaga
Channel Orange|Frank Ocean
good kid, m.A.A.d city|Kendrick Lamar
AM|Arctic Monkeys
Random Access Memories|Daft Punk
Nothing Was the Same|Drake
1989|Taylor Swift
x|Ed Sheeran
To Pimp a Butterfly|Kendrick Lamar
Currents|Tame Impala
25|Adele
Blonde|Frank Ocean
Lemonade|Beyoncé
ANTI|Rihanna
Views|Drake
÷|Ed Sheeran
DAMN.|Kendrick Lamar
Melodrama|Lorde
Ctrl|SZA
Gang Signs & Prayer|Stormzy
Golden Hour|Kacey Musgraves
Psychodrama|Dave
When We All Fall Asleep, Where Do We Go?|Billie Eilish
IGOR|Tyler, The Creator
Future Nostalgia|Dua Lipa
After Hours|The Weeknd
folklore|Taylor Swift
SOUR|Olivia Rodrigo
Fine Line|Harry Styles
Harry's House|Harry Styles
Renaissance|Beyoncé
Un Verano Sin Ti|Bad Bunny
SOS|SZA
Midnights|Taylor Swift
GUTS|Olivia Rodrigo
brat|Charli xcx
Short n' Sweet|Sabrina Carpenter
Hit Me Hard and Soft|Billie Eilish
The Rise and Fall of Ziggy Stardust and the Spiders from Mars|David Bowie
Tapestry|Carole King
Bat Out of Hell|Meat Loaf
Parallel Lines|Blondie
Brothers in Arms|Dire Straits
Like a Virgin|Madonna
Faith|George Michael
Bad|Michael Jackson
Violator|Depeche Mode
Automatic for the People|R.E.M.
Different Class|Pulp
Spice|Spice Girls
Life Thru a Lens|Robbie Williams
Songs About Jane|Maroon 5
Confessions|Usher
The College Dropout|Kanye West
Late Registration|Kanye West
Back in Black|AC/DC
Fearless|Taylor Swift
Lungs|Florence + The Machine
Sigh No More|Mumford & Sons
Take Care|Drake
Pure Heroine|Lorde
Beyoncé|Beyoncé
In the Lonely Hour|Sam Smith
Purpose|Justin Bieber
Starboy|The Weeknd
Scorpion|Drake
Astroworld|Travis Scott
thank u, next|Ariana Grande
Positions|Ariana Grande
Planet Her|Doja Cat
Mr. Morale & The Big Steppers|Kendrick Lamar
`.trim().split('\n').map(l => { const [t, a] = l.split('|'); return { t: t.trim(), a: a.trim() }; });

/* MusicBrainz year ≠ shipped year, checked by a person: MusicBrainz is right. */
const AGREED = new Set([]);
/* Read by a person after the build (2026-12-09): MusicBrainz's first date is
   sometimes a promo pressing, so its YEAR can be early. Left out, with why. */
const EXCLUDE = new Map([
  ['whatever people say i am that\'s what i\'m not|arctic monkeys', 'released Jan 2006; MusicBrainz first date is a 2005 promo'],
]);

const sleep = ms => new Promise(r => setTimeout(r, ms));
let cache = {}; try { cache = JSON.parse(fs.readFileSync(CACHE, 'utf8')); } catch {}
let lastMb = 0, lastDz = 0;
async function get(url, mb) {
  if (cache[url]) return cache[url];
  for (let i = 0; i < 5; i++) {
    const gap = mb ? 1100 : 130, w = Math.max(0, (mb ? lastMb : lastDz) + gap - Date.now()); if (w) await sleep(w);
    if (mb) lastMb = Date.now(); else lastDz = Date.now();
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
      if (r.status === 503 || r.status === 429) { await sleep(3000); continue; }
      const j = await r.json(); cache[url] = j; return j;
    } catch { await sleep(1500); }
  }
  return null;
}
const fold = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/[’‘`]/g, "'").replace(/&/g, 'and').replace(/^the /, '').replace(/[^a-z0-9÷']+/g, ' ').trim();
const q = s => '"' + String(s).replace(/(["\\/!(){}\[\]^~*?:+-])/g, '\\$1') + '"';

async function firstRelease(t, a) {
  const url = 'https://musicbrainz.org/ws/2/release-group/?fmt=json&limit=25&query=' +
    encodeURIComponent('releasegroup:' + q(t) + ' AND artist:' + q(a) + ' AND primarytype:album');
  const j = await get(url, true);
  const rgs = ((j && j['release-groups']) || []).filter(rg =>
    fold(rg.title) === fold(t) &&
    (rg['artist-credit'] || []).some(c => fold(c.name) === fold(a) || fold((c.artist || {}).name) === fold(a)) &&
    rg['primary-type'] === 'Album' && !(rg['secondary-types'] || []).some(s => /Live|Compilation|Remix|Soundtrack|DJ-mix|Demo/.test(s)) &&
    /^\d{4}/.test(rg['first-release-date'] || ''));
  if (!rgs.length) return null;
  // several groups can share a name (a re-recording, a bootleg): the earliest real album is the original
  rgs.sort((x, y) => (x['first-release-date'] < y['first-release-date'] ? -1 : 1));
  return { date: rgs[0]['first-release-date'], mbid: rgs[0].id };
}
async function deezerArt(t, a) {
  const j = await get('https://api.deezer.com/search/album?limit=15&q=' + encodeURIComponent('artist:"' + a + '" album:"' + t + '"'), false);
  const hit = ((j && j.data) || []).find(x => fold(x.title.replace(/\s*[(\[].*?(deluxe|edition|remaster|expanded|anniversary|version).*?[)\]]/ig, '')) === fold(t) && fold(x.artist.name) === fold(a));
  return hit ? hit.cover_xl : null;
}

const seen = new Set(), rows = [], problems = [];
const all = shipped.map(r => ({ ...r, from: 'pool' })).concat(EXTRA.map(r => ({ ...r, from: 'extra' })));
for (const r of all) {
  const key = fold(r.t) + '|' + fold(r.a);
  if (seen.has(key)) continue; seen.add(key);
  if (EXCLUDE.has(key)) { problems.push('EXCLUDED     ' + r.t + ' — ' + r.a + ': ' + EXCLUDE.get(key)); continue; }
  const fr = await firstRelease(r.t, r.a);
  if (!fr) { problems.push('NO MB MATCH  ' + r.t + ' — ' + r.a); continue; }
  const y = +fr.date.slice(0, 4);
  if (r.y && r.y !== y && !AGREED.has(key)) { problems.push('YEAR DIFFERS ' + r.t + ' — ' + r.a + ': app ' + r.y + ', MusicBrainz ' + fr.date); continue; }
  const art = r.art || await deezerArt(r.t, r.a);
  if (!art) { problems.push('NO ART      ' + r.t + ' — ' + r.a); continue; }
  rows.push([r.t, r.a, fr.date, art.replace(/\/\d+x\d+-/, '/500x500-'), fr.mbid]);
}
fs.writeFileSync(CACHE, JSON.stringify(cache));
rows.sort((x, y) => (x[2] < y[2] ? -1 : 1));
fs.writeFileSync(OUT, JSON.stringify({
  v: 1, built: new Date().toISOString().slice(0, 10),
  source: 'MusicBrainz release-group first-release-date (CC0); covers: Deezer, swapped for Apple under Rights',
  r: rows
}));
const dec = {}; rows.forEach(r => { const d = r[2].slice(0, 3) + '0s'; dec[d] = (dec[d] || 0) + 1; });
console.log(problems.join('\n'));
console.log('\nkept', rows.length, 'of', seen.size, '| by decade', JSON.stringify(dec));
