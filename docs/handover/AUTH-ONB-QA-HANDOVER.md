# HANDOVER: Auth & Onboarding QA (1.01), branch `s/auth-onb`

Written 2026-12-05. Base `f476ccb`. Nothing pushed, merged or deployed. No database writes and no live accounts created.

## What changed (commits on `s/auth-onb`)
| Commit | What | App behaviour change | Needs |
|---|---|---|---|
| `263a85d` | `ratings.spec` :23 and :36 follow the welcome-first sign-in sheet | none (tests only) | — |
| `a742d28` | `authMsg()`/`verifyCode()`: a lost connection (supabase-js *returns* `AuthRetryableFetchError`, status 0) reads "Network error — try again." Before, the form showed the raw "Failed to fetch", and the code screen said a correct code "didn't work… may have expired" and cleared it. Adds `auth-matrix.spec.mjs` (20 tests) | yes, 2 messages, inline in `index.html` (Cloud auth block) | no bump (inline) |
| `f5c71fa` | `assets/onb.js` `NOT_STUDIO`: two BACKSPACE control characters (0x08) where `\b` belonged, so the filter matched nothing and onboarding screen 4 offered live/best-of/remix records (capture: Bublé "歌手2025 第6期 (Live)"). Adds `onb-albums.spec.mjs` | yes, album choice on screen 4 | **`onb.js ?v=+1`** (traps.mjs flags it until master bumps) |
| (this commit) | `docs/qa/AUTH-TEST-MATRIX.md`, `docs/qa/ONB-V3-SIGNOFF.md`, this file | none | — |

Every behaviour change had a test that failed on unmodified code first:
- A15: `Received string: "Failed to fetch"`
- A16: `Received string: "That code didn’t work. It may have expired — tap resend for a new one."`
- onb-albums: `Received: "Live at the Apollo (Live) by Nobody Famous"` (and the control-character check returned `true`)

## Tests run (Edge, chrome project, one worker)
- **Baseline before any change** (port 4401): auth-code, auth-gate, onb-flow, onb-name, onb-finale, onboarding, safety, ratings: **40 pass, 2 fail** (`ratings.spec:23`, `:36`).
- **After the fixes** (scoped set incl. auth-matrix, onb-ring, auditfixes): **75 pass, 0 fail**. Then onb-albums + onb-flow/ring/name/finale + onboarding: **14 pass**.
- **Full suite** on `f5c71fa`: **216 pass / 10 skipped / 1 fail** (port 4409, 10.2 min). The one failure is `audit.spec:60`, root-caused below (R1). MASTER §4 had 192 / 10 / 3 on `24cf7ba`: +22 new tests from this branch, and the two ratings failures are gone.
- `node scripts/traps.mjs`: clear except `[asset-version] assets/onb.js` (expected: the `?v=` bump is master's). `node scripts/lab-leakcheck.mjs`: clean.
- Not run: WebKit, Firefox, any device.

## Root causes for MASTER K2 (the three baseline failures)
- `ratings.spec:23` and `:36`: **stale tests, fixed** (`263a85d`). Since the cinematic sign-in the sheet opens on `welcome`, so `#auth-email`/`#auth-pass` sit in an `inert`, hidden view (`fill()` waits forever and `focus()` is refused). :23 also asserted Supabase's raw "Invalid login credentials", which `authMsg()` deliberately rewrites. It now asserts the plain message and that the raw text is absent; nothing was weakened.
- `audit.spec:60`: **same cause, not my file.** After closing the sheet, `document.querySelectorAll('[inert]').length` is 4. These are the four non-current auth views that `showAuthView()` marks `inert` on purpose (5 views minus the current one; inference from the code and the count, not a per-element dump). The focus trap, Escape and focus restore in that test all pass. → Request R1.

## Unverified / pending
- Live email (A11 resend limit, R6 reset in a real inbox, D1 `scripts/lab-otp-live.mjs`): **pending, no test inbox given.** Never against production.
- Apple/Google real sign-in (P5): **blocked**, providers disabled on Lab Supabase (D17).
- Anything on an iPhone: keyboard feel, AutoFill, the Email → Password reveal with keys up (matrix K2), flame/scene frame rate.
- Whether the Supabase dashboard templates match `supabase/email-templates/*` (no dashboard access).

## Requests for master
- **R1** `scripts/tests/audit.spec.mjs:72`: scope the inert check to outside the sign-in sheet, e.g. `document.querySelectorAll('[inert]:not(#auth-modal [inert])').length`. The hidden auth views are inert by design.
- **R2** Bump `assets/onb.js` `?v=` (+1) when merging `f5c71fa`.
- **R3** `assets/pro.js:775` also contains a 0x08 control character on a regex line (same corruption pattern; out of 1.01 scope, Pro). Not touched. Worth a repo-wide scan: `node -e "…/[\x00-\x08\x0b\x0c\x0e-\x1f]/…"` over `assets/*.js` + `index.html`. The tool chain that writes files here turned a typed `\b` into a backspace once in this session as well; build `\b` from char codes when scripting edits.
- **R4** Email templates point at `vinall.xyz` (logo and footer); see matrix note N4.

## Decisions for the owner (recorded, not taken)
- **D2** sign-in hero artwork provenance (also onboarding's backdrop).
- **D6** streak rewards (placeholders 3k/10k/25k/75k).
- Screen 6 "Miss a day and nothing is lost." (the streak resets, so goal progress restarts); screen 5's fixed "1 day streak".
- Reset page requires 8 characters, sign-up 6 (matrix N3).
- Privacy facts onboarding v3 introduces (first name, picked artists, streak goal): listed in `docs/qa/ONB-V3-SIGNOFF.md` for the release-docs session.
- Onboarding v3 stays gated (`DEFAULT_ON=false`); sign-off pack for screens 2–7 is in `C:\dev\vinall-captures\onb\` + `docs/qa/ONB-V3-SIGNOFF.md`.
