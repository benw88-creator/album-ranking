# 1.0.1 build 5 — handover (2026-12-07)

Owner brief: For You speed, artwork, search, Christmas icon, mission/purchase sounds; build 5 to TestFlight; no App Review submission without owner approval.

## Done (Lab `rc-1.0.1`, commit 7ff68ad; NOT promoted, NOT built)
- Icon: `app/scripts/make-festive-icon.mjs` = pure crop + uniform scale of the owner's `~/Downloads/Festive Snowfall VINALL Icon.png` (847px square centred on the frame, rim clear under the iOS mask). **Owner approved the crop.** Copy `app/icons/festive-1024.png` to the prod tree's AppIcon for build 5. Check on a real Home Screen.
- Sound (`assets/sound.js` v11 + `AppDelegate.swift`):
  - Reward sounds wait up to 600 ms for a suspended/interrupted context or an undecoded buffer, instead of being dropped.
  - Native `audioMode` takes `force` and re-activates ambient before each effect (WebKit can deactivate the session after a preview).
  - Shop purchases (`buyTheme/Banner/Cosmetic/Boost`) play `discs` after server success (owner chose this 2026-12-07; overrides the "never reuse" note in CLAUDE.md §2: update CLAUDE.md + sfx.spec).
  - Owner confirms the ringer was ON when the mission sound failed. Not yet verified by ear on a device.
- traps pass. sfx.spec / device not run.

## Remaining for build 5
Run sfx.spec + targeted specs; deploy Lab; cherry-pick onto `release/1.0.1` (`~/dev/vinall-wt/release-1.0.1`, push method as in the MASTER 2026-12-07 entry); bump build to 5; archive + upload; owner TestFlight check. Build 4 is bundled: none of these fixes reach it server-side.

## Findings for the next fixes (investigated, not implemented)
### Search (Apple path)
- Root cause = Apple's iTunes search: whole-word only (no prefix: "nit" → never NITROUS) and the index misses some records (A$AP Rocky "Don't Be Dumb", ids 1862934946/1870968596, absent from album+song search GB/US at limit 200; found only by artist lookup). Deezer (web) gets both right.
- Fix options:
  - (a) The `chart-artists` route already fetches Apple's GB most-played albums RSS (NITROUS #2) and discards titles/ids: keep the titles (+ songs feed) as a local prefix/popularity index merged into results.
  - (b) Apple Music API search/suggestions (`api/_musickit.js`, `assets/musickit.js` exist, disabled; needs the owner's MusicKit key + decision).
- Smaller issues:
  - The client re-rank (index.html ~11190) drops chartBoost/prior.
  - Songs are capped at 10 (`_toCatalogue` limit default).
  - Apple song dedupe keeps Apple's first copy (apple.js ~726).
  - `loose()` deletes `$` while `fold` maps `$`→s.
  - `_searchCache` caches partial failures.
  - Stale requests are not aborted.
  - EPs are typed as album.
  - Discography lookup without `sort=recent`.
### For You
- Slow start:
  1. Next clip never preloaded: one `<audio>`, src set only in `VinalAudio.play` after settle (index.html ~33457); `VinalAudio.prefetch` unused. Rotate 2–3 media elements (stream only, never fetch bytes); preconnect audio-ssl.itunes.apple.com + mzstatic.
  2. Play waits for scroll stop + 140 ms debounce (~37049, IO callback no-op while the timer is armed ~37089): start `playCard` on IO ≥0.6 / touchend target.
  3. Stash cards have `clip=null` (`takeStash` ~36532) and `trackOf` drops albumId (~36838): name searches at play time. Fill clips via a batched `albumTracks` id lookup.
  4. Look-ahead uses the high lane (`fyLane` ~36458): use normal/low.
  5. No abort of stale resolves.
  6. `settle()` bookkeeping runs before `playCard`.
- Jank:
  1. `backdrop-filter` still on UI2 `.fy-like/.fy-cmt` (ios.css ~313, not reset in ui2-discover.css ~56), `.fy-why`, `.fy-cue`.
  2. Scroll-linked animations (foryou.css 16-21).
  3. `fyBar` animates height (index.html ~7733): use scaleY.
  4. The feed never trims cards; glow.js re-enhances the whole feed per batch.
### Artwork (apple.js under Rights; code-proven unless noted)
1. **Queue starvation:**
   - The lane caps are ceilings, not reservations (apple.js ~144/159). The For You prewarm low lane can use 12 of 20/min.
   - `pickAlbum` runs up to 4 serial steps, each re-queued at the back.
   - No de-prioritising or cancelling once off screen; an existing `artworkJobs` entry never gets a higher lane.
   - Songs are always low (~1119).
   - A 300-album web-era library = 200-400 calls (13-25 min).
   - Fix: reserve a share of each minute for visible items, order by visibility, keep the queue place between steps, raise lanes.
2. **Never looked up:**
   - `hydrate` needs `records[hash]` or `data-cover-key` (~1149). Rate tab rows (shell.js 697/710/796/809/843), listened.js:153, passport/replay/you have no key.
   - Empty art has no key.
   - Records without an artist are skipped.
   - Legacy Spotify `i.scdn.co` art is unhandled under Rights.
   - `api.deezer.com/.../image` is not in the `DZ_IMG` scrub.
   - Fix: add `data-cover-key` everywhere or fall back to the card text; treat scdn like Deezer.
3. **Misses not persisted:**
   - `pick:` stores only hits.
   - Zero-result searches are uncached (456).
   - `retryAfter` is in memory, 10 s.
   - Unresolvable albums re-spend the budget every 10-20 s.
   - Fix: persist a negative cache with backoff (1 d, then 7 d); show a deliberate "no sleeve" state.
4. **Matching too strict:**
   - The search term keeps edition noise (~599).
   - `loose()` misses &/and, Vol/Pt and `$`.
   - Artists with `&` or `,` skip the artist path (608).
   - Songs need the exact artist string (1120).
   - Empty `loose()` keys collide.
   - Fix: use match.js `base`/`fold`/`scoreAlbum`/`decide`.
5. **Storage wipes:** one localStorage quota error wipes all `am1:` keys (264-266). `art2` is per device only.
6. **`scrub()` corrupts escaped JSON in data attributes:**
   - The `DZ_IMG` regex does not stop at `&` (confirmed in node).
   - Rate tab taps fail to parse (shell.js 733/885).
   - Trending rows lose the artist.
   - Fix: add `&` to the stop set.
7. **Nothing persisted on the rating:**
   - Write `am`/`amArt` to the rating after resolution (don't touch `ratedAt`).
   - `mergeItemMap` (~16123) must keep them.
   - Then use batched `lookup id=a,b,c`.
8. **App start:** nothing warms crate sleeves under Rights (`Covers.want`/`prefetch` read the cache only).
- Device readout: `Rights._q()` via lab-diag (wait, lane queues, wiped, last calls).
