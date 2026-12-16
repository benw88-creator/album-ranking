// /api/push — turns a notification row into a push on every device its
// recipient has switched them on for.
//
// GET  → { key } the VAPID public key, which the browser needs to subscribe.
// POST → { table: 'notifications' | 'messages', id } from the database
//        trigger (..._20261004100000_push.sql), which fires on every insert.
//
// THERE IS NO SHARED SECRET, AND THAT IS DELIBERATE. The route takes an id and
// nothing else, then reads the row itself with the service role. It sends only
// a row that exists, is under ten minutes old, and has not been pushed — and it
// claims the row (pushed_at) in the same UPDATE that reads it, so a replay or a
// retry finds it already claimed. Somebody calling this by hand can at most
// deliver a real notification to its real recipient a few seconds early. A
// secret would have to live in two places (Vercel and a database table) and
// would be the thing that silently stopped matching.
//
// 1.0.2: the same row also goes to every iPhone its recipient registered
// (push_devices, APNs via _apns.js), and before anything is sent the route
// applies the recipient's notify_prefs: a category switched off sends nothing
// (the row stays in the in-app list); inside quiet hours, in the device's own
// time zone, a push arrives silently (APNs `passive`, web `silent`). At most
// PUSH_HOURLY pushes an hour reach one person; the rest wait in the app.
//
// Env: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT,
//      APNS_KEY, APNS_KEY_ID, APNS_TEAM_ID (either transport may be absent),
//      SUPABASE_SERVICE_ROLE_KEY, optional SUPABASE_URL.

import { cors } from './_cors.js';
import { sendPush } from './_webpush.js';
import { apnsConfig, sendApns } from './_apns.js';
import { safeArt } from './share.js';

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://cqfxyebejpkyhswolrwi.supabase.co';
const FRESH_MS = 10 * 60 * 1000;
const PUSH_HOURLY = 12;

// Which switch in Settings > Notifications governs a type. `null` = always
// sent (safety notices about your own reports and posts).
const CATEGORY = {
  follow: 'friends',
  blitz_challenge: 'challenges', blitz_turn: 'challenges', blitz_result: 'challenges',
  arcade_challenge: 'challenges', arcade_turn: 'challenges', arcade_result: 'challenges',
  bid_war_challenge: 'challenges', bid_war_turn: 'challenges', bid_war_result: 'challenges',
  score_beaten: 'scores',
  suggestion: 'ratings', rate_ask: 'ratings', rate_done: 'ratings', rated_too: 'ratings', review_like: 'ratings',
  reach_paid: 'achievements', badge: 'achievements',
  report_update: null, content_removed: null, report_new: null,
};
export function categoryOf(type) { return Object.prototype.hasOwnProperty.call(CATEGORY, type) ? CATEGORY[type] : 'friends'; }

// Hour (0-23) in an IANA zone; Europe/London if the zone is unknown.
export function hourIn(tz, now = new Date()) {
  try { return parseInt(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: tz || 'Europe/London' }).format(now), 10) % 24; }
  catch (e) { return hourIn('Europe/London', now); }
}
// Quiet hours wrap midnight when from > to (22 -> 8). from === to: no quiet hours.
export function isQuiet(prefs, tz, now = new Date()) {
  // No row yet = the defaults: quiet hours on, 22:00 to 08:00.
  if (prefs && prefs.quiet_on === false) return false;
  const from = prefs?.quiet_from ?? 22, to = prefs?.quiet_to ?? 8, h = hourIn(tz, now);
  if (from === to) return false;
  return from < to ? (h >= from && h < to) : (h >= from || h < to);
}

const GAME_NAMES = { blitz: 'Cover Fire', drop: 'Daily Drop', earworm: 'Earworm', higherlower: 'Higher or Lower', millionaire: 'Music Millionaire', imposter: 'Imposter', tracklist: 'Guess from Tracklist', year: 'Guess the Year', songrush: 'Song Rush' };
const n0 = (v) => Math.round(Number(v) || 0).toLocaleString('en-GB');

function sb(path, opts = {}) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return fetch(SUPABASE_URL + '/rest/v1/' + path, {
    ...opts,
    headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', Prefer: 'return=representation', ...(opts.headers || {}) },
  });
}

const NOTES = { love: 'You\u2019ll love this', you: 'Made me think of you', loud: 'Play it loud', trust: 'Trust me on this one', night: 'One for late at night', verdict: 'I need your verdict' };

// What the lock screen says. Plain text: a push has no HTML.
export function compose(n) {
  const d = n.data || {}, who = d.username || 'Someone';
  const it = d.item || {};
  // Only data.item, which guard_client_notification rebuilds and filters: a
  // client-written data.album reached any user's lock screen as free text (2026-12-15).
  const album = it;
  const albumUrl = album.id ? '/?album=' + encodeURIComponent(album.id) + '&n=' + encodeURIComponent(album.name || '') + '&ar=' + encodeURIComponent(album.artist || '') : '/';
  // 1.0.2: every tap goes through the row itself (?notif=<id>), so the app
  // routes it with Go.notif, the same code as a tap in the in-app list, and
  // RLS decides: a phone now signed in to another account opens nothing.
  const via = n.id ? '/?notif=' + encodeURIComponent(n.id) : null;
  const out = composeType(n, d, who, it, album, albumUrl);
  if (via && out.url !== via) out.url = via;
  return out;
}

function composeType(n, d, who, it, album, albumUrl) {
  // 1.0.2 final (owner): the title is a short label that fits one line on any
  // iPhone (~30 characters before iOS cuts it); who, the record, the artist and
  // the details go in the body, which wraps to four lines. Names never sit in
  // the title, so a long username or record name cannot push the point off it.
  const rec = (x) => (x.name || 'a record') + (x.artist ? ' by ' + x.artist : '');
  const game = GAME_NAMES[d.game] || 'the Arcade';
  const via = n.id ? '/?notif=' + encodeURIComponent(n.id) : '/';
  switch (n.type) {
    case 'follow': return { title: 'New follower', body: who + ' followed you.', url: '/?u=' + encodeURIComponent(n.actor_id || '') };
    // Social 1.0.2: the note is one of a fixed set (no free text: DMs were
    // removed for child safety), mirrored in assets/social.js NOTES.
    case 'suggestion': return d.kind === 'list'
      ? { title: 'New recommendation', body: who + ' shared a list with you' + (it.name ? ': ' + it.name : '') + '.', url: via }
      : { title: 'New recommendation', body: who + ' recommended ' + rec(it) + '.' + (NOTES[d.note] ? ' “' + NOTES[d.note] + '”' : ''), url: via };
    case 'rate_ask': return { title: 'Your verdict, please', body: who + ' wants your verdict on ' + rec(it) + '.', url: via };
    case 'rate_done': return {
      title: d.ask_kind === 'reco' ? 'Recommendation rated' : 'Verdict in',
      body: who + ' gave ' + (it.name || 'it') + ' ' + n0(d.score) + (d.kind === 'song' ? '/10' : '/100') + '.', url: via };
    case 'rated_too': return {
      title: 'You both rated this',
      body: who + ' gave ' + rec(album) + ' ' + n0(d.score) + '.' + (d.yours != null ? ' You gave it ' + n0(d.yours) + '.' : ''),
      url: albumUrl + '#reviews', image: safeArt(album.art) || undefined };
    case 'review_like': return { title: 'Review liked', body: who + ' liked your review of ' + rec(album) + '.', url: albumUrl + '#reviews' };
    case 'blitz_challenge': return { title: 'Cover Fire challenge', body: who + ' challenged you to Cover Fire.', url: '/' };
    case 'blitz_turn': return { title: 'Your turn', body: who + ' scored ' + n0(d.score) + ' in Cover Fire. Your go.', url: '/' };
    case 'blitz_result': return { title: 'Cover Fire result', body: d.outcome === 'won' ? 'You beat ' + who + '.' : d.outcome === 'lost' ? who + ' beat you.' : 'You and ' + who + ' tied.', url: '/' };
    // 1.0.2 friend challenges: the link opens that challenge in the Arcade.
    case 'arcade_challenge': return { title: 'New challenge',
      body: who + ' challenged you to ' + (GAME_NAMES[d.game] || 'a game') + (d.label && d.game !== 'higherlower' ? ' (' + d.label + ')' : '') + '. 72 hours to play.', url: '/' };
    case 'arcade_turn': return { title: 'Your turn', body: who + ' has played ' + game + '. Your go.', url: '/' };
    case 'arcade_result': return { title: 'Challenge result',
      body: d.outcome === 'won' ? 'You beat ' + who + ' at ' + game + ', ' + n0(d.mine) + ' to ' + n0(d.theirs) + '.'
          : d.outcome === 'lost' ? who + ' beat you at ' + game + ', ' + n0(d.theirs) + ' to ' + n0(d.mine) + '.'
          : 'You and ' + who + ' tied at ' + game + ', ' + n0(d.mine) + ' each.', url: '/' };
    case 'bid_war_challenge': return { title: 'Search Snipe challenge', body: who + ' challenged you to a Search Snipe.', url: '/' };
    case 'bid_war_turn': return { title: 'Your turn', body: who + ' has played your Search Snipe. Your move.', url: '/' };
    case 'bid_war_result': return { title: 'Search Snipe result', body: d.outcome === 'won' ? 'You beat ' + who + '.' : d.outcome === 'lost' ? who + ' beat you.' : 'You and ' + who + ' ended level.', url: '/' };
    case 'report_update': return { title: 'Report reviewed', body: d.outcome === 'actioned' ? 'Thanks for your report. We took action.' : 'Thanks for your report. We reviewed it and left it up.', url: '/' };
    case 'content_removed': return { title: 'Post removed', body: 'A moderator removed something you posted.' + (d.note ? ' ' + d.note : '') + ' To appeal, email vinall.support@gmail.com.', url: '/' };
    case 'report_new': return { title: 'New report to review', body: d.reason || '', url: '/?u=' + encodeURIComponent(n.user_id || '') };
    case 'score_beaten': return { title: 'Score beaten',
      body: who + ' beat your ' + (GAME_NAMES[d.game] || 'Arcade') + ' score' + (d.artist_label ? ' for ' + d.artist_label : '') + ', ' + n0(d.score) + ' to your ' + n0(d.yours) + '.', url: '/' };
    case 'reach_paid': return { title: 'Reach reward', body: 'A friend joined with your code. +' + n0(d.award) + ' Discs.', url: '/' };
    case 'badge': return d.badge === 'critic'
      ? { title: 'You’re a Top Critic', body: 'For a hundred records rated with care. It’s on your profile.', url: '/' }
      : { title: 'New badge', body: 'It’s on your profile.', url: '/' };
    default: return { title: 'VINALL', body: who + ' sent you something new.', url: '/' };
  }
}

export default async function handler(req, res) {
  if (cors(req, res)) return;
  const keys = { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY };
  const apns = apnsConfig();
  if (req.method === 'GET') {
    res.setHeader('Cache-Control', 'public, s-maxage=3600');
    res.status(keys.publicKey ? 200 : 503).json({ key: keys.publicKey || null });
    return;
  }
  if (req.method !== 'POST') { res.status(405).json({ error: 'GET or POST' }); return; }
  const web = !!(keys.publicKey && keys.privateKey);
  if ((!web && !apns) || !process.env.SUPABASE_SERVICE_ROLE_KEY) { res.status(503).json({ error: 'push not configured' }); return; }

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  const table = body && body.table, id = body && String(body.id || '');
  if (!/^(notifications|messages)$/.test(table || '') || !/^[\w-]{1,64}$/.test(id)) { res.status(400).json({ error: 'bad request' }); return; }

  // Claim it: one UPDATE that only matches an unpushed row.
  const since = new Date(Date.now() - FRESH_MS).toISOString();
  const claim = await sb(table + '?id=eq.' + encodeURIComponent(id) + '&pushed_at=is.null&created_at=gte.' + encodeURIComponent(since),
    { method: 'PATCH', body: JSON.stringify({ pushed_at: new Date().toISOString() }) });
  const rows = claim.ok ? await claim.json() : [];
  const row = rows && rows[0];
  if (!row) { res.status(200).json({ sent: 0, why: 'not found, stale or already pushed' }); return; }

  let to, msg, cat = 'friends';
  if (table === 'messages') {
    to = row.recipient_id;
    const p = await sb('profiles?select=username&id=eq.' + row.sender_id).then(r => r.ok ? r.json() : []);
    const who = (p[0] && p[0].username) || 'Someone';
    msg = { title: who, body: String(row.body || '').slice(0, 140), url: '/?dm=' + row.sender_id, tag: 'dm-' + row.sender_id };
  } else {
    to = row.user_id;
    cat = categoryOf(row.type);
    // data.username is written by the sending client; the lock screen shows the
    // actor's real name instead, so nobody can push under somebody else's.
    if (row.actor_id) {
      const p = await sb('profiles?select=username&id=eq.' + row.actor_id).then(r => r.ok ? r.json() : []);
      row.data = { ...(row.data || {}), username: (p[0] && p[0].username) || 'Someone' };
    }
    msg = compose(row);
    msg.tag = 'n-' + row.id;
    msg.nid = row.id;
    msg.thread = cat || 'vinall';
  }

  const [prefRows, subs, devices, recent] = await Promise.all([
    sb('notify_prefs?select=off,quiet_on,quiet_from,quiet_to&user_id=eq.' + to).then(r => r.ok ? r.json() : []),
    web ? sb('push_subscriptions?select=endpoint,p256dh,auth&user_id=eq.' + to).then(r => r.ok ? r.json() : []) : [],
    apns ? sb('push_devices?select=token,env,bundle,tz&user_id=eq.' + to).then(r => r.ok ? r.json() : []) : [],
    table === 'notifications' && cat
      ? sb('notifications?select=id&user_id=eq.' + to + '&pushed_at=gte.' + encodeURIComponent(new Date(Date.now() - 3600e3).toISOString()), { headers: { Prefer: 'count=exact', Range: '0-0' } })
          .then(r => parseInt(String(r.headers.get('content-range') || '').split('/')[1], 10) || 0).catch(() => 0)
      : 0,
  ]);
  const prefs = prefRows[0] || null;
  if (cat && prefs && Array.isArray(prefs.off) && prefs.off.includes(cat)) { res.status(200).json({ sent: 0, why: 'category off: ' + cat }); return; }
  if (cat && recent > PUSH_HOURLY) { res.status(200).json({ sent: 0, why: 'hourly cap' }); return; }

  let sent = 0;
  const report = { web: [], apns: [] };
  await Promise.all(subs.map(async (s) => {
    try {
      const quiet = isQuiet(prefs, 'Europe/London');
      const st = await sendPush({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, quiet ? { ...msg, silent: true } : msg, keys, process.env.VAPID_SUBJECT);
      report.web.push(st);
      if (st === 404 || st === 410) await sb('push_subscriptions?endpoint=eq.' + encodeURIComponent(s.endpoint), { method: 'DELETE' });
      else if (st >= 200 && st < 300) sent++;
    } catch (e) { report.web.push(0); /* one dead device is not a failed push */ }
  }));
  if (devices.length) {
    try {
      const results = await sendApns(devices.map(d => ({ ...d, passive: cat !== null && isQuiet(prefs, d.tz) })), msg, apns);
      for (const r of results) {
        report.apns.push({ status: r.status, apnsId: r.apnsId, reason: r.reason });
        if (r.status === 200) sent++;
        if (r.gone) await sb('push_devices?token=eq.' + encodeURIComponent(r.token), { method: 'DELETE' });
      }
    } catch (e) { report.apns.push({ status: 0, reason: 'send failed' }); }
  }
  // `sent` counts what Apple / the push service ACCEPTED. Nobody can know more.
  res.status(200).json({ sent, accepted: report });
}
