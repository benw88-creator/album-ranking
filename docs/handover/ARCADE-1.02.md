# Arcade 1.0.2 (Lab): Music Millionaire and The Imposter

Branch `arcade-mm-imp-1.02`, cut from `main` `d740968`. Lab only; nothing applied to production.

## Music Millionaire (`assets/mm.js`, `mm.css`)
- 15 questions, ladder £1 → £1,000,000 (`LADDER` in `mm.js` ↔ `_mm_ladder()`; currency is one constant, `SYM`). Five bands of three rungs; each question has 45 s from when the server served it (+4 s network grace); late = wrong.
- After any right answer: **Play on** or **Hold to take** (0.9 s press-and-hold, so a stray tap never cashes out). One wrong answer: £0.
- **Server-decided.** `supabase/migrations/20261209180000_arcade_millionaire_imposter.sql`: `mm_questions` (RLS on, no policy, never sent to the client), `mm_days` (PK `(user_id, day)` = one attempt a day), `mm_status/mm_start/mm_answer/mm_next/mm_cashout`. The day is the **Europe/London date on the server clock**, never the device's. Every player gets the same 15 questions and the same option order that day. `mm_start` opens the `game_runs` row itself; the client `Boards.adopt`s it and `game_finish` scores it from `mm_days` (anything the browser sends is ignored; a forged £1,000,000 scored 0 in rehearsal).
- Winnings are virtual (leaderboard score in pounds). No Discs, XP, missions or achievements; nothing to buy. **No Unlimited perk by design**: one fair attempt each.
- Records: `crate_mm_v1` (SYNC_KEYS, merged field by field). Daily pill: `MMDaily.done()`.
- Bank source: `scripts/arcade/mm-bank.mjs` (149 questions). Edit it, then `node scripts/arcade/mm-build.mjs` regenerates the migration; re-apply on Lab (idempotent: it upserts questions by id and resets the Imposter streak cap to the bank size). The `game_score` branches themselves are inserted once; changing their logic needs a new migration. **Ids are positional: append only**; retire a row by setting band 0. Repeats: band 5 (26 questions) cycles after about 9 days, so grow the bank before any wider release.
- Caveat: the repo is public, so the bank is readable in the migration file. Score integrity does not depend on secrecy (the server judges), but a determined player could look answers up. A private seed (`supabase/lab/`-style, not committed) is the fix if that matters.

## The Imposter (`assets/imposter.js`, `imposter.css`, `imposter-data.js`)
- Four artists, albums or songs; three share a real connection. Ends at the first miss or timeout (18 s + 2 s per tier). After each answer, the connection plus a one-line fact for every name.
- Tier `min(4, 1 + i/4)`, multiplier `min(5, 1 + i/3)`, points `100 × tier × mult`. `SCORE()` ↔ `game_score('imposter')` (only `streak` is taken; floor 1.5 s a round; streak capped at the bank size, 104, since a run never repeats a puzzle).
- Bank: `scripts/arcade/imposter-bank.mjs` (104 puzzles) → `assets/imposter-data.js` via the same build. Text only. CSS/ids use the prefix `imx-` (`imp-` belongs to the import sheet).
- Unlimited seam (contract: `docs/handover/ENTITLEMENTS-1.02.md` on `archive/1.02-lab-main`): **Untimed practice** (no clock, unranked) shows only where `window.Entitlements` exists and `gated()` is true. `entitlements.js` is not loaded in `main`, so the seam is dormant and ranked runs are always free. The archived paywall stays archived.

## Content checks
Both banks passed an independent adversarial fact-check (2026-12-09). Five Imposter fixes were applied and one puzzle was dropped; there were no Millionaire findings. The build refuses duplicate or indistinct options, empty bands and malformed puzzles (`mm-build.mjs --check`).

## Rules kept (owner decisions to revisit)
- **Silent.** CLAUDE.md: games make no sound and no new SFX may be added. The brief asked for sound design; tension is carried by timing, type and haptics (`buzz`: press on lock-in, soft heartbeat while it holds, good/bad/big on reveal, ticks in the last seconds).
- **£ not $** (UK-first). One constant (`SYM`) to change.
- Name: "Music Millionaire" echoes a TV format. No format elements are copied (no lifelines, no lozenges, no "final answer"). Clear the name before any store release.

## Lab DB
Applied 2026-12-09 to `obqwjntjlyuawmybkddm` after a rolled-back rehearsal (start, resume, right, next, wrong = £0, second start refused, forged finish scored 0, Imposter 3 → 300 and 10 → 4,600, bank unreadable to `authenticated`, `delete_my_data` covers `mm_days`). Then `migration repair --status applied 20261209180000`. Rollback: `supabase/rollback/20261209180000_arcade_millionaire_imposter.sql` (rehearsed: `game_score` md5 back to `f9243fe2…`).

## Live end-to-end (Lab, 2026-12-09)
A throwaway Lab account played on vinall-lab.vercel.app (WebKit, 390×844): Millionaire start → right answer → hold to take → £1 banked, `game_runs` done / score 1, "#1 of 1 today", board row £1, reopen shows the end screen, a second `mm_start` returns `already_played`. Imposter: one right then a miss → 100 points on the board, `detail {streak:1}`. Then `/api/delete-account` → 200, and nothing was left (`mm_days`, `game_runs`, `game_bests`, `auth.users` all 0). No page errors. Note: **Lab email confirmation is ON** (CLAUDE.md §3 says off). The account was confirmed by SQL because the code did not arrive within 90 s.

## Tests
`scripts/tests/arcade-102.spec.mjs` (fake mm server in the page; `SHOTS=<dir> SHOTW= SHOTH=` writes screenshots). `removed-games` and `arcade-ratings` now expect 9 cards and the two new board keys.

## Device checks still to do
On a real iPhone (Lab app, `phone.sh --remote`): haptics feel (heartbeat, hold-to-take), the hold gesture under the Capacitor WebView (no text-selection callout), the safe-area top on the close button, the 45 s clock surviving backgrounding (the server keeps counting by design), and Back closing the game mid-question (the clock keeps running).

## Polish pass (2026-12-10)

`assets/arcade-skin.css` (loaded after every game stylesheet, scoped by modal id) gives each game its own material without touching logic, scoring, banks or limits:
- Millionaire: spotlight navy, a mono kicker, a red edge pulse in the last seconds, a gold top rung
- Imposter: plum noir with "FILE 0N" tiles and a FOUND/MISSED stamp on reveal
- Song Rush: a red heat rises from the bottom as the minute burns. `--sr-burn` is set in `tick()` and moved by transform only.
- Crossword: ivory cells, Newsreader serif letters and clues, pale gold word
- Time Machine: a rail with year ticks, mono figures, the card in hand as a lifted sleeve

Trap: never give `#timemachine .tm-card` a `position`. The drag ghost is a `.tm-card` clone that needs `position: fixed`, which is why the skin uses `:not(.tm-ghost-card)`.
