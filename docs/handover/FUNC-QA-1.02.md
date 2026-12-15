# 1.0.2 functional/perf QA (2026-12-15)

Branch `s/func-qa-1214` -> Lab `main` `861a61e`, deployed `dpl_6Lt58Z2f`. Desktop WebKit only; nothing here ran on an iPhone.

## Fixed
- **Song search stalls (P0).** `assets/apple.js` searchSongs/searchAlbums: the first rows no longer wait on the barcode
  lookup (`lookup?upc=..&entity=song&limit=200`, every track of every candidate album: 355 KB, 5.6 s cold at Apple, 0.12 s
  warm). Apple's own search paints first when it is in, filtered to rows the suggestions name, ranked by their popularity,
  and only when the suggestions' #1 is among them (no reshuffle). One fallback song search after 1.5 s if 8 places of the
  minute are free; albums get none (their lookup is 24 KB; album search costs 2 calls). A 700 ms / 6-place version spent
  the minute and left later searches with no rows: measured live, reverted.
- **Ratings, large libraries.** `renderAlbums()`: tiles past #30 are `loading="lazy"` (600 records downloaded and decoded
  600 sleeves for 12 on screen, ~245 MB of bitmaps on a phone).
- **Time Machine.** Anchor + first card decoded before the board paints (cap 0.9 s, `ArcadeKit.ready`); the tapped mode
  button dims after 150 ms.
- **Invite card** never draws "+0 each / up to 0 friends" when `referral_state` has no spec; reports it.
- **Commitment evidence** says albums (it is album-only; "Artists you return to" counts songs too).

## Measured, not changed
- Web search path (Deezer): newest query wins over slower answers, a hung request does not block the next, failures are not
  cached, delete/retype costs no calls, a 19-letter burst sends one call (`search-stress.spec`).
- Search rows are remounted per stage but paint no blank frame (0 in 3 runs on `9ba6c3a`); a reuse patch was reverted.
- Stress (`stress-102.spec`): 120 tab switches, 20 album open/back, background/foreground x10, offline/online, 10 Arcade
  cards x3: window/document listeners flat (237), DOM flat after first build, no uncaught errors.
- WebKit refuses a 101st `history.pushState` within 10 s; the app swallows it (one entry missing, so Back skips a screen).
  Human navigation cannot reach it; only scripted loops do.

## Open
- Live benchmark: "in rainbows" (and "blonde") got no rows for ~25 s in two back-to-back runs, with 0 Apple calls: matches
  apple.js's 30 s pause after an Apple 403/429 from five benchmark runs on one IP. Alone it answers in 405 ms. Not proven.
- Late queries in a busy Apple minute still wait for a cold song lookup (fallback held to protect the budget).
- `sfx.spec` 13 failures also on `2c3321b` (Windows WebKit audio). Baseline failures in BASELINE §0 unchanged.
- Compliance (owner): Time Machine shows Deezer sleeves in a game on web with no Deezer attribution in the sheet, and Apple
  sleeves under Rights without the "courtesy of iTunes" badge (same 5.2.1/5.2.3 question as the other games).
- Not exercised: real sign-up/sign-in (Lab sign-up 500s), server economy against Lab DB, real push, real Spotify import,
  multiplayer with two accounts, a physical iPhone.

# 1.0.2 final functional fixes (2026-12-15, branch `s/final-fix-1215`)

## Search (Apple path, `assets/apple.js` ?v=ap1215ff)
- **Root cause of the ~25 s empty searches ("in rainbows", "blinding lig"):** any Apple 403/429 set `pauseUntil = now + 30 s`
  for every Apple call. Reproduced live: one 403 at 7 calls in the local window (the IP's allowance was shared with other
  traffic), then 30 s with no rows.
- **Apple's real behaviour, measured from one IP 2026-12-15:** 40 calls at 1.2 s spacing: 0 refused. Back-to-back bursts:
  refused after 6-29 calls (429 with `Retry-After: 14` and no CORS header, or 403 with CORS), answering again 1.3-5.3 s
  later. The limit is a shared per-IP allowance, not a fixed 20/60 s counter; carrier NAT means refusals the local count
  cannot predict. `MAX` stays at Apple's documented ~20/min.
- **Fix:** a refusal pauses 2 s, then 4, 8, 15 for refusals in a row (calls refused together count once), Apple's
  `Retry-After` when readable (native path now passes headers; capped 15 s); the first answer resets it.
  `Rights.busyMs()`; search shows "The catalogue is busy. Results in a few seconds." when Apple is holding and nothing for
  the query is on screen after 1.5 s (was an empty list).
- Song barcode lookup sends one barcode per suggestion (was up to 3): same songs resolved in 7/7 live queries, about half
  the cold time ("blinding lig" 5.8 -> 3.0 s at Apple). No extra calls.
- Measured (live Apple + Deezer, WebKit, alternating old `ec76aac` / new, 3 min idle between runs):
  20 typed queries x2 each: cold first-row median 1253 -> 1224 ms, p90 3071 -> 2135 ms, "blinding lig" 6.1/5.6 -> 3.9/3.5 s,
  #1 correct 19+17/20 -> 18+17/20 (same queries miss in both). Sustained 40 queries over 5 min: median 797 -> 869 ms (noise),
  p90 2401 -> 2179, worst 3487 -> 3200 ms, 0 queries without rows in both. Refusal worst case (`search-refusal.spec`,
  mocked 403): first row 30.2 s -> 2.2 s; refusals in a row 30.3 -> 6.3 s.
- **Still open:** VINALL's own 20/min window. The typed benchmark spends ~34 calls on 20 queries in <2 min, so query 13
  ("in rainbows") waited for the minute to roll in one run of each (old and new). Realistic pacing never hit it. It now says
  "busy" instead of standing empty. Raising `MAX` would exceed Apple's documented limit: not done.

## Auth (Lab)
- Lab sign-up returns 200 and the code email arrives in ~3 s (from noreply@vinall.xyz). The 2026-12-12 500 is not
  reproducible and its cause is **not proven**: hosted auth logs keep ~1 day (12-12 has none), `auth.users` has no 12-12
  rows (fits a failed send that creates no user). The documented 2026-12-06 occurrence was a wrong SMTP username
  (MASTER_1.01 §303). Owner: check Resend's dashboard for 12-12 rejections/quota.
- Production not probed. Per `docs/email-otp-rollout.md` prod moves auth mail to Resend only after 1.0.1; if prod still
  sends through Supabase's built-in SMTP, its hourly cap is very low: owner to confirm before launch.
- `scripts/lab-otp-live.mjs` fixed (code now read from the body; resend waits the 60 s per-address interval; mail.tm
  domain looked up) and extended: refresh, `/user`, logout revokes, password reset by `token_hash` link (old password
  refused, link single-use). 35/35. `KEEP=<file outside repo>` leaves two confirmed test accounts.
- `scripts/tests/auth-live.spec.mjs` (LAB_ACCOUNTS=…): real screen sign-in (1.7 s) persists over reload; sign-up on the
  screen with the emailed code; Spotify import (both export formats, real `spotify-match`: 6 liked, 3 albums, 24 plays).
- `scripts/lab-economy-live.mjs` (LAB_ACCOUNTS=…): daily login once, client PATCH of discs ignored, spin cooldown + nonce,
  Reach v2 25,000 both sides once / self refused, shop buy at server price, mutual follow -> friends, Tracklist challenge
  played by both (anti-cheat floor: < 7.5 s scores 0), notifications rows, anon read refused. 18/18, re-runnable.
- Test accounts: `~/VINALL-lab-test/accounts.json` (never in the repo).

## Artwork under bad networks (`art-degraded.spec`, fail / hang / slow 3 s)
- Ratings, search rows, album page: no broken glyphs, no loader left, no overflow, words on screen in all three.
- Time Machine first board 0.3 s (fail) / 1.6 s (hang, slow); Cover Fire 0.3 / 1.8 s: caps hold. With slow sleeves both
  games start with some sleeves still arriving (the cap is the trade-off: no game waits on a dead image).
- A sleeve that never answers holds `window.load`: `challenge.js` (queued challenge results) and `listened.js` now start on
  DOM-ready (`?v=ac1215ff`, `ls1215ff`). Service worker registration stays on `load`.

## Licensing (owner decision; read 2026-12-15)
- **Apple** (performance-partners.apple.com/search-api, Legal): promo content incl. album art only to promote the store
  content, on pages promoting it, beside a store badge, "not … for independent entertainment value". App Review 4.5.2(ii):
  cover art only in connection with playback or playlists. Using sleeves as quiz content (Time Machine, Cover Fire, Search
  Snipe, Song Rush strips) does not fit; attribution cannot cure it. "Provided courtesy of iTunes" is required for previews.
- **Deezer** (developers.deezer.com/termsofuse, 27 Oct 2026): III.2 "shall not combine any Content with visual or
  audiovisual images", III.3 previews only through the Deezer Widget, III.6 no games on sound recordings, III.1
  non-commercial only; logo mandatory and clearly visible. Games with Deezer sleeves/previews on web need Deezer's
  written approval (XI) or removal.
- Done: Time Machine shows "Sleeves from [Deezer wordmark]" on web (Rights off). Not done (owner): the same credit in the
  other sleeve games, and the decision on sleeve-based games under both providers.

## Physical iPhone checklist (not verifiable on this PC)
1. Search (Rights on): type 10 queries quickly; rows or "The catalogue is busy…" within ~2 s every time, never a blank list; "blinding lig" shows Blinding Lights first.
2. Sign up with a fresh email on the device: keyboard never covers Continue; code arrives; paste/autofill of the 6 digits works; lands in onboarding.
3. Kill and relaunch: still signed in. Sign out, sign in with password; "Forgot password" link from the email opens the app (`token_hash`) and sets a new password.
4. Sign in with Apple and Google in the Lab build.
5. Push: allow notifications; from a second account send a friend challenge; banner arrives with the app closed; tapping opens the challenge.
6. Two accounts (two devices or sign-out/in): follow each other, play a Tracklist challenge both sides (>8 s), result notification.
7. Airplane mode mid-Ratings and in Time Machine / Cover Fire: no spinner stuck, games start, sleeves fill in when back online.
8. Spotify import from the Files app with a real `my_spotify_data.zip`.
9. Audio: For You preview plays, stops on lock; other apps' music keeps playing until a preview starts (ambient).
10. For You light frame rate and heat over 5 minutes; Arcade tile V animation; glass tab bar over sleeves (release decision).
