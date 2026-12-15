# Arcade friend challenges + friends-only leaderboards (1.0.2, Lab only)

Branch `s/friend-challenges-1.02`, merged to Lab `main`. Migration `20261213120000_arcade_friend_challenges` (Lab only, applied 2026-12-13; rollback `supabase/rollback/20261213120000_arcade_friend_challenges_rollback.sql`; backup `~/VINALL-db-backups/2026-12-13-lab-pre-friend-challenges/`; check `scripts/sql-checks/arcade-challenges.sql`).

## What it is
- Asynchronous friend challenges for **Guess from Tracklist**, **Higher or Lower** and **Song Rush**. Only friends (mutual follows, `social_are_friends`) can be challenged. Pick a friend, play, they get a notification (push category "challenges"), they accept or decline, play the same round, both see both scores and the winner.
- **Every Arcade leaderboard is friends only, server side.** `game_board` answers for you + friends and ignores `p_friends` (anon execute revoked); `game_finish` ranks among friends (the two global counts per run are gone); `game_board_artists` lists only artists you or your friends have played; `game_bests` REST read is own rows only (was `using (true)`); `score_beaten` notifies friends, not one-way followers. The board sheet lost its Everyone/Friends switch; with no friends it shows your own row plus Social's Find people / Invite a friend. The dead `Cloud.fetchLeaderboard`/`fetchMyBestTime`/`submitLeaderboardTime` (`leaderboard_times`, no callers) are removed; the table stays.

## Fairness, per game
| Game | Sealed in the deck | Scored on the server by |
|---|---|---|
| Tracklist | the 5 album titles in order, the exact tracks shown for each, the artist's pool size | `game_score('tracklist')` with the deck's pool (not the client's), time = min(run clock, server clock), its 7.5 s floor |
| Higher or Lower | a pre-dealt chain (album, artist, value): the sequence a perfect run meets, dealt once by the challenger with the game's own `targetRatio` walk (`dealChain` mirrors `nextRight`) | `game_score('higherlower')` on the streak, capped at the chain length, its 400 ms/round floor |
| Song Rush | the artist and its ordered song list (so the tiers match), 60 s | `_ac_songrush_score`: replays `[index or -1, ms]` events with `TIERS [10,35]`, `TIER_PTS [100,150,250]`, the streak multiplier; refuses duplicates, out-of-range songs, times past 61 s or ahead of the server clock, finds <150 ms apart |

- Decks are text: web (Deezer) and the app (Apple) play the same thing; no artwork is stored (sleeves are looked up by name on each device). Note for the owner: album/track/song **titles from the challenger's catalogue (Apple or Deezer metadata) are stored server-side** in `arcade_challenge_decks` for up to 30 days of listing; no images, previews or ids.
- Higher or Lower: Value mode only ("Your ratings" is one person's own scores). Every challenge go, sender's and receiver's, is one of the day's three runs (`game_start_run`, inside `arcade_challenge_start`); with none left the start says so and the challenge waits. The receiver does not need the 25-rating unlock (the records are the sender's).
- The opponent's score is hidden until you have played (the table has no select policy; only `arcade_challenge_list` reads it).

## Lifecycle and edge cases
- `create`: friends only, not blocked (also the `refuse_blocked_challenge` trigger), deck rebuilt from allowed fields (150 kB cap), 30 an hour, 3 open per pair per game; a repeat within 2 minutes before you start returns the same challenge (double tap / dropped reply).
- `start`: one-shot per player. A second start answers `in_progress` and never re-deals; the client then files what it saved (or 0) and says "You left that run, so it ended there." Leaving a run mid-way (closing the game) files what you had.
- `submit`: idempotent (a repeat returns the stored result, `duplicate: true`). Accepted late (offline) until `expires_at`.
- Offline: `assets/challenge.js` writes the run to localStorage `vinall_ac_pending` (device only, never synced, per user) after every answer and before submitting; it is filed on `online`, on visibility, on sign-in change and 2.5 s after launch.
- Expiry 72 h: nobody played = expired, no result; one played = they win, the other forfeits at 0 ("didn't play in time"). Lazily in every call and hourly (`vinall_arcade_challenge_expiry`, pg_cron, `:17`).
- Ties = draw (`winner_id` null). Decline (opponent) / withdraw (sender) only before the opponent starts; quiet, no notification.
- Unauthorised: no table access for anon/authenticated; every RPC answers `not_found` to a third party; anon has no execute; `_ac_*` internals revoked.
- Account deletion: `delete_my_data` removes both sides (`['arcade_challenges','initiator_id'|'opponent_id']`); decks cascade.

## Files
`assets/challenge.js` + `challenge.css` (loaded in `<head>`, before the game scripts register), hooks in `index.html` (Tracklist in the minigames IIFE: `acStrip`/`acPick`/`acCreate`/`acPlay`; Higher or Lower: `dealChain`/`challenge`/`play`), `assets/songrush.js` (`challenge`/`play`/`note`), `assets/boards.js`, `assets/social.js` (notification routing), `index.html` `notifText`/`notifEmoji`, `api/push.js` (types `arcade_challenge`/`arcade_turn`/`arcade_result`). Tests: `scripts/tests/challenges.spec.mjs` (two players, in-page fake), `scripts/sql-checks/arcade-challenges.sql` (the real functions, rolled back).

## Not done / open
- No Song Rush server leaderboard (it had none; its bests stay local). Adding one = `game_spec`/`game_score` + `Boards.GAMES`.
- Cover Fire's own head-to-head (`blitz_*`) is unchanged and still picks from people you follow (one-way); production shares it.
- Live two-account check on real accounts and devices (Lab sign-up 500s, no test credentials in this environment): push deep links into the challenge, keyboard in Song Rush on iPhone, notification text on the lock screen.
