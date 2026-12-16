/* UI2 Your Crate: back circle + large title, and a "Sort & view" sheet that drives the REAL
   sort select / size / view controls (nothing is re-implemented, those stay the truth). */
(function () {
  'use strict';
  if (!document.documentElement.classList.contains('u2')) return;
  var VIEWS = { albums: 'Ratings', songs: 'Ratings', liked: 'Ratings', lists: 'Ratings', collection: 'Records' };
  var BACK = '<svg viewBox="0 0 16 16" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 3 5 8l5 5"/></svg>';
  var SEARCH = '<svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="9" cy="9" r="5.5"/><path d="m13.2 13.2 4 4"/></svg>';
  var SORT = '<svg viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M3 5.5h14M5.5 10h9M8 14.5h4"/></svg>';
  var GRID = '<svg viewBox="0 0 20 20" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="3" y="3" width="5.5" height="5.5" rx="1.6"/><rect x="11.5" y="3" width="5.5" height="5.5" rx="1.6"/><rect x="3" y="11.5" width="5.5" height="5.5" rx="1.6"/><rect x="11.5" y="11.5" width="5.5" height="5.5" rx="1.6"/></svg>';
  function $(id) { return document.getElementById(id); }
  function field(sec) { return sec.querySelector('input[type="text"],input[type="search"]'); }

  function bar(mode, sec) {
    var b = sec.querySelector(':scope > .u2-cbar');
    if (!b) {
      b = document.createElement('div'); b.className = 'u2-cbar';
      b.innerHTML = '<div class="u2-crow"><button type="button" class="u2-gb u2-back" aria-label="Back">' + BACK + '</button>' +
        '<button type="button" class="u2-gb u2-find" aria-label="Search">' + SEARCH + '</button></div><h1 class="u2-ctitle"></h1>';
      b.querySelector('.u2-back').addEventListener('click', function () {
        /* Ratings and Records are pushed from Profile: back goes there when there is nothing to go back to */
        if (window.navBack) navBack('profile'); else if (window.goToView) goToView('profile');
      });
      b.querySelector('.u2-find').addEventListener('click', function () { var i = field(sec); if (i) i.focus(); });
    }
    b.querySelector('.u2-ctitle').textContent = VIEWS[mode];
    b.querySelector('.u2-find').hidden = !field(sec);
    if (sec.firstElementChild !== b) sec.insertBefore(b, sec.firstChild);
  }

  function sync(sec) {
    var row = sec.querySelector('.controls-row'); if (!row) return;
    var sel = row.querySelector('select.ctrl-select'), pill = row.querySelector('.u2-sortbtn');
    if (sel && pill) pill.querySelector('b').textContent = label(sel.options[sel.selectedIndex]);
  }

  function sheet(sec, mode) {
    openSort(sec.querySelector('select.ctrl-select'), sec.querySelector('#' + mode + '-view'), function () { sync(sec); });
  }
  /* The one Sort sheet: Ratings (with View) and somebody else's ranked albums
     (profile, select only) both open it, so the two pages sort the same way. */
  function openSort(sel, view, done) {
    if (!sel) return;
    var ov = document.createElement('div'); ov.className = 'u2-sov'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-label', 'Sort and view');
    function seg(k, src, names) {
      return '<div class="u2-segc" data-k="' + k + '">' + [].map.call(src.querySelectorAll('button'), function (b, i) {
        return '<button type="button" data-i="' + i + '" class="' + (b.classList.contains('active') ? 'on' : '') + '">' + names[i] + '</button>';
      }).join('') + '</div>';
    }
    function label(o) { return o.text.replace(/\s*↓/, ', high to low').replace(/\s*↑/, ', low to high'); }
    function paint() {
      ov.innerHTML = '<div class="u2-sh"><i class="u2-hd"></i><div class="u2-sht"><h3>' + (view ? 'Sort &amp; view' : 'Sort') + '</h3><button type="button" class="u2-gb" data-x aria-label="Close">&#10005;</button></div>' +
        '<div class="u2-lbl">Sort by</div>' + [].map.call(sel.options, function (o) {
          return '<button type="button" class="u2-opt" data-v="' + o.value + '"><span>' + label(o) + '</span><i class="' + (o.value === sel.value ? 'on' : '') + '"></i></button>';
        }).join('') +
        (view ? '<div class="u2-lbl">View</div>' + seg('view', view, ['Standard', 'Minimal']) : '') +
        '<button type="button" class="u2-done" data-x>Done</button></div>';
    }
    ov.addEventListener('click', function (ev) {
      var t = ev.target;
      if (t === ov || t.closest('[data-x]')) { ov.classList.remove('in'); setTimeout(function () { ov.remove(); }, 220); if (done) done(); return; }
      var o = t.closest('.u2-opt');
      if (o) { sel.value = o.dataset.v; sel.dispatchEvent(new Event('change', { bubbles: true })); paint(); return; }
      var b = t.closest('.u2-segc button');
      if (b) { view.querySelectorAll('button')[+b.dataset.i].click(); paint(); }
    });
    ov.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') { ev.stopPropagation(); ov.querySelector('[data-x]').click(); } });
    paint(); document.body.appendChild(ov); void ov.offsetWidth; ov.classList.add('in');
    var sh = ov.querySelector('.u2-sh'); sh.tabIndex = -1; sh.style.outline = 'none'; sh.focus();
  }

  function label(o) { return o.text.replace(/\s*[↓↑]/, ''); }
  window.U2Sort = { open: function (sel, done) { openSort(sel, null, done); }, icon: SORT, label: label };

  function controls(mode, sec) {
    var row = sec.querySelector('.controls-row');
    if (!row || row.querySelector('.u2-sortbtn')) return;
    var sel = row.querySelector('select.ctrl-select'); if (!sel) return;
    var pill = document.createElement('button'); pill.type = 'button'; pill.className = 'u2-sortbtn'; pill.innerHTML = SORT + '<b></b>';
    pill.addEventListener('click', function () { sheet(sec, mode); });
    row.appendChild(pill);
    /* Artwork size (XS S M L) lives on the page, not in the sheet: the real
       segmented control moves onto the caption row, so its own listener and
       state stay the truth and nothing is duplicated. */
    var size = sec.querySelector('#' + mode + '-size'), head = sec.querySelector('.section-head');
    if (size && head) { size.classList.add('u2-size'); head.appendChild(size); }
    var view = sec.querySelector('#' + mode + '-view');
    if (view) {
      var g = document.createElement('button'); g.type = 'button'; g.className = 'u2-gb u2-gridbtn'; g.setAttribute('aria-label', 'Switch view'); g.innerHTML = GRID;
      g.addEventListener('click', function () {
        var bs = view.querySelectorAll('button'), i = [].findIndex.call(bs, function (b) { return b.classList.contains('active'); });
        bs[(i + 1) % bs.length].click();
      });
      row.appendChild(g);
    }
    sync(sec);
    sel.addEventListener('change', function () { sync(sec); });
  }

  function init() {
    Object.keys(VIEWS).forEach(function (m) {
      var sec = $('view-' + m); if (!sec) return;
      bar(m, sec); controls(m, sec);
      new MutationObserver(function () { if (sec.firstElementChild !== sec.querySelector(':scope > .u2-cbar')) bar(m, sec); }).observe(sec, { childList: true });
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
