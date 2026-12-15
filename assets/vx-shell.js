/* ================================================================
   VINALL app shell (1.0.2): one bottom clearance for every page.

   The floating nav is fixed, so a page has to end high enough for its last
   card to scroll completely clear of it. Pages used to guess that height on
   their own (104px here, nav-sp + 10 there, overflow: hidden "still screens"
   elsewhere), and every new card broke one of the guesses.

   This measures the nav as it really is (its height changes with text size,
   and it floats over the home indicator) and writes the distance from its top
   edge to the bottom of the viewport, plus air, to <html> as --vx-nav-clear.
   index.html's last style block pads <body> with it; nothing else adds a
   number of its own. When the nav is hidden (a sheet is up, desktop width),
   the clearance falls back to the safe area plus air.

   Never measures while the nav is minimised (it shrinks on scroll and comes
   back at the end of a page, which is exactly where the clearance matters).
   ================================================================ */
(function () {
  'use strict';
  if (window.VxShell) return;
  var AIR = 18, last = '', raf = 0;
  var root = document.documentElement;

  function measure() {
    raf = 0;
    var nav = document.querySelector('nav.modes');
    if (!nav || nav.classList.contains('is-min')) return;
    var cs = getComputedStyle(nav);
    if (cs.display === 'none' || cs.position !== 'fixed') { set(''); return; }
    var r = nav.getBoundingClientRect();
    if (!r.height) return;
    // Distance from the nav's top edge to the layout viewport's bottom. The nav is
    // fixed to the layout viewport; the visual viewport shrinks with the keyboard,
    // and a page must not grow by a keyboard's height.
    var vh = root.clientHeight || window.innerHeight;
    var clear = Math.max(0, Math.round(vh - r.top)) + AIR;
    if (clear < 40 || clear > 260) return; // mid-transition or off-screen: keep the last good value
    set(clear + 'px');
  }
  function set(v) {
    if (v === last) return;
    last = v;
    if (v) root.style.setProperty('--vx-nav-clear', v); else root.style.removeProperty('--vx-nav-clear');
  }
  function soon() { if (!raf) raf = requestAnimationFrame(measure); }

  window.addEventListener('resize', soon);
  window.addEventListener('orientationchange', soon);
  window.addEventListener('vinall:view', soon);
  function watch() {
    var nav = document.querySelector('nav.modes');
    if (!nav) return;
    if (window.ResizeObserver) new ResizeObserver(soon).observe(nav);
    new MutationObserver(soon).observe(nav, { attributes: true, attributeFilter: ['class', 'style'] });
    soon();
    // fonts and the glass nav settle after first paint
    setTimeout(soon, 400); setTimeout(soon, 1500);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch); else watch();

  window.VxShell = { measure: measure, clearance: function () { return last; } };
})();
