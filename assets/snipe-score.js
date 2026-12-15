/* Search Snipe daily (1.0.2): the one scoring rule, shared by the game and its
   selfcheck (scripts/snipe.selfcheck.mjs). Pure: no DOM, no storage.

   A guess scores by how close it is to the real count on a log scale (the same
   scale as the slider): 100 for spot on, falling evenly to 0 at ten times too
   high or too low. Twice or half the real figure is 70; within 25% is 90 or more.
   Five records, so a day is out of 500. */
(function (root) {
  'use strict';
  var MAX = 100, PER_DAY = 5;
  function points(guess, real) {
    var g = Number(guess), v = Number(real);
    if (!(g > 0) || !(v > 0) || !isFinite(g) || !isFinite(v)) return 0;
    var off = Math.abs(Math.log10(g / v));
    return Math.max(0, Math.round(MAX * (1 - off)));
  }
  function total(guesses, reals) {
    var t = 0;
    for (var i = 0; i < (reals || []).length; i++) t += points((guesses || [])[i], reals[i]);
    return t;
  }
  root.SnipeScore = { points: points, total: total, MAX: MAX, PER_DAY: PER_DAY, OUT_OF: MAX * PER_DAY };
})(typeof window !== 'undefined' ? window : globalThis);
