# About You statistics 1.0.2: architecture and recommendation (for Ben's approval)

Branch `s/you-1.02`. Code: `assets/stats-core.js` (pure, `node scripts/stats.selfcheck.mjs`), `assets/about-stats.js` + `.css` (render), `assets/you.js` `renderAbout`/`paint`. Spec: `scripts/tests/about-stats.spec.mjs`.

## Data VINALL actually has
| Source | Fields | Reliability |
|---|---|---|
| `crate_albums_v1` / `crate_songs_v1` (synced) | score, name, artist, art, `year` (from search), `genre` (first catalogue genre, Deezer or Apple spelling), `history[{t,s}]` (one per distinct score, cap 24), savedAt/ratedAt | Complete for score/artist. Year and genre are missing on some records, so every era/genre figure shows its coverage ("34 of 40 have a genre"). |
| `crate_calendar_v1` | Song of the Day/Week, mood, note | Complete, but only for Calendar users. |
| `listening_plays` (Spotify export import) | plays, ms_played, first/last played | Only for importers; the client loads the top 1,500 rows and PostgREST caps at 1,000, so a client-side sum **undercounts**. |
| Community scores (`community()`) | other people's scores on your records | Depends on userbase size. Not used by any new statistic. |

## Built (own data only, each with a floor; below it an exact "fills in" line)
| Statistic | Floor | What it says |
|---|---|---|
| Music DNA | 1 album (colours at 3 with a genre) | One bar per album, grouped by genre, height = score. Legend = top 5 genre shares. Replaces the radar. |
| How you score (distribution + "harshness") | 5 albums | Histogram, mean/median, middle-half band, share ≥80 and <50. Against the person's own scale only: no "harsher than x% of users". |
| Era centre (working name for "listening age") | 5 dated albums at or above own average | Median release year of what you rate highly + middle-half span. Called a year, not an age: "listening age 33" would imply a personality/age claim. **Name needs your call.** |
| Decades | 5 dated albums | Count + average per decade; "scored highest" needs 3+ albums in that decade. |
| Genre range (diversity) | 8 albums with a genre | Effective number of genres (exp of Shannon entropy): "3.9 from 4 genres". Honest for small libraries; raw counts are not. |
| Artists you return to | an artist with 2 records | Top 5 by records then average. Lead artist by Passport's rule (only feat./ft. split, so Tyler, The Creator stays whole), accents folded. The You tile's Artists figure is the same count. |
| Over time | 8 dated ratings, 2 periods of 3+ | Albums rated per month (quarters after a year) with average score and the period's top genre. Hidden until it exists. |
| Changed your mind (taste evolution) | 1 re-scored record | Re-scores up/down, biggest rise/fall, from score history. |

## Removed from About You
- **Depth radar.** Four of six axes read "—" for a 12-album user (only Exploration and Consistency measured); Obscurity needs other people. The measured Depth dimensions remain as a plain list ("How you explore"), each with its evidence.
- **Identity headline** (`d.identity.name`, e.g. "Getting started"). A personality classification the brief rules out. The head is now counts: "40 albums · 0 songs · 9 artists".
- The hard "Not yet." wall below 10 albums: statistics show from the first rating; the insight cards still join at 10.
- Insight cards that repeat a statistic with a different method (Your core, Your scale, Your eras, Over time, Second thoughts). Kept: You and VINALL, A contradiction, Focus/Spread, Best recent find.
- "Artists you return to" shows no sleeves: an album sleeve standing in for an artist does not promote that record (Apple terms).

## Recommend, not built (needs approval or infrastructure)
1. **Listening minutes.** Only honest as a server aggregate: a `security invoker` SQL function `listening_totals()` returning `sum(ms_played)`, `count(*)`, `min(first_played)`, `max(last_played)` for `auth.uid()`, shown as "From your Spotify history, Mar 2019 – Nov 2026". Idempotent Lab migration; no new route (call via supabase-js rpc). Not built: no migration in this phase without your OK.
2. **Music Passport summary on About.** Passport is linked from About You (Back returns there). A one-line "N countries" figure needs Passport's MusicBrainz cache read on About open; suggest after the redesign.
3. **Calendar statistics** (most-felt mood, longest diary run) once Calendar has a few months of real use.
4. **Keep out:** percentile rankings, "critic type" labels, Obscurity until the userbase is large enough to be stable.

## Paid allocation (not decided here)
Nothing new is gated (CLAUDE.md: "Depth/insights private, gate nothing"). The paywall reference lists "Basic statistics" (Free) vs "Advanced statistics" (Pro) and "VINALL DNA" (Unlimited). A natural split, for you to decide with the paywall session: Free = head counts, How you score, Decades, Artists; paid = Music DNA, Era centre, Genre range, Over time, Changed your mind. `about-stats.js` renders each card from one function, so a gate is one condition per card.
