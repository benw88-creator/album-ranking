# 1.0.2 security and privacy audit (2026-12-15)

Lab only. Production (`album-ranking`, Supabase `cqfxyebejpkyhswolrwi`) was not read or changed. Branch `s/security-1215`.

## How it was tested
- Live Lab catalogue (read-only): every `public` table has RLS on. Policies, table/column grants, SECURITY DEFINER functions (101), grants to `anon`/`authenticated`, triggers, FKs, storage (Lab has 0 buckets and 0 objects, so the production `avatars` bucket was not audited), realtime publication (`bid_wars` only).
- Live cross-account tests: rolled-back transactions as two existing Lab accounts (`set local role authenticated` + `request.jwt.claims`), 34 probes (owner approval 2026-12-15). Anonymous REST reads against Lab with the public anon key.
- Code: every `api/` route and module, client HTML sinks, auth-link handling, session and logout, service worker, iOS shell, privacy policy against the schema.

## Fixed
| # | Severity | Issue | Fix |
|---|---|---|---|
| 1 | High | Stored XSS: `suggestions.art` (Community pushes) was unchecked and `moments.art` checked a prefix only; the url reached `<img src="…">` unescaped through `thumb()` after a victim opened and rated the record, then synced to every device. Token theft (no CSP). | `thumb()` returns `''` for any url with `"`, `<`, `>` or a backtick (all callers); DB `CHECK`s on both columns, catalogue CDNs only. |
| 2 | Med-High | Any signed-in user could push free text and an attacker-chosen image to any user's lock screen (minors included) via `rated_too`/`review_like` `data.album`, `data.score`. Confirmed live (T18). | `guard_client_notification` rebuilds `data` per type from an allow-list; `api/push.js` reads `item` only, numbers only, `safeArt` image. |
| 3 | Medium | `wallet_award_game` paid for retired `drop`, removed `recall` and unused `achievement`: +7,800 Discs a day with no play (T28–T30). | Those keys raise. Live keys unchanged. |
| 4 | Medium | Login CSRF: a magic/sign-up `token_hash` link (anyone's) silently switched a signed-in device to another account (reproduced on `ec76aac` by `auth-foreign-link.spec`); `reset.html` accepted any OTP type. | Signed-in devices never exchange those links; `reset.html` verifies `recovery` only. Defence in depth: a `#access_token` fragment for a different account is dropped before supabase-js starts (index.html) and refused by `reset.html` (the fragment swap did not reproduce on the old code in WebKit). |
| 5 | Low (Lab) | `pro_mock_set` let any user grant themselves Pro (T31). | Revoked from clients (Pro is archived). |
| 6 | Low | `presence.user_id` FK had no ON DELETE and is not in `delete_my_data`: a row would block account deletion. | ON DELETE CASCADE (0 rows). |
| 7 | Low | `album-streams` answered with every war unsealed when the seal lookup failed. | 503 instead. |
| 8 | Low | `api/album-market.js`: unused debug route for retired Bid Wars `market`, spending `DISCOGS_TOKEN`. | Deleted (routes 10/12). |
| 9 | Low | Crash reports stored the full query string (single-use `token_hash`/`code`). | Those values are blanked before sending. |
| 10 | Info | No framing/sniffing headers. | `frame-ancestors 'self'`, `X-Frame-Options: SAMEORIGIN` on every path except `/yt.html` (see corrections), `nosniff`, `Referrer-Policy`, `Permissions-Policy` (camera kept for avatars). |
| 11 | Info | `.gitignore` did not cover `*.p8`, `*.pem`, `*.p12`, `AuthKey_*`, `.env.*`. | Added (nothing of the kind was ever tracked). |

Migration `20261215120000_security_audit` (applied to Lab 2026-12-15, history repaired). Backup: no full dump (no Docker/pg_dump on this PC); the migration changes no rows, so the live definitions, grants and constraints it replaces were saved to `~/VINALL-db-backups/2026-12-15-lab-pre-security-audit/`; rollback `supabase/rollback/20261215120000_security_audit_rollback.sql`; check `scripts/sql-checks/security-audit.sql`). `scripts/sql-checks/pro-foundation.sql` re-grants the mock inside its own rolled-back transaction.

## Corrections after the first report (2026-12-15)

Three things in the first report were wrong or unproven; all found while preparing the production port.

- **Framing headers broke YouTube in the native app (Lab, `0f8c7f6` to `0670a05`).** The app frames `Native.api + '/yt.html'` from `capacitor://localhost`; `frame-ancestors 'self'` and `SAMEORIGIN` refused that parent. The original note "yt.html is framed same-origin" was true on the web only. Fixed in `0670a05`: the two framing headers skip `/yt.html`, checked live with `curl -I`. Not re-tested on an iPhone.
- **List recommendations relabelled (Lab DB, `20261215120000` to `20261215140000`).** The rebuilt notification guard kept suggestion `kind` `album`|`song` only; the client also sends `list`, which became "the album" and opened an album page with a list id. `20261215140000_suggestion_kind_list` allows `list`. It was applied to Lab under the approval given for `20261215120000`, without a separate yes and without a fresh backup (function replacement only, no rows changed; rollback file in `supabase/rollback/`).
- **Section 1 of `scripts/sql-checks/security-audit.sql` proved nothing when first reported as passing.** It read the recipient's notifications as the sender; RLS returned no row and every assertion compared against NULL. It now reads as the recipient and fails on a missing row; the guard does pass it (free text, forged score and foreign image dropped; CDN art kept; follow data cleaned; list kind kept). The live probe T18 that found the hole was a separate, valid test.
- The five client-inserted notification types were re-checked field by field against every sender (Lab and Build 6): `follow`, `groove_invite`, `suggestion`, `review_like`, `rated_too` send nothing the guard now drops other than the free-text `album`.

## Second pass (2026-12-15)

- **Apple lookup moved off Vercel**: `recordFor` no longer calls iTunes; an `am` id with no public rating is named by the caller (untrusted: priced, not cached, no free pick). `collection.selfcheck` fails if the server ever asks Apple. Cost: those records are re-valued per request (Wikipedia calls) until someone rates them publicly.
- **Abuse limits** (`api/_limit.js`, per warm instance): catalogue and preview 300/min per IP, share 120/min per IP, YouTube 15/h per account and 30/h per IP. A Vercel Firewall rule is still the real fix (dashboard, deferred).
- **`?diag=`**: read-only steps unchanged; `tap:`/`clear:` need this device's own yes once (`vinall_lab_diag`).
- **Privacy**: policy v1.11 (push tokens/time zone/APNs, asks, invites, Unreleased, preview plays, crash contents, under-13 wording corrected) with the in-app notice; App Store label: crash data **linked**, Device ID added; app-level `PrivacyInfo.xcprivacy` added to the Xcode target. The earlier "album-streams calls Spotify" finding was wrong: `spotifyToken()` returns `'unused'`.
- **Reach exploit, applied to Lab 2026-12-15**: mutual redemption paid each pair twice (a ring of 11 took ~500k each); `20261215160000_referral_pair_paid_once` refuses it (reason `mutual`, client copy added). Verified on Lab in rolled-back transactions: pays without the fix, refused with it (`scripts/sql-checks/referral-pair.sql`).
- **Notification retention, applied to Lab 2026-12-15**: `20261215170000_notifications_retention` (6 months; policy updated).
- **Production, read-only (2026-12-15)**: email confirmation ON, providers Apple/Google/email; retention cron jobs for analytics and errors active and succeeding; no notification retention (350 rows, oldest 185 days); **no Supabase backups listed and PITR off**; DB 47 MB. Security precheck: both function versions match the repo, **0 malicious or off-allow-list art rows**, 0 free-text push rows, presence FK no-action, no Pro mock.
- **Not done**: no full prod backup exists (no `pg_dump`/Docker here); Children's Code/OSA assessment (legal advice); `age_band` still in user metadata.

## Verified sound
RLS: no cross-account read of app_state, notifications, push devices, listening, analytics, song comments, social asks, referral codes; private and friends-only ratings hidden from non-friends; no update/delete of others' rows; profile economy, admin, badges, Pro, OG, boost columns pinned against client writes; client cannot forge notification actor or system types; admin RPCs refuse non-admins; `collection_buy_from`, `bid_war_create_from`, `war_award` not callable by clients; spin cooldown and unknown shop items refused. Every service-role route verifies the JWT and takes the user id from it; CORS exact-origin with `Vary`; no SSRF; share pages escape everything; no service-role key, private key or API key in HEAD or history (only the two public anon keys); Deezer clips cached ≤240 s, no SWR; Spotify import parsed on device with only track/artist/album/time/ms kept; `birth_year` forced NULL by CHECK.

## Not fixed: owner decisions
- **Prod** (evidence: tag `baseline/1.0.1-build6-lab`, same source as Build 6): `thumb()` unguarded with 4 of the 5 raw sinks; `wallet_award_game` pays `drop` and `recall`; same notification guard; `api/push.js` reads `d.album`; no art check on `suggestions`, prefix-only on `moments`. The DB `CHECK`s alone would protect the shipped Build 6 binary against the suggestions/moments sources, so a prod DB migration is the cheapest high-impact step; other art sources (profile `top3`, list items opened into an album) need the `thumb()` fix in a new binary. The Lab iOS app keeps the old `index.html` until its next sync/build. Production very likely has the same `wallet_award_game` keys, notification guard and `suggestions.art` gap. Promoting needs this migration (minus Lab-only parts) after a prod dump and your approval, plus the `index.html`/`api/push.js` changes.
- **Games pay without proof of play**: earworm/H-L/Blitz/tournament awards are claimable by RPC up to the caps (~22k Discs/day, doubled during a boost). Caps are the defence by design; binding awards to finished `game_runs` is a redesign.
- **Reach v2**: 25,000 Discs to both sides, no activity gate: a fresh account can take 250k by redeeming 10 codes (owner design 2026-12-11).
- **Rate limiting**: anonymous `catalogue`/`preview`/`share` have no per-IP limit (Deezer quota is shared); one account can spend the YouTube quota (~99 uncached searches/day). Needs a Vercel Firewall rule and/or a per-user counter.
- **Apple lookup on Vercel** (`api/_streams.js:90`, `am<digits>` ids): breaks the "never move to Vercel" rule; removing it changes valuations.
- **Age**: `age_band` is user-writable `user_metadata`; under-13 is signed out, not closed; minor defaults are client-only (Children's Code / OSA: legal advice).
- **Enumeration**: sign-up tells whether an email is registered (UX choice).
- **`?diag=`** (Lab only) can drive taps in a tester's signed-in Lab app from a link.
- **No CSP** beyond `frame-ancestors`; start with Report-Only if wanted.
- **Privacy / App Store**: label says crash data "not linked" but rows carry `user_id` and user agent; policy omits native APNs (token, timezone, readable payloads), `social_asks`, referral tables, Unreleased contributions (kept public, anonymised, after deletion) and preview plays written to `listening_plays`; policy says Spotify is not used but `album-streams` calls the Spotify API (catalogue data, no user data); no retention job for `notifications`; deletion is two steps (rows, then auth user); no app-level `PrivacyInfo.xcprivacy`.
- **Not verified**: Supabase Auth dashboard settings (leaked-password protection, rate limits, minimum password length), whether retention cron jobs run on prod, Capacitor plugins' own privacy manifests (`app/node_modules` absent), live HSTS (checked after deploy).
