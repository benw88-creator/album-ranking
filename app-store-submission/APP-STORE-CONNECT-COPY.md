# App Store Connect — copy-paste fields

## 1.01 PROPOSAL (2026-12-05, release-docs session). Not entered in App Store Connect

**Owner decisions (2026-12-05):** name `VINALL: Rate Albums & Songs` and subtitle `Your music diary & rankings` approved, **superseded 2026-12-07: final subtitle `Discover, rank & collect music` (owner); `discover` left the keywords for `diary` so no word repeats**. Categories: **keep the existing ones** (no change). Support email: **`vinall.support@gmail.com`** everywhere (the excus.co.uk support page still shows `hello@excus.co.uk` and must be edited by the owner; it is not in this repo). The home-screen name of the App Store app stays `VINALL`.

Applies `docs/aso/ASO_1.01.md` §5–6, with corrections. Every claim below was checked against the Lab code under `Rights.ON` (the Apple build). Nothing here has been pasted into App Store Connect. The owner decides; paste only after the checks marked ⏳.

Character counts were made with a script (`printf %s … | wc -c`). All fields are ASCII except the description's `•` bullets, so for the limited fields bytes equal characters.

| Field | Proposal | Count | Limit |
|---|---|---|---|
| Name (needs a new build) | `VINALL: Rate Albums & Songs` | 27 | 30 |
| Subtitle | `Discover, rank & collect music` | 30 | 30 |
| Keywords en-GB | `rating,review,tracker,log,list,taste,stats,recap,quiz,trivia,diary,favourite,critic,listening` | 93 | 100 bytes |
| Keywords en-US | `rating,review,tracker,log,list,taste,stats,recap,quiz,trivia,diary,favorite,critic,listening` | 92 | 100 bytes |
| Primary / secondary category | unchanged (owner, 2026-12-05) | — | — |
| Promotional text | see below | 119 | 170 |
| Description | see below | 1,243 | 4,000 |
| What's New | see below, variant A or B | 147 / 103 | 4,000 |

Keywords repeat no word from the name or subtitle, and contain no competitor or service names. `quiz` and `trivia` are justified because the Arcade games exist in the Apple build (`index.html` Arcade grid: Bid Wars, Daily Drop, Earworm, Cover Fire, Guess from Tracklist, Guess the Year, Higher or Lower).

### Promotional text
```
Rate any album or song out of 100, then see how your taste has changed. A daily question, daily music games and no ads.
```

### Description
```
Rate every album and song you hear out of 100, and keep a record of how your taste changes.

VINALL is a music diary that remembers what you used to think. Rate a record 82 in March and 94 in September and VINALL notices, then asks you one small question about it. One tap is a complete answer.

RATE
• Score albums and songs out of 100, with notes
• Play a 30-second preview while you rate
• Search albums, songs and artists

DISCOVER
• For You: records and songs picked from your own ratings, worked out on your phone
• Taste match: see how close your taste is to a friend's, and the records you disagree on most
• Grooves: groups for you and your friends

COME BACK DAILY
• Today: one question at a time, drawn from your own ratings
• Daily Drop: guess the day's album and song
• Earworm: spell the song, letter by letter
• Guess the Year and Guess from Tracklist
• Keep a streak and earn Discs for rating and playing

YOURS
• Replay: your week, month and year in ratings
• Build a collection of records with the Discs you earn
• Import your Spotify listening history if you have it. Your plays are added up on your phone and only the totals are saved.

No ads. No selling your data. Delete everything from inside the app whenever you like.
```

Corrections made to the ASO draft, and why:

- **"with lock-screen controls" removed.** Background audio was removed for guideline 2.5.4. `app/ios/App/App/Info.plist:63` records that it has no `UIBackgroundModes` and playback stops when the app leaves the foreground (CLAUDE.md §2, REVIEWER-NOTES note 2).
- **RocketRun removed**, by the owner's decision of 2026-12-04. No removed game (Recall, Guess the Cover, Cover EXTREME, RocketRun) is named anywhere.
- **Cover Fire, Bid Wars and Higher or Lower are not named.** They are in the build, but each shows records, and their no-sleeve behaviour under `Rights.ON` has not been verified on a device. The only Apple-build game tested artwork-free is Guess the Year (`scripts/tests/rights.spec.mjs:148`). Add them back once they are checked on the release candidate.
- **⏳ Daily Drop**: CLAUDE.md §1 still has the open item "verify Higher or Lower / Daily Drop show no sleeve under Apple rights". The copy promises no artwork either way. Remove the line if the check fails.
- **"Search for any album" changed to "Search albums, songs and artists"**: the catalogue is Apple's search, not every album.
- **"never uploaded" changed to "only the totals are saved"**: per-track and per-day totals *are* stored (`listening_plays`, `listening_days`).
- **For You "worked out on your phone"**: the ranking code makes no network calls (`assets/foryou-rank.js`). It is not "nothing leaves your phone": the list of cards already shown syncs (see `docs/legal/GAP-LIST-1.01.md` B2).
- **Grooves: the word "private" was dropped.** The privacy policy lists Groove memberships as public. See gap B7 and verify before calling them private.
- No Pro, prices, "free", streak goals, email code, widget or onboarding claims. Spotify is named once, descriptively.

### What's New
Variant **A**: only if the UI2 redesign is accepted and shipped (MASTER W6):
```
Rating feels quicker and more familiar, and For You picks records more carefully from what you have rated and what you skip. Plus fixes throughout.
```
Variant **B**: if UI2 does not ship:
```
For You picks records more carefully from what you have rated and what you skip. Plus fixes throughout.
```
Neither variant mentions removed games (the task rules out any mention, and Recall and the cover games were already gated off in the 1.0 iOS build), the new sign-in screen (blocked by D2), onboarding v3 (D1), the email code (switched on after release), streak goals, the widget, PiP or Pro. Add a line for any of them only once it has actually shipped.

### What is wrong in the live (1.0) copy below
This is kept as the record of what is live. Do not paste it again.
- Promotional text promises "lock-screen controls" (false since 2.5.4).
- The description promises "proper controls on your lock screen" and "Cover Fire: ten sleeves", which conflicts with "never in a game" under the Apple terms.
- The keywords include `crate` (low intent) and `vinyl,records` (wrong intent; ASO §5).

---

## Live 1.0 copy (record)

Source: drafted in `docs/archive/STORE-SUBMISSION.md`, re-checked against the live code for this pass. Edit the ⏳ items before pasting.

## App name
```
VINALL
```

## Subtitle (30 char max)
```
Rate music. Remember why.
```
25 characters.

## Category
- Primary: **Music**
- Secondary: ⏳ pick **Lifestyle** or **Entertainment** (no code basis for either — your call)

## Keywords (100 char max, comma-separated, no spaces, don't repeat the name)
```
album,ratings,rank,vinyl,records,review,collection,listening,taste,history,music quiz,crate
```
91 characters.

## Description
```
VINALL is where your relationship with music accumulates.

Rate the albums and songs you love, and VINALL starts noticing things — a record
you rated 82 in March and 94 in September, an artist you rated highly and never
went back to, two ratings that contradict each other. Then it asks you something
small about it. One tap is a complete answer.

Nothing else can know how your opinion of a record moved. Spotify knows what you
played. Every rating site knows what you think today. This is the one that
remembers what you used to think.

Play any track while you rate it — thirty seconds, in the app, with proper
controls on your lock screen.

- Rate albums and songs out of 100, with notes
- Today: one question at a time, drawn from your own crate
- Taste match: how close you and somebody else really are, and the records you
  disagree on most
- Build a collection, and watch what it is worth
- Cover Fire: ten sleeves, one minute, same ten for everybody
- Earworm: spell the record, letter by letter
- Daily Drop: guess the day's album and song in six
- Bid Wars: outbid a friend on five records, blind
- Grooves: private groups for you and your mates
- Import your Spotify listening history if you have it — years of it, added up
  on your own device and never uploaded

No ads. No selling your data. Delete everything from inside the app whenever you
like.
```

## Promotional text (170 char max, no review needed to change)
```
New: play a track without leaving VINALL — thirty seconds, lock-screen controls, and your rating one tap away from the record you are actually hearing.
```
149 characters.

## Support URL
```
https://excus.co.uk/vinall/support
```
Verified live and accurate to the app. ⏳ The page lists `hello@excus.co.uk` as its contact address, but `privacy.html`/`terms.html` use `vinall.support@gmail.com` — pick one before submitting (see CHECKLIST.md §3).

## Marketing URL (optional)
```
https://vinall.xyz
```

## Privacy Policy URL
```
https://vinall.xyz/privacy.html
```

## Copyright
```
© 2026 EXCUS LTD
```

---

## Age Rating questionnaire

| Question | Answer |
|---|---|
| Users can create or upload content | Yes |
| Content is moderated | Yes — slur filter, report path, block, contact address |
| Social features / user interaction | Yes |
| Unrestricted web access | No |
| Gambling / contests | No |
| Profanity or crude humour | Infrequent/Mild |
| Alcohol, tobacco, drug references | None (user content is filtered/reportable) |
| Violence, horror, sexual content | None |

Expected outcome: **12+** on the old scale, which is **13+** on Apple's current age tiers. Do not set 4+; the privacy policy states 13+ as the minimum age, which must be consistent with this answer.

⏳ 1.01: Apple revised the age-rating questionnaire in 2025 (new tiers and new questions). This session did not re-read the current form. Re-answer it in App Store Connect and keep the result at or above 13+.

---

## App Privacy ("nutrition label")

No tracking of any kind — answer **No** to "Used for Tracking" on every data type below. No ad SDK, no third-party analytics SDK.

| Data type | Collected | Linked to you | Purpose |
|---|---|---|---|
| Email address | Yes | Yes | App Functionality |
| Name | Yes (only what Sign in with Apple shares) | Yes | App Functionality |
| Photos/videos | Yes (if avatar uploaded) | Yes | App Functionality |
| Gameplay Content | Yes | Yes | App Functionality (game scores, leaderboards) |
| User content — other | Yes | Yes | App Functionality + Product Personalization (ratings, notes, lore answers, comments, reports, imported listening history) |
| User ID | Yes | Yes | App Functionality |
| Product interaction | Yes | Yes | Analytics, App Functionality and Product Personalization |
| Crash data | Yes | **Yes** | App Functionality (`client_errors` rows carry `user_id` and the user agent when signed in) |
| Device ID | Yes (if push is allowed) | Yes | App Functionality (APNs device token in `push_devices`; conservative: Apple's definition is ambiguous for push tokens) |
| Phone, address, location, search/browsing history, performance data, purchases, financial info, contacts, health, sensitive info | No | — | — |

Notes:
- 1.01: if onboarding v3 ships (D1), **Name** also covers the first name typed during set-up (`assets/onb.js:171`, stored in auth metadata), and **Other User Content** covers the picked artists (`crate_taste_artists_v1`) and the streak goal (`streak_goals`). The answers (Yes / linked / App Functionality) do not change. If the derived username stays (gap A2), the name is also shown to others: keep "Linked to you" and re-read the label's definitions.
- Photos only applies if avatar upload is still live — it is (`Cloud.uploadAvatar`).
- 1.02 (2026-12-15): Crash data is **linked** (the row stores `user_id` when signed in; the old "not linked" answer was wrong). The app now ships `app/ios/App/App/PrivacyInfo.xcprivacy` with the same answers: change both together. Time zone (`push_devices.tz`, quiet hours) is not location. Preview plays add to `listening_plays` (Product interaction).
- Product interaction genuinely covers two purposes (`analytics_events` + `listening_plays`); understating it to just one is the kind of thing Apple flags.

### Google Play Data Safety (if also submitting there)
- Data encrypted in transit: **Yes**
- In-app deletion available: **Yes** — Settings → Delete my account

---

## Build info
- Bundle ID: `xyz.wildcrate.vinall` (unchanged on purpose — see checklist §3)
- Encryption: `ITSAppUsesNonExemptEncryption = false` (confirmed in `Info.plist`)
