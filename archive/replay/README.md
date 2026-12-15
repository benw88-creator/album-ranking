# VINALL Replay (archived 2026-12-11)

Replay is **off for this release** (owner decision 2026-12-11). This folder keeps its code exactly as it
was on Lab `main` at `49fb2ce`, so it can be picked up again later. Nothing here is served:
`archive/` is in `.vercelignore`, is not in `app/scripts/sync-web.mjs` (so not in the native bundle),
and `/replay.html` redirects to `/` (`vercel.json`).

## What moved here
- `assets/replay.js`, `assets/replay.css` (weekly/monthly/yearly recaps, `#view-replay`, Home card, story modal)
- `assets/rx/*` (Replay 1.0.2 worlds: `rx.js`, `rx-data.js`, `rx-world.js`, `rx.css`, `worlds/`)
- `replay.html` (standalone demo)
- `scripts/rx-data.selfcheck.mjs`, `scripts/rx-shots.mjs`, `scripts/rx-worlds/`, `scripts/tests/replay.spec.mjs`, `scripts/tests/rx-replay.spec.mjs`
  (paths inside these still point at the old locations)

## What stayed in the app, on purpose
- `assets/replay-core.js` + `scripts/replay.selfcheck.mjs`: dedupe/UTC/per-day arithmetic the Spotify listening import uses.
- All user data: `crate_replay_v1` (still in `SYNC_KEYS` and merged), `listening_days` (the import still writes it),
  `profiles.replay_unlocked`, `window.ReplayGate`, the `vinall:replay-gate` event. Nothing is deleted.
- The login ladder still grants `replay_unlocked` on week one's day five (`v_ladder`, server). The client now shows that
  day as "Day 5 · Two to go" and promises nothing; giving the day a real prize is an owner decision (mirrored pair
  `LADDER`↔`v_ladder`, needs a migration).

## Removed entry points (restore these to bring it back)
`index.html`: the `replay.css`/`rx.css` links, `replay.js` + `rx/*` scripts, `#rp-home-card`, `#view-replay`, `#rp-story`,
the `views.replay` entry and the two `setMode` hooks (`Replay.renderHome`, `Replay.renderHomeCard`); old links
`#replay` / `?replay=` are stripped at boot (REMOVED GAMES block). Account menu copy, import progress copy, day-5 ladder copy.
`assets/shell.js`: `NAV_GROUP.replay`, `PUSHED.replay`, the Profile list row and the ... menu row.
`assets/you-dash.js`: the Replay tile. `assets/inf/inf.js`: the "VINALL Replay" row of the ∞ table.
Tests: `final-repairs.spec` now asserts Replay is unreachable; `infinity.spec` table has seven rows.
Not changed: `privacy.html` still describes the per-day listening data "for Replay" (accurate about what is stored; owner to reword).
