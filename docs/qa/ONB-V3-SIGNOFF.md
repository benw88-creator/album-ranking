# Onboarding v3: owner sign-off pack (1.01)

Captures: `C:\dev\vinall-captures\onb\` (outside the repo). Rendered 2026-12-05 by `W=390 H=844 node scripts/onb-shots.mjs C:/dev/vinall-captures/onb` at 390x844 @3x, Edge with software WebGL (looks only; the flame's speed is not judged here). Uses live Deezer artists and albums, cached in `.deezer-cache.json` beside the captures, with the backend mocked. `00-one-per-screen.png` is one frame per screen side by side; the numbered files show each step's states.

Status: still gated (`DEFAULT_ON=false` in `assets/onb.js`, `?onb=2` to see it); not flipped by this session. Only screen 1 is owner-accepted (MASTER W4).

For each screen: what it tells the person, and whether the code makes that true. "Tested" names the spec that asserts it.

| # | Screen (capture) | Claim on screen | True? | Evidence |
|---|---|---|---|---|
| 1 | Name (`01a`–`01c`) | "What should we call you?"; live "Good afternoon, Ben." | Yes. The greeting follows the local clock. The name is saved as `user_metadata.first_name` and the Home greeting prefers it | `onb-name` (validates, saves, resumes after reload) |
| 2 | Age (`02a`, `02b`) | "VINALL is for ages 13 and up."; Under 13 → "You need to be 13 or older"; 13–17 → "Your ratings start friends-only" | Yes. Only the band (under13 / 13-17 / adult) is sent, and the finer range stays in memory. Under 13 is signed out and told why | `auth-matrix` › onboarding v3: Under 13… (new); `safety` (13–17 band and friends-only, through the same `AgeCheck.answer`); `onb-flow` (adult) |
| 3 | Artists (`03a`–`03e`) | "Pick at least 3 artists to make VINALL yours."; "Artist photos by Deezer" | Yes. Continue is off until 3 are picked; picks are saved (`crate_taste_artists_v1`, synced) and seed For You as one 85 each. Apple build: monograms, no photos (`03e`) | `onb-flow` |
| 4 | Album (`04a`–`04j`) | "Turn the records. Score the ones you know." | Yes for scoring: an untouched record is not a rating, and each rating stays with its record when the ring turns. **Was false for "a studio record by an artist you picked":** the capture offered Michael Bublé's "歌手2025 第6期 (Live)" because `NOT_STUDIO` held control characters where `\b` belonged and matched nothing. **Fixed `f5c71fa`** (needs `onb.js ?v=+1`) | `onb-flow`, `onb-ring`, `onb-albums` (new) |
| 5 | Ignite (`05a`–`05m`) | "It's lit. Day one starts now." "1 DAY STREAK" | Mostly. The "1" is fixed text, not the account's `login_streak`. True for a new account. An older account that never onboarded (fewer than 3 rated albums) and has a longer streak would read 1 | code: `onb.js` ignite step (`<b>1</b>`) |
| 6 | Streak (`06a`–`06c`) | "Commit to a streak"; "Miss a day and nothing is lost."; "10,000 Discs when you get there" | Partly. Nothing is taken if a day is missed, but the login streak resets, so progress toward the goal restarts; "nothing is lost" can read as "your progress is kept". The server pays once when `login_streak` reaches the goal. **Rewards are placeholders (D6)**, and the migration exists on Lab only | `onb-flow` (one `streak_goal_set`); Lab smoke test in ONBOARDING-V3-HANDOVER §5 |
| 7 | Finale (`08a`–`08g`) | "Your N ratings are in your collection"; "building For You around …"; "Your streak will sync in the background"; "Profile ready"; holds at 99 and says so if a job hangs | Mostly. Counting, the 99 hold and the hand-over are tested. "Your streak will sync in the background" means **one** more `streak_goal_set` attempt at `finish()`. If that also fails, nothing retries (the state is then `done`) | `onb-finale` ×2; code `onb.js` `finish()` |

Not judged here and needing a phone: flame frame rate, finger tracking on ignite, ring feel, haptics, the real keyboard on screens 1 and 3, VoiceOver.

## Privacy facts onboarding v3 introduces (for the release-docs session; not decided here)
- **First name**: typed on screen 1 and stored in the auth user's `user_metadata.first_name` (account-level, synced). A username is generated from it at the end (`ensureUsername`, writes `profiles.username`).
- **Age band**: already in Privacy (only the band; the range is never stored).
- **Picked artists**: `crate_taste_artists_v1` in `app_state` (synced per account; removal on account deletion follows `app_state`'s place in `delete_my_data()`, not re-verified this session), used to seed For You.
- **Streak goal**: `public.streak_goals` row (goal days, set/claimed times, reward paid), RLS read-own. It is in `delete_my_data()` on Lab only (migration `20261204120000_streak_goals`, not applied to production).
- **Deezer artist photos** are loaded from Deezer's CDN on screen 3 (a third-party request, as the catalogue already makes).

## Owner decisions recorded, not taken
- **D2** sign-in hero artwork provenance (`assets/auth-hero.webp`, cut from `ref 1.png`): unresolved, and it also appears as onboarding's backdrop. Blocks sign-in shipping (MASTER D2).
- **D6** streak rewards 3d 3,000 / 7d 10,000 / 14d 25,000 / 30d 75,000 Discs: placeholders in `streak_goal_reward()`; screen 6 prints them.
- Screen 6 wording "Miss a day and nothing is lost." (see row 6). Screen 5's fixed "1".
