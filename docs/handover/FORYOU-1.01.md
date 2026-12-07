# For You 1.01: handover (2026-12-04)

Branch `fy-1.01` (worktree `C:\Users\email_qufcjsy\dev\vinall-fy-1.01`), cut from `release/1.01` at `8d2c008`. **Local only, not pushed.** `git log release/1.01..fy-1.01` lists my commits. Nothing was done to production, to any database, or to `RELEASE_1.01.md` (the tracker is the master session's; its discovery and Apple Music lines are now stale, see section 6).

## 1. What I found in the previous session's work

| Piece | Verdict | Why |
|---|---|---|
| Deezer related-artists graph (`path=related-artists`, graph expansion in `assets/disco.js`) | **Removed** | The Apple build could not reach it, so the engine switched itself off on iOS, the platform that matters. Deezer's terms are non-commercial. Its own benchmark: not statistically better than popularity (AUC +0.026, CI −0.08…+0.14, n=1). |
| Dormant Apple Music similar-artists provider (`api/_applemusic.js`, `docs/apple-music/`, live-verify script) | **Removed** | Behind two flags, no key exists, and its own research concluded the use is probably not permitted (DPLA 3.3.6 D). A legal investigation shipped as code. |
| `fy_events` shadow log, Settings group, adult-only gate, Thompson-sampled lanes, `crate_disco_v1` | **Removed** | The gate and the log existed only to cover graph profiling (Deezer lookups) and a measurement path nobody could use. The lanes had no evidence. |
| `docs/discovery/*` | **Removed** (in git history, `3995b87`) | Research for a design that is gone. |
| Phase A fixes already in the base (shrunk-mean seeds, seeded jitter, `fetchTrending` rewrite, dead-code removal) | **Kept** | Sound and already in the base. |
| The `foryou-variety` test fix (`eacfb6a`) | **Kept** | Correct (the test asserted the wrong card). |
| Pure maths worth reusing: z-scored recency-weighted shrunk affinity, persistent avoid with half-life, MMR | **Kept, folded into** `assets/foryou-rank.js` | The useful part of the old engine, without the graph. |
| "Not for me" button | **Kept, simplified** | Local avoid map, absolute for 240 days, applies to every pool. |

Removal was `git revert` of `8d2c008`, `8ae8a83` and the merge `c938712` (commit `ecc16ca`); the `RELEASE_1.01.md` change in that revert was discarded.

## 2. What is built

One pure module, `assets/foryou-rank.js` (`window.FyRank`), shared by the page and the benchmark. No provider, no key, no server route (still 12/12), nothing leaves the device. It replaces the inline `SIGNALS` table in `index.html`.

- **artist**: ratings z-scored against the person's own mean and spread, recency-weighted (τ 540 d), shrunk by evidence (6 phantom song-ratings). 1.00 read `(mean−50)/50`, so for someone who averages 75 every rated artist looked loved and every unknown one looked neutral. (`k` was swept 3/6/10 on the real data: the result is flat, so 6 is a principled choice, not a tuned one.)
- **genre**: the same affinity per genre token. 1.00 dropped the catalogue's genre when it mapped discography items, so the signal scored 0 for every candidate. Items now carry `genres`; a catalogue genre also teaches the profile the genre of an artist that has none (cold-start picks, genre-less rated records).
- **adjacent**: an artist credited on songs you rated highly but never rated yourself. Zero extra network.
- **skip, fatigue, avoid**: quick skips persist and fade (45 d); artists dealt lately step back (7 d); "Not for me" is absolute for discovery for 240 days (filter plus a −6 backstop signal), including the chart/trending widening path and the `yours` pool; a confident low affinity bans an artist only if their weighted mean is also **below 50** (on the owner's real profile this bans nobody: the two artists the z-score alone would have caught average 57, which is below that person's mean of 75 but not a dislike; they are only down-weighted). Local maps `crate_fy_avoid_v1`, `crate_fy_skips_v1`, `crate_fy_shown_v1`: never synced, wiped with the account's local state (`crate_` prefix). A dead clip's auto-advance is not counted as a skip.
- **seeds**: the same six discography lookups 1.00 spent, chosen from rated + played + onboarding-picked artists plus up to two credited collaborators; the three strongest always go, the rest are drawn by strength, so sessions do not all open on the same six names. Adds one `listeningPlays()` read (cached, 1.2 s cap) so played-but-unrated artists have names.
- **diversity**: greedy MMR over artist and genre on the discovery pool (penalty 0.4/0.15, see the trade-off below); seeded jitter.
- **Not for me** control on discovery/wander cards; after the tap the feed steps past any already-dealt cards by the same artist. (I could not make the fixture produce two same-artist cards in a row, so that guard is not exercised by a failing case; the spec asserts the card after the tap is someone else.)

## 3. Benchmark

Reproduce: `node scripts/foryou/eval.mjs` (synthetic world only), and `VINALL_EVAL_RATINGS=<ratings.json> node scripts/foryou/eval.mjs` for the real-history holdout. The ratings file is the owner's Lab `ratings` rows from a read-only query; it is **private and must never be committed** (repo is public). Baseline = `scripts/foryou/legacy.mjs`, a frozen copy of 1.00's signals, context builder and seed rule from `main` (`5df4675`), run as-is.

**Real data: one person, 485 ratings, 42 artists; chronological holdout; "liked" = record score ≥ 80; 30–72 test records per cutoff.**

| cutoff | test n | AUC old | AUC new | difference [95% CI] |
|---|---|---|---|---|
| 50% | 72 | 0.54 | 0.63 | +0.10 [−0.03, 0.23] |
| 60% | 58 | 0.52 | 0.71 | +0.20 [0.05, 0.36] |
| 70% | 48 | 0.49 | 0.64 | +0.15 [−0.03, 0.34] |
| 80% | 30 | 0.48 | 0.62 | +0.14 [−0.04, 0.34] |

Where the gain comes from (pooled over the four cutoffs, which overlap, so descriptive only):
- **Known-artist records**: old 0.77, new 0.80. About equal.
- **Unfamiliar-artist records (n=100)**: old **0.48**, new **0.47**. Both at chance. Adjacent credits 0.56 on 12% coverage; genre 0.53 on 20%. Nothing here shows the ranker finds unfamiliar music this person will like.
- So the headline gain is **calibration across known and unknown artists** (z-scoring makes an unknown artist equal to an average one rather than worse than a slightly liked one). The CI excludes zero at one of four cutoffs.
- **Selection bias**: those records are ones the person *chose* to rate; the feed's unknown candidates are chart and trending rows. The calibration gain may not transfer to that population, so quote the conservative column in section 4, not the point estimate.

**Synthetic world (mechanism checks, mean of 20 sessions; the hidden taste is generated from the same genre and credit structure the new code reads, so this is NOT an accuracy claim).** "chart" is popularity with no personalisation.

| per 20 cards | chart | 1.00 | new |
|---|---|---|---|
| **ALL cards the person would like** | 9.0 | **18.7** | 16.0 |
| planted negatives' depth in the pool (0.5 chance, 1 buried or removed) | 0.69 | 0.83 | 1.00 |
| cards by artists you do not rate | 100% | 5% | 39% |
| precision among those unfamiliar cards | 0.45 | 0.95 (about one card a session) | 0.55 |
| AUC liked-vs-not among unfamiliar records in the pool | 0.57 | 0.50 | 0.64 |
| distinct artists | 20 | 7.1 | 10.5 |
| overlap between sessions (Jaccard, lower is fresher) | 1.00 | 0.99 | 0.68 |
| artists seen across 5 sessions | 20 | 8 | 15 |
| discography lookups per build | 0 | 6 | 6 |

**The trade-off, stated plainly.** 1.00's discovery pool is the unrated records of artists the person already rates (95% familiar here), and most of those are liked, so on raw hit rate 1.00 wins (18.7 vs 16.0 in this world). The new feed deliberately gives up about 2.7 hits per 20 to make 39% of cards unfamiliar, with 50% more distinct artists and far less session-to-session repetition. It is a diversity choice, not a free gain. The cost is set by the MMR penalty, measured:

| MMR artist/genre penalty | liked per 20 | distinct artists | unfamiliar share | precision (unfamiliar) |
|---|---|---|---|---|
| 0.9 / 0.25 | 14.0 | 13.9 | 51% | 0.45 |
| 0.6 / 0.25 | 15.0 | 12.3 | 46% | 0.50 |
| **0.4 / 0.15 (shipped)** | **16.0** | **10.5** | **39%** | **0.55** |
| 0.25 / 0.10 | 17.0 | 8.9 | 33% | 0.67 |
| 0 / 0 | 18.1 | 7.0 | 25% | 0.82 |

I chose the 0.4 row as a middle of that frontier; it is the owner's product call and a one-number change (`diversify` defaults in `assets/foryou-rank.js`). In the live feed this applies only to the discovery and wander slots (3 of every 9 cards); `partial`, `yours` and `shortlist` stay familiar. At penalty 0 the new ranker's unfamiliar picks are right 82% of the time in this world, which shows the ranking itself is not what costs hits.

## 4. Intelligence rating

Six dimensions from the brief, 100 points, each a linear map of one measured value from a floor (chance or the chart) to full marks (`scorecard()` in `eval.mjs`). **How it was arrived at, honestly:** I wrote the scorecard after seeing the first real-data holdout, not before. The mapping endpoints are my judgment. The negatives metric was redefined twice after its first version scored old above new (the old feed never shows unfamiliar artists, so it could not show a disliked one; the final version measures where negatives land among records of the same kind). The scorecard weights were not changed after the trade-off row above was added; the diversity penalty was lowered from 0.9 to 0.4 after it, which lowers dimension F mechanically. The conservative column counts only half the gain on any part resting on one person's history or on the synthetic world; **quote the conservative column.**

| | max | 1.00 | new | conservative |
|---|---|---|---|---|
| A Taste and rating history (real AUC, all records) | 20 | 0.5 | 10.3 | 5.4 |
| B Artist and genre affinity (real: known-artist AUC; signal coverage on new artists) | 15 | 6.8 | 9.1 | 7.9 |
| C Positive and negative feedback (mechanism) | 15 | 10.0 | 15.0 | 15.0 |
| D Onboarding / cold start (synthetic) | 10 | 0.0 | 1.6 | 0.8 |
| E Relevant unfamiliar music (synthetic 10 + real 10) | 20 | 0.1 | 4.8 | 2.5 |
| F Diversity, freshness, repetition (mechanism) | 20 | 4.2 | 9.0 | 9.0 |
| **Total** | **100** | **21.6** | **49.7** | **40.6** |

Read it as **about 22 → about 41 on what the evidence supports, 50 if the one-person calibration gain transfers.** What holds it down: unfamiliar-artist relevance is at chance on real data (E2 = 0), and cold start is low because three named artists plus one catalogue genre say little. Without a similarity source or multi-user data I do not think this design can honestly reach beyond roughly 55.

## 5. Verification (Edge/Chromium, fresh ports)

- `node scripts/foryou.selfcheck.mjs` (10 groups, in `npm run check`), `traps.mjs` (12/12 routes), `lab-leakcheck` clean, `check-scripts` parses the new asset.
- Playwright, final code, 3 workers: **46 pass, 1 fail** across `feed`, `foryou-variety`, `rights`, `apple-artwork`, `onboarding`, `onb-flow`, `foryou-rank` (new), `overflow`, `safety`. The one failure, `feed › a song thread shows its best comment on the card`, passed 3 of 3 alone straight after; the discovery session recorded the same test failing once under load, so I treat it as the known load flake and did not change it. (An earlier run on the code before the last tweaks passed 53 including `auth-gate`.) Full `npm run check` passes.
- The new spec covers: a disliked and a not-for-me artist never reach the feed and lookups stay ≤ 8; "Not for me" removes, persists, steps past the artist and applies to the next build; under `?rights=apple` no Deezer or related-artists request is made.
- **Not verified:** WebKit project, any real iPhone, a real listening history through the new seed path (none exists on this machine; covered by the selfcheck and a fixture), live catalogue calls, the effect of the extra `listeningPlays()` read on first-card time with a large history.

## 6. For the master release session

- **Integrate** by merging `fy-1.01` into `release/1.01`. Conflicts are only possible in `index.html` and `CLAUDE.md` if others edit For You. `foryou-rank.js` is `?v=1` (new file).
- **Tracker is stale** (I did not edit it): W2 discovery blockers (Deezer terms, DPIA for graph profiling, MusicKit research), decisions **D3, D10, D11, D12** and "Open question [A]: MusicKit as replacement" are **moot**. No MusicKit work is needed for recommendations. The pre-existing dormant MusicKit token route is untouched.
- **Lab database**: `fy_events` and its retention job still exist on Lab, and Lab's `delete_my_data()` still lists it. Harmless. **Do not run the old rollback script**: its `delete_my_data()` body predates `streak_goals` and would drop it. Remove the table later by hand if wanted, then re-issue `delete_my_data()` from the live definition. With the discovery migration deleted, `20261204120000_streak_goals` is again the last migration and its `delete_my_data()` is complete.
- **Behaviour changes that reach everyone, for the owner to overrule:** (1) the ranker is on for all age bands (the adult gate is gone). It reads only the person's own on-device data, as 1.00's ranker did, and sends nothing anywhere, so I judged the gate unnecessary; (2) a **Not for me** control now appears on discovery cards; (3) `yours` no longer offers songs from an artist you mark not-for-me or rate below 50 across the board; (4) the diversity penalty trades about 15% of raw hit rate in the discovery slots for variety (section 3).
- Account deletion: the three new local keys are `crate_`-prefixed, so they are cleared with the rest of local account state; there is no new server table.

## 7. Blockers versus hypotheticals

- **Genuine blockers for shipping this:** none.
- **Genuine limit:** relevance for *unfamiliar* artists is unproven on real data and the only remaining lever is a similarity source. The first-party option is a co-rating graph from VINALL's own public ratings (aggregated, k-anonymous, adult). It needs many raters (Lab has one) and a server function, so it is **not** in 1.01. Revisit when production has a few hundred accounts with 20+ ratings.
- **Hypothetical (not acted on):** MusicKit/Apple similar-artists permission; Deezer terms (now irrelevant to For You); a DPIA for graph profiling (nothing is profiled off-device).
- **Cheap next steps if wanted:** an Apple genre chart for iOS cold start (the Apple RSS used for the chart has no genre cut, so this needs a feed check first); re-centre the weights once ~300 accounts have enough history to measure; decide the diversity penalty from real engagement rather than the synthetic frontier.
