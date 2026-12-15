// Replay data model (assets/rx/rx-data.js): invariants every page relies on.
// node scripts/rx-data.selfcheck.mjs
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ctx = { console, Date, Math, JSON, Promise, setTimeout };
ctx.window = ctx; ctx.globalThis = ctx;
vm.createContext(ctx);
for (const f of ['assets/replay-core.js', 'assets/rx/rx-data.js']) vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });
const D = ctx.RxData;
let fails = 0;
function ok(c, m) { if (!c) { fails++; console.log('FAIL', m); } }
const DAY = 864e5;
const Y = 2026, start = new Date(Y, 0, 1).getTime(), end = new Date(Y + 1, 0, 1).getTime();
function day(i) { const d = new Date(start + i * DAY); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }

function invariants(M, tag) {
  const s = M.topSongs; for (let i = 1; i < s.length; i++) ok(s[i - 1].plays >= s[i].plays, tag + ': songs ranked by plays (' + s[i - 1].plays + ' before ' + s[i].plays + ')');
  const a = M.topAlbums; for (let i = 1; i < a.length; i++) ok(a[i - 1].ms >= a[i].ms, tag + ': albums ranked by time');
  if (M.guessSongs) ok(M.guessSongs.answer.every((x, i) => x === M.topSongs[i]), tag + ': song guess answer = top five');
  if (M.guessAlbums) ok(M.guessAlbums.answer.every((x, i) => x === M.topAlbums[i]), tag + ': album guess answer = top three');
  const h = M.heads.find((x) => x.k === 'song'); if (h) ok(h.big === M.topSongs[0].name && h.val.replace(/\D/g, '') === String(M.topSongs[0].plays), tag + ': summary song = #1 with the same plays');
  const sumDay = M.byDayMs.reduce((x, y) => x + y, 0); ok(sumDay === M.ms, tag + ': days add up to the total');
  const sumMon = M.months.reduce((x, y) => x + y.ms, 0); ok(sumMon === M.ms, tag + ': months add up to the total');
  ok(Math.round(M.ms / 60000) === M.minutes, tag + ': minutes = ms / 60000');
  if (M.universe.fresh != null) ok(M.universe.fresh <= M.universe.total, tag + ': fresh ≤ total');
  if (M.genres.length) ok(Math.abs(M.genres.reduce((x, g) => x + g.share, 0) - 1) < 1e-9, tag + ': genre shares sum to 1');
  ok(!/NaN|undefined/.test(JSON.stringify(M, (k, v) => (typeof v === 'number' && !isFinite(v) ? 'NaN' : v))), tag + ': no NaN/undefined');
  ok(M.critic.community === null || typeof M.critic.community === 'number', tag + ': community is real or absent');
}

// 1 demo
const demo = await D.demo(Y);
const MD = D.compute(demo);
invariants(MD, 'demo');
ok(MD.universe.discoveryValid && MD.universe.fresh > 0 && MD.universe.fresh < MD.universe.total, 'demo: some, not all, artists new');
ok(MD.critic.community === null, 'demo: no invented community average');

// 2 one song in three spellings across days is ONE song (the importer's k), and outranks a song with fewer plays
const rows = [];
for (let i = 0; i < 40; i++) {
  rows.push({ day: day(i), k: 'artistx|safeword', artist: 'Artist X', track: i % 3 === 0 ? 'Safeword' : i % 3 === 1 ? 'Safeword - Remastered 2020' : 'Safeword (feat. Y)', album: 'Words', plays: 5, ms: 5 * 200000 });
  rows.push({ day: day(i), k: 'artistz|other', artist: 'Artist Z', track: 'Other', album: 'Other LP', plays: 6, ms: 6 * 180000 });
  for (let j = 0; j < 8; j++) rows.push({ day: day(i), k: 'a' + j + '|t' + j, artist: 'Act ' + j, track: 'Track ' + j, album: 'LP ' + j, plays: 1 + (j % 3), ms: (1 + (j % 3)) * 190000 });
}
const albums = { a1: { id: 'a1', name: 'Words (Deluxe Edition)', artist: 'Artist X', year: '2020', genre: 'Indie Rock', score: 88, history: [{ s: 88, t: start + 5 * DAY }] } };
for (let j = 0; j < 6; j++) albums['b' + j] = { id: 'b' + j, name: 'LP ' + j, artist: 'Act ' + j, year: '2019', genre: j % 2 ? 'Electronic' : 'Jazz', score: 60 + j * 6, history: [{ s: 60 + j * 6, t: start + (j + 1) * DAY }] };
const live = { input: { albums, songs: {}, liked: {} }, rows, demo: false, from: start, to: end, name: '', summary: { data_from: day(0), data_to: day(39), new_artist_count: 10, new_artists: [] } };
const ML = D.compute(live);
invariants(ML, 'live');
const sw = ML.topSongs.find((t) => /Safeword/.test(t.name));
ok(sw && sw.plays === 200, 'versions of one song merge to 200 plays (got ' + (sw && sw.plays) + ')');
ok(ML.topSongs[0].plays === 240 && ML.topSongs[0].name === 'Other', 'the 240-play song is #1, ahead of 200');
ok(ML.topSongs.filter((t) => /Safeword/.test(t.name)).length === 1, 'Safeword appears once');
ok(ML.topAlbums.find((a) => a.name === 'Words').score === 88, 'a Deluxe Edition rating matches the plain album');
// history starts with the period: no discovery claim at all
ok(ML.universe.fresh === null && !ML.universe.discoveryValid, 'no discovery claim without earlier history');
ok(!ML.worlds.some((w) => w.why.some((x) => /new to you/.test(x))), 'no world reason claims discoveries');
ok(!ML.dna.axes.some((a) => a.k === 'Discovery'), 'DNA leaves out Discovery without history');
// with history from years before, the server's count is used
const ML2 = D.compute(Object.assign({}, live, { summary: { data_from: '2021-03-01', data_to: day(39), new_artist_count: 3, new_artists: [{ artist: 'Act 1' }, { artist: 'Act 2' }, { artist: 'Act 3' }] } }));
ok(ML2.universe.fresh === 3 && ML2.universe.total === 10, 'discovery from the server: 3 of 10');
// a real community figure only above the minimum
ok(D.compute(Object.assign({}, live, { community: { avg: 71.234, n: 12 } })).critic.community === null, 'community under n=30 is ignored');
ok(D.compute(Object.assign({}, live, { community: { avg: 71.234, n: 400 } })).critic.community === 71.2, 'community from the server is used');
// period ends at the last day of data, so minutes a day are not diluted
ok(ML.days === 40, 'perDay counts the 40 days that have data (got ' + ML.days + ')');

// 3 sparse: a handful of ratings, no listening
const MS = D.compute({ input: { albums: { x: albums.a1 }, songs: {}, liked: {} }, rows: [], demo: false, from: start, to: end, name: '' });
invariants(MS, 'sparse');
ok(!MS.hasListening && MS.topSongs.length === 0 && MS.minutes === 0, 'sparse: nothing invented');

// 4 live paging: ordered by (day, k), every row fetched once even when the order of equal days is unstable
const all = []; for (let i = 0; i < 2600; i++) all.push({ day: day(i % 30), k: 'k' + String(i).padStart(5, '0'), artist: 'A' + (i % 50), track: 'T' + i, album: '', plays: 1, ms: 60000 });
function fakeClient() {
  return {
    from() {
      const st = { order: [], head: false, lo: null, hi: null };
      const b = {
        select(cols, o) { if (o && o.head) st.head = true; return b; },
        gte(c, v) { st.lo = v; return b; }, lt(c, v) { st.hi = v; return b; },
        order(c) { st.order.push(c); return b; },
        range(a, z) {
          let rs = all.slice();
          if (st.order.join() === 'day,k') rs.sort((x, y) => (x.day < y.day ? -1 : x.day > y.day ? 1 : x.k < y.k ? -1 : 1));
          else rs.sort((x, y) => (x.day < y.day ? -1 : x.day > y.day ? 1 : Math.random() - 0.5));
          return Promise.resolve({ data: rs.slice(a, z + 1), error: null });
        },
        then(res) { return Promise.resolve(st.head ? { count: all.length, error: null } : { data: [], error: null }).then(res); }
      };
      return b;
    },
    rpc() { return Promise.resolve({ data: { data_from: day(0), data_to: day(29), new_artist_count: 0, new_artists: [] }, error: null }); }
  };
}
ctx.Cloud = { client: fakeClient, getUser: () => ({ id: 'u', user_metadata: {} }) };
ctx.localStorage = { getItem: () => null };
const src = await D.live(Y);
ok(src.rows.length === 2600 && new Set(src.rows.map((r) => r.k)).size === 2600, 'live paging: 2600 rows, none twice, none lost');
ok(!src.truncated, 'live paging: not truncated');

console.log(fails ? fails + ' failed' : 'rx-data selfcheck: all passed');
process.exit(fails ? 1 : 0);
