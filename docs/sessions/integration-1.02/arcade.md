# 1.0.2 integration manifest: Arcade + feature removal

One file per session in this folder (`<session>.md`), so five sessions never edit the same manifest.
Branch `s/arcade-1.02`, worktree `C:\Dev\vinall-wt\arcade` (Windows), cut from Lab `main` 67b0e1e. Status: **done, pushed, not merged.**
Preview (Vercel login required): https://vinall-a6y486z0m-benwild-s-projects.vercel.app (`dpl_4Mo68tW38WcSwB3MnP85wHAktTDB`, commit 54e1c27; served assets hash-match HEAD). Lab main and vinall-lab.vercel.app untouched.

## What changed
- **Removed from the active app** (data, tables, synced keys and shared pools kept; `*_RETIRED` markers): Daily Drop (`DROP_RETIRED`; card + modal in inert `<template>`s, `VinalPool` still exported), Grooves (`GROOVES_RETIRED`; `grooves` view → People, `?groove=` → Home, `groove_invite` hidden from the in-app list), Memory Mosaic (`MOSAIC_RETIRED`; Calendar menu item and year view gone, `?cal=mosaic` opens the Calendar), Bid Wars Score mode (Discogs `market` deals refused by `api/bid-war-create.js`).
- **Bid Wars = guessing game.** Five records; each player guesses English Wikipedia page views by people (Wikimedia `all-access/user`: bots and crawlers excluded) for the last 12 complete months, the same window for all five; closest guess takes the record, most records wins. Rewards unchanged (`war_award` caps). New `assets/bidwar-guess.{js,css}`, `api/_streams.js readersYear()`.
- **Home Arcade tile** rebuilt as the reference cabinet (pixel V-record on a CRT, deck, "N to play" pill). `NavBadges.arcade()` counts today's unplayed dailies (Earworm, Daily Mix `mm-card`, Crossword `cw-card`) + Bid Wars turns, exported as `window.ArcadeToday` for the tile.
- Arcade grid: Earworm takes the full row the Drop shared.

## Migration (DB)
- `supabase/migrations/20261212150000_bid_war_guess.sql`: `bid_wars.mode` allows `'guess'`; `bid_war_create_from` accepts it; `bid_war_submit` scores guess wars by closest guess (exact tie = drawn record), requires a guess for every record, no chip-sum check; `streams`/`market` unchanged. Idempotent; rollback `supabase/rollback/20261212150000_bid_war_guess_rollback.sql`.
- **Lab: applied 2026-12-12 and repaired as applied** (tested first inside a rolled-back transaction). **Prod: not applied.** It must reach a DB before the client that sends `mode:'guess'`, or new wars fail.

## `?v=` bumps (all `arc1212`, unused on any branch)
`ui2.css`, `ui2-arcade.css`, `bidwar-guess.css` (new), `cal/cal.js`, `boards.js`, `bidwar-guess.js` (new, now `arc1212b`), `shell.js`, `ui2.js`, `ui2-arcade.js`, `inf/inf.js`. On a merge conflict with another session's bump of the same file, take a fresh value, never either side's.

## Cross-session touches (exact)
- `assets/cal/cal.js` (You/Calendar): Mosaic menu push (≈417), `year` action (≈582), `?cal=mosaic` branch and comment (≈1270–1280).
- `assets/shell.js` (Native/Badges): `NavBadges.arcade()` (≈943–980) + `window.ArcadeToday`; `grooves` removed from `PUSHED` (≈85); U2 menu row "People" (≈301); `peopleChrome()` deleted (≈376, call ≈1070).
- `assets/inf/inf.js` (subscription copy only): "Memory Mosaic" dropped from `OPENED` (194) and the Profile ∞ card headline (475). No entitlement logic touched.
- Specs owned by others, updated to the removals: `calendar`, `features`, `games`, `infinity`, `ios-audit`, `labpolish`, `overflow`, `polish2`, `premium`, `rights`, `removed-games` (+ 1.0.2 block); new `bidwar-guess.spec.mjs`.

## Requests for other sessions
- Notifications: `api/push.js:59` `bid_war_turn` still says "has bid" (in-app copy now "has played"); `:49` `groove_invite` can no longer be created and can go.
- Shop/themes: the cabinet tile is hue-driven by `--ar-h` (default 268) on `.hm-ar`; a theme recolours it by setting that one variable.
- Performance: Bid Wars prefetch (round data + sleeves for up to 3 pending wars) is `WarGuess.prefetch`; `readersYear` costs one or two Wikimedia calls per candidate (batches of 6, pool of 24, 25 s budget before it answers "could not find five").
- Owner/legal: `privacy.html` still mentions Discogs / Score mode.

## Native
No native code, plugins or permissions changed. `npm run sync` before the next Lab binary picks it up.

## Bugs for final QA (not caused here)
- `api/_streams.js readersOf()` includes the current partial month (13 items), which skews VINALL Value / record pricing. `readersYear()` does not.
- `calendar.spec.mjs` "reference layout … Song of the Day plays" fails on `main` too (Edge: `is-playing` never set).
- `arcade-tm-cr.spec.mjs:110` "Time Machine: dragging down past open gaps" fails on `main` too (Edge).
- Legacy `streams`/`market` wars in flight keep the chip UI until settled (Lab had 0 wars at migration time).
