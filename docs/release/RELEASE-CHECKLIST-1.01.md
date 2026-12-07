# VINALL 1.01: release checklist (iOS, App Store)

Prepared 2026-12-05 by the release-docs session. It does not replace `docs/MASTER_1.01.md` §9 (acceptance criteria); it is the operational list for getting the build through App Review. Nothing in it has been done in App Store Connect, the Supabase dashboard or production.

**Key:** ☐ to do · ⏳ owner · 🔒 needs explicit owner approval in that session (touches production or App Store Connect)

## 1. Before building the release candidate

- ☐ The release candidate is one commit on Lab `main`, deployed to Lab and hash-verified (MASTER §8, §9.1).
- ☐ The full chrome Playwright suite passes; the three known failures (MASTER §4 K2) are root-caused or waived by the owner. WebKit has been run once.
- ☐ `node scripts/traps.mjs` and `node scripts/lab-leakcheck.mjs` are clean on the release-candidate commit.
- ⏳ Decisions closed: **D1** (onboarding v3 or the old flow), **D2** (sign-in hero artwork provenance; blocks the sign-in screen), **D6** (streak rewards, only if D1 = v3), **L1–L4** (see `docs/handover/RELEASE-DOCS-HANDOVER.md`).
- ☐ Promotion to the production repo is a cherry-pick onto a branch cut from prod `main`, converting addresses and keys (CLAUDE.md §1). Never merge Lab. The prod-only diffs listed in CLAUDE.md §1 survive the promotion (`Pro.surface()` off, Apple sleeves never `og:image`, prod AASA id, Android files).
- ☐ `onb.js` widget step absent; no PiP; Pro `surface()` off in the native build; MusicKit `ENABLED=false`.

## 2. Device matrix (nothing in 1.01 has been run on an iPhone yet: MASTER W14)

Deployment target is **iOS 15.0** (`app/ios/App/App.xcodeproj/project.pbxproj:237`). Minimum two phones (MASTER §9.9): one small, one large.

| Device class | Example | iOS | Why |
|---|---|---|---|
| Small, Touch ID, no notch | iPhone SE (2nd/3rd gen) | lowest you can get (16 or 17) | 375 pt width, home-button safe areas, slowest GPU for the WebGL sign-in and flame |
| Small notch | iPhone 12/13 mini | 17 or 18 | 375 pt with a notch; keyboard + sheet overlap |
| Large, Dynamic Island | iPhone 15/16/17 Pro Max | current release | 6.9" screenshots; ProMotion frame pacing |
| iOS 15 floor | any device on iOS 15 or the simulator | 15.x | deployment target; WebGL2 and `navigator.audioSession` availability (`audioSession` is newer: confirm the fallback path) |

Per device, record pass/fail with the build number:
- ☐ Cold start signed out → sign-in renders; frame rate of the cinematic sign-in measured, not guessed (`?lab=1` shows fps in a Lab build).
- ☐ Sign-up with a new email; with an already-registered confirmed email; with an unconfirmed one; wrong password; password reset from the email link opening the app (Universal Links) — MASTER §9.3.
- ☐ Sign in with Apple (system sheet, returns to app). Sign in with Google, if offered.
- ☐ Keyboard: one animation, no stutter, sheets do not scroll while typing; AutoFill offers the six-digit code "From Mail" (only once the email code is on).
- ☐ Onboarding (whichever flow D1 picks) end to end; flame frame rate if v3.
- ☐ Audio: a preview plays; **locking the phone or leaving the app stops it** (2.5.4 history, §6 below); effects are silent during playback.
- ☐ Under-13 answer signs out and closes; 13–17 gets ratings defaulted to friends.
- ☐ Logout then sign in as another account: no data carried across (CLAUDE.md trap 10).
- ☐ Account deletion from Settings completes and the login stops working.
- ☐ No sleeve in any game screen (Cover Fire, Bid Wars, Higher or Lower, Daily Drop, Guess the Year, Tracklist, Earworm, Charades). Badge present on the album page and For You card (REVIEWER-NOTES 1.01 deltas).
- ☐ 375 pt overflow: nothing clipped at the notch, Dynamic Island or home indicator.

## 3. Supabase auth providers

Lab has Apple and Google **disabled** (MASTER D17). Production state is not inspected from this tree.

- ⏳ Lab: enable Apple and Google with credentials and redirect URLs `https://<preview host>/` and `xyz.wildcrate.vinall.lab://auth` (CLAUDE.md §1). Test in a Lab build before prod.
- 🔒 Production: the steps in `app-store-submission/NATIVE-AUTH-SETUP.md` (Services ID, key, Team ID; Google web client; redirect allow-list `xyz.wildcrate.vinall://auth`). Dashboard only; never `supabase config push`.
- ⏳ **Guideline 4.8 (Login Services):** if the app offers Google (or any third-party/social) login, it must also offer a login option with the privacy properties 4.8 lists; Sign in with Apple satisfies it. The buttons are always drawn (CLAUDE.md §3), so **do not ship with Google working and Apple off**. Re-read the current text of 4.8 before submission; this checklist did not re-fetch it.
- 🔒 Email code (Confirm email ON, Resend SMTP, OTP length 6, expiry 3600, template): **after** 1.01 is live in the App Store, following `docs/email-otp-rollout.md`. Before flipping: Resend's transfer safeguard is confirmed and privacy policy blocks P2/P6 and Terms T1 are published (`docs/legal/POLICY-DRAFTS-1.01.md`).

## 4. Migrations (none to production without approval)

The Supabase CLI here is linked to Lab only and is not logged in (MASTER D16). The prod history has not been read from this PC.

| Migration | Lab | Production | Action |
|---|---|---|---|
| `20261116120000_pro_foundation` | applied | **deliberately not applied**; file is in the prod repo | 🔒 `migration repair --status applied` (as "applied-skipped") **before** any `supabase db push` on prod, or the push applies Pro |
| `20261023180000_ratings_rls_consolidate` | applied | deliberately not applied | leave; do not push |
| `20261029180000_audit_fixes` | — | status unknown | ☐ read-only check of prod history before relying on it |
| `20261117120000_challenge_respects_blocks`, `20261203120000_album_listens` | applied | applied 2026-12-03 | none |
| `20261113*` (moments_apple_ids … rocketrun_og_hardening) | applied | ☐ verify read-only | if missing, apply in the CLAUDE.md §1 order; they define `og_numbers` and shared objects even though RocketRun is removed |
| `20261204120000_streak_goals` | applied (Lab only) | not applied | 🔒 **only if D1 = onboarding v3**: dump first (`~/VINALL-db-backups/`), apply with `supabase db query --linked -f`, record with repair, rollback in `supabase/rollback/20261204120000_streak_goals_rollback.sql`; run `scripts/sql-checks/*.sql` after (it redefines `delete_my_data`) |
| `20261204130000_discovery_events` (`fy_events`) | applied, unused | **never** | its file must not reach the prod repo, or must be repaired as skipped; note it also redefines `delete_my_data` (adds `fy_events`, harmless if the table is absent) |
| `supabase/lab/*` | Lab | **never** | — |

Order of work: 🔒 backup → read-only history check → repairs → the one migration (if any) → sql-checks → app build points at prod.

## 5. App Store Connect (🔒 nothing entered by this session)

- ☐ Copy: `app-store-submission/APP-STORE-CONNECT-COPY.md` → "1.01 PROPOSAL" (name, subtitle, keywords en-GB/en-US, promo, description, What's New A/B). Name change needs this build.
- ☐ ⏳ Daily Drop line kept only if the sleeve check passes; game names added back only after the §2 no-sleeve check.
- ☐ Secondary category (owner).
- ☐ Age rating: re-answer the revised questionnaire; result ≥ 13+.
- ☐ App Privacy label: unchanged answers; add the 1.01 notes (first name, picked artists, streak goal) if D1 = v3.
- ☐ Screenshots: from the release candidate only, 6.9" set (confirm the current required sizes in App Store Connect), no generated mock-ups, no real sleeves unless rights are settled (ASO §8.2). No sign-in screen as screenshot 1.
- ☐ Support email unified (`hello@excus.co.uk` vs `vinall.support@gmail.com`) — L4.
- ☐ Privacy Policy URL serves v1.10 (production `privacy.html`) **before** submission.

## 6. Reviewer notes and history

- ☐ Apply the "1.01 deltas" in `app-store-submission/REVIEWER-NOTES.md` to the notes text before pasting.
- **2.5.4 background audio (history):** the first submission was flagged under 2.5.4 (CLAUDE.md §2: the `audio` background mode is not justified for 30-second previews). Fix on 2026-11-13: `UIBackgroundModes` removed from `Info.plist` (comment at `app/ios/App/App/Info.plist:63`); playback stops when the app leaves the foreground; lock-screen controls removed. 1.01 must keep it that way: ☐ `Info.plist` still has no `UIBackgroundModes` in the archived build; ☐ no copy (store, notes, What's New, screenshots) mentions lock-screen controls or background play. Re-adding `audio` needs the owner and a review of that rejection.
- **2.1 demo account:** ⏳ owner creates/refreshes it on **production**, then:
  - ☐ `profiles.is_admin = false` (admin shows `∞` Discs and contradicts "Discs are earned only").
  - ☐ Email confirmed (so the code screen never appears for the reviewer, even if the email code is switched on).
  - ☐ Age band adult; onboarding finished in whichever flow ships; ≥ 25 rated albums (Higher or Lower gate) and some songs; one cosmetic owned.
  - ☐ Signs in on the release candidate on a real iPhone; credentials pasted into App Store Connect only (never committed: the repo is public).
- **4.2:** cite bundled assets, native sign-in, Universal Links, haptics, share sheet, local notifications, accounts, economy, games. Never lock-screen controls or background audio, never removed games.
- **5.1.1(v) account deletion:** in-app, immediate (`api/delete-account.js`); unchanged.

## 7. After approval

- 🔒 Release (manual release recommended so prod web deploy, Supabase changes and the App Store go out together).
- ☐ Production web (vinall.xyz) carries the same `privacy.html`/`terms.html` versions as the app links to.
- ☐ Watch `client_errors` for 48 h (sign-in, onboarding, preview).
- 🔒 Then, and only then, the email-code rollout (§3).
