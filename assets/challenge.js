/* ================================================================
   ARCADE CHALLENGES (1.0.2): asynchronous friend challenges for Guess from
   Tracklist, Higher or Lower and Song Rush.

   The server owns everything that decides a result
   (supabase/migrations/20261213120000_arcade_friend_challenges.sql): only
   friends (mutual follows) can be challenged, the deck is sealed and dealt
   once per player, scores are computed there, a repeat submit returns the
   stored result, ties are draws, 72 h then forfeit/expiry. This file is the
   shared client half, so each game adds hooks rather than a system:

     Challenge.register(game, { play(view, deck, startedAt) })
     Challenge.strip(host, game, { onChallenge(friend) })  start-screen control
     Challenge.pick(game)            friend picker (Social's friends + empty state)
     Challenge.create / start        thin RPC wrappers
     Challenge.save(id, game, r)     snapshot while playing (survives a crash)
     Challenge.submit(id, game, r)   files the result; queued if offline
     Challenge.verdict(host, view)   the result card: both scores and the winner
     Challenge.inbox(game, focusId)  every challenge, Play / Decline

   Silent by rule (no sound). Device-only queue (never synced): a result
   waiting for the network, or a run the app died in, is filed on the next
   launch or when the connection returns. Leaving a run ends it: the
   questions have been seen, so it is never dealt again.
   ================================================================ */
(function () {
  'use strict';
  var Q_KEY = 'vinall_ac_pending';
  var GAMES = {
    tracklist:   { name: 'Guess from Tracklist', short: 'Tracklist', c: 'var(--hue-1, #64D2FF)' },
    higherlower: { name: 'Higher or Lower',      short: 'Higher or Lower', c: 'var(--hue-7, #BF5AF2)' },
    songrush:    { name: 'Song Rush',            short: 'Song Rush', c: 'var(--sr-hue, #FF9F0A)' }
  };
  var SAY = {
    not_friends: 'You can only challenge friends: people you follow who follow you back.',
    blocked: 'You can’t challenge this person.',
    pick_someone_else: 'Pick a friend to challenge.',
    rate_limited: 'That’s a lot of challenges this hour. Try again later.',
    too_many_open: 'You already have three open with them in this game.',
    bad_deck: 'Couldn’t set that challenge up. Try another artist.',
    artist_required: 'Pick an artist first.',
    no_runs: 'That’s your three Higher or Lower runs for today. The challenge keeps until it expires.',
    expired: 'That challenge has expired.',
    declined: 'That challenge was declined.',
    cancelled: 'That challenge was withdrawn.',
    resolved: 'That challenge is already decided.',
    already_played: 'You’ve already played this one.',
    not_found: 'That challenge isn’t available.',
    not_signed_in: 'Sign in to challenge friends.',
    off: 'Couldn’t reach VINALL. Check your connection.'
  };
  var plays = {}, current = null, cache = { at: 0, uid: null, rows: null };

  function E(s) { return window.esc ? esc(s) : String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function $(id) { return document.getElementById(id); }
  function sb() { try { return window.Cloud && Cloud.client && Cloud.client(); } catch (e) { return null; } }
  function on() { try { return !!(window.Cloud && Cloud.isOn && Cloud.isOn()); } catch (e) { return false; } }
  function uid() { try { var u = Cloud.getUser && Cloud.getUser(); return u && u.id; } catch (e) { return null; } }
  function buzz(k) { try { if (window.buzz) window.buzz(k); } catch (e) {} }
  function n(v) { return Math.round(v || 0).toLocaleString('en-GB'); }
  function av(p) { return window.avatarSrc ? avatarSrc(p) : (p && p.avatar_url) || ''; }
  function toast(m, o) { if (window.Social && Social.toast) Social.toast(m, o); else if (window.showToast) showToast(m); }
  function say(code) { return SAY[code] || SAY.off; }
  function report(what, e) { try { if (window.reportIssue) reportIssue('challenge: ' + what, { error: String((e && e.message) || e) }); } catch (x) {} }

  async function rpc(name, args) {
    var c = sb();
    if (!c || !on()) return { error: 'not_signed_in' };
    try {
      var r = await c.rpc(name, args || {});
      if (r.error) { report(name, r.error); return { error: 'off', detail: r.error.message }; }
      return r.data || {};
    } catch (e) { return { error: 'off', detail: String((e && e.message) || e) }; }
  }

  /* ---- the queue --------------------------------------------------------- */
  function qRead() { try { var q = JSON.parse(localStorage.getItem(Q_KEY) || '{}'); return q && typeof q === 'object' ? q : {}; } catch (e) { return {}; } }
  function qWrite(q) { try { if (Object.keys(q).length) localStorage.setItem(Q_KEY, JSON.stringify(q)); else localStorage.removeItem(Q_KEY); } catch (e) {} }
  // While playing: the run so far, so a crash still files something real.
  function save(id, game, result) {
    var q = qRead(); q[id] = { u: uid(), g: game, r: result, live: 1, at: Date.now() }; qWrite(q); current = id;
  }
  function clear(id) { var q = qRead(); delete q[id]; qWrite(q); if (current === id) current = null; }

  async function submit(id, game, result) {
    var q = qRead(); q[id] = { u: uid(), g: game, r: result, at: Date.now() }; qWrite(q);
    if (current === id) current = null;
    var r = await rpc('arcade_challenge_submit', { p_id: id, p_result: result || {} });
    if (r.error === 'off' || r.error === 'not_signed_in') return { queued: true };
    clear(id);
    cache.at = 0;
    paintStrips();
    return r;
  }
  var flushing = false;
  async function flush() {
    if (flushing || !on()) return;
    flushing = true;
    try {
      var q = qRead(), me = uid();
      for (var id in q) {
        if (id === current || q[id].u !== me) continue;
        var e = q[id], res = e.r || {};
        if (e.live) res = Object.assign({}, res, { abandoned: true });
        var r = await rpc('arcade_challenge_submit', { p_id: id, p_result: res });
        if (r.error === 'off') break;
        clear(id);
      }
      cache.at = 0;
    } finally { flushing = false; }
  }
  window.addEventListener('online', function () { flush().then(paintStrips); });
  window.addEventListener('vinall-viewer-change', function () { cache = { at: 0, uid: null, rows: null }; setTimeout(function () { flush().then(paintStrips); }, 1500); });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) flush(); });

  /* ---- RPCs -------------------------------------------------------------- */
  async function create(game, foeId, label, deck) {
    var r = await rpc('arcade_challenge_create', { p_game: game, p_opponent: foeId, p_label: label || null, p_deck: deck });
    cache.at = 0;
    return r;
  }
  // Start: the deck, once. A run already started elsewhere (or one this
  // device died in) is filed with what was saved, never dealt again.
  async function start(id, game) {
    var r = await rpc('arcade_challenge_start', { p_id: id });
    if (r.error === 'in_progress') {
      var e = qRead()[id], res = (e && e.r) || {};
      await submit(id, game, Object.assign({}, res, { abandoned: true }));
      r.say = 'You left that run, so it ended there.' + (e ? '' : ' It scored 0.');
    }
    cache.at = 0;
    return r;
  }
  async function list(force) {
    var me = uid();
    if (!me) return [];
    if (!force && cache.uid === me && cache.rows && Date.now() - cache.at < 15000) return cache.rows;
    await flush();
    var r = await rpc('arcade_challenge_list', { p_game: null });
    if (r.error) return cache.rows || [];
    await (window.loadBlocks ? loadBlocks() : Promise.resolve());
    var rows = (Array.isArray(r) ? r : []).filter(function (x) { return !(window.isBlocked && x.foe && isBlocked(x.foe.id)); });
    cache = { at: Date.now(), uid: me, rows: rows };
    return rows;
  }
  function waiting(rows, game) {
    return rows.filter(function (x) { return x.turn && !x.mine.started && (!game || x.game === game); }).length;
  }

  /* ---- sheet (Social's sheet, its classes) -------------------------------- */
  function sheet() {
    var el = $('ac-sheet');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'ac-sheet'; el.className = 'modal sx-sheet ac-sheet';
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
    el.innerHTML = '<div class="sx-panel"><div class="sx-grab" aria-hidden="true"></div><div id="ac-body"></div></div>';
    document.body.appendChild(el);
    el.addEventListener('click', function (e) { if (e.target === el) closeSheet(); });
    if (window.__watchLayer) __watchLayer(el);
    return el;
  }
  var S = { mode: null, game: null, resolve: null, focus: null };
  function closeSheet() {
    var el = $('ac-sheet'); if (el) el.classList.remove('open');
    if (S.resolve) { var f = S.resolve; S.resolve = null; f(null); }
  }
  function head(title, sub) {
    return '<div class="sx-head"><div class="ac-ic" aria-hidden="true"></div><div class="sx-head-t"><div class="sx-kicker">' + E(sub) + '</div><div class="sx-title">' + E(title) + '</div></div>' +
      '<button class="sx-x" type="button" data-ac="close" aria-label="Close"></button></div>';
  }

  // Pick one friend. Resolves with the friend, or null.
  function pick(game) {
    if (!on()) { if (window.Cloud && Cloud.openAuth) Cloud.openAuth(); return Promise.resolve(null); }
    closeSheet();
    var el = sheet(), g = GAMES[game] || {};
    el.style.setProperty('--ac-c', g.c || 'var(--gold)');
    el.setAttribute('aria-label', 'Challenge a friend');
    S.mode = 'pick'; S.game = game;
    var b = $('ac-body');
    b.innerHTML = head('Challenge a friend', g.name || 'Arcade') + '<div class="sx-scroll"><div class="sx-list"><div class="sx-skel"></div><div class="sx-skel"></div><div class="sx-skel"></div></div></div>';
    el.classList.add('open'); buzz('tap');
    var p = new Promise(function (res) { S.resolve = res; });
    (async function () {
      var friends = null;
      try {
        await (window.loadBlocks ? loadBlocks() : Promise.resolve());
        friends = window.Social && Social.friends ? await Social.friends() : [];
      } catch (e) { report('friends', e); }
      if (S.mode !== 'pick' || !el.classList.contains('open')) return;
      var body;
      if (friends === null) body = '<div class="sx-empty"><p>Couldn’t load your friends. Check your connection and try again.</p></div>';
      else if (!friends.length) body = emptyFriends('Challenge your friends', 'Friends are people you follow who follow you back. Find someone you know, or bring a friend to VINALL.');
      else body = '<p class="sx-hint">You both play the same ' + (game === 'songrush' ? 'artist, for the same minute' : game === 'higherlower' ? 'records, in the same order' : 'five albums and tracks') + '. They have 72 hours.</p>' +
        '<div class="sx-list">' + friends.map(function (f) {
          return '<button type="button" class="sx-row" data-ac="pick" data-id="' + E(f.id) + '"><img class="sx-row-av" src="' + E(av(f)) + '" alt=""><span class="sx-row-n">' + E(f.username) + '</span><span class="ac-row-go">Challenge</span></button>';
        }).join('') + '</div>';
      b.querySelector('.sx-scroll').innerHTML = body;
      b._friends = friends || [];
    })();
    return p;
  }
  function emptyFriends(h, p) {
    return '<div class="sx-empty"><div class="sx-empty-ic" aria-hidden="true"></div><h4>' + E(h) + '</h4><p>' + E(p) + '</p>' +
      '<div class="sx-empty-row"><button class="btn-mini" type="button" data-ac="people">Find people</button><button class="btn-primary" type="button" data-ac="invite">Invite a friend</button></div></div>';
  }

  function ago(t) {
    var ms = Date.parse(t) - Date.now(), h = Math.round(Math.abs(ms) / 3600000);
    return h >= 24 ? Math.round(h / 24) + 'd' : Math.max(h, 1) + 'h';
  }
  function rowHtml(x) {
    var g = GAMES[x.game] || {}, right, sub = (g.short || '') + (x.params && x.params.label && x.game !== 'higherlower' ? ' · ' + x.params.label : '');
    var mine = x.mine || {}, th = x.theirs || {};
    if (x.status === 'pending') {
      if (x.turn && mine.started) right = '<button type="button" class="btn-mini ac-act" data-ac="play" data-id="' + E(x.id) + '">Finish</button>';
      else if (x.turn) right = '<span class="ac-acts">' + (x.role === 'opponent' ? '<button type="button" class="ac-no" data-ac="decline" data-id="' + E(x.id) + '" aria-label="Decline">Decline</button>' : '') +
        '<button type="button" class="btn-primary ac-act" data-ac="play" data-id="' + E(x.id) + '">' + (x.role === 'opponent' ? 'Accept' : 'Play') + '</button></span>';
      else right = '<span class="ac-tag">Waiting · ' + ago(x.expires_at) + ' left</span>';
      sub += x.turn ? (th.done ? ' · they’ve played' : '') : ' · you scored ' + n(mine.score);
    } else if (x.status === 'resolved') {
      right = '<span class="ac-tag ac-' + x.outcome + '">' + (x.outcome === 'won' ? 'Won' : x.outcome === 'lost' ? 'Lost' : 'Draw') + '</span>';
      sub += ' · ' + n(mine.score) + '–' + n(th.score) + ((th.detail && th.detail.forfeit) || (mine.detail && mine.detail.forfeit) ? ' · not played in time' : '');
    } else {
      right = '<span class="ac-tag ac-off">' + (x.status === 'declined' ? 'Declined' : x.status === 'cancelled' ? 'Withdrawn' : 'Expired') + '</span>';
    }
    return '<div class="sx-row ac-row' + (x.turn ? ' ac-turn' : '') + (S.focus === x.id ? ' ac-focus' : '') + '" data-row="' + E(x.id) + '" style="--ac-c:' + (g.c || 'var(--gold)') + '">' +
      '<img class="sx-row-av" src="' + E(av(x.foe)) + '" alt=""><span class="ac-who"><b>' + E((x.foe && x.foe.username) || 'someone') + '</b><small>' + E(sub) + '</small></span>' + right + '</div>';
  }
  async function inbox(game, focusId) {
    if (!on()) { if (window.Cloud && Cloud.openAuth) Cloud.openAuth(); return; }
    closeSheet();
    var el = sheet(), g = GAMES[game] || null;
    el.style.setProperty('--ac-c', g ? g.c : 'var(--gold)');
    el.setAttribute('aria-label', 'Challenges');
    S.mode = 'inbox'; S.game = game || null; S.focus = focusId || null;
    var b = $('ac-body');
    b.innerHTML = head('Challenges', g ? g.name : 'Arcade') + '<div class="sx-scroll"><div class="sx-list"><div class="sx-skel"></div><div class="sx-skel"></div></div></div>' +
      (g ? '<div class="sx-foot"><button type="button" class="sx-send" data-ac="new">Challenge a friend</button></div>' : '');
    el.classList.add('open');
    var rows = await list(true);
    if (S.mode !== 'inbox' || !el.classList.contains('open')) return;
    paintInbox(rows);
  }
  function paintInbox(rows) {
    var b = $('ac-body'); if (!b) return;
    var shown = rows.filter(function (x) { return !S.game || x.game === S.game; });
    var sc = b.querySelector('.sx-scroll');
    if (!shown.length) {
      sc.innerHTML = '<div class="sx-empty"><div class="sx-empty-ic" aria-hidden="true"></div><h4>No challenges yet</h4><p>Challenge a friend and you’ll both play the same round. Highest score wins.</p></div>';
      return;
    }
    var open = shown.filter(function (x) { return x.status === 'pending'; }), done = shown.filter(function (x) { return x.status !== 'pending'; });
    sc.innerHTML = (open.length ? '<div class="sx-label">Open</div><div class="sx-list">' + open.map(rowHtml).join('') + '</div>' : '') +
      (done.length ? '<div class="sx-label">Finished</div><div class="sx-list">' + done.slice(0, 30).map(rowHtml).join('') + '</div>' : '');
    var f = S.focus && sc.querySelector('[data-row="' + S.focus + '"]');
    if (f && f.scrollIntoView) f.scrollIntoView({ block: 'center' });
  }

  async function playRow(id) {
    var rows = cache.rows || [], x = rows.filter(function (r) { return r.id === id; })[0];
    if (!x) return;
    var h = plays[x.game];
    if (!h) return;
    var r = await start(id, x.game);
    if (r.error) {
      toast(r.say || say(r.error));
      if (S.mode === 'inbox') paintInbox(await list(true));
      return;
    }
    S.resolve = null; var el = $('ac-sheet'); if (el) el.classList.remove('open');
    buzz('tap');
    h.play(r.challenge, r.deck, r.started_at, r.remaining);
  }

  document.addEventListener('click', async function (e) {
    var t = e.target.closest && e.target.closest('[data-ac]');
    if (!t || !t.closest('#ac-sheet')) return;
    var a = t.getAttribute('data-ac');
    if (a === 'close') return closeSheet();
    if (a === 'people') { closeSheet(); if (window.Go && Go.people) Go.people(); return; }
    if (a === 'invite') { closeSheet(); if (window.Social && Social.invite) Social.invite(); return; }
    if (a === 'pick') {
      var f = (($('ac-body') || {})._friends || []).filter(function (x) { return x.id === t.dataset.id; })[0];
      var res = S.resolve; S.resolve = null;
      var el = $('ac-sheet'); if (el) el.classList.remove('open');
      buzz('select');
      if (res) res(f || null);
      return;
    }
    if (a === 'new') {
      var g = S.game; closeSheet();
      var h = plays[g]; if (h && h.challenge) h.challenge();
      return;
    }
    if (t.dataset.busy) return;
    t.dataset.busy = '1';
    try {
      if (a === 'play') await playRow(t.dataset.id);
      else if (a === 'decline') {
        var d = await rpc('arcade_challenge_decline', { p_id: t.dataset.id });
        if (d.error) toast(say(d.error)); else buzz('tap');
        paintInbox(await list(true)); paintStrips();
      }
    } finally { delete t.dataset.busy; }
  });

  /* ---- the start-screen control --------------------------------------------
     One quiet row under each game's own start button: "Challenge a friend",
     and a count of challenges waiting on you. Hidden mid-run by the games. */
  var strips = [];
  function strip(host, game, opts) {
    if (!host) return null;
    var el = host.querySelector(':scope > .ac-strip');
    if (!el) {
      el = document.createElement('div');
      el.className = 'ac-strip';
      el.style.setProperty('--ac-c', (GAMES[game] || {}).c || 'var(--gold)');
      el.innerHTML = '<button type="button" class="ac-go"><i class="ac-ic" aria-hidden="true"></i><span>Challenge a friend</span></button>' +
        '<button type="button" class="ac-box" aria-label="Challenges"><span>Challenges</span><b hidden></b></button>';
      host.appendChild(el);
      el.querySelector('.ac-go').addEventListener('click', function () { if (opts && opts.onChallenge) opts.onChallenge(); });
      el.querySelector('.ac-box').addEventListener('click', function () { inbox(game); });
    }
    strips = strips.filter(function (s) { return s.el.isConnected && s.el !== el; });
    strips.push({ el: el, game: game });
    paintStrips();
    return el;
  }
  var paintTok = 0;
  async function paintStrips() {
    strips = strips.filter(function (s) { return s.el.isConnected; });
    if (!strips.length) return;
    var tok = ++paintTok;
    var rows = on() ? await list() : [];
    if (tok !== paintTok) return;
    strips.forEach(function (s) {
      var k = waiting(rows, s.game), bdg = s.el.querySelector('.ac-box b');
      bdg.hidden = !k; bdg.textContent = k ? String(k) : '';
      s.el.querySelector('.ac-box').setAttribute('aria-label', k ? 'Challenges, ' + k + ' waiting on you' : 'Challenges');
    });
  }

  /* ---- the result card ---------------------------------------------------- */
  function verdict(host, x, opts) {
    if (!host) return;
    if (!x) { host.innerHTML = ''; return; }
    var foe = E((x.foe && x.foe.username) || 'them'), mine = x.mine || {}, th = x.theirs || {}, g = GAMES[x.game] || {};
    var unit = (opts && opts.unit) || 'points';
    var headTxt, cls;
    if (x.status === 'resolved') {
      cls = x.outcome; headTxt = x.outcome === 'won' ? 'You beat ' + foe : x.outcome === 'lost' ? foe + ' won' : 'Dead level';
    } else if (opts && opts.queued) {
      cls = 'wait'; headTxt = 'Saved. It’ll send when you’re back online';
    } else {
      cls = 'wait'; headTxt = 'Sent. Waiting for ' + foe;
    }
    host.innerHTML = '<div class="ac-vs ac-' + cls + '" style="--ac-c:' + (g.c || 'var(--gold)') + '">' +
      '<div class="ac-vs-h">' + headTxt + '</div>' +
      '<div class="ac-vs-row"><div class="ac-vs-side ac-me"><small>You</small><b>' + (mine.score == null ? '–' : n(mine.score)) + '</b></div>' +
      '<span class="ac-vs-v" aria-hidden="true">vs</span>' +
      '<div class="ac-vs-side"><small>' + foe + '</small><b>' + (th.score == null ? (th.done ? '✓' : '…') : n(th.score)) + '</b></div></div>' +
      '<div class="ac-vs-f">' + E(x.status === 'resolved' ? (th.detail && th.detail.forfeit ? foe + ' didn’t play in time.' : mine.detail && mine.detail.forfeit ? 'You didn’t play in time.' : unit) : x.role === 'initiator' && !th.done ? 'They have 72 hours. Highest score wins.' : unit) + '</div>' +
      '<button type="button" class="ac-vs-all">All challenges</button></div>';
    host.querySelector('.ac-vs-all').addEventListener('click', function () { inbox(x.game, x.id); });
  }

  function register(game, h) { plays[game] = h; }
  function fail(r) { toast(say(r && r.error)); }

  window.Challenge = {
    GAMES: GAMES, register: register, strip: strip, paintStrips: paintStrips, pick: pick,
    create: create, start: start, save: save, clear: clear, submit: submit, flush: flush,
    list: list, inbox: inbox, verdict: verdict, say: say, fail: fail, emptyFriends: emptyFriends,
    _q: qRead
  };
  // Loaded in <head>, before Cloud exists: file anything left over once it is up.
  // DOM-ready, not 'load': one sleeve that never answers holds 'load' back indefinitely (1.0.2 final).
  document.addEventListener('DOMContentLoaded', function () {
    var go = function () { setTimeout(function () { flush().then(paintStrips); }, 2500); };
    if (window.Cloud && Cloud.ready && Cloud.ready.then) Cloud.ready.then(go, go); else go();
  });
})();
