/* ================================================================
   SFX: VINALL's five sounds, and the audio session they play in.

   SONIC IDENTITY (1.01, 2026-12-06). VINALL has exactly five interface
   sounds, recorded files chosen by the owner, each tied to one moment:

     like     a song liked on For You (never an unlike)
     rate     a song rating confirmed on For You (a new score or a change;
              never a skip, never a press that changes nothing)
     discs    Discs collected: a milestone claim, the daily ladder, a
              reached streak goal
     mission  a Daily Mission reward claimed (that claim pays Discs, but it
              plays this sound and only this one)
     fire     the onboarding flame igniting; once, faded as it settles

   Nothing else in the app makes a sound. The synthesised bells, the game
   answers, the Draw, level-up and Charades' beeps were removed. Music
   (previews, Moments, the YouTube player) is not an effect and is untouched.

   Every level lives in one table (SOUNDS, below). Each sound has its own
   gain, measured from the file rather than guessed (scripts/sfx/README.md
   has the numbers), its own small EQ where the file needed it, its own start
   offset so the audible attack lands on the frame the interaction does, and
   its own retrigger rule. Effects run through Web Audio buffers only, never
   an <audio> element: an element would be taken for music by the hook below,
   claim the .playback session and stop the person's own music.

   IT BEHAVES. Off in Settings means off (vinall_sfx = 'off', a device
   preference that survives logout). Nothing plays in a hidden tab, and
   anything sounding is faded out when the app is hidden. On iPhone (the app
   and Safari) effects play while the audio session is AMBIENT, which follows
   the silent switch and mixes with the person's own music without ducking it.
   One exception, decided by the owner (2026-12-06): `like` and `rate` also
   play while VINALL's OWN preview is audibly playing (the session is then
   .playback, which the switch does not silence, and the preview itself is
   already sounding), quieter, so they sit under the music. The other three,
   and all five during the grace period after music stops, stay silent then.
   ================================================================ */
(function () {
  'use strict';
  var KEY = 'vinall_sfx';
  function enabled() { try { return localStorage.getItem(KEY) !== 'off'; } catch (e) { return true; } }


  /* ---- music awareness: every <audio>, in the DOM or not ---------------- */
  var media = new Set();
  // `src` first: currentSrc is updated asynchronously, so straight after
  // `a.src = url; a.play()` it still names the silent unlock clip.
  function prime(m) { var s = m.src || m.currentSrc || ''; return s.indexOf('data:audio') === 0; }
  try {
    var orig = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      var m = this;
      if (!m._sfxHooked) {
        m._sfxHooked = true;
        ['pause', 'ended', 'emptied'].forEach(function (ev) { m.addEventListener(ev, function () { media.delete(m); AudioMode.settle(); }); });
        m.addEventListener('playing', function () { media.add(m); if (!prime(m)) AudioMode.claim(); });
      }
      media.add(m);
      // Before play(), so the session is already playback when the first
      // sample arrives (and in the background, where ambient cannot play).
      // Not for the silent clips that unlock an element inside a gesture:
      // claiming .playback for those would stop the person's own music on
      // their first tap, for a sound nobody can hear.
      if (!prime(m)) AudioMode.claim();
      return orig.apply(this, arguments);
    };
  } catch (e) {}
  /* ---- the audio session (native only) ---------------------------------
     .playback ignores the ringer switch and is what keeps a preview playing
     on the lock screen; .ambient follows the switch and mixes with whatever
     the person was already listening to. The app starts ambient
     (AppDelegate) and holds playback only while music is playing, plus a
     grace period after it stops, so lock-screen resume and the next track
     keep working. It never drops back while the app is hidden: a paused
     track on the lock screen must still resume. `hold(key, on)` is for
     audio this hook cannot see — the YouTube player in Community Choice. */
  var AudioMode = (function () {
    /* GRACE is short on purpose. It only bridges a track ending and the next
       starting; lock-screen resume is covered separately, because nothing
       drops back to ambient while the app is hidden. At 30s it held every
       effect back for half a minute after any preview stopped. */
    var mode = 'ambient', holds = {}, t = 0, GRACE = 2500, HOLD_TTL = 2000;
    function nat() { return !!(window.Native && Native.on && Native.has && Native.has('VinallNative')); }
    /* WebKit picks its own category, and picks MediaPlayback (which ignores
       the ringer switch) whenever any <audio> element exists on the page —
       playing or not — so every interface sound bypassed the silent switch.
       Measured in the simulator's WebKit log: "setting category =
       MediaPlayback" with nothing playing. The Audio Session API is how a page
       tells WebKit otherwise: 'ambient' follows the switch and mixes with the
       person's own music, 'playback' is for ours. Safari on iPhone honours it
       too, so this fixes the website, not only the app. The native category
       is set alongside for the app's own session. */
    var AS = (typeof navigator !== 'undefined' && navigator.audioSession) || null;
    function set(m, force) {
      if (m === mode && !force) return;
      mode = m;
      try { if (AS) AS.type = (m === 'playback' ? 'playback' : 'ambient'); } catch (e) {}
      if (nat()) Native.call('VinallNative', 'audioMode', { mode: m });
    }
    // A hold is a heartbeat, not a flag: its owner refreshes it while the
    // sound plays, so one that is never released (a poll cleared from
    // somewhere else) lapses by itself instead of pinning the session.
    function held() {
      var now = Date.now();
      for (var k in holds) { if (now - holds[k] < HOLD_TTL) return true; delete holds[k]; }
      return false;
    }
    function busy() { return musicOn() || held(); }
    // Checks again until it is genuinely quiet, then waits the grace out.
    function settle() {
      clearTimeout(t);
      t = setTimeout(function again() {
        if (busy() || document.hidden) { t = setTimeout(again, GRACE); return; }
        set('ambient');
      }, GRACE);
    }
    function claim() { set('playback'); settle(); }
    function hold(key, on) { if (on) { holds[key] = Date.now(); claim(); } else { delete holds[key]; } }
    set('ambient', true);
    // Effects are held back while music owns the session wherever the
    // session can be chosen (the app, and WebKit browsers): .playback would
    // carry them past the silent switch. Elsewhere they duck under the music.
    function gated() { return (nat() || !!AS) && mode !== 'ambient'; }
    return { claim: claim, settle: settle, hold: hold, mode: function () { return mode; }, native: nat, gated: gated, busy: busy };
  })();
  window.AudioMode = AudioMode;

  function musicOn() {
    var on = false;
    media.forEach(function (m) { if (!m.paused && !m.muted && m.volume > 0.05 && !prime(m)) on = true; else if (m.paused) media.delete(m); });
    return on;
  }


  /* ---- the five sounds -------------------------------------------------
     gainDb    the sound's level, in dB below the file as delivered
     over      like/rate only: what changes while VINALL's own preview plays
               (gainDb on top of the base, and a high-pass so a low thump does
               not pile onto the song's bass)
     hp / shelf  gentle EQ: a high-pass (Hz) and a high shelf {f, db}
     offset    seconds into the file where playback starts ('auto' = the
               decoded buffer's own first sound, minus PREROLL; decoders pad
               MP3s differently, so it is measured per browser, not assumed)
     cooldown  ms in which a second trigger of the same sound is dropped
     group     sounds sharing a group never stack: within GROUP_MS of one
               reward sound the other is dropped
     env       fire only: hold, then a settle curve that reaches silence at
               `end`, before the file's own hard cut
     preload   'idle' = fetched shortly after load; otherwise on request
     Gains, offsets and EQ were set from the analysis in scripts/sfx/. */
  /* 1.0.2 device fix (owner, 2026-12-15: "enabled, not on silent, inaudible"):
     every gain raised 5-12 dB. The 1.01 calibration put like at -40 LUFS and
     the rest at -30/-31, below the old bells the owner had accepted (-27.8),
     which an iPhone speaker at normal volume does not carry. Now like ~-28,
     rate/discs/mission ~-24, fire momentary ~-26; loudest peak ~-7 dBFS. */
  var V = '1', BASE = '/assets/sfx/', PREROLL = 0.003, GROUP_MS = 900, OVER_DB = -3;
  var SOUNDS = {
    like:    { file: 'like.mp3',    gainDb: -12.2, over: { gainDb: -1.5 },              offset: 'auto', fadeIn: 0.002, cooldown: 110, preload: 'idle' },
    rate:    { file: 'rate.wav',    gainDb: -12.6, over: { gainDb: OVER_DB, hp: 140 }, hp: 40, offset: 0.034, fadeIn: 0.004, cooldown: 220, preload: 'idle' },
    discs:   { file: 'discs.mp3',   gainDb: -11.8, shelf: { f: 8000, db: -4 },            offset: 'auto', fadeIn: 0.002, cooldown: 900, group: 'reward', preload: 'idle' },
    mission: { file: 'mission.mp3', gainDb: -4.0,  shelf: { f: 6500, db: -5 },            offset: 'auto', fadeIn: 0.002, cooldown: 500, group: 'reward', preload: 'idle' },
    fire:    { file: 'fire.mp3',    gainDb: -6.8,  hp: 35,                                offset: 'auto', fadeIn: 0.012, cooldown: 0,
               env: { hold: 1.3, end: 4.40, curve: 2.2 }, preload: 'request' }
  };

  var everRan = false, ctx = null, raw = {}, bufs = {}, decoding = {}, last = {}, lastGroup = {}, live = {}, log = [];

  function setEnabled(on) {
    try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch (e) {}
    // No sample sound on switching on: each sound belongs to its own moment.
    if (on) { unlock(); preloadIdle(); } else stopAll(0.06);
  }

  /* ---- loading: bytes early, decoding once a context exists ------------- */
  function fetchRaw(name) {
    var s = SOUNDS[name];
    if (!s) return Promise.resolve(null);
    if (!raw[name]) {
      raw[name] = fetch(BASE + s.file + '?v=' + V)
        /* Status 0 is the iPhone app's normal answer, not a failure: Capacitor
           (WebViewAssetHandler, 8.5.2) serves mp3/wav without a Range header as a
           plain URLResponse, which WebKit reports as status 0 with the bytes
           intact. Rejecting it silenced all five sounds in the app (measured
           2026-12-16: "sfx like 0"). The bytes decide: none means it failed. */
        .then(function (r) { if (!r.ok && r.status !== 0) throw new Error('sfx ' + name + ' ' + r.status); return r.arrayBuffer(); })
        .then(function (ab) { if (!ab || !ab.byteLength) throw new Error('sfx ' + name + ' empty'); return ab; })
        .catch(function (e) { raw[name] = null; report('sfx fetch failed', { name: name, error: String(e && e.message || e) }); return null; });
    }
    return raw[name];
  }
  function decodeWith(c, ab) {
    return new Promise(function (res, rej) {
      // Both forms: older WebKit has only the callbacks, newer returns a promise.
      var p = c.decodeAudioData(ab.slice(0), res, rej);
      if (p && p.then) p.then(res, rej);
    });
  }
  // Where the sound starts: the first sample above -36 dBFS, less a 3 ms pre-roll.
  function onsetOf(b) {
    var thr = Math.pow(10, -36 / 20), n = b.length, first = n;
    for (var ch = 0; ch < b.numberOfChannels; ch++) {
      var d = b.getChannelData(ch);
      for (var i = 0; i < Math.min(n, first); i++) if (Math.abs(d[i]) > thr) { first = i; break; }
    }
    return first >= n ? 0 : Math.max(0, first / b.sampleRate - PREROLL);
  }
  function decode(name) {
    if (bufs[name]) return Promise.resolve(bufs[name]);
    if (!ctx) return Promise.resolve(null);
    if (!decoding[name]) {
      decoding[name] = fetchRaw(name).then(function (ab) {
        if (!ab) { decoding[name] = null; return null; }
        return decodeWith(ctx, ab).then(function (b) {
          bufs[name] = { b: b, at: SOUNDS[name].offset === 'auto' ? onsetOf(b) : SOUNDS[name].offset };
          return bufs[name];
        });
      }).catch(function (e) { decoding[name] = null; report('sfx decode failed', { name: name, error: String(e && e.message || e) }); return null; });
    }
    return decoding[name];
  }
  function preload(name) {
    if (!enabled() || !SOUNDS[name]) return;
    fetchRaw(name);
    if (ctx) decode(name);
  }
  var idleDone = false;
  function preloadIdle() {
    if (idleDone || !enabled()) return;
    idleDone = true;
    Object.keys(SOUNDS).forEach(function (n) { if (SOUNDS[n].preload === 'idle') preload(n); });
  }

  /* ---- the context ------------------------------------------------------
     Made in the first gesture (that is what lets it run on iPhone), then
     every fetched sound is decoded at once, so the first real trigger plays
     from memory. A context that is not running drops a sound rather than
     queueing it: a sound that arrives late is worse than none. */
  function unlock() {
    if (!enabled()) return;
    if (!ctx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try { ctx = new AC({ latencyHint: 'interactive' }); } catch (e) { return; }
      preloadIdle();
      Object.keys(SOUNDS).forEach(function (n) { if (raw[n]) decode(n); });
    }
    if (ctx.state === 'running') everRan = true;
    if (ctx.state !== 'running' && !document.hidden) { try { var p = ctx.resume(); if (p && p.then) p.then(function () { if (ctx.state === 'running') everRan = true; }, function () {}); } catch (e) {} }
  }
  ['pointerdown', 'keydown', 'touchend'].forEach(function (ev) {
    window.addEventListener(ev, function () { if (enabled()) unlock(); }, { capture: true, passive: true });
  });

  /* ---- the graph: one per play, the same code renders offline for tests --
     source → [high-pass] → [high shelf] → env (level, fades, fire's settle)
     → stop (early fades only) → out. Two gain stages so an early stop never
     has to cancel a curve that is already running. */
  function dbToGain(db) { return Math.pow(10, db / 20); }
  function build(c, name, entry, when, over, out) {
    var s = SOUNDS[name], src = c.createBufferSource(), node = src, f;
    src.buffer = entry.b;
    var hp = over && s.over && s.over.hp ? s.over.hp : s.hp;
    if (hp) { f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp; f.Q.value = 0.707; node.connect(f); node = f; }
    if (s.shelf) { f = c.createBiquadFilter(); f.type = 'highshelf'; f.frequency.value = s.shelf.f; f.gain.value = s.shelf.db; node.connect(f); node = f; }
    var g = dbToGain(s.gainDb + (over && s.over ? s.over.gainDb : 0));
    var env = c.createGain(), stop = c.createGain();
    env.gain.setValueAtTime(0, when);
    env.gain.linearRampToValueAtTime(g, when + (s.fadeIn || 0.002));
    var dur = entry.b.duration - entry.at;
    if (s.env) {
      // Hold, then settle: (1-u)^curve from full to exactly zero at `end`,
      // so the loudest crackles late in the file are already far down.
      var span = Math.max(0.2, s.env.end - s.env.hold), N = 256, curve = new Float32Array(N);
      for (var i = 0; i < N; i++) curve[i] = g * Math.pow(1 - i / (N - 1), s.env.curve);
      env.gain.setValueAtTime(g, when + s.env.hold);
      env.gain.setValueCurveAtTime(curve, when + s.env.hold, span);
      dur = Math.min(dur, s.env.end + 0.02);
    }
    node.connect(env); env.connect(stop); stop.connect(out);
    src.start(when, entry.at, dur);
    return { src: src, stop: stop, end: when + dur };
  }

  function musicAudible() { return musicOn() || !!(AudioMode.busy && AudioMode.busy()); }
  function report(msg, o) { try { if (window.reportIssue) reportIssue(msg, o); } catch (e) {} }
  function note(name, ok, why, over) {
    if (!window.__vinallTest && !window.__sfxLog) return;
    log.push({ name: name, ok: ok, why: why || '', over: !!over, t: Math.round(performance.now()) });
    if (log.length > 200) log.shift();
  }

  /* play(name) → true when the sound started. */
  function play(name) {
    var s = SOUNDS[name];
    if (!s) return false;
    if (!enabled()) { note(name, false, 'off'); return false; }
    if (document.hidden) { note(name, false, 'hidden'); return false; }
    var over = musicAudible();
    // While VINALL's preview plays, only like/rate may sound (owner, 2026-12-06).
    if (over && !s.over) { note(name, false, 'music'); return false; }
    // .playback ignores the silent switch: with no audible music of ours to
    // justify it (the grace after a preview), nothing plays.
    if (!over && AudioMode.gated()) { note(name, false, 'session'); return false; }
    unlock();
    // Reward sounds (group 'reward') follow a server round trip, so a short
    // wait is fine: a context iOS left suspended/interrupted, or a buffer still
    // decoding, gets up to 600 ms to come good instead of the sound being lost.
    if (!ctx || ctx.state !== 'running' || !bufs[name]) {
      // Only a context that has run before (a gesture unlocked it): at a cold
      // open nothing may play late.
      /* 1.0.2 device fix: a tap's own sound (like, rate) also waits, 150 ms:
         iOS resumes the context on touchend, and the click that plays the
         sound arrives while resume() is still pending, so the first sound
         after a launch or a return from the background was always dropped. */
      var waitMs = s.group === 'reward' ? (everRan ? 600 : 0) : 150;
      if (waitMs && ctx && !arguments[1]) {
        decode(name);
        var t0 = performance.now();
        (function wait() {
          if (ctx.state === 'running' && bufs[name]) { play(name, true); return; }
          if (performance.now() - t0 > waitMs) { note(name, false, ctx.state !== 'running' ? 'ctx' : 'loading'); return; }
          try { if (ctx.state !== 'running') ctx.resume().catch(function () {}); } catch (e) {}
          setTimeout(wait, 40);
        })();
        return false;
      }
      if (!ctx || ctx.state !== 'running') { note(name, false, 'ctx'); return false; }
      decode(name); note(name, false, 'loading'); return false;
    }
    var entry = bufs[name];
    // Native: re-assert the ambient session before a sound. WebKit can
    // deactivate the shared session after a preview stops, and Web Audio then
    // renders into an inactive session (silent). setActive on an active
    // mixable ambient session interrupts nobody.
    if (!over && AudioMode.native()) { try { Native.call('VinallNative', 'audioMode', { mode: 'ambient', force: true }); } catch (e) {} }
    var now = performance.now();
    if (last[name] && now - last[name] < s.cooldown) { note(name, false, 'cooldown'); return false; }
    if (s.group && lastGroup[s.group] && now - lastGroup[s.group].t < GROUP_MS && lastGroup[s.group].name !== name) { note(name, false, 'group'); return false; }
    last[name] = now;
    if (s.group) lastGroup[s.group] = { t: now, name: name };
    // One voice per sound: a re-trigger takes over from the previous one with
    // a 15 ms fade instead of stacking two copies (no phasing, no build-up).
    stop(name, 0.015);
    try {
      var v = build(ctx, name, entry, ctx.currentTime + 0.002, over, ctx.destination);
      live[name] = v;
      v.src.onended = function () { if (live[name] === v) delete live[name]; try { v.stop.disconnect(); } catch (e) {} };
      note(name, true, '', over);
      return true;
    } catch (e) { report('sfx play failed', { name: name, error: String(e && e.message || e) }); return false; }
  }

  // Fade a sounding effect out over `sec` (default 0.15 s) and stop it.
  function stop(name, sec) {
    var v = live[name];
    if (!v || !ctx) return;
    delete live[name];
    var t = ctx.currentTime, d = Math.max(0.01, sec == null ? 0.15 : sec);
    try {
      v.stop.gain.cancelScheduledValues(t);
      v.stop.gain.setValueAtTime(v.stop.gain.value, t);
      // Exponential-feeling and click-free: a target curve, then a hard zero.
      v.stop.gain.setTargetAtTime(0, t, d / 4);
      v.src.stop(t + d + 0.02);
    } catch (e) { try { v.src.stop(); } catch (x) {} }
  }
  function stopAll(sec) { Object.keys(live).forEach(function (n) { stop(n, sec); }); }

  /* Backgrounding: fade whatever sounds, then let the context sleep so the app
     holds no audio while hidden. Back in front it is resumed; the next
     gesture resumes it too if the system refused. */
  var sleepT = 0;
  function hidden() {
    stopAll(0.12);
    clearTimeout(sleepT);
    sleepT = setTimeout(function () { if (ctx && document.hidden && ctx.state === 'running') { try { ctx.suspend().catch(function () {}); } catch (e) {} } }, 200);
  }
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) hidden();
    else if (ctx && enabled()) { clearTimeout(sleepT); try { ctx.resume().catch(function () {}); } catch (e) {} }
  });
  window.addEventListener('pagehide', hidden);

  /* Offline render through the exact live graph, for scripts/sfx and tests:
     resolves to the channels of what play(name) would output. */
  function render(name, opts) {
    opts = opts || {};
    var s = SOUNDS[name], OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!s || !OAC) return Promise.resolve(null);
    var sr = opts.sampleRate || 48000, len = Math.ceil(sr * ((s.env ? s.env.end : 2) + 0.3));
    var oc = new OAC(2, len, sr);
    return fetchRaw(name).then(function (ab) { return decodeWith(oc, ab); }).then(function (b) {
      var entry = { b: b, at: s.offset === 'auto' ? onsetOf(b) : s.offset };
      build(oc, name, entry, 0, !!opts.over, oc.destination);
      return oc.startRendering().then(function (out) {
        return { sampleRate: sr, offset: entry.at, channels: [Array.from(out.getChannelData(0)), Array.from(out.getChannelData(1))] };
      });
    });
  }

  function wireSetting() {
    var cb = document.getElementById('set-sfx-on');
    if (cb) {
      cb.checked = enabled();
      cb.addEventListener('change', function () { setEnabled(cb.checked); });
    }
    // Bytes only (no context, no decoding) once the page has settled.
    setTimeout(preloadIdle, 1200);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wireSetting); else wireSetting();

  window.Sfx = {
    play: play, stop: stop, stopAll: stopAll, preload: preload,
    enabled: enabled, setEnabled: setEnabled, unlock: unlock,
    names: function () { return Object.keys(SOUNDS); },
    // Kept so a stale caller is a no-op rather than a TypeError.
    fromBuzz: function () {},
    _spec: SOUNDS, _log: log, _render: render,
    _state: function () { return { ctx: ctx ? ctx.state : 'none', sr: ctx && ctx.sampleRate, base: ctx && ctx.baseLatency != null ? Math.round(ctx.baseLatency * 1000) : '-', out: ctx && ctx.outputLatency != null ? Math.round(ctx.outputLatency * 1000) : '-', decoded: Object.keys(bufs), fetched: Object.keys(raw), live: Object.keys(live), over: musicAudible(), mode: AudioMode.mode() }; }
  };
})();
