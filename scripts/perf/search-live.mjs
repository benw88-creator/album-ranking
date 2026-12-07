// Live Apple-build search benchmark (1.0.1 build 5): desktop WebKit, ?rights=apple, real iTunes Search API,
// /api/catalogue?path=hints answered by the real route handler (live Deezer). Apple allows ~20 calls/min/IP:
// the run is paced and takes a few minutes. Usage (repo root):
//   PORT=5411 node scripts/perf/search-live.mjs > out.json
import { webkit } from 'playwright';
import { spawn } from 'node:child_process';
import path from 'node:path'; import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PORT = +process.env.PORT || 5411;
export const Q = [
  ["don't be dumb", 'album', /^don'?t be dumb$/i, /a\$ap rocky/i],
  ['nit', 'album', /^nitrous$/i, /don toliver/i],
  ['nitr', 'album', /^nitrous$/i, /don toliver/i],
  ['blonde', 'album', /^blonde$/i, /frank ocean/i],
  ['in rainbows', 'album', /^in rainbows/i, /radiohead/i],
  ['astrowor', 'album', /^astroworld$/i, /travis scott/i],
  ['brat', 'album', /^brat$/i, /charli/i],
  ['rumours', 'album', /^rumours/i, /fleetwood mac/i],
  ['kendrick damn', 'album', /^damn/i, /kendrick/i],
  ['short n sweet', 'album', /^short n'? ?sweet/i, /sabrina/i],
  ['blinding lig', 'track', /^blinding lights$/i, /weeknd/i],
  ['espresso', 'track', /^espresso$/i, /sabrina/i],
  ['bohemian', 'track', /^bohemian rhapsody/i, /queen/i],
  ['sicko', 'track', /^sicko mode/i, /travis scott/i],
];
const srv = spawn(process.execPath, [path.join(root, 'scripts/serve.mjs')], { env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 700));
const handler = (await import(path.join(root, 'api/catalogue.js'))).default;
const browser = await webkit.launch();
const page = await browser.newPage();
await page.route('**/api/catalogue?path=hints*', async (route) => {
  const u = new URL(route.request().url()), query = Object.fromEntries(u.searchParams);
  const out = await new Promise((done) => {
    const res = { h: {}, c: 200, setHeader(k, v) { this.h[k] = v; }, status(c) { this.c = c; return this; }, json(o) { done({ c: this.c, o }); }, end() { done({ c: this.c, o: {} }); } };
    handler({ method: 'GET', query, headers: { origin: 'http://127.0.0.1:' + PORT } }, res);
  });
  route.fulfill({ status: out.c, json: out.o });
});
await page.goto(`http://127.0.0.1:${PORT}/?rights=apple`);
await page.waitForFunction(() => window.Rights && Rights.ON, null, { timeout: 15000 });
const results = [];
for (const [q, type, t, a] of Q) {
  const t0 = Date.now();
  const r = await page.evaluate(async ({ q, type }) => {
    const res = await fetch('/api/catalogue?path=search&type=' + type + '&limit=10&q=' + encodeURIComponent(q), { priority: 'high' });
    const j = await res.json(); const list = type === 'album' ? (j.albums && j.albums.items) || [] : (j.tracks && j.tracks.items) || [];
    return list.map((x) => (x.name + ' — ' + ((x.artists && x.artists[0] && x.artists[0].name) || '')));
  }, { q, type });
  const pos = r.findIndex((s) => { const [ti, ar] = s.split(' — '); return t.test(ti) && a.test(ar); });
  results.push({ q, type, pos: pos < 0 ? null : pos + 1, ms: Date.now() - t0, top3: r.slice(0, 3) });
  console.error(`${q.padEnd(18)} ${type.padEnd(5)} pos ${pos < 0 ? '-' : pos + 1}  ${Date.now() - t0}ms  ${r.slice(0, 3).join(' | ')}`);
}
console.log(JSON.stringify(results, null, 1));
await browser.close(); srv.kill();
