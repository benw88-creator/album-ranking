# Sign-in, email code and account-on-device: test matrix (1.01)

Written 2026-12-05 by the Auth & Onboarding QA session, branch `s/auth-onb`. Scope: the sign-in and email-code flows already built and deployed on Lab (`24cf7ba`). Nothing here was redesigned.

How the automated rows run: Playwright, Edge (`--project=chrome`), one worker. Supabase is mocked at the network edge: real supabase-js 2.117.3, real UI, no real project contacted. Run them with:
`cd scripts; $env:CHROME_PATH="C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"; $env:PORT=4401; npx playwright test --project=chrome tests/auth-matrix.spec.mjs tests/auth-code.spec.mjs tests/auth-gate.spec.mjs tests/safety.spec.mjs tests/auditfixes.spec.mjs tests/ratings.spec.mjs tests/onboarding.spec.mjs`

Status values: **automated** (a spec asserts it; result below), **manual-on-device** (needs a real iPhone; a desktop browser cannot show it), **blocked** (cannot pass yet; reason given). "Result" is the latest run on this branch.

| # | Row | Status | Evidence (spec › test) | Result |
|---|---|---|---|---|
| A1 | New account, confirmation ON: code screen, real `one-time-code` field, six digits submit once, signed in | automated | `auth-code` › signup with confirmation on…; typing six digits…; paste with spaces… | pass |
| A2 | New account, confirmation OFF (Lab and prod today): session returned, straight in | automated | `auth-code` › confirmation OFF… | pass |
| A3 | Already registered, **confirmed** email on sign-up: "already exists, log in", switches to log in, email kept, no code screen | automated | `auth-code` › existing confirmed account…; CLAUDE.md §3 (1) | pass |
| A4 | Already registered, **unconfirmed** email on sign-up: code screen (Supabase resends), never "already exists" | automated | `auth-matrix` › sign-up with an address registered but never confirmed… | pass |
| A5 | Log in on an unconfirmed account: code sent, code screen | automated | `auth-code` › login on an unconfirmed account… | pass |
| A6 | Wrong password: plain words ("That email and password don't match…"), raw backend text not shown, password kept, button back | automated | `ratings` › a failed sign-in restores the form…; `auth-gate` › failed sign-in then back to welcome… | pass (ratings test was stale: fixed `263a85d`) |
| A7 | Weak password: under 6 caught before any request; server `weak_password` gets plain words | automated | `auth-matrix` › weak password… | pass |
| A8 | Wrong code: honest message, cleared, focus kept, retry works | automated | `auth-code` › wrong code… | pass |
| A9 | Expired code: same recoverable message, resend countdown untouched | automated | `auth-code` › expired code… | pass |
| A10 | Resend: 60 s countdown, double tap = one request, 429 answered kindly | automated | `auth-code` › resend: countdown then one request… | pass |
| A11 | Resend **limit** on the real mailer (Supabase per-hour cap, Resend SMTP) | blocked | needs a live Lab inbox (`scripts/lab-otp-live.mjs`); no test inbox given this session | pending |
| A12 | Mail server 500 on sign-up: "We couldn't send your code…", reported, no code screen | automated | `auth-code` › mail server down… | pass |
| A13 | 500 on log in: "went wrong on our side", no mention of a code | automated | `auth-code` › login hitting a 500… | pass |
| A14 | 429 rate limit on log in | automated | `auth-matrix` › 429 on log in… | pass |
| A15 | Network lost mid log-in: a network message, never raw fetch text, form back | automated | `auth-matrix` › network lost mid log-in… | pass **after fix** `a742d28` (was "Failed to fetch") |
| A16 | Network lost while verifying a code: not called wrong/expired, code kept | automated | `auth-matrix` › network lost while verifying a code… | pass **after fix** `a742d28` (was "That code didn't work. It may have expired") |
| A17 | Wrong email on the code screen: back to the form, address kept, still sign-up | automated | `auth-code` › wrong email?… | pass |
| A18 | The code never reaches the console | automated | `auth-code` › the code is never written to the console | pass |
| A19 | iOS "From Mail" AutoFill of the code above the keyboard | manual-on-device | needs a TestFlight build and a real inbox | not run |
| R1 | Password reset request: POST `/recover`, `redirect_to` = this origin's `/reset.html`, "Reset link sent" | automated | `auth-matrix` › reset request… | pass |
| R2 | Reset request rate-limited: Supabase's own sentence, no JSON, button back | automated | `auth-matrix` › reset request rate-limited… | pass (wording is Supabase's, see note N2) |
| R3 | Reset link return `reset.html?token_hash&type=recovery`: `verifyOtp({token_hash,type:'recovery'})`, token off the address bar, new password saved | automated | `auth-matrix` › reset email link: reset.html?token_hash… | pass |
| R4 | Reset link expired/used: explains, offers a new link, raw reason small | automated | `auth-matrix` › reset email link expired… | pass |
| R5 | Reset email template links `{{ .SiteURL }}/reset.html?token_hash={{ .TokenHash }}&type=recovery` (scanner-proof) | automated | `auth-matrix` › the reset email template links… | pass. Whether the **dashboard** template matches the repo file is unverified (no dashboard access) |
| R6 | Reset on **www** of the live host (scanner-safe in a real inbox, Gmail/Outlook link scanners) | blocked | needs a live Lab inbox | pending |
| C1 | Confirmation link `/?token_hash&type=signup`: verified, signed in, token off the URL; expired one says so on the log-in form | automated | `auth-matrix` › confirmation link… | pass |
| P1 | Apple/Google tapped while providers are disabled: says so on screen, never raw JSON | automated | `auth-gate` › Google: always drawn; unavailable says so…; `onboarding` › sign-in draws every provider… | pass |
| P2 | Same when the settings endpoint is down (500) or unreachable | automated | `auth-matrix` › providers: settings endpoint down or unreachable… | pass |
| P3 | Provider enabled: tap starts the provider flow (`/authorize?provider=google`) | automated | `auth-gate` › Google enabled… | pass (mocked settings only) |
| P4 | Cancelled provider return: log-in screen with a note, not the reset screen | automated | `onboarding` › a cancelled Apple/Google return… | pass |
| P5 | Real Sign in with Apple and Google, web and iOS app (`VinallNative.webAuth`) | **blocked** | providers disabled on Lab Supabase (MASTER D17; credentials + redirect URLs needed). Not mocked as done | blocked |
| L1 | "Last used" chip only after a real success; a failure writes nothing; survives log out | automated | `auth-matrix` › "Last used" is written by a real success only…; `auth-gate` › Last used appears only with real sign-in history | pass |
| S1 | Stored live session: app opens at once, sign-in never painted | automated | `auth-gate` › a stored session opens the app at once… | pass |
| S2 | No session: app never shows before the gate | automated | `auth-gate` › with no stored session… | pass |
| S3 | **Dead** stored session at boot: sign-in opens exactly once, on welcome, app hidden behind it, dead token removed, no error text | automated | `auth-matrix` › dead stored session at boot… | pass. By design (CLAUDE.md §3) the app paints first, because a token is present, then the gate rises once the refresh fails: a brief app paint is expected, not a defect |
| S4 | Log out: flushes, asks before wiping unsynced work, signs out this device only (`scope=local`) | automated | `auditfixes` › #3/#8 logout…; #3 with everything synced… | pass |
| S5 | Log out: clears `vinall_local_owner`, wipes `crate_*`, keeps device prefs and `vinall_last_auth`, reopens sign-in on welcome | automated | `auth-matrix` › logout: clears the stamp… | pass |
| S6 | Account switch, **different** owner stamp: other account's data wiped **before** any upload; device prefs kept | automated | `auth-matrix` › account switch, different owner stamp… | pass |
| S7 | Account switch, **same** owner: kept and merged | automated | `auth-matrix` › account switch, same owner stamp… | pass |
| S8 | Account switch, **no stamp** (guest): adopted and stamped | automated | `auth-matrix` › account switch, no stamp… | pass |
| G1 | Under 13 (old age overlay): signed out, told why | automated | `safety` › under 13 is signed out and told why | pass |
| G2 | Under 13 on onboarding v3's age screen (`?onb=2`, a different call site): signed out, told why, nothing advances, only the band sent | automated | `auth-matrix` › onboarding v3: Under 13… | pass |
| G3 | 13–17: band only, friends-only, out of the public feed | automated | `safety` › 13-17 is recorded as a band… | pass (old overlay; v3 calls the same `AgeCheck.answer`) |
| M1 | Reduced motion: still frame, usable | automated | `auth-gate` › reduced motion… | pass |
| K1 | 390x844 touch, keyboard up (native `keyboardWillShow` 336 px): `--kb` set once, focused field above the keys, rest of form reachable by scrolling the panel, the document never scrolls, a same-height `keyboardDidShow` moves nothing, `keyboardWillHide` resets | automated | `auth-matrix` › 390x844 touch… | pass (simulated events in Edge, not WKWebView) |
| K2 | Same on an iPhone: one movement in time with the keys (no double animation), **moving focus Email → Password with the keys already up reveals Password** (`shown()` returns early when the height is unchanged, so `revealField` does not run; depends on WKWebView's own reveal), AutoFill bar, frame rate of the scene | manual-on-device | CLAUDE.md §3 (2)(3)(4) | not run (no device this session) |
| D1 | Live email-code sign-up against Lab mail (`OUT=<dir> node scripts/lab-otp-live.mjs`) | blocked | owner to provide a test inbox; never production | pending |

## Notes
- **N1** Two defects found and fixed, each with a failing test first (`a742d28`): supabase-js returns a lost connection as `AuthRetryableFetchError` (status 0) instead of throwing, so the sign-in form showed the raw "Failed to fetch". The code screen was worse: it told a person with a correct code that it "didn't work" and "may have expired", and cleared it.
- **N2** The reset-request error shows Supabase's `error.message` as is ("For security purposes, you can only request this after 41 seconds."). That is honest and readable, so it was left alone. `reset.html`'s own resend form already rewrites rate limits.
- **N3** `reset.html` requires 8 characters for a new password; the sign-up form requires 6. They are consistent with nothing in particular. This is a decision for the owner, not a defect.
- **N4** Both email templates load their logo from `https://www.vinall.xyz/assets/icons/browser-192.png`, and the reset template's footer links `https://vinall.xyz`. Pasted into the **Lab** dashboard, Lab mail therefore points at production; for the production paste it is correct. `lab-leakcheck` skips `supabase/` by design, so it does not flag them. Left unchanged; this is a decision for master/owner.
