/* UI2 Discover slice: chrome only (back circles, the Crate drawer's edge). No data, no rating logic. */
(function () {
  'use strict';
  if (!document.documentElement.classList.contains('u2')) return;
  var CHEV = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 3 5 8l5 5"/></svg>';
  function $(id) { return document.getElementById(id); }
  // Back, not a new Home on top of the stack (nav 1.01): see navBack in index.html.
  function home() { if (window.navBack) navBack('home'); else if (window.goToView) goToView('home'); }

  /* For You: a back circle leads the top row (the seg-main Discover bar is hidden by CSS) */
  function backCircle(host, label, fn) {
    if (!host || host.querySelector(':scope > [data-u2-back]')) return;
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'u2-gb'; b.setAttribute('data-u2-back', ''); b.setAttribute('aria-label', label || 'Back'); b.innerHTML = CHEV;
    b.addEventListener('click', fn || home);
    host.insertBefore(b, host.firstChild);
  }
  /* The Crate drawer: an edge hairline (tap or swipe left), a close circle and a People chip inside it. */
  function drawer() {
    var v = $('view-crate'); if (!v) return;
    var h = document.createElement('button'); h.type = 'button'; h.className = 'u2-hair'; h.setAttribute('aria-label', 'Open The Crate');
    h.addEventListener('click', function () { if (window.goToView) goToView('crate'); });
    document.body.appendChild(h);
    var x0 = null, y0 = 0;
    document.addEventListener('touchstart', function (e) {
      var t = e.touches[0];
      x0 = (t.clientX > innerWidth - 26 && /^(foryou|choice)$/.test(document.body.dataset.section || '')) ? t.clientX : null; y0 = t.clientY;
    }, { passive: true });
    document.addEventListener('touchmove', function (e) {
      if (x0 == null) return; var t = e.touches[0];
      if (x0 - t.clientX > 56 && Math.abs(t.clientY - y0) < 60) { x0 = null; if (window.goToView) goToView('crate'); }
    }, { passive: true });
    var top = document.createElement('div'); top.className = 'u2-dtop';
    top.innerHTML = '<span class="u2-sp"></span><button type="button" class="u2-chip">People</button>';
    v.insertBefore(top, v.firstChild);
    backCircle(top, 'Close The Crate', function () { if (window.navBack) navBack('foryou'); else if (window.goToView) goToView('foryou'); });
    top.querySelector('.u2-chip').addEventListener('click', function () { if (window.goToView) goToView('people'); });
    var tt = v.querySelector('.crate-sidebar-title:not(#crate-shortlist-block *)'); var sb = v.querySelectorAll('.crate-sidebar-title'); sb.forEach(function (n) { if (/Highest/.test(n.textContent)) n.textContent = 'Highest rated this week'; });
    var h2 = v.querySelector('.section-head h2'); if (h2) h2.textContent = 'The Crate';
    new MutationObserver(function () { document.body.classList.toggle('u2-drawer', !!v.style.display && v.style.display !== 'none'); })
      .observe(v, { attributes: true, attributeFilter: ['style'] });
  }
  /* For You "more" sheet: Save to shortlist / Not for me / Open album, all through handlers that already exist. */
  var IC = {
    mark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M6 3h12v18l-6-4.5L6 21z"/></svg>',
    no: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/></svg>',
    disc: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.2"/></svg>',
    dots: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>'
  };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function closeSheet() { var s = document.getElementById('u2-as'); if (s) s.remove(); }
  function openSheet(card) {
    closeSheet();
    var i = +card.dataset.i, it = window.ForYou && ForYou.item && ForYou.item(i); if (!it) return;
    var nope = card.querySelector('[data-nope]'), open = card.querySelector('.fy-title[data-open]');
    var el = document.createElement('div'); el.id = 'u2-as'; el.className = 'u2-as'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
    el.innerHTML = '<div class="u2-as-p"><div class="u2-as-grab"></div>' +
      '<div class="u2-as-h"><div><h3>' + esc(it.title) + '</h3><p>' + esc(it.artist) + (it.albumName ? ' &middot; ' + esc(it.albumName) : '') + '</p></div><button type="button" class="u2-gb" data-x aria-label="Close">&times;</button></div>' +
      (window.shortlistAdd && it.albumId ? '<button type="button" class="u2-as-r" data-a="list"><i>' + IC.mark + '</i><span><b>Save to shortlist</b><em>Hear it properly later</em></span></button>' : '') +
      (nope ? '<button type="button" class="u2-as-r bad" data-a="nope"><i>' + IC.no + '</i><span><b>Not for me</b><em>It will not come back for a long while</em></span></button>' : '') +
      (open ? '<button type="button" class="u2-as-r" data-a="open"><i>' + IC.disc + '</i><span><b>Open album</b></span></button>' : '') +
      '<button type="button" class="u2-as-cancel" data-x>Cancel</button></div>';
    document.body.appendChild(el);
    el.addEventListener('click', function (e) {
      var a = e.target.closest('[data-a]');
      if (a) {
        var k = a.dataset.a; closeSheet();
        if (k === 'list') { shortlistAdd({ id: it.albumId, name: it.albumName || it.title, artist: it.artist, art: it.art }, 'Saved from For You'); if (window.toast) toast('Saved to your shortlist.'); }
        else if (k === 'nope') nope.click(); else if (k === 'open') open.click();
        return;
      }
      if (e.target === el || e.target.closest('[data-x]')) closeSheet();
    });
    document.addEventListener('keydown', function esc1(e) { if (e.key === 'Escape') { closeSheet(); document.removeEventListener('keydown', esc1); } });
  }
  function addMore() {
    var host = document.getElementById('fy-feed'); if (!host) return;
    var go = function () {
      host.querySelectorAll('.fy-card .fy-acts:not([data-u2m])').forEach(function (a) {
        a.setAttribute('data-u2m', '');
        var b = document.createElement('button'); b.type = 'button'; b.className = 'fy-like fy-more'; b.setAttribute('aria-label', 'More'); b.innerHTML = IC.dots;
        b.addEventListener('click', function (e) { e.stopPropagation(); openSheet(a.closest('.fy-card')); });
        a.appendChild(b);
      });
    };
    new MutationObserver(function () { go(); dressEnd(host); }).observe(host, { childList: true }); go();
  }
  /* "You've heard it all": the existing end card, redressed (sleeve fan on the web build only; Apple's artwork is not decorated) */
  function dressEnd(host) {
    var end = host.querySelector('.fy-end:not([data-u2e])'); if (!end) return;
    end.setAttribute('data-u2e', '');
    var body = end.querySelector('.fy-end-body'); if (!body) return;
    var arts = [], seen = {};
    host.querySelectorAll('.fy-card .fy-main').forEach(function (m) { if (m.src && !seen[m.src] && arts.length < 5) { seen[m.src] = 1; arts.push(m.src); } });
    var fan = (!(window.Rights && Rights.ON) && arts.length >= 3) ? '<div class="u2-fan" aria-hidden="true">' + arts.map(function (s) { return '<img alt="" src="' + esc(s) + '">'; }).join('') + '</div>' : '';
    body.querySelector('h3').textContent = 'You’ve heard it all';
    body.querySelector('p').textContent = 'That is every record we have for you right now. New picks land as you rate more.';
    body.insertAdjacentHTML('afterbegin', fan + '<div class="u2-tick"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></div>');
    var old = body.querySelector('#fy-end-crate');
    if (old) { old.textContent = 'Rate something new'; old.replaceWith(old.cloneNode(true)); old = body.querySelector('#fy-end-crate'); old.addEventListener('click', function () { if (window.ForYou) ForYou.stop(); if (window.goToView) goToView('rate'); }); }
    var r = document.createElement('button'); r.type = 'button'; r.className = 'u2-sec'; r.textContent = 'Refresh';
    r.addEventListener('click', function () { if (window.ForYou) ForYou.build(true); });
    body.appendChild(r);
  }
  function init() {
    addMore();
    drawer();
    backCircle(document.querySelector('#view-foryou .fy-tabs'));
    /* Moments is opened from a Home tile and had no way back but the tab bar
       (nav 1.01): a back row at the shared header geometry, above its hero. */
    var mo = $('view-choice'), hero = mo && mo.querySelector('.cc-hero');
    if (hero && !mo.querySelector(':scope > .u2-prow')) {
      var row = document.createElement('div'); row.className = 'u2-prow';
      mo.insertBefore(row, hero);
      backCircle(row);
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
