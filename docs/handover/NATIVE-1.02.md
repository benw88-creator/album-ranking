# Native / Notifications / Badges: 1.0.2 handover

Branch `s/native-1.02` (from Lab `main` 67b0e1e). Manifest: `docs/sessions/integration-1.02/native.md`.

## What exists now

| Area | Where | Notes |
|---|---|---|
| APNs transport | `api/_apns.js` (module), `api/push.js` | ES256 JWT + HTTP/2, per-device env (sandbox/production), `apns-collapse-id = n-<id>`, dead tokens deleted (410, BadDeviceToken, DeviceTokenNotForTopic). Reports Apple's status + apns-id; `sent` = accepted by a gateway, never "delivered". Route count still 11/12. |
| Preferences | `notify_prefs` (server categories + quiet hours), `vx_notify_v1` (device) | Categories: friends, challenges, scores, ratings, achievements (server); streak, sotd, weekly, spin, missions, foryou (local). Safety notices (report_update, content_removed, report_new) ignore switches and the cap. |
| Quiet hours | `api/push.js isQuiet` (device tz from `push_devices.tz`), `notify.js placeable` | Default 22:00–08:00. Server pushes inside quiet hours arrive **passive** (no sound, no wake). Local reminders are moved out of quiet hours or dropped. |
| Caps | `/api/push` | 12 pushes/hour per recipient (the rest stay in the in-app list). `score_beaten`: one per game per 20 h, three per 24 h, only to followers of the scorer, blocks respected. Local: one routine reminder per local day, none within 2 h of using the app. |
| New server notifications | `20261212180000_native_push.sql` | `score_beaten` (trigger on `game_bests`), `reach_paid` (trigger on `referral_redemptions`, redeemer not named), `badge` (Top Critic award). Definer-only; the client whitelist (`guard_client_notification`) is unchanged. |
| Client | `assets/notify.js` (`Notify`, keeps `window.Reminders` API) | Permission (one iOS prompt), token registration (`push_device_register` with `VinallNative.pushEnv`), tap routing (push → `/?notif=<id>` read under RLS → `Go.notif`; local → `extra.link` + owner uid), foreground pushes update the bell (no banner), sign-out forgets the token and cancels local reminders, takes over `Cal.notify.sync` at runtime (Calendar copy and times kept; no edit to cal.js). Contextual ask once per 30 days after a first follow. |
| Settings | `#set-reminders-group` → `#nfy-settings` | Native only. Inset grouped list: Allow, From people (5), Reminders (6), Quiet hours. Web keeps its own push switch. |
| Update prompt | `assets/appstore.js` | On-device iTunes lookup `bundleId=<installed bundle>&country=gb`; offers only a newer, released ≥24 h, OS-compatible version; Apple's `UIAlertController` ("Update Available" / "A new version of VINALL is available." / Update · Not Now); Update → `itms-apps://apps.apple.com/app/id<trackId>`; once per session; Not Now quiets that version for 3 days; offline = silent retry next foreground. Forced `min` gate (`app-version.json`) unchanged and wins. |
| Review request | `assets/appstore.js` | `VinallNative.review` → `AppStore.requestReview(in:)`. Moments: game finished / PB (`Boards.finish` result), 25/50/100/250 albums, 5 For You songs rated or saved, song saved, 7-day streak, achievement (`discs`/`mission` sfx), 4th active day. Eligible after 3 days installed + 3 active days + 10 albums; 120 days apart, 3/yr, once per version. Fired at the next tab change or 10 calm seconds: never with a `.modal.open` (all games, sheets, ask), `ak-lock`, onboarding, sign-in, audio playing, an error in the last 30 s, or on the Bid War page. |
| OG numbers | `20261212190000_badges_og_critic.sql`, `ensureMyBadges` (index.html) | Backfill (oldest first, through `og_assign`'s lock) + `og_ensure()` self-heal from the owner's own profile. Numbers never change or repeat (sql-check). |
| Top Critic | same migration, `computeBadges` | Stored, sticky, server-decided: ≥100 albums scored 1–100, on ≥14 server-recorded days, ≥12 distinct scores, stddev ≥ 6. Grandfathered: everyone with ≥50 scored albums at first application. `critic_check()` (owner's profile, ≥100 albums, once a day) + nightly `vinall_critic_award` cron. |
| Indicators | `assets/nudge.css`, claim handler (index.html) | Calendar pill rim breathes while today is blank (`.cal-hb.due`); Missions ring pulses only while `.ready`; claim removes `.ready` the moment the last claim succeeds. Off under reduced motion (system unless Motion = Full) and Motion = Reduced. |

## One Mac build (after merge)

```
app/scripts/phone.sh            # npm ci picks up @capacitor/push-notifications from the lockfile; cap sync; xcodebuild Debug
```
Native changes needing that one rebuild: `@capacitor/push-notifications@^8.1.3` (Package.swift), `aps-environment` entitlement, APNs token forwarding in `AppDelegate`, `VinallNative.alert/review/openStore/pushEnv`, `PushNotifications.presentationOptions: []`. **No `UIBackgroundModes`.** Android files were deliberately not synced (push on Android needs Firebase; `Notify` never registers off iOS).

## Owner / Apple setup (not doable from a session)

1. Apple Developer → Identifiers: enable **Push Notifications** on `xyz.wildcrate.vinall.lab` (and the production App ID before promotion). With automatic signing Xcode does this on first build if the account allows.
2. Keys → create an **APNs key** (.p8, "Apple Push Notifications service"). Note Key ID and Team ID.
3. Vercel (vinall-lab: Production **and** Preview; prod later): `APNS_KEY` (the .p8 text; `\n` escapes accepted), `APNS_KEY_ID`, `APNS_TEAM_ID`. Lab Production has no VAPID keys either, so web push on Lab is also off today.
4. Promotion to prod: migrations `20261212180000`, `20261212190000` after a dump + owner approval; the `push_fanout` URL is read from the live function, so prod keeps www.vinall.xyz.

## Lab database state (2026-12-12)

- Applied to Lab and recorded (`migration repair`): `20261212180000_native_push`, `20261212190000_badges_og_critic`. Backups of the replaced `push_fanout`, `delete_my_data` and every `profiles.badges`: `~/VINALL-db-backups/lab-20261212-native-1.02/before.json`. Rollback: `supabase/rollback/20261212180000_native_push_rollback.sql`.
- **Paused until this branch is on Lab main** (Lab main's client would print "Someone did something" for the new types):
  `alter table public.game_bests enable trigger notify_score_beaten_trg;`
  `select cron.alter_job((select jobid from cron.job where jobname='vinall_critic_award'), active := true);`
- Checks: `supabase db query --linked --project-ref obqwjntjlyuawmybkddm -f scripts/sql-checks/native-push.sql` (and `og-numbers.sql`).

## Production OG gap check (read-only, for the owner)

```sql
select (select count(*) from auth.users) users,
       (select count(*) from auth.users u where not exists (select 1 from og_numbers o where o.user_id = u.id)) users_without_number,
       (select count(*) from profiles p join og_numbers o on o.user_id = p.id where p.og_number is distinct from o.n) profile_out_of_step,
       (select count(*) from (select n from og_numbers group by n having count(*) > 1) d) duplicate_numbers,
       (select max(n) from og_numbers) highest;
```
Anything non-zero in the middle three is repaired by `20261212190000` (backfill, oldest first). Lab: 5 users, 0 gaps.

## Real-device verification (needs the APNs key)

1. Install with `app/scripts/phone.sh`. Settings › Notifications › Allow → one iOS prompt → `select env, bundle, tz from push_devices` shows `sandbox`, `xyz.wildcrate.vinall.lab`, your zone.
2. From a second account: follow, challenge (Cover Fire), like a review, beat a score on a board you both play (re-enable the trigger first). Each arrives once; title names the real account; the app in the foreground shows no banner, the bell updates.
3. Tap with the app **killed** (cold start), **backgrounded**, and after signing in as a **different account** (must open Home, nothing else).
4. Switch off Scores → beat again → nothing on the phone, the row is in the in-app list. Quiet hours 0–23 → a push arrives silently.
5. Local: set the clock or wait for 20:00 with a streak ≥2 unclaimed; claim before it fires → it never fires. Missions: finish one, don't claim → +3 h reminder; claim → cancelled.
6. Update: `localStorage.vx_upd_test = '{"bundle":"<store bundle id>","have":"1.0"}'` → alert on next foreground → Update opens the App Store page. Airplane mode → nothing.
7. Review: a Debug build always shows Apple's prompt when asked; reach a moment (e.g. a game PB), close the game, change tab.
8. Sign out → `push_devices` row gone, `getPending` local notifications empty.

`xcrun simctl push <udid> xyz.wildcrate.vinall.lab payload.apns` with `{"aps":{"alert":{"title":"t"}},"url":"/?notif=<id>"}` exercises tap routing in the Simulator without APNs keys.

## Verified vs not

- Verified: Swift compiles (Simulator, Debug); migrations + `native-push.sql` + `og-numbers.sql` on Lab; `_apns.selfcheck` (JWT, payload, fake gateway 200/410/400); `_push.selfcheck` (prefs off, cap, safety bypass, passive in device tz, dead-token delete, unreachable gateway; Apple's real sandbox answers 403 InvalidProviderToken to a throwaway key and the route reports it); WebKit `native-notify.spec` (scheduler, update decision, pulses + reduced motion, real Missions claim, notification text, stored Top Critic); traps, leak check, `npm run check`.
- **Not verified (needs the key / a device):** APNs delivery, the iOS permission prompt, token registration, cold/warm tap routing, foreground presentation, the native alert, StoreKit's prompt.
