# Zero Latency & Bug Sweep — handover (session `s/speed`, 2026-12-05)

Branch `s/speed`, cut from `integrate/1.01-r2` (`f476ccb`). Worktree `C:\dev\vinall-wt\speed`. Not pushed, not merged, not deployed.

## Commits

| Commit | What |
|---|---|
| `3aad3ee` | Tests: the two baseline failures in my scope root-caused and fixed (stale against the cinematic sign-in) |
| `e291643` | `scripts/perf/measure.mjs`: the repeatable W8 measurement |
| `89084c1` | K1: no discography burst behind the sign-in; Deezer paced, retried, 429 on quota; honest For You empty state; `k1-catalogue.spec` |
| `ea7f82d` | W9 sweep: `console-sweep.spec`; People search failure no longer says "no user"; `reportIssue` on silent read failures |

**Version bumps master must apply:** `comments.js ?v=+1` (currently `?v=5`; `traps.mjs` flags it until bumped, by design of the session rules). No other asset changed (`index.html`, `api/catalogue.js` and tests only).

## 1. Measurement (W8)

`scripts/perf/measure.mjs` — header documents every scenario. Summary:
- Edge (Chromium) via Playwright, 390x844 at DPR 3, touch, **CPU 4x** (CDP `Emulation.setCPUThrottlingRate`), service workers blocked (as in the suite and the native app).
- Signed in with fixtures (session token, owner stamp, onboarding done, 40 rated records, `vinall_ui2=1` to match the Lab host).
- Every `/api/*` and Supabase call is mocked with a **fixed 150 ms delay** (`--delay`), so two builds face identical servers; the request count per step is reported.
- Each build is served by the script's own static server with **Vercel's caching** (`?v=` assets immutable, the rest ETag-revalidated), from `git archive <rev>` into the OS temp dir (nothing checked out, `.git` untouched).
- The clock is read **inside the page**: `performance.now()` before the real nav button's `.click()`, stop at the first frame where the target is present, then one rAF + `setTimeout(0)` (the frame that shows it). First paint is measured from navigation start by a watcher installed before any app script.
- Cold = first occurrence in a fresh browser context; warm = repeat / reload in the same context. Rate search includes the app's 280 ms input debounce; warm search is the same query again (`_searchCache`).
- A run with any sheet/layer open before a timed step is dropped, not recorded. Builds are interleaved per run (A1 B1 A2 B2 …). `--trace <dir>` saves one CDP trace per build (run 1, with screenshots) for DevTools.

Reproduce:
```
cd scripts
$env:CHROME_PATH="C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"
node perf/measure.mjs --rev 2b7bc08 --rev integrate/1.01-r2 --runs 5 --trace <dir> --out <file.json>
```

## 2. Before / after (W8 evidence)

Edge 158.0.4370.61, this PC, 5 interleaved runs, median (min–max) ms · requests during the step. `2b7bc08` = Lab main before Zero Latency; `f476ccb` = `integrate/1.01-r2` (code tip `2c2e36d`, Zero Latency integrated).

| scenario | 2b7bc08 (before) | f476ccb (integrate) | change |
|---|---|---|---|
| firstPaint.cold | 2550 (1793–3204) · 9 | 1867 (1838–2531) · 9 | −27% |
| firstPaint.warm | 1533 (1453–1845) · 9 | 1683 (1482–2038) · 9 | within noise |
| homeRevisit.cold | 356 (332–473) · 0 | 237 (209–412) · 0 | −33% |
| homeRevisit.warm | 335 (235–370) · 0 | 208 (194–514) · 0 | −38% |
| forYou.cold | 680 (437–750) · 1 | 437 (412–451) · 1 | −36% |
| forYou.warm | 405 (354–517) · 1 | 263 (249–298) · 1 | −35% |
| profile.cold | 1289 (1028–2126) · 9 | 1103 (1012–1389) · 9 | −14% |
| profile.warm | 346 (305–525) · 4 | 264 (220–455) · 4 | −24% |
| rateSearch.cold | 520 (504–532) · 1 | 534 (506–540) · 1 | none (debounce-bound) |
| rateSearch.warm | 319 (315–327) · 1 | 319 (316–330) · 1 | none (debounce-bound) |

Reading it:
- Zero Latency's gain is **real and measurable** on Home revisit, For You and Profile (roughly a third off at 4x CPU).
- The old figures (Home revisit 872 ms, For You 1,490 ms, fitFeed forced layout 179 ms) are **not reproduced** and should be retired: no method exists for them, and this method gives different absolute numbers (different fixtures, delay, machine). Use this table instead.
- Rate search is dominated by the 280 ms debounce plus one 150 ms round trip; nothing to gain there without changing the debounce (a product decision).
- First paint cold varies a lot run to run (1.8–3.2 s); five runs is the minimum to say anything about it.
- Traces from this run (run 1 of each build, ~160 MB each) are in the session scratchpad, not in git; re-create with `--trace`.

**This branch vs integrate** (same method, separate session of 5 interleaved runs; `ea7f82d` = this branch's code tip): no regression, all within noise.

| scenario | f476ccb (integrate) | ea7f82d (s/speed) |
|---|---|---|
| firstPaint.cold | 1580 (1504–2059) | 1604 (1473–2297) |
| firstPaint.warm | 1255 (1231–1395) | 1223 (1206–1284) |
| homeRevisit.cold | 221 (190–244) | 211 (190–240) |
| homeRevisit.warm | 226 (197–236) | 187 (184–241) |
| forYou.cold | 325 (281–400) | 340 (294–415) |
| forYou.warm | 205 (180–272) | 196 (191–223) |
| profile.cold | 1043 (963–1095) | 966 (927–1019) |
| profile.warm | 275 (241–394) | 232 (223–294) |
| rateSearch.cold | 496 (493–506) | 499 (496–511) |
| rateSearch.warm | 314 (311–325) | 313 (308–320) |

Absolute numbers differ between the two sessions (machine state); compare only within one table.

## 3. The two failing specs in scope (K2)

Both were **stale tests against the cinematic sign-in**, not app bugs:
- `audit.spec` "dialogs trap focus…": the focus trap, Escape and focus return all work; the last assertion counted every `[inert]` node, and `showAuthView()` deliberately keeps the sign-in's hidden views (email, forgot, recovery, code) inert. The assertion now excludes exactly those hidden views; everything the dialog itself inerted must still be released.
- `ratings.spec` "nested confirmations…": the sign-in opens on its welcome view, so `#auth-pass` is hidden and `.focus()` did nothing. The test now taps "Continue with email" first and checks the field really has focus before opening the nested confirmation. The assertions about the confirmation are unchanged.
- **Not mine:** `ratings.spec:23` "a failed sign-in restores the form…" fails for the **same reason** (it fills `#auth-email` on the welcome view). Fix for the Auth & Onboarding QA session: click `#auth-email-open` after `#prof-login`.

## 4. K1 — artist-albums 502s on a signed-out cold load

Root cause (traced in the page): signed out, For You's `prewarm()` built the whole feed **behind the sign-in screen**, which a signed-out person cannot pass. With no crate it fell to the chart: 8 `artist-albums` calls (plus client retries on each 5xx), and every one fans out server-side into up to 41 Deezer calls (the list + 40 album lookups in batches of 8). That is far over Deezer's ~50 requests / 5 s, which Deezer answers with HTTP 200 + `{"error":{"code":4}}`, which the route turned into 502.

Fixed in three layers:
1. **No burst:** `prewarm()` waits for `vinall:gate-closed` while the sign-in is up. Signed out, zero discography calls now (spec).
2. **Route back-off** (`api/catalogue.js`, no new route; still 11/12): Deezer calls are paced under 45 per 5 s per instance; a quota/429/5xx answer is retried twice with jittered back-off; still busy → **429 + `Retry-After: 5`, no-store**, which the client's catalogue queue already honours (global pause, up to 6 attempts). A discography classified with some failed lookups is cached 5 minutes instead of a week (before, a quota hit could pin a misclassified Completion list at the edge for 7 days).
3. **Honest state:** For You empty after catalogue failures says "Couldn't reach the music catalogue" with **Try again** and reports via `reportIssue`, instead of "Rate a few records".

Unverified: behaviour against the real Deezer quota on Vercel (needs a Lab deploy and a cold signed-out load; the route's pacing is per instance, so instances sharing an egress IP can still meet the quota, which the retry/429 absorb). Vercel function duration: the pacing wait is capped at 3 s per call.

## 5. Bug sweep (W9)

`console-sweep.spec` (9 tests): every view in UI2 and classic, signed out and signed in, plus album page, Rate sheet and Settings; the real sign-in screen; and signed in with **every backend call returning 500**. Result: **no console error, uncaught exception or unhandled rejection** anywhere in those paths (the 500 run logs only the failed requests themselves).

Found and fixed:
- **People search lied on failure:** a failed `find_user_by_username` showed "No user called X". `findByUsername` now rejects on error (one caller) and the page says the search failed. Reported.
- **Trap 16, silent reads:** `crate_feed`, `notifications`, song comment reads (and their profile/like lookups) and a reverted comment like now `reportIssue`. `reportIssue` is capped and deduped, so a down server cannot flood `client_errors`.

Not covered by the sweep (listed, not fixed): game sheets mid-round, onboarding v3 (`?onb=2`, other session), Pro (out of 1.01 scope), the WebKit project, any device.

## 6. Tests

Full suite, Edge, chrome project, one worker, port 4429, at `ea7f82d`: **206 passed, 10 skipped, 1 failed** (217). Compared by test name with `C:/dev/vinall-backups/2026-12-05/integrate.log` (192 / 10 / 3): no test missing; the 12 new tests are `console-sweep` ×9 and `k1-catalogue` ×3; the only failure is `ratings.spec:23` (Auth session, already failing at baseline; cause in §3). `audit.spec:60` and `ratings.spec:36` now pass. Not run: WebKit, `npm run check`.

Per commit: `traps.mjs` (clear except the expected `comments.js ?v=` flag after `ea7f82d`), `lab-leakcheck.mjs` clean, scope specs (`zero-latency`, `audit`, `ratings`, `k1-catalogue`, `console-sweep`, `foryou-*`, `auth-gate`) green except `ratings.spec:23` (Auth session's).

## 7. Unverified

- Everything on a real iPhone (nothing here was measured on a device). The 4x CPU throttle is a proxy, not a phone.
- K1 against live Deezer/Vercel (needs a Lab deploy).
- WebKit project not run.

## 8. Requests for master

- Bump `comments.js ?v=` (+1) at integration.
- Hand `ratings.spec:23` to the Auth & Onboarding QA session with the one-line fix above.
- After deploying, do one signed-out cold load on vinall-lab.vercel.app and confirm zero `artist-albums` requests; then sign in with an empty crate and confirm For You fills.
- Replace the W8 "872 / 1,490 / 179 ms" note in MASTER with the table in §2.

## 9. Decisions for the owner

- Rate search's 280 ms debounce is now the largest part of "search result" time. Lowering it (e.g. 150 ms) would cut about 130 ms off every search at the cost of more catalogue calls while typing. Not changed.
