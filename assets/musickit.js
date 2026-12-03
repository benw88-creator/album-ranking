/* MusicKit bridge — PREPARED, NOT ACTIVE.
   ENABLED is a constant, not a setting: nothing below runs, no Apple script is
   loaded, no network request is made and no existing playback path is touched
   until a human flips it AND the setup in MUSICKIT_SETUP.md is done.
   Surface (all return promises, all resolve {ok:false, reason:'disabled'} while off):
     MusicKitBridge.configure()      load MusicKit JS (web) / ask the native plugin, with a developer token
     MusicKitBridge.authorize()      user token (Apple Music sign-in)
     MusicKitBridge.subscription()   {ok, canPlay} from canPlayCatalogContent
     MusicKitBridge.match(song)      Apple catalogue id by ISRC, else folded artist+title (never by id alone: trap 4)
     MusicKitBridge.play(appleId)    full-track playback for subscribers only; previews stay on the current path
   Licensing note: MusicKit is a playback/identity tool. It does not change the
   artwork/preview rules in APPLE_REVIEW_FIXES: artwork still only beside the
   unaltered Apple Music badge, and never inside a game. */
(function () {
  var ENABLED = false;
  var off = function () { return Promise.resolve({ ok: false, reason: 'disabled' }); };
  var state = { mk: null, token: null };

  function fold(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/[^a-z0-9]+/g, ''); }
  async function token() {
    if (state.token) return state.token;
    var r = await fetch((window.Native && Native.api || '') + '/api/catalogue?path=musickit-token');
    if (!r.ok) throw new Error('token ' + r.status);
    return (state.token = (await r.json()).token);
  }
  function loadJs() {
    return new Promise(function (res, rej) {
      if (window.MusicKit) return res();
      var s = document.createElement('script');
      s.src = 'https://js-cdn.music.apple.com/musickit/v3/musickit.js'; s.async = true;
      s.onload = res; s.onerror = function () { rej(new Error('musickit.js failed')); };
      document.head.appendChild(s);
    });
  }
  async function configure() {
    if (state.mk) return { ok: true };
    // Native: VinallNative.musicKit would own this (MusicKit for iOS needs the entitlement); web path below.
    await loadJs();
    state.mk = await MusicKit.configure({ developerToken: await token(), app: { name: 'VINALL', build: '1' }, storefrontId: 'gb' });
    return { ok: true };
  }
  async function authorize() { var c = await configure(); if (!c.ok) return c; await state.mk.authorize(); return { ok: true }; }
  async function subscription() {
    var c = await configure(); if (!c.ok) return c;
    // Web: a library read is refused (403) without an active subscription; native uses canPlayCatalogContent.
    try { if (!state.mk.isAuthorized) return { ok: true, canPlay: false }; await state.mk.api.music('v1/me/library/songs', { limit: 1 }); return { ok: true, canPlay: true }; }
    catch (e) { return { ok: true, canPlay: false }; }
  }
  async function match(song) {
    var c = await configure(); if (!c.ok) return c;
    var api = state.mk.api.music;
    if (song.isrc) {
      var r = await api('v1/catalog/gb/songs', { 'filter[isrc]': song.isrc });
      var d = r && r.data && r.data.data && r.data.data[0];
      if (d) return { ok: true, id: d.id, by: 'isrc' };
    }
    var q = await api('v1/catalog/gb/search', { term: (song.artist || '') + ' ' + (song.name || ''), types: 'songs', limit: 5 });
    var list = (q && q.data && q.data.results && q.data.results.songs && q.data.results.songs.data) || [];
    var hit = list.filter(function (x) { return fold(x.attributes.name) === fold(song.name) && fold(x.attributes.artistName) === fold(song.artist); })[0];
    return hit ? { ok: true, id: hit.id, by: 'name' } : { ok: false, reason: 'no-match' };
  }
  async function play(appleId) {
    var c = await configure(); if (!c.ok) return c;
    await state.mk.setQueue({ song: appleId }); await state.mk.play(); return { ok: true };
  }

  window.MusicKitBridge = ENABLED
    ? { enabled: true, configure: configure, authorize: authorize, subscription: subscription, match: match, play: play }
    : { enabled: false, configure: off, authorize: off, subscription: off, match: off, play: off };
})();
