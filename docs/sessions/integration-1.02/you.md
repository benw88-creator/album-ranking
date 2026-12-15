# 1.0.2 integration manifest: You page / Calendar / Statistics / App Icons

One file per session in this folder (`<session>.md`). Branch `s/you-1.02`, worktree `~/dev/vinall-wt/you-stats` (Mac), cut from Lab `main` 67b0e1e.

## Files owned (this session edits freely)
- `assets/cal/cal.js`, `assets/cal/cal.css`: month grid (square cells, wider), compact Song of the Day row, title glow + ∞, memory box (`Why “<song>”?`), You card rows, prompts hidden while the Calendar is open.
- `assets/you-dash.js`, `assets/ui2-you.css`: App Icon tile replaces Music Passport, About You tile with three figures, Achievements seal glyph.
- `assets/you.js` `renderAbout`/`paint` only.
- New: `assets/stats-core.js`, `assets/about-stats.js`, `assets/about-stats.css`, `scripts/stats.selfcheck.mjs`, `scripts/tests/about-stats.spec.mjs`, `docs/handover/STATS-1.02.md`.

## Cross-session touches (exact)
- `assets/appicon/appicon.js` (Shop/Cosmetics): `AppIcons.offered()` and `AppIcons.src(id)` exposed read-only; `refresh()` dispatches `vinall:appicon {id}`. No behaviour change.
- `assets/inf/inf.js` (Shop / paywall): `navMark()` deleted, so no ∞ on the You tab icon. `.inf-navmark` CSS in `inf.css` left inert. `infinity.spec:273` now asserts no mark.
- `assets/shell.js`: About You link rows include Music Passport under UI2; the UI2 override that sent Passport's Back to You is removed (Back → About).
- `assets/discover.js` `busy()`: no prompt while `html.cal-on`.
- `index.html`: Achievements header lost its trophy span; completed-artist medal `ICONS.trophy` → `ICONS.check`; `?v=` lines below; new tags for `stats-core.js`, `about-stats.js` (before `you.js`) and `about-stats.css` (after `you.css`).
- Calendar ∞ beside the title: `ICON.inf` in `--inf-gold` (#E3B86E), gated by `showPlus()`. The Shop session owns gold-∞ styling; change the colour there and here together.

## `?v=` bumps (`you1212a`; `you1212b` for `stats-core.js`, `about-stats.js`, `about-stats.css`, `you.js`, `you-dash.js`; never used elsewhere)
`cal/cal.css`, `cal/cal.js`, `ui2-you.css`, `you-dash.js`, `you.js`, `discover.js` (was `nolv1211`), `shell.js` (was `pol1211a`), `inf/inf.js`, `appicon/appicon.js` (was `aic1211d`), new `stats-core.js`, `about-stats.js`, `about-stats.css`. If another session also bumps `discover.js`, `shell.js`, `inf.js` or `appicon.js`, take a fresh value on merge.

## Known overlaps
- Native (`s/native-1.02`) edits `Cal.notify.sync` in `cal.js`; Arcade (`s/arcade-1.02`) edits the Memory Mosaic menu item. This branch does not touch `notify`, `menu()` or the mosaic screen: merge by hunk.

## Migrations
- None.

## Native build
- None. No plugin, Swift, entitlement or Info.plist change. Run `npm run sync` before the integrated Lab binary as usual.

## For integration
- Add `node stats.selfcheck.mjs` to `scripts/package.json` `check` (left out here to avoid a one-line conflict with five branches).
- Pre-existing failure, not this branch: `final-repairs.spec:143` "Your music is one fixed screen" (fails on `main`, recorded in BASELINE).

## Preview
- `dpl_3kZswNb2GuFandDgsWhXF78Yyc5o`, https://vinall-r70z41fa2-benwild-s-projects.vercel.app (Preview, Lab project, not aliased; supersedes `dpl_6XSXsFKqFFM2r4LuutRFTysuuBsx`). Vercel deployment protection: open signed in to Vercel, or `npx vercel curl <path> --deployment <url>`. Add `?ui=2` once (UI2 defaults on only for vinall-lab.vercel.app). 12/12 edited assets hash-equal to `d230230`; index.html differs only by Vercel's one injected preview-toolbar line.

Status: complete for this phase. Final whole-page You redesign waits for Ben's approval of statistics and tile contents (see `docs/handover/STATS-1.02.md`).
