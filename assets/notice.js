/* ============================================================================
   NOTICE: one transient notification system (nav 1.01, 2026-12-06).

   Four things used to speak in four places: toast() a grey pill above the nav,
   discEarned() a gold pill in the same spot (they overlapped), celebrate() a
   banner over the header controls, and the Discover prompts docked to the right
   edge with a pulsing glow that tucked into a glowing edge tab. Now they share
   one stack under the status bar, one material and one set of gestures, the
   way iOS banners work:

   - newest on top, at most three; a fourth retires the oldest;
   - swipe up (or sideways) to dismiss, with the finger's speed carried into
     the exit; a short drag springs back;
   - each kind has its own dwell; pressing, hovering or focusing holds it, and
     a hidden tab holds it; an identical message refreshes instead of stacking;
   - pointer-events only on the cards, never on the strip around them, so
     nothing underneath stops working; above every sheet (z 245), so a status
     from inside a sheet is seen and interactions.js never inerts it;
   - role=status (polite) for news, role=alert for warnings; reduced motion
     fades instead of sliding.

   Notice.show({ kind, title, kicker, icon, accent, action: { label, fn },
                 ms, onDismiss(how) }) → { dismiss(how), el }
   kind: status (default) | reward | achievement | prompt | warn
   how (to onDismiss): 'timeout' | 'swipe' | 'tap' | 'close' | 'action' | 'code'
   ========================================================================== */
(function () {
  'use strict';
  var DWELL = { status: 2600, reward: 3000, achievement: 3800, prompt: 8000, warn: 5200 };
  var MAX = 3;
  var host = null, live = [];
  function reduced() { return window.motionReduced ? motionReduced() : matchMedia('(prefers-reduced-motion: reduce)').matches; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function ensureHost() {
    if (host && host.isConnected) return host;
    host = document.createElement('div');
    host.id = 'vx-notices';
    host.className = 'nt-host';
    host.setAttribute('aria-label', 'Notifications');
    document.body.appendChild(host);
    return host;
  }
  // A warning reads as one by its words: every caller passes a plain string.
  var WARN = /\b(could ?n[o']t|couldn’t|can[’']?t|cannot|failed|try again|error|is off|are off|not switched on|didn[’']?t)\b/i;

  function show(o) {
    o = typeof o === 'string' ? { title: o } : (o || {});
    var kind = o.kind || (WARN.test(o.title || '') ? 'warn' : 'status');
    var key = kind + '|' + (o.kicker || '') + '|' + (o.title || '');
    for (var i = 0; i < live.length; i++) {
      if (live[i].key === key && !live[i].gone) { live[i].refresh(); return live[i].api; }
    }
    var h = ensureHost();
    var slot = document.createElement('div');
    slot.className = 'nt-slot';
    var el = document.createElement('div');
    el.className = 'nt nt-' + kind + (o.action ? ' nt-has-act' : '');
    el.setAttribute('role', kind === 'warn' ? 'alert' : 'status');
    el.setAttribute('aria-live', kind === 'warn' ? 'assertive' : 'polite');
    if (o.accent) el.style.setProperty('--nt-acc', o.accent);
    el.innerHTML =
      (o.icon ? '<span class="nt-ic" aria-hidden="true">' + o.icon + '</span>' : '') +
      '<span class="nt-tx">' + (o.kicker ? '<span class="nt-k">' + esc(o.kicker) + '</span>' : '') +
      '<span class="nt-t">' + (o.html ? o.title : esc(o.title)) + '</span></span>' +
      (o.action ? '<button type="button" class="nt-act">' + esc(o.action.label) + '</button>' : '') +
      (kind === 'prompt' ? '<button type="button" class="nt-x" aria-label="Dismiss"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 3l6 6M9 3l-6 6"/></svg></button>' : '');
    slot.appendChild(el);
    h.insertBefore(slot, h.firstChild);   // newest on top

    var n = { key: key, gone: false, slot: slot, el: el, timer: 0, left: o.ms || DWELL[kind] || 2600, started: 0, holds: 0 };
    function run() { if (n.gone || n.holds || document.hidden) return; clearTimeout(n.timer); n.started = Date.now(); n.timer = setTimeout(function () { dismiss('timeout'); }, n.left); }
    function hold() { if (n.gone) return; if (!n.holds++ && n.started) { clearTimeout(n.timer); n.left = Math.max(900, n.left - (Date.now() - n.started)); n.started = 0; } }
    function release() { if (n.gone || !n.holds) return; if (!--n.holds) run(); }
    n.refresh = function () {
      clearTimeout(n.timer); n.left = o.ms || DWELL[kind] || 2600; n.started = 0;
      el.classList.remove('nt-pulse'); void el.offsetWidth; el.classList.add('nt-pulse');
      run();
    };
    function dismiss(how, vx, vy) {
      if (n.gone) return;
      n.gone = true; clearTimeout(n.timer);
      live = live.filter(function (x) { return x !== n; });
      el.style.pointerEvents = 'none';
      // The exit carries the finger's direction; otherwise it rises back under the status bar.
      var dx = vx || 0, dy = vy == null ? -1 : vy;
      if (reduced()) { el.style.transition = 'opacity .2s linear'; el.style.opacity = '0'; }
      else {
        el.style.transition = 'transform .32s cubic-bezier(.3,.7,.4,1), opacity .28s ease';
        var tx = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : -1) * (innerWidth * .9) : 0;
        var ty = tx ? 0 : -(el.offsetHeight + 40);
        el.style.transform = 'translate3d(' + (tx || (el._dx || 0)) + 'px,' + (ty || (el._dy || 0)) + 'px,0)';
        el.style.opacity = '0';
      }
      // Then the slot closes, so the cards below glide up into the gap.
      setTimeout(function () {
        slot.style.height = slot.offsetHeight + 'px'; void slot.offsetHeight;
        slot.classList.add('nt-closing'); slot.style.height = '0px';
        setTimeout(function () { if (slot.parentNode) slot.parentNode.removeChild(slot); }, reduced() ? 0 : 260);
      }, reduced() ? 120 : 200);
      if (o.onDismiss) try { o.onDismiss(how); } catch (e) {}
    }
    n.api = { el: el, dismiss: function (how) { dismiss(how || 'code'); } };

    // ---- gestures: swipe up or sideways to dismiss; a tap on news dismisses it
    var p = null;
    el.addEventListener('pointerdown', function (e) {
      if (n.gone || !e.isPrimary || (e.button && e.button !== 0)) return;
      if (e.target.closest('.nt-act, .nt-x')) return;
      p = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), dx: 0, dy: 0, vx: 0, vy: 0, moved: false };
      hold();
    });
    el.addEventListener('pointermove', function (e) {
      if (!p || p.id !== e.pointerId) return;
      var dx = e.clientX - p.x, dy = e.clientY - p.y, now = performance.now(), dt = Math.max(8, now - p.t);
      if (!p.moved && Math.hypot(dx, dy) < 6) return;
      if (!p.moved) { p.moved = true; el.classList.add('nt-drag'); try { el.setPointerCapture(e.pointerId); } catch (x) {} }
      p.vx = (dx - p.dx) / dt; p.vy = (dy - p.dy) / dt; p.dx = dx; p.dy = dy; p.t = now;
      // Down is resisted (it has nowhere to go); up and sideways follow the finger.
      var ry = dy > 0 ? dy * .25 : dy;
      el._dx = dx; el._dy = ry;
      el.style.transform = 'translate3d(' + dx + 'px,' + ry + 'px,0)';
      el.style.opacity = String(Math.max(.25, 1 - Math.max(Math.abs(dx) / (innerWidth * .7), -ry / 120)));
    });
    function end(e) {
      if (!p || p.id !== e.pointerId) return;
      var q = p; p = null;
      el.classList.remove('nt-drag');
      if (!q.moved) {
        release();
        if (e.type === 'pointerup' && kind !== 'prompt') dismiss('tap');
        return;
      }
      var flungUp = q.dy < -28 || q.vy < -.45, flungSide = Math.abs(q.dx) > 90 || Math.abs(q.vx) > .7;
      if (e.type === 'pointerup' && (flungUp || flungSide)) { dismiss('swipe', flungSide && !flungUp ? q.dx : 0, flungUp ? -1 : 0); return; }
      // Back to rest on a spring-like ease.
      el.style.transition = 'transform .36s cubic-bezier(.2,1.2,.35,1), opacity .2s ease';
      el.style.transform = ''; el.style.opacity = ''; el._dx = el._dy = 0;
      setTimeout(function () { if (!n.gone) el.style.transition = ''; }, 380);
      release();
    }
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('mouseenter', hold);
    el.addEventListener('mouseleave', release);
    el.addEventListener('focusin', hold);
    el.addEventListener('focusout', release);
    var act = el.querySelector('.nt-act');
    if (act) act.addEventListener('click', function () { dismiss('action'); try { o.action.fn(); } catch (e) {} });
    var x = el.querySelector('.nt-x');
    if (x) x.addEventListener('click', function () { dismiss('close'); });

    live.unshift(n);
    while (live.length > MAX) live[live.length - 1].api.dismiss('code');
    requestAnimationFrame(function () { el.classList.add('nt-in'); });
    run();
    return n.api;
  }
  document.addEventListener('visibilitychange', function () {
    live.forEach(function (n) {
      if (document.hidden) { clearTimeout(n.timer); if (n.started) { n.left = Math.max(900, n.left - (Date.now() - n.started)); n.started = 0; } }
      else if (!n.holds) { n.started = Date.now(); n.timer = setTimeout(function () { n.api.dismiss('timeout'); }, n.left); }
    });
  });
  function mark() { document.body.classList.add('has-notice'); }
  if (document.body) mark(); else document.addEventListener('DOMContentLoaded', mark);
  window.Notice = {
    show: show,
    clear: function () { live.slice().forEach(function (n) { n.api.dismiss('code'); }); },
    count: function () { return live.length; }
  };
})();
