# Arcade 1.0.2: Song Rush and Music Crossword (Lab)

Code `e8f7e01` on Lab `main` (branch `games-1.02`). Deployed with `38f43fc`: see `docs/archive/LAB-DEPLOY-LOG-2026-12.md` (moved from `docs/BASELINE-1.0.2.md` §6).

## Song Rush (`assets/songrush.js`, `songrush.css`, `songmatch.js`)
- One artist, 60 s, name their songs. Dealt from `POOL` (85 artists, one deal in three from your crate when the artist is in the pool, never one of your last 6), or "Choose" any artist. Start stays disabled until at least 25 songs have loaded. A failed load says so and offers Try again; failures are never cached.
- Catalogue: `/api/catalogue?path=artist-songs&name=|id=` (no new route). Built from Deezer top-100 plus studio albums, then EPs and singles (up to 32 releases, `NOT_STUDIO` and compilations out). Main-artist tracks only, ordered by popularity, deduped with `SongMatch.dedupe`. **Text only**: no previews, no images. Edge cache is a week, or 5 min when the build was degraded. Live: Taylor Swift 245, Arctic Monkeys 120, Little Simz 111, Stormzy 85.
- Matching (`SongMatch`, shared by server and client; `scripts/songmatch.selfcheck.mjs`):
  - Folding: NFD, punctuation, &/and, leading "the"/"a", Pt./No., and number words 0–10.
  - Aliases cover version tails, brackets and "A / B" halves.
  - An exact answer lands as it is typed. One that is a prefix of a longer unfound title waits for Enter or a 650 ms pause.
  - Typos are forgiven on Enter only, by edit distance against length (≤4: 0, 5–8: 1, ≥9: 2). The best match must be unique and the input at least 60% of its length. Duplicates never score and don't break the streak.
  - The input has autocorrect, autocomplete and password-manager fill off, so nothing gives answers away.
- Scoring:
  - 100 points per song, 150 for a song outside the artist's top 10, 250 outside the top 35.
  - Streak multiplier ×1.5 at 3 in a row, ×2 at 6, ×3 at 10.
  - Per-artist best: `crate_songrush_v1`, synced, merged per artist by max.
- Silent (haptics only). Closing the sheet mid-run banks the run; closing during the count-in does not.
- **Never put Song Rush behind Unlimited or any paid tier: it is Deezer data.**

## Music Crossword (`assets/crossword.js`, `crossword.css`, `crossword-puzzles.json`)
- Daily free-form interlocking grid (≤9×9, 9–12 answers) from a hand-written clue bank (`scripts/crossword/bank.mjs`, 359 clues covering artists, songs, albums, collaborations and culture).
- 120 seeded puzzles from `node scripts/crossword/build.mjs`. No. 1 is 2026-12-01; the list wraps after 120 days, so **extend the bank and rebuild before 2027-03-31**.
- Checks:
  - `scripts/crossword.selfcheck.mjs` (in `npm run check`): every white run is a clued entry, crossings agree, the grid is connected, no clue names an answer in its own grid, UK enumeration, no answer two days running.
  - `scripts/crossword/verify-facts.mjs`: checks song and album answers against the catalogue (171/171 found).
- Play: custom keys plus a physical keyboard. Tap the same cell to switch direction, arrows/Tab/Enter/Space to navigate, a clue bar with previous/next, and a clue list.
- Progress: fill and clock persist per day in `crate_crossword_live`. The clock runs only while the sheet is open and visible.
- Help: Check and Reveal word mark the solve as helped.
- Records: `crate_crossword_v1`, synced. Merge order per day: unaided beats helped beats late, then the faster time. Streak and best count unaided on-the-day solves only. A finished grid shows the time, streak, best and a share.
- **Unlimited seam:** a 14-day archive opens only when `window.Entitlements.has('unlimited')`. `Entitlements` is absent in `main`, so nothing shows and no subscription UI was revived. The puzzles are self-authored, so they are fine for a paid tier.

## Arcade board
- 13 games in 7 rows (`ui2-arcade.css?v=22sr`, `ui2-arcade.js?v=12sr`): war / tm cr / drop ew / cw sr / mm imx / blitz hl / tl year.
- **The Arcade now scrolls (intended).** Seven rows at one screen's height leave bubbles too short for their pictures (verified at 375x667). The board is now `max(--ax-h, 900px)` tall and the page scrolls just far enough to bring the last row clear of the nav.
  - On 375x667 the crossword/Song Rush row starts under the nav, and Millionaire/Imposter are a short scroll down.
  - `arcade-ratings.spec` now checks "none left under the nav" after scrolling to the end.
  - If the owner wants one still screen back, an option is to drop the pictures on short phones and use 7 equal rows. The short-bubble container rules already hide pictures under 70px.

## Not done (needs owner decision)
- **Boards/leaderboards and Wallet discs for both games:** this needs a `game_spec()`↔`Boards.GAMES` pair and a `wallet_award_game` cap migration. Not added, so both games are local and synced only.
