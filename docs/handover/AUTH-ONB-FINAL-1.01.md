# HANDOVER: Authentication & onboarding, final pass (1.01)

Session 2026-12-07 (Mac, overnight, phone locked: nothing verified on a device). Branch `auth-onb-final-1.01`, worktree `~/dev/vinall-wt/auth-onb-final`, cut from `b323df6`. Assets: auth.css v17, onb.css v6, onb.js v8, onb-flame.js v4 (version set inside onb.js).

## Root causes found (desktop repro, frame-sampled)
1. **Stuck after Apple/Google/email (brief #2).** Only the session-restore path removed `html.vx-gate`. A sign-in made ON the cold-start gate called `closeAuth(true)`, the screen dissolved, and `html.vx-gate .vx-auth{display:block}` brought it straight back while `html.vx-gate body > :not(.vx-auth){visibility:hidden}` kept the app (and a new account's tutorial) invisible. A relaunch took the restore path, which does remove it: "force-quit shows I'm logged in". `scripts/tests/auth-handoff.spec.mjs` fails 5/5 on the old code.
2. **Home flash before the tutorial (#3).** After a logout the gate has no `vx-gate`; the screen dissolved over Home while `Onb2.start` waited 240 ms and then faded in for 0.6 s.
3. **Viewport jumps on the email form (#1).** `.vx-auth` is fixed over a document that is hidden but full height and scrollable. WebKit scrolled it to reveal a field focused behind the keyboard, and `pin()` only ran for `.modal`/`.onb`. `--vv-h` also outlived the keyboard and capped the panel.
4. **Two capsules in artist search (#4).** UI2's `html.u2 input[type="search"]` (0,2,2) beat `.onb2-search input` (0,1,1). The same leak drew a capsule round the name field and shrank its text to 17 px.
5. **Streak dial glitch (#6).** During a drag every change of stop ran `paint(null,true)`, snapping the knob to the stop for a frame (flicker). There was no hysteresis at the midpoints, and the knob (0.38 s, overshoot) and fill (0.32 s, another ease) ran on different curves.

## What changed
- **`handOffSignIn(user, provider)`** (index.html, Cloud block) is the one way out of the sign-in once a session exists: email, code, Apple native, the Google/Apple web sheet, the web provider return and both rescues. It is idempotent per account, so a duplicate callback joins the running hand-off. It keeps the screen up (busy, taps ignored), awaits `onAuthed` (12 s ceiling, then lets go and reports), then the onboarding decision (`_onbDecided`, 4 s for v3, 0.6 s for the old flow's own age overlay), then dissolves. With no screen up (a launch with a stored session) it only runs `onAuthed`. `closeAuth` lifts `vx-gate`/`vx-return`/`vx-onb`.
- **Rescues:** a `SIGNED_IN` with no hand-off running (2.5 s grace) and a resume (`visibilitychange`, 0.7 s) while the gate is up both call `getSession()` and hand off. A `xyz.wildcrate.vinall.lab:` URL on `appUrlOpen` goes to `__vxAuthCallback` instead of a navigation. A failed callback exchange while a session already exists counts as success. Apple's name `updateUser` is capped at 4 s.
- **Tutorial under the gate:** `Onb2.start` opens at once (class `onb2-under`, no fade) when the gate or the boot cover is up, so the dissolve reveals the tutorial. **Boot cover** `html.vx-onb` (set in `<head>` when a session exists and a v3 tutorial is unfinished; cleared after the decision, by `gateOpen`, or after 8 s) stops Home showing before a resumed tutorial.
- **Locked document:** `html.vx-gate body, html.vx-lock body {position:fixed; inset:0; overflow:hidden}`. `vx-lock` is set by `gateOpen()` and by the tutorial's `open()`, and cleared when they close. `.vx-auth{touch-action:none}`, with the form card `pan-y`.
- **Form card:** the panel itself is the card, standing on the keyboard (`bottom: --kb + gap`), capped below the status bar, scrolling inside itself on small phones, tighter while the keys are up. The `::before` card and the `--vv-h` cap are gone. `keyboardWillHide` and the web handler clear `--vv-h`/`--vv-top`.
- **Tutorial type:** `--onb-display` (system SF, 700, tight) replaces the Newsreader serif in headings and big numbers. The serif `@font-face` is no longer loaded (the font files stay in the repo).
- **Artists:** a centred field of names, each coloured from its name (12 hues, slow sheen; unpicked muted via `--s`, picked lit with a tick). No photos, initials, image preloads or Deezer photo credit. Search, picks, `crate_taste_artists_v1` and For You seeding are unchanged.
- **Album ring:** a softer, near-critically damped spring (k 62, ζ .94), the inherited throw capped, one record per gesture (a quarter-turn or a flick moves on, less springs back). A hint under the score reads "Swipe sideways to rate more albums", then "Swipe the record for the next one", then "All 3 rated. Nice."
- **Streak dial:** the knob follows the finger while the readout changes stop only past 0.62 of a step. Number, reward, aria value, button and flame update from the one `idx`. Release glides; the knob and fill share one curve.
- **Flame v4** (`assets/onb-flame.js`): one WebGL1 fragment pass instead of a 22-pass fluid sim and bloom. Domain-warped rising turbulence, a tapered body with licking tongues, a gold-white core, a faint blue root, floor light, a restrained halo, up to 34 analytic embers (more for a moment after ignition), dither. Same API. `fire` still plays from onb.js at `ignite()`, and the visual surge now starts on that frame. A governor shrinks the picture under sustained slow frames.
- **Finale:** no text under the bar. The job list is visually hidden but still in the DOM for VoiceOver and for readiness. The number and bar block sit higher. Reduced motion (no bar) keeps the list.

## Tests (desktop; see MASTER for counts at deploy)
New: `auth-handoff.spec` (5: both boot states frame-sampled so no frame shows a fading gate over anything but a fully opaque tutorial; a returning account lands in the app; a lost native callback is rescued; a duplicate callback means one `onAuthed`), `onb-final.spec` (3). Updated: `auth-matrix` K-row (the form may now fit at 390x844, so it asserts "reachable", not "scrolls").

## Needs the iPhone (tomorrow)
1. **Fresh install, Apple (native sheet):** lands in the tutorial with no Home flash and no stuck screen. Then an existing Apple account → Home.
2. **Fresh install, Google (system sheet):** the same. Also cancel each sheet: back on welcome, no message, buttons work.
3. **Google sheet, then background the app and come back** (the rescue path).
4. **Log out → email sign-up → code → tutorial**, no flash. Log in with an existing email → Home.
5. **Force-quit mid-tutorial and relaunch:** black boot cover, then the tutorial; Home never shows.
6. **Email form:** no jump when a field focuses, the card sits on the keys, no gap after dismissing, AutoFill and the one-time-code bar. On an SE-size phone the card scrolls inside itself. The welcome screen cannot be dragged.
7. **Name and artist-search keyboards** (the heading folds away, results stay visible).
8. **Feel and haptics:** artist field scroll smoothness, album ring (slower spring), streak dial at 3/7/14/30.
9. **Flame:** fps and thermals on the 14 Pro (lab-diag `perf`); the surge lands with the `fire` sound; the look on the real display.
10. **Finale layout** against the real safe areas.
