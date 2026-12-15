# Social & connected navigation (1.0.2, Lab)

Branch `social-1.02`. Client: `assets/social.js` + `assets/social.css` (`?v=sx1`). DB: `supabase/migrations/20261210120000_social_asks.sql` (**Lab only**, rollback in `supabase/rollback/`). Share: `api/share.js` `/s/`, `vercel.json` rewrite (no new route: still 11/12).

## Contracts other sessions can use
- **`window.Go`** is the one router. `Go.album(meta, ctx?)`, `Go.song({id,name,artist,album,album_id})` (no song page: opens the album, scrolls to the row and lights it), `Go.artist({id?,name})`, `Go.user(uid)`, `Go.people('reach'?)`, `Go.notif(row)`.
- **Markup instead of handlers:** `data-go="user" data-uid`, `data-go="artist" data-name [data-id]`, `data-go="album" data-id data-name data-artist [data-art]`, `data-go="song" data-name data-artist [data-id data-album data-album-id]`. A delegated listener does the rest. Anything inside `#view-games .game-stage`, `.arcade-stage`, `.ak-stage` or `[data-go-off]` is exempt (gameplay taps).
- **Artist page** = view `artist` (in `setMode`'s `views` map), identity in the URL (`?artist=<id|~>&an=<name>`), so Back/Forward redraw the right artist. Discography through `fetchStudioAlbums` (the app's catalogue layer: Deezer on web, Apple under Rights). No artist photo is shown (no Deezer image under Rights).
- `Social.openSheet(item, {mode:'reco'|'rate', to})`, `Social.shareItem(item)`, `Social.invite()`, `Social.litSong(name)`.
- `saveSong` now fires `vinall:song-rated` (not `vinall:rated`: song sliders fire per step).

## What shipped
- **Connected navigation:** album artist line and track sub-artist → artist page; artist page albums/rankings/friends → album; leaderboard rows (`boards.js` `gb-row/gb-pod`, previously dead) → profile; feed card avatar → profile (was opening the album); album-page comment + rating rows → profile; collection leaderboard rows → profile; Songs list title → song; Calendar day page title (`cal.js`, untouched: delegated from social.js) → song; every notification type routed (`Go.notif`), `/?notif=<id>` deep link (push URLs now use it).
- **Recommend / Ask to rate:** one sheet from the album page's Recommend icon and a new send icon on each expanded track row. Friend search (shown above 6 friends), Recent row, multi-select up to 20, preset notes, "Share a link" (native share sheet in the app, copy on web; carries your `?ref=` code). Confirmation: the button turns green "Sent ✓", haptic, toast naming who skipped and why.
- **Album context strip:** "Sam wants your verdict" / "Sam recommended this" with `Rate it` / `Not for me`; once rated it becomes one tap "Send your 84" (already-rated records show that immediately). Verdict arrival: count-up compare card (theirs vs yours) scrolled into view.
- **Inbox** (inside the existing notifications panel, no second inbox): Requests (open rate asks; people who follow you that you don't follow back, with Follow back) above Earlier; per-type icon badge; Answered/Dismissed state on old asks; unread dot; Invite row → Reach.
- **Profiles:** Follow / Follow back / Friends ✓, Send music (pick from your ratings), "Also followed by …" mutuals, status line. **People:** "Follows you" requests + Friends strip above the existing sections.
- **Reach:** restyled (code card, stats, rules); economy, amounts and server checks unchanged.

## Rules and why
- **Friends = mutual follows**, the same rule the `ratings` "friends" RLS policy uses. A friend request is a follow; accepting is following back. No new graph.
- **No free text.** DMs were removed for child safety (2026-10-15, `20261016100000`). Notes are fixed keys (`NOTES` in social.js = `social_send` check = `api/push.js`). Adding a note means changing all three.
- **Writes only through RPCs** (`social_send`, `social_answer`, `social_decline`, `social_friends`, `social_sent`). They insert notifications as definer, so `guard_client_notification` is bypassed and its checks are repeated: self, blocks (`can_message`), mutual follow, 30/h + 120/day sends, the shared 60/h notification cap, ≤20 recipients, `is_abusive_text` on titles, a unique live ask per pair/kind/record (folded `name|artist`), no re-ask within 30 days.
- **Decline is silent:** the sender reads through `social_sent()`, which reports a declined ask as pending; RLS lets only the recipient read the table.
- **A sent score is opt-in** (tap "Send your 84"), so a private crate never leaks by being asked.
- **No artwork stored or pushed:** asks keep id + names; sleeves come from the local crate or the catalogue layer. `/s/` pages show a Deezer sleeve only for a Deezer id; Apple ids get a text card.
- **Sound:** none (sfx trap). **Free:** nothing reads `Entitlements`.
- Retention: pg_cron `vinall_retention_social_asks` (unanswered 90 days, all 13 months). `delete_my_data()` covers both sides.

## Tests
- Live, two real Lab accounts (+ a stranger): `LAB_SERVICE_ROLE_KEY=… node scripts/social/social-live.mjs` → 29/29 (friendship gate, duplicate fold, free-text refused, stranger refused, RLS both ways, direct insert 403, notifications carry note/ask/sender, silent decline, re-ask refused, wrong answerer refused, out-of-range refused, one verdict, block refused and hidden, >20 refused). Re-runs need fresh users: `… social-live.mjs cleanup` first.
- UI against the real Lab DB (WebKit 390×844 and 375×667): A asks B → B's inbox request → album strip → rate → Send → A's verdict card; `/?notif=` deep link; album → artist → album → Back → artist (scroll kept) → Back → album; leaderboard row → profile; People follow-back; 0 page errors.
- `scripts/tests/social.spec.mjs` (mocked): router + artist + Back, song lit, every notification type has a destination, sheet at 375, no Entitlements/Sfx in social.js.

## Not verified / production-only
- Universal links: the AASA claims only `/?album|u|ref|token_hash`, so `/a/ /u/ /r/ /s/` open the web card first; its button (`/?album=…&song=…&ref=…`) is the claimed path. Deferred deep links through an App Store install are **not** supported (the typed invite code exists for that).
- Native share sheet and haptics need a device check (`Capacitor.Plugins.Share`).
- Push copy for `rate_ask`/`rate_done` is in `api/push.js`; web push only, native push not built.
- **Production:** the migration is not applied. Promoting needs a dump, owner approval, the migration, and `api/share.js` `/s/` + `vercel.json` with prod addresses.

## People / Invite / Notifications redesign (2026-12-12, branch `social-ui-1.02`)
- **People** (`#view-people`, `index.html`): two tabs, Friends | Invite (`.pz-tabs`, driven by `Social.peopleTab(name)`, remembered per session in `vinall_people_tab`). `Go.people('reach')` / `Reach.open()` select Invite (no more scrolling to `#reach-body`). Compact back-bar title (scoped `#view-people .back-title`), 40px search, bottom padding = `--u2-nav-sp` so the floating bar never covers the end of the page. All old ids kept (`people-search/result/kin/kin-h/following`, `reach-body`).
- **Friends tab:** search result has an inline Follow (`data-pz-follow`, exact-username search unchanged); Follows you (Follow back) → Friends strip with a trailing Invite tile → or, with no friends, `.pz-hero` (your avatar + open seats, Share invite, "Code K7R" → Invite tab, award line). Your kind of people: compact rows, chip beside the name, small accent Follow; under 5 ratings a 5-step meter + Rate. Following: hidden when empty.
- **Invite tab (Reach, `rx3-`, replaces `rx2-`):** one card (code tap-to-copy, `+award each` pill, Share invite with a real share glyph, Text, Copy link `#reach-link`), paid-slot meter out of `max_paid`, redeem form (same ids, same check/redeem flow and messages), redeemed chips, one rules line. Every number from `referral_spec()`/`referral_state()`.
- `Reach.last()` / `vinall:reach` event / `[data-reach-code]`, `[data-reach-award]`, `[data-reach-award-tag]` placeholders: other surfaces show the code and award only once the server has answered.
- **Notifications:** compact rows and 22px title (scoped to `#notif-panel`); empty inbox = the three real kinds, Find friends + Invite, and up to 3 real taste matches (`PeopleKin.top(n)`, 10-minute cache); populated inbox ends in one slim Invite row.
- Colour: theme accent `--gold` for actions, currency `--u2-gold` for Disc amounts only. Checked in all six themes at 393×852 and 375×667.
- **Open (not changed, global):** `ICONS.share` in `index.html` is drawn as a house. Reach now carries its own glyph (`Reach.IC.share`); other callers of `ICONS.share` still show the house.
- Tests: `scripts/tests/people.spec.mjs` (7, mocked signed-in: zero/many friends at 375, tabs, Go.people routing, share glyph, redeem good/bad/own code, search + follow, inbox empty/populated).
