# VINALL 1.0.2 perf pass: artwork, search, measurement (2026-12-11)

Branch `s/perf-1.02` (worktree `~/dev/vinall-wt/perf`), cut from Lab `main` `97790d5`; final `ef0f256`.
Not pushed, not merged, not deployed. No API route, database, migration or production change.
Rubric fixed before any change: `PERF-1.02-RUBRIC.md` (with its measuring amendments).

## Score (same rubric, same harness, same machine, interleaved runs)

**Baseline 57.4 / 100 -> final 74.9 / 100.** All numbers simulated (desktop WebKit/Edge, replayed Apple
answers with Apple's 20-a-minute limit enforced); S4 is live Apple. Nothing here is a real iPhone.

| # | Metric | 97790d5 | ef0f256 | Points |
|---|---|---|---|---|
| A1 | Crate sleeves at 10 s (of 118 Apple-resolvable) | 93.2% | 93.2% | 9.0 -> 9.0 /10 |
| A2 | Crate at 30 s | 93.2% | 94.3% | 6.9 -> 7.1 /8 |
| A3 | On-screen sleeves at 10 s (Home, Ratings grid, other user's profile) | 60.5% | 93.7% | 3.5 -> 7.3 /8 |
| A4 | Warm start, on-screen sleeves at 1.5 s | 56.3% | 81.3% | 2.3 -> 4.4 /6 |
| A5 | Crate at 30 s, 40% of barcode asks failing | 31.8% | 93.2% | 0.1 -> 4.5 /5 |
| A6 | Wrong sleeves | 0 | 0 | 3 -> 3 /3 |
| S1 | Rate search, cold keystroke to results | 530 ms | 406 ms | 0.9 -> 2.6 /6 |
| S2 | Rate search, same query again | 319 ms | 41 ms | 0.9 -> 4.0 /4 |
| S3 | Search/race/rights/artwork specs | 100% | 100% | 6 -> 6 /6 |
| S4 | Live relevance, expected record #1 | 19/20 | 19/20 | 3.5 -> 3.5 /4 |
| N1 | Median of six navigation medians | 281 ms | 251 ms (noise) | 6.4 -> 7.0 /10 |
| N2 | profile.warm requests | 3 | 3 | 3.1 -> 3.1 /5 |
| T1 | First paint cold | 2779 ms | 2861 ms (noise) | 0.5 -> 0.3 /5 |
| T2 | First paint warm | 1972 ms | 1826 ms | 0.1 -> 0.6 /5 |
| C1 | Offline reload: grid sleeves with a known catalogue URL | 81.3% | 87.5% | 4.1 -> 4.4 /5 |
| C2 | Console errors, all-500 sweep | 0 | 0 | 5 -> 5 /5 |
| E1 | Apple calls in first 60 s | 27 | 20 | 2.0 -> 3.1 /5 |

Medians of 3 runs (artwork) and 5 runs (`perf/measure.mjs`, Edge, CPU 4x, 150 ms mocks).
Other user's profile at 10 s: 13% -> 100% (0% -> 100% with barcode failures). With 40% failures, on-screen at 10 s: 26% -> 93%.
Request counts in `measure.mjs` (e.g. firstPaint.warm 35 vs 8) are the last run only and depend on how many
reads land before Home paints: a URL listing showed the same Supabase and /api reads on both builds (roles reversed
on a rerun). Not a change.
Live typing (S4 run): refinements answer locally, e.g. "sicko" 1289 -> 3 ms, "nitr" 669 -> 3 ms, type/delete/retype 1549 -> 8 ms.

## What changed and why it scores higher

Root cause of missing covers (Apple rights build): the minute's 20 Apple calls were spent in the wrong order.
For You's prewarm took 7-8 artist searches at boot; sleeves on screen were sent as many tiny lookups; the
normal lane's cap of 14 then held everything else until the minute rolled over (about 50 s). Other users'
records were only asked about one screenful at a time, and a failed barcode ask was never retried.

`assets/apple.js` (`?v=pf1211f`):
- Artist ids learned from every stored Apple answer; low-lane artist searches wait for the first crate pass.
- Barcode lookups gather up to 40 codes; at most two on-screen and two background batches out at once,
  counted apart so a parked background batch never holds an on-screen one; on-screen barcode batches may use
  the tap reserve (cap 18), background may not.
- Records named by any Supabase answer (other profiles, feeds) are resolved as one barcode group straight away.
- A barcode ask that fails is asked once more after 2.5 s; an exhausted ask is held 8 s so the next caller goes
  straight to the name search; a genuine miss is held 10 s (unchanged).
- Crate warm-up in passes (1.2 s barcode-only, then +3/12/28/60 s, name searches for a few no-barcode records
  from pass 2, low lane); known sleeves substituted at render time (`scrub`), so a warm start paints them at once.
- Spotify-era `sleeve-blank` images are swept too; visibility margin 900 px; stricter lone-title match.

`index.html`: catalogue search memo (4 min, memory only: the Deezer clip-URL rule); Rate search answers each
keystroke from an exact cache hit or by narrowing a cached prefix, network debounce 280 -> 150 ms; picker search
stale-token guard, no "Searching..." flash, an honest failure message, debounce 350 -> 180 ms; web Ratings grid
asks `Covers` for records with no art.

Licensing unchanged: Apple only on the device, `am` ids only to Apple, no Deezer image under Rights
(favourites/rights specs green), no Deezer clip URL stored anywhere new.

## Checks run on ef0f256

`traps.mjs` clear; `lab-leakcheck.mjs` clean; WebKit: apple-artwork, artwork-recovery, rights, races,
search-recall, song-search, console-sweep (37/38 with the pre-existing failure below), favourites, calendar,
launch-sync, overflow, rate-preview (38/38), all on ef0f256.
Failing on both baseline and final (pre-existing, untouched): `console-sweep` "a song comment read failure
is reported" (sheet shows the empty notes text). `favourites.spec` fixture path fixed for Windows.
`npm run check` passes (search ranking 65 ok, 0 fail). Not run: the whole spec suite.
S3's definition (which specs count) was written after the console-sweep failure was seen; it is applied to both
builds alike. N1, T1, T2 moved within run-to-run noise; the real movement is A3, A4, A5, S1, S2, E1.

Worktree junctions (gitignored): `scripts/node_modules` -> the main checkout's, `scripts/.browsers` ->
`%LOCALAPPDATA%\ms-playwright`. Remove each with `cmd /c rmdir <path>` (link only) before `git worktree remove`.

## Remaining weaknesses

- Startup: first paint ~2.8 s cold at CPU 4x. Signed in, the cost is parsing the 2.28 MB `index.html` (1.4 s)
  and style recalculation (1.4 s), not script. Fix = split views/CSS out of `index.html`; not attempted
  because concurrent sessions edit that file. Signed out, `auth.js` costs 2.4 s at boot (sign-in screen work).
- Navigation was already fast in this harness; unchanged within noise. profile.warm still fires 3 requests.
- "blinding lig" (live): no row and no Apple call on either build, i.e. the query sent nothing. Not investigated.
- Not done: Calendar Song of the Day, games and artist-search inputs (only Rate search, the shared picker and
  `searchItems` changed); reconnect write-duplication beyond the existing `launch-sync` spec; startup.
- Two of 120 harness records are not on Apple's GB store (Santigold, Luther Vandross live); they stay blank by design.

## Needs a real iPhone

- Whether WKWebView's HTTP cache paints known sleeves offline (C1 measures only that the URL is known).
- Apple's real per-IP limit and 403 behaviour on mobile networks (replay simulates 20/min).
- A cold Vercel edge under Deezer's real quota (A5 simulates 40% first-ask failures).
- Warm-start paint timing and scroll smoothness at 60/120 Hz; first paint on real hardware.

Harness: `node scripts/perf/artwork-live.mjs --rev 97790d5 --rev <sha> --runs 3 --replay <store.json>
--truth <truth.json> [--upcfail 0.4]` (store and truth recorded once from live; not committed, 1.1 MB).

## Artwork reliability, Apple rights build (2026-12-15, branch `s/artwork-1215`)

**Root cause** (measured live, WebKit, Rights on, 587-album / 500-song real library from Deezer's charts): Apple's
barcode lookup was sent 40 codes a call. A library needs ~1 code per record, so ~1,000 records took ~25 of Apple's 20
calls a minute: the crate stalled at 13-47% of its sleeves for minutes, and another user's profile sat at 7% behind
it. Apple answers up to 200 results a lookup (~1.4 collections per code; 199 codes -> exactly 200).

**Fix** (`assets/apple.js?v=ap1215az`): `UPC_N` 100 (~145 results); a batch back at the 200 cap leaves its
unmatched records "could not ask" (retried), never misses; high-lane batches (games' deals, taps; 0.9-1.5 s caps) stay
at 40 (`UPC_HIGH`). Measured and rejected: 40 for every on-screen batch (other profile back to 7%, crate 64%).
A found sleeve (`art2:`) is read past its 30-day date (it would have blanked whole libraries at once from early
January); under storage pressure expired ones can still be evicted. Background name searches for records whose barcode
Apple files under another edition go on a minute apart (they stopped at ~100 s), once per record per launch.

**Ruled out with evidence:** the 2026-12-15 per-IP limit on `/api/catalogue` (400 never-cached barcode asks in 24 s:
all 200; 1,792 asks in a full run: 0 refused); `thumb()`'s quote guard and the art CHECKs (0 broken and 0 orphan
sleeves on every measured screen; moments store Deezer art only, which the CHECK allows); response headers (no CSP
img-src/COEP). Apple refused 0 calls in every run.

| live, Rights on, 587 albums + 500 songs | 632e518 (3 runs) | fix |
|---|---|---|
| crate sleeves known at 10 s / 60 s | 13-46% / 14-47% | 89% / 89% (90.3% at 5 min) |
| visible sleeves, measured screens, 10 s / 60 s | 17-42% / 17-45% | 88% / 90% (92% at 5 min) |
| Ratings grid scrolled, 60 s | 16-50% | 91% |
| other user's profile, 60 s | 6-7% | 88% (95% at 5 min) |
| warm reload, every measured screen at 0.4 s | 29-55% | 90-92% |
| first Ratings screen, cold, at 8 s | 93.8% | 93.8% |
| repeat Ratings -> album -> Ratings (80 records) | 88.9%, 0 re-downloads | same |

Of the 65 records still blank at 60 s, Apple's GB store has 38 by name (other edition/barcode: they converge in the
background, ~2 a minute, kept for good once found) and lacks 27 (audiobooks, some compilations/live/regional
releases: provider limit). So 93% of what Apple carries at 60 s, ~95% at 5 min, on a cold device; screens fill
on-screen records first.

**Measured screens:** Home, Ratings, Songs, Liked, Profile, another user's profile, album page, Calendar, Arcade hub,
Rate. **Not measured** (0 sleeves in the fixture or not opened): For You cards, Favourites, Your Music, artist and
song pages, Rate search rows, Moments, Lists, an Arcade round or challenge. Harness: `node perf/artwork-screens.mjs
--crate <big-crate.json> --rev <sha> [--first] [--missing f]` (crate not committed). Desktop UA: the iPhone
`/search` -> CapacitorHttp path and WKWebView's HTTP/decoded-image cache are not exercised (Playwright routing
disables the HTTP cache, so warm numbers are a floor).
