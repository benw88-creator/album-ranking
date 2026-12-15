# Unreleased albums + unreleased-song rating + album-page discography (1.0.2, 2026-12-12)

Branch `unreleased-albums-1.02` → Lab `main`. Lab only; production untouched.

## What changed
1. **Album page discography** (`#detail-completion`): now under the tracklist (before Reviews) and a native
   `<details>` collapsed on every album open (`_compOpen`, reset in `primeCompletion`). The loading placeholder has
   the collapsed panel's shape, so landing changes nothing on screen. `renderCompletion` (celebration/claim keys) unchanged.
2. **Unreleased songs** (`assets/customsong.js`): rated in `RateSheet` song mode (was a raw `<input type=range>`).
   A song already in your library opens the sheet on your score (re-rate) instead of a dead end. `RateSheet` (shell.js):
   records flagged `custom` (or `ua-` ids) get no Preview, no Apple badge, no album link for `cs_unreleased`, and keep
   `custom` through the save. Sleeve = `CustomSong.art(id)`.
3. **Unreleased albums** (`assets/ualbum.js`, `ualbum.css`): Rate search, Albums tab → "Add an unreleased album"
   (Songs tab → song). Flow: title + artist → catalogue search (exact folded title+artist → "It's already on VINALL",
   open it; never created) → artist resolved as for songs → `unreleased_album_create` (an existing one opens, not a
   copy) → the album page. The creator adds tracks under the tracklist; everyone else sees Report. Albums search
   merges `unreleased_album_search` results (tag "unreleased"). `openAlbum` branches on `ua-` ids: data from
   `unreleased_album_get` shaped like a catalogue album, genre "Unreleased", tint from the id's hue, no Preview /
   store link / certification, track numbers not playable. Ratings are ordinary album/song ratings (`custom:true`;
   ids `ua-…` / `ut-…`), so ratings, crate_feed, Reviews, comments and profiles need nothing new.
   `uaFillArt` restores the gradient on crate_feed rows (the feed trigger keeps only catalogue sleeves).
   apple.js warmers skip `ua-`/`ut-`/`data:` sleeves.

## Database (Lab only): `20261212230000_unreleased_albums`
Tables `unreleased_albums` (unique folded artist+title), `unreleased_album_tracks` (unique folded title per album,
40 tracks max); no table grants (RLS on, revoked); reads via `unreleased_album_get` / `_search` (definer, anon ok),
writes via `unreleased_album_create` (signed in, not anonymous, `is_abusive_text`, 5 a day, advisory lock + unique
key settle races) and `unreleased_album_add_tracks` (creator only). `ua_fold()` ↔ `CustomSong.fold()` (mirrored pair).
Reports kind `unreleased_album` (constraint rebuilt as a superset of the live Lab kinds, keeping `unreleased_song`);
`admin_resolve` rebuilt from the live Lab definition + a soft-remove branch; `delete_my_data` = live definition +
creator anonymised (albums stay: other people rated them). Pre-change definitions:
`~/VINALL-db-backups/2026-12-12-lab-pre-unreleased-albums/`. Rollback: `supabase/rollback/20261212230000_unreleased_albums_rollback.sql`.
**Production:** not applied. Promoting needs a dump + owner approval; prod has no `unreleased_songs` (the
`unreleased_song` admin branch is inert there) and its `reports` constraint lacks `unreleased_song`, which the superset adds harmlessly.

## Tests
`scripts/tests/ualbum.spec.mjs` (stubbed RPCs), `customsong.spec.mjs` (sheet). DB: rolled-back two-account run as
real users (create, folded duplicate from the other account, creator-only tracks, table reads refused, anon read-only,
rating + report rows accepted, deletion anonymises), then HTTP as anon against Lab.
Not done: a signed-in two-account run over HTTP (Lab sign-up email confirmation fails for test addresses).

## Unreleased songs made public (owner, 2026-12-12): `20261212250000_unreleased_singles`
Table `unreleased_singles` (ids `us-…`; named so because Lab still holds the archived, unused `unreleased_songs`),
same rules as albums: unique folded artist+title, no table grants, `unreleased_song_create` (signed in, abuse filter,
10 a day, races settled by the unique key), `unreleased_song_search` (anon ok; also returns unreleased albums' tracks
with their album). Report kind `unreleased_single` (Report link on the rating sheet), `admin_resolve` soft-removes,
`delete_my_data` anonymises (both rebuilt from the live Lab definitions). Client (`customsong.js`): sign-in required;
a catalogue track with the same folded title+artist is rated as itself; an existing public one is rated instead of a
copy; Songs search merges public songs and album tracks. Songs added while private (`cs_` keys) keep their key and
rating and are published (title + artist only, no creator shown) five per launch, once per account
(`vinall_cs_published`). Backups `~/VINALL-db-backups/2026-12-12-lab-pre-unreleased-songs/`; rollback
`supabase/rollback/20261212250000_unreleased_singles_rollback.sql`. Not applied to prod.

## Not in scope / follow-ups
- No editing/removing tracks by the creator (admins remove a whole album via reports).
