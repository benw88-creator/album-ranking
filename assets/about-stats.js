/* ABOUT YOU STATISTICS (1.0.2): draws StatsCore (assets/stats-core.js) into #ab-body.
   you.js renderAbout() puts this above the insight cards. Works from the first rating:
   each card is either a figure with what it is based on, or a quiet incomplete state
   that says exactly what would fill it. No percentiles, no labels, no listening minutes.

   Music DNA: one bar per album (sampled evenly past 96), grouped by genre (largest
   first), height = your score, colour = the genre. A fingerprint only your ratings make,
   readable from one album. Albums without a genre are grey and counted as such.
   Private (owner only), gates nothing. Classes are as-*. */
(function () {
  'use strict';
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function nf(x) { return Number(x || 0).toLocaleString('en-GB'); }
  function pct(x) { return Math.round(x * 100) + '%'; }
  function pl(n, a, b) { return nf(n) + ' ' + (n === 1 ? a : (b || a + 's')); }
  var HUES = 7, MAXBARS = 96;
  function hue(i) { return i < HUES ? 'var(--hue-' + (i + 1) + ')' : 'rgba(235,235,245,.28)'; }

  function dna(A, G) {
    var items = window.StatsCore.items(A, 'album');
    if (!items.length) return '<article class="as-card as-dna as-wait"><h3>Music DNA</h3><div class="as-dna-bars is-empty" aria-hidden="true">' + new Array(24).join('<i></i>') + '</div><p>Your first rating draws the first line.</p></article>';
    var order = {}, list = (G.ready ? G.list : []);
    list.forEach(function (g, i) { order[g.genre] = i; });
    // genres the floor has not reached yet still order by count, so the strip is never random
    if (!G.ready) { var c = {}; items.forEach(function (x) { if (x.genre) c[x.genre] = (c[x.genre] || 0) + 1; }); Object.keys(c).sort(function (a, b) { return c[b] - c[a]; }).forEach(function (g, i) { order[g] = i; }); }
    var rank = function (x) { return x.genre && order[x.genre] != null ? order[x.genre] : 999; };
    items.sort(function (a, b) { return rank(a) - rank(b) || b.s - a.s; });
    var bars = items;
    if (items.length > MAXBARS) { bars = []; for (var i = 0; i < MAXBARS; i++) bars.push(items[Math.floor(i * items.length / MAXBARS)]); }
    var strip = bars.map(function (x) { var r = rank(x); return '<i style="--v:' + Math.max(8, x.s) + '%;--c:' + (r === 999 ? 'rgba(235,235,245,.22)' : hue(r)) + '"></i>'; }).join('');
    var legend = list.slice(0, 5).map(function (g, i) { return '<li style="--c:' + hue(i) + '"><i></i><b>' + esc(g.genre) + '</b><span>' + pct(g.share) + '</span></li>'; }).join('');
    var unknown = items.filter(function (x) { return !x.genre; }).length;
    var foot = G.ready
      ? 'Based on ' + pl(G.n, 'album') + ' with a genre' + (unknown ? ' · ' + nf(unknown) + ' without' : '') + '.'
      : (items.length - unknown) + ' of ' + pl(items.length, 'album') + ' have a genre so far. ' + (G.need ? 'Colours settle after ' + pl(G.need, 'more album') + '.' : '');
    return '<article class="as-card as-dna"><h3>Music DNA</h3>' +
      '<div class="as-dna-bars" role="img" aria-label="' + esc('Music DNA: ' + (list.length ? list.slice(0, 3).map(function (g) { return g.genre + ' ' + pct(g.share); }).join(', ') : items.length + ' albums')) + '">' + strip + '</div>' +
      (legend ? '<ul class="as-legend">' + legend + '</ul>' : '') + '<p class="as-foot">' + esc(foot) + '</p></article>';
  }

  function figures(R) {
    var f = [], c = R.counts;
    f.push(R.scale.ready ? ['Average score', R.scale.mean, 'median ' + R.scale.median] : ['Average score', '—', 'after ' + pl(R.scale.need, 'more album')]);
    f.push(R.era.ready ? ['Era centre', R.era.year, 'middle half ' + R.era.span[0] + '–' + R.era.span[1]] : ['Era centre', '—', c.withYear ? 'after ' + pl(R.era.need, 'more dated album') : 'needs release years']);
    // exp(entropy): 3.2 means a spread as even as rating 3.2 genres equally
    var G = R.genres;
    f.push(G.ready && G.range ? ['Genre range', G.effective, 'from ' + pl(G.count, 'genre')] : ['Genre range', '—', c.withGenre ? 'after ' + pl(G.ready ? G.rangeNeed : (8 - c.withGenre), 'more album') : 'needs genres']);
    f.push(R.decades.ready ? ['Most-rated decade', R.decades.most.decade + 's', pl(R.decades.most.n, 'album')] : ['Most-rated decade', '—', c.withYear ? 'after ' + pl(R.decades.need, 'more dated album') : 'needs release years']);
    return '<div class="as-figs">' + f.map(function (x) { return '<div class="as-fig' + (x[1] === '—' ? ' is-off' : '') + '"><span>' + esc(x[0]) + '</span><b>' + esc(x[1]) + '</b><small>' + esc(x[2]) + '</small></div>'; }).join('') + '</div>';
  }

  /* Everything not ready yet, in one quiet card: what it is and exactly what fills it. */
  function nextCard(R) {
    var rows = [];
    if (!R.scale.ready) rows.push(['How you score', pl(R.scale.need, 'more album')]);
    if (!R.decades.ready) rows.push(['Decades', R.counts.withYear ? pl(R.decades.need, 'more dated album') : 'albums with release years']);
    if (!R.artists.ready) rows.push(['Artists you return to', 'a second record by any artist']);
    if (!R.time.ready) rows.push(['Over time', 'a few weeks of rating']);
    if (!R.evolution.ready) rows.push(['Changed your mind', 'a re-scored record']);
    if (!rows.length) return '';
    return '<article class="as-card as-next"><h3>Fills in as you rate</h3><ul>' + rows.map(function (r) { return '<li><b>' + esc(r[0]) + '</b><span>' + esc(r[1]) + '</span></li>'; }).join('') + '</ul></article>';
  }

  function scaleCard(s) {
    if (!s.ready) return '';
    var mx = Math.max.apply(null, s.bins.concat([1]));
    return '<article class="as-card"><h3>How you score</h3>' +
      '<div class="as-hist" aria-hidden="true">' + s.bins.map(function (c, i) { return '<span><i style="height:' + (c ? Math.max(6, c / mx * 100) : 0) + '%"></i><em>' + (i * 10) + '</em></span>'; }).join('') + '</div>' +
      '<p>Half your albums score between <b>' + s.band[0] + '</b> and <b>' + s.band[1] + '</b>. ' + pct(s.highShare) + ' get 80 or more' + (s.low ? ', ' + pct(s.lowShare) + ' under 50' : '') + '.</p>' +
      '<p class="as-foot">Your own scale, from ' + pl(s.n, 'album') + '. Nobody else is counted.</p></article>';
  }

  function decadesCard(d) {
    if (!d.ready) return '';
    var mx = Math.max.apply(null, d.list.map(function (x) { return x.n; }));
    return '<article class="as-card"><h3>Decades</h3><div class="as-bars">' + d.list.map(function (x) {
      return '<div><span>' + x.decade + 's</span><i><b style="width:' + (x.n / mx * 100) + '%"></b></i><em>' + nf(x.n) + '</em><small>avg ' + x.avg + '</small></div>';
    }).join('') + '</div>' +
      (d.best && d.best.decade !== d.most.decade ? '<p>You rate the most from the ' + d.most.decade + 's, and score the ' + d.best.decade + 's highest.</p>' : '') +
      '<p class="as-foot">' + nf(d.n) + ' of ' + pl(d.of, 'album') + ' have a release year.</p></article>';
  }

  function artistsCard(a) {
    if (!a.ready) return '';
    return '<article class="as-card"><h3>Artists you return to</h3><ol class="as-art">' + a.list.slice(0, 5).map(function (x, i) {
      return '<li><span class="as-art-n">' + (i + 1) + '</span><b>' + esc(x.name) + '</b><span>' + pl(x.n, 'record') + ' · avg ' + x.avg + '</span></li>';
    }).join('') + '</ol><p class="as-foot">Of ' + pl(a.total, 'artist') + ' you have rated.</p></article>';
  }

  var MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function plabel(p) { var y = p.slice(0, 4), r = p.slice(5); return r.charAt(0) === 'Q' ? r + ' ' + y.slice(2) : MN[parseInt(r, 10) - 1] + ' ' + y.slice(2); }
  function timeCard(t) {
    if (!t.ready) return '';   // over time appears only once there is a "time": no empty card for new accounts
    var mx = Math.max.apply(null, t.list.map(function (x) { return x.n; }));
    return '<article class="as-card"><h3>Over time</h3><div class="as-time">' + t.list.map(function (x) {
      return '<span><em>' + x.avg + '</em><i style="height:' + Math.max(6, x.n / mx * 100) + '%"></i><b>' + plabel(x.period) + '</b><small>' + esc(x.genre || '') + '</small></span>';
    }).join('') + '</div><p class="as-foot">Bars: albums rated each ' + t.unit + '. Number: their average score.</p></article>';
  }

  function evolutionCard(e) {
    if (!e.ready) return '';
    var row = function (x, w) { return x ? '<li><b>' + esc(x.name) + '</b><span>' + esc(x.artist) + '</span><em class="' + (x.delta > 0 ? 'up' : 'down') + '">' + x.from + ' → ' + x.to + '</em><small>' + w + '</small></li>' : ''; };
    return '<article class="as-card"><h3>Changed your mind</h3><p>' + pl(e.n, 'record') + ' re-scored: ' + nf(e.rises) + ' up, ' + nf(e.falls) + ' down.</p>' +
      '<ul class="as-evo">' + row(e.climber, 'biggest rise') + row(e.faller, 'biggest fall') + '</ul></article>';
  }

  function html(A, S) {
    if (!window.StatsCore) return '';
    var R = StatsCore.all(A, S, {});
    var c = R.counts;
    var head = '<header class="as-head"><p>' + (c.albums || c.songs ? pl(c.albums, 'album') + ' · ' + pl(c.songs, 'song') + ' · ' + pl(c.artists, 'artist') : 'Nothing rated yet') + '</p></header>';
    return '<section class="as" aria-label="Your statistics">' + head + dna(A, R.genres) + figures(R) + scaleCard(R.scale) + decadesCard(R.decades) + artistsCard(R.artists) + timeCard(R.time) + evolutionCard(R.evolution) + nextCard(R) + '</section>';
  }

  window.AboutStats = { html: html };
})();
