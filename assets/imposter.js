/* ================================================================
   THE IMPOSTER (1.0.2, Lab). Four names; three share a real connection, one
   does not. Find it before the clock runs out. A run ends at the first miss.

   Puzzles: window.ImposterBank (assets/imposter-data.js, generated from
   scripts/arcade/imposter-bank.mjs and fact-checked). Text only: no artwork,
   no previews. The connection and a one-line fact for every name are shown
   after each answer.

   Scoring mirrors game_score('imposter'): only the streak is sent; the server
   recomputes. Round i (0-based) is drawn from tier min(4, 1 + i/4) and is
   worth 100 x tier x min(5, 1 + i/3). Keep SCORE() and the SQL in step.

   VINALL Unlimited seam (contract docs/handover/ENTITLEMENTS-1.02.md on
   archive/1.02-lab-main): the only perk is Untimed practice (no clock, not
   ranked). It appears only where window.Entitlements exists and gated() is
   true; today that object is not loaded anywhere, so nothing shows and every
   ranked run stays free. Never gate a ranked run on it.

   Silent by rule. Haptics carry the feedback.
   ================================================================ */
(function () {
  'use strict';
  var REC_KEY = 'crate_imp_v1';       // best score, best streak, runs (in SYNC_KEYS)
  var SEEN_KEY = 'vinall_imp_seen';   // recently dealt puzzle ids, local only
  var KIND = { artists: 'artists', albums: 'albums', songs: 'songs' };

  function E(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function reduced() { return !!(window.motionReduced && motionReduced()); }
  function buzz(k) { try { if (window.buzz) window.buzz(k); } catch (e) {} }
  function n(v) { return Math.round(v || 0).toLocaleString('en-GB'); }

  function tierOf(i) { return Math.min(4, 1 + Math.floor(i / 4)); }
  function multOf(i) { return Math.min(5, 1 + Math.floor(i / 3)); }
  function SCORE(streak) { var s = 0; for (var i = 0; i < streak; i++) s += 100 * tierOf(i) * multOf(i); return s; }
  function limitFor(d) { return 18000 + d * 2000; }

  /* ---- Unlimited seam ---- */
  function ent() { return window.Entitlements || null; }
  function practiceOffered() { var e = ent(); try { return !!(e && e.gated && e.gated() && (e.has('unlimited') || (e.teasers && e.teasers()))); } catch (x) { return false; } }
  function practiceOpen() { var e = ent(); try { return !!(e && e.has && e.has('unlimited')); } catch (x) { return false; } }

  /* ---- records ---- */
  function rec() { try { return JSON.parse(localStorage.getItem(REC_KEY)) || {}; } catch (e) { return {}; } }
  function saveRec(r) { try { localStorage.setItem(REC_KEY, JSON.stringify(r)); } catch (e) {} if (window.Cloud && Cloud.push) try { Cloud.push(REC_KEY); } catch (e) {} }
  function seen() { try { return JSON.parse(localStorage.getItem(SEEN_KEY)) || []; } catch (e) { return []; } }
  function markSeen(id) { var s = seen().filter(function (x) { return x !== id; }); s.push(id); try { localStorage.setItem(SEEN_KEY, JSON.stringify(s.slice(-60))); } catch (e) {} }

  /* ---- dealing: right tier, not already in this run, least recently seen ---- */
  function deal(run) {
    var bank = window.ImposterBank || [];
    var want = tierOf(run.streak), recent = seen();
    var order = [want, want - 1, want + 1, want - 2, want + 2, want - 3];
    for (var t = 0; t < order.length; t++) {
      var pool = bank.filter(function (p) { return p.d === order[t] && !run.used[p.i]; });
      if (!pool.length) continue;
      var fresh = pool.filter(function (p) { return recent.indexOf(p.i) < 0; });
      var from = fresh.length ? fresh : pool.sort(function (a, b) { return recent.indexOf(a.i) - recent.indexOf(b.i); }).slice(0, Math.max(1, Math.ceil(pool.length / 3)));
      return from[Math.floor(Math.random() * from.length)];
    }
    return null;
  }
  function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }

  /* ---- surface ---- */
  var el, stage, run = null, raf = 0;

  function build() {
    el = document.createElement('div');
    el.className = 'modal imx';
    el.id = 'imx-modal';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'Imposter');
    el.innerHTML = '<div class="imx-panel"><button type="button" class="imx-x" aria-label="Close"><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></button>' +
      '<div class="imx-stage" aria-live="polite"></div></div>';
    document.body.appendChild(el);
    stage = el.querySelector('.imx-stage');
    el.querySelector('.imx-x').addEventListener('click', close);
    if (window.__watchLayer) window.__watchLayer(el);
    // Closing mid-run ends it: a ranked clock cannot be paused.
    new MutationObserver(function () { if (!el.classList.contains('open') && run && !run.over) end(true); })
      .observe(el, { attributes: true, attributeFilter: ['class'] });
  }
  function open() { if (!el) build(); el.classList.add('open'); buzz('tap'); intro(); }
  function close() { if (el) el.classList.remove('open'); }

  function intro() {
    stopClock();
    var r = rec();
    stage.innerHTML =
      '<div class="imx-intro">' +
        '<div class="imx-kicker">Quick play</div>' +
        '<h2 class="imx-title">Imposter</h2>' +
        '<div class="imx-demo" aria-hidden="true"><i></i><i></i><i class="odd"></i><i></i></div>' +
        '<p class="imx-lede">Three share a real connection. One doesn’t belong. Find it before the clock runs out.</p>' +
        '<ul class="imx-rules"><li><b>×5</b><span>multiplier builds every three in a row</span></li><li><b>1</b><span>miss and the run is over</span></li></ul>' +
        (r.best ? '<div class="imx-recs"><span>Best <b>' + n(r.best) + '</b></span><span>Longest run <b>' + (r.streak || 0) + '</b></span></div>' : '') +
        '<div class="imx-foot">' +
          '<button type="button" class="imx-btn imx-go" data-act="play">Play</button>' +
          (practiceOffered() ? '<button type="button" class="imx-link" data-act="practice">' + (practiceOpen() ? '' : '<i class="imx-lock" aria-hidden="true"></i>') + 'Untimed practice · not scored</button>' : '') +
          '<button type="button" class="imx-link" data-act="board">Leaderboard</button>' +
        '</div>' +
      '</div>';
    bind();
  }

  function begin(practice) {
    run = { streak: 0, score: 0, used: {}, over: false, practice: !!practice, cur: null };
    if (window.Boards) Boards.start('imposter', 'run', practice ? { local: true } : {});
    buzz('press');
    round();
  }

  function round() {
    var p = deal(run);
    if (!p) { end(false, true); return; }
    run.used[p.i] = 1; markSeen(p.i);
    var items = shuffle(p.t.map(function (x) { return { name: x[0], fact: x[1], odd: false }; }).concat([{ name: p.x[0], fact: p.x[1], odd: true }]));
    run.cur = { p: p, items: items, done: false };
    var i = run.streak, mult = multOf(i), worth = 100 * tierOf(i) * mult;
    stage.innerHTML =
      '<div class="imx-play">' +
        '<div class="imx-hud">' +
          /* Practice is never scored (no clock, not ranked): it said "Score 0" and
             "+100" a round, so a right answer looked like points withheld
             (owner, 1.0.2 final). It says Practice instead. */
          (run.practice ? '<div class="imx-score"><small>Practice</small><b>Not scored</b></div>'
            : '<div class="imx-score"><small>Score</small><b class="imx-sc">' + n(run.score) + '</b></div>') +
          '<div class="imx-streak' + (mult > 1 ? ' hot' : '') + '"><b>×' + mult + '</b><small>' + run.streak + ' in a row</small></div>' +
        '</div>' +
        (run.practice ? '<div class="imx-clock off" aria-hidden="true"></div>' : '<div class="imx-clock" aria-hidden="true"><i></i></div>') +
        '<div class="imx-ask"><span class="imx-kind">Four ' + E(KIND[p.k] || 'names') + '</span>' + (run.practice ? '' : '<span class="imx-worth">+' + n(worth) + '</span>') + '</div>' +
        '<div class="imx-grid">' + items.map(function (it, k) {
          return '<button type="button" class="imx-tile" data-k="' + k + '" style="--i:' + k + '"><span class="imx-name">' + E(it.name) + '</span><span class="imx-fact">' + E(it.fact) + '</span></button>';
        }).join('') + '</div>' +
        '<div class="imx-after"></div>' +
      '</div>';
    stage.querySelectorAll('.imx-tile').forEach(function (b) {
      fit(b.querySelector('.imx-name'));
      b.addEventListener('click', function () { pick(+b.dataset.k); });
    });
    if (!run.practice) startClock(limitFor(p.d));
  }

  // Long names shrink to fit their tile rather than wrap into four lines.
  function fit(s) { var len = s.textContent.length; s.style.fontSize = len > 34 ? '15px' : len > 24 ? '17px' : len > 15 ? '20px' : ''; }

  function startClock(ms) {
    stopClock();
    var bar = stage.querySelector('.imx-clock i'), box = stage.querySelector('.imx-clock'), t0 = Date.now(), lastS = -1;
    function tick() {
      var left = ms - (Date.now() - t0);
      if (bar) bar.style.transform = 'scaleX(' + Math.max(0, left / ms) + ')';
      if (box) box.classList.toggle('low', left < 5000);
      var s = Math.ceil(left / 1000);
      if (s !== lastS && s <= 3 && s > 0) { lastS = s; buzz('select'); }
      if (left <= 0) { stopClock(); pick(-1); return; }
      raf = requestAnimationFrame(tick);
    }
    raf = requestAnimationFrame(tick);
  }
  function stopClock() { if (raf) cancelAnimationFrame(raf); raf = 0; }

  function pick(k) {
    var c = run && run.cur;
    if (!c || c.done) return;
    c.done = true; stopClock();
    var ok = k >= 0 && c.items[k].odd;
    var play = stage.querySelector('.imx-play');
    play.classList.add('shown', ok ? 'ok' : 'miss');
    stage.querySelectorAll('.imx-tile').forEach(function (b, j) {
      b.disabled = true;
      var it = c.items[j];
      b.classList.add(it.odd ? 'is-odd' : 'is-in');
      if (j === k) b.classList.add('picked');
      b.style.setProperty('--d', (it.odd ? 0 : 1 + j) * 70 + 'ms');
    });
    var after = stage.querySelector('.imx-after');
    if (ok) {
      var gained = 100 * tierOf(run.streak) * multOf(run.streak);
      run.streak++; run.score = run.practice ? 0 : SCORE(run.streak);
      buzz(multOf(run.streak) > multOf(run.streak - 1) ? 'big' : 'good');
      var stk = stage.querySelector('.imx-streak'), m2 = multOf(run.streak);
      if (stk) { stk.classList.toggle('hot', m2 > 1); stk.innerHTML = '<b>×' + m2 + '</b><small>' + run.streak + ' in a row</small>'; }
      var sc = stage.querySelector('.imx-sc');
      if (!run.practice && sc) { if (window.Play && Play.count && !reduced()) Play.count(sc, run.score - gained, run.score, 500); else sc.textContent = n(run.score); }
      after.innerHTML = '<div class="imx-link-line"><small>The connection</small><b>' + E(c.p.l) + '</b></div>' +
        '<button type="button" class="imx-btn imx-go" data-act="next">Next</button>';
    } else {
      buzz('bad');
      after.innerHTML = '<div class="imx-link-line"><small>' + (k < 0 ? 'Out of time · the connection' : 'The connection') + '</small><b>' + E(c.p.l) + '</b></div>' +
        '<button type="button" class="imx-btn imx-go" data-act="end">See your run</button>';
    }
    bind();
  }

  function end(quiet, ranOut) {
    if (!run || run.over) return;
    run.over = true; stopClock();
    var r = rec(), pb = false;
    if (!run.practice) {
      r.runs = (r.runs || 0) + 1;
      if (run.score > (r.best || 0)) { r.best = run.score; pb = run.score > 0; }
      if (run.streak > (r.streak || 0)) r.streak = run.streak;
      saveRec(r);
      if (window.notePlay) try { notePlay('imposter', { score: run.score }); } catch (e) {}
    }
    var fin = window.Boards ? Boards.finish('imposter', { streak: run.streak }) : Promise.resolve(null);
    if (quiet) return;
    stage.innerHTML =
      '<div class="imx-end">' +
        '<div class="imx-kicker">' + (ranOut ? 'You cleared the bank' : run.practice ? 'Practice over' : 'Run over') + '</div>' +
        '<b class="imx-big">' + (run.practice ? run.streak : n(run.score)) + '</b>' +
        '<p class="imx-sub">' + (run.practice ? 'in a row, untimed' : run.streak + ' in a row' + (pb ? ' · new best' : r.best ? ' · best ' + n(r.best) : '')) + '</p>' +
        '<div class="imx-board"></div>' +
        '<div class="imx-foot"><button type="button" class="imx-btn imx-go" data-act="play">Play again</button>' +
        '<button type="button" class="imx-link" data-act="board">Leaderboard</button></div>' +
      '</div>';
    bind();
    var big = stage.querySelector('.imx-big');
    if (!run.practice && window.Play && Play.count && !reduced()) Play.count(big, 0, run.score, 800);
    var host = stage.querySelector('.imx-board');
    fin.then(function (res) { if (res && host && host.isConnected && !run.practice && window.Boards) Boards.result(host, res); });
  }

  function bind() {
    stage.querySelectorAll('[data-act]').forEach(function (b) {
      if (b._imp) return; b._imp = 1;
      b.addEventListener('click', function () {
        var a = b.dataset.act;
        if (a === 'play') begin(false);
        else if (a === 'next') { buzz('tap'); round(); }
        else if (a === 'end') end(false);
        else if (a === 'board') { if (window.Boards) Boards.open({ game: 'imposter', mode: 'run' }); }
        else if (a === 'practice') {
          if (practiceOpen()) begin(true);
          else { var e = ent(); if (e && e.require) e.require('unlimited', { from: 'imposter', onUnlock: function () { open(); begin(true); } }); }
        }
      });
    });
  }

  window.openImposter = open;
  if (window.__vinallTest) window.__imp = { SCORE: SCORE, run: function () { return run; } };
  function init() { var card = document.getElementById('imx-card'); if (card) card.addEventListener('click', open); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
