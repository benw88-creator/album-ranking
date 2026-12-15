/* ================================================================
   VINALL ∞ (1.0.2, LAB ONLY): simulated membership, paywall, upgrade.

   WHAT THIS IS. A prototype of the paid tier, VINALL ∞. Nothing here can
   take money: there is no StoreKit call, no server write, no product id.
   The "membership" is a local flag per account id in localStorage
   (vinall_inf_sim_v1), never in SYNC_KEYS, never sent anywhere.

   WHERE IT RUNS. Only on the Lab: vinall-lab*.vercel.app / vinall-*.vercel.app
   deploy URLs / localhost on the web, and in the native app only when its API
   host is the Lab's. Anywhere else this file returns before touching anything,
   so window.Entitlements stays absent and every gated seam stays free.

   CONTRACT (shared with VINALL Calendar and the Arcade seams; the archived
   shape in docs/handover/ENTITLEMENTS-1.02.md on archive/1.02-lab-main):
     Entitlements.has('unlimited')                 simulated membership
     Entitlements.require('unlimited', {from, onUnlock, onDismiss})
     Entitlements.open(from)                       opens the paywall
     Entitlements.gated() / teasers() / source()   teasers() false for 13-17
     window events 'vinall:entitlement' + 'vinall:entitlements' {unlimited, source, was}
     <html>.is-unlimited / .is-unlimited-sim
   Never gate anything server-side or protected on has(): it is UI only.

   Lab test shortcuts: ?inf=open, ?inf=reset. Settings → VINALL ∞ → Reset.
   Silent by rule (the five owner sounds are not for this); haptics carry it.
   ================================================================ */
(function () {
  'use strict';
  if (window.InfinityLab) return;

  function labHost() {
    try {
      if (window.Native && Native.on) return /vinall-lab/.test(String(Native.api || ''));
      return /^(vinall-lab\.vercel\.app|vinall-[a-z0-9-]+\.vercel\.app|localhost|127\.0\.0\.1)$/.test(location.hostname);
    } catch (e) { return false; }
  }
  /* MONETISATION: THE ONE SWITCH (owner 2026-12-12: VINALL ∞ deferred to 1.0.3).
     false: no paywall, no ∞ card, Settings row, badge, price or upgrade anywhere, on every host.
       window.Entitlements becomes the free source below: everyone takes the member path of every
       seam (Calendar Month Recap + Song of the Month + share cards, Crossword archive, Imposter
       Untimed practice, app icons) with nothing to buy. paid() false tells a seam to hide its ∞ marks.
     true: the simulated tier below, Lab hosts only, exactly as before (reactivate for 1.0.3 here).
     Lab-only preview of the dormant tier (owner + its specs): localStorage vinall_inf_live = '1'. */
  var MONETISATION = false;
  function labPreview() { try { return labHost() && localStorage.getItem('vinall_inf_live') === '1'; } catch (e) { return false; } }
  if (!MONETISATION && !labPreview()) {
    if (window.Entitlements) return; // a real source exists: never shadow it
    window.Entitlements = {
      has: function (name) { return name === 'unlimited'; },
      require: function () { return true; },   // always held: callers run their own continuation
      open: function () {},
      gated: function () { return true; },     // seams are live (Imposter offers practice)...
      teasers: function () { return false; },  // ...but nothing is ever advertised
      source: function () { return 'free'; },
      paid: function () { return false; },
      state: function () { return { member: true, free: true }; }
    };
    ['vinall:entitlement', 'vinall:entitlements'].forEach(function (n) {
      try { window.dispatchEvent(new CustomEvent(n, { detail: { unlimited: true, source: 'free', was: false } })); } catch (e) {}
    });
    return;
  }
  if (!labHost()) return;
  if (window.Entitlements) return; // a real source exists: never shadow it

  var CSS = '/assets/inf/inf.css?v=pwglint2';
  (function () { var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = CSS; document.head.appendChild(l); })();

  /* ---------------- membership (simulated) ---------------- */
  var KEY = 'vinall_inf_sim_v1';
  var TRIAL_DAYS = 7;
  // Two plans (owner 2026-12-10, final paywall): annual preselected. UK prices.
  var PLANS = { month: { price: '£2.99', per: 'month' }, year: { price: '£19.99', per: 'year' } };
  var PRICE = PLANS.month.price;
  var plan = 'year';

  function user() { try { return (window.Cloud && Cloud.getUser && Cloud.getUser()) || null; } catch (e) { return null; } }
  function uid() { var u = user(); return (u && u.id) || 'guest'; }
  function minor() { var u = user(); return !!(u && u.user_metadata && u.user_metadata.age_band === '13-17'); }
  function all() { try { var v = JSON.parse(localStorage.getItem(KEY)); return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; } }
  function mine() { var r = all()[uid()]; return r && r.since ? r : null; }
  function write(rec) {
    var a = all();
    if (rec) a[uid()] = rec; else delete a[uid()];
    try { localStorage.setItem(KEY, JSON.stringify(a)); } catch (e) {}
  }
  function daysLeft() {
    var r = mine(); if (!r) return 0;
    return Math.max(0, Math.ceil((r.since + TRIAL_DAYS * 864e5 - Date.now()) / 864e5));
  }

  var lastSeen = null;
  function sync() {
    var now = !!mine(), was = lastSeen;
    var h = document.documentElement;
    h.classList.toggle('is-unlimited', now);
    h.classList.toggle('is-unlimited-sim', now);
    lastSeen = now;
    renderEntries();
    if (was !== null && was !== now) {
      var d = { unlimited: now, source: now ? 'simulated' : 'none', was: was };
      ['vinall:entitlement', 'vinall:entitlements'].forEach(function (n) {
        try { window.dispatchEvent(new CustomEvent(n, { detail: d })); } catch (e) {}
      });
    }
  }
  // Account switches change the answer: follow the signed-in id.
  var lastUid = uid();
  setInterval(function () { var u = uid(); if (u !== lastUid) { lastUid = u; sync(); } }, 1500);

  var pending = null; // require() callbacks waiting on the paywall

  window.Entitlements = {
    has: function (name) { return name === 'unlimited' && !!mine(); },
    require: function (name, o) {
      o = o || {};
      if (this.has(name)) return true;
      if (!this.teasers()) { if (o.onDismiss) try { o.onDismiss(); } catch (e) {} return false; }
      pending = o;
      open({ from: o.from || 'feature' });
      return false;
    },
    open: function (from) { open({ from: from || 'app' }); },
    gated: function () { return true; },
    paid: function () { return true; },
    teasers: function () { return !minor(); },
    source: function () { return mine() ? 'simulated' : 'none'; },
    state: function () { var r = mine(); return r ? { member: true, plan: r.plan, since: r.since, trialDaysLeft: daysLeft(), simulated: true } : { member: false }; }
  };

  function activate(p) { write({ since: Date.now(), plan: PLANS[p] ? p : 'month', sim: true }); sync(); }
  function planOf() { var r = mine(); return PLANS[r && r.plan] || PLANS.month; }
  function resetToBasic() { write(null); sync(); }

  /* ---------------- helpers ---------------- */
  function reduced() {
    try { if (window.motionReduced) return !!motionReduced(); } catch (e) {}
    return !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  function buzz(k) { try { if (window.buzz) window.buzz(k); } catch (e) {} }
  function toast(m) { try { if (window.toast) window.toast(m); } catch (e) {} }
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function later(fn, ms) { var id = setTimeout(fn, ms); timers.push(id); return id; }
  var timers = [];
  function clearTimers() { timers.forEach(clearTimeout); timers = []; }

  /* ---------------- the identity ----------------
     THE MARK. A geometric infinity: two circles joined by the two lines tangent
     to both, crossing at the centre at 92°. The line that runs lower-left to
     upper-right passes under the other one (a 2.4-unit gap either side), so the
     mark reads as one continuous, woven stroke rather than a glyph. It is one
     open path with butt ends at the gap: no masks, so it can be traced with
     stroke-dashoffset (the hero's travelling light, the upgrade's draw).
     Stroke 5.6 at a 40-unit height: the same weight as the VINALL wordmark's
     letters, so the lockup is one family.
     THE LOCKUP. The real VINALL wordmark (the sign-in screen's polygons, owner
     reference 2026-12-06, 40 high, wide tracking) followed by the mark at cap
     height, one letter-space after the last L. The only place "∞" appears as
     a typed character is in prose and screen-reader labels. */
  var MARK_D = 'M3.61 -3.75L11.5 -11.94A17.2 17.2 0 1 1 11.5 11.94L-11.5 -11.94A17.2 17.2 0 1 0 -11.5 11.94L-3.61 3.75';
  var LETTERS = ['0,0 6.3,0 24.2,33.6 42.1,0 48.4,0 27.2,40 21.2,40', '123.4,0 129,0 129,40 123.4,40',
    '203.7,0 209.3,0 240.9,31 240.9,0 246.5,0 246.5,40 240.9,40 209.3,9 209.3,40 203.7,40',
    '319,40 337.6,0 343.2,0 361.8,40 355.5,40 340.4,6.8 325.3,40', '434.3,0 439.9,0 439.9,34.4 463.1,34.4 463.1,40 434.3,40',
    '533,0 538.6,0 538.6,34.4 561.7,34.4 561.7,40 533,40'];
  var gN = 0;
  function grad(id) {
    return '<linearGradient id="' + id + '" x1="-44" y1="-20" x2="44" y2="20" gradientUnits="userSpaceOnUse">' +
      '<stop offset="0" stop-color="#F4E4BE"/><stop offset=".48" stop-color="#E3B86E"/><stop offset="1" stop-color="#C38F45"/></linearGradient>';
  }
  // o.trace: adds the travelling-light path; o.label: accessible name
  function mark(cls, o) {
    o = o || {}; var id = 'infm' + (++gN);
    return '<svg class="inf-mark ' + (cls || '') + '" viewBox="-46.5 -22.5 93 45" ' + (o.label ? 'role="img" aria-label="' + o.label + '"' : 'aria-hidden="true"') + ' focusable="false">' +
      '<defs>' + grad(id) + '</defs>' +
      '<path class="inf-mark-p" d="' + MARK_D + '" pathLength="100" fill="none" stroke="url(#' + id + ')" stroke-width="5.6"/>' +
      (o.trace ? '<path class="inf-mark-t" d="' + MARK_D + '" pathLength="100" fill="none" stroke="#FFF6E2" stroke-width="5.6"/>' : '') +
      '</svg>';
  }
  function lockup(cls, o) {
    o = o || {}; var id = 'infl' + (++gN);
    return '<svg class="inf-lk ' + (cls || '') + '" viewBox="-6 -6 742 52" role="img" aria-label="VINALL ∞" focusable="false">' +
      '<defs>' + grad(id) + '</defs><g class="inf-lk-w" fill="currentColor">' +
      LETTERS.map(function (p, i) { return '<polygon style="--i:' + i + '" points="' + p + '"/>'; }).join('') + '</g>' +
      '<g class="inf-lk-m" transform="translate(680 20)"><path class="inf-mark-p" d="' + MARK_D + '" pathLength="100" fill="none" stroke="url(#' + id + ')" stroke-width="5.6"/>' +
      (o.trace ? '<path class="inf-mark-t" d="' + MARK_D + '" pathLength="100" fill="none" stroke="#FFF6E2" stroke-width="5.6"/>' : '') + '</g></svg>';
  }
  // kept for callers that asked for the old symbol
  function sym(cls) { return mark(cls); }

  /* ---------------- what each tier really has ----------------
     Only what is built, works and may be sold (owner brief 2026-12-10):
     no monthly Replays, no themes or finishes, no "early access". Basic keeps
     everything it had; ∞ adds the Calendar keepsakes and two Arcade extras.
     Song Rush and anything else built on Deezer data stay free by rule. */
  /* Final paywall table (owner reference 2026-12-10): order and ticks exactly as
     designed. LAB: several Unlimited rows are not built yet (advanced stats,
     unlimited Arcade, cosmetics) and Calendar is free in main (Replay is off for this
     release, archive/replay/, so it is not offered here); the
     exclusive app icons are built (assets/appicon/, native in AppDelegate.swift);
     the copy must be made true before anything here is sold. */
  var ICO = {
    layers: '<g transform="translate(0.1 0.8)"><path d="M12 3.9l8.6 4.1L12 12.1 3.4 8z"/><path d="M3.4 11.9l8.6 4.1 8.6-4.1"/><path d="M3.4 15.9l8.6 4.1 8.6-4.1"/></g>',
    compass: '<g transform="translate(0.2 0.5)"><circle cx="12" cy="12.2" r="8.6"/><path d="M14.6 7.4L12.6 13 8.4 16.9 10.4 11.3z"/></g>',
    bars: '<g transform="translate(0.1 0.9)"><rect x="3.9" y="13.7" width="2.8" height="5.9" rx="1.4"/><rect x="10.7" y="8.7" width="2.8" height="10.9" rx="1.4"/><rect x="17.5" y="4.5" width="2.8" height="15.1" rx="1.4"/></g>',
    adv: '<g transform="translate(0.3 0.5)"><rect x="4.4" y="16.9" width="2.5" height="3.1" rx="1.25"/><rect x="10.8" y="13.6" width="2.5" height="6.4" rx="1.25"/><rect x="17.3" y="11.5" width="2.5" height="8.5" rx="1.25"/><path d="M4 13l5.8-4.6 3.5 2.6 6.2-6.1"/><path d="M15.6 4.8h3.9v3.9"/></g>',
    pad: '<g transform="translate(.2 .3)"><path d="M7.4 5.6h10c1.8 0 3 1 3.5 2.8l1 6.8c.4 2.4-.8 3.9-2.4 3.9-1.1 0-1.9-.6-2.6-1.6l-1-1.4H8.9l-1 1.4c-.7 1-1.5 1.6-2.6 1.6-1.6 0-2.8-1.5-2.4-3.9l1-6.8C4.4 6.6 5.6 5.6 7.4 5.6z"/><path d="M6.9 10.9h3.4M8.6 9.2v3.4"/><circle cx="15" cy="11" r=".6" fill="currentColor" stroke="none"/><circle cx="16.9" cy="9.5" r=".6" fill="currentColor" stroke="none"/><circle cx="18.8" cy="11" r=".6" fill="currentColor" stroke="none"/><circle cx="16.9" cy="12.5" r=".6" fill="currentColor" stroke="none"/></g>',
    play: '<g transform="translate(0.8 0)"><path d="M5.3 4.6L19.8 12.5 5.3 20.4z"/><path d="M9.7 11.4l2 1.5-2 1.5z" fill="currentColor" stroke-width=".8"/></g>',
    cal: '<g transform="translate(-0.3 0.6)"><rect x="4.1" y="5.6" width="16.8" height="14.9" rx="2.8"/><path d="M4.1 9.6h16.8M8 3.4v3.6M16.6 3.4v3.6"/><path d="M8.3 14.1h.01M12.5 14.1h.01M16.7 14.1h.01M8.3 17.6h.01M12.5 17.6h.01" stroke-width="2.2"/></g>',
    paint: '<g transform="translate(0 0.3)"><path d="M12 3.4a8.6 8.6 0 100 17.2c1 0 1.7-.7 1.7-1.6 0-.5-.2-.9-.5-1.2a1.6 1.6 0 01-.4-1.1c0-.9.7-1.6 1.6-1.6h1.9a4.4 4.4 0 004.3-4.3c0-4.3-3.8-7.4-8.6-7.4z"/><circle cx="7.5" cy="9.3" r=".95" fill="currentColor" stroke="none"/><circle cx="11.2" cy="7.2" r=".95" fill="currentColor" stroke="none"/><circle cx="15" cy="8.8" r=".95" fill="currentColor" stroke="none"/><circle cx="17.6" cy="11.3" r=".95" fill="currentColor" stroke="none"/><circle cx="7.2" cy="13.3" r=".95" fill="currentColor" stroke="none"/></g>'
  };
  var ROWS = [
    ['Unlimited ratings', true, 'layers'],
    ['Personalised music discovery', true, 'compass'],
    ['Listening statistics', true, 'bars'],
    ['Advanced listening statistics', false, 'adv'],
    ['Unlimited Arcade', false, 'pad'],
    ['VINALL Calendar', false, 'cal'],
    ['Exclusive cosmetics & app icons', false, 'paint']
  ];
  var OPENED = ['Month recaps and Song of the Month', 'Week, month and year share cards', 'Music Crossword archive', 'Untimed Imposter practice', 'Exclusive app icons'];
  var ICONS_ROW = 'Exclusive app icons'; // opens the App Icon page (assets/appicon/appicon.js)
  var TICK = '<svg class="inf-yes" viewBox="0 0 16 16" role="img" aria-label="Included"><path d="M3.6 8.4l2.9 2.9 5.9-6.4" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var DASH = '<span class="inf-no" role="img" aria-label="Not included"></span>';
  function icon(k) { return '<span class="inf-ic" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' + ICO[k] + '</svg></span>'; }

  /* THE RIBBON. The owner's final reference (851x1847, 2026-12-11) is the
     artwork: ribbon.webp is its own pixels, rows 96..612 (frame y 44.3..282.5),
     Lanczos to 3x (2553 wide) with a light unsharp mask, lossless WebP, with the baked-in wordmark and headline painted out and the
     translucent close disc un-composited, so nothing is redrawn or restyled.
     ribbon-matte.webp is the ribbon's luminance; the light (inf.css) is seen
     only through it. Reduced motion: the still alone. */
  function ribbon() {
    return '<img class="inf-rb" src="/assets/inf/ribbon.webp?v=rbglint2" alt="" aria-hidden="true" decoding="async">' +
      '<i class="inf-rb-bl" aria-hidden="true"><i></i></i><i class="inf-rb-hl" aria-hidden="true"><i class="inf-rb-spot"></i></i>';
  }
  function wordmark() {
    return '<svg class="inf-wm" viewBox="0 0 561.7 40" preserveAspectRatio="none" role="img" aria-label="VINALL" focusable="false"><g fill="currentColor">' +
      LETTERS.map(function (p) { return '<polygon points="' + p + '"/>'; }).join('') + '</g></svg>';
  }
  function outlineMark() {
    return '<svg class="inf-om" viewBox="-44.3 -20.4 88.6 40.8" preserveAspectRatio="none" aria-hidden="true" focusable="false">' +
      '<defs><linearGradient id="inf-om-g" x1="-44" y1="-20" x2="44" y2="20" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#F6EEDF"/><stop offset=".55" stop-color="#EFE3CB"/><stop offset="1" stop-color="#E2CBA6"/></linearGradient></defs>' +
      '<path class="inf-om-s" d="' + MARK_D + '" fill="none"/>' +
      '<path class="inf-om-p" d="' + MARK_D + '" fill="none" stroke="url(#inf-om-g)"/></svg>';
  }
  function offerText() { var p = PLANS[plan]; return '<b>7 days free</b>, then ' + p.price + ' a ' + p.per; }
  function setPlan(p) {
    if (!PLANS[p] || !el) return;
    plan = p;
    $$('[data-inf-plan]', el).forEach(function (b) {
      var on = b.getAttribute('data-inf-plan') === p;
      b.classList.toggle('is-sel', on); b.setAttribute('aria-checked', on ? 'true' : 'false');
    });
    var o = $('[data-inf-offer]', el); if (o) o.innerHTML = offerText();
  }

  /* ---------------- paywall ---------------- */
  var el = null, proxy = null, from = 'app', busy = false, lastFocus = null;

  /* The final design is drawn on a fixed 393x852 frame (the reference's own
     geometry, safe areas included) and scaled to the screen by fit(): one
     screen on every phone, nothing reflows, nothing shifts. */
  function salesHTML() {
    var X = '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>';
    var CK = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 8.4l2.6 2.6L12 5.4" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    return '<div class="inf-fr">' + ribbon() +
      '<button type="button" class="inf-x inf-x-fr" aria-label="Close, continue with Basic" data-inf-close>' + X + '</button>' +
      '<header class="inf-hero">' + wordmark() + '<h1 class="inf-h" id="inf-h">Level Up Your<br>Listening.</h1></header>' +
      '<section class="inf-cmp" aria-label="VINALL Basic and VINALL Unlimited compared">' +
        '<i class="inf-panel" aria-hidden="true"></i>' +
        '<div class="inf-cmp-hd"><span></span><span></span>' +
          '<span class="inf-col inf-col-b"><b>Basic</b><small>Free</small></span>' +
          '<span class="inf-col inf-col-i">' + outlineMark() + '<b>Unlimited</b><small>' + PLANS.month.price + '/mo</small></span>' +
        '</div>' +
        ROWS.map(function (r, i) {
          return '<div class="inf-row" style="--i:' + i + '">' + icon(r[2]) + '<span class="inf-row-n">' + r[0] + '</span><span class="inf-c">' + (r[1] ? TICK : DASH) + '</span><span class="inf-c inf-c-i">' + TICK + '</span></div>';
        }).join('') +
      '</section>' +
      '<div class="inf-plans" role="radiogroup" aria-label="Choose a plan">' +
        '<button type="button" role="radio" class="inf-plan" data-inf-plan="month" aria-checked="false"><b>' + PLANS.month.price + ' / month</b></button>' +
        '<button type="button" role="radio" class="inf-plan" data-inf-plan="year" aria-checked="false"><b>' + PLANS.year.price + ' / year</b><small>Save 44%</small><i class="inf-plan-ck">' + CK + '</i></button>' +
      '</div>' +
      '<p class="inf-offer" data-inf-offer aria-live="polite"></p>' +
      '<button type="button" class="inf-cta" data-inf-cta><span class="inf-cta-t">Start 7-day free trial</span></button>' +
      '<button type="button" class="inf-basic" data-inf-basic>Continue with Basic</button>' +
      '<div class="inf-links"><button type="button" data-inf-restore>Restore purchases</button><span aria-hidden="true"></span><a href="/terms.html" target="_blank" rel="noopener">Terms</a><span aria-hidden="true"></span><a href="/privacy.html" target="_blank" rel="noopener">Privacy</a></div>' +
    '</div>';
  }
  function footHTML() { return ''; }
  function memberHTML() {
    var d = daysLeft(), p = planOf();
    return '<header class="inf-hero inf-hero-member">' +
        '<div class="inf-stage">' + lockup('inf-hero-lk', { trace: true }) + '</div>' +
        '<h1 class="inf-h" id="inf-h">You’re a member.</h1>' +
        '<p class="inf-sub">' + (d ? 'Free trial: ' + d + (d === 1 ? ' day' : ' days') + ' left, then ' + p.price + ' a ' + p.per + '.' : 'Your trial has finished.') + '</p>' +
      '</header>' +
      '<section class="inf-own"><h2 class="inf-kick">Open to you</h2>' + OPENED.map(function (t, i) {
        if (t === ICONS_ROW && window.AppIcons) return '<button type="button" class="inf-own-r aic-own" data-aic-open="unlimited" style="--i:' + i + '">' + t + '<span class="aic-row-chev" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="M6 3.5l4.5 4.5L6 12.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></span></button>';
        return '<div class="inf-own-r" style="--i:' + i + '">' + t + '</div>';
      }).join('') + '</section>';
  }
  function memberFoot() {
    return '<button type="button" class="inf-cta" data-inf-done><span class="inf-cta-t">Done</span></button>' +
      '<p class="inf-fine"><span class="inf-sim">Lab test membership. Nothing is ever charged.</span></p>' +
      '<div class="inf-links"><button type="button" data-inf-reset>Reset to Basic (Lab test)</button></div>';
  }

  function build() {
    el = document.createElement('div');
    el.className = 'inf-pw';
    el.id = 'inf-paywall';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-labelledby', 'inf-h');
    el.tabIndex = -1;
    el.innerHTML = '<div class="inf-bg" aria-hidden="true"><i class="inf-bg-g"></i><i class="inf-bg-l"></i></div>' +
      '<button type="button" class="inf-x" aria-label="Close, continue with Basic" data-inf-close><svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></button>' +
      '<div class="inf-scroll"><div class="inf-page"><div class="inf-body"></div><footer class="inf-foot"></footer></div></div>' +
      '<div class="inf-reveal" aria-live="polite"></div><i class="inf-probe" aria-hidden="true"></i>';
    document.body.appendChild(el);
    el.addEventListener('click', onClick);
    el.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(!!mine() && busy); });
    // Back closes the paywall like any sheet: a hidden .modal proxy rides the
    // app's layer history (index.html __watchLayer); the paywall follows it.
    proxy = document.createElement('div');
    proxy.className = 'modal inf-proxy'; proxy.setAttribute('aria-hidden', 'true');
    proxy.style.cssText = 'display:none!important';
    document.body.appendChild(proxy);
    if (window.__watchLayer) window.__watchLayer(proxy);
    new MutationObserver(function () {
      if (!proxy.classList.contains('open') && el.classList.contains('is-open') && !el.classList.contains('is-out')) close(!!mine() && busy);
    }).observe(proxy, { attributes: true, attributeFilter: ['class'] });
  }

  function paint() {
    var member = !!mine();
    el.classList.toggle('is-member', member);
    $('.inf-body', el).innerHTML = member ? memberHTML() : salesHTML();
    $('.inf-foot', el).innerHTML = member ? memberFoot() : footHTML();
    if (!member) { plan = 'year'; setPlan('year'); }
  }

  function onClick(e) {
    var t = e.target;
    // Close, Back and Continue always work, even mid-sequence: the membership is
    // already on by then, so leaving early only skips the celebration.
    if (t.closest('[data-inf-close]')) { close(!!mine() && busy); return; }
    if (t.closest('[data-inf-go]')) { buzz('tap'); close(true); return; }
    if (busy) return;
    var pb = t.closest('[data-inf-plan]');
    if (pb) { if (pb.getAttribute('data-inf-plan') !== plan) { buzz('tap'); setPlan(pb.getAttribute('data-inf-plan')); } return; }
    if (t.closest('[data-inf-cta]')) { upgrade(); return; }
    if (t.closest('[data-inf-basic]')) { buzz('tap'); close(false); return; }
    if (t.closest('[data-inf-restore]')) { toast(mine() ? 'VINALL ∞ is already on' : 'Nothing to restore. This is a Lab preview.'); return; }
    if (t.closest('[data-inf-done]')) { close(false); return; }
    if (t.closest('[data-inf-reset]')) { resetToBasic(); buzz('soft'); toast('Back on VINALL Basic (Lab test)'); paint(); fit(); return; }
  }

  // One screen: the page is laid out to fit; if it cannot (large accessibility
  // text, a very short window) it scrolls instead of clipping.
  function fit() {
    if (!el) return;
    var fr = $('.inf-fr', el);
    if (fr) {
      // scale the 393x852 design to fit; if the real top inset is deeper than
      // the design's (59, the Dynamic Island), drop the frame by the difference
      var W = el.clientWidth, H = el.clientHeight, pr = $('.inf-probe', el);
      var st = pr ? parseFloat(getComputedStyle(pr).paddingTop) || 0 : 0;
      var k = Math.min(W / 393, H / 852, 1.25), sh = Math.max(0, st - 59 * k);
      if (sh) k = Math.min(W / 393, (H - sh) / 852, 1.25);
      el.style.setProperty('--k', k.toFixed(4));
      el.style.setProperty('--fy', Math.round(sh + Math.max(0, (H - sh - 852 * k) / 2)) + 'px');
      el.classList.remove('is-tall');
      el.classList.toggle('is-boxed', W - 393 * k > 4); // frame narrower than the screen: the ribbon feathers out at its sides
      return;
    }
    var sc = $('.inf-scroll', el);
    el.classList.toggle('is-tall', sc.scrollHeight > sc.clientHeight + 1);
  }

  function open(o) {
    o = o || {};
    if (!Entitlements.teasers() && !mine()) return; // 13-17: no invitation
    from = o.from || 'app';
    if (!el) build();
    if (el.classList.contains('is-open')) return;
    clearTimers(); busy = false;
    lastFocus = document.activeElement;
    el.className = 'inf-pw' + (reduced() ? ' is-rm' : '');
    $('.inf-reveal', el).innerHTML = '';
    paint();
    document.documentElement.classList.add('inf-lock');
    el.classList.add('is-open');
    // Re-append so this proxy is the last open layer (the App Icon page has
    // its own): popstate closes the last one in the DOM, which must be the top.
    document.body.appendChild(proxy);
    proxy.classList.add('open');
    $('.inf-scroll', el).scrollTop = 0;
    requestAnimationFrame(function () { fit(); el.classList.add('is-in'); });
    window.addEventListener('resize', fit);
    later(function () { try { el.focus({ preventScroll: true }); } catch (e) {} }, 400);
    buzz('soft');
  }

  function close(unlocked) {
    if (!el || !el.classList.contains('is-open') || el.classList.contains('is-out')) return;
    clearTimers();
    el.classList.add('is-out');
    window.removeEventListener('resize', fit);
    if (proxy && proxy.classList.contains('open')) proxy.classList.toggle('open', false);
    var cb = pending; pending = null;
    var was = busy;
    setTimeout(function () {
      el.className = 'inf-pw';
      document.documentElement.classList.remove('inf-lock');
      busy = false;
      try { if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true }); } catch (e) {}
      if (cb) try { (unlocked ? cb.onUnlock : cb.onDismiss) && (unlocked ? cb.onUnlock() : cb.onDismiss()); } catch (e) {}
      if (unlocked && was) toast('VINALL ∞ is on');
    }, unlocked ? 460 : 340);
  }

  /* ---------------- the upgrade ----------------
     About 2.9 s to the welcome, every step on a timer that Close/Back cancel.
     0      press: the button gives under the finger (press haptic)
     90     the offer folds away towards the centre, row by row
     380    the mark, alone in the middle, is drawn in one stroke of light that
            speeds up as it goes; a tick each time the line crosses the centre
     1400   the stroke closes: the mark sets in gold (heavy haptic) and one
            hairline ring leaves it
     1750   the mark steps right and the VINALL wordmark resolves beside it,
            letter by letter, into the lockup
     2250   "Welcome in." and what just opened (success haptic)
     2900   Continue
     Reduced motion: the welcome, straight away. */
  function upgrade() {
    if (busy) return;
    busy = true;
    buzz('press');
    activate(plan);
    var rv = $('.inf-reveal', el);
    rv.innerHTML = '<div class="inf-rv-in">' +
      '<div class="inf-rv-stage">' + lockup('inf-rv-lk', { trace: true }) + '<i class="inf-rv-ring" aria-hidden="true"></i></div>' +
      '<h2 class="inf-rv-h">Welcome in.</h2>' +
      '<p class="inf-rv-p">Your 7-day free trial has started. Now open to you:</p>' +
      '<ul class="inf-rv-list">' + OPENED.map(function (t, i) { return '<li style="--i:' + i + '">' + t + '</li>'; }).join('') + '</ul>' +
      '<button type="button" class="inf-cta inf-rv-go" data-inf-go><span class="inf-cta-t">Continue</span></button>' +
      '<p class="inf-rv-lab">Lab preview · simulated, no payment taken</p>' +
      '</div>';
    if (reduced()) {
      el.classList.add('is-go', 'is-fold', 'is-draw', 'is-lit', 'is-word', 'is-revealed', 'is-ready');
      buzz('good');
      later(function () { var g = $('[data-inf-go]', rv); if (g) try { g.focus({ preventScroll: true }); } catch (e) {} }, 60);
      return;
    }
    // the offer folds towards the middle of the screen, nearest rows last
    var mid = window.innerHeight / 2;
    $$('.inf-hero, .inf-row, .inf-cmp-hd, .inf-foot > *, .inf-plans, .inf-offer, .inf-basic, .inf-links, .inf-fr > .inf-cta', el).forEach(function (n) {
      var r = n.getBoundingClientRect(), c = r.top + r.height / 2;
      n.style.setProperty('--dy', Math.round((mid - c) * 0.22) + 'px');
      n.style.setProperty('--dl', Math.round(Math.min(220, Math.abs(mid - c) * 0.35)) + 'ms');
    });
    el.classList.add('is-go');
    later(function () { el.classList.add('is-fold'); }, 90);
    later(function () { el.classList.add('is-draw'); }, 380);
    // the light crosses the centre at 1/4 and 3/4 of the stroke; the draw eases in
    [620, 1010, 1220, 1340].forEach(function (ms) { later(function () { buzz('tap'); }, ms); });
    later(function () { buzz('big'); el.classList.add('is-lit'); }, 1400);
    later(function () { el.classList.add('is-word'); }, 1750);
    later(function () { el.classList.add('is-revealed'); }, 2250);
    later(function () { buzz('good'); }, 2450);
    later(function () {
      el.classList.add('is-ready');
      var g = $('[data-inf-go]', rv); if (g) try { g.focus({ preventScroll: true }); } catch (e) {}
    }, 2900);
  }

  /* ---------------- entries: Profile card, Settings row, You-tab mark ---------------- */
  function profileCard() {
    var v = document.getElementById('view-profile'); if (!v) return;
    var host = document.getElementById('inf-profile');
    if (!host) {
      host = document.createElement('div'); host.id = 'inf-profile';
      var acct = document.getElementById('prof-account');
      if (acct) v.insertBefore(host, acct); else v.appendChild(host);
    }
    var m = mine();
    if (!m && !Entitlements.teasers()) { host.innerHTML = ''; return; }
    var key = m ? 'm' + daysLeft() : 'b';
    if (host.getAttribute('data-k') === key && host.firstChild) return; // no re-render flicker
    host.setAttribute('data-k', key);
    if (m) {
      var d = daysLeft();
      host.innerHTML = '<button type="button" class="inf-card is-member" data-inf-open="profile">' +
        '<span class="inf-card-copy">' + lockup('inf-card-lk') +
        '<span class="inf-card-h">' + (d ? 'Member · trial, ' + d + (d === 1 ? ' day' : ' days') + ' left' : 'Member · trial finished') + '</span></span>' +
        '<span class="inf-card-chev" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="M6 3.5l4.5 4.5L6 12.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></span></button>';
    } else {
      host.innerHTML = '<button type="button" class="inf-card" data-inf-open="profile">' +
        '<span class="inf-card-copy">' + lockup('inf-card-lk') +
        '<span class="inf-card-h">Month recaps and more. 7 days free.</span></span>' +
        '<span class="inf-card-go">Try free</span></button>';
    }
  }
  function settingsRow() {
    var modal = document.getElementById('settings-modal'); if (!modal) return;
    var g = document.getElementById('inf-set');
    if (!g) {
      var groups = $$('.set-group', modal); if (!groups.length) return;
      g = document.createElement('div'); g.className = 'set-group'; g.id = 'inf-set';
      var after = groups[1] || groups[0];
      after.parentNode.insertBefore(g, after.nextSibling);
    }
    var m = mine();
    if (!m && !Entitlements.teasers()) { g.innerHTML = ''; g.style.display = 'none'; return; }
    g.style.display = '';
    var d = daysLeft();
    g.innerHTML = '<div class="shop-section-title">Membership</div>' +
      '<div class="set-row inf-set-row"><div class="set-copy"><div class="set-name">' + (m ? 'VINALL ∞ · Trial' : 'VINALL Basic') + '</div>' +
      '<div class="set-sub inf-set-sub">' + (m ? (d ? d + (d === 1 ? ' day' : ' days') + ' left, then ' + planOf().price + ' a ' + planOf().per + ' · Lab test' : 'Trial finished · Lab test') : 'Try VINALL ∞ free for 7 days, then ' + PRICE + ' a month') + '</div></div>' +
      '<button type="button" class="inf-set-btn" data-inf-open="settings">' + (m ? 'Manage' : 'Upgrade') + '</button></div>' +
      (m ? '<div class="set-row"><div class="set-copy"><div class="set-name">Reset to Basic</div><div class="set-sub inf-set-sub">Lab test: replay the upgrade from the start</div></div><button type="button" class="inf-set-btn is-quiet" data-inf-reset-set>Reset</button></div>' : '');
  }
  // The ∞ mark on the You tab icon is gone (owner 1.0.2): membership shows on its own surfaces only.
  function renderEntries() { try { profileCard(); settingsRow(); } catch (e) {} }

  document.addEventListener('click', function (e) {
    var o = e.target.closest && e.target.closest('[data-inf-open]');
    if (o) {
      e.preventDefault();
      var src = o.getAttribute('data-inf-open');
      if (src === 'settings') { var sx = document.getElementById('settings-close'); if (sx) sx.click(); }
      open({ from: src });
      return;
    }
    if (e.target.closest && e.target.closest('[data-inf-reset-set]')) {
      resetToBasic(); buzz('soft'); toast('Back on VINALL Basic (Lab test)');
    }
  });

  // Profile re-renders its own body, never #inf-profile; still, re-ensure when shown.
  window.addEventListener('vinall:view', renderEntries);
  setInterval(function () {
    var v = document.getElementById('view-profile');
    if (v && v.style.display !== 'none' && !document.getElementById('inf-profile')) renderEntries();
  }, 1200);

  /* ---------------- boot ---------------- */
  window.InfinityLab = { open: open, close: close, reset: resetToBasic, activate: activate, mark: mark, lockup: lockup, state: function () { return Entitlements.state(); } };
  sync();
  try {
    var q = new URLSearchParams(location.search).get('inf');
    if (q === 'reset') { resetToBasic(); }
    if (q === 'open') setTimeout(function () { open({ from: 'link' }); }, 600);
  } catch (e) {}
})();
