# HANDOVER — VINALL 1.01 · Home Screen widget + PiP set-up walkthrough (design session)

Written 2026-12-04. Self-contained: a master session can act on this without the conversation. **F** = verified fact (checked in this session), **A** = assumption / unverified.

## 1. Objective
Research and design a native iOS Home Screen widget (streak) and a Picture-in-Picture (PiP) set-up walkthrough for VINALL 1.01, prepare the architecture and implementation plan, and get owner approval before any implementation. **This session wrote no app code.** Rewind and the new subscription tiers are out of scope (1.02); nothing here touches them (**F**).

## 2. Implementation (what exists)
Design package only, all under `docs/widget/`:
- `WIDGET-PLAN.md`: findings, design, PiP storyboard, architecture, retention/ask plan, review risks, test plan, ratings, approval list. A banner marks §1 (ring concepts) **superseded** by §1b (v2). §2 storyboard says "thin white line on black" for the video's visual language; that predates the v2 colour direction and should be restyled to match the v2 palette (A: owner has not reviewed the walkthrough visuals).
- `preview.html` + `gen.html`: reproducible renders. `gen.html` bakes `assets/vinyl.png` (per-pixel anisotropic groove lighting) and three flame PNGs; `preview.html` draws iPhone Home Screen / states / small / lock-screen previews that use those assets.
- `assets/vinyl.png` (1400 px, 2.2 MB), `flame-lit|ember|out.png` (400×520). These are **concept assets, not shippable widget assets**: they must be downscaled (≤3× display size) and re-baked after approval.
- `v2-phones.png`, `v2-states.png`, `v2-smalls.png`, `v2-lock.png`: current renders. `concepts.html`/`concepts.png`: v1 ring concepts, **rejected by the owner**, kept only for history.
- Nothing added/changed/removed outside `docs/widget/` (**F**). No packages, env vars, migrations, native files or config changed (**F**).

## 3. Git state
- Repo: `C:\Users\email_qufcjsy\OneDrive\vinall-lab` (remote `origin` = `github.com/benw88-creator/vinall-lab`, the Lab repo).
- Work is on a **new branch `lab-widget-1.01`**, created from `lab-auth-cinematic` @ `1117716` (**F**), in a dedicated worktree `C:\Users\email_qufcjsy\dev\vinall-lab-widget` so no other session's checkout was disturbed. Single commit containing only `docs/widget/**` (**F**; verify with `git show --stat lab-widget-1.01`).
- **Not pushed. Not merged. Not deployed.** (Owner/master decides. Note the repo is public: pushing publishes the unreleased widget design.)
- The OneDrive working tree on `lab-auth-cinematic` still has `docs/widget/` as an identical **untracked** copy. Other sessions' uncommitted work in that tree (CLAUDE.md, api/catalogue.js, assets/safety.js, assets/shell.js, index.html, scripts/*, onboarding/discovery files, two `20261204120000_*` migrations) is **not mine and was not touched or committed**.
- Retrieve: `git -C C:\Users\email_qufcjsy\OneDrive\vinall-lab log --stat lab-widget-1.01 -1` · `git checkout lab-widget-1.01 -- docs/widget` (from any worktree) · or `git cherry-pick lab-widget-1.01`. Other worktrees seen: `lab-onboarding-v3` (`dev\vinall-lab-onb`), `signin-bw-1.01`, `promote/lab-1.2`; do not reuse their branches for this.

## 4. Files
Created (all new): `docs/widget/{HANDOVER.md, WIDGET-PLAN.md, preview.html, gen.html, concepts.html, concepts.png, v2-phones.png, v2-states.png, v2-smalls.png, v2-lock.png}`, `docs/widget/assets/{vinyl.png, flame-lit.png, flame-ember.png, flame-out.png}`. Modified: none. Deleted: none. Size ≈ 6.6 MB (PNGs).

## 5. Dependencies (for the future implementation, none installed)
- **Native:** WidgetKit extension target `xyz.wildcrate.vinall.lab.widget`; App Group `group.xyz.wildcrate.vinall.lab` on app + extension (`App.entitlements` currently only has associated-domains, **F**); plugin methods for sync/status/guide; for PiP, `UIBackgroundModes: audio` (see §8).
- **No** npm packages, env vars or DB migrations needed for the widget itself. It reads the existing `profiles.login_streak` / `login_last_date` via `wallet_daily_login` results already in the client (**F**). Optional later: a server field for streak-freeze coverage and week history (A: not needed for v1).
- Config: `scripts/lab-leakcheck.mjs` must learn the new bundle id/group; prod ids must never appear in Lab.

## 6. Verification
Done (**F**): asset generator ran in Edge/Playwright; every preview sheet was rendered and visually inspected, and layout collisions (numeral/label, label/vinyl, wordmark clip, flame reading as a water drop on the lock screen) were found and fixed; secrets scan of `docs/widget` found nothing; repo state and migrations referenced below were read.
Not done (**A**/untested): anything on a device; WidgetKit rendering, memory limits with these PNGs, tinted/clear mode (only CSS-simulated), SF Pro typography (previews use fallback fonts), Dynamic Island/StandBy; PiP start/auto-start/loop; PiP under the app's `.ambient + mixWithOthers` session; `getCurrentConfigurations` detection; extension deployment target above the app's iOS 15 (A: Xcode normally allows); ffmpeg availability for rendering the walkthrough video; the walkthrough video itself (not rendered); the claims about Apple PiP/WidgetKit behaviour come from Apple's WWDC21 10290 text and developer-forum reports, not testing. I could not confirm Duolingo uses a PiP onboarding video (searched, found no source); the owner's screenshot shows some app doing it.

## 7. Outstanding work
All implementation: pure state function (+ selfcheck), JS bridge, extension target, widget views, bundled assets, deep-link handling, PiP plugin + video, Home card/ask logic, Settings row. Placeholders in the design: vinyl is procedural (not photographic); flame is vector-flat vs the reference; week dots show only the current streak's days (server stores just streak + last date); Streak Freeze semantics unknown (**F**: not present in `20261014170000_login_ladder_v3.sql`; later migrations not checked). **Owner approval of the v2 design is still pending**; implementation must not start before it.

## 8. Facts the master must carry (decisions that affect the release)
1. **Streak day is UTC** (`v_today := (now() at time zone 'utc')::date`, **F**). Rollover = 01:00 BST in UK summer. Widget copy must print the local time of the real rollover, never "tonight". Opening the app auto-claims, so the widget never claims.
2. **`Info.plist` has no `UIBackgroundModes`** (removed 2026-11-13 for App Review 2.5.4, **F**) but earlier CLAUDE.md text said `audio` is declared. PiP needs `.playback` session + the `audio` mode (Apple WWDC21 10290). Re-adding it is the main review risk; decision is the owner's. Without it, ship the widget with the existing static-text widget screen and no PiP.
3. **Under-18s:** design gives 13–17 a calm state (no countdown/amber). Compliance read recommended before the countdown ships to anyone.
4. Never share the Supabase session with the extension (refresh-token rotation would sign the app out); the payload is `{streak,best,lastDate,band,signedIn}` only.

## 9. Integration risks (other sessions)
- **Onboarding v3 session (`assets/onb.js`, branch `lab-onboarding-v3`):** its `widget` step is gated on `Native.has('VinallWidget')` or `?onbw=1`, and currently shows static text steps (**F**). My plan used `VinallNative.widget*`. **Reconcile the capability name** (either the plugin advertises `VinallWidget`, or onboarding changes the gate) or the step will never appear.
- **Streak goals** (`20261204120000_streak_goals.sql`, 3/7/14/30 days, Lab-applied) and my ask schedule (3/7/30) share thresholds; keep one celebration per milestone, do not stack the widget ask on the goal-claim moment without design.
- **Flame consistency:** onboarding's flame is procedural WebGL (`onb-flame.js`; "only the flame carries colour, record neutral"); mine is a baked PNG with a copper vinyl. Two flame/vinyl looks will ship unless the owner picks one. Sign-in/onboarding records are black-and-white.
- **Files:** zero overlap (everything is under `docs/widget/`); CLAUDE.md was not edited by me, so no conflict there. `CLAUDE.md` should get a one-line pointer to this folder when integrating (not added by me, because it is modified by another session).
- Production: untouched. Never merge Lab into `main`; widget needs its own prod identifiers if ever promoted.

## 10. Mac / Xcode requirements
Add the Widget Extension target and App Group capability in Xcode (hand-editing `project.pbxproj` on Windows is not advised); register the App Group in the developer portal (team `9BS9SUW9B3`); if PiP ships, add Background Modes → Audio, AirPlay and PiP; set extension deployment target (16.0 proposed); embed assets in the extension's asset catalog; run on iPhone iOS 17/18/26 and verify PiP, tinted mode, StandBy; archive with `npm run sync` first. Windows cannot test any of it.

## 11. Release readiness: **12/100 for shipping in 1.01**
Evidence: design package complete and visually checked (design 84/100 on rendered previews; walkthrough 75/100 storyboard only; feasibility widget 92 / PiP 70 as estimates), but there is **zero implementation**, no native target, no device test, owner approval outstanding, and two unresolved cross-session conflicts (capability name; background-mode decision). If the owner approves and a Mac session is available, the widget alone (no PiP) is a realistic small phase; PiP is the risky half. The onboarding widget step must stay gated off until a real widget ships (it is, **F**).
