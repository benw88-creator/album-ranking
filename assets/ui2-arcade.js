/* UI2 Arcade landing (1.01): one still screen of game bubbles. Presentation only.
   The real cards stay the truth: their ids, click wiring, *-card-status / .gc-best
   lines and UnlockGates' .locked / .gc-lock are untouched. This file adds a back
   circle, a "to play today" pill and each bubble's artwork (.ax-art, decorative,
   aria-hidden). Sleeves are whole <img> elements from the same checked records Home
   uses (U2.pop: both catalogues, provider read at paint time), never altered: no
   filter, blur, mask or rotation. Layout and colour live in ui2-arcade.css. */
(function () {
  'use strict';
  if (!document.documentElement.classList.contains('u2')) return;
  function $(id) { return document.getElementById(id); }
  function e(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function th(u, px) { return window.thumb ? window.thumb(u, px) : u; }
  function rights() { return !!(window.Rights && Rights.ON); }
  var BACK = '<svg viewBox="0 0 16 16" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 3 5 8l5 5"/></svg>';

  /* Records for the sleeves. U2.pop(i) is Home's checked list (ui2.js); until that
     is present, the person's own rated records that will draw under the current
     provider. With neither, a sleeve slot is a quiet tinted square. */
  function own() {
    try {
      var all = window.loadAlbums ? loadAlbums() : {}, seen = {};
      return Object.keys(all).map(function (k) { return all[k]; }).filter(function (a) {
        if (!a || !a.art || (rights() && !/mzstatic\.com/.test(a.art))) return false;
        var k = String(a.artist || a.id).toLowerCase(); if (seen[k]) return false; seen[k] = 1; return true;
      }).sort(function (a, b) { return (b.score || 0) - (a.score || 0); });
    } catch (x) { return []; }
  }
  var mine = null;
  function rec(i) {
    if (window.U2 && typeof U2.pop === 'function') { try { var p = U2.pop(i); if (p && p.art) return p; } catch (x) {} }
    if (!mine) mine = own();
    return mine.length ? mine[i % mine.length] : null;
  }
  function sleeve(i, cls, px) {
    var a = rec(i);
    return '<span class="ax-sl ' + (cls || '') + '" style="background:' + e((a && a.c) || '#1c1c20') + '">' +
      (a ? '<img alt="" decoding="async" src="' + e(th(a.art, px || 320)) + '" onload="this.classList.add(\'ld\')" onerror="this.remove()">' : '') + '</span>';
  }

  /* One picture per game, drawn from what the game is. Indices pick records that
     are not on Home (Home uses 0-5) and read well on each bubble's colour. */
  var ART = {
    'war-card': function () {
      return '<span class="ax-fan">' + sleeve(6, 'f1') + sleeve(7, 'f2') + sleeve(8, 'f3') + '</span>' +
        '<span class="ax-bids"><i>1M</i><i>50K</i><i class="q">?</i></span>';
    },
    'ew-card': function () {
      return '<span class="ax-word"><i class="g">E</i><i class="y">A</i><i class="g">R</i><i>W</i><i class="o">?</i></span>';
    },
    'blitz-card': function () {
      return '<span class="ax-ring"><svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="17"/><circle class="arc" cx="20" cy="20" r="17"/></svg><b>60</b></span>' +
        '<span class="ax-row">' + sleeve(9, 'r1', 160) + sleeve(19, 'r2', 160) + sleeve(15, 'r3', 160) + '</span>';
    },
    'hl-card': function () {
      return '<span class="ax-vs">' + sleeve(13, 'v1') + '<span class="ax-ud"><i>&#9650;</i><i>&#9660;</i></span>' + sleeve(14, 'v2') + '</span>';
    },
    'tracklist-card': function () {
      return '<span class="ax-tl"><i><b>1</b><s style="--w:78%"></s></i><i><b>2</b><s style="--w:52%"></s></i><i class="on"><b>3</b><s style="--w:66%"></s></i><i><b>4</b><s style="--w:40%"></s></i></span>' +
        '<span class="ax-q">?</span>';
    },
    'year-card': function () {
      return '<span class="ax-flap"><i>1</i><i>9</i><i class="hi">8</i><i class="hi">4</i></span>';
    },
    'imx-card': function () {
      return '<span class="ax-imx"><i></i><i></i><i class="odd"></i><i></i></span>';
    },
    'timemachine-card': function () {
      return '<span class="ax-tm"><i>1969</i><i class="gap">' + sleeve(21, 'tm1', 160) + '</i><i>1991</i></span>';
    },
    'chain-card': function () {
      return '<span class="ax-cr"><b></b><s></s><b></b><s></s><b class="to"></b></span>';
    },
    'cw-card': function () {
      // B-L-U-R across, R-I-F-F down from its last letter.
      return '<span class="ax-cw"><i class="on">B</i><i class="on">L</i><i class="on">U</i><i class="on cur">R</i><i class="x"></i>' +
        '<i class="x"></i><i class="x"></i><i class="x"></i><i>I</i><i class="x"></i>' +
        '<i class="x"></i><i class="x"></i><i class="x"></i><i></i><i class="x"></i></span>';
    },
    'sr-card': function () { return '<span class="ax-chips"><i></i><i></i><i></i><i></i></span>'; }
  };

  /* Short lines that fit each bubble whole at every supported width (the cards' own
     longer sentences stay in the markup for the classic layout). */
  var TAG = {
    'war-card': 'Guess the searches, closest wins',
    'ew-card': 'Spell the record',
    'blitz-card': 'Ten sleeves, 60s',
    'hl-card': 'Your records, head to head',
    'tracklist-card': 'Name the album',
    'year-card': 'Give or take one',
    'imx-card': 'Odd one out',
    'timemachine-card': 'Albums in order',
    'chain-card': 'Artist to artist',
    'cw-card': 'Today\u2019s grid',
    'sr-card': 'One artist, 60s'
  };

  /* The surviving dailies: the one count the nav badge and the Home tile use
     (window.ArcadeToday, shell.js NavBadges), so all three always agree. */
  function toPlay() {
    if (typeof window.ArcadeToday === 'function') { try { return window.ArcadeToday(); } catch (x) {} }
    var n = 0, known = 0;
    function add(fn) { try { var v = fn(); if (v !== undefined) { known++; if (!v) n++; } } catch (x) {} }
    if (window.EarwormDaily) add(function () { return EarwormDaily.done(); });
    if (window.Blitz && Blitz.dailyDone) add(function () { return Blitz.dailyDone(); });
    if (window.CrosswordDaily) add(function () { return CrosswordDaily.done(); });
    if (window.SnipeDaily) add(function () { return SnipeDaily.done(); });
    return known ? n : -1;
  }
  function pill() {
    var p = document.querySelector('#view-games .ax-today'); if (!p) return;
    var n = toPlay();
    p.hidden = n < 0;
    p.classList.toggle('done', n === 0);
    p.innerHTML = '<i></i>' + (n === 0 ? 'All done today' : n + ' to play today');
  }

  function build() {
    var view = $('view-games'), grid = $('games-grid'), head = view && view.querySelector('.arc-head');
    if (!view || !grid || !head) return false;
    if (!head.querySelector('[data-u2-back]')) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'u2-gb ax-back'; b.setAttribute('data-u2-back', ''); b.setAttribute('aria-label', 'Back'); b.innerHTML = BACK;
      b.addEventListener('click', function () { if (window.navBack) navBack('home'); else if (window.goToView) goToView('home'); });
      head.insertBefore(b, head.firstChild);
      var mq = head.querySelector('.arc-marquee');
      if (mq && !mq.querySelector('.ax-today')) { var t = document.createElement('span'); t.className = 'ax-today'; t.hidden = true; mq.appendChild(t); }
    }
    Object.keys(ART).forEach(function (id) {
      var card = $(id); if (!card) return;
      card.classList.add('ax');
      if (!card.querySelector(':scope > .ax-tag')) {
        var tg = document.createElement('p'); tg.className = 'ax-tag'; tg.textContent = TAG[id];
        var h = card.querySelector(':scope > h3'); if (h) h.insertAdjacentElement('afterend', tg);
        if (id === 'war-card' && h) { var k = document.createElement('span'); k.className = 'ax-kick'; k.textContent = 'Vs a friend'; h.insertAdjacentElement('beforebegin', k); }
      }
      var art = card.querySelector(':scope > .ax-art');
      var html = ART[id]();
      if (!art) { art = document.createElement('div'); art.className = 'ax-art'; art.setAttribute('aria-hidden', 'true'); card.insertBefore(art, card.firstChild); }
      /* repaint only when the provider or the records changed, so decoded sleeves stay */
      if (art._html !== html) { art._html = html; art.innerHTML = html; }
    });
    pill();
    return true;
  }

  function init() {
    if (!build()) return;
    var view = $('view-games');
    /* each visit: the pill may have changed (a daily played), and the sleeves follow
       the provider and, before U2.pop exists, the crate */
    new MutationObserver(function () {
      if (view.style.display !== 'none') { mine = null; build(); }
    }).observe(view, { attributes: true, attributeFilter: ['style', 'class'] });
    window.addEventListener('focus', pill);
    /* a daily finished in its sheet writes its result into the card's status line:
       the pill follows on the next frame */
    var raf = 0;
    new MutationObserver(function () { if (!raf) raf = requestAnimationFrame(function () { raf = 0; pill(); }); })
      .observe($('games-grid'), { subtree: true, childList: true, characterData: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
