# VINALL 1.0.2 functionality score: rubric (fixed 2026-12-11, before any code change)

Same rubric, same harness flags, same machine for the baseline (`97790d5`) and the final build. Every
line is a measured number mapped linearly to points: `points = weight x clamp((metric - floor) / (target - floor), 0, 1)`
(for "lower is better" metrics floor > target). Simulated = desktop WebKit/Edge; nothing here is a real iPhone.

| # | Area | Metric (harness) | Floor -> target | Weight |
|---|---|---|---|---|
| A1 | Artwork | Cold start, legacy crate (Deezer/Spotify/no-art, Apple rights), % of Apple-resolvable records with a sleeve at 10 s (`artwork-live --replay`, median of 3) | 30% -> 100% | 10 |
| A2 | Artwork | Same at 30 s | 50% -> 100% | 8 |
| A3 | Artwork | Cold, on-screen sleeves filled across Home / Ratings grid (scrolled) / other-user profile at 10 s | 30% -> 100% | 8 |
| A4 | Artwork | Warm start (reload), on-screen sleeves showing a real sleeve 1.5 s after load | 30% -> 100% | 6 |
| A5 | Artwork | Barcode route failing 40% of first asks (cold-edge quota), crate % at 30 s | 30% -> 100% | 5 |
| A6 | Artwork | Wrong sleeves (matched Apple record's title/artist disagree with the record) | 5 -> 0 | 3 |
| S1 | Search | Rate search cold, keystroke-to-results ms (`perf/measure.mjs` rateSearch.cold, median) | 600 -> 150 | 6 |
| S2 | Search | Rate search warm (same query again) | 400 -> 50 | 4 |
| S3 | Search | Search correctness specs (stale responses, races, rights search) pass rate | 80% -> 100% | 6 |
| S4 | Search | Live relevance, expected record #1 (`search-live` 20 queries) | 12/20 -> 20/20 | 4 |
| N1 | Navigation | Home revisit / For You / Profile, cold+warm, median of the six medians (ms) | 600 -> 100 | 10 |
| N2 | Navigation | Requests fired by revisiting a view already shown (profile.warm requests) | 8 -> 0 | 5 |
| T1 | Startup | First paint cold (ms, median) | 3000 -> 800 | 5 |
| T2 | Startup | First paint warm (ms, median) | 2000 -> 500 | 5 |
| C1 | Connectivity | Offline reload after a warm session (app files only): sleeves shown on Ratings grid | 0% -> 100% | 5 |
| C2 | Connectivity | Console errors / unhandled rejections in the all-500 sweep (`console-sweep.spec`) | 5 -> 0 | 5 |
| E1 | Efficiency | Apple calls in the first 60 s of a cold start with a 140-record legacy crate | 40 -> 8 | 5 |
|   |   | **Total** |   | **100** |

Artwork (A1-A6) carries 40 of 100, the largest share, as asked.

Notes fixed in advance:
- "Apple-resolvable" = the record exists on Apple's GB store as the same release (established once, outside the
  app, paced); records Apple does not carry (Deezer-only releases, `BAD`-filtered tributes) are excluded from
  A1/A2/A5 and listed.
- `--replay` = Apple and `/api/catalogue?path=upc` answers recorded once from live and replayed at fixed latency,
  with Apple's ~20/minute limit simulated (a 21st call in a rolling minute gets 403, as Apple answers). Live runs
  are reported separately and labelled live.
- C1 measures what WebKit's own HTTP cache plus the app keep; Playwright routing disables the HTTP cache, so
  C1 uses `context.setOffline(true)` with no image routes.

Amendments recorded while measuring (2026-12-11), applied identically to baseline and final:
- C1 as measured: Playwright cannot keep WebKit's HTTP image cache across an offline reload, so C1 is the % of
  Ratings-grid sleeves that carry a real catalogue URL (known to the app without a network call) after an offline
  reload of a warm session. Whether the image bytes then paint offline depends on WKWebView's cache: real iPhone.
- E1/A-lines: the harness crate is 120 legacy records (90 own, 30 on another user's profile), not 140.
- S3 = pass rate of the search/race/rights specs (races, rights, search-recall, song-search, apple-artwork,
  artwork-recovery) on that build; pre-existing failures elsewhere are reported, not scored.
