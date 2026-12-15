# 1.0.2 integration manifest: Native / Notifications / Badges

One file per session in this folder (`<session>.md`). Branch `s/native-1.02`, worktree `~/dev/vinall-wt/native-1.02` (Mac), cut from Lab `main` 67b0e1e.

## Files owned (this session edits freely)
- New: `assets/notify.js` (permission, APNs registration, tap routing, local reminder scheduler, prefs), `assets/appstore.js` (update prompt + StoreKit review moments), `assets/nudge.css` (Calendar pill + Missions pulse).
- New: `api/_apns.js` (APNs HTTP/2 sender, module, not a route). `api/push.js` (APNs alongside web push; prefs, quiet hours). **No new route** (11 of 12 stays 11).
- New: `supabase/migrations/2026121218*_native_push*.sql`, `2026121219*_badges*.sql`.
- Native: `app/ios/App/App/AppDelegate.swift` (`VinallNative`: `alert`, `review`, `openStore`; APNs token forwarding), `App.entitlements` (`aps-environment`), `capacitor.config.json` (`PushNotifications.presentationOptions`), `app/package.json` (`@capacitor/push-notifications`).
- `index.html`: the REMINDERS script block (folded into `Notify`), the Settings reminders group, the PUSH block in the people/settings module, `computeBadges` (Top Critic), script tags for the new assets.

## Cross-session touches (exact)
- `assets/cal/cal.js` (You): **not edited**. `assets/notify.js` replaces `Cal.notify.sync` at runtime and uses `Cal.notify.plan()` / `Cal._t.load()` / `Cal._t.wk()` / `Cal.pickDay` / `Cal.open('week', …)`. Please keep those names. Calendar pill pulse comes from `assets/nudge.css` on your existing `.cal-hb.due`.
- `scripts/tests/calendar.spec.mjs` (You's test) line ~447: "day pill: quiet" now allows exactly one animation, `ndgRim` (the brief asks the pill to pulse while today is blank). **You session: please confirm.**
- `assets/ui2-polish.css`: **not edited** (the Missions pulse out-specifies its `animation: none`).
- `assets/social.js` (`?v=nfy1212a`): `Go.notif` cases `score_beaten` (Boards.open on that board), `reach_paid`/`badge` (profile).
- `index.html`: REMINDERS block removed (API kept by notify.js); Settings group `#set-reminders-group` → `#nfy-settings`; sign-out calls `Notify.forget()`; `Cloud.follow` → `Notify.suggest('follow')`; Missions claim handler drops `.ready` at once; `notifText` for 3 new types; `computeBadges` (stored Top Critic only) + `ensureMyBadges`; tags `notify.js?v=nfy1212b`, `appstore.js?v=aps1212b`, `nudge.css?v=ndg1212b`.
- `sw.js`: push handler honours `silent` (quiet hours on the web).
- `assets/boards.js` / `Sfx`: **not edited**; `appstore.js` wraps `Boards.finish` and `Sfx.play` at runtime to see game results and the `discs`/`mission` moments. Arcade/Shop: keep `Boards.finish` resolving with `{ score, pb, error }`.
- `delete_my_data()` redefined with `push_subscriptions`, `push_devices`, `notify_prefs` added. **Any later redefinition must carry those three.** Diffed against live Lab before applying: nothing dropped.
- `push_fanout()` also wakes `/api/push` for `push_devices`; URL kept per environment.
- `game_bests` AFTER trigger `notify_score_beaten_trg`; `referral_redemptions` AFTER trigger `notify_reach_paid_trg`.

## Migrations (Lab: applied + repaired 2026-12-12)
- `20261212180000_native_push.sql`, `20261212190000_badges_og_critic.sql` (cron `vinall_critic_award` 04:23 UTC). Rollback `supabase/rollback/20261212180000_native_push_rollback.sql`.
- **Paused on Lab until merged** (Lab main's client can't render the new types): trigger `notify_score_beaten_trg` disabled, cron `vinall_critic_award` inactive. Re-enable commands in `docs/handover/NATIVE-1.02.md`.

## Native build requirements (one rebuild)
- `@capacitor/push-notifications@^8.1.3` (app/package.json, lockfile, Package.swift), `aps-environment` entitlement, AppDelegate APNs forwarding, `VinallNative.alert/review/openStore/pushEnv`, `PushNotifications.presentationOptions: []`. No UIBackgroundModes. Android gradle not synced on purpose.
- Owner: Push capability on the App IDs; APNs .p8 key → Vercel `APNS_KEY`, `APNS_KEY_ID`, `APNS_TEAM_ID` (Production + Preview).
- `node api/_apns.selfcheck.mjs` and `node api/_push.selfcheck.mjs` are not in `npm run check` (shared line left alone): integrator, please add.

## For final QA (not this session's bugs)
- `~/dev/vinall-lab/supabase/.temp/linked-project.json` names production (see Hazard).
- Lab Production has no VAPID keys: web push on Lab has never been able to send.
- Badges/OG number render on profiles only; board rows, people lists and comments show none.

## Hazard for every session
- `~/dev/vinall-lab/supabase/.temp/linked-project.json` names the **production** ref `cqfxyebejpkyhswolrwi`, contrary to CLAUDE.md ("CLI linked to Lab only"). Always pass `--project-ref obqwjntjlyuawmybkddm`; never bare `--linked` from the main tree.

Status: complete on branch. Preview `dpl_CZoNfZS6NV5TenZAdy2dKTWxk5Bs` https://vinall-o7fx1yomk-benwild-s-projects.vercel.app (behind Vercel Authentication: `npx vercel curl --deployment`), files hash-verified at 990f6b9. Not merged, not on Lab main.
