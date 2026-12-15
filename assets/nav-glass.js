/* The mobile tab material follows the active tab without delaying navigation.
   Restored from lab-premium (0906ffa, 2026-11-24) by nav 1.01 and adapted to
   UI2's Home · + · You: the lens runs across the whole capsule (no Rate island
   on the right: --nav-glass-island-end is 0), between the two visible tabs,
   under the centre Rate disc. On in UI2 (both builds) and, as before, in the
   classic UI's Apple build. */
(function () {
  'use strict';
  var nav = document.getElementById('modes');
  var lens = document.getElementById('nav-indicator');
  var U2 = document.documentElement.classList.contains('u2');
  if (!nav || !lens || !(U2 || (window.Rights && Rights.ON))) return;

  var phone = matchMedia('(max-width: 699px)');
  // Only the tabs the bar actually shows (UI2 hides Discover and Arcade).
  var tabs = Array.from(nav.querySelectorAll('button[data-mode]:not(.nav-rate)')).filter(function (b) { return getComputedStyle(b).display !== 'none'; });
  var rate = nav.querySelector('.nav-rate');
  if (!tabs.length || !rate) return;

  var material = document.createElement('span');
  material.className = 'nav-glass-material';
  lens.appendChild(material);
  var optics = window.NavOptics && NavOptics(nav, material, wake);
  var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'nav-glass-edge');
  svg.innerHTML =
    '<defs><linearGradient id="nav-specular" gradientUnits="objectBoundingBox">' +
    '<stop offset="0" stop-color="#e0ecff" stop-opacity=".49"/><stop offset=".30" stop-color="#bdefff" stop-opacity=".07"/>' +
    '<stop offset=".57" stop-color="#f0debf" stop-opacity=".10"/><stop offset=".82" stop-color="#fffae9" stop-opacity=".5"/>' +
    '<stop offset="1" stop-color="#abcaff" stop-opacity=".25"/></linearGradient></defs>' +
    '<path fill="none" stroke="url(#nav-specular)" stroke-width="1" vector-effect="non-scaling-stroke"/>' +
    '<path class="nav-glass-rim-light" fill="none" stroke-width="1.15" stroke-linecap="round" pathLength="100" stroke-dasharray="3 9 1 87"/>';
  lens.appendChild(svg);
  var rim = svg.querySelector('path');
  var highlight = svg.querySelector('linearGradient');
  var rays = svg.querySelector('.nav-glass-rim-light');
  var cells = tabs.map(function (button) { return { button: button }; });

  var geometry, goal, active, press, pose, lit, raf = 0, last = 0, suppressUntil = 0, holdUntil = 0;
  var front = { value: 0, velocity: 0 }, rear = { value: 0, velocity: 0 };
  var lift = { value: 0, velocity: 0 }, flex = { value: 0, velocity: 0 };

  function clamp(value, lo, hi) { return Math.min(Math.max(value, lo), Math.max(lo, hi)); }
  function center() { return (front.value + rear.value) / 2; }
  function width() { return front.value - rear.value; }
  function reduced() { return window.motionReduced ? motionReduced() : matchMedia('(prefers-reduced-motion: reduce)').matches; }
  function reset(part, value) { part.value = value; part.velocity = 0; }
  // Closed-form damped spring. Position and velocity survive every target
  // change and its response is consistent on 60Hz and 120Hz screens.
  function spring(part, target, rate, damping, dt) {
    var offset = part.value - target, velocity = part.velocity;
    var frequency = Math.sqrt(rate * rate - damping * damping);
    var cos = Math.cos(frequency * dt), sin = Math.sin(frequency * dt);
    var decay = Math.exp(-damping * dt);
    var b = (velocity + damping * offset) / frequency;
    var displacement = offset * cos + b * sin;
    part.value = target + decay * displacement;
    part.velocity = decay * (-offset * frequency * sin + b * frequency * cos - damping * displacement);
    return Math.abs(part.value - target) > .06 || Math.abs(part.velocity) > .55;
  }

  function measure() {
    var height = nav.clientHeight;
    var ev = getComputedStyle(nav).getPropertyValue('--nav-glass-island-end');
    var edge = ev.trim() === '' ? 68 : (parseFloat(ev) || 0);
    var full = nav.clientWidth;
    if (height < 1 || full <= edge) return false;
    /* Which tabs the bar shows is decided by classes that can land after this
       script ran (UI2, the You tab). Read it again each measure, or the lens
       keeps a list with a hidden tab in it (never measures) or without You
       (the lens stayed on Home over the You page, iPhone 2026-12-06). */
    var shown = Array.from(nav.querySelectorAll('button[data-mode]:not(.nav-rate)')).filter(function (b) { return getComputedStyle(b).display !== 'none'; });
    if (!shown.length) return false;
    if (shown.length !== cells.length || shown.some(function (b, i) { return cells[i].button !== b; })) {
      cells.forEach(function (cell) { if (shown.indexOf(cell.button) < 0) cell.button.style.removeProperty('--nav-e'); });
      var keep = goal && shown.indexOf(goal.button) >= 0 ? goal.button : null;
      cells = shown.map(function (button) { return { button: button }; });
      emphasis = [];
      goal = keep ? cells[shown.indexOf(keep)] : null;
    }
    // A tab's own box can be unset for a frame while the page builds.
    if (cells.some(function (c) { return !c.button.offsetWidth; })) return false;
    cells.forEach(function (cell) {
      var b = cell.button;
      cell.center = b.offsetLeft + b.offsetWidth / 2;
      cell.width = b.offsetWidth - 3;
    });
    geometry = { height: height, right: full - edge };
    if (optics) optics.invalidate();
    return true;
  }

  function contour(w, h, bias) {
    var mid = h / 2, high = .7, low = h - high;
    var l = Math.min(w * .49, mid * (1.02 - bias * .34));
    var r = Math.min(w * .49, mid * (1.02 + bias * .34));
    var lx = .75, rx = w - lx;
    var xl = lx + l, xr = rx - r, k = .553;
    function p(x, y) { return x.toFixed(2) + ',' + y.toFixed(2); }
    return 'M' + p(xl, high) + ' C' + p(w * .35, high - bias * 2) + ' ' + p(w * .65, high + bias * 2) + ' ' + p(xr, high) +
      ' C' + p(xr + r * k, high) + ' ' + p(rx, mid - mid * k) + ' ' + p(rx, mid) +
      ' C' + p(rx, mid + mid * k) + ' ' + p(xr + r * k, low) + ' ' + p(xr, low) +
      ' C' + p(w * .65, low + bias * 2) + ' ' + p(w * .35, low - bias * 2) + ' ' + p(xl, low) +
      ' C' + p(xl - l * k, low) + ' ' + p(lx, mid + mid * k) + ' ' + p(lx, mid) +
      ' C' + p(lx, mid - mid * k) + ' ' + p(xl - l * k, high) + ' ' + p(xl, high) + ' Z';
  }

  function nearest(at) {
    return cells.reduce(function (best, cell) {
      return Math.abs(cell.center - at) < Math.abs(best.center - at) ? cell : best;
    });
  }
  /* GLYPH COLOUR IS COVERAGE, NOT A STATE (2026-11-24). In the App Store bar
     the blue is the lens: an icon is white outside it, blue where the glass
     covers it, and only the settled pill holds a blue icon. So each tab's
     emphasis is computed every frame from the same spring values that place
     the lens: how much of the tab the lens covers, times how much the lens
     has settled into the pill (the lifted canvas draws the blue itself). */
  var emphasis = [];
  function light(x, w, settled) {
    cells.forEach(function (cell, i) {
      var overlap = Math.min(x + w, cell.center + cell.width / 2) - Math.max(x, cell.center - cell.width / 2);
      var cover = clamp(overlap / Math.min(w, cell.width), 0, 1);
      cover = cover * cover * (3 - 2 * cover);
      var e = active === rate ? 0 : Math.round(cover * settled * 100) / 100;
      if (emphasis[i] === e) return;
      emphasis[i] = e;
      cell.button.style.setProperty('--nav-e', e);
    });
  }
  function draw() {
    var base = goal.width;
    var w = clamp(width(), base * .78, base * 1.72);
    var raised = clamp(lift.value, 0, 1.25);
    var h = geometry.height - 9 + raised * 19 - (w - base) * .19;
    var margin = 2 - raised * 9;
    var x = clamp(center() - w / 2, margin, geometry.right - w - margin);
    var y = (geometry.height - h) / 2 - raised * 2.5;
    var bend = clamp(flex.value, -1, 1);
    var path = contour(w, h, bend);
    lens.style.width = w.toFixed(2) + 'px';
    lens.style.height = h.toFixed(2) + 'px';
    lens.style.transform = 'translate3d(' + x.toFixed(2) + 'px,' + y.toFixed(2) + 'px,0)';
    lens.style.setProperty('--lens-lift', raised.toFixed(3));
    lens.style.setProperty('--lens-sweep', (50 + bend * 29).toFixed(2) + '%');
    material.style.clipPath = 'path("' + path + '")';
    if (optics && active !== rate) optics.paint(x, y, w, h, raised, bend);
    // Lifted, the lens is drawn over the tabs (its canvas carries their
    // accent-coloured, magnified glyphs); settled, it drops back behind them.
    nav.classList.toggle('nav-glass-over', !!optics && active !== rate && raised > .035);
    // The rim tracks the two moving shoulders. It is painted behind every
    // glyph, so no part of an icon is clipped, magnified or redrawn.
    rim.setAttribute('d', path);
    highlight.setAttribute('x1', (12 + bend * 26).toFixed(1) + '%');
    highlight.setAttribute('y1', '0%');
    highlight.setAttribute('x2', (84 + bend * 17).toFixed(1) + '%');
    highlight.setAttribute('y2', '100%');
    rays.setAttribute('d', path);
    rays.setAttribute('stroke', bend < 0 ? '#96e7ff' : '#c0e4a7');
    rays.setAttribute('stroke-dashoffset', String(-21 + bend * 10));
    var shown = optics ? Math.min(1, raised * 1.6) : 0;   // the canvas's own opacity (nav-optics paint)
    light(x, w, raised > .035 ? 1 - shown : 1);
  }

  function wake() { if (!raf) raf = requestAnimationFrame(frame); }
  function settle() {
    reset(front, goal.center + goal.width / 2);
    reset(rear, goal.center - goal.width / 2);
    reset(lift, 0); reset(flex, 0);
  }
  function frame(now) {
    raf = 0;
    if (!goal || !geometry || !phone.matches) { last = 0; return; }
    /* At most 25 ms of motion a frame. Building the page a tap switches to can
       stall the main thread 100-175 ms; at 40 ms the lens then leapt ~50 px in
       one frame (the "rapid taps" teleport). Normal 60/120 Hz frames are exact. */
    var dt = last ? clamp((now - last) / 1000, .004, .025) : 1 / 60;
    last = now;
    var dragging = press && press.dragging;
    if (dragging) press.x = dragX(press.clientX);
    var target = dragging ? press.x : goal.center;
    var speed = dragging ? press.speed * Math.exp(-Math.max(0, now - press.time) / 92) : (front.velocity + rear.velocity) / 2;
    var strain = clamp(speed / 970, -1, 1);
    var r = goal.width / 2, moving = false;
    if (reduced()) {
      settle();
      if (dragging) { reset(front, target + r); reset(rear, target - r); }
    } else {
      var gap = target - center();
      var direction = Math.abs(gap) > 2 ? Math.sign(gap) : Math.sign(speed);
      // Lifted, the reference lens is a wide stadium (~1.3x the tab), not a disc.
      var reach = dragging ? r * (1.24 + Math.abs(strain) * .3) : press ? r * 1.16 : r;
      /* Measured on the reference (blue centroid per frame): a tap travels a
         tab or two in ~170-200 ms with almost no overshoot. The leading edge
         runs ahead of the trailing one, which is the stretch. Under a finger
         the faster pair keeps the lens on it. */
      var lead = dragging ? 31 : 19, trail = dragging ? 22 : 14;
      moving = spring(front, target + reach, direction >= 0 ? lead : trail, (direction >= 0 ? lead : trail) * .78, dt);
      moving = spring(rear, target - reach, direction <= 0 ? lead : trail, (direction <= 0 ? lead : trail) * .78, dt) || moving;
      if (dragging) {
        // Preserve the spring's extension while removing translational lag
        // under a held finger. The saved momentum drives the release.
        var follow = target - center();
        front.value += follow;
        rear.value += follow;
        if (Math.abs(strain) > .015) moving = true;
      }
      /* Lift follows travel: a tap lifts the lens for the trip (as in the
         reference, ~170 ms for a tab or two) and it sinks back into the pill
         as it arrives — rising fast, settling slower, so the glass is seen
         to land. Held, it stays up; ~190 ms after a drag it stays up too. */
      var held = press || now < holdUntil;
      var travel = clamp(Math.abs(goal.center - center()) / (goal.width * .45), 0, 1);
      var want = held ? 1 : Math.max(Math.abs(strain) * .8, travel);
      var rising = want > lift.value;
      moving = spring(lift, want, rising ? 34 : 17, rising ? 24 : 13, dt) || moving;
      if (held && !press) moving = true;
      moving = spring(flex, strain, 27, 17, dt) || moving;
      if (!moving && !press) settle();
    }
    draw();
    nav.classList.toggle('nav-glass-in-flight', !!(moving || press));
    if (moving) wake(); else last = 0;
  }

  function sync(button, resized) {
    if (!phone.matches) {
      if (nav.classList.contains('has-nav-glass')) {
        nav.classList.remove('has-nav-glass', 'nav-glass-rate', 'nav-glass-in-flight', 'nav-glass-held', 'nav-glass-scrubbing');
        cancelAnimationFrame(raf); raf = 0; last = 0; pose = null; press = null; geometry = null;
        cells.forEach(function (cell) { cell.button.style.removeProperty('--nav-e'); }); emphasis = [];
        lens.style.removeProperty('height');
      }
      return false;
    }
    nav.classList.add('has-nav-glass');
    if (!geometry || resized) { if (!measure()) return false; }
    var useRate = button === rate;
    nav.classList.toggle('nav-glass-rate', useRate);
    active = button;
    var cell = cells.find(function (entry) { return entry.button === button; });
    /* A tab that was not laid out when the cells were measured (You, before
       its avatar arrives) is missing from them: measure again rather than
       leave the lens on the last tab it knew (it sat on Home over You). */
    if (!cell && measure()) cell = cells.find(function (entry) { return entry.button === button; });
    if (cell) goal = cell;
    if (!goal) goal = cells[0];
    if (!pose || reduced()) { pose = true; settle(); }
    draw();
    wake();
    return true;
  }

  function update() {
    var selected = nav.querySelector('button.active[data-mode]');
    if (selected && !sync(selected, true) && window.positionNavIndicator) positionNavIndicator();
  }
  // Next frame, coalesced: update() writes layout (sync/positionNavIndicator), and doing
  // that inside the observer callback could re-trigger it in the same frame (WebKit then
  // throws "ResizeObserver loop completed with undelivered notifications").
  var roRaf = 0;
  if (window.ResizeObserver) new ResizeObserver(function () {
    if (!roRaf) roRaf = requestAnimationFrame(function () { roRaf = 0; update(); });
  }).observe(nav);
  phone.addEventListener('change', update);
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) clearPress();
    else { pose = null; last = 0; update(); }
  });

  window.addEventListener('blur', function () {
    if (!press) return;
    clearPress();
    wake();
  });

  function localX(clientX) {
    var rect = nav.getBoundingClientRect();
    return rect.width ? (clientX - rect.left) * nav.clientWidth / rect.width : 0;
  }

  function dragX(clientX) {
    return clamp(localX(clientX) - press.offset, cells[0].center, cells[cells.length - 1].center);
  }

  nav.addEventListener('pointerdown', function (event) {
    if (!phone.matches || press || !event.isPrimary || event.button !== 0) return;
    // The island can expand during the same pointerdown. Read its tab
    // centres after the shell's capture handler has changed the height.
    if (!measure()) return;
    if (optics && optics.prime) optics.prime();   // snapshot now, before a tap switches page
    suppressUntil = 0;
    var button = event.target.closest('button[data-mode]');
    var at = localX(event.clientX);
    if (button === rate || at < 0 || at >= geometry.right) return;
    var withinLens = active !== rate && Math.abs(at - center()) < width() / 2;
    press = { id: event.pointerId, button: button, startX: event.clientX, startY: event.clientY,
      offset: withinLens ? at - center() : 0, clientX: event.clientX, x: center(), speed: 0, time: performance.now(), dragging: false };
    nav.classList.add('nav-glass-held');
    wake();
  });
  window.addEventListener('pointermove', function (event) {
    if (!press || press.id !== event.pointerId) return;
    var xMove = event.clientX - press.startX, yMove = event.clientY - press.startY;
    if (!press.dragging) {
      if (Math.abs(yMove) > Math.abs(xMove) && Math.abs(yMove) > 12) { clearPress(); wake(); return; }
      if (Math.abs(xMove) < 5) return;
      press.dragging = true;
      try { nav.setPointerCapture(event.pointerId); } catch (_) {}
      nav.classList.add('nav-glass-scrubbing');
    }
    var now = performance.now();
    press.clientX = event.clientX;
    var next = dragX(press.clientX);
    press.speed = clamp((next - press.x) * 1000 / Math.max(12, now - press.time), -1800, 1800);
    press.x = next;
    press.time = now;
    wake();
  }, { passive: true });
  function clearPress() {
    press = null;
    nav.classList.remove('nav-glass-held', 'nav-glass-scrubbing');
  }
  function release(event) {
    if (!press || press.id !== event.pointerId) return;
    var dragged = press.dragging;
    var destination;
    if (event.type === 'pointerup' && dragged) {
      var end = dragX(event.clientX);
      destination = nearest(end).button;
      var momentum = performance.now() - press.time < 70 ? clamp(press.speed * .42, -460, 460) : 0;
      front.velocity += momentum;
      rear.velocity += momentum;
    } else if (event.type === 'pointerup' && event.pointerType === 'touch' && press.button) {
      var target = document.elementFromPoint(event.clientX, event.clientY);
      if (target && target.closest('button') === press.button) destination = press.button;
    }
    if (dragged) holdUntil = performance.now() + 190;
    clearPress();
    if (destination) {
      suppressUntil = performance.now() + 200;
      if (!dragged || destination !== active) destination.click();
    }
    wake();
  }
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);
  window.addEventListener('lostpointercapture', function (event) {
    if (event.target === nav) release(event);
  });
  nav.addEventListener('contextmenu', function (event) {
    if (phone.matches && press) event.preventDefault();
  });
  nav.addEventListener('click', function (event) {
    if (event.isTrusted && event.detail && performance.now() < suppressUntil) {
      event.preventDefault(); event.stopImmediatePropagation();
    }
  }, true);
  window.NavGlass = { sync: sync };
  update();
})();

/* THE RATE RECORD'S TURN (1.01 final repairs). The light on the grooves used to
   be a CSS transition (press) and a CSS keyframe keyed to .active (arrival) on
   the same property: the press swung it to 120deg, the arrival restarted it from
   0 (a visible snap), leaving mid-turn dropped it back to 0, and any time the
   bar was hidden and shown the keyframe ran again. One owner now: every turn is
   a Web Animation from the angle it is at this instant to a target, so a turn
   that interrupts another carries on from where that one was. Arrival settles
   on a whole turn; leaving lets the turn in progress finish. */
(function () {
  'use strict';
  if (!document.documentElement.classList.contains('u2')) return;
  var rate = document.querySelector('#modes .nav-rate');
  var gr = rate && rate.querySelector('.nr-gr');
  if (!gr || !gr.animate) return;
  var anim = null, target = 0, from0 = 0;
  function still() {
    var m = document.documentElement.dataset.motion;
    return m === 'none' || (m !== 'full' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  // Where the light is this instant: the running turn's eased progress
  // (getComputedTiming().progress already has the easing applied).
  function now() {
    if (!anim || anim.playState !== 'running') return target;
    var p = anim.effect.getComputedTiming().progress;
    return p == null ? target : from0 + (target - from0) * p;
  }
  function turn(to, ms, ease) {
    var from = now();
    from0 = from; target = to;
    if (anim) anim.cancel();
    anim = null;
    gr.style.transform = 'rotate(' + to + 'deg)';
    if (still() || document.hidden) return;
    anim = gr.animate([{ transform: 'rotate(' + from + 'deg)' }, { transform: 'rotate(' + to + 'deg)' }], { duration: ms, easing: ease });
  }
  rate.addEventListener('pointerdown', function () { turn(now() + 90, 420, 'cubic-bezier(.2,.9,.3,1)'); });
  var was = rate.classList.contains('active');
  new MutationObserver(function () {
    var on = rate.classList.contains('active');
    if (on && !was) turn((Math.floor(now() / 360) + 2) * 360, 1700, 'cubic-bezier(.25,.75,.2,1)');
    was = on;
  }).observe(rate, { attributes: true, attributeFilter: ['class'] });
  window.__rateTurn = function () { return { target: target, now: now(), running: !!(anim && anim.playState === 'running') }; };
})();
