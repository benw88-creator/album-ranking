# Time Machine + Chain Reaction (1.0.2, Lab)

**Chain Reaction is retired from the active Arcade (2026-12-10, `CHAIN_RETIRED`).** Its card sits inside `<template id="chain-retired">` in index.html and the `chain.css`/`chain.js` tags are commented out; files, `GAME_LABELS.chain`, stored keys and tests (skipped) are kept. To restore: unwrap the template, uncomment the two tags, put `cr` back in the `ui2-arcade.css` grid row and un-skip its tests. Arcade now has 12 games; Time Machine takes the full row.

Two Arcade games, client-only (no migration, no Boards entry, no Discs). Cards `#timemachine-card`, `#chain-card` in a "New" group; UI2 bubbles in the sixth grid row (`tm` / `cr`). `GAME_LABELS.timemachine|chain`, `notePlay()` on every finished run.

| File | What |
|---|---|
| `assets/arcade-kit.js/.css` | Shared: `window.ArcadeKit` (haptics via `buzz`, reduced motion, storage, seeded RNG, London day, full-screen sheet, data fetch, card wiring, **Unlimited seam**) |
| `assets/timemachine.js/.css`, `assets/tm-albums.json` | Time Machine |
| `assets/chain.js/.css`, `assets/chain-graph.json` | Chain Reaction |
| `scripts/arcade/build-timemachine.mjs` | Rebuilds the album dates (MusicBrainz, 1 req/s, ~5 min) |
| `scripts/arcade/build-chain-graph.mjs` | Rebuilds the graph (Deezer `/artist/{id}/top` contributors, ~3 min) |
| `scripts/arcade/arcade.selfcheck.mjs` | In `npm run check`: data shape, dates sorted, graph sane, 900 generated puzzles each verified against the graph |
| `scripts/tests/arcade-tm-cr.spec.mjs` | WebKit: open/close, right/wrong placement, tie rule, drag (incl. past open gaps), real link / refused link / finish, search folding |

**Data rules.** Time Machine dates are MusicBrainz release-group `first-release-date`. A row is kept only when MusicBrainz matches title + artist exactly AND its year equals the year the app already ships for that record (ALBUM_ROWS, never edited). All 173 years were also read by a person. MusicBrainz day/month are sometimes promo dates, so **only the year is shown or scored**. Exclusions live in `EXCLUDE` in the builder, each with its reason. Chain Reaction edges exist only when Deezer credits both artist **ids** on one track (remix/live/karaoke excluded). Every edge carries an evidence track. Display names are ours; Deezer's spelling is kept as a search alias.

**Game rules.**
- **Time Machine:** a placement is right when `left.year <= year <= right.year`, so same-year records are right on either side.
  - The deal targets a nearest-year gap of `round(14 * 0.86^(n-1))`.
  - Score per record: `(100 + 900/(window+3)) * (1 + 0.25*floor(placed/3))`.
- **Chain Reaction:** puzzles are endpoints from the 140 best-known artists at an exact BFS distance (Easy 2, Medium 3, Hard 4; the daily is 3).
  - Score: `1000 - 250*overPar - 100*misses - 200*hints - 50*undos`, floor 100 when solved.
  - The chain breaks at 3 misses or at par + 3 links.

**Storage.** `vinall_timemachine_v1` and `vinall_chain_v1` are local only (not in `SYNC_KEYS`). Dailies are keyed by the London date, and the first finished run counts.

**VINALL Unlimited.** `ArcadeKit.allow(feature)` is asked at `tm.endless`, `cr.practice` and `cr.hints`. `GATES_LIVE = false`, so everything is free. Going live means flipping that one constant; `allow()` then reads `Entitlements.has('unlimited')` (archive/1.02-entitlements). Before that:
- Deezer's non-commercial terms mean the web catalogue must move first.
- No artwork may appear on a paid surface.
- `allow()` is UI only: nothing protected may read it.

**Not done / open.**
- PBs don't sync across devices: add the two keys to `SYNC_KEYS` with a merge if wanted.
- No server leaderboard (would need `Boards.GAMES` ↔ `game_spec()` + a migration).
- Apple sleeves inside games still need the owner's sign-off before submission (CLAUDE.md §1).
- Not yet checked on a physical iPhone (haptics, drag feel, keyboard over the Chain search).
