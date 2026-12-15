# 1.0.2 integration manifest: Shop, cosmetics, Spin and themes

Branch `s/shop-1.02`, cut from Lab `main` `67b0e1e` (perf merged). Not merged into Lab `main`.
Nothing applied to any database. Production untouched.

## What changed

**Shop (`#view-rewards`) is one continuous page.** Order: header (back, "VINALL Shop"), Disc balance with the free-record chip, Daily Rewards and Mystery Box, Boosts, Spin, Themes, Tags, Flair, Frames, Banners.
- Sticky section nav (`#shp-nav`, `window.ShopNav`). A tap smooth-scrolls to the section (instant under reduced motion) and parks its heading just under the nav. Manual scroll selects the last section whose top has passed the nav line. The header bar and nav are sticky from the safe area (`--shp-top`, `--shp-bar-h: 56px`) and never cover a heading.
- Cards use two-column grids with large previews built from the real person: name, avatar or initial, and the real frame, flair, tag and banner styles. The only cosmetics shown are the ones in `shop_items` (the existing client maps); nothing is invented.
- **Tap movement removed:** store.css `:active` scale and `st-enter` re-entry animations are neutralised in the Shop. Equip now changes the card in place (`paintEquipped`) instead of redrawing the list, so the node, layout and `scrollY` stay put (tested).
- Duplicate actions: a `_busy` map per item, and the Equipped button is disabled. Not enough Discs: the button stays tappable and shows a toast "N Discs short" with a `bad` haptic, and makes no server call (tested). Sounds: only `discs` on a server-confirmed buy (unchanged). The spin is silent.
- `Wallet.persist()` now reports whether the server actually stored the change: the upsert's returned row is compared with what was asked. If `pin_profile_economy` silently pins an unowned cosmetic, the result is "That isn't yours yet." and the local state reverts. `equipTheme`/`equipBanner`/`equipCosmetic` revert on error.
- Banners stay as a section after Frames. The brief's list ends at Frames, but people own banners, so the section stays. **Owner decision:** hide the section or keep it.

**Spin: purchasing removed. One free spin every six hours.**
- The button reads "Free Spin" when one is ready, otherwise "Next free spin H:MM:SS". The countdown follows the **server clock** (`server_now` skew), so changing the device clock does nothing (tested with the device 3 days ahead: zero spin calls). It re-asks the server at zero and when the app returns to the foreground.
- `Wallet.spin()` sends a nonce (`crypto.randomUUID`). A dropped answer is retried up to 4 times with the **same** nonce, and the server replays the stored result instead of spinning again (tested). The reel lands on the server's prize (existing theatre). A result that arrived while the app was away is shown once ("Your last spin"), tracked by `crate_spin_seen_v1`.
- `window.SpinClock` exposes the status, and a `vinall:spin` event fires on each change.

**Themes (assets/themes2.css).** Titanium (`press`), Midnight (`bop`), Ember (`soul`), Amethyst (`velvet`) and Jade (`canopy`) each get their own ground, stepped surfaces in their hue, a hero accent and a distinct second accent, a two-light atmosphere (gradients only, at most .13 alpha, fixed to the viewport; Titanium gets a metallic sheen instead), themed UI2 cards/sheets/segmented controls/nav indicator/Shop nav, and an Arcade cabinet hue. Obsidian (`classic`) remains the pure-black reference. Its preview now restates `--surface`, and the in-session `data-theme=""` no longer picks up a four-colour wash (pre-existing bug: ios.css only matched `:not([data-theme])`). Untouched: score colours, the Disc currency gold (`--u2-gold`), artwork, game `--gh`, radii, fonts. `--text-dim` on `--surface-2` is at least 7.5:1 in every theme, and the accent on `--surface-2` at least 6.6:1.

## Arcade integration (`--ar-h`)
Each theme sets `--ar-th` (Titanium 196, Midnight 226, Ember 18, Amethyst 286, Jade 160). themes2.css then has
`html:is([data-theme="press"],…) .hm-ar { --ar-h: var(--ar-th); }` (specificity 0,3,1, which beats Arcade's `.hm-ar { --ar-h: 268 }`). Obsidian keeps Arcade's 268. **Seen:** in a throwaway merge with `origin/s/arcade-1.02` (clean, not pushed) the Home cabinet renders steel-cyan in Titanium, copper in Ember and cobalt in Midnight; Obsidian keeps 268. Titanium uses 196, not its silver, because Arcade fixes the saturation (60%), so a grey cabinet is not possible through `--ar-h` alone.

## Migration (DB): APPLIED to Lab only (2026-12-12, owner-approved)
`supabase/migrations/20261212210000_free_spin_six_hours.sql`, rollback `supabase/rollback/20261212210000_free_spin_six_hours_rollback.sql`.
- New `profiles` columns `spin_last_at timestamptz` and `spin_last jsonb`. Both are pinned by a redefined `pin_profile_economy` (copied from `20261211140000`, with the two columns added; null on insert, old on update). New `theme_look(text)` (immutable alias map, the SQL twin of `THEME_ALIAS`).
- `wallet_spin()` is dropped and `wallet_spin(p_nonce text default null)` replaces it. It is free and has a 6-hour cooldown on `now()` (raises `Next free spin at <ISO>`, hint `spin_cooldown`). A repeated nonce replays `spin_last`. Duplicates are alias-aware and pay 50% of the Shop price. When every tag is owned, the tag prize pays 50,000 Discs. Banners are out of the pool. Grants go to `authenticated` only.
- `spin_free_available()` uses the 6-hour rule. New `spin_status()` returns `{available, next_at, server_now, every_s: 21600, last}`. The client falls back to `spin_free_available` while `spin_status` is missing.
- New pool (weights add up to 1000): common 45%, rare 28%, epic 17%, legendary 8.5%, mythic 1.5%. **Value per spin is 10,633 for a new account and 7,546 with everything owned. Of that, 4,780 comes from Discs alone.** At 4 spins a day that is about 42.5k of value, of which about 19.1k is Discs. `scripts/spin-ev.selfcheck.mjs` (now part of `npm run check`) recomputes this from the migration and the client price maps. The migration's DO guard refuses a pool outside 8k–13k (new account) or 6k–13k (everything owned), a retired theme, a banner, a missing `shop_items` ref, or weights that do not add up to 1000.
- **The Draw is still not gambling only because Discs cannot be bought (CLAUDE.md §6).** With no purchase it is now a free reward, and the reasoning does not change.
- Delete: `delete_my_data()` needs no change (the new data lives in `profiles` columns).
- **Applied to Lab `obqwjntjlyuawmybkddm` ("VINALL lab") on 2026-12-12, with the owner's approval.** Production was not touched. Every CLI call named the project with an explicit `--remote=obqwjntjlyuawmybkddm`. The shop worktree has no link file, and the CLI echoed `project VINALL lab` on every call. Before anything ran, a read-only query confirmed the identity: 5 profiles, plus the sibling sessions' Lab-only history `20261212150000`, `180000` and `190000`. The live `pin_profile_economy` was diffed against this migration's copy: the only difference is the four spin-column lines.
- **Backup:** `pg_dump` needs Docker, which this PC lacks. Instead, a targeted JSON export covers everything the migration touches: all 5 `profiles` rows, the 14 old `spin_items` rows, and the old `wallet_spin()`, `spin_free_available()` and `pin_profile_economy()` definitions. It is at `C:\Users\Ben\VINALL-lab-db-backups\20261212-pre-free-spin.json` on the PC. The two 0-byte `*.sql` files beside it are failed dump attempts and can be deleted.
- **Dry run:** the migration body and a test block ran in one transaction that ends by raising an exception, so nothing committed. A read-only check afterwards confirmed Lab was unchanged.
- **Applied** with `supabase db query --remote=obqwjntjlyuawmybkddm --yes -f <migration>`, using the file's own `begin`/`commit`. The history was recorded with `supabase migration repair --status applied 20261212210000 --remote=obqwjntjlyuawmybkddm`. `db push` was not used, because the sibling migrations on Lab are not in this branch.
- **Verified live after applying.** The test block ran against the applied functions in an aborted transaction, and afterwards `spin_last_at` is null on every profile, so no test spin persisted.
  - The first spin returns `free: true`, `cost: 0` and `next_at = now() + 6 h`.
  - The same nonce replays the same prize, with the balance unchanged.
  - A new nonce, or no nonce, raises `Next free spin at …` with hint `spin_cooldown`.
  - `spin_status().available` and `spin_free_available()` are false straight after a spin.
  - Signed in as an `authenticated` user, `update profiles set spin_last_at = null` is pinned by the trigger, so the client cannot clear its own cooldown.
  - The returned balance minus the previous balance equals `gained` on every spin (0 mismatches).
  - Grants: `wallet_spin(text)` and `spin_status()` can be executed by `authenticated` and not by `anon`.
  - History ends `20261212210000`, `20261212190000`, `20261212180000`.
  - Pool: 13 items, weights total 1000 (common 450, rare 280, epic 170, legendary 85, mythic 15).
- **Payout sample in the dry run:** 2,000 spins on one well-stocked Lab account.
  - Tiers: common 45.3%, rare 27.5%, epic 16.7%, legendary 8.8%, mythic 1.75% (designed: 45 / 28 / 17 / 8.5 / 1.5).
  - 461 duplicates (168 themes, 218 frames, 75 flairs), each paying half the Shop price.
  - 18 new tags and 55 free album picks.
  - On average 7,430 Discs paid per spin, against a designed value of 7,546 once everything is owned.
- `scripts/sql-checks/smoke.sql` and `daily-caps.sql` cannot run on Lab. They look up the production support account, which Lab lacks, and stop at the first statement, changing nothing.
- **Lab `main` until this branch merges:** `vinall-lab.vercel.app` calls `rpc('wallet_spin')` with no arguments, which PostgREST resolves to the new `wallet_spin(p_nonce default null)`. Spins there are now free with the six-hour cooldown, but `main`'s button still shows the old cost, and a cooldown shows the raw "Next free spin at …" text. This branch's client handles both. The `PGRST202` guard in `Wallet.spin()` stays as a harmless fallback.
- **Rollback** (non-destructive: it leaves the two columns and `theme_look`): `supabase db query --remote=obqwjntjlyuawmybkddm --yes -f supabase/rollback/20261212210000_free_spin_six_hours_rollback.sql`, then `supabase migration repair --status reverted 20261212210000 --remote=obqwjntjlyuawmybkddm`.
- Not done: `wallet_buy` can still sell a retired theme key server-side if called directly (the client never offers one). This is harmless (the alias map paints the live equivalent) and is left for a later migration.

## `?v=` bumps (all `shp1212a`, unused on any branch)
`assets/shop.css`, `assets/themes2.css`.

## Cross-session touches (exact)
- `index.html`: the Shop markup (`#view-rewards`), the Wallet/Draw/rewards script regions, and two `<link>` `?v=`. Trial merges (`git merge-tree`): **Arcade clean, You clean, Native one conflict**. The `shop.css` link line clashes with Native's new `nudge.css` link directly below it. Keep both lines: `shop.css?v=shp1212a` and `nudge.css?v=ndg1212b`.
- `scripts/package.json`: `check` gains `&& node spin-ev.selfcheck.mjs`.

## Sibling migrations (checked)
Arcade `20261212150000_bid_war_guess`, Native `20261212180000_native_push` (redefines `delete_my_data()`) and `20261212190000_badges_og_critic`. None redefines `pin_profile_economy`, `wallet_spin`, `spin_free_available` or adds `profiles` columns, so the order does not matter for this migration. You has no migrations.

## Requests for other sessions
- **Native:** the spin reminder currently fires at the next UTC midnight via `spin_free_available`. After the migration, schedule it at `spin_status().next_at` (or `SpinClock.status().next_at`, or listen for `vinall:spin`), and change the copy so it does not say "today". The `openDraw` route still works; it now scrolls the Shop to Spin.
- **You:** you.md says the Shop session owns the gold ∞ styling (`--inf-gold` #E3B86E). It was not touched here (paywall/∞ is out of this brief).
- **Arcade:** none. `--ar-h` is consumed as described above.

## Tests
- `scripts/tests/shop-look.spec.mjs` (10 tests): one-scroll layout at 375/393/440 (order, previews, no overflow, every tab lands its heading under the nav, scroll tracking, last card clear of the tab bar); spin lands on the server prize and counts down from 5:59:xx; cooldown follows the server clock; a dropped answer is retried with the same nonce; a missed result is shown; buy/claim/equip (freeze, 2×, Daily claim, a double tap buys once, short of Discs makes no call, a theme equip keeps the node and scroll and writes `active_theme`, None flair writes null); reduced motion; all six themes switch, paint distinct tokens, persist and survive a reload.
- Edge (chrome project): shop-look 10/10. WebKit, with the related specs (shop-look, draw-land, appicon, auditfixes, final-repairs, labpolish, polish, prelaunch, pro, sfx): 61 passed, 22 skipped, 14 failed. **The same 14 fail on Lab `main` 67b0e1e** (13 sfx tests, because Windows WebKit cannot decode the audio, and `final-repairs:141` For You layout), so none comes from this branch. Every Shop, Draw, theme and economy test passes in WebKit. `node scripts/traps.mjs`, `node scripts/lab-leakcheck.mjs` and `npm run check`: pass.
- The odds panel keeps the wording `auditfixes #9` checks ("pays half its shop price back in Discs").

## Needs a real iPhone
Haptics on buy/equip/short; sticky header + nav under the Dynamic Island and on the SE (375×667); momentum scroll vs nav tracking; the spin landing and countdown after a background/foreground; theme atmosphere with `background-attachment: fixed` in WKWebView (iOS treats it as scroll, which is acceptable); Arcade cabinet hue once Arcade is merged.

## Risks
- The migration is live on Lab while Lab `main` still runs the old client: spins there are free, but its label shows the old cost until this branch merges (see Migration).
- Production has none of this. Promoting it needs this migration applied to prod (dump plus owner approval), the cherry-pick conversion, and a check that prod's `pin_profile_economy` matches `20261211140000` first (Arcade's level-column migrations are Lab-only).
- `persist()` now compares the returned row. A trigger that rewrites a field legitimately would show as an error. Today only the pin trigger rewrites these fields.
- The theme atmosphere is new on every page; it is subtle, but the owner should look at it on a real device.

## Preview (isolated, not the Lab alias)
`https://vinall-kwrudnpc8-benwild-s-projects.vercel.app`, deployment `dpl_GaYmaMjxkByhJyMgRa2zRwT7b2YW`, Vercel *Preview* environment (no `--prod`; `vinall-lab.vercel.app` untouched), built from `1ae7b0d`. Behind Vercel deployment protection (sign in to Vercel to open it). Hash check via `vercel curl ?x=1`: `assets/shop.css` and `assets/themes2.css` match `git rev-parse`. `index.html` matches byte for byte apart from Vercel's preview feedback `<script>` appended at the end. The rendered page was checked locally (Edge and WebKit), not on the protected URL. Spin on the preview now runs against the applied Lab migration.

## Mac build
`git fetch origin && git checkout s/shop-1.02 && git pull`, run `node scripts/lab-leakcheck.mjs`, then `./app/scripts/phone.sh --no-pull` (bundled). `phone.sh` refuses to pull anything but `main`, and `--remote` would load `main` from the Lab alias. Nothing under `app/` changed on this branch.
