/* ================================================================
   CHAIN REACTION (1.0.2): get from one artist to another through real
   collaborations.

   Start at one artist, name somebody they have made a track with, then
   somebody THAT artist has made a track with, until you reach the target.
   Every link shows the track that proves it.

   NOTHING IS MADE UP. assets/chain-graph.json is built by
   scripts/arcade/build-chain-graph.mjs from Deezer's own credits: two
   artists are linked only when Deezer credits both artist ids on the same
   track (remixes, live cuts and compilations never count). The client
   validates every move against that file, so a move is accepted only with
   a track to show for it. A real collaboration the file does not hold is
   answered honestly ("not on record here"), never invented.

   ONLY SOLVABLE PUZZLES. A puzzle is a start and a target at an exact
   shortest distance found by breadth-first search over the same graph,
   so every puzzle has a verified solution of known length (par). Easy is
   2 links, Medium 3, Hard 4. Endpoints come from the best-known artists
   so you can always picture where you are going.

   ONE STEP CLOSER. After every link the game shows the true number of
   links still needed from where you stand (BFS from the target). A link
   can take you further away; the readout says so.

   SCORING. 1,000 for a chain at par, -250 for each link over par, -100 a
   wrong guess, -200 a hint, -50 an undo; a solved chain is worth at least
   100. Three wrong guesses or par + 3 links and the chain breaks.

   Silent; haptics through window.buzz; motion only on wrappers.
   ================================================================ */
(function () {
  'use strict';
  var K = window.ArcadeKit; if (!K) return;
  var DATA_URL = '/assets/chain-graph.json?v=1';
  var KEY = 'chain';
  var ST = K.store('vinall_chain_v1');
  var esc = K.esc, fold = K.fold;
  var LEVELS = { easy: { par: 2, label: 'Easy' }, medium: { par: 3, label: 'Medium' }, hard: { par: 4, label: 'Hard' } };
  var STRIKES = 3, SLACK = 3;

  var G = null;        // { names, fans, folds, adj: [Map j->edge], edges, art, famous }
  var S = null, sheet = null, distCache = {};

  /* ---- the graph -------------------------------------------------------- */
  function load() {
    if (G) return Promise.resolve(G);
    return K.data(DATA_URL).then(function (j) {
      var n = j.a.length, adj = []; for (var i = 0; i < n; i++) adj.push(new Map());
      j.e.forEach(function (e, k) { adj[e[0]].set(e[1], k); adj[e[1]].set(e[0], k); });
      var order = j.a.map(function (_, i) { return i; }).sort(function (x, y) { return j.a[y][2] - j.a[x][2]; });
      G = {
        names: j.a.map(function (a) { return a[0]; }), fans: j.a.map(function (a) { return a[2]; }),
        folds: j.a.map(function (a) { return [fold(a[0])].concat(a[3] ? [fold(a[3])] : []); }),
        adj: adj, edges: j.e, art: j.art,
        famous: order.slice(0, 140).filter(function (i) { return adj[i].size >= 3; })
      };
      return G;
    });
  }
  function dist(from) {     // BFS from one artist, cached
    if (distCache[from]) return distCache[from];
    var d = new Int16Array(G.names.length).fill(-1), q = [from]; d[from] = 0;
    for (var h = 0; h < q.length; h++) { var x = q[h]; G.adj[x].forEach(function (_, y) { if (d[y] < 0) { d[y] = d[x] + 1; q.push(y); } }); }
    return (distCache[from] = d);
  }
  function edge(a, b) { var k = G.adj[a].get(b); return k == null ? null : G.edges[k]; }
  function artUrl(e) { return e && e[4] ? G.art.replace('{h}', e[4]) : ''; }
  /* a shortest path from `from` to the target, walking down the target's distance map */
  function path(from, to, rnd) {
    var d = dist(to), out = [from], x = from;
    if (d[from] < 0) return null;
    while (x !== to) {
      var next = []; G.adj[x].forEach(function (_, y) { if (d[y] === d[x] - 1) next.push(y); });
      next.sort(function (p, q) { return G.fans[q] - G.fans[p]; });
      x = next[rnd ? Math.floor(rnd() * Math.min(3, next.length)) : 0]; out.push(x);
    }
    return out;
  }
  function puzzle(level, rnd) {
    var par = LEVELS[level].par, F = G.famous;
    for (var tries = 0; tries < 400; tries++) {
      var a = F[Math.floor(rnd() * F.length)], d = dist(a);
      var cands = F.filter(function (b) { return d[b] === par; });
      if (!cands.length) continue;
      var b = cands[Math.floor(rnd() * cands.length)];
      var sol = path(a, b, rnd);
      if (sol && sol.length - 1 === par) return { a: a, b: b, par: par, sol: sol };   // verified: a real chain of exactly par links
    }
    return null;
  }

  /* ---- the run ---------------------------------------------------------- */
  function newRun(mode, level) {
    var today = K.day(), rnd = K.rng(K.seed('cr|' + (mode === 'daily' ? today : Date.now() + ':' + Math.random())));
    if (mode === 'daily') level = 'medium';
    var p = puzzle(level, rnd);
    if (!p) return false;
    S = { mode: mode, level: level, day: today, a: p.a, b: p.b, par: p.par, sol: p.sol,
      chain: [p.a], links: [], strikes: 0, hints: 0, undos: 0, over: false, won: false, t0: Date.now() };
    return true;
  }
  function cur() { return S.chain[S.chain.length - 1]; }
  function left() { return dist(S.b)[cur()]; }
  function score() {
    if (!S.won) return 0;
    var used = S.links.length;
    return Math.max(100, 1000 - 250 * Math.max(0, used - S.par) - 100 * S.strikes - 200 * S.hints - 50 * S.undos);
  }

  /* ---- painting --------------------------------------------------------- */
  function ensure() {
    if (sheet) return sheet;
    sheet = K.sheet({ id: 'chainreaction', cls: 'cr', label: 'Chain Reaction', onClose: paintCard });
    sheet.root.addEventListener('click', onClick);
    sheet.root.addEventListener('input', onInput);
    sheet.root.addEventListener('keydown', onKey);
    sheet.root.addEventListener('submit', function (e) { e.preventDefault(); });
    return sheet;
  }
  function open() {
    ensure(); sheet.open(); K.buzz('soft');
    if (!G) sheet.paint('<div class="cr-wait"><i></i></div>');
    load().then(function () { if (S && !S.over) paintPlay(true); else paintIntro(); }, function () {
      sheet.paint(top('') + '<div class="cr-empty"><h2>Can’t reach the artists</h2><p>Check your connection and try again.</p><button class="cr-go" data-cr="retry">Try again</button></div>', true);
    });
  }
  function top(right) {
    return '<div class="cr-top"><button class="cr-x" data-cr="close" aria-label="Close"><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></button>' +
      '<span class="cr-brand">Chain Reaction</span><span class="cr-topr">' + (right || '') + '</span></div>';
  }
  function stats() { var s = ST.get(); s.daily = s.daily || {}; s.best = s.best || {}; return s; }
  function paintIntro() {
    var s = stats(), t = s.daily[K.day()];
    sheet.paint(top('') +
      '<div class="cr-intro">' +
        '<div class="cr-hero" aria-hidden="true"><b>Dua Lipa</b><i></i><b>Elton John</b><i></i><b>?</b></div>' +
        '<h1 class="cr-h1">Link two artists<br>through the records<br>they made together.</h1>' +
        '<p class="cr-lede">Name someone your artist has a track with, then someone <em>they’ve</em> worked with, until you reach the target. Every link needs a real collaboration. Fewer links score more.</p>' +
        '<button class="cr-mode cr-daily" data-cr="daily"><span class="cr-k">Daily chain</span><b>' + (t ? (t.won ? t.links + ' links · ' + t.score.toLocaleString('en-GB') : 'Chain broke') : 'Today’s puzzle') + '</b>' +
          '<small>' + (t ? 'Played. A new one at midnight.' : 'Par 3. Same puzzle for everybody.') + (s.streak ? ' · Streak ' + s.streak : '') + '</small></button>' +
        '<div class="cr-levels">' + Object.keys(LEVELS).map(function (k) {
          return '<button class="cr-mode" data-cr="practice" data-l="' + k + '"><span class="cr-k">' + LEVELS[k].label + '</span><b>Par ' + LEVELS[k].par + '</b><small>' + (s.best[k] ? 'Best ' + s.best[k].toLocaleString('en-GB') : 'Practice') + '</small></button>';
        }).join('') + '</div>' +
        '<p class="cr-fine">Collaborations from Deezer’s track credits: both artists credited on the same track. Every puzzle has a checked solution.</p>' +
      '</div>', true);
  }
  function pips(n) { var o = ''; for (var i = 0; i < Math.min(n, 8); i++) o += '<i></i>'; return o; }
  function nodeHtml(i, cls) { return '<li class="cr-node ' + (cls || '') + '"><b>' + esc(G.names[i]) + '</b></li>'; }
  function linkHtml(e, cls) {
    var art = artUrl(e);
    return '<li class="cr-link ' + (cls || '') + '"><span class="cr-wire" aria-hidden="true"></span><span class="cr-via">' +
      (art ? '<span class="cr-sl"><img alt="" decoding="async" src="' + esc(art) + '" onload="this.classList.add(\'ld\')" onerror="this.remove()"></span>' : '') +
      '<span class="cr-viatx"><small>on</small> ' + esc(e[2]) + '</span></span></li>';
  }
  function chainHtml(fresh) {
    var out = [];
    S.chain.forEach(function (n, k) {
      if (k > 0) out.push(linkHtml(S.links[k - 1], fresh && k === S.chain.length - 1 ? 'cr-fresh' : ''));
      out.push(nodeHtml(n, (k === 0 ? 'cr-start' : '') + (fresh && k === S.chain.length - 1 ? ' cr-fresh' : '') + (S.won && n === S.b ? ' cr-target cr-hit' : '')));
    });
    return out.join('');
  }
  function goalHtml() {
    if (S.won) return '';
    var l = left();
    return '<div class="cr-goal"><span class="cr-gap" aria-hidden="true"></span><div class="cr-goalbox"><small>Target</small><b>' + esc(G.names[S.b]) + '</b>' +
      '<span class="cr-left" id="cr-left"><span class="cr-pips">' + pips(l) + '</span>' + (l === 1 ? 'One link away' : l + ' links away') + '</span></div></div>';
  }
  function hud() {
    var used = S.links.length, max = S.par + SLACK;
    return '<div class="cr-hud"><span><small>Links</small><b>' + used + '<em>/' + max + '</em></b></span><span><small>Par</small><b>' + S.par + '</b></span>' +
      '<span><small>Misses</small><b class="cr-strikes">' + [0, 1, 2].map(function (k) { return '<i class="' + (k < S.strikes ? 'on' : '') + '"></i>'; }).join('') + '</b></span></div>';
  }
  function paintPlay(enter, fresh) {
    sheet.paint(top('<span class="cr-pill">' + (S.mode === 'daily' ? 'Daily' : LEVELS[S.level].label) + '</span>') + hud() +
      '<div class="cr-scroll" id="cr-scroll"><ol class="cr-chain" id="cr-chain">' + chainHtml(fresh) + '</ol>' + goalHtml() + '</div>' +
      '<form class="cr-ask" autocomplete="off" onsubmit="return false">' +
        '<div class="cr-sugg" id="cr-sugg" role="listbox"></div>' +
        '<p class="cr-msg" id="cr-msg" aria-live="polite"></p>' +
        '<label class="cr-field"><span class="cr-q">Who has <b>' + esc(G.names[cur()]) + '</b> made a track with?</span>' +
        '<input id="cr-in" type="text" inputmode="search" enterkeyhint="go" autocapitalize="words" autocorrect="off" spellcheck="false" placeholder="Search artists" aria-autocomplete="list" aria-controls="cr-sugg"></label>' +
        '<div class="cr-tools"><button type="button" class="cr-tool" data-cr="undo"' + (S.links.length ? '' : ' disabled') + '>Undo</button>' +
        '<button type="button" class="cr-tool" data-cr="hint">Hint</button><button type="button" class="cr-tool" data-cr="giveup">Give up</button></div>' +
      '</form>', enter);
    var sc = document.getElementById('cr-scroll'); if (sc) sc.scrollTop = sc.scrollHeight;
    if (S.links.length) K.sleeves(S.links.map(function (e) { return { album: e[5] || e[2], name: e[5] || e[2], artist: G.names[e[0]], art: artUrl(e) }; }));
  }
  function msg(text, kind) {
    var m = document.getElementById('cr-msg'); if (!m) return;
    m.className = 'cr-msg ' + (kind || ''); m.textContent = text;
    if (kind && !K.calm()) { m.classList.remove('cr-pop'); void m.offsetWidth; m.classList.add('cr-pop'); }
  }

  /* ---- search ----------------------------------------------------------- */
  var sugg = [], hi = 0;
  function search(q) {
    q = fold(q); if (!q) return [];
    var inChain = {}; S.chain.forEach(function (i) { inChain[i] = 1; });
    var out = [];
    for (var i = 0; i < G.names.length; i++) {
      if (inChain[i]) continue;
      var best = 9;
      G.folds[i].forEach(function (f) {
        if (f === q) best = Math.min(best, 0);
        else if (f.indexOf(q) === 0) best = Math.min(best, 1);
        else if ((' ' + f).indexOf(' ' + q) >= 0) best = Math.min(best, 2);
        else if (q.length >= 3 && f.replace(/ /g, '').indexOf(q.replace(/ /g, '')) >= 0) best = Math.min(best, 3);
      });
      if (best < 9) out.push([best, i]);
    }
    out.sort(function (x, y) { return x[0] - y[0] || G.fans[y[1]] - G.fans[x[1]]; });
    return out.slice(0, 6).map(function (x) { return x[1]; });
  }
  function paintSugg() {
    var box = document.getElementById('cr-sugg'); if (!box) return;
    box.innerHTML = sugg.map(function (i, k) { return '<button type="button" role="option" class="cr-opt' + (k === hi ? ' on' : '') + '" data-cr="pick" data-i="' + i + '">' + esc(G.names[i]) + '</button>'; }).join('');
    box.classList.toggle('open', sugg.length > 0);
  }
  function onInput(e) {
    if (e.target.id !== 'cr-in' || !S || S.over) return;
    sugg = search(e.target.value); hi = 0; paintSugg();
    var q = fold(e.target.value);
    if (q.length >= 3 && !sugg.length) msg('Not in this game’s artists. Try another name.', '');
    else msg('', '');
  }
  function onKey(e) {
    if (e.target.id !== 'cr-in') return;
    if (e.key === 'ArrowDown' && sugg.length) { e.preventDefault(); hi = (hi + 1) % sugg.length; paintSugg(); }
    else if (e.key === 'ArrowUp' && sugg.length) { e.preventDefault(); hi = (hi - 1 + sugg.length) % sugg.length; paintSugg(); }
    else if (e.key === 'Enter') { e.preventDefault(); if (sugg.length) attempt(sugg[hi]); }
    else if (e.key === 'Escape') { sugg = []; paintSugg(); }
  }

  /* ---- moves ------------------------------------------------------------ */
  function attempt(i) {
    if (!S || S.over) return;
    var from = cur(), e = edge(from, i), before = left();
    if (!e) {
      S.strikes++;
      K.buzz('bad');
      var inp = document.getElementById('cr-in');
      if (inp && !K.calm()) inp.parentNode.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-7px)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(-3px)' }, { transform: 'none' }], { duration: 340, easing: 'ease-out' });
      if (S.strikes >= STRIKES) { msg('No track with ' + G.names[from] + ' and ' + G.names[i] + ' on record. Three misses: the chain broke.', 'bad'); return setTimeout(function () { finish(false); }, K.calm() ? 300 : 1100); }
      paintHud();
      msg('No track with ' + G.names[from] + ' and ' + G.names[i] + ' on record here. ' + (STRIKES - S.strikes) + ' miss' + (STRIKES - S.strikes === 1 ? '' : 'es') + ' left.', 'bad');
      if (inp) inp.select();
      return;
    }
    S.chain.push(i); S.links.push(e); sugg = [];
    if (i === S.b) { S.won = true; K.buzz('big'); paintPlay(false, true); celebrate(); return setTimeout(function () { finish(true); }, K.calm() ? 300 : 1300); }
    var now = left();
    K.buzz(now < before ? 'good' : 'press');
    paintPlay(false, true);
    msg(now < before ? 'Linked. One step closer.' : now === before ? 'Linked, but no closer.' : 'Linked, but further away.', now < before ? 'good' : 'warn');
    if (S.links.length >= S.par + SLACK) { msg('Out of links: the chain broke.', 'bad'); setTimeout(function () { finish(false); }, K.calm() ? 300 : 1100); return; }
    var inp2 = document.getElementById('cr-in'); if (inp2) inp2.focus({ preventScroll: true });
  }
  function paintHud() { var h = sheet.stage.querySelector('.cr-hud'); if (h) h.outerHTML = hud(); }
  function celebrate() {
    if (K.calm()) return;
    sheet.stage.querySelectorAll('.cr-node, .cr-link').forEach(function (el, k) {
      el.animate([{ opacity: 1 }, { opacity: .55 }, { opacity: 1 }], { duration: 360, delay: k * 55, easing: 'ease-out' });
    });
  }
  function undo() {
    if (!S || S.over || !S.links.length) return;
    S.chain.pop(); S.links.pop(); S.undos++; K.buzz('soft'); paintPlay(false); msg('Took the last link back.', '');
  }
  function hint() {
    if (!S || S.over) return;
    if (!K.allow('cr.hints')) return;   // Unlimited seam: always allowed today
    var p = path(cur(), S.b), next = p && p[1];
    if (next == null) return;
    S.hints++; K.buzz('tap');
    msg('Try ' + G.names[next] + '.', 'hint');
    var inp = document.getElementById('cr-in'); if (inp) { inp.value = G.names[next]; sugg = search(inp.value); hi = 0; paintSugg(); }
  }

  function finish(won) {
    if (S.over) return;
    S.over = true; S.won = won;
    var sc = score(), s = stats(), newBest = false;
    if (S.mode === 'daily' && !s.daily[S.day]) {
      s.daily[S.day] = { won: won, links: S.links.length, score: sc };
      var y = new Date(Date.parse(S.day + 'T12:00:00Z') - 864e5).toISOString().slice(0, 10);
      s.streak = won ? ((s.daily[y] && s.daily[y].won) ? (s.streak || 0) + 1 : 1) : 0;
      Object.keys(s.daily).sort().slice(0, -14).forEach(function (d) { delete s.daily[d]; });
    }
    if (won) {
      s.solved = (s.solved || 0) + 1;
      if (S.links.length === S.par && !S.hints) s.perfect = (s.perfect || 0) + 1;
      if (S.mode !== 'daily' && sc > (s.best[S.level] || 0)) { s.best[S.level] = sc; newBest = true; }
    }
    ST.set(s);
    if (window.notePlay) try { notePlay(KEY, { score: sc }); } catch (e) {}
    K.buzz(won ? (newBest ? 'big' : 'good') : 'press');
    var perfect = won && S.links.length === S.par && !S.hints;
    var best = S.sol.map(function (i) { return esc(G.names[i]); }).join(' <i>→</i> ');
    var html = '<div class="cr-end" role="status">' +
      '<span class="cr-k">' + (won ? (perfect ? 'Perfect chain' : 'Chain complete') : 'Chain broke') + '</span>' +
      '<b class="cr-end-score" id="cr-end-score">0</b>' +
      '<p class="cr-end-sub">' + (won ? S.links.length + ' link' + (S.links.length === 1 ? '' : 's') + ' · par ' + S.par : 'Par was ' + S.par) + (newBest ? ' · <em>New best</em>' : '') + '</p>' +
      (!perfect ? '<p class="cr-end-sol"><small>A shortest chain</small>' + best + '</p>' : '') +
      '<div class="cr-end-row"><button class="cr-go" data-cr="again">' + (S.mode === 'daily' ? 'Practice' : 'Next chain') + '</button>' +
      '<button class="cr-ghost" data-cr="share">' + esc((window.Native && Native.hand) || 'Share') + '</button></div>' +
      '<button class="cr-link-btn" data-cr="menu">All modes</button></div>';
    var old = sheet.stage.querySelector('.cr-end'); if (old) old.remove();
    var ask = sheet.stage.querySelector('.cr-ask'); if (ask) ask.remove();
    sheet.stage.insertAdjacentHTML('beforeend', html);
    K.countTo(document.getElementById('cr-end-score'), sc, 800);
    paintCard();
  }
  function shareText() {
    var d = S.day.split('-'), M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    var row = S.links.map(function () { return '🔗'; }).join('') + (S.won ? '🎯' : '💥');
    return 'VINALL Chain Reaction' + (S.mode === 'daily' ? ' · ' + (+d[2]) + ' ' + M[+d[1] - 1] : ' · ' + LEVELS[S.level].label) + '\n' +
      G.names[S.a] + ' → ' + G.names[S.b] + '\n' + row + (S.won ? ' ' + S.links.length + '/' + S.par + ' · ' + score().toLocaleString('en-GB') : '') + '\n' + ((window.Native && Native.host) || location.host);
  }

  function onClick(e) {
    var b = e.target.closest('[data-cr]'); if (!b) return;
    var k = b.dataset.cr;
    if (k === 'close') return sheet.close();
    if (k === 'retry') return open();
    if (k === 'menu') { S = null; return paintIntro(); }
    if (k === 'daily' || k === 'practice' || k === 'again') {
      var mode = k === 'daily' ? 'daily' : 'practice', level = b.dataset.l || (S && S.mode !== 'daily' ? S.level : 'medium');
      if (mode === 'practice' && !K.allow('cr.practice')) return;   // Unlimited seam: always allowed today
      K.buzz('press');
      if (!newRun(mode, level)) return;
      paintPlay(true);
      var inp = document.getElementById('cr-in'); if (inp && !(window.Native && Native.on)) inp.focus({ preventScroll: true });
      return;
    }
    if (k === 'pick') return attempt(+b.dataset.i);
    if (k === 'undo') return undo();
    if (k === 'hint') return hint();
    if (k === 'giveup') {
      var go = function () { finish(false); };
      if (window.ask) ask({ title: 'Give up this chain?', body: 'You’ll see a shortest chain.', confirm: 'Give up', cancel: 'Keep going' }).then(function (y) { if (y) go(); });
      else go();
      return;
    }
    if (k === 'share') { if (window.handOff) handOff(b, { text: shareText() }); }
  }

  function paintCard() {
    var el = document.getElementById('chain-card-status'); if (!el) return;
    var s = stats(), t = s.daily[K.day()];
    el.textContent = t ? (t.won ? 'Today: ' + t.links + ' links' : 'Today: chain broke') : (s.streak ? 'Streak ' + s.streak : '');
  }
  K.wire('chain-card', open);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', paintCard); else paintCard();

  window.ChainReaction = {
    open: open,
    _test: {
      load: load, state: function () { return S; }, attempt: function (name) { var i = G.names.indexOf(name); return attempt(i); },
      edge: function (a, b) { return !!edge(G.names.indexOf(a), G.names.indexOf(b)); },
      puzzle: function (level, seed) { var p = puzzle(level, K.rng(seed)); return p && { a: G.names[p.a], b: G.names[p.b], par: p.par, sol: p.sol.map(function (i) { return G.names[i]; }) }; },
      dist: function (a, b) { return dist(G.names.indexOf(b))[G.names.indexOf(a)]; },
      search: function (q) { return search(q).map(function (i) { return G.names[i]; }); }
    }
  };
})();
