# VINALL 1.0.2: release checklist

Started 2026-12-10. Operational list for promoting 1.0.2 work from Lab to production. Nothing here has been done in production. Production changes need the owner (CLAUDE.md §1).

## Database: production migrations

### `20261210180000_song_notes_private` (Community 1.0.2: private song notes)

What it does: `song_comments` becomes readable only by its author (plus admins, for moderation), and `song_comment_likes` only by the person who gave the like. No rows are changed, deleted or re-owned. Lab: applied and repaired 2026-12-10, verified by `scripts/sql-checks/song-notes-private.sql`.

Ship it in the same release as the client (`bde1456`: the private-notes copy says "Only you can see them"). Do not ship the client to production without it.

- [ ] **Backup first.** Take a full logical dump of production (`cqfxyebejpkyhswolrwi`) into `~/VINALL-db-backups/<date>-prod-pre-1.02/`: roles, schema and data (`supabase db dump` with `--role-only`, schema-only, and `--data-only`; Docker required). There is no PITR. Also save the current policies:
  `select tablename, policyname, cmd, qual, with_check from pg_policies where schemaname='public' and tablename in ('song_comments','song_comment_likes');`
  They must match `supabase/rollback/20261210180000_song_notes_private.sql`.
- [ ] **Owner approval**, recorded in `docs/BASELINE-1.0.2.md` §6.
- [ ] **Apply only this file**, never `supabase db push` (production has unapplied migrations listed in CLAUDE.md §1). Apply it with `supabase db query -f supabase/migrations/20261210180000_song_notes_private.sql` against production. Then run `supabase migration repair --status applied 20261210180000`.
- [ ] **Verify:** run `scripts/sql-checks/song-notes-private.sql` against production. Pass means `A_reads_own` 1, `note_survives_B_delete` 1, and every other value 0. Check that anonymous `GET /rest/v1/song_comments?select=id` returns `[]`. Check that the `song_comments` row count is the same before and after.
- [ ] **Rollback, if needed:** `supabase/rollback/20261210180000_song_notes_private.sql` restores the previous public read policies verbatim.

### Other Lab-only 1.0.2 migrations (each needs the same backup, approval, apply-one-file, repair and verify steps)

- [ ] `20261209180000_arcade_millionaire_imposter` (rollback in `supabase/rollback/`)
- [ ] `20261210120000_social_asks` (adds a table to `delete_my_data()`; rollback in `supabase/rollback/`)

## Client: Community 1.0.2

- [ ] `window.VX_QUIET` (in `index.html` `<head>`) is the switch that hides crowd counts. Decide whether production ships with it `true`. Setting it `false` restores every count; no data is affected.
- [ ] Promote by cherry-pick onto a branch cut from prod `main` (CLAUDE.md §1), with prod addresses, keys and scheme. `node scripts/lab-leakcheck.mjs` must pass.

## Release plan with security (2026-12-15; 1.0.2 is the release, no separate 1.0.1 update)

The security fixes are in Lab `main` and ship inside 1.0.2. The 1.0.1 patch branch
(`sec/security-1.0.1-review`, local in `~/dev/vinall-wt/prod-sec`) is superseded: keep it only as a fallback.

**Production is missing these migrations** (prod `schema_migrations` read 2026-12-15 vs Lab files), in order:
`20261023180000_ratings_rls_consolidate`*, `20261116120000_pro_foundation` (**never apply**: Pro is
archived; `migration repair --status applied` only), `20261204130000_discovery_events`*,
`20261209180000_arcade_millionaire_imposter`, `20261210120000_social_asks`, `20261210180000_song_notes_private`,
`20261211120000_referral_codes_v2`, `20261211130000_remove_levels`, `20261211140000_drop_level_columns`,
`20261212150000_bid_war_guess`, `20261212180000_native_push`, `20261212190000_badges_og_critic`,
`20261212210000_free_spin_six_hours`, `20261212220000_comp_claim_artist_group`, `20261212230000_unreleased_albums`,
`20261212240000_comp_claim_skip_unreleased`, `20261212250000_unreleased_singles`,
`20261213120000_arcade_friend_challenges`, `20261213180000_hl_searches_unlimited`,
`20261215120000_security_audit`, `20261215140000_suggestion_kind_list`, `20261215160000_referral_pair_paid_once`,
`20261215170000_notifications_retention`, `20261215190000_cosmetic_choice_rewards` (needs `theme_look` from free_spin_six_hours and runs after remove_levels; rollback keeps `cosmetic_picks` + `cosmetic_choice_*`); optional `supabase/pending/20261215180000_age_band_safeguards` (owner yes).
\* older Lab-only files never promoted: decide each before the run (needed by 1.0.2 code or not).
Use the **Lab** `20261215120000_security_audit` (Drop retired, levels removed), not the 1.0.1 variant.
`drop_level_columns` is destructive: only after the verified backup.

**Order on release day**
1. Verified full backup: **done 2026-12-15** `~/VINALL-db-backups/2026-12-15-prod-pre-1.02/` (`prod.dump` 4.98 MB, pg_dump 17.12 of PG 17.6, 1,604 TOC entries; 11 key tables row-count-match prod; `avatars/` 14 files, 4,326,819 bytes, sizes match `storage.objects`). Take a fresh one if any production write happens before the run.
2. Dry run: all files above in one transaction ending `ROLLBACK` on production (owner yes; changes nothing).
   Fix anything that fails, then repeat until clean.
3. Apply one file at a time in order, `migration repair` each; then `scripts/sql-checks/*.sql` that exist for them
   (`security-audit`, `referral-pair`, `song-notes-private`, `comp-claims`, `age-band` if applied).
4. Client: branch from prod `main`, bring Lab `main`'s tree, re-apply prod-only diffs (CLAUDE.md §1: addresses,
   anon key, scheme, AASA, Android, `pro.js surface()` off), remove Lab-only files (`app/lab/`, `lab-diag.js` and its
   loader, Lab icon/name), `node scripts/lab-leakcheck.mjs`, traps, `npm run check`, WebKit suite on prod addresses.
5. Web: owner-approved push/merge, deploy vinall.xyz; `curl -I /` (5 headers) and `/yt.html` (no framing); hash-check.
6. Mac: build from merged prod `main`, `npm run sync`, Copy Bundle Resources has `PrivacyInfo.xcprivacy`, Xcode privacy
   report, device checks (shared link while signed in, YouTube, push, avatar), upload.
7. App Store Connect, App Privacy: **Crash Data → linked: Yes**; **add Device ID → linked, App Functionality** (push
   token); everything else unchanged. Policy URL unchanged (v1.11). Submit after the Apple-artwork-in-games sign-off.

## From the real-device fixes session (2026-12-15, Lab `6e0fbc9`, `dpl_D5FQj2VYy4DeCXfJ8diMJHmnsCAV`)

Include `425b1e4`, `c3f7eb1`, `a26b44f` (no DB changes; assets `?v=rdx1215a`; leakcheck clean). Not yet verified on an iPhone.

**Deep links (prod config the promotion must carry):**
- [ ] AASA `appIDs` = `9BS9SUW9B3.xyz.wildcrate.vinall` (not `.lab`), Lab component list kept.
- [ ] AASA version skew (**decision**): claiming `/i/* /a/* /u/* /r/* /s/*` while 1.0.1 is installed sends those links into an app that can't route them. Ship with an `app-version.json` `min` raise to the 1.0.2 build, or accept it knowingly (Apple caches AASA).
- [ ] Keep `applinks:www.vinall.xyz` (apex 308 breaks AASA). Prod `api/share.js` `SITE` → `https://www.vinall.xyz`; every generated link on www.
- [ ] Convert to prod: `Native.api/site/host`, reset `redirectTo` (`index.html` ~17743), `ART_OK` avatar host, scheme `xyz.wildcrate.vinall.lab:` (~8829) → `xyz.wildcrate.vinall:`.
- [ ] `/i/` and `/s/` routes (`vercel.json`, `share.js`) come over with 1.0.2.
- [ ] `app-version.json` `ios` = App Store URL (invite pages); optional Smart Banner needs the numeric App Store id.
- [ ] Supabase prod dashboard (owner): Site URL + redirect allow-list on `https://www.vinall.xyz`; confirm/reset templates send `token_hash` links to www.
- [ ] Device tests: cold start from an `/a/` link in Notes (relies on `SceneDelegate` forwarding), warm open, `/i/CODE` on fresh install through sign-up, `/s/` link, push tap to a challenge, reset-password email link.
- Known, not fixed: a notification tapped while signed out lands on Home (`notify.js:178`); dead `?groove=` builder and AASA `groove` component (unreachable).

**Retired album rewards: replaced by `20261215190000_cosmetic_choice_rewards` (owner 2026-12-15):** day 7 every week = one Shop cosmetic of the user's choice (30,000 Discs if all owned), Mystery Box removed, Spin album prizes = 20,000 / 75,000 Discs at the same weights. Was: `wallet_daily_login` (`20261014170000_login_ladder_v3`) grants `album_picks`: week-one day 7 (pick + virji tag), Mystery Box `650–799` (15%, 1 pick) and `980–999` (2%, 3 picks). Client copy: `LadderReward.rewardFor()` day 7 cycle 0 and the Shop daily-rewards card. Also Spin pool "1 album, free" (2.5%) and "3 albums, free" (0.3%) (`spin_items`, mirrored in `scripts/spin-ev.selfcheck.mjs`). Replacement = new idempotent migration + rollback, Lab first, then into the prod run list.

## Artwork reliability (2026-12-15, Lab `651f028`, `dpl_GcdqEzqt8zgYep2hnTmf2yX6JqGo`, rollback `dpl_D5FQj2VYy4DeCXfJ8diMJHmnsCAV`)

- Promote code commits `186f720`, `9eda6d4`, `6243775` (docs `5aa8691`, `651f028` Lab-only). Changes `assets/apple.js?v=ap1215az` + its `index.html` reference, `scripts/perf/artwork-screens.mjs`. No prod-specific diffs in `apple.js`: cherry-picks as-is, usual `index.html` conversions only.
- What it does: 100 barcodes per Apple lookup (game/tap batches stay 40), found sleeves kept past their cache date, background name searches keep going. Live, 587 albums, after 60 s: crate sleeves 14–47% → 89%, other profiles 7% → 88%.
- [ ] Mac/TestFlight build bundles this `apple.js` (`npm run sync` before building). Lab iPhone keeps the old copy until `app/scripts/phone.sh` is re-run.
- Handover: `docs/handover/PERF-1.02.md` "Artwork reliability", BASELINE §6.

## Device fixes 2 (2026-12-15, Lab `16f9810`, `dpl_Ee3AMw5EyNvMj7cDFA9k6yKETWd7`, rollback `dpl_8L5iDB6VcFjRy4n73nefuxt7DubH`)

- [ ] Promote code commit `16f9810` (CSS + `index.html` `?v=` only): `assets/ios.css`, `assets/ui2-nav.css`, `assets/shop.css`, `assets/ui2-arcade.css`, `assets/ui2-you.css`, all `?v=dvf1215q`. No prod-specific diffs in these files: cherry-picks as-is, usual `index.html` conversions only. No migration.
- What it fixes: stationary tab bar (no root rubber band, no transform transition), seamless Shop header, stable cosmetics cards across buy/owned/equipped, larger VINALL wordmark, no Arcade press zoom, inert empty Friends card, About links without the outer box.
- Open, not fixed: sound effects silent on a real iPhone (BASELINE §6, 2026-12-15 entry).
