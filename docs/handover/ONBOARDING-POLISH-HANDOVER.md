# HANDOVER: Onboarding polish (flame, album ring, finale), release 1.01

Written 2026-12-04 for the master release session. **Verified** = observed this session with the evidence named. **Not verified** = no device, no measurement.

## 1. Where it is
- Branch `onb-polish-1.01`, worktree `C:\Users\email_qufcjsy\dev\vinall-onb-polish`, cut from `release/1.01` @ `8d2c008`. Not pushed. Merge with `git merge onb-polish-1.01` (touches `assets/onb*.{js,css}`, `onb-flame.js`, three `?v=` bumps in `index.html`, scripts and tests only; `index.html` has no other change).
- Still behind `?onb=2` / `vinall_onb2`. The old flow is the default. Nothing flipped.
- No new provider, route, dependency, migration or env var. Production untouched.

## 2. What changed
| Piece | Now |
|---|---|
| Flame (`assets/onb-flame.js`, v3) | Rebuilt as a small GPU combustion simulation (144-cell-wide grid: velocity, pressure, temperature, fuel, soot, a short-lived emission field), not a painted shader. No disc, ash or scenery. Ember (pilot light) > grows with the finger > ignition surge with a flash on the room and sparks > sustained burn. API additions: `base(cy)`, `flare()`, `advance(s)`, `reset()`, `tune()`. Needs WebGL2 + float render targets; otherwise a stub (`ok:false`) and the screens work without it. |
| Album step | A ring of three records on one angle: front record big, the other two behind left and right. Drag turns it 1:1, flick lands on exactly one neighbour with a spring, tap a back record brings it forward, arrow keys work, a one-time hint turn. Each album keeps its own score; a score chip and a halo in the score colour sit on the sleeve. Haptics: `select` at each detent crossed, `soft` on landing. Sleeves are never filtered or blurred (darkening is a sibling layer). |
| Ignite step | Swipe-grown flame with climbing haptics; ignition haptic sequence (big, press, tap, soft, good); headline becomes "It's lit.", a serif "1 day streak" appears, Continue arrives after 1.7 s (fallback auto-advance 9 s). |
| Streak step | Flame glides lower (`base(.71)`) so it sits above the days readout. |
| Age step | A selection lens glides between rows. |
| Finale (replaces "Welcome") | Counter 0 to 99 one whole number per frame, quick then easing; holds at 99 for at least 2.2 s and for the real jobs; 100 only if every job finished. Jobs (real): add ratings to collection (local), `ForYou.build(true)`, `streak_goal_set`, `ensureUsername`. Each shows a tick when it truly resolves. Slow job (8-9 s) or failure: no 100, honest line, then into Home. Reduced motion: no counter, jobs still gate the exit. Step key is still `welcome`, so saved state resumes. |

Copy is personalised from real choices: first name, first picked artist, rating count, goal days. Nothing claims discovery, Pro or widget behaviour that is not shipped.

## 3. Verification (browser only)
- `node scripts/traps.mjs` clear; `lab-leakcheck` clean; `node --check` on every `assets/*.js`.
- Playwright, Edge (`chrome` project), 30 tests green: `onb-ring`, `onb-finale` (2), `onb-flow`, `onb-name` (2), old `onboarding` (15), `safety` (6), `auth-gate`, `overflow` (2, 375 px).
- WebKit (Windows build): `onb-ring`, `onb-finale` (2), `onb-flow`, `onb-name` (2) green.
- `onb-finale` records every displayed number: asserts 0..99 consecutive with no skip or repeat, 100 only after jobs resolve, and with a hung job: never 100, "longer than usual" copy, still hands over. It caught a real bug (a timed-out job was reported as "nearly there"); fixed.
- Not run: full suite, Firefox, `rights.spec` (known 2 failures on clean HEAD per tracker).

## 4. Not verified (needs a phone)
- **Flame frame rate and thermals.** Only software WebGL here. The sim is ~22 small passes per step on a 144x312 grid plus one composite and a mip chain, 1-3 steps per display frame, with a governor (shrinks the picture, then solver iterations). It is bounded by design, never measured. If it stutters: `K.simW` 144 to 112, `K.iters` 16 to 10.
- Carousel feel (spring, flick threshold, haptic taste), gesture/scroll conflicts, safe areas, real keyboard on the name screen, Dynamic Type, VoiceOver.
- Capture note: headless Chrome crashes if one page creates many flame contexts in a row; the capture script runs each screen group in its own session. The app creates one at a time and releases it.

## 5. Known issues and decisions for the owner
1. Album choice can surface odd records (a Chinese compilation for Michael Buble in the captures): `albumsFor` takes the first album with a sleeve unless it is in the famous pool. Pre-existing; a better pick needs a popularity signal (Deezer `fans` or the pool).
2. The finale's "For You" job fails honestly when the feed cannot build (offline, no catalogue); expect the "Nearly there" exit in that case.
3. Streak rewards are still placeholders; streak migration is Lab-only (see ONBOARDING-V3-HANDOVER). Do not ship v3 to production without it.
4. Flame style decision D7 (one look across onboarding, sign-in, widget): the widget session can bake stills from `OnbFlame.create(c).renderAt(t, level)` (deterministic) or `advance()`. The look is copper/orange; the sign-in is black and white. Unchanged decision.
5. Widget and PiP steps untouched and still gated (`?onbw=1` / `Native.has('VinallWidget')`).
6. Artists screen is functionally unchanged (photos or monograms under Apple rights); it did not get a redesign this pass.

## 6. Files
Changed: `assets/onb.js`, `assets/onb.css`, `assets/onb-flame.js`, `index.html` (3 version bumps), `scripts/onb-shots.mjs`, `scripts/tests/onb-flow.spec.mjs`.
Added: `scripts/tests/onb-ring.spec.mjs`, `scripts/tests/onb-finale.spec.mjs`, `scripts/onb-sheets.mjs`, `scripts/onb-record.mjs`, `scripts/onb-flame-lab.mjs`, `scripts/onb-flame-sweep.mjs`, `scripts/onb-flame-harness.html`.
Test hooks (harmless in production): `window.__onbNoFx`, `Onb2._fx()`, `window.__onbRing`, `window.__onbFinale`.

## 7. Reproduce the captures
`cd scripts; for g in name,age,artists album ignite streak,widget finale; do node onb-shots.mjs ../.vx/final $g; done; node onb-sheets.mjs ../.vx/final all; node onb-record.mjs ../.vx/final/recordings all` (set `FFMPEG` if ffmpeg is not on PATH; set `W`/`H` for other phone sizes).

## 8. Final pass (onb-final-1.01, 2026-12-04)
- Widget step removed from onb.js/onb.css (1.01; widgets/PiP are 1.02). Sequence is 7 screens; saved step 6 or 7 resumes on the finale.
- Albums: `albumsFor` skips live/compilation/remix/deluxe titles (`NOT_STUDIO`) after the famous pool. Artists: picks found by search stay pinned above the chart when search is cleared.
- Default switch: `DEFAULT_ON` in `assets/onb.js` (false). Set true after sign-off; `?onb=0` still opts out. Then delete the old flow.
- For You: picks are read by `loadTasteArtists()` (seeds one 85 per artist); `onb-flow` now asserts it.
- Tests green (Edge): onb-flow, ring, finale x2, name x2. traps + leakcheck clean. Flame fps and ring feel still need a phone.
- Captures: `C:\Users\email_qufcjsy\OneDrive\VINALL-onboarding-1.01-final-captures` (screens, `sheets/`, `recordings/` mp4+gif).
