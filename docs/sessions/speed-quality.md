You are the VINALL 1.01 "Zero Latency & Bug Sweep" session. Worktree C:\dev\vinall-wt\speed, branch s/speed (cut from integrate/1.01-r2). Playwright port 4421.

First read docs/sessions/_COMMON.md (binding rules), CLAUDE.md §5 (standing traps) and docs/MASTER_1.01.md (W7, W8, known failures).

Operation Zero Latency is already integrated (commits from lab-zero-latency: c4cdecb layout/offscreen work, f24cf86 Community pagination + atomic refresh, ef1dbd6 comment-read coalescing + stale-response guards incl. People search, dc1437a focus containment). Do NOT redo it. Its earlier measurements (Home revisit 872 ms, For You 1,490 ms, fitFeed forced layout 179 ms) are UNVERIFIED: no trace or script exists in git. If the owner provides the laptop transcripts (C:\dev\vinall-backups\laptop-recovery\copies\projects), read them for the method.

Scope (you own these):
- assets/interactions.js, assets/comments.js, sw.js (logic only), scripts/tests/zero-latency.spec.mjs, scripts/perf/* (new), and in index.html only logic of: fitFeed, renderAlbums/renderSongs, Community feed load/pagination, People search, notifications fetch, history/scroll memory. No markup or CSS changes (UI2 session owns those).
- Failing baseline specs: audit "dialogs trap focus", ratings "nested confirmations". (ratings "a failed sign-in restores the form" belongs to the Auth & Onboarding QA session.)

Goals, in order:
1. Build a repeatable measurement: scripts/perf/measure.mjs using Playwright + CDP tracing at 390x844, CPU 4x throttle, cold and warm, for: first paint signed in, Home revisit, For You first card, Rate search result, Profile open. Median of 5. Commit the script; put numbers in your handover with the commit measured.
2. Measure integrate/1.01-r2 and 2b7bc08 (pre-Zero-Latency) with the same script, so the gain is evidenced.
3. Fix the two failing specs (root cause; a stale test against the cinematic sign-in gate is a valid finding, a weakened assertion is not).
3b. Known issue K1 (MASTER §5): /api/catalogue?path=artist-albums returns 502 for about half the calls in a signed-out cold load (Deezer burst limit, pre-existing). You may edit api/catalogue.js for this only (no new route: Vercel cap is 12, currently 11). Reduce the warm-up burst, back off on 429/5xx, and make the UI show an honest empty/retry state. Add a spec.
4. Then the bug sweep: console errors and unhandled rejections across every view (signed out, signed in with fixtures), each fixed with a test or listed with a reason. CLAUDE.md trap 16: every handled error reports via reportIssue.
Do not touch: ui2*, shell.js, auth/onb files, privacy/terms, migrations, api/ (except api/catalogue.js for K1).

Acceptance: measure.mjs committed and reproducible, before/after table, the two specs green or root-caused, zero new console errors, full suite no worse than baseline by test name, handover written.
