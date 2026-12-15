// Social 1.0.2 live DB test against the Lab project ONLY (obqwjntjlyuawmybkddm).
// Creates throwaway users (or reuses those in sx-users.json), checks every rule.
// Run: LAB_SERVICE_ROLE_KEY=... node scripts/social/social-live.mjs
// (key: `supabase projects api-keys --project-ref obqwjntjlyuawmybkddm`). Delete the
// users afterwards: `node scripts/social/social-live.mjs cleanup`.
import fs from 'node:fs';
import os from 'node:os';
const LAB = 'https://obqwjntjlyuawmybkddm.supabase.co';
if (!LAB.includes('obqwjntjlyuawmybkddm')) throw new Error('Lab only');
const DIR = os.tmpdir() + '/';
const SRK = String(process.env.LAB_SERVICE_ROLE_KEY || '').trim();
if (!SRK) throw new Error('set LAB_SERVICE_ROLE_KEY (Lab project only)');
const ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9icXdqbnRqbHl1YXdteWJrZGRtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTM3MDQ1MTEsImV4cCI6MjEwOTI4MDUxMX0.ZJ2_5OnxyX3abYKuNlQEUtW9PsKVGIgMFZskj20BPK0';
const PW = 'sx-Test-' + 'pw-2026!';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };

async function admin(path, method, body) {
  const r = await fetch(LAB + '/auth/v1/admin/' + path, { method, headers: { apikey: SRK, Authorization: 'Bearer ' + SRK, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return r.json();
}
async function login(email) {
  const r = await fetch(LAB + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: PW }) });
  const j = await r.json(); if (!j.access_token) throw new Error('login ' + JSON.stringify(j)); return j;
}
function api(tok) {
  const h = { apikey: ANON, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json', Prefer: 'return=representation' };
  return {
    rpc: async (fn, args) => { const r = await fetch(LAB + '/rest/v1/rpc/' + fn, { method: 'POST', headers: h, body: JSON.stringify(args || {}) }); const t = await r.text(); let j; try { j = JSON.parse(t); } catch (e) { j = t; } return { status: r.status, data: r.ok ? j : null, error: r.ok ? null : j }; },
    get: async (path) => { const r = await fetch(LAB + '/rest/v1/' + path, { headers: h }); return { status: r.status, data: await r.json() }; },
    post: async (path, body) => { const r = await fetch(LAB + '/rest/v1/' + path, { method: 'POST', headers: h, body: JSON.stringify(body) }); return { status: r.status, data: await r.text() }; },
    patch: async (path, body) => { const r = await fetch(LAB + '/rest/v1/' + path, { method: 'PATCH', headers: h, body: JSON.stringify(body) }); return { status: r.status, data: await r.text() }; },
    del: async (path) => { const r = await fetch(LAB + '/rest/v1/' + path, { method: 'DELETE', headers: h }); return { status: r.status }; },
  };
}

const usersFile = DIR + 'sx-users.json';
let users = fs.existsSync(usersFile) ? JSON.parse(fs.readFileSync(usersFile)) : null;
if (!users) {
  const tag = Math.random().toString(36).slice(2, 7);
  users = {};
  for (const k of ['a', 'b', 'c']) {
    const email = `sx-${k}-${tag}@example.com`;
    const u = await admin('users', 'POST', { email, password: PW, email_confirm: true });
    if (!u.id) throw new Error('create ' + JSON.stringify(u));
    users[k] = { id: u.id, email, username: `sx${k}_${tag}` };
  }
  fs.writeFileSync(usersFile, JSON.stringify(users, null, 1));
}
const S = {};
for (const k of Object.keys(users)) {
  const s = await login(users[k].email); users[k].session = s; S[k] = api(s.access_token);
  const pr = await S[k].post('profiles?on_conflict=id', { id: users[k].id, username: users[k].username });
  if (pr.status >= 300) { const pp = await S[k].patch('profiles?id=eq.' + users[k].id, { username: users[k].username }); if (pp.status >= 300) console.log('profile', k, pr.status, pr.data, pp.status, pp.data); }
}
fs.writeFileSync(usersFile, JSON.stringify(users, null, 1));
const A = users.a.id, B = users.b.id, C = users.c.id;
const album = { kind: 'album', id: '302127', name: 'Discovery', artist: 'Daft Punk' };
const album2 = { kind: 'album', id: '103248', name: 'Random Access Memories', artist: 'Daft Punk' };
const song = { kind: 'song', id: '3135556', name: 'Harder, Better, Faster, Stronger', artist: 'Daft Punk', album: 'Discovery', album_id: '302127' };

if (process.argv[2] === 'cleanup') {
  for (const k of Object.keys(users)) { await S[k].rpc('delete_my_data'); await admin('users/' + users[k].id, 'DELETE'); }
  fs.unlinkSync(usersFile); console.log('test users deleted'); process.exit(0);
}
if (process.argv[2] === 'setup-only') {
  for (const [x, y] of [['a', 'b'], ['b', 'a']]) await S[x].post('follows', { follower_id: users[x].id, following_id: users[y].id });
  console.log('users ready'); process.exit(0);
}

// clean slate between runs
for (const k of ['a', 'b', 'c']) { await S[k].del('follows?follower_id=eq.' + users[k].id); await S[k].del('blocks?blocker_id=eq.' + users[k].id); await S[k].del('notifications?user_id=eq.' + users[k].id); }

let r = await S.a.rpc('social_send', { p_kind: 'reco', p_to: [B], p_item: album, p_note: 'love' });
ok(r.data && r.data.skipped && r.data.skipped[B] === 'not_friends', 'not friends yet: refused (' + JSON.stringify(r.data || r.error) + ')');
await S.a.post('follows', { follower_id: A, following_id: B });
r = await S.a.rpc('social_send', { p_kind: 'reco', p_to: [B], p_item: album, p_note: 'love' });
ok(r.data && r.data.skipped[B] === 'not_friends', 'one-way follow is not a friendship');
await S.b.post('follows', { follower_id: B, following_id: A });
r = await S.a.rpc('social_friends');
ok(Array.isArray(r.data) && r.data.some((p) => p.id === B) && !r.data.some((p) => p.id === C), 'social_friends lists B, not C');

r = await S.a.rpc('social_send', { p_kind: 'reco', p_to: [B], p_item: album, p_note: 'love' });
ok(r.data && r.data.sent.includes(B), 'reco sent to friend');
r = await S.a.rpc('social_send', { p_kind: 'reco', p_to: [B], p_item: { ...album, id: 'x', name: 'DISCOVERY ' }, p_note: null });
ok(r.data && r.data.skipped[B] === 'already', 'duplicate (folded name) refused');
r = await S.a.rpc('social_send', { p_kind: 'reco', p_to: [B], p_item: album2, p_note: 'hello' });
ok(r.error, 'free-text note refused');
r = await S.a.rpc('social_send', { p_kind: 'rate', p_to: [B, A, C], p_item: album2, p_note: 'verdict' });
ok(r.data && r.data.sent.length === 1 && r.data.skipped[C] === 'not_friends', 'rate ask: friend yes, self ignored, stranger refused');
r = await S.a.rpc('social_send', { p_kind: 'rate', p_to: [B], p_item: song, p_note: 'verdict' });
ok(r.data && r.data.sent.includes(B), 'song rate ask sent');

r = await S.b.get('social_asks?select=id,kind,item_kind,status,item,note&order=created_at');
ok(r.data.length === 3, 'B reads 3 asks addressed to them');
ok(r.data.every((x) => !('art' in (x.item || {}))), 'no artwork stored in asks');
const askReco = r.data.find((x) => x.kind === 'reco'), askAlbum = r.data.find((x) => x.kind === 'rate' && x.item_kind === 'album'), askSong = r.data.find((x) => x.item_kind === 'song');
r = await S.a.get('social_asks?select=id');
ok(Array.isArray(r.data) && r.data.length === 0, 'sender cannot read the table directly');
r = await S.c.get('social_asks?select=id');
ok(Array.isArray(r.data) && r.data.length === 0, 'a stranger reads nothing');
r = await S.a.post('social_asks', { kind: 'rate', sender_id: A, recipient_id: B, item_kind: 'album', item_key: 'x|y', item: {} });
ok(r.status >= 400, 'direct insert refused (' + r.status + ')');

r = await S.b.get('notifications?select=type,data,actor_id&order=created_at');
const types = r.data.map((n) => n.type);
ok(types.includes('suggestion') && types.filter((t) => t === 'rate_ask').length === 2, 'B notified: suggestion + 2 rate_ask (' + types.join(',') + ')');
const sug = r.data.find((n) => n.type === 'suggestion');
ok(sug && sug.data.note === 'love' && sug.data.ask_id && sug.data.username === users.a.username, 'suggestion carries note key, ask id, sender name');

r = await S.b.rpc('social_decline', { p_id: askAlbum.id });
ok(r.data && r.data.ok, 'B declines the album ask');
r = await S.a.rpc('social_sent');
const seen = (r.data || []).find((x) => x.id === askAlbum.id);
ok(seen && seen.status === 'pending' && seen.score == null, 'sender never learns of a decline');
r = await S.a.get('notifications?select=type&user_id=eq.' + A);
ok(!r.data.some((n) => n.type === 'rate_done'), 'decline sends no notification');
r = await S.a.rpc('social_send', { p_kind: 'rate', p_to: [B], p_item: album2, p_note: 'verdict' });
ok(r.data && r.data.skipped[B] === 'already', 're-asking within 30 days refused');

r = await S.c.rpc('social_answer', { p_id: askSong.id, p_score: 8 });
ok(r.error, 'someone else cannot answer');
r = await S.b.rpc('social_answer', { p_id: askSong.id, p_score: 11 });
ok(r.error, 'song score above 10 refused');
r = await S.b.rpc('social_answer', { p_id: askSong.id, p_score: 8 });
ok(r.data && r.data.ok, 'B answers the song ask with 8');
r = await S.b.rpc('social_answer', { p_id: askSong.id, p_score: 3 });
ok(r.data && !r.data.ok && r.data.score === 8, 'answering twice keeps the first verdict');
r = await S.a.get('notifications?select=type,data&type=eq.rate_done');
ok(r.data.length === 1 && r.data[0].data.score === 8 && r.data[0].data.item.name === song.name, 'A gets one rate_done with 8');
r = await S.b.rpc('social_answer', { p_id: askReco.id, p_score: 91 });
ok(r.data && r.data.ok, 'B rates the recommendation: 91');
r = await S.a.rpc('social_sent');
ok((r.data || []).some((x) => x.id === askReco.id && x.status === 'done' && x.score === 91), 'social_sent shows the done verdict');

await S.b.post('blocks', { blocker_id: B, blocked_id: A });
r = await S.a.rpc('social_send', { p_kind: 'reco', p_to: [B], p_item: { kind: 'album', id: '1', name: 'Homework', artist: 'Daft Punk' } });
ok(r.data && r.data.skipped[B] === 'blocked', 'blocked: refused');
r = await S.a.rpc('social_friends');
ok(!(r.data || []).some((p) => p.id === B), 'blocked friend leaves the picker');
await S.b.del('blocks?blocker_id=eq.' + B);

r = await S.a.rpc('social_send', { p_kind: 'reco', p_to: Array.from({ length: 21 }, () => B), p_item: album });
ok(r.error, 'more than 20 recipients refused');

console.log(fails ? fails + ' FAILED' : 'ALL PASS');
process.exit(fails ? 1 : 0);
