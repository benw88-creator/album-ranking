# VINALL Replay 1.0.2 — handover

Lab only. Flagship overhaul 2026-12-10 on branch `replay-flagship-1.02`. Nothing touches production, release branches or the database (no migrations).

**There is one Replay.** The Replay tab draws `RxReplay.home` inside `#rp-home` (from `Replay.renderHome`, once the streak gate is open; the locked page is unchanged). `Replay.open()` hands every period to `RxReplay.open`. The old injected "New · 1.0.2 preview" card is gone. Every rule in `rx.css` is scoped under `#rx`, `.rxh` or `.rxw`, because the old unscoped `.rx-rec`/`.rx-row` rules broke the Rate tab.

## See it
- **Standalone demo, no sign-in:** `https://vinall-lab.vercel.app/replay.html`. Deep links: `?page=<id>` and `?world=city|wild|summit|lounge|outlands`. Add `?rxdev=1` once to show the **Dev** panel, which jumps to any page, switches world, forces reduced motion, toggles demo/live data and clears guesses. `?rxdev=0` turns it off.
- **In the app:** the Replay tab shows the Replay hero (year, Play, earlier years, import and demo rows). `/?replay=demo|live&page=<id>` opens it once the sign-in gate and onboarding have gone.
- Page ids: `intro minutes genres critic albums songs verdict universe eras world dna know golden summary`.

## Files
| File | Role |
|---|---|
| `assets/rx/rx-data.js` | `RxData`: demo source, live source, and one pure `compute(src)` |
| `assets/rx/rx-world.js` | `RxWorld`: a per-world WebGL program. It does depth-searched parallax (occlusion, not warping) from a baked depth map, runs a 32 s closed camera path, uses masked in-scene effects, and has a still fallback with the same crop. It also exposes `WORLDS[].fx/safe/accent` |
| `assets/rx/worlds/*-map.png` | Baked depth plus five effect masks per world (`scripts/rx-worlds/bake.mjs`; after a re-bake bump `MAPV` in `rx-world.js`) |
| `worlds.html`, `scripts/rx-worlds/` | Lab dev preview and tooling (fps readout, frozen-time shots, loop diff). Never promote |
| `scripts/rx-data.selfcheck.mjs` | Data invariants and fixtures (ranking, keys, paging, discovery, community, sparse) |
| `scripts/rx-shots.mjs` | WebKit capture of every stage with emulated safe area plus an overflow detector |
| `assets/rx/rx.js` | `RxReplay`: engine, 14 pages, 1080×1920 export, dev panel, entry points |
| `assets/rx/rx.css` | Art direction |
| `assets/rx/worlds/*.jpg` | The owner's five paintings, 941×1672 JPEG q74, 230–440 KB each |
| `replay.html` | Standalone preview |
| `scripts/tests/rx-replay.spec.mjs` | Full walk at 390×844 and 375×667, every world, reduced motion, app entry (`SHOTS=<dir>` saves screenshots) |
| `assets/favourites.js` | Gained `Fav.addTo(k, item)` (`?v=3rx`) |

## Data seam (one model: `RxData.compute`)
- **Songs** are keyed by the importer's own `k` (`norm(artist)|norm(track)`), so remaster and feat spellings are one song. They are ranked by plays, then minutes. **Albums** are ranked by minutes. The guess answers, countdowns, summary heads and the export all read the same ranked lists (the selfcheck enforces this).
- **Live rows** are paged with a unique order `(day, k)`, at 1,000 a page, against an exact count, up to 250k rows. A truncated read is flagged in the copy and never passed off as complete. Fixes "Safeword 209 ranked above 219": an unstable order duplicated and dropped rows across pages.
- **Discovery ("new to you")** is claimed only when the `replay_listening` RPC shows history starting at least 90 days before the period. Otherwise the page shows top-five share instead (fixes "1,773 of 1,773 new").
- **The Critic's community average** is shown only from a real aggregate with n ≥ 30 (`src.community`). None exists yet, so the comparison is omitted. The constant 74 is gone.
- **Genres** are weighted by minutes where catalogue coverage is at least 12%; below that they come from ratings, and the page says which. Shares under 4%, or outside the top five, fold into "And N more".
- **DNA axes** that can't be measured are null and drawn as "—". They are never filled with a default.
- **Live** falls back to the demo only with no listening and fewer than 5 ratings, and says so. The demo is badged on every page and watermarked on the export.

## Local-only state (never in `SYNC_KEYS`)
- `rx_golden_v1`: the Golden Record "Add to Your Crate". It is not a Collection item; making it one needs a server function and a migration.
- `rx_demo_alltime_v1`: demo "+ All-time" picks.
- Live "+ All-time" writes the real profile `top_songs_all` through `Fav.addTo`, which uses the same save path and cap of 10 as Favourites.

## Rights
- No Apple or Deezer artwork anywhere: sleeves are VINALL-drawn and typographic.
- The export uses only the owner's world painting, so the canvas is never tainted.
- Demo is marked on every page, on the Golden Record label and diagonally on the export.
- No sound. Haptics only through `buzz()`.

## Open before release
- Real-iPhone pass: WebGL fps per world (`worlds.html` readout or `?rxdev=1`), thermal over the 32 s loop, safe areas with the Dynamic Island, Web Share of the PNG in WKWebView, haptics, and deviceorientation (iOS permission; touch parallax only for now).
- A real-account check of live numbers against `listening_days`. The Lab DB was not queryable from this machine, so it was verified with fixtures only.
- A server aggregate for the community average (the comparison is hidden until then).
- Golden Record is local only (`rx_golden_v1`); making it a Collection item needs a migration.
- Monthly editions: `compute` is period-agnostic, but there is no monthly UI yet.
