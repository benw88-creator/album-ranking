# HANDOVER: Onboarding v3 (VINALL Lab, release 1.01)

Written 2026-12-04 by the onboarding session for the master release session. Self-contained. **Verified** = observed this session with the evidence named. **Assumed** = reasoned, not observed.
Rewind and the new subscription tiers are NOT part of this work (1.02). Pro is untouched.

## 1. Objective
Replace the 6-beat onboarding with an 8-screen premium flow, built to the owner's Phase 2 brief and the references in `OneDrive/Vinall improvement refs/Tutorial references`: **name, age, favourite artists, rate an album, ignite your streak (signature WebGL flame), commit to a streak, widget, welcome.** Black-and-white interface, colour only in artwork, score colours and flame. The owner approved screen 1, then asked for all remaining screens at once. All eight exist. None has been seen on a real iPhone.

## 2. Implementation (what exists)
| Screen | Behaviour | Backend |
|---|---|---|
| 1 name | serif field, live "Good evening, Name." line, keyboard-aware | `auth.user_metadata.first_name` + onboarding state; Home greeting prefers it (`shell.js`) |
| 2 age | six ranges incl. Under 13 | `AgeCheck.answer(band)`: only the BAND (under13 / 13-17 / adult) is stored; under 13 is signed out; 13-17 gets friends-only. Finer range stays in memory only |
| 3 artists | 3-col circular photos, instant search, ≥3 to continue, Skip | Deezer genre charts via `chart-artists&genre=` (round-robin of 12 genres) + search via `searchItems`. Picks saved in `crate_taste_artists_v1` (synced) and seed For You as one 85 rating each |
| 4 album | scroll-snap carousel of 3 albums from picked artists, red-yellow-green 0-100 slider | `saveAlbum` only for sliders actually touched; an untouched slider is not a rating |
| 5 ignite | finger-follow upward swipe grows the flame, eruption on commit, tap alternative, haptics | `assets/onb-flame.js` (WebGL2, procedural) |
| 6 streak | dial with detents 3/7/14/30, flame size follows choice | RPCs `streak_goal_set/state/claim` (migration below). Paid once, by the server, when `login_streak` reaches the goal; nothing taken if missed |
| 7 widget | rendered iPhone preview, "Add Widget" opens honest how-to sheet, "Do later" | none. **Only appears with `?onbw=1` or `Native.has('VinallWidget')`**; no WidgetKit extension exists |
| 8 welcome | "Welcome, Name.", flame settled at 0.55, fade into Home | `ensureUsername()` generates a unique username from the name; retries `streak_goal_set` if the commit never reached the server |

Shell: persistent backdrop (`auth-hero.webp`, dimmed per step), the sign-in wordmark polygons, progress rail that counts only screens actually in the sequence (7 when widget is skipped), back button, Skip on artists. Progress persists in `crate_onboard_v1` `{v:3, step, name, band, goal, goalSet, rated, widget, lit, done}` (existing SYNC_KEY; merge = done beats not-done, then higher step). Existing users who finished the old flow have `done:true` and bypass it; an account with 3+ rated albums and no v3 history is marked done.

**Gating:** off by default. `?onb=2` (or `localStorage.vinall_onb2=1`, cleared by `?onb=0`) turns it on; `Onboard.maybeStart` then delegates to `Onb2.start()`. **The old flow is untouched and still the default.** To ship v3: change `on()` in `assets/onb.js` to return true, then delete the old `Onboard` module in `index.html`.

Also changed: `AgeCheck.ensure` skips its own overlay when `Onb2.on()` and no band is stored (screen 2 asks instead); `say()` friends-only popup suppressed while onboarding is open; daily auto-claim waits while `#onb2` is open; `StreakGoal.check()` runs after each daily login; `api/catalogue.js` `chart-artists` accepts `genre` (digits only; no new route).
Removed: nothing.

## 3. Git state
- Repo: `C:/Users/email_qufcjsy/OneDrive/vinall-lab` (Lab; remote = Lab repo). Do not push to `album-ranking`.
- **Branch `lab-onboarding-v3`**, base commit **`111771650c2cbc009a8cc9399981fe4565d8398c`** (tip of `lab-auth-cinematic` when branched). Worktree: `C:/Users/email_qufcjsy/dev/vinall-lab-onb` (junction `scripts/node_modules` there points at the main checkout's, untracked).
- Commits on the branch (see `git log 1117716..lab-onboarding-v3`): 1) front-end + assets + font, 2) streak-goal migration + rollback, 3) tests/tools + this handover. Not pushed.
- Retrieve: `git -C "C:/Users/email_qufcjsy/OneDrive/vinall-lab" log --stat 1117716..lab-onboarding-v3` and `git merge lab-onboarding-v3` (or cherry-pick the 3 commits) onto the release integration branch.
- **Uncommitted in the shared main working tree** (`lab-auth-cinematic`, NOT mine, left alone): discovery session (`assets/disco*.js`, `docs/discovery`, `docs/widget`, `scripts/discovery`, `disco.*`, migration `20261204130000_discovery_events` + rollback, edits to `index.html`, `api/catalogue.js` `related-artists`, `CLAUDE.md`, `scripts/package.json`, `scripts/check-scripts.mjs`), plus `.vx/`, `Bug26/`. My copies of `assets/safety.js`, `assets/shell.js` and my new files also still sit uncommitted there (identical to the branch).
- **KEY FACT:** the sign-in session's commits `2376b76` and `8aa7aa3` committed the whole of `index.html`, which already contained **all my `index.html` edits** (onb.css link, `onb.js` script in `<head>`, `Onboard.maybeStart` delegate, `Onboard.active`, `crate_taste_artists_v1` in SYNC_KEYS, For You seeding, `autoClaimReady`, `StreakGoal.check`, `shell.js?v=15`). Verified by grep of `git show HEAD:index.html`. So `lab-auth-cinematic` HEAD references `/assets/onb.css` and `/assets/onb.js`, **which do not exist on that branch** (404, harmless because every call is guarded by `window.Onb2 &&`). My branch therefore does NOT touch `index.html`; merging it supplies the missing files. If the master takes `lab-auth-cinematic` without my branch, remove those hooks or add the files.

## 4. Files
Created (all on the branch):
- `assets/onb.js` (46 KB), `assets/onb.css` (26 KB), `assets/onb-flame.js` (17 KB)
- `assets/fonts/Newsreader-400.woff2`, `Newsreader-500.woff2`, `Newsreader-OFL.txt` (SIL OFL 1.1, self-hosted)
- `supabase/migrations/20261204120000_streak_goals.sql`, `supabase/rollback/20261204120000_streak_goals_rollback.sql`
- `scripts/tests/onb-name.spec.mjs`, `scripts/tests/onb-flow.spec.mjs`
- `scripts/onb-shots.mjs` (renders every screen with live Deezer data), `onb-sheet.mjs` (contact sheet), `onb-capture.mjs` (older single-screen), `onb-flame-capture.mjs`, `onb-flame-live.mjs`
Modified (on the branch): `assets/safety.js` (CRLF file; `apply()`/`answer()` split out of `ensure`), `assets/shell.js` (1 line, CRLF), `api/catalogue.js` (`genre` param, 3 lines), `CLAUDE.md` (one bullet).
Already in base via the sign-in commits: the `index.html` edits above.
Not in git (this machine only): screenshots `OneDrive/vinall-lab/.vx/onb/` (`00-overview.png` plus 01a-08, sorted by screen; a hidden `.deezer-cache.json`; flame frames in `.vx/onb/flame/`). Regenerate: `cd scripts && node onb-shots.mjs ../.vx/onb` then `node onb-sheet.mjs`.
Deleted: none.

## 5. Dependencies
- **npm:** none added. Uses the existing `scripts/` Playwright; `sharp` (already in `scripts/node_modules`) for the contact sheet.
- **Env vars:** none new.
- **Database (Lab project `obqwjntjlyuawmybkddm`):** `20261204120000_streak_goals.sql` **applied to Lab and smoke-tested** (rolled-back transaction: early claim refused, claim pays 3,000 once, repeat refused, re-choose after paid ignored). Creates `public.streak_goals` (RLS read-own, no write policy), `streak_goal_reward/state/set/claim`, and **re-creates `delete_my_data()` with `streak_goals` added to its list** (body otherwise identical to Lab's live function, compared before applying). **NOT applied to production** (`cqfxyebejpkyhswolrwi`); the Supabase CLI here is linked to Lab only. Rollback: `supabase/rollback/20261204120000_streak_goals_rollback.sql`.
- **Reward table** (placeholders, in `streak_goal_reward()` only): 3d 3,000; 7d 10,000; 14d 25,000; 30d 75,000 Discs. Owner has not confirmed them against the economy.
- **Native iOS:** none changed in this session. Needs (assumed, see section 9): a real WidgetKit extension and a `VinallWidget` capability.
- **Config:** Deezer API only (already used). Apple build gets no artist photos (Apple's feed has none).

## 6. Verification
Verified:
- Clean checkout of the branch in a separate worktree: `scripts/traps.mjs` all clear (12/12 routes), `lab-leakcheck.mjs` clean, `node --check` on all JS, Playwright (Edge, chrome project) **26/26** pass: `onb-name` (2), `onb-flow` (1, the full real path with the backend mocked), `onboarding` (old flow, 9), `safety` (6, includes under-13 sign-out and 13-17 friends-only), `auth-gate` (8).
- `onb-flow` asserts: new account opens v3 and the old `#onb` never opens; Continue disabled until 3 artists; slider untouched = no rating saved, touched = exactly 1 saved; goal call is `streak_goal_set {p_days:14}`; rail shows 7 segments without the widget; final state `{v:3, done:true, name, band:'adult', goal:14, rated:1}`.
- Every screen rendered at 393x852 @3x, plus 375x667 (iPhone SE) and 430x932 for screen 1, with real Deezer photos and albums. I reviewed all images and fixed: backdrop glow behind dense screens, streak controls overlapping the flame, widget sheet padding, search layout with keyboard up.
- DB logic on Lab as described in section 5.
Not verified / untested:
- **Anything on a real iPhone or in the Capacitor app**: gestures, haptics, safe areas, real keyboard (`--kb`), Sign in with Apple path, audio session.
- **Flame performance.** Software WebGL only (looks right, speed unknown). It has a frame-time governor; 60 fps is unproven. Motion (spring, eruption) seen only as stills.
- VoiceOver / Dynamic Type; reduced-motion is implemented but only the sign-in spec exercises it.
- Safari/WebKit and Firefox projects not run (Edge only).
- That a synced `crate_taste_artists_v1` round-trips through `app_state` (assumed: generic per-key handling, `crate_` is in `OWNED_PREFIX`).
- Behaviour when `streak_goals` is missing (production): `streak_goal_set` fails silently, goal never pays (see risks).
- Widget screen against a real widget.

## 7. Outstanding work
- Flip default on (`on()`), delete old `Onboard` flow after owner approval; update `onboarding.spec.mjs` accordingly.
- Reward amounts are placeholders. `StreakGoal.check()` runs after the daily login only; there is no UI that shows a pending goal on Home.
- Welcome screen is the thinnest (same flame as screen 6). Owner has not reviewed screens 2 to 8 individually.
- Apple build: artist tiles are monograms until MusicKit is enabled.
- Album choice: first album per artist unless it is in the famous pool; may pick an obscure record.
- Pre-existing, noticed: `index.html`/`api` are LF but `safety.js`/`shell.js` are CRLF in git; preserve each file's endings or diffs balloon (it happened once, fixed).
- Username is generated, not chosen.
- The widget how-to wording is generic iOS 17/18 wording, not checked on a device.

## 8. Integration risks
- **`index.html` is shared.** The hooks are already in base (section 3). The discovery session edited the same file (settings group, ForYou pools, `Disco` calls) and has uncommitted hunks there; no overlap with mine, but `git add index.html` by anyone will sweep the other's hunks, which is exactly how mine got committed.
- `api/catalogue.js`: my `genre` line and the discovery session's `related-artists` block are adjacent hunks; expect a trivial conflict if both merge.
- `CLAUDE.md`: both sessions appended bullets in section 7; trivial.
- `assets/safety.js`: only I changed it. `AgeCheck.ensure` now returns true WITHOUT settling when `Onb2.on()` and no age band exists; `settled()` becomes true only after screen 2. Anything gating on `AgeCheck.settled()` waits until then (daily claim does, by design).
- **Do not enable streak goals in production without migration `streak_goals` applied there.** Otherwise the screen promises a reward that is never paid. Migration list in CLAUDE.md says prod migrations are applied individually after backup and approval.
- Deezer terms are non-commercial (CLAUDE.md section 2); the artist grid shows Deezer photos with the logo credit. Fine for 1.01 while nothing is charged; Rewind/subscriptions in 1.02 will need the provider swap anyway.
- `ensureUsername()` writes `profiles.username` (triggers OG numbering). Existing real usernames are left alone; only `user_<8 hex>` placeholders or empty are replaced.
- The sign-in session's `auth.js`/`auth.css` are unrelated and untouched; boot state and `#auth-modal` rules are unchanged.

## 9. Mac requirements
- Real-device test of the whole flow (iPhone 12-16 range): flame frame rate, finger tracking, haptics, keyboard.
- **Other branches seen (verified with git):** `lab-widget-1.01` (1 commit, b9fe78f: design package and plan in `docs/widget/`, no app or native code, so no capability name exists yet) and `lab-discovery-1.01`. The `Native.has('VinallWidget')` gate in `widgetOk()` is my assumed name; the widget session must either expose that capability or the gate must be changed.
- **WidgetKit extension** (App Group, entitlements, `project.pbxproj`) cannot be created on Windows (see the other session's `docs/widget/WIDGET-PLAN.md`). Until then the widget screen must stay hidden; to show it, the native binary must expose a plugin so that `Native.has('VinallWidget')` is true (assumed name; align with whatever the widget session ships), or change `widgetOk()` in `onb.js`.
- `npm run sync` copies `assets/` wholesale (fonts and new JS are included automatically).
- If MusicKit is later enabled, `artistPool()` in `onb.js` can take artist images from it under `Rights.ON`.

## 10. Release readiness: 58 / 100
Evidence for: full flow works end to end in an automated test; all screens render correctly and were reviewed; server logic tested; age/safety behaviour preserved and tested; clean-checkout reproducibility proven; gated so it cannot break the current build; no production contact.
Evidence against: zero real-device testing (the flame and gestures are the point of the redesign and are unmeasured on hardware); streak reward table unapproved and the migration exists only on Lab; widget screen has no widget behind it; only 1 of 8 screens was explicitly approved by the owner; WebKit and accessibility unchecked; old flow still default. As a 1.01 shippable feature **without** the widget screen, after a device pass and prod migration: roughly 80.

## 11. Reconstruction in order
1. `git merge lab-onboarding-v3` onto the integration branch (base 1117716 already holds the `index.html` hooks).
2. Apply `supabase/migrations/20261204120000_streak_goals.sql` to the target project only after backup (`supabase db query --linked -f`).
3. `node scripts/traps.mjs && node scripts/lab-leakcheck.mjs`
4. `cd scripts && npm install` (if needed) then `CHROME_PATH=<edge or chrome> PORT=<free port> npx playwright test tests/onb-name.spec.mjs tests/onb-flow.spec.mjs tests/onboarding.spec.mjs tests/safety.spec.mjs tests/auth-gate.spec.mjs --project=chrome` (expect 26 pass).
5. Look check: `node onb-shots.mjs ../.vx/onb` and open `.vx/onb/00-overview.png`.
6. Try it: open the site with `?onb=2` signed in as a new account.
