/* AVATAR — the one source for every picture of a person (2026-12-06).

   A person is their uploaded photo, or, without one, a gradient made for them:
   one of a hand-picked set of colour pairs, a direction and a soft light,
   all chosen by their account id (never the username, which can change), so
   the same person looks the same on every screen and every device, and two
   people side by side rarely match. Their initial sits on it, taken from the
   public username (the name everyone else sees next to it).

   Avatar.src(who)   -> an image URL: the photo, else the gradient as an SVG data URI
   Avatar.html(who, {cls, size}) -> one <img>; a photo that fails to load falls back
                        to the gradient instead of a broken image
   Avatar.me()       -> the signed-in person ({id, username, avatar_url}) or null
   `who` is a profile-like object ({id, username, avatar_url}) or a bare photo URL.
   The gradient is never written anywhere: avatar_url stays the photo or empty. */
(function () {
  'use strict';
  /* Pairs that read well on true black: one lit colour, one deep one of the
     same family or a neighbour. No neon, no rainbow. */
  var PAIRS = [
    ['#ff9f6b', '#c2275c'], // ember
    ['#8f7bff', '#2c1d8f'], // violet
    ['#4fd6c8', '#155f9c'], // lagoon
    ['#ffd36e', '#d2512a'], // amber
    ['#ff8fc0', '#7426b8'], // orchid
    ['#8ee59a', '#1b6f5a'], // jade
    ['#78bcff', '#3539c9'], // cobalt
    ['#f7a8a2', '#8f3655'], // rosewood
    ['#cdb2ff', '#5638a6'], // lilac
    ['#9fe8ff', '#246fa8'], // glacier
    ['#e3e77a', '#3f7d2e'], // moss
    ['#ffbf8a', '#7d3a1e'], // copper
    ['#a8b4ff', '#2b3a73'], // dusk
    ['#ff8a80', '#a3203a'], // coral
    ['#7ee0c3', '#2a4f8f'], // tide
    ['#f0c2ff', '#8c3a8f']  // plum
  ];
  function hash(s) {   // FNV-1a, 32-bit
    var h = 2166136261; s = String(s || '');
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function initial(name) {
    var c = Array.from(String(name || '').trim())[0] || '';
    try { if (!/[\p{L}\p{N}]/u.test(c)) return ''; } catch (x) { if (!/[A-Za-z0-9]/.test(c)) return ''; }
    return c.toUpperCase();
  }
  function xml(s) { return s.replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]; }); }
  var NEUTRAL = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#2a2a2f"/></svg>');
  var memo = {};
  function gradient(seed, name) {
    if (!seed) return NEUTRAL;   // no id yet: a quiet circle, never a gradient that changes a moment later
    var key = seed + '|' + name;
    if (memo[key]) return memo[key];
    var h = hash(seed), p = PAIRS[h % PAIRS.length];
    var ang = 25 + ((h >>> 8) % 70);              // the light always falls from the upper side
    var lx = 22 + ((h >>> 16) % 20), ly = 14 + ((h >>> 21) % 14);
    var ch = initial(name);
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">' +
      '<defs><linearGradient id="a" gradientTransform="rotate(' + ang + ' .5 .5)"><stop offset="0" stop-color="' + p[0] + '"/><stop offset="1" stop-color="' + p[1] + '"/></linearGradient>' +
      '<radialGradient id="l" cx="' + lx / 100 + '" cy="' + ly / 100 + '" r=".8"><stop offset="0" stop-color="#fff" stop-opacity=".34"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/></radialGradient>' +
      '<radialGradient id="d" cx=".72" cy=".9" r=".7"><stop offset="0" stop-color="#000" stop-opacity=".28"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient></defs>' +
      '<rect width="100" height="100" fill="url(#a)"/><rect width="100" height="100" fill="url(#d)"/><rect width="100" height="100" fill="url(#l)"/>' +
      (ch ? '<text x="50" y="50" dy=".355em" text-anchor="middle" font-family="-apple-system,BlinkMacSystemFont,\'SF Pro Display\',\'Segoe UI\',Roboto,Helvetica,Arial,sans-serif" font-size="42" font-weight="600" letter-spacing="-1" fill="#fff" fill-opacity=".94">' + xml(ch) + '</text>' : '') +
      '</svg>';
    // encodeURIComponent leaves ' ( ) alone; escaped too, so the url is safe inside a quoted handler
    return (memo[key] = 'data:image/svg+xml,' + encodeURIComponent(svg).replace(/'/g, '%27').replace(/\(/g, '%28').replace(/\)/g, '%29'));
  }
  function norm(who) {
    if (who == null) return {};
    if (typeof who === 'string') return { avatar_url: who };
    return who;
  }
  function photo(w) { var u = w.avatar_url; return u && String(u).trim() ? String(u).trim() : ''; }
  function nameOf(w) { return w.username || w.name || ''; }
  function src(who) { var w = norm(who); return photo(w) || gradient(w.id || w.user_id || '', nameOf(w)); }
  function fallback(who) { var w = norm(who); return gradient(w.id || w.user_id || '', nameOf(w)); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function html(who, o) {
    o = o || {};
    var w = norm(who), p = photo(w), g = fallback(w);
    return '<img class="vx-av' + (o.cls ? ' ' + esc(o.cls) : '') + '" src="' + esc(p || g) + '" alt=""' +
      (o.size ? ' width="' + o.size + '" height="' + o.size + '"' : '') + ' decoding="async" draggable="false"' +
      (p ? ' onerror="this.onerror=null;this.src=\'' + esc(g) + '\'"' : '') + '>';
  }
  /* The signed-in person. The username comes from the wallet (loaded with the
     profile) or the profile cache; until either has it the first name stands in,
     which is where the generated username comes from anyway. */
  function me() {
    try {
      var u = window.Cloud && Cloud.getUser && Cloud.getUser();
      if (!u || !u.id) return null;
      var w = (window.Wallet && Wallet.get && Wallet.get()) || {};
      var pc = window._profCache && _profCache[u.id] && _profCache[u.id].prof;
      var md = u.user_metadata || {};
      /* The wallet is loaded with the profile and kept current by every save
         (Wallet.noteProfile), so once it has a name it is the truth. */
      var wOk = !!w.username;
      return {
        id: u.id,
        username: w.username || (pc && pc.username) || md.username || md.first_name || '',
        avatar_url: (wOk ? w.avatar_url : (pc && pc.avatar_url)) || ''
      };
    } catch (x) { return null; }
  }
  /* The person's two colours, for a page that wants to carry them (the You glow). */
  function tone(id) { return id ? PAIRS[hash(id) % PAIRS.length] : null; }
  window.Avatar = { src: src, html: html, me: me, fallback: fallback, tone: tone, PAIRS: PAIRS };
})();
