// Artwork coverage audit. Run BEFORE and AFTER any catalogue/artwork change and compare.
//
//   node art-audit.mjs <sample.json> [out.json]
//
// The sample is a private export of real records (kind, id, name, artist, art); it is never committed
// (this repo is public). Produce it from the Lab project, e.g.
//   select distinct on (...) kind, item_id as id, data->>'name' as name, data->>'artist' as artist, data->>'art' as art
//   from public.ratings where kind in ('album','song') ...
//
// For every record it reports: where the artwork lives (apple / deezer / spotify / other / EMPTY), what kind of id the
// record carries, and whether the image URL actually answers with an image right now (HEAD, then a ranged GET).
// It never rewrites anything and sends no user data beyond the artwork URL it was asked to fetch.
import fs from 'node:fs';

const [, , samplePath, outPath] = process.argv;
if (!samplePath) { console.error('usage: node art-audit.mjs <sample.json> [out.json]'); process.exit(2); }
const rows = JSON.parse(fs.readFileSync(samplePath, 'utf8'));

const host = u => !u ? 'EMPTY' : /mzstatic\.com/.test(u) ? 'apple' : /dzcdn|deezer/.test(u) ? 'deezer' : /scdn\.co|spotify/.test(u) ? 'spotify' : u.startsWith('/') ? 'local' : 'other';
const idType = id => !id ? 'none' : /^am\d+$/.test(id) ? 'am' : /^\d+$/.test(id) ? 'numeric(deezer)' : /^[A-Za-z0-9]{22}$/.test(id) ? 'spotify-b62' : /^cs_/.test(id) ? 'custom' : 'other';

async function live(u) {
  if (!u || u.startsWith('/')) return { ok: false, why: u ? 'local' : 'empty' };
  const t = ms => AbortSignal.timeout(ms);
  try {
    let r = await fetch(u, { method: 'HEAD', signal: t(10000), redirect: 'follow' });
    if (r.status === 405 || r.status === 403) r = await fetch(u, { headers: { Range: 'bytes=0-1023' }, signal: t(10000) });
    const ct = r.headers.get('content-type') || '';
    return { ok: r.ok && /^image\//.test(ct), status: r.status, ct };
  } catch (e) { return { ok: false, why: String(e && e.name || e) }; }
}

const out = [];
let at = 0;
await Promise.all(Array.from({ length: 8 }, async () => {
  while (at < rows.length) {
    const r = rows[at++];
    const l = await live(r.art);
    out.push({ kind: r.kind, host: host(r.art), id: idType(r.id), ok: l.ok, status: l.status || l.why || '', name: r.name, artist: r.artist });
  }
}));

const tally = {};
for (const o of out) { const k = `${o.kind} | ${o.host} | ${o.id}`; (tally[k] ||= { n: 0, ok: 0 }); tally[k].n++; if (o.ok) tally[k].ok++; }
console.log('kind | artwork host | id type            n   resolves');
for (const [k, v] of Object.entries(tally).sort()) console.log(k.padEnd(44), String(v.n).padStart(4), String(v.ok).padStart(6));
const total = out.length, good = out.filter(o => o.ok).length;
console.log(`TOTAL ${total}   resolves ${good} (${(100 * good / total).toFixed(1)}%)   empty ${out.filter(o => o.host === 'EMPTY').length}   broken ${out.filter(o => o.host !== 'EMPTY' && !o.ok).length}`);
if (outPath) fs.writeFileSync(outPath, JSON.stringify(out, null, 1));
