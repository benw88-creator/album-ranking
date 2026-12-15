// node scripts/comp-claims.selfcheck.mjs
// Achievements claims (1.0.2). Pins what the Malcolm Todd bug was made of:
//  - the artist fold is a mirrored pair: _artistKey (index.html) <-> comp_artist_fold
//    (migration 20261212220000); the vectors are read from scripts/sql-checks/comp-claims.sql,
//    which asserts the SQL side, so one list feeds both;
//  - the page and the nav badge share one grouping (compArtistGroups), and a
//    Completionist claimed under any id the artist has had is claimed;
//  - a failed claim is never redrawn away, and Wallet claims cannot hang or double-send.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const html = fs.readFileSync(path.join(here, '../index.html'), 'utf8');
const shell = fs.readFileSync(path.join(here, '../assets/shell.js'), 'utf8');
const sqlCheck = fs.readFileSync(path.join(here, 'sql-checks/comp-claims.sql'), 'utf8');
const migration = fs.readFileSync(path.join(here, '../supabase/migrations/20261212220000_comp_claim_artist_group.sql'), 'utf8');
let n = 0; const ok = (name, fn) => { try { fn(); n++; } catch (e) { console.error('FAIL', name); throw e; } };

// Pull one top-level `function name(...){...}` out of index.html by brace matching.
function fnSrc(name) {
  const i = html.indexOf('function ' + name + '(');
  assert.ok(i >= 0, 'missing function ' + name);
  let d = 0, j = html.indexOf('{', i);
  for (let k = j; k < html.length; k++) {
    if (html[k] === '{') d++;
    else if (html[k] === '}' && --d === 0) return html.slice(i, k + 1);
  }
  throw new Error('unterminated ' + name);
}

const ctx = { window: {} }; ctx.globalThis = ctx;
vm.runInNewContext(['_artistKey', 'baseAlbumTitle', 'compRatedAlbums', 'compArtistGroups', 'compGroupClaimed', 'compGroupComplete', 'compClaimableCount']
  .map(fnSrc).join('\n') + '\nthis._artistKey=_artistKey;this.baseAlbumTitle=baseAlbumTitle;this.compArtistGroups=compArtistGroups;' +
  'this.compGroupClaimed=compGroupClaimed;this.compClaimableCount=compClaimableCount;', ctx);

ok('artist fold: JS _artistKey gives exactly what the SQL check asserts for comp_artist_fold', () => {
  const re = /comp_artist_fold\((null|'((?:[^']|'')*)')\)\s*<>\s*'((?:[^']|'')*)'/g;
  let m, seen = 0;
  while ((m = re.exec(sqlCheck))) {
    const input = m[1] === 'null' ? null : m[2].replace(/''/g, "'");
    assert.equal(ctx._artistKey(input), m[3].replace(/''/g, "'"), 'vector ' + m[1]);
    seen++;
  }
  assert.ok(seen >= 8, 'expected the shared vectors, found ' + seen);
});

ok('the SQL fold keeps the same steps as _artistKey (NFD, marks, lower, leading the, [a-z0-9])', () => {
  const f = migration.slice(migration.indexOf('function public.comp_artist_fold'), migration.indexOf('function public.comp_title_fold'));
  for (const piece of ['NFD', '[\\u0300-\\u036f]', 'lower(', "'^the\\s+'", "'[^a-z0-9]+'"]) assert.ok(f.includes(piece), piece);
});

ok('baseAlbumTitle folds accents, editions and brackets', () => {
  const b = ctx.baseAlbumTitle;
  assert.equal(b('Café Bleu'), b('Cafe Bleu'));
  assert.equal(b('Lemonade (Deluxe Edition)'), b('Lemonade'));
  assert.equal(b('Blonde [Explicit]'), 'blonde');
  assert.equal(b('Malcolm Todd (still)'), b('Malcolm Todd'));
});

// The owner's Lab crate for Malcolm Todd, as synced (app_state crate_albums_v1).
const MT = {
  '479290625': { name: 'Demos Before Prom', artist: 'Malcolm Todd', artistId: '193142737', score: 97 },
  '567736181': { name: 'Sweet Boy', artist: 'Malcolm Todd', artistId: '', score: 91 },
  '1Dvdo6WBmDQWtvbyRasB7w': { name: 'Shower Shoes', artist: 'Malcolm Todd', artistId: '7eKkW1zo5uzW8kUntiiBvz', score: 97 },
  '2jX6yKrWw9bY7JAYHhhtqZ': { name: 'Sweet Boy', artist: 'Malcolm Todd', artistId: '7eKkW1zo5uzW8kUntiiBvz', score: 89 },
  '2kxdruQ1hg4Kt4mZSRR7I6': { name: 'Malcolm Todd (still)', artist: 'Malcolm Todd', artistId: '7eKkW1zo5uzW8kUntiiBvz', score: 83 },
  '3IKW2jLFBTUGEIwJha62vD': { name: 'Do That Again', artist: 'Malcolm Todd', artistId: '7eKkW1zo5uzW8kUntiiBvz', score: 60 },
  '6IkS2cDHxaYVkJueCPSdFs': { name: 'Malcolm Todd', artist: 'Malcolm Todd', artistId: '7eKkW1zo5uzW8kUntiiBvz', score: 87 },
  'x1': { name: 'Blonde', artist: 'Frank Ocean', artistId: '222', score: 90 },
};
const STUDIO = { '193142737': ['Sweet Boy', 'Malcolm Todd', 'Demos Before Prom', 'Shower Shoes', 'Do That Again'].map(name => ({ name })) };
function world(albums, claims) {
  ctx.loadAlbums = () => albums;
  ctx.studioListFor = id => STUDIO[id] || null;
  ctx.window.Wallet = ctx.Wallet = { claimedMilestone: k => claims[k] != null };
}

ok('one card per artist across catalogue ids; the numeric id leads; id-less rows join by name', () => {
  world(MT, {});
  const g = ctx.compArtistGroups().find(x => x.name === 'Malcolm Todd');
  assert.equal(g.id, '193142737');
  assert.deepEqual([...g.ids].sort(), ['193142737', '7eKkW1zo5uzW8kUntiiBvz']);
  assert.equal(g.rated.length, 7);
  assert.equal(ctx.compArtistGroups().length, 2);
});

ok('Malcolm Todd: paid under the Spotify-era key -> claimed, badge counts 0 (was 1)', () => {
  world(MT, { 'albums:1': 500, 'comp:7eKkW1zo5uzW8kUntiiBvz': 4000 });
  const g = ctx.compArtistGroups().find(x => x.name === 'Malcolm Todd');
  assert.equal(ctx.compGroupClaimed(g), true);
  assert.equal(ctx.compClaimableCount(), 0);
});

ok('a complete, unclaimed artist is counted once; an incomplete one is not', () => {
  world(MT, {});
  assert.equal(ctx.compClaimableCount(), 1);
  const less = { ...MT }; delete less['479290625'];
  world(less, {});
  assert.equal(ctx.compClaimableCount(), 0);
});

ok('a one-album artist, or one album in two editions, is complete but never claimable (server floor: two albums)', () => {
  STUDIO['555'] = [{ name: 'Solo' }];
  world({ a: { name: 'Solo', artist: 'One Act', artistId: '555', score: 70 } }, {});
  assert.equal(ctx.compClaimableCount(), 0);
  world({ a: { name: 'Solo', artist: 'One Act', artistId: '555', score: 70 },
          b: { name: 'Solo (Deluxe Edition)', artist: 'One Act', artistId: 'sp555', score: 70 } }, {});
  assert.equal(ctx.compClaimableCount(), 0);
  delete STUDIO['555'];
  const d = fnSrc('drawCompCard');
  assert.ok(/complete&&payable&&!done\?'<button class="ach-claim" data-kind="comp"/.test(d), 'no Claim button below the floor');
});

ok('unreleased albums (ua-) never join an artist group or make the floor', () => {
  STUDIO['666'] = [{ name: 'Real One' }];
  world({ r1: { name: 'Real One', artist: 'Some Band', artistId: '666', score: 70 },
          'ua-x1': { id: 'ua-x1', name: 'Fake Two', artist: 'Some Band', artistId: '666', score: 70 } }, {});
  const g = ctx.compArtistGroups().find(x => x.name === 'Some Band');
  assert.equal(g.rated.length, 1);
  assert.equal(ctx.compClaimableCount(), 0);
  delete STUDIO['666'];
});

ok('the nav badge uses the shared grouping, not its own copy', () => {
  assert.ok(/compClaimableCount\(\)/.test(shell));
  assert.ok(!/\/\^d\+\$\//.test(shell), 'the broken /^d+$/ is gone');
  assert.ok(!/studioListFor\(g\.id\)/.test(shell), 'no second grouping in shell.js');
  assert.ok(/shell\.js\?v=ach1212a/.test(html) || !/shell\.js\?v=int1212b/.test(html), 'shell.js ?v= bumped');
});

ok('a Completionist claim is not redrawn away the moment it settles', () => {
  const d = fnSrc('drawCompCard');
  assert.ok(!/claimAch\(btn\)\.then/.test(d), 'claimAch(btn).then(drawCompCard) wiped the failure message');
  assert.ok(/done=compGroupClaimed\(a\)/.test(d), 'card claimed-ness uses every id');
});

ok('claimAch: already, timeout and every error path put the button back and say why', () => {
  const c = fnSrc('claimAch');
  assert.ok(/res\.already/.test(c) && /res\.timeout/.test(c));
  assert.ok(/Two discography rewards a day/.test(c), 'the daily cap is said, not "try again"');
  assert.equal((c.match(/btn\.disabled=false;btn\.textContent=was;/g) || []).length, 2, 'both early exits restore the button');
});

ok('Wallet: claims read never caches a failure; one request per key; a timeout; late answers applied', () => {
  const w = html.slice(html.indexOf('let _claims = null;'), html.indexOf('/* One spin of The Draw.'));
  assert.ok(/if \(r\.error\) throw/.test(w), 'supabase {error} is a failure, not an empty claim list');
  assert.ok(!/_claims = \{\};\s*\n\s*if \(!window\.Cloud/.test(w), 'no empty map planted before the read');
  assert.ok(/\.range\(from, from \+ 999\)/.test(w), 'paged past 1000 rows');
  assert.ok(/_claimInFlight\[key\]\) return _claimInFlight\[key\]/.test(w), 'in-flight join');
  assert.ok(/CLAIM_WAIT = 15000/.test(w) && /Promise\.race/.test(w), 'timeout');
  assert.ok(/vinall:claims/.test(w), 'late answer re-renders');
  assert.ok(/_confirmed\[key\]/.test(w), 'a confirmed claim stays claimed when the full read keeps failing');
});

console.log('comp-claims selfcheck: ' + n + ' passed');
