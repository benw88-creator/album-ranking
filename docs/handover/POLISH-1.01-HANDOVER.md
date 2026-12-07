# 1.01 Final targeted UI polish: handover (Mac session vinall-lab-fd, 2026-12-06)

Branch `polish-1.01` (worktree `~/dev/vinall-wt/polish`), pushed to Lab `main` as 5f6999f, **deployed** dpl_siumQh1BaSex1un8uNNaWJCEY9jL (aliased vinall-lab.vercel.app), 7/7 changed files hash-equal.

## What changed
| Item | Where | Notes |
|---|---|---|
| Rate + button | `nav-glass.css` v2 (RATE: THE CENTREPIECE) | Black lacquer pressing, gold label with dead-wax ring, 1.5px score-scale rim (red/amber/green), microgrooves with two light bands on `::after`: a third of a turn on press, one settling revolution on arriving at Rate (finite), gold halo while on Rate. 52px kept; button box never rotated; no sound; reduced motion = still. |
| Missions | `index.html` toggle SVG + render fn; `ui2-polish.css` §22 | Pennant glyph (the old target matched the Home glyph) with the claimed share as a gold ring (`--dm-p`). Panel: header ring + status line, a tile per mission with its own progress line, gold "Claim n" only when ready, "Claimed" when done. All hooks kept (`data-dm-row/-claim`, `.dm-claimed`, `.dm-done`, `.ready`, `#dm-badge`, `Sfx.play('mission')`). |
| Settings cog | `shell.js` ICON.gear, `index.html` ICONS.gear | Sun (circle + rays) → 8-tooth cog, both copies. |
| Rate dashboard | `shell.js` `RateTab.renderU2`, `fitRate`, `RxAll`; `ui2-rate.css` v43 | UI2 only (classic unchanged). Title row with Albums/Songs switch (moved into `.pg-head`), 48px search, unreleased-song link as one line, Up next rail (See all → `#rx-all` sheet, Back closes), unrated shelf as one row (opens the full list), Recently rated as one grouped card fitted above the island at rest (phone only; never while results are open; may go to zero rows, "All N" stays). Footer hidden on Rate unless results are open (as Home/You). Search results compacted (64px rows, 30px Rate pill). |
| Name flair | `ui2-polish.css` §21 | `.yd-name` overflow (for the ellipsis) cropped Phosphor/Ember glow into a box; padded clip box with equal negative margins, `pointer-events:none`. `.yd-head`/`.yd-fav` geometry unchanged. |
| Passport | `passport.js` v4lab, `passport.css` v2 | Phone `.pp-stat b {34px}` beat Furthest find (trap 1). Flag on its own line, name 19/16/14.5px by length, 2–3 line clamp; quieter stat numerals and section heads. |
| Statistics | `ui2-polish.css` §24 | Its polish targeted `#view-profile` after it moved to About You; now quiet left-aligned tiles; Arcade table PLAYED header no longer overflows. |
| Safe area | `ui2-polish.css` §23 | Moments back circle safe+20 → safe+12; ui-sweep: every pushed page at 71 with inset 59. |

## Tests
- Chrome UI2: redesign, sfx, overflow, song-search, rate-preview, premium, labpolish, ios-audit, audit, console-sweep, arcade-ratings: 74 pass / 11 skip / 1 fail (rate-preview:16, passes alone and 3/3 repeated). Classic same set: 74 / 2 / 1 (arcade-ratings:61, 3/3 alone, also passes on zero-latency's tree). After rebasing onto Favourites + Zero Latency: rate-dash, song-search, sfx, redesign, overflow, favourites 33 / 4 / 0 (UI2). WebKit: song-search, sfx, redesign, overflow 22 / 4 / 0; rate-dash 3/3.
- New `scripts/tests/rate-dash.spec.mjs` (fit above the island, no page scroll, search re-render keeps rows, See all + Back).
- Changed: `song-search.spec` now asserts the switch on `#view-rate` (it moved to the title row).
- traps, lab-leakcheck, `npm run check` clean.
- Tool: `scripts/polish-shots.mjs` (seeded crate with sleeves, queue, Philippines artist, `--flair`, missions + iTunes mocks, `--webkit`, `--empty`).

## Device (iPhone 14 Pro, remote mode, lab-diag + devicectl screenshot)
Measured on 5f6999f: Rate dashboard with the owner's data fits (Up next, shelf row, 3 Recently rated rows above the island), new Rate button + halo, Missions pennant + ring on Home, cog on You, **Phosphor name glow clean (no box)**. Not done on the phone: press feel, Missions panel open, Passport Furthest find, See all sheet.

## Open / for the owner
- 320×568 (first-generation SE only) with queue + shelf + ratings overshoots by 20px; the card hides, its header and All N stay.
- The iTunes courtesy footer is hidden on Rate's dashboard (Home/You precedent); it shows with search results.
- The dead `#pedit-top3` rules in `ui2-polish.css` (Favourites removed that block) were left in place.
