/* ================================================================
   VINALL ∞ app icons (1.0.2, Lab): the App Icon page and its entries.

   WHAT. Twelve icons, four rows of three that fit one screen: the original VINALL icon (always
   free, always restorable) and eleven exclusive ones from the owner's artwork
   (scripts/make-app-icons.mjs builds the native sets and the previews here).

   NATIVE. VinallNative.appIcon / setAppIcon (AppDelegate.swift) wrap Apple's
   UIApplication.setAlternateIconName. iOS shows its own confirmation alert;
   nothing here suppresses it. The page never trusts its own idea of the icon:
   it asks native on open, on resume and after every change, and draws that.
   A binary without the two methods (every build before this one) and the web
   show the collection but cannot apply it.

   WHO. Alternates need Entitlements.has('unlimited') (assets/inf/inf.js, the
   one entitlement seam; simulated in the Lab until StoreKit exists). No
   Entitlements at all (anywhere off the Lab) = no entry, never "entitled".
   Free users browse everything; an exclusive tap opens the paywall and, if
   they join, applies the icon they tapped. 13-17 non-members get no entry
   (teasers() false), as for every other ∞ invitation.

   LAPSE / ACCOUNT SWITCH. Never change the icon automatically (iOS would show
   its alert out of nowhere). The current icon stays; other alternates lock;
   VINALL (default) is always one tap away.

   STORAGE. None. The icon is per device and iOS remembers it; nothing goes
   in localStorage or SYNC_KEYS. Haptics only (no Sfx, by rule).
   Lab shortcut: ?appicon=open.
   ================================================================ */
(function () {
  'use strict';
  if (window.AppIcons) return;

  var V = 'aic1211d';
  var ICONS = [
    { id: 'default', name: 'VINALL', native: null },
    { id: 'amethyst', name: 'Amethyst', native: 'AppIcon-Amethyst' },
    { id: 'bauhaus', name: 'Bauhaus', native: 'AppIcon-Bauhaus' },
    { id: 'sleeve', name: 'Sleeve', native: 'AppIcon-Sleeve' },
    { id: 'blueprint', name: 'Blueprint', native: 'AppIcon-Blueprint' },
    { id: 'acid', name: 'Acid', native: 'AppIcon-Acid' },
    { id: 'prism', name: 'Prism', native: 'AppIcon-Prism' },
    { id: 'slate', name: 'Slate', native: 'AppIcon-Slate' },
    { id: 'glitch', name: 'Glitch', native: 'AppIcon-Glitch' },
    { id: 'denim', name: 'Denim', native: 'AppIcon-Denim' },
    { id: 'optic', name: 'Optic', native: 'AppIcon-Optic' },
    { id: 'porcelain', name: 'Porcelain', native: 'AppIcon-Porcelain' }
  ];
  function byId(id) { for (var i = 0; i < ICONS.length; i++) if (ICONS[i].id === id) return ICONS[i]; return ICONS[0]; }
  function byNative(n) { for (var i = 0; i < ICONS.length; i++) if (n && ICONS[i].native === n) return ICONS[i]; return ICONS[0]; }
  function src(ic) { return '/assets/appicon/' + ic.id + '.webp?v=' + V; }

  (function () { var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '/assets/appicon/appicon.css?v=' + V; document.head.appendChild(l); })();

  /* ---------------- entitlement (the existing seam only) ---------------- */
  function ent() { return window.Entitlements || null; }
  function member() { var e = ent(); try { return !!(e && e.has && e.has('unlimited')); } catch (x) { return false; } }
  // ∞ marks only while a paid tier exists (assets/inf/inf.js MONETISATION; the free source says paid() false).
  function paid() { var e = ent(); try { return !(e && e.paid && !e.paid()); } catch (x) { return true; } }
  function offered() { var e = ent(); try { return !!e && (member() || !!(e.teasers && e.teasers())); } catch (x) { return false; } }

  /* ---------------- native ---------------- */
  function C() { return window.Capacitor; }
  function nativeOK() {
    try {
      var c = C(); if (!(window.Native && Native.on && c && c.nativePromise && c.PluginHeaders)) return false;
      for (var i = 0; i < c.PluginHeaders.length; i++) {
        var h = c.PluginHeaders[i];
        if (h && h.name === 'VinallNative') return (h.methods || []).some(function (m) { return m && m.name === 'setAppIcon'; });
      }
    } catch (e) {}
    return false;
  }
  // The truth: {supported, id}. Web / old binary: unsupported, the default icon.
  function read() {
    if (!nativeOK()) return Promise.resolve({ supported: false, id: 'default' });
    try {
      return C().nativePromise('VinallNative', 'appIcon', {}).then(function (r) {
        return { supported: !!(r && r.supported), id: byNative(r && r.name).id };
      }, function () { return { supported: false, id: state.id }; });
    } catch (e) { return Promise.resolve({ supported: false, id: state.id }); }
  }
  function apply(ic) {
    try { return C().nativePromise('VinallNative', 'setAppIcon', ic.native ? { name: ic.native } : {}); }
    catch (e) { return Promise.reject(e); }
  }

  var state = { id: 'default', supported: false, known: false, busy: false, pending: null };
  function refresh() {
    return read().then(function (t) { state.id = t.id; state.supported = t.supported; state.known = true; paint(); paintRow(); try { window.dispatchEvent(new CustomEvent('vinall:appicon', { detail: { id: t.id } })); } catch (x) {} return t; });
  }

  /* ---------------- helpers ---------------- */
  function buzz(k) { try { if (window.buzz) window.buzz(k); } catch (e) {} }
  function toast(m) { try { if (window.toast) window.toast(m); } catch (e) {} }
  function reduced() {
    try { if (window.motionReduced) return !!motionReduced(); } catch (e) {}
    return !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  function mark() { try { return window.InfinityLab ? InfinityLab.mark('aic-mk') : '∞'; } catch (e) { return '∞'; } }
  var CHEV = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3.5l4.5 4.5L6 12.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  /* ---------------- the page ---------------- */
  var el = null, proxy = null, lastFocus = null;
  function build() {
    el = document.createElement('div');
    el.className = 'aic'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-labelledby', 'aic-h'); el.tabIndex = -1;
    el.innerHTML =
      '<header class="aic-bar"><button type="button" class="aic-back" data-aic-back aria-label="Back">' +
        '<svg viewBox="0 0 12 20" aria-hidden="true"><path d="M10 2L2 10l8 8" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button>' +
        '<h1 class="aic-h" id="aic-h">App Icon</h1></header>' +
      '<div class="aic-scroll"><div class="aic-grid" role="group" aria-label="App icons">' +
        ICONS.map(function (ic, i) {
          return '<button type="button" class="aic-ic" data-aic="' + ic.id + '" style="--i:' + i + '" aria-label="' + ic.name + (ic.native ? '' : ', original') + '">' +
            '<img src="' + src(ic) + '" width="384" height="384" alt="" decoding="async" draggable="false">' +
            (ic.native && paid() ? '<span class="aic-badge" aria-hidden="true">' + mark() + '</span>' : '') + '</button>';
        }).join('') +
      '</div><p class="aic-note" aria-live="polite"></p></div>';
    document.body.appendChild(el);
    el.addEventListener('click', onClick);
    el.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
    // Back closes the page like any sheet: a hidden .modal proxy rides the
    // app's layer history (index.html __watchLayer), as the paywall's does.
    proxy = document.createElement('div');
    proxy.className = 'modal aic-proxy'; proxy.setAttribute('aria-hidden', 'true');
    proxy.style.cssText = 'display:none!important';
    document.body.appendChild(proxy);
    if (window.__watchLayer) window.__watchLayer(proxy);
    new MutationObserver(function () {
      if (!proxy.classList.contains('open') && el.classList.contains('is-open') && !el.classList.contains('is-out')) close();
    }).observe(proxy, { attributes: true, attributeFilter: ['class'] });
  }

  function paint() {
    if (!el) return;
    var m = member();
    el.classList.toggle('is-member', m);
    Array.prototype.forEach.call(el.querySelectorAll('[data-aic]'), function (b) {
      var ic = byId(b.getAttribute('data-aic'));
      var on = (state.pending || state.id) === ic.id;
      b.classList.toggle('is-on', on);
      b.classList.toggle('is-busy', state.pending === ic.id);
      b.classList.toggle('is-locked', !!ic.native && !m && ic.id !== state.id);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    var note = el.querySelector('.aic-note');
    note.textContent = !m ? 'Exclusive with VINALL ∞' : (!state.supported && state.known ? (window.Native && Native.on ? 'Update VINALL to change your app icon' : 'Change your app icon in the VINALL app') : '');
  }

  function open() {
    if (!offered()) return;
    if (!el) build();
    if (el.classList.contains('is-open')) return;
    lastFocus = document.activeElement;
    el.className = 'aic' + (reduced() ? ' is-rm' : '');
    paint();
    document.documentElement.classList.add('aic-scroll-lock');
    el.classList.add('is-open');
    // Re-append so this proxy is the last open layer: Back closes the top sheet.
    document.body.appendChild(proxy);
    proxy.classList.add('open');
    el.querySelector('.aic-scroll').scrollTop = 0;
    requestAnimationFrame(function () { el.classList.add('is-in'); });
    setTimeout(function () { try { el.focus({ preventScroll: true }); } catch (e) {} }, 300);
    refresh();
  }
  function close() {
    if (!el || !el.classList.contains('is-open') || el.classList.contains('is-out')) return;
    el.classList.add('is-out');
    if (proxy.classList.contains('open')) proxy.classList.remove('open');
    setTimeout(function () {
      el.className = 'aic';
      document.documentElement.classList.remove('aic-scroll-lock');
      try { if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true }); } catch (e) {}
    }, reduced() ? 0 : 260);
  }

  function choose(id) {
    var ic = byId(id);
    if (state.busy || !state.known) return;            // one change at a time; never before the truth is known
    if (ic.id === state.id) { buzz('soft'); return; }
    if (ic.native && !member()) {
      buzz('tap');
      var e = ent();
      if (e && e.require) e.require('unlimited', { from: 'appicons', onUnlock: function () { paint(); setTimeout(function () { choose(id); }, 120); } });
      return;
    }
    if (!state.supported) {
      buzz('warn');
      toast(window.Native && Native.on ? 'Update VINALL to change your app icon' : 'App icons change in the VINALL app on iPhone');
      return;
    }
    state.busy = true; state.pending = ic.id;
    buzz('select');
    paint();
    apply(ic).then(function () { return true; }, function () { return false; }).then(function (ok) {
      return refresh().then(function (t) {
        state.busy = false; state.pending = null;
        if (!ok || t.id !== ic.id) {
          // Declined or failed: the page shows what iOS really has.
          buzz('warn');
          if (!ok) toast('Couldn’t change the app icon. Try again.');
        }
        paint(); paintRow();
      });
    }, function () { state.busy = false; state.pending = null; paint(); });
  }

  function onClick(e) {
    if (e.target.closest('[data-aic-back]')) { buzz('tap'); close(); return; }
    var b = e.target.closest('[data-aic]');
    if (b) choose(b.getAttribute('data-aic'));
  }

  /* ---------------- entries ---------------- */
  // Settings: one row, the current icon at the end. The page opens over the
  // sheet, so Back lands in Settings again.
  function paintRow() {
    var modal = document.getElementById('settings-modal'); if (!modal) return;
    var g = document.getElementById('aic-set');
    if (!offered()) { if (g) g.style.display = 'none'; return; }
    if (!g) {
      var groups = modal.querySelectorAll('.set-group'); if (!groups.length) return;
      g = document.createElement('div'); g.className = 'set-group'; g.id = 'aic-set';
      var after = document.getElementById('inf-set') || groups[1] || groups[0];
      after.parentNode.insertBefore(g, after.nextSibling);
    }
    g.style.display = '';
    var cur = byId(state.id), key = cur.id + (member() ? 'm' : 'b');
    if (g.getAttribute('data-k') === key) return;
    g.setAttribute('data-k', key);
    g.innerHTML = '<div class="shop-section-title">Appearance</div>' +
      '<button type="button" class="set-row aic-row" data-aic-open="settings">' +
        '<span class="set-copy"><span class="set-name">App Icon</span>' +
        '<span class="set-note aic-row-sub">' + (member() ? cur.name : 'Exclusive with VINALL ∞') + '</span></span>' +
        '<img class="aic-row-ic" src="' + src(cur) + '" width="30" height="30" alt="">' +
        '<span class="aic-row-chev">' + CHEV + '</span></button>';
  }

  document.addEventListener('click', function (e) {
    var o = e.target.closest && e.target.closest('[data-aic-open]');
    if (!o) return;
    e.preventDefault();
    buzz('tap');
    // From the paywall's member list: let the paywall fold away first.
    if (o.closest('.inf-pw') && window.InfinityLab) { InfinityLab.close(); setTimeout(open, 360); return; }
    open();
  });

  // Keep the row honest whenever Settings opens.
  function watchSettings() {
    var s = document.getElementById('settings-modal'); if (!s) return;
    new MutationObserver(function () { if (s.classList.contains('open')) { paintRow(); if (!state.known) refresh(); } })
      .observe(s, { attributes: true, attributeFilter: ['class'] });
  }
  // Membership changed (join, lapse, account switch): redraw, never re-apply.
  window.addEventListener('vinall:entitlement', function () { paint(); paintRow(); });
  // Back from the Home Screen: iOS may have a different answer now.
  document.addEventListener('visibilitychange', function () { if (!document.hidden && el && el.classList.contains('is-open')) refresh(); });

  function boot() {
    watchSettings();
    if (/[?&]appicon=open\b/.test(location.search)) setTimeout(open, 600);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();

  window.AppIcons = { open: open, close: close, refresh: refresh, ICONS: ICONS, offered: offered, src: function (id) { return src(byId(id)); }, state: function () { return { id: state.id, supported: state.supported, known: state.known, busy: state.busy }; } };
})();
