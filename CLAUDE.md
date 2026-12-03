# VINALL

## The Apple pass (Lab only, 2026-11-20)

Reference: the design canvas "VINALL, Apple-style" (six iPhone screens). The
record is the colour, the chrome is glass, one typeface, one tint.

- **Tokens** (default theme = `:root`, mirrored by `.sw-th[data-theme="classic"]`
  in themes2.css): true black, iOS greys (`#1c1c1e`/`#2c2c2e`/…), iOS labels,
  `--gold #FFB340`, iOS system red/yellow/green as the score scale (also in
  `albumColor`, `songColor` and the rating track gradient). Fonts are the
  system stack: SF Pro / SF Mono on iPhone, the self-hosted faces only as the
  fallback elsewhere. `--font-display` is still defined once (trap).
- **`assets/ios.css`, loaded last**: capsule buttons, iOS segmented controls,
  SF captions instead of Plex Mono kickers, 34px large titles, the tab bar as
  a glass capsule with **Rate as its own glass circle** (absolute, inside
  `nav.modes`, so the indicator, badges and island minimise still work; the
  pill hides while Rate is active and the circle fills with the tint), the
  Arcade's large title instead of the neon marquee, Apple Music's album page
  (centred sleeve, artist in the tint, tracks as one grouped list), glass For
  You tray. Colours come from tokens, so bought themes still repaint it.
- **Second pass: the layouts, not just the colours.** Each screen is rebuilt
  to the canvas, everything underneath kept working:
  - **Home** (`homeChrome`/`paintGreeting`/`paintJump` in shell.js): date over
    a large "Home", Missions + bell (the REAL nodes, moved) + `.hg-me` as glass
    circles; order Today → Replay card → "Jump back in" (10 latest rated,
    `#hg-jump`, hidden under 3) → Spotify import. The phone header is hidden
    on Home, so Home has its own `.brand-mark.hg-mark` beside the title and
    the splash flies to whichever `.brand-mark` has a box (else the fade).
  - **For You** (`cardHtml`): title/artist left, like + comments as glass
    circles beside them (`.fy-mrow`/`.fy-acts`, off the art); the rate tray is
    a glass card, "Your score" + the number in its header, a thin dotted line
    slider.
  - **Album page**: `.d-meta` (YEAR · N SONGS), Preview + ★ Rate grey pills,
    `#detail-stats` (You / Everyone / Following, `paintAlbumStats`, fed by the
    Reviews rows), tracks with a score chip that opens the row's slider (one
    open at a time). Grey sleeves now get a wash too.
  - **Rate sheet** (`RateSheet.open`): ✕ / Rate / ✓ bar, centred record, big
    score, a history pill (`scoreMove`), ± steppers, grouped Note / Open album
    / Save for later. Save labels unchanged ("Still N"). The note is saved.
  - **Arcade**: RocketRun card, then every game as a list row with a gradient
    icon tile and a grey Play pill.
  - **Profile** (`profileChrome` → `placeProfileList`): centred header, stats
    card, grouped `.pf-nav` (Ratings, Records, About You, Shop, Replay, Music
    Passport) replacing the segmented bar on your own profile (`.has-pf`); the
    sub-pages keep their bars.
  - Kept on purpose, not on the canvas: the Apple Music badge (Apple's terms),
    For You's second row and People, Today's progress and Auto/Refresh, the
    favourite-artist strip, the Discs chip and ··· menu. No fake "Share with
    followers" switch.
- Look check: `LOOK=<dir> npx playwright test tests/ios-look.spec.mjs
  --project=webkit` (screenshots; skipped without LOOK). `ios-setup.mjs` is
  the shared signed-in Apple-build setup for it and `ios-audit.spec.mjs`.
  On Windows, WebKit has no SF Pro, so screenshots show the fallback face.

## Lab 1.1 pass (Lab only, branches `lab-premium` = `lab-1.1`, 2026-11-19)

Everything stays in Lab; Lab is the iOS build, better. Nothing here is on
`dev/1.1` or `main`.

- **For You** (the `ForYou` module):
  - *Best song first*: `bestFirst()` orders an album's tracks by Deezer's
    `rank` (the web `/api/preview` now passes `rank` and `n`), else by the
    artist's songs in Apple's popularity order (`Rights.topSongs` in
    apple.js: answers from cache only, fetches at low priority, never
    awaited), else track one drops behind the next four.
  - *Spacing*: never one artist twice running, nor three in any ten
    (`_lastArtist`, `_recent`, `seenTwice`), while anybody else is queued.
    Chart artists give their two newest records (`cap: 2` in `landFirst`);
    only the newest says "Big right now".
  - *Session learning*: `taste()` moves an artist up (a rating) or down (a
    low rating, a skip inside 2.5s) the Discovery and Wander queues; a
    boosted card says "Because you gave X a 9". Session-only, never stored.
  - *Seen when reached* (`markSeen` in `settle`), not when dealt.
  - *No pre-filled score*: cards start `.fy-unset` ("Drag to score");
    letting go of the slider files the rating (glow.js `onRelease`); Enter
    on a blank card does nothing. A card with no clip moves on by itself
    (stops after three in a row).
  - Tests: `scripts/tests/foryou-variety.spec.mjs`.
- **The membership card is alive** (pro.css "the membership, alive"): it
  floats, tilts toward a finger and springs back through registered
  `--rx/--ry/--gx/--gy`; foil, glare and the name follow the tilt; a spectrum
  hairline circles the edge. Ribbons carry beads of light (`.rb-g`) and draw
  in on reveal. `#pro-act`'s card and its flight target stay flat (the flight
  measures the target). Test in `pro.spec.mjs`.
- **Cover Fire**: song rounds outside build 1/2 matches skip songs filed
  under a same-named album and fold decoy names (`songFix`). Head-to-heads
  move over when `blitz_matches.build_v` defaults to 3 (not done: a database
  change). Names-only choices hide the artist until the reveal.
- **18 SONG_ROWS** now carry their real album and track (fields only, no rows
  added, so no seeded schedule moved). Higher or Lower (streams) deals each
  run 25 of your records (`DECK`), so the board is fair across crate sizes.
- **Share text** reads `Native.host`; review links `'https://' + Native.host`.
- Earworm, Tracklist and Cover Fire are open on day one.
- **iPhone audit**: `scripts/tests/ios-audit.spec.mjs` (WebKit, Apple build,
  375x667 / 390x844 / 430x932; `SHOTS=<dir>` for screenshots). A native
  `<select>` must be `appearance: none` (WebKit draws it as a white box).

## Premium pass (Lab, branch `lab-premium`, 2026-11-17)

- **Never style a bare `header`.** The app bar is `.wrap > header`. Bare
  `header` rules (padding, the safe-area top in the last block, the For You
  hide, the artist-hero transition) also hit every `<header>` inside a view —
  the Arcade's `.arc-head` got the app bar's padding plus a second
  safe-area inset on iPhone (~90px of gap). Same family as the `.pp-hero`
  and Pro "wrap in a div" notes.
- **Typed answers, no suggestion lists**, in Daily Drop and RocketRun.
  Drop: `resolve()` in the Drop module matches against today's closed list
  (case, accents, punctuation, "the", edition tails, one/two/three typos by
  length, "Title by Artist", "Artist - Title"); a miss or a tie between two
  different records spends nothing and says so ("Add the artist").
  RocketRun: `resolveAnswer(text, facts, prompt)` in the rules file
  (self-checked): exact (article optional, title+artist, aliases) > typo
  (5+ letters, numbers agree) > prefix (6+ letters, half the title).
  Namesakes go to the one the prompt accepts, then MusicBrainz popularity;
  two different names equally close come back `ambiguous` and the box asks
  "Did you mean A or B?". The search still runs silently behind the typing
  (one MusicBrainz request a second), so LAUNCH usually finds it waiting.
  `rankAnswers` is kept (self-checked) but no longer drives any UI; `warm`
  is no longer called.
- **Today's question library was rewritten** (61 questions, one decision
  each, distinct options that survive the receipt). `node
  scripts/today.selfcheck.mjs` (in `npm run check`) enforces ids, 3–5
  options, lengths, banned words (aux, vibe, banger…), no emoji, and that
  every `OPT_FX` key is a real option. Changed meaning = new id.
- **The nav island** (`assets/nav.css` "THE ISLAND", scroll logic at the end
  of `assets/shell.js`): smoked glass with a hairline rim, the active pill
  carries faint record grooves in the place's hue (`--nav-glow`, written by
  `positionNavIndicator`), and the bar minimises (labels away, 10px lower,
  94%) while scrolling down. Never on For You, with the player bar or a
  sheet up, or with the keyboard; a new place always starts full. Only
  padding/opacity/scale/translate move, so the pill is never re-measured.
- Tests: `scripts/tests/premium.spec.mjs`; `rocketrun.spec.mjs` and the Drop
  test in `features.spec.mjs` now type and submit. Run Chrome specs here with
  `CHROME_PATH="C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"`.

## VINALL Pro (Lab only, 2026-11-16)

Reference: `VINALL_PRO_MONETISATION_STRATEGY.md` (in the `vinal` checkout,
untracked). Pro ships in a LATER iOS version; nothing here may reach
production until the current build is approved and the strategy's Phase 0
blockers (Vercel Pro, NC MusicBrainz ratings, RevenueCat) are closed.

- **Files.** `assets/pro-core.js` (pure arithmetic, `node scripts/pro.selfcheck.mjs`,
  in `npm run check`), `assets/pro.js` (`window.Pro`: `view-pro`, paywall
  `#pro-pay`, Pro looks, `decorateProfile`), `assets/pro.css`,
  `assets/pro-artists.json` (5.6k artist signatures, Wikidata CC0, built by
  `node scripts/pro/artists.mjs`; Wikidata keeps many names only as the `mul`
  label — query both). Tests: `scripts/tests/pro.spec.mjs`.
- **Licence rules, enforced in code and the spec:** no `<img>` of artwork on
  any Pro surface or the paywall (records are text, images are drawn CSS);
  analysis never reads the catalogue `genre` field (Apple metadata) — genre
  comes from Wikidata families; `Pro.surface()` is the app or the Lab host, so
  production web renders nothing; 13-17 accounts get no teaser; Pro grants no
  Discs/spins/picks.
- **Entitlement.** `20261116120000_pro_foundation.sql` (**applied to Lab
  only**): `pro_entitlements` (read own, no write policy, guarded), `is_pro()`
  (NULL → false), `pro_state()`, pinned `profiles.pro_until` and `pro_look`
  (`pin_pro_profile`: equip only while Pro, taking off always allowed).
  `supabase/lab/pro-mock.sql` adds `pro_mock_set(on, days)` — Lab only, the
  paywall's "Start Lab trial" button. Check: `scripts/sql-checks/pro-foundation.sql`.
- **Taste Type** axes are z-scores against FIXED priors (`ProCore.PRIOR`) —
  re-centre from real accounts once ~300 have 20+ albums. Signal uses
  community gaps (8+ records with 3+ raters) else Wikidata reach, and says
  which. Score history is SETTLED first (rows <30 min apart are one sitting:
  a slider drag writes a row per step).
- **Which artist** = genre .45 / era .25 / reach .15 / origin .15 minus half
  the similarity to the whole set's centroid; artists you rated 3+ records
  by are excluded. No fan-taste block yet (cold start, the card says so).
- **Monthly Pressing** is computed live from history (scores as they stood at
  month end), so past issues are repeatable. Not yet: stored snapshots,
  the 1st-of-month notification.
- **Design (redone 2026-11-17, owner's blue/purple direction; the brass
  stamp is gone).** Deep navy ground (`--px-0..3`) and ONE spectrum
  (`--px-iri`, blue → violet → orchid → ice) used for exactly four things:
  the silk ribbon (`ribbon()`, thin lines woven between two curves, ends
  masked), the PRO chip in the lockup (`lockup()`), the call to action,
  and the taste shape. Never on body text or as a card fill. The member's
  object is the membership card (`mcard()`); the taste shape (`print()`)
  is eight spokes, one per pole, drawn from `tt.axes` only; Taste Type
  progress is twenty ticks, one per album (`progress()`). Wrap Pro markup
  in `<div>`, never `<header>` (the global app-bar rule). Benefits are
  exactly three, said once in `BENEFITS`: Music DNA, Deeper stats, Profile
  perks. **Pro minigames are not built and must not be advertised** (the
  spec fails on "minigame" in the pitch) — that includes RocketRun, Bid
  Wars and the other free games, which stay free.
- **Purchase → activation.** `buy()`: a light crosses the button, then
  `purchase()` (the Lab mock; StoreKit/RevenueCat goes there and must
  resolve `{ok}` only after Apple confirms, `{cancelled}` or `{error}`),
  then `load(true)`; only `pro_state().pro === true` starts `activate()`.
  Failed or unconfirmed: a message, nothing charged, no celebration.
  `activate()` (Web Animations, ~4.7s, Skip/Escape/Continue): dim → a point
  of light → the silk draws → lockup → line → the card rises, then FLIES
  into `.pm-top .px-mcard` on the Pro page, which is rendered under the dim
  (swapped only once the screen is dark). Reduced motion: fades in place.
  A 9s guard always removes the overlay. Plays once per purchase, never on
  opening the page; Restore never celebrates. Lab test controls (the "no
  payment" note, End it) only with `?lab=1`; `Pro._endLab()` for tests.
  `RECORD=<dir>` in pro.spec.mjs writes 30fps frames of the whole sequence
  (virtual timers, stepped animations: live recording drops frames).
- **Where Pro appears:** `view-pro` (free = landing from your own data,
  member = card + DNA / Stats / Looks tabs + membership), `#pro-pay`,
  `#pro-act` (the activation), PRO badge and a spectrum ring (`pro-ring`,
  only with no vinyl look and no Shop frame) on profiles, PRO MEMBER in
  place of the tagline in the Home brand header (`paintBrand`), `#set-pro`
  in Settings (a small card: plan, renewal, manage, restore), the Music DNA
  entry on About You, `#pro-shelf` in the Shop, and
  two Discover prompts (inside Discover's caps). Members never see an
  upgrade prompt; 13-17 accounts never see promotion. `Pro.onView(mode)` is
  called from setMode. Replay's free archetype scene was renamed from
  "Music DNA" to "Your archetype" so the paid name is not ambiguous.
- **One Taste Type everywhere:** `typeNow()` (Wikidata set + community
  scores, cached per crate state); `quickType()` reads the cache. Never
  compute a type with different inputs on another surface.
- **Next phases:** (2) Compatibility+, identity card (canvas, no sleeves),
  Pressing snapshots + local notification; (3) RevenueCat + Edge Function
  webhook replacing the mock, Restore, deletion warning, Terms/Privacy v2;
  (4) Rarity Index, fan-taste block, Read My Mind / Six Degrees.
## 1.1 sprint (`dev/1.1`, from the submitted 1.0 (2) source, 2026-11-17)

Branched from `origin/main` (build 1.0 (2) + the Apple artwork fix), NOT from
`lab`: Lab carries VINALL Pro (mock entitlements, some uncommitted) and lacks
the last release fixes. Nothing here is pushed or deployed.

- **For You never re-deals a rated song.** `isRated()` in the ForYou module
  checks three keys — the old `norm(artist)|norm(title)`, the folded title +
  first artist (`likedFold`, which now also drops an unbracketed "feat." tail
  and a leading "The"), and the track id — and rebuilds its set whenever
  `loadSongs()` returns a new object, so ratings made elsewhere count at once.
  The old check missed every feature/duet (album pages store the full credit)
  and every pre-catalogue-move title. `v11.spec` seeds that case.
- **Rate "+" lens**: the fill is a `::before` (opacity + scale), the plus turns
  on `rotate`, the pill under Rate changes only `box-shadow`. A background swap
  cannot interpolate and the phone rule had replaced the lens's transition list.
- **Home**: with the favourite-artist strip showing, `header` drops its own
  status-bar padding (`artist.css`); it was ~59pt of nothing on a notched phone.
- **Apple footer credit** gets its own centred line (`apple.js`).
- **RocketRun**: v2 prompts from `ANCHOR` (day 2512); earlier days keep v1 and
  are frozen in `rr_days` anyway. 25 templates, tiers easy→hard, chained days
  (no template two days running, one concept per day, no family twice in a
  row), self-checked over ten years; `rocketrun.answerable.mjs` passes against
  live MusicBrainz. Flight is 2.4–3.1s ease-out (was 8.6–14.6s smoothstep).
  "Early estimate" is gone: under 30 other players the reveal says nothing.
  Ligatures off in the pixel font ("first" drew as "Arst"). The answer list
  narrows locally while MusicBrainz answers.
- **Responsiveness**: Community keeps a feed under 5 min and refreshes behind
  it; own profile persists (`crate_prof_cache_v1`) and re-reads after 30s, a
  follow no longer wipes it; lore and Your listening paint before re-reading;
  Home's artist strip reuses the profile copy; the games' Popular chart is a
  3-day device cache warmed on Arcade entry; badge counts are debounced off
  the tab switch; Rate tab skips identical rebuilds.
- **Referrals**: invite/share links are built on www (the apex never opened the
  app: it 308s and iOS ignores redirects for universal links), the AASA claims
  `?ref`, `?album`, `?u`, `?groove` (takes effect for installed builds once
  www is deployed), and Reach takes a code by hand in an account's first 14
  days — `referral_claim` already validates it. Deferred deep linking through
  an App Store install is not possible without a third party; not attempted.
- `20261117120000_challenge_respects_blocks.sql` (**NOT APPLIED**): a Bid War or
  Cover Fire challenge cannot reach somebody who blocked you. Checked on Lab in
  a rolled-back transaction: `scripts/sql-checks/challenge-blocks.sql`.

## The Apple build — `Rights.ON` (Lab, 2026-11-13)

App Review rejected 1.0 (5.2.3, 5.2.1, 2.5.4). Status and the open items are in
`APPLE_REVIEW_FIXES/IMPLEMENTATION.md`; the research is beside it.

- `assets/apple.js` (loaded right after `Native`) defines `window.Rights`. ON in
  the native app, OFF on the web; `?rights=apple|deezer` overrides per device.
- It answers `/api/catalogue` and `/api/preview` **on the device** from Apple's
  iTunes Search API, in the routes' own shapes. Never move those calls to
  Vercel: Apple allows ~20 a minute per IP. `chart-artists` alone goes to the
  server (`source=apple`), because Apple's RSS feed sends no CORS header.
- Apple ids are `am<digits>`. Any other id resolves by name (trap 4). Caches
  that held Deezer responses have Apple-build twins (`spc-am1:`, `ap2:am1:`,
  `amc:`, `fy_chart_am1`, `crate_fy_stash_am1`): a new cache of catalogue data
  needs the same split.
- Apple's terms: art and previews only to promote the record, next to the
  unaltered badge (`/assets/apple-music-badge.svg`, from Apple's marketing
  tools), previews "provided courtesy of iTunes", streamed only, **never in a
  game**. So: no sleeve inside any game sheet, no blurred or altered copies of
  a sleeve, never decode or download a preview. Recall, Guess the Cover and
  Cover EXTREME are off (`Rights.gameOff`).
- No Deezer image is ever requested in this build: a MutationObserver swaps a
  Deezer src for `/assets/sleeve-blank.svg` before it loads.
- `scripts/tests/rights.spec.mjs` covers it.
- **VINALL Value replaced kworb for both builds** (`api/_streams.js`): Wikipedia
  readers of the album's article over 12 months (CC0) plus up to +20% for
  raters here; `priceFromValue` (a curve: 200 up to ~300,000 for Thriller, no cap to tie at). It is
  not streams and the UI must never call it streams. `album_plays.source` is
  `vinall-value`; a `kworb` row is never read. The Spotify-import matcher lives
  in `assets/match.js` (the app runs it against Apple; `api/_match.js`
  re-exports it). `scripts/backfill-apple-art.mjs` rewrites stored Deezer
  sleeves (dry run by default; production needs approval and a backup).

## OG numbers (Lab, 2026-11-13)

`og_numbers` (n 1-999 primary key, user_id unique, ON DELETE SET NULL) is the
authority; `profiles.og_number` is a copy pinned by `pin_og_number` (always the
table's value, on insert and update, whoever writes). `og_assign()` takes an
advisory lock and issues max(n)+1, so a deleted account's number is retired,
never reused. Assigned at signup by `og_on_signup` on auth.users, which
swallows its own errors: a number is never worth a failed signup. Backfill is
oldest `auth.users.created_at` first, id breaks ties, idempotent. Each person
reads only their own row (the number is public through the profile). #1000+
get the plain OG badge. Shown as `.ogn` beside the OG badge (`badgeHtml`) and
in the tutorial's username beat. Every signup takes a number, test and spam
accounts included. Check: `scripts/sql-checks/og-numbers.sql`.

## RocketRun clock and answer box (Lab, 2026-11-13)

- **30 seconds a prompt, owned by the server.** `rr_open_q` starts a question's
  clock the first time it is opened and only reports what is left after that
  (refresh, background, second device). Answers are judged on when the request
  ARRIVED (`p_received`, stamped first thing in the route), +2.5s grace, so slow
  validation never costs anyone. An answer to a question never opened is
  refused with `not_open` (and opens it); the client retries once. Anything
  left open is passed for 0 m by the next read (`rr_expire`), marked
  `timed_out`. `TIME_LIMIT_MS` in the rules file mirrors `rr_limit_ms()`.
- **The answer box never submits by itself.** `rankAnswers` (rules file,
  self-checked): exact matches first, five rows at most, a clear favourite is
  PICKED and shown under the box with artist and year (its spelling corrected
  only when the difference is case, accents or punctuation), namesakes with no
  favourite are left to the player, a near-spelling is offered as "Did you
  mean". Enter sends only an answer already chosen and on screen.
- `op:'warm'` looks the chosen MBID up while the player reads it, so the answer
  is judged from `rr_entities`. Both warm and answer spend an attempt BEFORE
  any MusicBrainz call (150 a day). Artist lookups for an album only when the
  prompt asks about the artist (`enriched` flag on the cache row).
- Small text is IBM Plex Sans (`--read`), 13px or more; Pixelify stays for
  headlines, numbers and buttons. Grades read COMMON → MYTHIC, like the Draw.
- MusicBrainz rating counts (the cold-start prior) are CC BY-NC-SA, not CC0.

## Lab grants (2026-11-13)

Restoring production's dump into the lab project left anon/authenticated with
EXECUTE on functions production keeps service-only (`war_award`,
`collection_buy_from`…): default privileges granted it at CREATE and the dump
only revokes from PUBLIC. `supabase/lab/fix-function-grants.sql` restores the
dump's grants (applied). Production's dump shows no such grants; confirm with a
read-only `has_function_privilege('anon', …)` before relying on it.

**Migration order for production** (after a backup and approval):
`20261113120000_moments_apple_ids`, `20261113140000_vinall_value`,
`20261113160000_rocketrun`, `20261113200000_og_numbers`,
`20261113210000_rocketrun_timer`, `20261113220000_rocketrun_og_hardening`.
Not `supabase/lab/*`.

## RocketRun (Lab only, 2026-11-13)

The daily music run, first card in Arcade → Featured. Five prompts a day, the
same five for everybody (UTC day, numbered like `game_bests.day`), answered
from the **whole MusicBrainz catalogue** (core data CC0). No artwork, previews,
lyrics or Deezer/Apple/Spotify data anywhere in it, so it is safe in the Apple
build (`Rights.ON`) and is not gated by `Rights.gameOff`.

- **Files.** `arcade/rocketrun/` is the Codex prototype's renderer kept whole
  (`world.js`, `pixels.js`, `audio.js`, `style.css`, art, Pixelify Sans under
  OFL) as plain ES modules, framed same-origin by `assets/rocketrun-host.js`
  (card, `#rocketrun-sheet` `.modal`, `RocketRunHost.open/close/note`). The
  frame is created on open and removed on close, which stops the render loop
  and the sound. `assets/rocketrun-rules.js` is the ONE rules file: prompt
  templates, `questionsFor(day)`, `evaluate(prompt, facts)` → true/false/null;
  the game and `api/rocketrun.js` both import it. `app/scripts/sync-web.mjs`
  copies `arcade/` into the binary. Art was downscaled (nearest neighbour) to
  640px: it is drawn at 320.
- **The judge is the server.** The browser searches MusicBrainz itself (CORS
  open, one request a second per device; release groups ranked by MB score
  plus a log of the release count so famous records lead) and sends only an
  MBID. `/api/rocketrun` (route 12 of 12 — the Hobby cap is now FULL, trap 11)
  verifies the JWT, spends an attempt (`rr_attempt`, max 150 a day), looks the
  MBID up (cached 30 days in `rr_entities`), evaluates the stored prompt and
  only then calls `rr_submit` (service role only). `null` (MusicBrainz has no
  date/country) is never scored as wrong.
- **Rarity** is the share of OTHER players who gave that answer to that prompt
  that day, smoothed toward a prior from MusicBrainz rating votes (`rr_prior`,
  20 pseudo-players), frozen at answer time. `rr_grade`/`rr_gain` decide;
  `GRADES` in the rules file mirrors them for display. Under 30 other players
  the reveal says "Early estimate".
- **One run a day**, answers in order, no repeats (`rr_answers_once`), pass for
  0 m, "missing from the catalogue" reports into `rr_missing` (10/day). The
  fifth answer files `game_bests` (day and best-day, `rocketrun`/`daily`, score
  = metres) and pays 1,600 Discs once through `game_awards.rocketrun` (so the
  "Play a minigame" mission and XP see it). A run open at midnight can finish
  until 02:00 UTC.
- `supabase/migrations/20261113160000_rocketrun.sql` — **applied to lab** and
  recorded. No write policies on any `rr_` table (guarded); FKs cascade from
  `auth.users`, so no `delete_my_data()` entry.
- Flight Lab (developer controls) only with `?lab=1`.
- Tests: `node scripts/rocketrun.selfcheck.mjs` (in `npm run check`),
  `scripts/tests/rocketrun.spec.mjs` (mocked UI), and two that need the LAB
  keys in the environment and refuse any other project:
  `scripts/rocketrun.route-test.mjs` (route + DB, throwaway accounts) and
  `scripts/rocketrun-live.mjs` (real browser, real MusicBrainz, screenshots).
- Known limits: the Boards "today" tab uses the local calendar day while runs
  use UTC, so in BST it lags an hour after midnight; server-side MusicBrainz
  lookups share Vercel's IP at ~1 a second (cached per MBID).

## The redesign (Lab only, 2026-11-08)

Five places: **Home, Discover, Rate, Arcade, Profile**. Every old view still exists with its id and render function; `assets/shell.js` decides which place each belongs to (`NAV_GROUP`, read by setMode through `navTabFor`), draws the segmented bars (Discover: For You / Community / Moments / People; Profile: see the polish pass below; Ratings has Albums / Songs / Liked) and the back bar on pushed pages (Achievements, Music Passport, Your music, Replay, Bid Wars, Grooves). `assets/shell.css` is the design-system layer and loads last.

- **Search lives in Rate.** The `.search-block` node is moved into `#rate-search-slot` at boot, listeners intact. A result opens the rating sheet (`RateSheet`, `#rs-modal`) rather than the album page; every save is `saveAlbum()`. Keyboard Enter still opens the album page.
- **The brand header is Home-only** (`body[data-section]`). Shop and the Discs balance are on Profile (chip + More list); Settings is Profile's gear; the avatar menu is hidden.
- Nav hues are keyed by `data-mode`, not `nth-child`. `body[data-place]` sets `--section` per place.
- `scripts/tests/redesign.spec.mjs` covers place mapping, bars, back bars, Rate search -> sheet -> saved rating, and a faked signed-in profile. `SHOTS=<dir>` writes screenshots.
- `splash-flight: lands on the mark when the page scrolls mid-flight` fails on the pre-redesign Lab too; not caused by this.

## Lab polish pass (2026-11-10)

- **Profile sections are Account / Ratings / Records / About You / Shop.** Shop and About You are segments, not pushed pages. Music Passport and Achievements are pushed pages under About You (rows at the foot of About You; Passport is also a row at the foot of the Shop). Extra pages live in the header's **More** menu (`#pt-menu`, `Menu` in shell.js), not a list down the page.
- **Each nav place is a stack.** `Shell.lastIn(place)` returns the last view inside it; a tab tap goes there, tapping the current place goes to its root and the top. Somebody else's profile and album pages are never remembered.
- **Scroll memory** saves as you scroll (`_viewScroll`) and holds the view at `min-height` on return so a late-rendering view cannot clamp the restore. For You saves its own scroller on `leave()` and only rebuilds after 15 minutes away (it was rebuilding 10s after leaving).
- **History has one path:** `histPush` / `histReplace` stamp `idx` and queue anything written while a sheet's close is still consuming its entry. `navBack(fallback)` goes back when `idx > 0`, else to the parent. `replaceState(null, …)` is gone (it wiped the entry's view, so Back did nothing). The album page's Back used `lastListMode` (only home/albums/songs) — that was "Back goes to Home".
- **Nav:** spring pill (`linear()` with a cubic fallback, `nav-ready` stops a slide on first paint), a glass plus for Rate, a controller for Arcade, `assets/nav.css`. **Badges** (`NavBadges` in shell.js): Home = missions done and unclaimed (from `daily_missions_status`), Arcade = today's Recall / Daily Drop (both puzzles) / Earworm / Today's Ten not yet played and unlocked, Profile = album milestones plus discographies (tracklist already cached) reached and unclaimed.
- **Arcade is the production layout again** (marquee, Featured / Party / Daily / Quick play); shell.css no longer restyles it.
- **Community** (`#crate-feed`) is a 3-across grid; a tap MOVES the card node into `#cf-sheet` and back on any close, so its controls keep their listeners.
- **Favourite artist** is a ~100px strip. Covers are the artist's studio albums ordered by Deezer's per-release `fans` (now carried by `/api/catalogue` and `fetchStudioAlbums`; `vinall_studio_gen` 3 clears older cached lists), EPs last; no fan data → your top-rated of theirs.
- Discover's controls are one stack; `fitFeed` measures it into `--fy-ceil` so the sleeve always clears it.
- `scripts/tests/labpolish.spec.mjs` covers all of the above.

## Sign-up and login are the one screen that must never be wrong

This is the first thing anybody who isn't already a user ever does. A bug here
doesn't cost one feature, it costs the account that was never created. The
standard is higher than everywhere else in the app: no misleading message, no
visible stutter, no silent dead end. Treat this as a standing requirement on
every change that touches `#auth-modal`, `submit()`, `wireSocialAuth()`, or the
`visualViewport`/`--kb` keyboard handling — not a one-time pass.

Found and fixed on 2026-11-02, both worth not re-shipping:

- **Signing up with an email that already has a confirmed account told the
  person to "check your email to confirm."** Supabase's `signUp()` doesn't
  error on this — it deliberately returns a fake-success user object with an
  empty `identities` array, to stop a stranger learning which emails are
  registered. No email is sent. The fix checks `identities.length===0` and
  switches straight to the login view with the email prefilled and an honest
  "an account with this email already exists" message. **Any code touching
  `signUp()` has to keep checking this**, because the happy-path response
  shape is indistinguishable from a real new signup unless you check it.
- **Focusing the email/password field stuttered for a split second** —
  visible in a screen recording as the field briefly sitting half under the
  keyboard's QuickType/Passwords bar. The keyboard's own slide-up animation
  and the field's `scrollIntoView({behavior:'smooth'})` were two independently
  timed animations stacked on top of each other. Changed to
  `behavior:'auto'` (instant) so the field snaps to its final position in
  sync with whichever keyboard frame triggered it, rather than racing it.
  **Stacking a second animation on top of the keyboard's own is the trap** —
  see `--kb`'s own comment block for why the keyboard's timing can't be
  predicted or smoothed from JS.
- **The login sheet didn't resize for the keyboard at all on a real device,
  inside the native app** — the email field sat under the keyboard,
  password inaccessible, confirmed from a screenshot. The existing
  `keyboardWillShow`/`keyboardDidShow` window listeners (added because
  `Keyboard.resize:"native"` shrinks the webview itself, so `visualViewport`
  and `root.clientHeight` shrink together and `--kb` always computes to
  zero in this mode) were toggling the `kb-up` class but then calling
  `apply()`, which recomputes `--kb` from that same always-zero math —
  so `--kb` itself never actually moved, no matter how often it re-ran.
  Fixed to read `--kb` straight off the event's own `keyboardHeight`
  instead, which is the one number in this mode that's actually correct.
  **Superseded the same night, measured on an iPhone 13 Pro**: with
  `resize: "native"` plus that fix the sheet was lifted TWICE (webview
  shrink + `--kb` padding) — off the top of the screen, back, off again,
  landing ~800ms later. See the next entry.
- **The app's keyboard is one source now (2026-11-02).** `Keyboard.resize`
  is `"none"`: the webview never shrinks, and `keyboardWillShow` (which fires
  before the keys rise) sets `--kb`, `--vv-h` and `kb-up` once; sheets,
  `.onb` and `.sc-panel` transition to it over .25s so they move with the
  keyboard (`html.is-native` rules in interactions.css). The viewport
  handler publishes only `--app-h` in the app. While the keyboard is up and
  a sheet is open the BODY IS PINNED (`position: fixed`, reading position
  restored on hide), because WebKit otherwise scrolls the document to show
  the field — 245px in Recall, which slid the sheet off the keys. Never
  `scrollIntoView` there: it scrolls every ancestor, the page included;
  `revealField` scrolls only the field's own scroller. Recall has a compact
  `body.kb-up` layout in games.css so a round fits above the keys with no
  scrolling — **a game sheet must never scroll while typing**; give any new
  one the same treatment and measure it on a device.
- **Google sign-in is off everywhere** by the owner's decision (`OFF` in
  `wireSocialAuth`); Apple and email only.
- **Confirmation emails must open the app.** `Cloud.init` verifies a
  `?token_hash=…&type=signup` link with `verifyOtp` and signs the person in
  where they tapped it. The AASA claims ONLY URLs carrying `token_hash`, and
  only on **www** — the apex 308s and Apple does not follow redirects for the
  AASA, so a template on `{{ .SiteURL }}` (the apex) can never open the app.
  Templates and the remaining steps: app-store-submission/UNIVERSAL-LINKS-SETUP.md.

Before shipping any change near sign-up: actually try signing up with an
email that's already registered (confirmed and unconfirmed), try it with the
wrong password, try it with the keyboard up on a phone, and watch for any
message that could be false. "It still works" is not the bar — "nothing it
says or does could be read as a lie, and nothing visibly stutters" is.

## Prelaunch polish (2026-10-11)

See `PRELAUNCH-AUDIT.md` for the local regression suite and verification limits.
The initial audit was development-only. The owner subsequently approved pushing
and releasing the tested changes on 2026-10-11. Keep live Supabase data unchanged:
this release has no migration or backend data operation.

`assets/interactions.css` and `assets/interactions.js` hold the shared interaction
polish. They load after the established stylesheet/markup; keep safe-area rules
intact. Page transitions are opacity-only: even a small whole-view transform
changed fixed containing blocks and reproduced WebKit clicks landing on a
different element on release. Use the existing game-specific motion for games.
The launch requirement respects reduced motion, including ambient animation;
this supersedes the earlier policy that kept small ambient motion running.
Mandatory For You snapping stays enabled in reduced mode.

For You desktop detection uses primary fine pointer + hover, independently of
viewport width. Wheel is suppressed only there; touch stays native. Playback
settles against the feed scroller, and keyboard targets skip intermediate posts.
Never replace pan-y on its range with pan-x: that blocks vertical swipes. Pointer
cancellation restores the value changed tentatively at touch-down.

The browser Supabase bundle is now pinned at 2.117.3 with its hash in index.html.
2.45.4 reproduced an unhandled Navigator LockManager error in Firefox. Browser
icons now derive from the owner's supplied official logo, not the earlier
generated store mark. Native store icons remain separate assets.

Tooling is under `scripts/`, excluded from Vercel output. No root package.json,
new serverless route or schema change was added. Run `npm run check` and
`npm test` from scripts/ for the reproducible local audit.

Album-ranking web app (renamed from Vinal to VINALL), live at https://vinall.xyz.

**The domain was `wildcrate.xyz` and is now `vinall.xyz`.** One wrinkle that is not
cosmetic: **the apex 308-redirects to `www.vinall.xyz`, and a CORS preflight may not
be redirected.** Several `/api/*` routes carry an Authorization header, which forces
one — so `Native.api` is `https://www.vinall.xyz` while `Native.site`, which only
ever goes in front of a human, is the apex. Measured: `OPTIONS /api/collection-buy`
is a 308 on the apex and a 204 on www. Get that the wrong way round and every
authorised call from the native app fails while the plain GETs carry on working.

`app/capacitor.config.json` still carries `appId: xyz.wildcrate.vinall`. Left alone
deliberately: an appId is the app's identity in both stores, not a URL, and changing
it is a decision rather than a rename.

## Shape

Zero-config Vercel deployment — there is no build step and no `package.json`.

- `index.html` — the entire front end, one large file (~540KB). Vanilla JS, no framework.
- `api/*.js` — Vercel serverless functions, auto-detected from the folder:
  - ~~`app-token.js`~~: **removed 2026-10-16.** It handed a working Spotify Client
    Credentials token to any caller, and nothing used it. `_streams.js` mints its own
    token server-side for stream valuation
  - `bid-war-create.js` — Bid War creation, both modes
  - `album-streams.js`, `_streams.js` — stream valuation (kworb). `?albums=a,b,c`
    batches up to 12, sharing one artist cache across the batch
  - `album-market.js`, `_discogs.js` — market valuation (Discogs)
  - `preview.js` — 30-second preview clips for one album, from Deezer (which sends
    no CORS headers, hence a route), edge-cached a week. This is what VINALL's own
    player plays — see **Playing a track**
  - `catalogue.js`, `_artists.js` — the Deezer catalogue, wearing Spotify's response
    shape. `_artists.js` is the reusable identity/classification utility every
    discography goes through — see **The artist utility**
  - `delete-account.js` — in-app account deletion

**There is no Spotify user login.** Accounts are Supabase email/password. `api/login.js` and
`api/callback.js` existed for a Spotify OAuth flow that nothing ever called — `login()` was
never invoked from anywhere — and its leftover client half fired a request to `/api/token` on
every single page load, which 404'd. Both routes and that code are gone. A useful consequence:
**the 5-user Spotify Development Mode cap does not limit who can use VINALL**, because no user
ever authenticates against Spotify. Only the app owner's credentials are involved.
- `assets/`, `dither-frames/` — static media
- `supabase-migration-discs.sql` — loose schema SQL (see Database below)

**Those migrations have all been applied** — verified against production on
2026-09-22 by probing for the functions and rows each one creates, not by
remembering. What the paragraph below describes is therefore the *old* state; it
is kept because the degradation rule it states is the one to design to, and
because the next unapplied migration will put the app back in exactly it. The
ones named were:
`..._20260921100000_spin_tier_payouts.sql`, `..._20260921120000_suggestions.sql`,
`..._20260921140000_xp_from_everything.sql`, and whatever has landed since. Every
client-side feature that depends on them degrades rather than breaking — the
suggestions sheet says it is not switched on, `xp_bonus` reads as 0 and the level
behaves exactly as it did, and the Draw keeps its old payouts — so the app is
shippable before they land and better after.

**`index.html` is ~1.5MB now, not 540KB.** The number above was stale for a long time
and is worth keeping honest, because it is the argument for every decision about
what goes in it: the stylesheet alone is ~286KB, and the three static game tables
everybody assumes are the problem are 65KB between them.

Data comes from the Spotify Web API; user data is stored in Supabase.

## The spine — score history, and why everything hangs off it

VINALL had two economies running in parallel and only one of them was about music.
There was the Disc economy — play games, earn currency, buy cosmetics and records —
which is generic and could belong to any app. And there was the meaning economy —
rate, answer, remember, collect — which is the differentiated one and was
underdeveloped and disconnected. Lore answers went into a table and never came back.
The Crate was a feed with hearts on it. Level was lifetime Discs, which measures how
much of the app you have used rather than how deep you have gone.

The thing this app can know that nothing else can is **how your opinion of a record
moved**. Spotify knows what you played. Every rating site knows what you think today.
Only this one can know that you gave Blonde an 82 in March and a 94 in September.
That fact can only be earned by time, it compounds the longer an account runs, and it
is what makes a VINALL account expensive to walk away from. So it is the spine, and
four features read from it.

### `history[]` and `ratedAt` on every rating

`pushScoreHistory()` in `saveAlbum` / `saveSong`. One entry per *distinct* score,
oldest first, current last, so `[0]` is the first thing you ever thought and the last
is what you think now. A re-rate to the same number is not a change of mind and writes
no row — it still stamps `ratedAt`, because that field answers "when did you last look
at this". Capped at 24, and the cap drops from the **middle**: the first opinion is the
origin of the story and the recent ones are the live part, so neither end is ever the
thing thrown away. `scoreMove(item)` is the read side and is on `window`.

This is local data riding the existing `app_state` mirror, so it needed no migration.

**It also exposed a real sync bug.** `mergeItemMap` resolved per item on `savedAt`,
which is the moment a record *entered* the crate and never moves again. For any record
rated on two devices the two timestamps were identical, the `>=` sent the tie to local
every time, and **a re-rate made on another device could never come down**. Re-rating is
the whole point of score history, so that had to stop being true: the merge resolves on
`max(ratedAt, savedAt)` now, and an item written before `ratedAt` existed has none and
falls back to exactly the old behaviour.

### Second thoughts (Today)

`findSecondThoughts()` + `rethinkCard()`. An album whose last look was six months ago
gets a card that says "You gave this 82 in November 2025" with a slider on it. The save
button carries the verdict rather than the word "save" — *Still 82* until you move it,
then *Make it 95* — so the control reads as one sentence and there is no way to move the
slider and not notice you had not saved.

Both answers are worth having: "still 82" is a fact about you and so is 82 → 95.
Answering either way stamps `ratedAt` and buys six months of quiet.

Six months is the floor deliberately — any sooner and it is a nag about a record you
have barely lived with. **These are claimed before the ask pool**, for the same reason
receipts are: `findAnyRated` puts every rated record in the ask pool, so a filter
running afterwards finds every id already taken and shows none of them. That is exactly
how the first version of this shipped and showed nothing.

This is the strongest return-driver in the product and the only card in the stack that
cannot be built on a first visit.

### The Crate: a stance, not a like

The heart is gone and **nothing took its slot**. A like on a rating is agreement with a
*person*, not with an opinion — it cannot disagree, it cannot be uncertain, and it can
be given by somebody who has never heard the record. The unit this app already thinks in
is a score out of 100, so that is what a response is: you answer somebody's 93 with your
own number, and the gap between them is the interaction. The card then reads
`You 62 −31`.

- **The spread.** One dot per score anybody has given that record, on a 0–100 track,
  the poster's filled in their own score colour and yours ringed. Two ratings is the
  floor — a single dot is not a spread, it is the post again. `Cloud.fetchAlbumScores()`
  gets the lot in one round trip, because `crate_feed` already holds exactly one row per
  person per album; it needs no session, since a record dividing people is worth seeing
  logged out.
- **"Not heard"** is the honest answer to a stranger's opinion and the one the heart
  could not express. It goes to a **shortlist** (`crate_shortlist_v1`, in `SYNC_KEYS`,
  merged with the same per-item rule as ratings), which turns the admission into the only
  genuinely useful thing it could be: a queue of records somebody you follow rated highly
  enough to post. Rating one takes it off, so the list empties by being used.
- Answering **builds your own crate** — the score is a real rating, with history. That is
  the elegant part: engaging with somebody else's opinion is how your library grows.
- Comments stay. Discussion was never the problem.

`feed_likes` and `Cloud.toggleLike` / `fetchLikes` are left in place and unused, parked
the same way market-mode Bid Wars is.

One trap worth not repeating: the first version of `commitCall` asked Spotify for the
album's `artistId` in the background, because a feed row does not carry one. A failed
catalogue call runs `showGate()`, so **an optional enrichment put a "can't reach Spotify"
banner across the page because somebody answered a card**. It takes the id from another
record by the same artist in your crate now — free, offline, right nearly always — and an
absent id costs that record a place among the recommendation seeds and nothing else,
since `artistStats` skips a blank id rather than lumping them together.

### Depth replaces Level as the headline

**Superseded on screen (2026-10-13)** by the six-dimension Depth in `assets/taste.js` —
see **You: Taste Match, Depth, About You, Your music**. The deep-cut module below is
still defined (`window.Depth`) and is what renders if `you.js` fails to load; the
rules about not publishing it and not gating anything on it carry over unchanged.

**It was called Standing and the rename is real, not display-only** — `window.Depth`,
`#stat-depth`, and the profile heading. A *standing* is a position in a league: it
implies other people and a table to be above them in, and this number is private,
local and shown on nobody else's profile. What it measures is how deep your
relationship with a record goes, and its unit has always been the **deep cut**.
The tier ladder is untouched.

Level is `lifetime_xp`, which is every Disc ever earned. It rises fastest for somebody
grinding minigames and barely moves for somebody quietly building a serious crate, which
is the opposite of what this app is for. It is **still there**, unchanged, on the profile
as a statistic. What leads is Depth.

A record earns depth by having more of *you* attached to it:

| | |
|---|---|
| scored it | 1 |
| wrote a note on it | +1 |
| answered a question about it | +1 |
| own it | +1 |
| changed your mind about it, 30+ days apart | +2 |
| held it 90 days | +1 |

Three points makes a **deep cut**. You cannot get there by rating faster — rating is one
point — and you cannot get there in an afternoon, because the two-point ingredient needs a
month to pass between two opinions and the one-point one needs ninety days on the shelf.
Tiers roughly double: Listener 0 / Crate Digger 3 / Selector 10 / Collector 25 / Curator
60 / Archivist 130.

The profile block **prints the rule**. A ladder whose steps you cannot see is a ladder
people climb by accident, and this one is trying to say what the app thinks is worth
doing.

It is computed from local data, so it is yours and is not shown on anybody else's
profile. Publishing it would need a `profiles` column and a `pin_profile_economy` change
— and a number people can compare is a number people optimise, which is the failure mode
this replaced. If it is ever published, publish the tier name and not the count.

`Depth.get()` reads `CollectionWorth.mine()` and `VinallLore.items()`, two small
synchronous accessors added for it; both return empty until their owners have loaded,
which degrades the number rather than breaking it.

### The Collection carries its provenance

Price says what the world thinks. The provenance line is the only thing on an owned card
that is about you: *Held since Feb 2026 · you gave it 93 ↑15 from 78*. A record you own
and have **never rated** says so and is tappable — it is the one state on that page worth
acting on, and a shelf full of records you have never had an opinion about is a portfolio
again.

Four shelf orders, because a shelf you can only sort by price is a portfolio: Value,
Longest held, Your rating, Grown on you. Both helpers are wrapped in try/catch and fall
back to returning nothing and to the original order — they are ornaments on a card, and an
ornament that throws would take the whole shelf down with it.

### Taste match — the one number that is about two people

Everything else on a profile describes one person. This is the only thing in the app
that describes a pair, and it is the thing a rating site can compute that a streaming
service cannot: two libraries of scores out of 100 over the same records.

**Overlap is not agreement**, which is why this is not "artists you both like". Two
people who both own Blonde have told you nothing. Two people who scored it 94 and 51
have told you everything. So the match is about the distance between the numbers and
nothing else.

**The measure, and why it is not `100 − average gap`.** That arithmetic flatters
everybody: ratings cluster in the 60s to 90s, so two strangers already "agree" to about
85% and the number means nothing at 88. Instead the gap is measured against what
coincidence would have produced — `chanceBaseline` is the mean distance between your
scores and theirs *paired at random*, the gap two people with exactly your two rating
habits would get by luck:

```
edge  = 1 − (actual mean gap / chance baseline)
match = sqrt(edge)
```

100% is identical opinions, 0% is no better than coincidence, and both are true of
`edge` before the square root. **The square root is presentation and is admitted as
such in the code**: `edge` alone is unusable as a gauge, because two people who
genuinely share a taste still land near 0.3, so a raw scale reports nearly every real
pair between 0 and 30 and the feature reads as broken. The curve spreads the range
people actually occupy and moves neither anchor. Verified against synthetic libraries:
identical 100, near-twin 95, close 78, similar 43, unrelated 0, inverted 0.

Two corrections that matter more than they look:

- **`FLOOR` (14) stops the denominator collapsing.** Somebody who scores everything
  between 70 and 90 has a tiny chance baseline, and dividing by it would punish a
  narrow rater for being consistent.
- **`chanceBaseline` strides rather than samples.** A match that came out 74% and then
  71% on the next render would be read as a bug, and that reading would be correct.

**Five shared records minimum.** Four is a coincidence with a percentage printed on it.
Below the floor `compare` returns `enough: false` and every caller says how many are
missing instead of inventing confidence. Above it, the chip prints the shared count
beside the percentage and greys out below twelve — 91% on six is a rumour and 74% on
ninety is a fact, and a chip that hides which one it is teaches people to trust the
wrong number.

**The percentage is never alone.** A number with no evidence under it is a horoscope.
Under it: the records you are furthest apart on, the ones you are dead on, and the ones
they rate highly that you have never heard — which go straight to the **shortlist**,
the same place "Not heard" goes from a Crate card, carrying *why* ("charlie gave it
94"). That last list is the point of the whole block: the reason to follow somebody
whose taste is not yours is the records you would never otherwise reach.

One bug found while building it: the first version only printed disagreements of ten or
more, so a **well-matched pair got a percentage with no evidence under it at all** —
exactly the horoscope the design was meant to avoid. The widest gap now always renders;
the floor only trims the second and third rows.

Where it appears, all from one primitive:

| surface | source | cost |
|---|---|---|
| somebody's profile | the `ratings` rows already fetched to draw their grid | none |
| People, ordered by it | `Cloud.fetchScoresByUsers` | one paged trip |
| username search result | same | one trip |
| the poster on a Crate card | same | one trip per page of feed |
| Groove members | same | one trip |

A 45 from somebody you agree with nine times in ten is different information from a 45
by a stranger, and a Crate card had no way of saying so. Grooves have promised "see
everyone's taste" since they shipped and listed names.

**Privacy.** The profile block computes from `fetchUserRatings`, so it inherits that
query's RLS: somebody with private rankings returns nothing here for the same reason
their grid is empty. The batched path reads `crate_feed`, which is public — posting is
public and the spread already renders every score — so it is gated in the client on
`ratings_visibility === 'public'`. Scores being public one at a time is not the same as
consenting to a portrait assembled out of them.

**`fetchAlbumScores` had the 1000-row bug** and it is fixed in the same pass. 120
albums is 120 rows only if every record has exactly one rating; at nine raters each it
is over the PostgREST cap, and the cap is not an error — it is a short array and a 200.
The spread would simply have stopped showing people. Same failure shape as
*A profile showed twelve albums out of forty*, one section down, and the same fix.

### Certification — the step after owning a record

**TEMPORARILY OFF.** `ON = false` at the top of the `Cert` module, and that is the whole
switch — nothing is deleted, no migration, the SQL side is untouched. Same arrangement as
Liner Notes and market-mode Bid Wars, so bringing it back is one line.

It is held there rather than by hiding markup in four places because every plated surface
already funnels through four functions, and turning those off turns off the album panel,
the shelf badges, the finishes and the Masters showcase together — which is exactly the
property this section relies on for a finish bought in one place showing up in the others.
`one()` returns null so `CertPanel` paints nothing, `all()` returns `{}` so no shelf card
finds a cert (and the shelf costs one round trip fewer, since no RPC is issued), `badge()`
returns `''`, and `art()` renders the sleeve plain.

**`art()` is deliberately not an early return.** The `Covers` swap inside it is what keeps
a plated or gamed sleeve off Spotify's CDN, and that has to keep happening whether or not
anything is plated — see the `Covers` section. Only the finish and master classes drop.

Three call sites outside the module carry their own `Cert.ON` check, because the switch
cannot reach them: `CertPanel.open` (which clears the host **before** the "Reading this
record's certification…" placeholder — a panel that announces itself and then empties is
worse than one that never appears, and `openAlbum` reuses that element), the Masters fetch
on the profile, and `mastersHtml`, which would otherwise still print the owner's "Up to
three records can represent you here" pitch — an advert for a door that is locked.

`..._20260915220000_certification.sql`, plus the `Cert` and `CertPanel` modules.

The progression was Rank → Acquire → Own, and it stopped. A record on the shelf on day
one looked exactly like one held for two years with every track rated. This is the fourth
step, and it is deliberately **the only one Discs cannot reach**.

**Records already have a certification ladder and everybody can read it without being
taught.** The BPI hands out Silver, Gold, Platinum and Diamond and the award stays on the
sleeve for life. So: no XP, no levels, no bars filling for their own sake. A record
collects **marks**, the marks make a certification, the certification is a thing you
display. "Gold" is what anybody would call the good version of an owned record without
being told, which is the test a name has to pass here — the same test the Draw's rarities
failed twice before landing on Common/Rare/Epic/Legendary/Mythic.

**Two axes, and keeping them apart is the design:**

- **Certification is earned.** No path in the migration grants a mark for money.
- **Finishes are bought, and gated by certification.** Once a record is Gold you may spend
  Discs having it plated. The Discs buy the plating, never the award — nobody sells you
  the Gold disc, you pay for the frame it goes in.

That split is also what makes it a **bottomless sink**, which the Shop is not: every
cosmetic there can be finished and an account that owns them all has nowhere to put Discs.
There is no last record to plate. Same argument the album banner used to carry.

#### The marks, and why none of them are taken on trust

| | |
|---|---|
| rated it | 1 |
| wrote a note on it | 1 |
| changed your mind, 30+ days apart | 2 |
| changed it again (3+ distinct scores) | 1 |
| own it | 2 |
| held it 90 days | 1 |
| held it a year | 2 |
| a Lore answer about it | 1 each, capped at 2 |
| rated 3 of its songs | 1 |
| rated 8 of its songs | 1 |

Max 14. **Silver 4 · Gold 6 · Platinum 9 · Diamond 13.**

**Ownership is a gate, not just a mark** — `cert_tier_for(14, false)` is null, and there is
a guard asserting it. Marks accumulate on a record you have never bought and certify
nothing until you do, because the step this extends is the one after own.

Diamond is 13 of 14 and one ingredient is a year of holding, so it cannot be hurried by any
amount of activity in a weekend. That is the point of the number: you should be able to look
at somebody's Diamond record and know they did not get it this month.

**Every input already lived on the server**, which is why `collection_marks()` computes the
tier itself rather than believing the browser: `collection.bought_at` for the holding, the
album's `ratings` row for score, note and the score history the spine gave us, `ratings`
again for songs by their `albumId`, and `lore_answers`. That matters because **the tier
gates a purchase** — a client that could name its own tier could press a Diamond finish
onto a record it had rated once. It is the same rule as `wallet_buy` taking a key and never
a price, applied to an entitlement instead of a cost.

`collection_certs(user)` returns a whole shelf in one call, because the Collection draws
dozens of cards and a round trip each would be a round trip each.

The workings are private and the award is not: somebody else's shelf shows what a record is
certified at, but how close they are to the next rung comes back only for yourself — same
line Depth and Taste Match draw.

**That line did not hold on the first attempt, and the failure is worth copying the fix
from** (`..._20260915234500_cert_detail_privacy.sql`). The guard was
`v_self boolean := (p_user = auth.uid())`, which is correct for a signed-in caller looking
at somebody else and **NULL for an anonymous one** — so `not v_self` was NULL, the early
return never fired, and every logged-out visitor got the breakdown. Three-valued logic, not
a typo: it reads correctly in English and is wrong only for the one caller nobody pictures
while writing it. **Anywhere a boolean gates a privacy branch, decide what NULL means and
say so.** Caught by calling the function from a logged-out browser against a real shelf,
which is worth doing to anything with a `v_self` in it.

#### The finishes

Silver leaf 8,000 · Gold plate 25,000 · Platinum 60,000 · Holographic 75,000 ·
Prism 150,000 (Diamond only). `owned_finishes` is **per record**: switching between ones
already bought for that record is free, because charging twice for something owned makes
people leave it alone rather than play with it.

`Cert.art()` is the single renderer. The shelf, the album page and a profile showcase all
go through it, so a finish bought in one place appears in the others with no second
implementation to keep in step — the mistake themes made for months, where the Shop swatch
and the real theme were separately invented and drifted.

Two things learned building the visuals:

- **Holographic shipped invisible.** `mix-blend-mode: color-dodge` at 30% over bright
  artwork is nothing at all — a 75,000-Disc purchase that looked identical to no finish.
  `overlay` darkens where the art is light and lightens where it is dark, so it reads on
  anything, and tight repeating bands say *foil* where a smooth wash says *tint*. Then it
  had to come back **down** to 0.34: at 0.55 the finish was louder than the cover it is
  supposed to be honouring, and the record is still the thing.
- Every scrolling gradient here travels in **pixels** at **90deg** with matching first and
  last stops. See the note on that further up: this app has shipped the percentage version
  of that bug four times.

#### Inscription, and the Masters

**The inscription is free**, Gold and up, one line, 80 characters. It is the only part of a
plated record that could not have been bought, and it is the most on-thesis thing in the
feature — the customisation making a relationship with a record visible rather than a
purchase visible.

**Masters** are at most three Diamond records, and the cap *is* the feature: a showcase of
everything is a shelf, and the question this answers is which records **are** you. They
lead the profile, above Depth and above the top 3, and unlike Depth they render on
somebody else's profile — `collection` is publicly readable, and a plated record nobody
else can see is a screensaver.

The panel lives on the **album page under the tracks**, not in the Collection, because
nearly every mark is earned by something on that screen: you read "rated 3 of its songs —
not yet" with the tracklist directly above it. It also renders for a record you do **not**
own, showing the marks waiting on it and saying that owning it is the gate — a progression
you cannot see until you have paid to enter is a progression nobody knows exists.

`Cert.FINISHES` mirrors `finish_spec()` in SQL. Display against payment, the same
arrangement as `LADDER` against `v_ladder`: change one and you must change the other.

### What was deliberately not done

- **No "how many still fit" counter in the Crate**, and no second currency. The Disc
  economy is untouched: no migration, no RLS change, no new table, nothing added to a pin
  trigger. Every change above is client-side and reversible.
- **Depth does not gate anything.** Progression that locks features turns a statement
  of values into a toll gate.
- The shortlist is a local list, not a `lists` row. It syncs, it is private, and it costs
  no round trip per tap.

## The reorder pass, the classification pass, and For You's load time

### One sortable, and three mechanisms that were fighting each other

`makeSortable(host, opts)` replaces `wireListReorder` and is used by the list
editor, both song editors in Edit profile, and — new — the **Top 5 and Top 10
lists on the profile itself**, where the order is the whole content and making
somebody open a settings sheet to move their number four to number one is why
nobody ever did.

The old one was a hold timer on pointer events, `draggable="true"` HTML5 drag on
every row, and `touch-action: pan-y`, and on a phone none of the three won:

- **No pointer capture.** `pointermove` was bound to the host and the dragged
  row is `pointer-events: none`, so the moment the finger left the host's box
  the events stopped and the row froze.
- **The browser took the gesture.** `pan-y` tells the compositor a vertical drag
  is a scroll, so it claimed the gesture, fired `pointercancel`, and the drag
  died **leaving the placeholder behind**. A column of empty dashed boxes under
  one real row is several dead drags stacked up, and it is what the bug report
  was a photograph of.
- **HTML5 drag on top**, which on touch is a long-press selection.

So: `setPointerCapture`, one non-passive `touchmove` that calls
`preventDefault()` only while a drag is live (safe, because a drag only begins
from a finger that held still and the browser has therefore not started
scrolling), `touch-action: none` on the **grip** so pressing it picks the row up
on the first pixel, and `body.is-sorting` killing text selection and the iOS
callout for the duration. Two ways in on purpose: the grip is instant, a 300ms
hold anywhere on the row also works, and 8px of movement before it elapses
cancels — that was a scroll. There is autoscroll at the edges, without which a
ten-item list genuinely cannot be reordered on a phone.

**`position: fixed` DOES NOT MEAN THE VIEWPORT when an ancestor is
transformed**, and the list editor is a bottom sheet. The lifted row sat ~180px
below the finger while the placeholder tracked it correctly. Rather than hunting
for the ancestor, the row is placed, **asked where it actually landed**, and
corrected by the difference — right whatever the ancestor turns out to be. Same
family as the `getBoundingClientRect` on a spinning record: measure, do not
assume.

`.claude/sortable-check.html` drives it with synthetic pointer events — grip
drag, long-press drag, scroll-cancel, drop at both ends.

### "Demos" is a word, and Pt. 1 and Pt. 2 are one record

Two Completionist faults with one shape.

- **`\bdemos?\b` matched "Demos Before Prom"** and dropped the record out of
  Malcolm Todd's discography with nothing anywhere saying it had. `demos` and
  `sessions` now only count **at the end of a title or inside brackets**, the
  same discipline `EDITION_WORD` already keeps `gold` and `platinum` to. Three
  copies of that rule: `RE_OTHER` in `api/_artists.js`, `NOT_STUDIO` in
  `api/catalogue.js`, `isNonStudio` in `index.html`. Change one, change all three.
- **`dedupeReleases` folds a `Pt. N` / `Part N` tail into the whole record**, and
  only when a sibling with that base actually exists — so "Sweet Boy Pt. 1" and
  "Sweet Boy Pt. 2" collapse into "Sweet Boy" while a lone "Utopia Pt. 2" keeps
  its own entry, the same discipline that stops "Rodeo" swallowing "Rodeo 2".

`node api/_artists.selfcheck.mjs` asserts all of it plus the artist ranking.

### Artist search ranks; it used to print whatever Deezer said first

`/api/catalogue?path=search&type=artist` returned Deezer's own order, and Deezer
files several artists under one name — searching "Drake" put four other Drakes
above the one everybody meant. It goes through the **same `dedupeArtists` and
`rankArtists` as `pickArtist`** now: exact normalised name, then prefix, then
substring, `nb_fan` deciding among equals. `keepAll` is the one difference — a
resolver may refuse everything, a search box may not, so a result that matched
nothing sorts to the bottom on fans rather than disappearing.

### For You: the first card, the ratings, and the floor that never existed

- **`buildPools` is split in two.** It was one async function the first card
  waited on: trending, then SIX discographies **one after another**, then the
  suggestions table — seven-plus serial round trips before anything was drawn.
  Yours, Partial and Shortlist need **no network at all**, so they are built
  synchronously and drawn from at once; `remotePools` runs the three remote
  sources concurrently behind the feed, and is only awaited where there is
  genuinely nothing without it (an empty crate, or the Suggestions tab).
  `warmHeads()` then fetches the next few albums' previews in one parallel round
  instead of one at a time inside the draw loop.
- **`MAX_ALBUMS` was a session total, not a memory ceiling.** A spent album
  stayed in `_tracks` holding an empty list forever, so after forty records the
  feed could not expand a forty-first and simply stopped however many were
  queued. Spent boxes are deleted now.
- **`spotifyFetch('/chart-artists')` threw `unsupported-endpoint` on every
  call.** The catch swallowed it, `expand()` reported it had added nothing, and
  step 3 — the thing this file calls "the floor under the feed, effectively
  bottomless" — **has never once returned a record**. Measured logged out: five
  widenings, zero candidates, "You have heard the lot" over a chart one fetch
  away. It is not a Spotify-shaped path, so it goes straight to
  `/api/catalogue?path=chart-artists` like the Popular tab does. `WIDEN_STEPS` is
  gone with it: step 3 now takes eight chart artists at a time and the feed stops
  only when `expand()` genuinely adds nothing. After the fix, logged out with no
  crate: 22 cards, 120 records still queued, 329 songs held.
- **A rating is no longer locked.** The save button disabled itself on the first
  press, on the one screen whose whole subject is what you think of a song.
  `saveSong` already did the right thing underneath — it writes to the key the
  song already has, so a re-rate updates the one record and appends to the score
  history — the card just had to stop getting in the way. The button now says
  what pressing it would do: *Rate*, then *Rated 7*, then *Change to 9*.
  **`Wallet.recordRating()` only fires for a NEW song rating**; paying each time
  would make dragging one slider a Disc faucet, and the daily cap is the
  anti-forgery defence rather than the rule.
- **`offsetParent` is null for a `position: fixed` element**, so the guard meant
  to skip a hidden player bar skipped the nav as well and left the rating tray
  34px behind it. Measured. The floor now clears whichever of the nav and the
  player bar starts highest, and the player bar tells the feed to re-measure when
  it appears or leaves.
- The loading and empty states were 40px from the top of the feed, which is
  where the tab bar floats. Centred.

### Recall said 2 of 4 and 100% accurate on the same card

`accuracy` was `correct / guesses typed`. A skipped round records no attempt, so
a run where two songs were skipped and two named on the first try printed **2 of
4** and **100%** side by side — two numbers about one run that could not both be
true. It is `correct / played` now, straight off the round list, so 7 of 10 is
exactly 70 rather than a rounding of a ratio of two other numbers. `Average
reveal` is still taken from the correct rounds only and the label now says so
when they are not all of them.

The rest were audited against their own game state and are right: Cover Fire's
`correct of ROUNDS` and `bestStreak`, Higher or Lower's `multFor(score - 1)` (the
multiplier is applied before the streak increments, so the peak really is one
below the final count), and Earworm and the Daily Drop, which print no derived
numbers at all.

## Onboarding — the first five minutes

`#onb`, the `Onboard` module at the bottom of `index.html`, and
`crate_onboard_v1` in `SYNC_KEYS`. **No migration.**

Eight beats: welcome, rate a record, songs you are playing, favourite artist,
two more records, the unlock and a round of the game, the shop, the recap. One
ask on screen at a time and never more than three actions between payoffs — a
settings wall is the fastest way to lose somebody who has just signed up.

### Every reward in it is the real one

That is the load-bearing decision, and it is why there is no second code path
to reconcile later. The ratings go through `saveAlbum`/`saveSong`, so they pay
the same 400 the server pays for any rating and carry score history from the
first one. The unlock is the real `GATES['ew-card'].need` of 3, reached by
rating three real albums — nothing is granted. The minigame is the real Earworm
modal and pays through `wallet_award_game`. The purchase is `wallet_buy`. The
favourite artist is the same `Cloud.saveProfile({fav_artist})` the profile's own
picker calls.

**The shop beat completes a real purchase, and the way it was made to is the
interesting part.** It could not, at first: the cheapest thing in the shop was
Mono Fade at 8,000 and an honest first session is nowhere near it.

    3 albums x 400                    1,200
    3 songs  x 400                    1,200
    one Earworm win                   2,000   -- IF they win
                                      -----
    guaranteed                        2,400
    likely                            4,400

The two obvious fixes were both the same mistake. Topping somebody up is a
tutorial-only reward path to reconcile later, which is what this whole flow is
written to avoid; discounting an existing item for new accounts is that again
wearing a price tag. So instead the shop gained a **bottom rung**: Test
Pressing, a real theme at 2,000 that anybody can buy at any time
(`..._20260922140000_starter_theme.sql`). It is cheap because it is the plain
one, not because it is for beginners — see the migration.

**2,000 sits under the guaranteed 2,400, and both ends of that sum are
guarded.** The migration raises if the price ever goes over 2,400 or if
something cheaper appears; the song step requires three picks and says in a
comment why. Drop the picks to one and the beat quietly stops being a purchase
whenever the Earworm round goes badly.

The offers are themes AND banners, cheapest first — so Test Pressing leads, and
a theme is the better first purchase besides: **equipping one repaints the whole
app in front of them**, where a banner is a strip on a page they have not
visited yet. The button is still only live when they can afford it, because a
skipped round is a real outcome.

### Per user, never per device

The flag rides `crate_onboard_v1` through `SYNC_KEYS`, so it lives in
`app_state` keyed by user id and inherits the whole account-bleed fix for free:
`claimLocalState` wipes localStorage when the stamp says the data belongs to
somebody else, so a fresh account on a phone that has already done this starts
clean and gets the tutorial, while the same person on a new device pulls their
flag down and does not. A `profiles` column would have worked and cost a
migration for a boolean.

`maybeStart()` is called from `onAuthed` **after the merge** — before it, this
browser's localStorage may still be the last person's.

Its merge rule takes the **furthest progress, not the newest write**. It is the
one key here where "later" and "further on" disagree: finishing on a phone and
then opening a laptop that stopped at step two would otherwise hand somebody a
tutorial they had already done.

### Three things that were wrong on the first pass

- **`draw()` wrapped an async step in a plain try/catch, which catches
  nothing.** Three of the eight are async; a rejection would have gone to the
  window and left the overlay on "Finding you a record…" for ever. It is
  `Promise.resolve(step()).catch(bail)` now.
- **The "this account has a crate already" guard would have closed the flow on
  somebody resuming.** They are three albums in by design. It only applies to an
  account that has never started one (`!S.at`).
- **A token refresh re-runs `onAuthed`**, and redrawing the live step would have
  wiped whatever was half typed. `open()` returns early if it is already open.

### Smaller decisions

- **It is not a `.modal`.** The back-button observer watches `.modal, .activity`
  and closes the top layer, which is right for a sheet and wrong for a tutorial
  somebody is three steps into. `z-index: 195` puts it over the nav (150) and the
  player bar (160) and UNDER the modals (200), the tier reveal (210) and
  `#celebrate` (220) — so Earworm plays on top of it, the score reveal lands on
  top of it, and the unlock covers the lot.
- **The first record comes off the top of the Daily Drop's own pool**, not a
  recommender that knows nothing about them yet — it has to be one somebody can
  have an opinion about in two seconds. The row only CHOOSES; the record is then
  resolved against the real catalogue so the rating is keyed on the same Deezer
  id the album page uses. A synthetic id would be the "two keys for one record"
  trap, filed on day one.
- **Records two and three come from the artist they just named**, minus anything
  already in the crate — being asked to rate the record you rated ninety seconds
  ago is the tutorial admitting it has not been listening.
- **The song beat says what it is doing**: "we'll log these at 8/10 — change any
  of them whenever you like". Quietly inventing a score for somebody is the one
  thing this app does not do, and re-rating is one slider.
- **Skip appears at the shop beat and not before**, which is where the brief put
  it: the first five asks are short enough that there is nothing worth skipping.
  It is hidden again on the recap — an offer to skip under a "Start using
  VINALL" button is two exits.
- `Onboard.restart()` replays it from the console without signing up again.

## The traps that keep recurring

**`node scripts/traps.mjs` before every push.** It checks the mechanical ones below
(route count, `--font-display`, percentage gradient loops, `.gc-best`, `notePlay` keys,
the `views` map, fabricated Spotify URIs, `i.scdn.co`, native dialogs, unhandled
`writeText`, and `LADDER`/`MAX_SCORE` against their SQL twins) and exits 1 if one
fires. When a new trap is written up here and it can be grepped for, add it there too.

Each of these has now been shipped **more than once**, in different parts of the file, by
somebody who had already read the warning about the previous instance. They are listed
together because that is the only form in which they are actually useful: scattered through
thirty sections they read as anecdotes, and the thing they have in common is that every one
of them **fails silently and plausibly**.

### 1. A rule further down the stylesheet wins — four times

The safe-area insets (beaten by `header`'s padding shorthand), the song-row `.idx` oval
(beaten by a bare `button.idx`), a checkbox, and the header's phone budget (beaten by
`.brand { gap }`).

Every one looked correct in the diff and every one was outranked by something two hundred
lines below it at equal specificity. **If a rule is meant to win, put it where it can** —
and check with `getComputedStyle`, not by reading.

### 2. The `animation` shorthand REPLACES the list — three times

`.brand-mark.is-landed` stopped `vinylSpin` and snapped the header record to 0°. A crossfade
added the same way would have restarted `discFlight` from the centre of the screen. The
pattern is always an element that is *already* animating quietly, so nobody thinks of it as
animated.

**Animate a property the existing keyframes do not touch, with a transition.** opacity is
almost always that property.

### 3. Measuring a transformed element — twice, and expensively

`getBoundingClientRect()` returns the **axis-aligned bounding box after transforms**. On the
spinning `.brand-mark` that is 32→45.25px depending on the moment, which is how the splash
handoff landed 26% too big with a different error on every load. A throttled tab also lies
about a running transition — measure that with a screenshot, not a rect.

**Layout size comes from `getComputedStyle().width` or `offsetWidth`. Only the CENTRE
survives rotation.** In an app whose motif is a spinning record, assume anything you are
about to measure might be turning.

### 4. Two keys for one record — three times and counting

The Crate's "Your call" button on records people had rated. The Collection's duplicate
Mythic pick. And, in the other direction, a fabricated `spotify:track:` URI nearly written
to `listening_plays` for good.

All the same cause: **the catalogue switch left legacy Spotify ids in the database and new
Deezer ids coming in, for the same record.** Any lookup keyed on an id alone will miss.
Fall back to a normalised name+artist, and never re-key.

### 5. Accents stripped instead of folded — twice, in two languages

`beyonc` instead of `beyonce`, `jaz` instead of `jayz`. Cost five covers in the artwork pass
(JavaScript) and would have made `album_match_key` disagree with the browser about every
accented title (SQL). **Fold first, strip second** — NFD + drop combining marks in JS,
`translate()` in SQL.

### 6. Scrolling gradients in percentages — four times

`background-position: 260%` aligns a point of the image to a point of the box; the travel has
no relation to the gradient's own period, so frame 0 and frame 1 are different images and it
visibly snaps. **Size the gradient in pixels, translate by exactly that, 90deg, first and
last stops identical.**

### 7. A field read in several places and written in none

`login_last_date` was read in three and written in zero, so `claimedToday` was permanently
false and every press after the first was theatre over a no-op. `notePlay('blitz')` was a
silent no-op for the life of Cover Fire because `blitz` was never added to `GAME_LABELS`.
`ew-card-status` and three sibling status lines were wiped on the way *into* the only view
they appear in.

**The symptom is never "nothing happens" — it is something that looks like a correct second
press.**

### 8. A guard that reads correctly in English and is wrong for NULL

`v_self boolean := (p_user = auth.uid())` is NULL for an anonymous caller, so `not v_self` is
NULL, the early return never fires, and every logged-out visitor got the private breakdown.
**Anywhere a boolean gates a privacy branch, decide what NULL means and say so.**

### 9. A state map REPLACED when it should only ever grow

`markSeen(now)` in `paintUnlocks` overwrote the stored map with the gates open at that
instant — and the DOMContentLoaded paint runs **before login and before the crate merge**, so
`now` was (almost) empty and the record of everything you had already unlocked was wiped. The
next paint then announced every gate as freshly passed. Opening the app celebrated nine
unlocks you had had for weeks, every single time.

**The symptom read as a reward being granted repeatedly. The cause was the app FORGETTING.**
That inversion is what made it hard: every instinct says to go and look at the granting code,
and the granting code was fine. Anything that records "I have already shown you this" must
merge, never replace — and must not be written at all from a paint that ran before the data
it is derived from had loaded.

### 10. Local state that belongs to an account and is keyed to an origin

`logout()` cleared no localStorage, so a new account inherited the previous one's crate — and
`pullAndMerge` then **uploaded it into that account**. Themes and Discs reset (they live on
`profiles`) and the ratings did not, which is what made it read as a half-working wipe rather
than as no wipe at all.

**localStorage is keyed to the ORIGIN, never to the person.** Anything account-shaped kept
there needs an owner stamp checked *before* the merge — after is too late, the upload has
already been queued.

### 11. Twelve functions, and the thirteenth fails the whole deploy

Vercel Hobby allows **twelve** serverless functions per project — every file in `api/` whose
name does not start with `_`. A thirteenth does not fail quietly: the ENTIRE deploy is
rejected, so the site keeps serving the previous build and nothing in the push goes live,
including unrelated fixes. It happened with `api/spotify-match.js` (2026-10-05).

**Before adding a route, count:** `ls api | grep -v '^_' | wc -l`. If it is twelve, put the
logic in an `_`-prefixed module and dispatch to it from an existing route by `path=` — the
way Spotify matching rides `/api/catalogue?path=spotify-match`. After any push that adds a
file under `api/`, check the commit status (`gh api repos/benw88-creator/album-ranking/commits/<sha>/status`).

### 12. An entrance animation with `fill-mode: both` on something that hovers

An animation outranks every normal declaration, and `both` holds the last
keyframe for ever — so `.card { animation: cardIn … both }` pinned `transform`
and `.card:hover`'s lift never once applied (the Crate feed's `cfCardIn` too).
If the end keyframe equals the resting style, use `backwards`.

### 13. A preview tab can be one build behind

`sw.js` is stale-while-revalidate, so after an edit the local preview serves the
previous `index.html` — a fix "not working" may not be loaded. Unregister the
worker and clear Cache Storage before judging a change in the browser.

## The traps, continued: a fifth source-order loss and a fifth silent no-op

`.song-slider { width: 80px }` in a `max-width: 560px` block sat **after** the new slider
rules and silently beat them at equal specificity. Fifth time. See trap 1.

`toast` was local to the Wallet module — this file has said so for months — and five call
sites wrote `if (window.toast) toast(...)` against a function that was never exported. A
guard against a name that does not exist reads correctly and does nothing. It is on `window`
now. See trap 7; that is the same defect as `login_last_date` and `notePlay('blitz')`.

## Deploying

GitHub → Vercel is connected. **Push to `main` and the site is live** in roughly half a minute:

```
git add -A && git commit -m "..." && git push
```

There is nothing to run locally to make a deploy happen. Verify on the live URL after the push.

## Working across two machines

Both this machine and Ben's main PC have clones. `index.html` is one enormous file, so
concurrent edits conflict badly and are painful to resolve.

**Always `git pull` before touching anything, and push as soon as a change is finished.**
Never leave uncommitted work sitting on one machine.

## Environment variables

Set in Vercel → Project → Settings → Environment Variables. Not in the repo.

- `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET` — **unused since 2026-10-20** and safe to delete.
  `api/_streams.js` now gets the Spotify artist id kworb needs from Wikidata (Deezer id
  P2722 → Spotify id P1902), with MusicBrainz as fallback. Nothing calls Spotify's API.
  Legacy base62 album ids are resolved through `crate_feed` name + artist to Deezer.
- `DISCOGS_TOKEN` — a personal access token from Discogs → Settings → Developers,
  generated instantly with no OAuth flow. Market-mode Bid Wars and
  `/api/album-market` return a 500 saying so until it is set; nothing else is
  affected.

- `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` — web push. See **The outward
  layer**. Generate once with `node scripts/vapid-keys.mjs`.

`REDIRECT_URI` is no longer read by anything and can be deleted from Vercel. It only mattered
to the removed OAuth routes. Preview deploys therefore work fully, since Client Credentials
needs no registered redirect.

The Supabase URL and anon key are inlined in `index.html`. That is normal for Supabase —
the anon key is meant to be public — but it only stays safe while Row Level Security is
enabled on every table.

For local work (optional, needs Node): `vercel env pull .env.local`.

## Database

Supabase project ref `cqfxyebejpkyhswolrwi` (project name "Crate", Postgres 17, eu-west-1).

The schema is still maintained by hand in the dashboard. `supabase/migrations/` holds the
migrations written since, not a full history — the core tables are not in there. Snapshotting
the rest needs `supabase db pull`, which needs Docker, which needs WSL2, which needs admin
rights — so it can only be done from the main PC, not the school laptop.

**History repaired 2026-10-15:** all 76 local migrations are now recorded remotely. The 65 that
were applied by hand were each verified present in production (every created object, every
live function body against its newest definition, data sentinels for the data-only ones) and
recorded with `supabase migration repair --status applied` — no SQL re-run. Record future
hand-applied migrations the same way. The paragraph below is the history of how it drifted.

**Several migrations were applied by hand in the SQL editor and were therefore not recorded in
Supabase's migration history**: `..._090000_protect_is_admin.sql`,
`..._20260908120000_groove_roles.sql` and `..._20260909120000_listening_history.sql` (the last
two applied 2026-09-09). A future `supabase db push` will try to apply all of them again.
That is safe — every one of them is idempotent, using `create or replace`,
`drop ... if exists` and `if not exists` throughout. **Keep new migrations idempotent for
exactly this reason**, because "applied by hand and not recorded" is the normal case here,
not the exception.

**Two of them were not, and the pattern that fixes it is worth copying.** The inflation
passes ran bare `update shop_items set cost = cost * 4` and `* 5`, so applying either
twice multiplies twice and there is no way to tell from the data which happened.
`..._20260915100000_harder_progression.sql` guards its multiply on a sentinel — the most
expensive tag is 16,000 before it and 192,000 after, so the block cannot fire twice, and
it raises rather than guessing if it finds neither. **Any migration that multiplies a
stored value rather than setting it needs that guard**, because a multiply is the one
shape where re-running is silently wrong instead of merely redundant.

The school laptop has **no Node, no npm, no Supabase CLI and no working Python**, so nothing
there can reach Supabase or Vercel directly. Migrations written on that machine have to be
pasted into the SQL editor by hand, and JS changes cannot be executed before they ship —
structural checks and a post-deploy console read on the live site are the available
substitutes.

## Local state is account state

Reported as: make a new account and it still has the old account's ranked albums,
while the theme and the Discs reset.

Both halves are one cause. Themes and Discs live on `profiles`, which is
per-account and server-owned, so they change with the account by construction.
Everything else — every rating, the shortlist, the Liner Notes, every game best
and every daily — lives in localStorage, which is **keyed to the ORIGIN and not
to the person**, and `logout()` cleared none of it.

**And it was worse than a display bleed.** The next sign-in runs `pullAndMerge`,
which merges localStorage with the new account's empty `app_state` and pushes the
result up — so the previous person's crate was not merely visible to the new
account, it was **uploaded into it**, and from that point the two genuinely
shared a library.

`vinall_local_owner` is the stamp, and the three cases it tells apart:

| | |
|---|---|
| no stamp | a guest rated things before signing up. **Adopt** — that path is deliberate |
| stamp === this user | their own device. Merge exactly as before |
| stamp !== this user | somebody else's data. **Wipe before the merge** |

Claimed in `onAuthed` **before `refreshUI` and before the merge** — after is too
late, the upload has already been queued. Cleared on logout too, with pending
writes flushed first (`pushAll` before `signOut`, because `isOn()` is false once
`user` is null). `Wallet.reset()` goes with it, so somebody else's Discs and
equipped theme are not left painted while the next person's profile loads.

The keep-list is device **preferences**, not account data: Motion, the
auto-advance toggle and which Home folds are open belong to the phone. The
catalogue caches (`dzc:`, `ap2:alb:`, `spc2:`, `vig:`) are untouched — public
facts about records, expensive to refetch, identical for everybody.

## The keyboard, and the viewport unit that does not know about it

Reported on two game modals; it was every sheet in the app.

`.modal-panel` is sized `max-height: 88vh`, and **`vh` is the LARGE viewport** —
by specification the height with retractable UI retracted, and a software
keyboard never shrinks it. So a sheet stays 88% of the screen tall while its
bottom half is behind the keyboard, and the input is under there with it. `dvh`
is no better: it tracks browser chrome, not the keyboard.

`window.visualViewport` is the only thing that knows. The occluded strip is
`layout height - (visual height + visual offsetTop)`, published once as `--kb`,
and every sheet reads it — **one handler rather than a fix per modal**, because
the next modal somebody adds should not have to know this. The focused field is
scrolled into view on the *resize* and not on focus: iOS animates the keyboard
in after focus, so scrolling on focus scrolls against the old height.

The native side was `Keyboard.resize: "native"` until 2026-11-02; it is
`"none"` now and the plugin's own keyboard events drive `--kb` — see
**Sign-up and login are the one screen that must never be wrong**.

## GO waits for the session

`Cloud.init()` is async and `onAuthed` awaits the merge and the wallet, so for a
second or two after load the app runs signed-**out** with a signed-in session in
the post. Pressing GO in that window revealed a logged-out dashboard — no Discs,
no crate, a Log in button — which silently became somebody's account a few
seconds later.

`Cloud.ready` settles when the initial auth check is finished, **including the
first `onAuthed` if there was a session to restore**, and the splash dismiss
waits on it. The wait is dead time nobody sees: the record is still spinning and
the button says so.

**The ceiling is not optional.** A splash that will not go away is the one
failure here that actually matters and is worse than any amount of flicker, so a
slow or dead network gets 2.5 seconds and then the app, logged-out-for-now,
exactly as before. `Cloud.ready` never rejects, for the same reason.

## Security notes

Write policies on every table are scoped by `auth.uid()` — users cannot modify each other's
rows.

**The economy is server-side** as of `..._190000_server_economy.sql`. `discs`, the streak
columns, the cosmetic arrays, the daily award counters, `spin_free_date`, `badges` and — as
of `..._20260921140000` — `xp_bonus`, `games_completed` and `active_days` are all pinned by
the `pin_profile_economy` trigger, which replaced the narrower `pin_profile_is_admin`. The only
ways to move them are `wallet_record_rating()`, `wallet_buy()` and the `award_lore_disc`
trigger, all `security definer`. Prices live in `shop_items`, never in the request. Equipping
a theme or banner is still a client write, because the trigger reverts anything not owned.

Do not reintroduce a client-side balance. The previous version computed discs in the browser
and posted the result, and its "daily cap" was an in-memory variable — both were trivially
bypassed from the console, and nothing can be sold on top of that.

### Minigame payouts were fake until `..._20260911100000_game_awards.sql`

`Wallet.awardDiscs(amount)` read like it granted discs. It took the amount, threw it away,
read the wallet back with `wallet_state()` — a read-only select — and toasted the number
anyway. No server function awarded it, and after the economy went server-side no client write
could. **Earworm, Daily Drop, the Tournament, achievement claims and Completionist all showed
rewards that were never written.** Only Bid Wars, ratings and lore ever paid out.

`wallet_award_game(p_game)` replaces it: **the client names the game and never a number**, the
way `wallet_buy` takes a key and never a price. These games run entirely in the browser so a
win cannot be verified — same posture as `wallet_record_rating`, which you can call without
rating anything — so the defence is the same, a hard daily cap per game (`game_awards_date`
and `game_awards`, both pinned by the trigger; without that, resetting your own counters
client-side farms the caps). Adding a game means adding a `when` to the case *and* nothing
else.

Lore keeps its trigger and uses `Wallet.syncAward()`, which re-reads and toasts the difference
that actually landed, so nothing is promised once the daily cap is hit.

**A daily cap is only a cap if the check and the payout are one atomic step**
(`..._20261016130000_economy_races.sql`). `award_lore_disc` read the count, then wrote
`count = v_count + 1` beside a relative `discs + 250`, so fifty parallel inserts all paid.
It is one conditional UPDATE now (Postgres re-checks the WHERE on the locked row), and
`limit_comp_claims` takes a per-user advisory lock before counting. Any new
count-then-act cap needs one or the other. The same file stops a client-created profile
row arriving with `active_*` cosmetics it does not own. It acts only on a genuinely new
row, because equipping is an UPSERT and BEFORE INSERT triggers fire for those too.

**A reward that vanishes on refresh is worse than no reward.** Before adding feel to a game,
check the feel is attached to something real.

### The economy's shape, and why the sink matters more than the faucet

Current numbers set by `..._20260913220000_doubling_login_and_inflation.sql`. The rule that
survived every pass: **inflating what you earn, on its own, only brings forward the day
somebody owns everything.** It is safe only alongside a sink.

- **Daily login** — `wallet_daily_login()`. **1,500 / 2,000 / 2,500 / 3,000 / 4,000 / 5,000,
  and day seven pays a free record instead of Discs.** 18,000 and one album per seven-day
  cycle. Safe to call on every load — it returns `claimed_already` and changes nothing.
  - **It cycles.** Position is `((login_streak - 1) % 7) + 1`. Before this it *plateaued* in
    SQL while the Rewards page drew a cycle, and the two silently disagreed from day eight.
    Both are now the same expression.
  - The ladder is an **array of seven literals** in SQL and the same array in the Rewards
    module. Written as literals rather than a formula on purpose: a mismatch is then visible
    on sight, which is how the last drift should have been caught.
  - No streak freezes here, because a freeze would protect you from not opening an app.
- **It used to double, and that was the economy's biggest distortion**
  (`..._20260915140000_flatten_login_ladder.sql`). 1,000 doubling to 32,000 meant **day six
  alone paid more than maxing every game in the app pays in a day** — 32,000 against 30,800
  — for one tap on a button that cannot be done well or badly. Against a realistic session
  rather than a maximal one it was worse: the old ladder averaged 9,000 a day and a normal
  day's play is 7,000–12,000, so **logging in paid about the same as playing**.
  - The reason that mattered here specifically: **it put the two progression systems in
    opposition.** Depth measures depth and prints its own rule on the profile to say
    depth is what the app values; the wallet paid best for opening the app and closing it.
    Someone optimising for Discs was doing nothing VINALL is for.
  - Flattened rather than cut, so consistency still pays — a full week is 18,000 against the
    9,000 somebody gets only ever landing on day one, a 2x premium where it was 9x. The
    miss-a-day cliff falls from 32x to 3.3x, which matters because the design already
    flinched at it: freezes were refused for this ladder precisely because "a freeze would
    protect you from not opening an app".
  - **Day seven is untouched and is the point.** A record of your choice is worth more than
    the six Disc days together — Views alone is 51,240 — so the reward for a week of turning
    up is a record rather than a pile of currency, and the Disc days can be modest because
    of it. Day six is 5,000, which is exactly one spin.
- **Bid War payouts were the last thing in the old money** and are now 3,000 / 1,500 / 800,
  capped at three paid settlements a day — see the Bid Wars section for why the cap had to
  ship in the same file as the amounts. Every part of the economy is now denominated
  consistently.
- **Rates** (`..._20260914160000_play_pays_properly.sql`): ratings 400 × 10/day, lore 250 ×
  20/day, Earworm 2,000 × 3, Daily Drop 3,000, achievements 1,600 × 5, Higher or Lower
  1,600 × 3, Tournament 1,600 × 2 (parked). **A day of everything is 30,800.**
  - The sizing rule is *against prices*, not against each other — and
    `..._20260915100000_harder_progression.sql` moved the prices a long way without touching
    a single rate, and `..._20260916090000_thirty_tags.sql` re-priced the tags one by one on
    top of it. A spin is **5,000**, the cheapest tag **21,000**, the whole shop
    **~4,953,500** — of which 4,381,000 is the thirty tags. A realistic session buys a spin
    or two and nothing else; the cheapest tag is about a day and the dearest is months,
    which is what a status cosmetic should be.
  - **Rates were not touched by that pass**, deliberately. Halving what a rating pays reaches
    the same place with a worse feel: the thing you do most often paying less is felt every
    session, where a distant price is felt once. The income side moved a day later instead,
    and only where it was rewarding the wrong thing — the login ladder.
  - **Where the two passes leave it.** Login 18,000 a week plus a record; realistic play
    ~70,000 a week; maxing everything 215,600. So login is **20% of a realistic week, where
    it was ~47%**. The cheapest tag is about four days of realistic total income and the
    whole shop about 27 weeks of it.
  - **Caps are the anti-forgery defence, not the balance lever** — move the amounts, never the
    caps. Every one of these games runs in the browser and a win cannot be verified, so the
    cap is the only thing between a daily payout and a console loop.
  - Raising earnings cannot break The Draw: its 2,993-against-5,000 is a ratio between two
    Disc figures, so the sink holds whatever the faucet does. It *does* make the Collection
    cheaper in real terms — Views is now under two days of everything — and the divisor was
    deliberately left alone, because `collection.price` is both what a record cost and what it
    counts for, so re-pricing new buys without re-pricing stored rows makes net worth
    incoherent between them.
- **Bid War payouts are 3,000 / 1,500 / 800**, capped at three paid settlements a day
  (`..._20260915180000_bid_war_payouts.sql`). Exactly 100x the old 30/8/15, so the ratios are
  untouched — a loss is 27% of a win, a draw is half, and both were deliberate.
  - It stayed unscaled through four inflation passes for two reasons, and both had to be
    dealt with in the same file. `bid_war_submit` still has no `create or replace` since
    `20260907130000`, so the migration re-declares the whole of sealed-bid resolution —
    **extracted programmatically from that file and diffed against it, not retyped.**
  - **The cap is the real content.** There was none before, which was fine at 30 Discs and
    is not at 3,000: a war cannot be *forged*, but it can be *manufactured* — two accounts
    that follow each other create wars, both bid, split the proceeds. The number that makes
    three/day safe is that **collusion pays less than honest play**: a colluding pair
    extracts 3 × (3,000 + 800) = 11,400 between them, 5,700 each, against 30,800 each for
    simply playing the games. Preserve *that*, not "there is a cap" — a cap that leaves
    manufacturing profitable just sets the going rate for it.
  - `war_award()` is one atomic UPDATE with no explicit row lock, and `bid_war_submit`
    applies the two awards **in uuid order**, so two wars between the same pair settling at
    once serialise instead of deadlocking on each other's profiles. It shares
    `game_awards` / `game_awards_date` with `wallet_award_game` under the key `bidwar`;
    whichever runs first that day sets the date and the other merges.
  - **`bid_wars.initiator_award` / `opponent_award` record what was actually paid**, and the
    client renders that instead of the `oc === 'won' ? 30 : …` it used to hardcode. With a
    cap, inferring the payout from the outcome is not brittle, it is wrong — a capped player
    gets nothing and the old line announced 3,000. Same lesson as `login_last_date`: the
    server returns the field. Wars resolved before that migration carry null and get no Disc
    line rather than an invented one.
- **The sink is the Collection**, priced off stream counts, and album picks feed it. That is
  the same argument the album banner used to carry — every claim is a different object, so it
  cannot be finished. **If the Collection ever goes, this inflation loses its floor.**
- **The Draw is the other sink**, and only while its expected return stays under its cost.
  See The Draw.

### The album banner, and where its job went

Removed in `..._20260913220000`. Seven days used to pay a banner — pick a record, its cover
becomes your profile header, keyed `album:<cover url>` in `owned_banners`. Day seven pays the
*record* now, one `album_picks`, so the banner had no way in left. Gone with it:
`wallet_claim_album_banner`, the picker module, the `album:` branches in the profile header
and the Shop, and the Album Banner Pick boost. Outstanding `banner_picks` were converted to
album picks rather than voided; `album:` keys were stripped from `owned_banners` and un-equipped,
because an equipped one with no renderer is a blank header.

`profiles.banner_picks` still exists, zeroed and still pinned. Dropping a column on a live
table to save nothing is the worse trade.

## Reach — referrals

`..._20260918100000_reach_referrals.sql` and the `Reach` module at the bottom of
`index.html`. **Apply the migration by hand in the SQL editor**, like the others.

**It is a section of the People page, not a modal.** It was `#reach-modal`, off
the account menu — two clicks behind a menu nobody opens, on the one screen in
the app that is already about people. The modal and the menu item are gone;
`renderPeople()` paints `#reach-body`, and `Reach.open()` survives as
`goToView('people')` so anything else asking for it still lands somewhere.

Named Reach rather than "Invite friends" because what it measures is how far your
taste travels — and because a screen called Invite Friends is one everybody has
learned to close.

### The gates are the feature, not the cap

A referral bonus is **the one faucet in this economy that anybody can open as many
times as they have email addresses**, and accounts here are free email+password.
At 20,000 a side with no gate, ten burners print 400,000 Discs — four times what a
realistic week pays, against a whole shop of ~4.95M.

So the defence is not a cap. It is that a referral only pays once the referred
account has done something a farm will not bother doing:

| | |
|---|---|
| email CONFIRMED | `auth.users.email_confirmed_at` |
| 10 rated albums | real work, and the exact work the app exists for |
| referrer capped | 5 paid referrals, ever |
| referred once, ever | the primary key on `referred_id`, not a check somebody has to remember |

Five referrals at 20,000 is **100,000 lifetime** against ~70,000 for one realistic
week. It is a real reward and it runs out. Same test as the Bid War collusion sum:
manufacturing has to pay less than honest play.

**If email confirmation is ever switched off in the Supabase dashboard**, that gate
passes for free — Supabase stamps `email_confirmed_at` at sign-up when
confirmations are disabled — and only the album gate is left doing work. Raise the
album requirement if that happens.

### "New" is a window, because there is no onboarding event

The brief asked that only a genuinely new user counts, and this app has no
onboarding step to hang that on. So the honest test is the account's own age: a
code may only be claimed **within 14 days of sign-up**. That stops an established
account taking a friend's code for a free 20,000 without inventing a completion
event that does not exist.

### The order of operations is the feature

A code arrives in the URL of somebody who **has no account yet**, which means it
has to survive a sign-up, an email confirmation and very often a different browser
session before there is anybody to attach it to.

- `?ref=` is captured into localStorage **at page load, before auth exists**, and
  **stripped from the address bar** — a referral code left in the URL gets copied
  into the next thing that person shares, and then two people wear one code.
- It is claimed on the first authed load after that. Reading it at sign-up time
  only would lose every referral where somebody confirmed their email in a new
  tab, which is most of them.
- `referral_settle()` is called on every authed load **and** the moment the tenth
  album is rated (`Reach.noteRating`, a local count and a boolean before it is
  anything else). The person who earned it is not thinking about referrals by
  then.
- A claim answer is a **named reason** — `already_claimed`, `unknown_code`,
  `self`, `not_new` — never a silent no-op, because those are four completely
  different things to say to somebody.

`referral_settle` takes a row lock and stamps `paid_at` in the same transaction
that pays, the same shape as the free spin. Without it two tabs finishing the
tenth rating at once could both pass the gate.

**The referred side is paid even when the referrer is capped out.** They did the
ten albums; the cap is a rule about how many times one person may be paid for
inviting, not a reason to punish the person who turned up.

### The channels are what actually exists

@capacitor/share and nothing else. There is no Contacts plugin and no Snap
Creative Kit here, so neither gets a button that pretends otherwise — **a control
that names one action and performs another is the worst shape a button can have**,
which this file already says about the Market's "Price it".

The iOS share sheet already lists Messages, Snapchat, WhatsApp and the people you
message most, so **Share is not a lesser version of the named buttons — it is the
one that reaches all of them.** Beside it: an `sms:` button (no plugin, no
permission) and Copy code. `sms:` wants `&body=` on iOS and `?body=` everywhere
else; getting that wrong opens Messages with an empty draft, which looks like the
button did nothing.

The link is built from **`Native.site`, never `location.origin`** — in the app that
origin is `capacitor://localhost` and a link nobody else's phone can open is worse
than no share button.

### The code

Eight characters from `ABCDEFGHJKMNPQRSTUVWXYZ23456789` — no O/0, no I/1/L. This
gets read off one phone screen and typed into another, and a code that cannot be
transcribed is a code nobody uses. Created **on demand** rather than by a trigger,
so existing accounts get one the first time they open Reach and nothing needed
backfilling.

### Guards in the migration

`referral_claim`/`referral_settle` must never take more than a code (the server
owns the amount — same rule as `wallet_buy`), and `referrals` must never gain a
write policy. Both raise rather than reporting.

## The OG badge, and the column that was never pinned

Every account gets `og` on insert, granted by `pin_profile_economy` rather than by
the client, and every account that already existed was back-awarded — the badge is
for being here early and the people here now are the earliest there will ever be.

**`profiles.badges` was not pinned at all**, which means any signed-in client could
have written itself `verified` — the one marker a verification badge can never be
allowed to be. It is pinned now, on the same line as `discs` and `owned_tags`.

**`profiles.badges` is `jsonb`, not `text[]`.** The first draft of that migration
assumed an array type and its guard refused to install the trigger, which is
exactly what the guard is for: it runs **before** `pin_profile_economy` is
replaced, because a trigger that raises on every profile write is far worse than a
migration that will not apply. The column is left alone — PostgREST hands a jsonb
array and a `text[]` to the browser identically, so `computeBadges` reading
`profile.badges` does not know or care, and converting would be a data migration
on a live column carrying CEO and Verified for no behaviour change.

`jsonb_typeof` is checked before `jsonb_array_elements_text` in both the trigger
and the backfill: that function **raises on a non-array**, and the trigger fires on
every insert into `profiles`. A badge list is not worth failing a sign-up over. The
backfill skips non-array rows rather than reshaping them — it is a back-award, not
a repair, and silently reshaping a column it did not understand is how a migration
destroys something.

## For You

A vertical feed, one record a screen, scroll-snapped, playing. Its own nav
destination (`view-foryou`) and the `ForYou` module at the bottom of `index.html`.

**Discover left Home to become this.** It was a `<details>`, closed by default,
under the Today stack — a recommendation behind a disclosure is one nobody reads,
and a grid of twelve small covers asks somebody to evaluate twelve records at once,
which is a chore rather than a feed. The two blocks that were inside that fold
(Recommended for you, upcoming releases) moved with it and sit **below** the feed:
they answer a different question and they were not the problem.

**This was the first new nav destination since the bar was built**, so it is the
first time the `views` trap was live: that map in `setMode` is explicit and is not
derived from the DOM, and a button added without the matching entry hides every
section and shows a blank page.

### Ranking is a list of signals, not a formula

`SIGNALS` is an array of `{key, weight, score()}`. Each scores **0..1 on its own
terms** and knows nothing about the others; `rank()` sums `weight × score`. Tuning
is editing one column of numbers; adding a signal is appending an object.

| signal | weight | what it reads |
|---|---|---|
| `shortlist` | 5.0 | the only explicit request in the set — somebody said they had not heard it |
| `artist` | 3.0 | your mean score for them, with 50 worth nothing rather than half |
| `listening` | 2.2 | `listening_plays`, log-scaled |
| `genre` | 1.6 | genres you rate highly |
| `collection` | 1.4 | you own it and have never rated it |
| `community` | 1.2 | how the Crate is scoring it |
| `fresh` | 0.7 | recency |
| `repeat` | **−2.5** | shown lately |

**`repeat` is negative rather than a filter**, deliberately: a hard exclusion
empties the feed for anybody with a small crate, and a record seen a month ago and
never rated is worth offering again.

**`ForYou.why(i)` prints the breakdown**, because an ordering nobody can read is an
ordering nobody can tune. Verified with Blonde 94, channel ORANGE 91 and IGOR 88
rated: Tyler's CALL ME IF YOU GET LOST leads on **3.27**, of which 2.28 is artist
affinity, over a community-only UTOPIA.

The context every signal reads is built **once per feed**, not per candidate —
these are all O(crate) scans and doing them inside a scorer makes ranking O(n·m)
over a crate that can run to hundreds of records.

The line under the title names the strongest **positive** signal, so the feed can
say *why* a record is in front of you. That is the difference between a
recommendation and a shuffle.

### Candidates come from things the app already fetches

The community (`fetchTrending`, no catalogue call at all), the artists you rate
highest, the shortlist, and your own unrated shelf. No new table and no new
dependency.

### The audio is thirty seconds and the card says so

The same Deezer preview the player, Recall and the Crate use. **VINALL has no
full-track playback and cannot have any while the catalogue is Deezer's**, so
nothing here says "song" when it means "preview". The Deezer mark is on the card,
which their guidelines ask for and which is the honest label besides.

**The first card does not autoplay.** iOS grants an `<audio>` element permission
inside a real gesture and not before, so a feed that started on load would be
silent on every iPhone, with no error and no way to tell. The first card carries a
play button and everything after it autoplays on scroll — one tap buys the rest of
the session. That is not a degraded mode, it is the only shape that works.

A refused autoplay (`NotAllowedError`) and a record with no clip are **different
answers** and neither is an error worth a banner.

### The art is the card, and the card is the screen

It was a square sleeve floating in a bounded feed with the page's gutters either
side and 210px of nothing under it, which is a website's idea of a feed. The art
fills the card, the card fills the viewport and runs **under** the translucent
nav, and the title and the rating sit on top of it.

- **`object-fit: cover`, never `fill`.** It fills both axes and crops the
  difference, so a square sleeve in a 9:19.5 window loses its sides and is never
  stretched. `fill` is the one-word version of this and it distorts every cover.
- **A blurred, overscaled copy of the same sleeve sits behind it**, so the crop
  blends out into the record's own colours rather than meeting a black
  letterbox. `scale`, not `width`: a blur samples past its own edges and a 1:1
  bed shows a pale rim all the way round.
- **Capped to 460px on desktop.** Full-bleed on a 1,600px window crops a square
  sleeve to a letterbox strip of its middle.

### IT AUTOPLAYS, and the sleeve no longer opens the album

Two separate faults, reported as one.

The observer had `if (!_unlocked) return;` in front of `playCard`, so **nothing
played until somebody guessed that the sleeve was a play button** — and on any
browser that would have allowed autoplay it was silent for no reason at all. The
browser is the only thing that knows whether a gesture is required, so it is
asked rather than guessed at: `play()`, and a `NotAllowedError` comes back as
`'blocked'` and lights the cue. The cost of being wrong is a rejected promise.

The sleeve shared `data-open` with the title, and the handler fell through to
`openAlbum` unless the card was **already** the one playing — so tapping the
artwork of a card whose audio had not started yet (autoplay refused, clip still
loading, observer not fired) threw you out of the feed onto an album page. That
is most taps. `data-play` plays, `data-open` opens: **one control, one verb.**

### The rating bar says what a 2 is

Red through green, with the thumb and the numeral carrying the colour of
wherever the thumb is standing, and 44px of target instead of a 4px line.
`accent-color` takes one colour, so the track and thumb are drawn per-engine —
and **the two vendor blocks cannot be merged**: an unknown pseudo-element
invalidates the whole rule in both, so `::-webkit-slider-thumb,
::-moz-range-thumb` in one selector list styles neither.

### Two things that are measured, not guessed

- **The feed's height.** `calc(100dvh - 210px)` put its bottom **45px under the
  floating nav**, with the rating slider behind it — every term in that guess
  moves, since the header grew when the wordmark did, the search field is not on
  every viewport, and the bar's height is a token. `fitFeed()` reads what
  actually bounds it: the feed runs to the bottom of the window now, and what
  has to clear the bar is the OVERLAY (`--fy-floor`), measured off the bar's own
  box rather than typed.
- **`scroll-snap-stop: always`** is what makes the IntersectionObserver honest.
  Without the snap a card can sit half on screen indefinitely and the 60% threshold
  either never fires or fires for two cards at once, which is how a feed ends up
  playing two records.

**Leaving the tab stops it.** `setMode` only changes `display`, and an `<audio>`
element does not care that the card holding it is hidden.

`VinalListening.byArtist()` was added for the one behavioural signal here. It reads
`listening_plays` through **that module's own key rule** — its `norm()` strips
"(feat. …)" and remaster tails and a local reimplementation would bucket the same
artist two ways and quietly score them zero.

## Suggestions — pushing a record, putting a tag forward

`..._20260921120000_suggestions.sql`, the `Suggestions` module and `#sugg-modal`.
**Apply the migration by hand in the SQL editor**, like the others.

**Two features that are one object seen twice.** Pushing a song to For You and
suggesting a producer tag are both "one person puts a short thing forward,
everybody can see it, and the number worth printing is how many PEOPLE put the
same thing forward". One table with a `kind`, one module, one sheet with two
modes. Two tables would be two sets of RLS to keep in step for no difference in
behaviour, and a third suggestion type later would be a third.

- **The count is people, not taps**, and that is the primary key `(kind,
  user_id, key)` rather than anything in the client. Pressing Back again is an
  upsert; pressing it on something you already backed **withdraws** it, because
  a button that does nothing reads as broken.
- **It is not a vote.** No down-vote and no score: the useful question is "who
  else wants this", and a score invites brigading a table with no moderation
  behind it.
- **Keys are normalised in `suggestion_add`, never in the browser.** Two copies
  of a fold rule is how `album_match_key` and the client disagreed about every
  accented title. There is no insert policy at all, and a guard that fails if
  one is ever added — a direct insert could file "Travis" and "TRAVIS " as two
  suggestions and split the count, which is the one thing this table exists to
  prevent.
- **It folds accents, it does not strip them.** `translate()` rather than the
  `unaccent` extension, because an extension that is not installed is a
  migration that fails, and the guard asserts Beyoncé → `beyonce` and JAŸ-Z →
  `jayz`. Third time this project has had to get that right.
- **`suggestion_list` coalesces `mine` to false.** `auth.uid()` is NULL for a
  logged-out reader and `bool_or` over no matching rows is NULL, which is the
  same three-valued-logic trap that published every visitor's certification
  breakdown. Reading needs no session — what other people have put forward is
  worth seeing logged out, the same line the Crate's score spread draws.
- **Nothing pays Discs.** No counter on `profiles`, no pin-trigger change. That
  is what keeps it cheap: the moment a suggestion is worth currency it is a
  thing to farm from burner accounts and it needs everything Reach needed.
- The tag composer sits at the **top** of the Shop's Tags drawer, above thirty
  rows rather than under them, because the point of it is the tag that is *not*
  in the list. Typing filters as you go, so "what are people suggesting under
  TRAVIS" works before anything is pressed.

## The avatar crop

The photo went from the file picker straight to storage, and every surface that
draws it uses `border-radius: 50%` with `object-fit: cover` — so the browser
cropped it, centred, at whatever zoom the shortest side gave. A group photo
became somebody's shoulder.

**The mask is a CIRCLE and not a square**, and that matters more than it looks:
a square tool over a round frame makes people centre a face in the square and
then lose its corners. What is in the hole is what the avatar becomes. The mask
is drawn **over** the canvas rather than clipping it, so you can see what you
are cutting off — a hole with blackness round it tells you nothing about
whether you have chopped somebody's head.

No library. A canvas, one `drawImage` and a pointer handler; the alternative is
a dependency in an app with no build step that loads every byte of itself on
first paint. **The output is a 512px JPEG whatever went in** — four times the
largest size it is ever drawn at, and a 2MB phone photograph reaches storage as
about 60KB, which matters because the avatar is on every row of every feed.
`apply()` derives its transform from the same two numbers `draw()` uses, which
is what guarantees the file matches what was in the hole.

Verified in the browser rather than assumed: a red/green test image dragged left
comes out green and dragged right comes out red.

## Lists are an order

**Reordering.** A Top 5 whose fourth entry cannot be moved to first is five
records. **Press and hold, not drag-anywhere**: on a phone the list scrolls, and
a row that lifts the moment a finger touches it cannot be scrolled past — every
attempt to reach the bottom would pick something up. 260ms, cancelled by 8px of
movement, because that was a scroll. **The drop target is worked out against
each row's MIDPOINT**, not from what is under the pointer: the row being dragged
is under the pointer the whole time. Desktop keeps native HTML5 drag alongside,
because a mouse expects to pick a row up immediately and waiting 260ms for it
feels broken.

**Fill from an artist.** "All Drake albums" as one tap. It reads the same
discography the Completionist track is built from, so a filled list and a
completion badge **agree about what an artist's discography is** — two answers
to that question in one app would be worse than neither. Features are already
excluded at the album level (`include_groups=album` is the artist's own
releases, and `isNonStudio` takes out the live records and greatest hits); for
songs only the primary artist counts, which is what was asked for by name.

**Songs cost a request per album**, so they are fetched sequentially and capped
at fourteen albums. Twenty parallel catalogue calls is how you get rate-limited
off a token every other surface shares, and the progress line is there because a
button that goes quiet for fifteen seconds reads as broken.

## Long lists skip the work for what is off screen

Measured on a synthetic 600-album / 1,200-song crate, desktop browser. A phone
is four to six times slower than these.

| | before | after |
|---|---|---|
| switch to Albums | 394ms | **48.5ms** |
| switch to Songs | 426ms | **61.4ms** |
| forcing a full layout | 150ms | 77.4ms |
| `renderStats()` | 3.6ms | 0.6ms |
| 31 × `loadAlbums()` | 21.4ms | **1.3ms** |

**Neither cause was the render.** Building the HTML for 600 cards takes 20ms.

1. **Laying them out takes 141ms**, and `setMode` forces that synchronously
   twice per switch — `void _v.offsetWidth` for the entrance animation and
   `positionNavIndicator`'s `getBoundingClientRect`. Both are correct; the fault
   is asking the browser to lay out six hundred cards nobody can see.
   `content-visibility: auto` with `contain-intrinsic-size: auto <n>` lets it
   skip them and **remember** their real size once measured, so the scrollbar
   settles rather than jumping.

   **Not paging, deliberately.** The profile's `.slice(0, 12)` was removed
   because a hard cap with nothing admitting it existed made forty rated albums
   read as twelve, and the Crate has never paged. Every record stays in the DOM.
   Every selector was checked against the markup — the Collection's grid is a
   class and the profile's is `#prof-rankings`, and **a rule for an element that
   does not exist is a performance fix that silently does nothing**, which is
   the hardest kind to notice because the page still works.

2. **`loadAlbums()` was a bare `JSON.parse` of the whole crate**, and there are
   31 calls to it, several inside loops — so one interaction re-parsed the same
   124KB dozens of times. It is cached on the **raw string**, which is what
   makes it safe: `getItem` is free (0.1ms for those 31 calls) and is the only
   thing that can tell us the crate moved, so there is no version counter to
   bump and no writer anywhere — `persist`, `pullAndMerge`'s `lsSetRaw`, another
   tab, the account wipe — that can leave a stale object behind. Cache
   invalidation is the classic place to put a ghost and this arrangement has
   nowhere to put one.

   **The object is shared, not cloned** — cloning 124KB costs what parsing it
   did. The contract is **mutate then persist**, which is what `saveAlbum` and
   `removeAlbum` already do. Mutating and abandoning would leave the cache
   holding a change nothing else knows about; nothing does that, and anything
   new must not start.

## Covers are drawn at the size they are shown — `thumb()`

Reported as the Crate grid scrolling into blank card frames on an iPhone. Every
cover is stored at **1000x1000** (`images[0]` off the catalogue) and the grid
draws it into a ~105px tile: ~4MB decoded per cover, so a crate of a hundred
records is hundreds of MB of bitmaps, iOS evicts them, and scrolling back
redraws empty frames while they decode again.

`thumb(url, px)`, beside `esc()`, asks the CDN for a smaller copy — Deezer takes
any `NxN`, legacy Spotify urls have a 300 variant (`00001e02`), Apple takes any
`NxNbb` — only ever shrinks, and returns an unknown url untouched. Every list and
grid wraps its `<img>` in it (320 for tiles, 160 for song rows, 500 for the
Crate feed's full cards; the album grid picks by its S/M/L size). 320 is 17KB
where 1000 is 107KB. **A new list of covers should go through `thumb()`.** A
single large image (album page, For You, a game's reveal) should not.

`renderAlbums` and `renderSongs` also **skip the rebuild when the HTML would be
identical** (`el._html`) or the view is hidden (`onScreenSkip`) — every rating and
every once-a-minute background merge used to replace the whole grid, throwing
away every decoded cover. Their own `setMode` branch renders them on the way in.
Anything that empties the list must reset `_html`, which the empty states do.

The score on each cover had been under the art-wrap's `::after` scrim the whole
time — 85% black laid over the number it exists to lift. `z-index: 1`.

## The artist utility — `api/_artists.js`

A reusable module rather than a patch in the route, because new artist data keeps
flowing through: the Completion list, the artist hero, the recommendation seeds and
the minigame pools all ask Deezer "who is this" and "what did they release", and
every one of them was answering differently or not at all.

Exports `normName`, `baseTitle`, `classifyRelease`, `dedupeArtists`, `rankArtists`,
`pickArtist`, `dedupeReleases`, `COMPLETIONIST_KINDS`.

### Two artists, one name, and whoever came back first won

Measured, live:

```
/search/artist?q=Steve Lacy
  13158489  "Steve Lacy"            395 fans
     65574  "Steve Lacy"        277,980 fans
   1202284  "Steve Lacy Quartet"     16 fans
```

Both of the first two are an **exact** match on the name. The route resolved names
with `.find(x => loose(x.name) === want)` — first hit wins — so it took the 395-fan
entry, and every discography, hero image and completion list built from it belonged
to a different musician. **The client never saw an error**: it got a perfectly valid
artist with perfectly valid albums, none of which were the ones somebody had rated.

The fix is to **rank rather than find**: exact normalised name beats prefix beats
substring, and among equals `nb_fan` decides — the only field on a search result
that separates a canonical entry from a duplicate, and it does so by three orders
of magnitude.

**Ids are matched first and names only as a fallback**, because an id is an identity
and a name is a guess. "Steve Lacy Quartet" is a different artist and is never
merged in — which is why the comparison is the whole normalised string and not a
prefix.

Every merge is logged. `pickArtist`'s log deliberately carries the merges
`dedupeArtists` made: the first version deduped correctly, recorded why, and then
returned an empty log because there was no longer a contest to report — the merge
happened and nothing anywhere said so, which is the exact property this module
exists to remove.

### `record_type` is a hint; the track count is the evidence

Measured from Travis Scott's real discography:

| record_type | tracks | duration | title |
|---|---|---|---|
| album | 19 | 73m | UTOPIA |
| album | 17 | 58m | ASTROWORLD |
| **album** | **1** | **3m** | **durag activity** |
| ep | 4 | 13m | K-POP (Chopped & Screwed) |

`durag activity` is one track and three minutes and Deezer calls it an album, so a
completion list built on `record_type === 'album'` told people to go and rate a
single. That is the reported bug, reproduced exactly.

Thresholds are the **Official Charts Company's**, because this is a UK app and
there is no reason to invent a definition when the one the charts use is public:
single ≤3 tracks and ≤25 min, EP 4–6, album 7+ or over 25 min.

**`/artist/{id}/albums` returns NO `nb_tracks` at all** — the field is simply absent
from that endpoint, which is why nothing downstream could ever have told. So
`classifyRelease` returns **`confident: false`** when it had only the type to go on,
and the route spends a bounded number of `/album/{id}` lookups settling exactly
those. It is never told a guess is a fact.

**EPs count toward completion and singles do not.** Decided with the owner rather
than assumed, and `COMPLETIONIST_KINDS` is the single place that decision lives. An
EP gets a chip in the missing-albums list, because a four-track entry in a list
headed "albums left" reads as a bug in the list unless the list says what it is.

`dedupeReleases` collapses editions, and has a second pass for editions that
**rename** rather than annotate — "eternal sunshine deluxe: brighter days ahead"
does not reduce to the same key however the words are stripped. That pass is gated
on the edition flag, without which "Rodeo" would swallow a record genuinely called
"Rodeo 2".

Result: Travis Scott's 11 typed releases become **8 albums**, no single, no
duplicate JACKBOYS 2. Ariana Grande's "Dangerous Woman (Edited)" and "eternal
sunshine deluxe: …" both fold into their originals.

### Accents fold, they never strip

`normName` normalises NFD and drops the combining marks **before** stripping to
`[a-z0-9]`. Doing it the other way turns Beyoncé into `beyonc` and JAŸ-Z into
`jaz`, which match nothing — the same bug that cost five covers in the artwork
pass, and the same bug that had to be fixed a second time in SQL (see
`album_match_key`).

## Discs (`view-rewards`)

Called **Shop** in the nav and the heading as of the rebrand. The view id, the `views`
entry in `setMode`, `renderRewards`, `data-mode="rewards"` and every `rw-` class are all
still `rewards` — renaming those buys nothing and walks straight into the `setMode` trap
below. **This is a display rename**, the same arrangement as Album Blitz becoming Cover
Fire with `blitz` left in every id, RPC and award key.

**Note that two things are now called Shop**: this page, and the cosmetics modal it opens.
Flagged rather than resolved — renaming the modal is a decision, not a fix.

**The header chip carries the balance**, abbreviated: 26,432 → `26.4k`, with a trailing
`.0` dropped because "26k" and "26.4k" are both four characters and "26.0k" claims a zero
that is rounding. `abbrevDiscs` is on the Wallet module. It was hidden under 700px because
six controls did not fit a 402pt bar; it is back because a currency you cannot see is one
you forget you have, and it fits because the count is now about four characters however
large it gets.

`countUp` takes a **formatter** for that reason — the header is abbreviated and the Shop's
own balance is not, and a counter that animates in one format and lands in another is a
number that visibly changes shape as it stops.

The seven-day login ladder, **The Draw itself**, and a door to The Shop. That is the whole page.

**The Draw lives here and nowhere else.** It was a card in Minigames *and* a fourth tab in
Collection, neither of which is the section named after the currency it spends — and it is not
a minigame, it is the currency's other half. The reel's markup sits inside `view-rewards` as a
**sibling of `#rewards-body`**, wrapped in `#draw-block`, because `renderRewards()` replaces
`#rewards-body`'s innerHTML and the reel module holds live references to `#draw-window` and
`#draw-strip` — rebuilding those underneath it mid-spin drops the strip on the floor. That is
the same reason it was a sibling of `#col-body` before it moved. `#draw-block` exists so the
heading and the reel hide together for a logged-out visitor, whose render returns early.

**It used to explain itself and no longer does.** There was a paragraph above the ladder, a
card describing the album banner, and a table listing every rate in the game. All of it was
true and all of it read as a manual — which is the wrong shape for a currency. Finding out
that answering a question on Today pays, or that the Draw is where Discs go, is the
interesting part, and printing it up front spends that discovery to save a sentence.

The ladder keeps its numbers, because they are the reason to come back tomorrow and **nobody
can discover a schedule**. That is the line: what you could not find out by playing stays on
the page; what you would enjoy finding out does not.

**The ladder is the claim, and it is the only one.** There were three Claim buttons for one
action: a bar above the ladder, a strip on Home, and the ladder itself. Both extras are gone.
They were not merely redundant — each was another place to get the state wrong, and the Home
strip did exactly that (below). The live day is a `<button>`, it glows, and pressing it takes
the day.

**The nav dot is off too** — `DOT_ON = false` in the Discs module, the state it computed kept
whole and simply not applied, so this is a switch and not a removal. It was the last thing
advertising the claim from elsewhere, and it read as a notification badge: a pulsing dot on a
nav item means *something has happened*, and what it actually meant was "the ladder is where
it always is and today is unclaimed", which is true every morning. **A badge that is lit most
of the time is not a badge.** Note that it renders in `var(--gold)`, which is themed — under a
pink skin it is a pink dot, which reads even more like an alert. The class is cleared rather
than left alone, so a dot painted before this shipped goes on the next render rather than
sticking until a reload. Nothing advertises the claim from elsewhere now; the ladder is it.

### `login_last_date` was read in three places and written in none

Fixed in `..._20260914120000_login_returns_last_date.sql` plus the client half. Worth reading
before adding any field the client decides things with.

`claimedToday` — in the ladder, the nav dot and the old Home strip — compares
`Wallet.get().login_last_date` against today in UTC. Nothing ever put that value in the state
object: not the initial literal, not `load()`, and `wallet_daily_login` did not return it. So
it was `undefined` on every render since the feature shipped and **`claimedToday` was
permanently false**.

The symptom was not "nothing happens". It was worse than that: you press the live day, the
server pays, and because `login_streak` updates while `login_last_date` does not, the ladder
re-renders offering the **next** day. Press that and the server correctly answers
`claimed_already` and pays nothing — while the tile still animates. The first claim each day
worked; every press after it was theatre over a no-op, which is indistinguishable from a
broken button.

Three things to take from it:

- **A value read in three places and written in none should be impossible to miss, and was
  not**, because every symptom looked like a correct second press.
- The fix is the **server returning the field**, not the client inferring "it must be today".
  Inferring is exactly how `payFor()` drifted from the pay formula. `dailyLogin()` keeps a
  fallback for a new build against an old function, and it calls `reportIssue` when it fires
  rather than papering over the skew.
- The claim handler no longer bursts on `claimed_already`. Firing the confetti for a claim
  that paid nothing is the same lie in miniature.

The ladder also now draws what the server is *about* to do rather than what it last recorded:
a streak more than a day stale is shown as zero (mirroring `v_gap`), and a completed week with
today unclaimed shows an empty board with day one live rather than seven ticks and a glowing
day one contradicting each other.

- It is a `<button>` rather than a `<div>` only when it is live, so it needs `font: inherit`
  and `width: 100%` back — a button inherits neither.
- **The glow is the only affordance on the page that says "take this"**, so it stops the
  instant the tile is pressed (`.taking`). A re-render is a round trip away and a tile still
  pulsing after a tap reads as ignored.
- Day seven's `celebrate()` lives in `Wallet.dailyLogin()`, not at the two call sites, so the
  claim reads identically from the ladder and from the Home card. Day seven pays **no Discs**,
  so without it the biggest day is the only one that says nothing when you take it.

Two traps here:

- **`views` in `setMode` is an explicit map, not derived from the DOM.** Adding a nav button
  without adding the matching entry hides every section and shows a blank page.
- `LADDER` in the Discs module mirrors `v_ladder` in `wallet_daily_login()`. **Change one and
  you must change the other** — this is display only, the server is what pays. A third copy
  lived in `renderHomeClaim` and went with the Home strip.

## The Collection

Records you buy with Discs and keep (`..._20260913100000_collection.sql`, `view-collection`,
`api/collection-buy.js`, `api/collection-prices.js`).

**The distinction from Bid Wars is the whole design.** A war is a match: it starts, it
resolves, the records were never yours. This is a position you hold. Both read the same
valuation, so knowing what a record is worth pays off in two different games.

- **Not exclusive** — two people can own the same album. A one-owner-per-record version is a
  far sharper game, but it needs a way to take a record *off* somebody, and without that the
  first week permanently decides the standings.
- **Price is `streams / 250,000`.** Raw totals are unusable — Views is 12.81bn streams.
  Divided down it fits what people actually earn: Views 51,240 Discs (about two days of doing
  everything), In Rainbows 9,280, The Money Store 720. **Linear, not compressed, on purpose**:
  the hundred-to-one spread is what makes a famous record a target and an obscure one
  affordable, and a square-root curve would flatten exactly that.
  **The divisor moves with the economy and nothing enforces it** — 5,000,000 to 1,250,000 to
  250,000 across the 4x and 5x passes, each time in lockstep with a migration. Change the
  rates without it and every record goes either free or unbuyable.
- **The browser never names a price.** `/api/collection-buy` values the album itself and calls
  `collection_buy_from`, which is service-role only. Same rule as `wallet_buy` taking a key and
  never a cost — a client that could name its own price could buy a twelve-billion-stream
  record for one Disc.
- **Selling refunds 70%.** Churning has to cost something, or a net worth only measures how
  many times somebody has been round the loop. `collection_sell` takes no price: the refund is
  derived from the stored row, so it is safe to expose straight to a signed-in client.
  - **70% of what you PAID, never of what the record is worth today**, and the Sell button
    read the wrong one of those on the Market tab. `card()` printed `a.price * 0.7`, which is
    right on the shelf — there `a` *is* the collection row — and wrong on the Market, where
    `a` is a market row carrying today's valuation. Worse, `priceSweep` deliberately skips
    anything you already own, so that price was never filled in and the button sat at
    **"Sell 0"** while the confirm dialog underneath it correctly offered thousands.
  - Nobody lost anything: `sell()` reads `_mine` for both the figure and the confirm text, and
    the server derives the refund from the stored row regardless. It was a button and a dialog
    disagreeing, which costs trust rather than Discs — but on the most expensive control in
    the app that is still the wrong place to be approximate.
  - The Market now passes the collection row's `price` in as `opts.paid`. **No paid price
    known renders a bare "Sell"**, not "Sell 0": a refund of zero is a fact about the record
    and this would be inventing it, the same line the market's "cannot be priced" wording
    draws.
- **The market page prices from the `album_plays` cache**, never inline. Twenty uncached
  albums would be twenty kworb fetches in one serverless invocation, which times out. So the
  `GET` still returns those rows with `price: null` — and **the page fills them in itself**,
  which is the part that changed.
  - **It was a button, and the button lied.** An unpriced card said "price on request" and
    offered *Price it* — which did not price the record, it priced it **and bought it**,
    because "Price it" was the Buy button wearing a different word. One tap, no number shown
    first, Discs gone on a record that might have cost 51,240 of them. **A control that names
    one action and performs two is the worst shape a button can have**, and it was on the most
    expensive control in the app.
  - `priceSweep` walks the nulls in chunks of five and patches each card where it stands.
    Chunks go **one after another, not together**: each uncached artist costs a kworb page
    fetch, and five parallel invocations all scraping the same site is how you get rate-limited
    off it. The button now only ever appears with a real number on it.
  - **Cards are patched in place, never re-rendered.** A shelf that redraws under you every few
    seconds while you are reading it is worse than a slow price, and a re-render throws away the
    scroll position — the same reason the Shop reads and restores its own `scrollTop`.
  - **`_sweep` is a token, not a flag.** Switching tab, searching and buying all re-enter
    `render()`, and a chunk landing afterwards must not write a price onto a grid that has gone.
    Same shape as the player's `loadTok` and the Cover Fire card's fetch token, for the same
    reason: the slower request would otherwise land last and win.
  - **The valuing is a `POST` on the same route, not client arithmetic**, because
    `priceFromStreams` and its divisor are the server's and the divisor moves with the economy.
    A second copy in the browser is a second copy to forget, and the failure is every record in
    the market priced wrong at once. It writes every result back to `album_plays`, so the work
    is done once for everybody.
  - **It consults `my_sealed_albums()` and fails closed.** A market card printing a record's
    exact value beside a live Bid War board would unseal it just as surely as the public
    `/api/album-streams` did. If that check cannot run, nothing is priced.
  - `PRICE_CHUNK` mirrors `BATCH` in the route, which **slices** anything past it rather than
    refusing — a short answer is a 200. So the client marks any id it asked about and did not
    hear back on as retryable **and reports it**, rather than calling it "cannot be priced":
    that would be inventing a fact about a record because two constants stopped agreeing.
  - A record kworb genuinely cannot match says "cannot be priced" and loses its Buy button —
    that is a real and permanent answer, not a retry. A failed batch says "price unavailable
    just now" instead, and the sweep carries on: one bad chunk is not a dead market.
- **One owned copy per record, and a record is not an id**
  (`..._20260918110000_one_copy_per_record.sql`). Reported as "you can buy an album you
  already own as a Mythic pick".

  **The limit was never what failed.** `collection` is `primary key (user_id, album_id)` and
  both definer functions already raise on it. What happened is that ONE RECORD HAD TWO IDS:
  bought before the catalogue moved, it carries a Spotify base62 id, and the Market now
  offers the same record under Deezer's numeric one. Different ids, primary key satisfied,
  second Blonde on the shelf. Exactly the shape of the Crate's "Your call" bug — same
  record, two keys, no match — and the same answer: fall back to the name.

  Both halves. The client indexes ownership by id **and** by normalised name (`colKey`), and
  **folds the name matches back into the id set** — without that the card renders correctly
  and then GROWS a pick button a second later, because `priceSweep` decides on a plain id
  lookup as each price lands. The limit itself is in SQL, under all the purchase paths
  rather than on the button, for the same reason `wallet_buy` takes a key and never a price.

  **On the pick path the check runs BEFORE the pick is spent.** A pick decremented and then
  refused would cost somebody a Mythic prize for a record they already have.

  `album_match_key` **folds accents rather than stripping them**, and the first draft
  stripped: JavaScript's NFD turns Beyoncé into `beyonce` and a bare `[^a-z0-9]` in SQL
  turns it into `beyonc`, so the two languages would have disagreed about every accented
  title. `translate` rather than the `unaccent` extension — an extension that is not
  installed is a migration that fails. There is a guard for it.

  **Nothing is re-keyed and nothing existing is deleted.** Anybody already holding two
  copies keeps both: merging rows means choosing which price and which `bought_at` are real,
  which is a decision with no right answer and not one to make on somebody's behalf inside a
  bug fix.
- **Collections are publicly readable**, like ratings — other people seeing what you built is
  the point. There is **no INSERT or UPDATE policy at all**, so the only way in is the definer
  functions.
- `collection` is in `delete_my_data()`. See the note there: missing that line is how
  `app_state` survived account deletion for weeks.
### Completion is on the album page, and open

`primeCompletion` used to render a teaser with a **Show progress** button and load the
discography only when it was pressed. Nobody pressed it, because it sits under the tracklist
and below the fold. It draws itself now: what is left to rank by an artist you are already
looking at is the most actionable thing on that page.

It costs nothing to open — `fetchStudioAlbums` caches per artist in memory *and*
localStorage, so only the first visit to an artist is a request, and `openAlbum` has already
made one for the tracklist by then. A Spotify outage gates the page either way, so this adds
no new exposure to the `showGate` trap that caught `commitCall`.

**Every row carries the sleeve.** A discography as a column of titles is a spreadsheet; the
cover is how anybody recognises a record they have not got round to, and it is the thing the
list is asking them to go and rate. A rated row dims its art and ticks green, an unrated one
stays at full strength — so the gaps are what the eye lands on rather than the ticks.

### One free spin a day, items in full and Discs at a quarter

`profiles.spin_free_date` (`..._20260916140000_daily_free_spin.sql`), the same shape as
`login_last_date`. `wallet_spin` sets the cost to 0 and stamps the date in the same
transaction that grants the prize, so there is no window where a second call is also free,
and **the column is pinned** — without that line in `pin_profile_economy` a client clears the
date and spins free on every reload.

`spin_free_available()` exists only to label the button, and a database without the migration
answers with an error, which the client reads as "not free" rather than promising a free spin
it cannot deliver.

**The quarter is the whole design, not a compromise.** A straight free spin injects the
pool's full 2,993 daily — ~21,000 a week, more than the entire login ladder, and most of
what `..._20260915140000` had just removed from the income mix. So `v_share` scales the
**Disc** payouts only:

| | |
|---|---|
| a theme, banner, flair, frame, tag or album pick you do not own | whole |
| Discs, and the Disc consolation for a duplicate | a quarter |

**Items are sinks, not currency.** Handing somebody their first theme costs the economy
nothing and is the outcome that makes a free spin feel generous; the Disc rows are the dull
result nobody is playing for, so quartering them takes the money out of exactly the outcome
you would rather not land on. The jackpot survives as a real moment at 25,000 on a 0.3%
roll.

That lands it at **~456 Discs a day for a fresh account** (which wins items, not duplicates)
and **~748 for one that owns every drawable cosmetic** — 3,200–5,200 a week against ~70,000
for a realistic week of play, so about 5% of income rather than a quarter of it.

A **paid** spin is untouched: `v_share` is 1, the pool is the same, 2,993 against 5,000
still holds. The sink rule was never in danger — that rule is about what a paid spin returns
— but the faucet beside it was.

`v_pay` is computed once and used at all three places a Disc payout happens. **The picks
branch is deliberately left alone**: `amount` is a count of records there and not money, so
scaling it would quietly turn three free albums into one. There is a guard that fails the
migration if any raw `v_item.amount` is still being added to `discs`, because a single
missed site means that row pays full price on a free spin.

- **Album picks** (`profiles.album_picks`, Mythic only, three at a time) claim any record for
  nothing. `/api/collection-buy` takes `pick: true` and calls `collection_claim_pick_from`
  instead of `collection_buy_from` — the route decides *which function*, never whether the
  caller has a pick, which is checked in the function. The record is stored at its **real
  price**, because a free record worth nothing would make the prize one you would not want,
  and marked `via_pick` so it cannot be sold. See The Draw for why that restriction is
  load-bearing rather than flavour.

## Playing a track

The track number on every row of an album page is a button, and pressing it plays the
record **in VINALL** — a bar at the bottom with pause, a scrubber, next, previous and
lock-screen controls. `VinalPlayer` and `Play` at the bottom of `index.html`, plus
`api/preview.js`.

### There is no pause link, and that is why VINALL owns an `<audio>` element

The first version handed the record's URI to the operating system and let whatever
Spotify was running pick it up. **Verified end to end on Windows 2026-09-16** — with
Spotify not running at all, `spotify:track:19YKaevk2bce4odJkP5L22` cold-launched the app
and its window title became `Frank Ocean - Nikes`, which Spotify only shows once a track
is loaded and playing.

Then pause was asked for, and the honest answer is that **a `spotify:` link has exactly
one verb**. Fired at a live client, all of these did nothing at all:

`spotify:pause` · `spotify:playpause` · `spotify:app:pause` · `spotify:action:pause` ·
`spotify:internal:pause` · the same track twice (it plays, it does not toggle) · a bare
`spotify:` · `spotify:search:blonde` over a playing track (it kept playing)

Windows accepted every one, because Spotify claims the whole scheme. Spotify ignored
every one. The vocabulary is one word long and the word is *open this*. Do not go looking
for a second verb; it was looked for.

There is a second reason and it is worse: **VINALL cannot read Spotify's state either.**
Even given a pause link, the button would not know whether to show ▶ or ⏸ and would be
wrong about half the time. A pause button that might be a play button is worse than none.

So pause requires owning the sound. Everything else follows from that, including
`navigator.mediaSession`, which puts real controls on a phone's lock screen — something
no embed or iframe can do.

The alternative was Spotify's own `/me/player/*`, which does all of this perfectly **for
five people**. See the Development Mode note below.

### Nothing launches Spotify by itself, and that is the point

Launching the app **takes the whole screen**: Spotify raises its own window, and no web
page can stop it once the OS has the URI. There is no flag, no target and no timing trick
— the only way not to be thrown out of VINALL is not to throw.

So a track with no preview anywhere does not hand off. The bar goes into an **offer**
state — title, artist, and one button — and the listener decides. *Leaving VINALL should
always be something somebody chose, never a side effect of pressing play.*

### Deezer first, Apple second, and the numbers behind that order

| source | how | measured coverage |
|---|---|---|
| **Deezer** via `/api/preview` | one request per album, edge-cached a week | **100%** on Blonde, IGOR and In Rainbows |
| Apple iTunes Search | one client-side sweep, filtered on `collectionName` | In Rainbows 100%, Graduation 100%, Blonde 65%, **IGOR 17%** — ~70% overall |

Apple was first because it answers CORS and needs no key, so it could be called straight
from the page with no server at all. Its catalogue simply thins out on streaming-first
records, and 17% on IGOR is what forced the change.

Deezer sends **no CORS headers**, which is why `api/preview.js` exists. That is normally
the worse trade — every listener then shares one IP and one rate limit — except an
album's preview list is public, identical for everybody and effectively immutable, so it
is cached at the edge for a week. **Deezer is hit about once per album ever, not once per
listener.** A miss is cached too, for a day, or a record Deezer does not carry re-spends
the budget on every visitor.

Apple stays as the client-side fallback, so a dead route or a missing record still leaves
the browser able to find it alone. The route **never 500s into the player**: an empty list
means "try Apple", and a record that will not play is a row that offers the handoff. Both
are ordinary states.

Two things that cost time and should not be rediscovered:

- **`collectionName` is the guard against covers, and it is load-bearing.** A search for
  Tyler's EARFQUAKE returns a tribute act and a *lullaby rendition* above the original —
  and does not return the original at all. The Deezer route scores its album match for
  the same reason.
- **A per-track fallback was built, measured and deleted.** Across 53 tracks it recovered
  exactly **zero** that the album sweep had missed, at one request each. Anything a sweep
  cannot find, a narrower search cannot find either. Do not add it back without measuring.

The route returns **raw titles**, not a normalised map: the player already has a `norm()`
and matching it server-side would be two copies of one rule waiting to drift, the same
arrangement `LADDER` against `v_ladder` is written up to avoid.

Both Apple's and Deezer's terms want the clip kept beside a link back, so `#pb-src` names
whichever source served the audio. It is not decoration.

### Deezer's clip urls are SIGNED, and caching them as metadata killed playback

The header of `api/preview.js` said an album's preview list is *"public, identical for
everybody and effectively immutable"*. The first two are true. **The third is not**, and it
cost the app its audio.

Every clip url carries `?hdnea=exp=<unix>~acl=...~hmac=...` — a signature valid for about
**ten minutes**. After that the CDN returns **403**. VINALL was holding those urls in four
caches as though they were facts about a record:

| | was | why it is wrong |
|---|---|---|
| `/api/catalogue` `path=album` | a week | `preview_url` on every track |
| `/api/preview` | a week | the whole clip list |
| `spotifyGet` localStorage | a day | the album response, clips included |
| `spotifyGet` memory cache | **forever** | no clock of any kind |

So a record played for whoever opened it first and was silent for everyone else — *"could not
play that preview"*, no reason offered — until the cache aged out up to seven days later. It
looked exactly like a regression in whatever had shipped most recently, which is the worst
property a bug can have.

All four expire in **four minutes** now, which leaves every url at least five of its ten when
it reaches somebody, and the two routes carry **no `stale-while-revalidate`** on purpose:
serving stale here means serving an expired signature, which is precisely the failure. Things
that genuinely are immutable keep their long caches — search, artists, discographies, and
`/api/preview`'s miss case.

The cost is Deezer hit per album per four minutes rather than per album ever, and that is the
right way round: **a rate limit is a bad minute; a cached dead link is a record that cannot be
played for a week and never says why.**

**The rule worth keeping: a url with a signature in it is not metadata, it is a credential.**
Cache it for less than its lifetime, never revalidate it stale, and check for an `exp=` before
deciding how long anything holding it may live. `album_plays`, `album_market` and the
catalogue's own week-long caches are all fine — none of them carry one.

Found by fetching what the live route hands out: 403 on every track, and a freshly issued url
with six and a half minutes left on its clock.

### The unlock timer was killing the track the same tap had started

The bar filled in correctly, the row lit up, the media session carried the right title,
and the audio sat at 0:00, paused. Every time.

`unlock()` primes a silent clip so iOS grants the element permission inside a real
gesture, then tidies up on a `setTimeout(0)`. `playIndex()` calls `unlock()` and sets the
genuine `src` a microtask later — so **the timer always landed after the real source**,
and its `pause()` + `removeAttribute('src')` stripped the track the very same press had
started. Not a race; guaranteed. The cleanup now runs only while the source is still the
silent clip.

Worth knowing how it was found, because everything downstream looked healthy: a fresh
`new Audio()` on the identical URL played first time, which ruled out autoplay policy,
the preview URLs, CORS and the whole resolution layer in one step.

### The player fills `listening_plays`

`..._20260916230000_listening_note_play.sql`. **Apply it by hand in the SQL editor**, like
the others.

That table was built for an import of the user's own Spotify data export, because Spotify
hands out no per-user listening data at any tier this app can reach. Almost nobody
requests an export — so `findRinsed` and `findAbandoned` have sat *first in `buildQueue`*
reading an empty table for most accounts since they shipped. Now that VINALL owns the
audio it can observe a play directly.

- **`listening_note_play()` takes no count.** It takes the track and adds exactly one
  play — the same rule as `wallet_buy` taking a key and never a price — and the migration
  has a guard that fails if the function ever grows a `plays` parameter. An upsert could
  not do this anyway: it *replaces* the row, so a browser would have to read-modify-write
  and lose a play whenever two devices overlapped.
- **Twenty of the thirty seconds counts.** A preview heard to the end is exactly Spotify's
  own 30-second definition and no more; a tap and a skip is not a play, and counting one
  would make "what have you been rinsing" mean the opposite of what it says.
- **Time is accumulated, not read off `currentTime`.** Dragging the scrubber to 0:25 buys
  nothing — a jump shows up as a gap bigger than a tick and is discarded — and the real
  listened milliseconds are sent, never a flat 30,000.
- **`source` is left alone on an existing row** and set to `'vinall'` only on insert, so an
  imported history is never quietly relabelled. `album` and `track_uri` fill a gap and
  never overwrite: the import carries better metadata than a preview lookup does.
- **The key is built in the listening module, not the player.** `k` is that module's rule
  (it mirrors `normTitle` in `api/_streams.js`) and a second copy of it next to the audio
  code is a second copy to drift. The player calls `VinalListening.noteListen()` and knows
  nothing about keys.
- A failed RPC is reported through `reportIssue` **once per session**, not per track:
  the usual cause is the migration not being applied yet, which is the normal state on
  this project, and a handled error with no report at all is worse than an unhandled one.

#### The URI is `deezer:track:`, and getting that wrong would have been permanent

The player shipped writing `'spotify:track:' + cur.id` — and `cur.id` is a **Deezer** track
id, because the catalogue moved and the player reads its tracks off it. That is a fabricated
Spotify URI naming nothing on Spotify, filed in the same column and the same format as the
real ones an import puts there, with nothing to tell them apart afterwards.

**It was caught before the migration was applied, which is the only reason it is not
permanent.** `listening_note_play` does `track_uri = coalesce(existing, excluded)` — fill a
gap, never overwrite, which is right for its stated purpose because an import carries better
metadata than a preview lookup. The consequence is that **whichever source inserts first owns
that column for good**: the `k` merge key is `artist|track`, so a play and an imported row for
the same track become one row, and a fake id written first would block the real one forever.

Same defect as the two dead `spotify:` links the catalogue switch left behind, one level
worse — those built a bad link at render time, this one would have written it to the database.
`trackIdOf` accepts **either prefix** and hands back the id, because both name the track
honestly and the ratings map it is looked up in already holds both kinds of key.

**Applying the migration will not make the two finders start firing, and that is expected.**
`findRinsed` wants 15 plays of one track and `findAbandoned` wants 20 plays plus **240 days**
of silence — thresholds sized against an import covering years. Fed by 20-second listens to a
30-second preview, the first `findAbandoned` card is not reachable before roughly May 2027.
The table still has to start filling sometime, so the migration is right to apply; whether
those thresholds should differ by `source` is a separate decision and should not be bundled
with anything.

### A custom-scheme navigation fails silently, so nothing may claim success

If Spotify is not installed, firing `spotify:track:` does **absolutely nothing** — no
error, no event, no rejected promise. So the handoff never says "playing". It watches for
the page to lose focus (`blur`, `pagehide`, `visibilitychange`), because an app coming
forward is the only evidence available, and after 1.4s with none of them it offers the
web player.

**That offer is worded as a question and must stay that way.** Losing focus is evidence an
app came forward, never proof that none did: Spotify *already running* can take the URI
and start playing without raising a window, and the panel would then appear over a track
that is audibly playing. "Didn't open?" is harmless when wrong. "No Spotify app answered",
which shipped first, is a lie in the register this file keeps warning about.

Desktop autoplay is **not guaranteed** either — one test run opened Spotify and left it
idle on "Spotify Premium". Usually it plays; occasionally it just opens the app.

### Why a player at all, rather than Spotify's

This app is in Spotify's **Development Mode**, capped at **five authorised users** since
February 2026, with Extended Quota gated behind a registered business at 250k MAU. The cap
is visible in this repo — probing the live API through `/api/app-token`:

| | |
|---|---|
| `/albums/{id}`, `/albums/{id}/tracks`, `/artists/{id}`, `/artists/{id}/albums`, `/tracks/{id}` | 200 |
| `/search?limit=10` | 200 |
| `/search?limit=20` | **400 Invalid limit** |
| `GET /albums?ids=` (batch), `/artists/{id}/top-tracks` | **403 Forbidden** |
| `popularity`, `available_markets` | **gone** |

So the note under Daily Drop — "search limit **10** — anything larger is a 400" — is not a
Spotify quirk somebody found, it is the February 2026 restriction, and VINALL survives
that migration only because it fetches single items everywhere. Two other things came with
it: the app owner must hold active Premium or the whole app stops, and refresh tokens now
expire **six months from original consent** rather than from last refresh.

Neither the player nor the handoff touches any of it.

### Structure

- `#player-bar` is a **direct child of `<body>`**, a sibling of every view. The album page
  rebuilds its `innerHTML` constantly and a player inside it would be destroyed mid-note —
  the `#draw-block` rule again. `z-index` 160, under the modals.
- A row only knows its **index**; the player holds the record. Re-rendering the list
  cannot strand the queue that is playing.
- The click handler is delegated on `document`, so `renderTracks()` re-wires nothing.
- One `<audio>`, created once and reused forever. iOS will not let a *new* element play
  outside a gesture.
- `next`/`prev` skip past unplayable tracks via `seekPlayable` rather than stopping dead.
- Nothing is marked as unplayable until the sweep lands: "no preview" and "not looked yet"
  are different claims.
- `.song-row .idx` sets `width: 24px` and outranks a bare `button.idx`, so the circle
  first shipped as a 24×26 oval. Restated at matching specificity. Measure the rendered
  box, not the rule.

### The bars

The playing row shows a three-bar equaliser in its circle instead of the ▶.

A ▶ on the row that is already playing says *press to play* over a track that is playing —
the same wrong-verb problem the bar's own toggle has to solve — and the list had no way to
say *this one, now* while scrolling a twenty-track record. The bars are also the only moving
thing on the page, so they are how you find your place after scrolling away.

- **The spans are in the markup on every row**, hidden until the row wears `.playing` or
  `.paused`, rather than injected into whichever row is playing. `renderTracks()` rebuilds the
  list constantly and the player finds its row by index — a node the player added would be
  wiped by the next render while the track carried on. Same reasoning as `#player-bar` being a
  child of `<body>`, one level down. An unplayed row costs three empty spans.
- **Paused is its own class, not the absence of one.** `paint()` used to call `markRows('')`
  whenever the audio was paused, so pausing made the list forget which track the bar at the
  bottom was still holding — and pressing play again is one tap on a row you can no longer
  find. Only `noPrev` genuinely owns no audio. The paused bars freeze rather than disappear,
  which is what paused looks like.
- **Heights animate, not transforms.** A scaled bar grows from its centre; these sit on a
  floor. Three durations, none a multiple of another, so the pattern does not visibly loop —
  the scrolling-gradient rule one dimension down.
- **The ▶ and the ↗ lose to the bars on the playing row, including on hover.** Hovering the
  row that owns the audio must not make it look unplayed, and the hover rules are written at
  `.song-row:hover button.idx .pi`, so beating them takes matching specificity. This is the
  same trap as the 24×26 oval directly above.

## The catalogue is Deezer's

Every album name, artist name, tracklist, cover and search result comes from **Deezer**, via
`api/catalogue.js`. No catalogue request carries a Spotify token. The stream valuation below
still mints a Spotify token server-side, but nothing a user sees goes through it.

### Why, in one definition

The Developer Terms define **"Spotify Content"** as *"any content, data, information or material
made available through the Spotify Platform ... cover art, musical works, podcasts, artist
biographies, song lyrics, **metadata**, playlists"*.

Metadata. Album and artist names being Spotify's is what kept four clauses live no matter how
much artwork was moved:

- *"Do not create a game, including trivia quizzes."*
- *"Do not create any product or service which is integrated with streams or content from another
  service."*
- *"Do not analyze the Spotify Content ... creating new or derived listenership metrics ... or
  building profiles of users."*
- *"Do not store Spotify Content indefinitely"*, with local caching limited to **temporary**
  caching of metadata and cover art.

None of those is designable-around, because games, Taste Match and remembering what you rated
forever **are** the product. And none has a written-approval carve-out — ringtones have one,
mimicking a core experience has one, trivia quizzes do not. There was nothing to ask for.

### It is a switch, not a migration

Every catalogue request already went through one `spotifyGet(path)`, and about twenty call sites
read Spotify's field names. So `_toCatalogue()` translates the **path** and `/api/catalogue`
answers in **Spotify's response shape**. Nothing above that line knows which service replied, and
reverting is the same one function. It is a compatibility translation; nothing there calls
Spotify or claims to be it.

**Legacy ids are not re-keyed.** A record already in a crate carries a Spotify base62 id Deezer
has never heard of — so `openAlbum` sends `?name=&artist=` and the route resolves by name.
Ratings, the Collection, Certification and score history keep their keys untouched. No table was
re-keyed and nobody's crate was rewritten. New records get Deezer's numeric ids.

**Every caller that can hold a legacy id must send a name, and three of them did not.** The
symptom was three 400s from `/api/catalogue` on every logged-out load, which is exactly the
shape this is: the route is *correctly* refusing a request it cannot serve, and the fault is
upstream. Three, because `related-artists` is dead so the candidate list is just the three
recommendation seeds — each one an artist id taken from a record in the crate.

- **Recommendation seeds.** `addCand` was already keeping the artist name; the call simply
  did not pass it. A pre-switch crate therefore produced no recommendations at all.
- **`pickNewrelArtist`** reads `fav_artist` off the profile, which may have been saved before
  the switch.
- **`/artists/{id}` — the plain artist branch — had no legacy handling at all**, in neither
  `_toCatalogue` nor the route, so it went to Deezer as a base62 string and came back a
  **502** rather than a 400. It resolves by name now like the other two, and an artist the
  search cannot match returns a **200 with an empty `images` array** rather than an error:
  "no picture" is a real answer the caller already handles, and it must not gate the page.

The rule worth keeping: `/albums/{id}`, `/artists/{id}` and `/artists/{id}/albums` all take a
legacy id and all three need `?name=`. Adding a fourth path that accepts an id means deciding
this again, and a numeric Deezer id skips the name branch entirely, so passing one always costs
nothing.

### What deliberately stayed on Spotify

**Stream valuation.** `_streams.js` needs the Spotify **artist id**, because that is how kworb
indexes its tables (`kworb.net/spotify/artist/<id>_songs.html`). Bid Wars, Collection prices and
Higher or Lower's streams mode cannot follow the catalogue across without re-pricing the economy.

Deezer offers a replacement if that is ever wanted — album `fans`: Views 560k, Thriller 390k, In
Rainbows 131k, The Money Store 23k. But that is a **24:1 spread where streams give 100:1**, and
the Collection section explains why the wide spread is deliberate. Changing it means purging
`album_plays`, clearing pending wars and moving everybody's net worth — its own migration, as
`..._220000_purge_stale_values.sql` already established. Do not bundle it with anything else.

`/artists/{id}/related-artists` returns null from the translator. Spotify removed that endpoint
themselves, so it was already dead.

### Two links that broke the moment ids stopped being Spotify's

Caught on a screenshot, not by a test. The album page built `open.spotify.com/album/<id>` out of
a **Deezer** id (a 404), and the player's "Full track" fired `spotify:track:<deezer id>`, which
names nothing — Spotify opens and sits there, and nothing anywhere would have reported it.

**Both search by name now.** A search URL needs no id, no API and no token, cannot be invalidated
by a catalogue change, and works where Spotify files a record under a different id.
`Play.track()` takes `{name, artist}`, never an id.

**Attribution follows the data.** The footer and Settings credited Spotify for artwork and
catalogue data Spotify no longer supplies — not merely stale, but what Policy II calls misleading
use. They credit Deezer now, and the Spotify mark survives only on the two controls that link
**to** Spotify, which is what a mark is for.

### Playback: the clip comes off the track, not a second search

Most tracks would not play, and the cause was that the player threw away the preview it was
handed and went looking for another one.

`/api/catalogue` returns `preview_url` on every track, off the same Deezer album the page is
showing. `setAlbum()` dropped it, then ran a **second, independent album search by name** and
matched tracks to that album by normalised title. A deluxe, a remaster or a regional pressing
carries different tracks — or the same tracks under slightly different titles — and every one
that failed to match read as "no preview" and offered to throw you out to Spotify. On some
records that was most of the album.

Taking the clip off the track it belongs to makes the match **exact by construction**: if
Deezer has a preview for a track on this record, VINALL has it. Measured after the fix:
**77/77 tracks playable** across Blonde, IGOR, Rumours, Graduation and SOS. The name sweep
survives only as a fallback, and is not even requested unless some track arrives without a clip.

`paintAvailability()` also marked a row "no preview" whenever the map was absent, which before
the sweep landed meant every row. **A track with no clip of its own is not a track with no clip
until something has actually looked.**

### Valuation had to learn Deezer ids

Every record rated after the catalogue switch was silently unpriceable — not buyable in the
Collection, never picked for a Bid War, dropped from Higher or Lower's streams mode.
`albumInfo()` asked Spotify about a numeric id, got a 400, returned null. It errored nowhere,
which made it a leak rather than an outage.

kworb is why Spotify cannot leave entirely: it indexes by Spotify **artist** id. So the
tracklist comes from Deezer and the only thing still asked of Spotify is *what is this artist's
id* — one search per artist, cached across a batch, no album metadata read or stored.
**The artist match requires an exact name**: taking `items[0]` is how a tribute act ends up
supplying somebody else's stream table, which is a wrong valuation that looks entirely
plausible.


### Deezer's terms, and the trade that was actually made

Read after the switch, not before — which was the wrong order and is worth admitting.

> "the use of the Services is strictly limited for a **non-commercial purpose and in a
> non-commercial environment**. The Developer shall not perceive, receive, generate, benefit
> or create directly or indirectly, any moneys, incomes, revenues, data or any other
> consideration in connection with the use of neither the Services themselves, nor any and
> all Content accessed through the Services."

So the two licences are near mirror images, and VINALL has swapped which half it is bound by:

| | Spotify | Deezer |
|---|---|---|
| games and trivia quizzes | **banned outright**, no approval route | not mentioned |
| commercial use | **permitted** for a Non-Streaming SDA — ads, sponsorship, paid access | **banned outright** |
| full-length playback | Premium only, via their SDK | Premium+ only; everyone else 30 seconds |
| access revocation | quota review | "at any time for any reason", no notice |

**Neither licence permits a music app that has games AND makes money.** That is the real
constraint, and no amount of moving artwork or metadata changes it.

Where that leaves things today: VINALL takes no money from anybody. Discs cannot be bought,
there are no ads and there is no paid tier, so the Deezer terms are satisfied *now*. The
constraint is entirely on the future, and it is a hard one — the moment VINALL charges for
anything or carries advertising, the catalogue has to move again.

An earlier note in this file said the Non-Streaming SDA classification meant VINALL was free
to monetise. That was true of Spotify and is **not** true of where the catalogue now is.

If commercial use is ever wanted, the only combination that allows games *and* money is:

- **metadata and artwork** from **MusicBrainz + Cover Art Archive** — CC0, no restriction on
  games, commercial use or storage, which none of the streaming APIs offer. Costs coverage
  and image quality, and its rate limit is one request a second.
- **previews** from **Apple's iTunes Search API**, whose terms are explicitly *promotional* —
  affiliate marketing is the use it was built for — provided the clip sits beside a store
  link, which `#pb-src` already does.

That is a third catalogue move and should not be done on speculation. It is written down so
the decision is made once, with the trade visible, rather than discovered after the fact
twice.

One clause to watch even without monetising: *"The Services and the Content accessed through
the Services shall not be associated, directly or indirectly with any trademark, brand name,
or logo."* The Spotify mark still renders on the two controls that link to Spotify, and a
Deezer sleeve now sits on the same screen as it.

### Deezer's logo is mandatory, and Spotify's marks had to come off

> "Each application using Deezer API/SDKs must have to include a clearly visible Deezer
> Logo... **The respect of these logo guidelines is mandatory. Deezer Logo must be clearly
> visible and identified.**"

VINALL credited Deezer in plain text and showed no logo at all, which does not meet that.

**Two files, both Deezer's own and both taken unaltered from their CDN.** Neither is redrawn:
a brand mark reproduced from memory is an altered brand mark, and the same guidelines forbid
exactly that.

- `assets/deezer-logo.png` — the **full wordmark**, heart plus DEEZER, off deezerbrand.com.
  This is what carries the attribution, in the footer and in Settings, because "clearly
  visible and identified" is what the guideline asks for and a wordmark identifies itself.
  605x168; every size it is drawn at holds that ratio.
- `assets/deezer-mark.png` — the square icon, which stays on the two inline controls that
  **link** to Deezer, the album page button and the player bar. A 3.6:1 wordmark beside text
  already saying Deezer says it twice.

The wordmark is white and only legible on a dark ground, which is the only ground this app
has. Do not recolour, crop or squash either. `.dz-credit` lays both out and `.dz-wordmark`
drops the icon's border-radius, which means nothing on transparency.

The icon shipped alone at first because deezerbrand.com was erroring that day — the note here
said to swap in the wordmark when the site came back, and it did.

**The Spotify marks came off every surface in the same pass**, for two reasons that agree:

- Spotify supplies none of this app's content any more, so their attribution requirement has
  nothing left to attach to.
- Deezer's terms say their Content *"shall not be associated, directly or indirectly with any
  trademark, brand name, or logo"* — another streaming service's mark on the same screen as
  their sleeves is the clearest case of that there is.

So the album page button is **Open in Deezer**, pointing at the record's real Deezer url once
the tracklist lands (`link` on the album response) and a Deezer search until then, so it is
never aimed at nothing. The player bar's **Full track** goes to Deezer too — where the clip
came from, and where a Premium+ account plays the whole thing.

**The Spotify handoff is parked, not deleted.** The `Play` module is intact and unwired; one
line in the `#pb-open` handler brings it back, the same arrangement as market-mode Bid Wars.
If VINALL ever leaves Deezer it is waiting. `SpotifyMark` is likewise still defined and unused.

**Commercial use is off the table while the catalogue is Deezer's.** Their terms are
non-commercial in as many words, and that is the standing constraint — not a detail. See the
trade table above.

### Known regressions

- **Search results have no year.** Deezer's album search omits `release_date`; it arrives when
  the album is opened, so the year chip in suggestions is blank until then.
- **`genre:"x"` and `year:N` search operators do nothing.** Those are Spotify query syntax, and
  the discovery paths that used them now do a plain text search.
- **The studio-album filter is looser.** Deezer types some live records as `album`, so the
  Completion list can include one.


## Community Choice

`view-choice`, the fourth Crate sub-tab (mode `choice`, in `views`, `CRATE_GROUP` and the setMode
render/silence hooks). Somebody picks the best stretch of a song in one of four categories —
Verse, Feature, Hook, Beat switch, each on its own fixed hue — and everybody else hears exactly
that stretch and agrees. `..._20261002120000_community_choice.sql`, **apply it by hand**; until
then the tab says "Not switched on yet" and reports once to `client_errors`.

- **A moment is a window inside Deezer's 30-second preview, not inside the song.** That clip is
  the only audio VINALL can play. `start_ms` is an offset into the clip of one exact Deezer track
  id, and the clip is re-fetched by that id at play time via `/api/catalogue?path=track` (signed
  urls die in ~10 minutes — never store one). A search by name could return another pressing
  with a different clip, and the offset would land on somebody else's thirty seconds. Windows
  are 10/15/20/30s; 30s is the whole preview. A verse or feature that is not inside the preview
  cannot be picked — that is the ceiling, and the picker says so in one line.
- `VinalAudio.play(track, seconds, { from })` plays `[from, from + seconds]`. Ticks and the stop
  line are in clip time. Every other caller passes no `from` and still gets `[0, seconds]`.
- **Agree opens after hearing 80% of the pick**; tapping it earlier plays it. Same argument that
  took the heart off the Crate: a vote here should come from somebody who heard the thing.
  Browser-side only — a statement, not a defence. Agreeing with your own pick is refused by policy.
- `likes` is the ranking and only the `moment_likes` trigger moves it. **No UPDATE policy on
  `moments`**, and the migration raises if one ever appears. Inserts are stamped and zeroed by a
  trigger and capped at 20 a day. Both tables cascade from `auth.users`, so no
  `delete_my_data()` entry.
- **The waveform is real**: decoded in the picker's browser (Deezer's preview CDN sends
  `Access-Control-Allow-Origin: *`), RMS per bar spread between the clip's own quietest and
  loudest bars, stored as 64 base-36 chars in `peaks`. The feed draws it without downloading a
  clip per card. No peaks means an even dim row, never an invented shape.
- **Whole-song picks play from YouTube** (`..._20261002180000_moments_youtube.sql`, `api/youtube.js`,
  needs `YOUTUBE_API_KEY` in Vercel). Deezer gives one fixed preview per song, so a Deezer pick was a
  few seconds either way of whatever Deezer chose. A YouTube pick stores `source = 'youtube'`,
  `video_id` and `duration_ms`, and plays through the visible embedded player (youtube-nocookie) with
  the chosen start; our own 150ms poll owns the stop line and is the only source of "playing" (YouTube state 1, never "we asked it to play"). The host is **youtube.com, not youtube-nocookie**: measured in the same browser, the no-cookie host never left "unstarted" where youtube.com played, and it cannot see the viewer's own YouTube session, which is what puts people in front of YouTube's "confirm you're not a bot" page. That page is YouTube's decision about the viewer's network (iCloud Private Relay, VPNs, school IPs) and nothing an embedding site can switch off, so a player that has not played after 12s is shown as an error with an "Open on YouTube at m:ss" link, and the picker can still post the box or fall back to the Deezer preview. **The YouTube check** (`probeYT`) runs when Choice opens: a few muted seconds in a small VISIBLE player, pass = state 1 with the clock moving, kept 30 minutes in sessionStorage (`vinall_yt_probe`) and dropped on a connection change. Blocked → banner, new picks use Deezer, YouTube picks open on YouTube at their second. A check that ran while the page was hidden is UNKNOWN, never blocked (hidden pages do not start media), and it re-asks playVideo() every second because one autoplay attempt refused while the page was still settling is never retried by the player. There is deliberately no "Connect YouTube" step: Google sign-in gives VINALL API access, which the embedded player never sees, so it would not change the bot check. Tap a playing card to pause, again to resume from `pl.lastT` (Deezer reads the element's own clock on pause, not the last animation-frame tick). **Never play it hidden or pull its audio** —
  both break YouTube's terms, and the player must be at least 200px tall. Search costs 100 of 10,000
  daily quota units, spent once per pick. No key or no match falls back to the Deezer preview picker,
  and older picks keep playing from Deezer. No waveform for YouTube picks: the bars are a ruler.
- Featured artists come from Deezer `contributors`, then `(feat. …)` in the title, then a typed
  name. Contributors are incomplete (SICKO MODE credits Travis Scott alone).
- **Beat drops** are the fifth category (`drop`, hue `--cc-drop` #ff7a33, fixed and scoped
  to the Choice CSS). Same table, triggers, caps and rules as the other four — it is one
  more entry in `CATS` and one more value in `moments_category_check`
  (`..._20261014200000_beat_drops.sql`, **apply by hand**). Before it lands, the filter
  reads fine (empty) and a post is refused with 23514; the picker turns that into "not
  switched on yet", marks the chip *soon* for the session and reports once. Its motif is
  a groove that spikes (`IC_DROP`): the tall bars land once on arrival and bounce while
  playing, and the window's left edge is drawn as the hit — transform/opacity only, still
  under reduced motion.

## The outward layer — reviews, share links, push, your people, import/export

One module near the bottom of `index.html` (`window.Reviews`, `ShareLinks`, `PeopleKin`,
`PushCtl`, `VinallImport`), plus `api/share.js`, `api/push.js`, `api/_webpush.js`,
`vercel.json` and `..._20261004100000_push.sql`. Everything before this was about what
happens once somebody is inside VINALL; this is the half that reaches outside it.

### Reviews are crate_feed rows

AOTY's album page — the room's score, its spread, then what people wrote — under the
tracklist (`#detail-reviews`). **There is no reviews table**: `crate_feed` already holds one
public row per person per record with a score and a note, which is what a review is. The
note is the review (5,000 chars), written from the composer on the album page.

- Two things AOTY cannot print sit on every card: the reviewer's **taste match with you**
  (`tasteFor`, one round trip) and **how their score has moved** (`↑16 since Mar 2026`, from
  their `ratings` row's history — public rankings only, so RLS decides who has a line).
- Sorts: Popular (likes), Recent, Highest, Lowest, **Hot takes** (furthest from the room's
  average) and Following. Ratings with no words collapse into a strip of score pills.
- **Likes are `feed_likes`**, parked since the heart left the Crate. A like on writing is
  agreement with the writing, which is the one thing a heart is honestly for. Liking pays
  nothing and sends a `review_like` notification.
- Rows are fetched by id **and** by exact name + artist (`ilike` with no wildcards), then
  deduped to one per person — the legacy-id trap (4) again: same record, two keys.

### Share links: /r/, /a/, /u/

`vercel.json` rewrites `/r/<crate_feed id>`, `/a/<album id>` and `/u/<username>` to
`/api/share`, which renders a real page with Open Graph tags whose **image is the sleeve at
1000px** (Deezer: swap the size in the path; Spotify-era: `00001e02` → `0000b273`). That is
what makes a link in a group chat worth tapping. The page itself is a card with one button
into the app (`/?album=…&review=…#reviews`, or `/?u=<id>`). Links are always built on
`https://vinall.xyz`, never the current origin. `sw.js` skips these paths so a share page is
never served stale. A `/u/` page for a private account shows the name and nothing else.

`handOff()` now uses `navigator.share` on a touch browser too, not only in the app.

### Push

Web push with **no dependency**: `api/_webpush.js` is RFC 8291 (aes128gcm) and RFC 8292
(VAPID) on Node's crypto, and `node api/_webpush.selfcheck.mjs` checks it byte-for-byte
against **RFC 8291's own test vector** and decrypts its output the way a browser would.

- **Every notification and DM row becomes a push** via a `pg_net` trigger that posts the
  row's id to `/api/push` — so the rows definer functions insert (Bid War, Cover Fire) are
  covered with no client code. The trigger skips the HTTP call entirely when the recipient
  has no subscription, and swallows any failure: a notification matters more than its push.
- **No shared secret, deliberately.** The route takes only an id, claims the row with
  `pushed_at` in the same UPDATE that reads it, and only for rows under ten minutes old. A
  hand-made call can at most deliver a real notification to its real recipient early.
- `push_subscriptions` has **no write policy** (guarded): a device belongs to whoever
  subscribed it last, via `push_subscribe()`, and `logout()` calls `push_unsubscribe()`
  before signing out so the last person's pushes never reach the next person's phone.
- Opt-in lives in Settings, web only. iOS needs VINALL added to the Home Screen first (and
  says so). The native app has none — WKWebView has no PushManager; APNs is its own job.
- **`rated_too`**: on your FIRST rating of a record, followers who rated it too get "charlie
  gave IGOR 94 — you gave it 71". Capped at three a day per recipient from one device.

Env: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` (from `node scripts/vapid-keys.mjs`, generate
ONCE — a new pair kills every subscription), `VAPID_SUBJECT`, and the existing
`SUPABASE_SERVICE_ROLE_KEY`. Until they are set, `/api/push` answers 503 and the Settings
toggle says "Not available yet". Until the migration is applied, it says "Not switched on
yet" and reports once.

### Your kind of people

On the People page. Everybody who has rated what you have rated (your latest 150 records,
via `crate_feed`) is a candidate; five shared records is the floor taste match already uses;
the order is the match. Each row says **why** in one line — a record you both love, or one
they love you have not heard — because a bare percentage is the horoscope Taste match was
built to avoid. Private rankings are excluded by `tasteFor`, people you follow by design.

### Export and import (Settings → Your ratings)

Export is CSV (with a BOM so Excel reads accents) or JSON, built locally from the crate.
Import reads a VINALL export, a RateYourMusic export (its own columns, 0–10), any CSV with
artist/album/rating headers, or pasted lines. **Scale is read, never assumed**: an explicit
`/5` or `/10` wins; in a spreadsheet anything over 10 makes the whole file out of 100; in
pasted lines each value over 10 is out of 100 and the small ones decide stars-or-tens among
themselves. Every row is matched against the catalogue **and shown before anything is
written** — a wrong match is a wrong opinion filed under somebody's name.

Imported ratings pay **no Discs** and go into `crate_feed` dated `2000-01-01`, so they count
in spreads, reviews and taste match without burying everybody's Crate feed for a week.

## Replay — weekly, monthly and yearly recaps

`assets/replay-core.js` (the arithmetic, pure, loaded in `<head>`), `assets/replay.js`
(home, story, card), `assets/replay.css`, `view-replay`, `#rp-story`, `#rp-home-card`
on Home, an account-menu entry, `crate_replay_v1` in `SYNC_KEYS`, and
`..._20261013120000_replay_listening_days.sql`. **Apply that migration by hand**; until
then Replay is ratings-only and says so. `node scripts/replay.selfcheck.mjs` (part of
`npm run check`) and `scripts/tests/replay.spec.mjs` cover it.

- **Two sources, never interchangeable.** Crate = what you RATED (score history gives
  most rated, highest rated, discoveries, changes of mind, genres, streaks). Listening =
  what you PLAYED, from the Spotify export. "Most played" and minutes appear only over
  listening data; ratings-based scenes say "Counted by ratings, not plays".
- **`listening_days`** exists because `listening_plays` folds an export to one LIFETIME
  row per track, so no period could be answered. The import now also folds per (local
  day, track) and calls `listening_days_put`, which keeps the GREATER count on conflict —
  re-importing the same or an overlapping export never adds. No write policy (guarded).
  `replay_listening(from, to)` and `replay_listening_index()` aggregate server-side as
  security INVOKER. Accounts that imported before this have lifetime rows and no days;
  Replay tells them to import the same file again.
- **The import had two real accuracy bugs, fixed in passing.** A zip holding both the
  basic and Extended history counted every overlapping play twice — `ReplayCore.dedupe`
  makes one play one (track, end-minute). And the basic file's `endTime` has no zone, so
  `Date.parse` read UTC as local time; `parseUtc` fixes it.
- **Periods are local and half-open.** Weeks Monday 00:00 → Monday 00:00 via
  `new Date(y, m, d)`, so the DST week is genuinely an hour longer (tested in
  Europe/London). Scores are taken **as they stood at period end** (`scoreAt`), so a
  December re-rate does not rewrite March.
- **Completed periods are snapshotted** on first build and synced; the first snapshot
  wins in a merge unless the other has listening behind it. Listening is re-asked only
  when an import landed after the snapshot (`crate_listening_days_at`).
- **Scenes have floors scaled to the period** (`scenesFor`): no "your sound" on three
  albums, no Music DNA under 12 ratings a month / 20 a year. Listening discoveries only
  when the export starts 90+ days before the period — otherwise the first month of any
  export calls everything new.
- **Music DNA** (`ReplayCore.dna`) is rule + threshold + evidence per archetype; the
  strongest eligible leads, the fallback (The Curator) describes what is there rather
  than inventing a trait. Loyal Listener can only come from listening data.
- **The card is drawn on a canvas** (1080×1920 / 1080×1080) with fixed zones, real
  fonts and CORS-loaded sleeves; a sleeve that taints the canvas is dropped, not the
  export. Never notes, diary or Lore answers.
- **The demo** (`?replay=demo`, or the empty state) is the static game pool through the
  same arithmetic with invented ratings and listening, tagged on every scene and
  watermarked across the card.
- `#rp-story` is a `.modal`, so Back, Escape, the focus trap and the scroll lock come
  free. Its rooms use **`overflow: clip`, not hidden** — a hidden box can still be
  scrolled by focus/scrollIntoView, and one nudge slid the whole story 256px sideways.
  Its close button carries `.modal-close` for Escape, which means overriding that
  class's absolute positioning.

## Spotify, from your own data

`window.SpotifyBridge`, `#sp-modal`, `#sp-home`, `#sp-pill`, `api/_spotify-match.js` (served as `/api/catalogue?path=spotify-match`),
`api/_match.js` and `..._20261005100000_spotify_matches.sql` (optional — the import works
without it, every row matched fresh). Spotify = your existing music, VINALL = where you rank
it, Deezer = the catalogue underneath.

**There is no Spotify login, on purpose.** A Spotify OAuth integration works for five people
(Development Mode) and Spotify's terms forbid mixing their data with another catalogue — see
"Spotify listening data: the hard limit". Instead people drop the zip from **Spotify →
Account → Privacy → Download your data → Account data**: their own file, so no cap and no
developer terms, and it is the whole library (YourLibrary.json, Playlist*.json,
StreamingHistory*.json). The cost is the wait (up to five days), so the design is about the
wait: a four-step guide with a button for the step that needs a link, and asking for the
file arms the Home card, which says "it's probably in your inbox" after 36 hours.

- **No unzipping.** A minimal zip reader (central directory + `DecompressionStream`
  deflate-raw) takes the zip exactly as it arrives. ZIP64 or a browser without
  DecompressionStream says "unzip it and drop the files" — loose JSON is accepted too.
- **Destinations are things VINALL already has**: Liked Songs → Liked songs, saved albums →
  the shortlist (For You's strongest signal), playlists → song lists (re-importing updates
  the same list), streaming history → `VinalListening.importEvents`, the same fold and upload
  the profile panel uses.
- **Matching** (`api/_match.js`, `node api/_match.selfcheck.mjs`): an export has artist,
  title, album and the Spotify URI — no ISRC, no duration — so a match is scored on title (edition
  noise and feat. tails stripped), artist, album, and a **version penalty** (live, remix,
  acoustic, covers, and any "(… Version)"/"(… Mix)" tail that is not single/album/explicit/
  remaster). ≥80 with daylight over the runner-up is automatic; anything closer is shown as
  "Is this the one?" with the candidates as sleeves; under 55 is named as not on Deezer.
  Two recordings of one song on an album and its deluxe edition collapse before deciding.
  Measured: Nikes, Dreams (2004 Remaster), Money Trees (Deluxe), HOLD UP, Paranoid Android
  (OKNOTOK) all automatic; Come As You Are no longer confuses the Boom Box Version with the
  album cut.
- **The route searches three ways**, widest first: artist + title (25), then with the album
  — Deezer's plain search does not put Beyoncé's studio "Halo" in its top results — then the
  strict `artist:"" track:""` syntax, which sometimes returns nothing at all.
- **Matched once for everybody**: `spotify_matches` caches by Spotify URI with RLS on and no
  policies (written only by the route). "none" is re-asked after 30 days. A Deezer refusal
  is `retry`, retried twice by the browser with backoff, then shown as "couldn't check".
- **Nothing is written until matching finishes**, then in bulk: one persist per store,
  chunked upserts. The job lives in localStorage as it runs, so closing the sheet or the tab
  loses nothing — a pill shows progress, and reopening offers to carry on. Already-imported
  URIs are remembered (`vinall_spotify_v1.imported`) and never matched twice.
- **The other direction is "Find in Spotify"**: Spotify offers no way for another app to add
  to someone's library without OAuth, so each song opens in Spotify search (no logo, plain
  text — Deezer's terms forbid another service's mark beside their sleeves). Sources: your
  9+, 8+, just rated, liked songs, or any song list (button on the list view). "Copy as a
  list" for everything else.

## Settings

A modal off the account menu (`openSettings`), holding **Motion**, a **clear-cached-data**
button, **log out** and **delete account**, and the Privacy/Terms links.

The line that decides what belongs here rather than in the Shop: **a preference or an account
action, never a thing you own.** Motion was in the Shop only because the Shop was the one modal
that existed, which made a display preference look like something you might have to buy — and
it forced the Shop to open for logged-out visitors purely so they could reach it. The Shop needs
an account again; Settings is the modal that opens for anybody, with the account group hidden
when nobody is signed in.

The gear is in the account dropdown when signed in and next to Log in when not, because Motion
is exactly the control somebody should not have to sign up to reach.

**Clear cached app data** sends the `vinall-sw-purge` message `sw.js` listens for, deletes every
Cache Storage entry, and reloads with a cache-busted URL. It exists because the service worker
is network-first but not never-stale, and when a stale shell does get served there is otherwise
no way out from inside the app — "open the console and post a message" is not a fix a user can
perform. The reload is cache-busted on purpose: the reason you pressed it is that a normal
reload gave you the stale thing.

## The Shop

Six kinds of thing now, five of them owned and one repeatable
(`..._20260913180000_mythic_tags_and_shop.sql`). Prices live in `shop_items` and are read into
the client maps by `loadPrices()` — **the `cost` written beside each item in `index.html` is a
fallback, not the price.** They drifted apart once already when the 4x inflation moved the
rows and not the duplicates, and the Shop offered Sundown at 150 while `wallet_buy` charged
600.

- **Producer tags** — a stamped chip under your username, `owned_tags` / `active_tag`.
  **Thirty, all real**, 21,000 to 1,000,000, and **4,381,000 for the lot**
  (`..._20260916090000_thirty_tags.sql`). Seven invented "house" ones (STRAIGHT OUT THE
  CRATE, NO SKIPS, PROMO USE ONLY…) were written to fill the cheap end and removed in
  `..._20260914090000`: the whole appeal of a producer tag is recognition, and an invented
  one has none to offer. Anyone holding one was **refunded from `shop_items` before the row
  was deleted** — do it in that order or the price is unrecoverable.
  - Prices are **set one by one, not multiplied**, which is why the cheapest came *down*
    from 48,000 to 21,000 while the top went to 1,000,000. The entry price decides whether a
    tag is a thing anybody ever owns and four days of play for the cheapest was too much.
  - **I GOT TOO MUCH PROFIT at 1,000,000 is 3.3x the next most expensive thing in the app.**
    It is set from the list as given; if it was meant to be 100,000 it is one line in that
    migration and one in `TAGS`.
  - Renaming a tag **keeps the key**, always: a key is what `shop_items`, `owned_tags` and
    `active_tag` hold, so changing one orphans everybody who owns it. `fuckumean` is the
    standing example — the chip says FUKUMEAN and the key never will. Three more were
    relabelled that way (`taykeith`, `metro`, `pluh`).
  - **Two older guards now read false on purpose.** `..._20260914090000` asserts exactly
    nineteen tags, and `..._20260915100000` is sentinelled on metro costing 16,000 or
    192,000 — it is 120,000 now. Both refuse rather than doing the wrong thing, which is the
    behaviour those guards exist for, but they are where a `supabase db push` would stop.
  - **These are deliberately not `profiles.badges`.** That column holds status markers — CEO,
    OG, Beta Tester, Verified — which are *awarded*. Putting bought items in the same array
    would make Verified purchasable, which is the one thing a verification marker can never be.
    **That was an argument about intent and not an enforced rule until recently**: `badges`
    was not pinned by `pin_profile_economy` at all, so any signed-in client could simply have
    written itself Verified. It is pinned now — see **The OG badge**.
  - **No `desc`.** A tag is three words on a chip; a line explaining it underneath is
    explaining the joke. `shopItemRow` drops the element entirely when desc is empty rather
    than rendering a blank one.
  - **Each has its own two colours and one of three motions**, from `TAG_STYLE`. The colours
    ride in as `--t1`/`--t2` custom properties and the motion is a class (`sweep`, `pulse`,
    `flicker`), so nineteen distinct chips cost one CSS block rather than nineteen keyframes.
    One gold chip for all of them read as a label rather than as the thing somebody spent
    16,000 Discs on.
  - The section is called **Tags** in the Shop, not "Producer tags".

### Levels are no longer just Discs

`..._20260921140000_xp_from_everything.sql`. Level was a second rendering of the wallet, so it
rose fastest for somebody grinding minigames and barely moved for somebody quietly building a
serious crate — the exact criticism that produced Depth.

| | |
|---|---|
| a Disc ever earned | 1 |
| an album ranked | 1,200 |
| a song ranked | 300 |
| a game completed | 400 |
| a day active | 2,000 |

Thirty albums is 36,000 and a game is 400, so a game is worth a ninetieth of thirty albums —
which was the brief's one hard constraint. Sized **against a real week, not against each
other**: 30 albums, 60 songs, 21 games and 7 days is 76,400, against ~70,000 Discs for the
same week, so the two halves are about equal.

**It is ADDITIVE over `lifetime_xp`, not a replacement, and that is load-bearing.** Dropping
Discs from the formula would have re-levelled every account downwards on deploy, and a
progression bar that goes backwards because the rules changed is the worst thing a progression
bar can do. `lifetime_xp` also keeps its exact old value and meaning, because the Statistics
tile prints it as "Lifetime Discs"; `xp_bonus` sits beside it and the level reads the sum.

**Albums and songs are COUNTED LIVE from `ratings`, never accumulated** — a counter means
deleting a rating and adding it back is free XP. Games and active days have no table to count,
so they are counters, incremented off `game_awards` rising and `login_last_date` changing, both
of which `pin_profile_economy` already sees go past. That is why **no existing wallet function
was re-declared**: they are long, several were edited by hand, and a re-typed copy loses a line.
Both counters inherit the daily caps as their anti-farm bound, and **both are pinned** —
without those lines a client writes itself 10,000 active days and level 200.

`profiles.lifetime_xp` is still "every Disc ever earned" exactly as before:
`pin_profile_economy` adds every *rise* in the balance to it and never subtracts. Spending
cannot lower it.

Two consequences worth knowing:

- **Any server-side Disc grant pumps it, including an admin top-up from the SQL editor.** The
  editor runs as `postgres`, so `current_user <> 'authenticated'` and the XP branch fires. A
  top-up that should not count as progress has to restore `lifetime_xp` in the same
  transaction — lowering it is not a rise, so the trigger does not fight the restore.
- **`level_for_xp` caps at 200**, mirrored by `MAX_LEVEL` in the Wallet module. Change one and
  you must change the other, same arrangement as `LADDER` and `payFor`. `xp_weights()` and
  `XP_W` in the Wallet module are a third pair on the same terms.

At the cap `into / step` stops meaning anything: XP keeps accruing past a floor with nothing
above it, so the Home tile rendered `11,397,658 / 102,287` — a fraction over eleven thousand
percent — under a bar silently clamped at 100%. `levelInfo()` returns `max` now and the tile
says "Max level". **Anything that says "progress towards" has to know when there is nothing
left to progress towards**, and a clamp is not that: it hides the condition instead of
reporting it.

Level gates nothing anywhere — it is display-only in three places (the Home tile, the
Collection standings row, and the `levelUp()` pop).

### No theme may change the typeface

Three themes overrode `--font-display` — VHS and one other to Instrument Serif,
Neon Vault to Plex Mono. A cosmetic that reskins the app is one thing; a cosmetic
that re-sets every heading in it is a different app. `--font-display` is defined
in exactly one place now, on `:root`, and a grep for a second definition is the
check.

### Scrolling gradients must travel in pixels, not percentages

Applies to `tagSweep`, `flShift` (Holographic), `drawShimmer` and `dtPrism` — every animation
in the app that loops a gradient through itself. All four shipped broken and all four looked
the same way: the rainbow reaches the end and visibly snaps back to the start.

`background-position: 260%` **does not mean "shift by 260% of the width"**. Percentage
positioning aligns a *point of the image* to a *point of the box*, so with an image 2.6× the
box the travel is `(W − 2.6W) × 2.6 ≈ −4.2W` — a distance with no relationship to the
gradient's own period. Frame 0 and frame 1 are therefore different images, and the jump between
them is the glitch.

A pixel tile is exact: size the gradient to N pixels, let it repeat (the default), translate by
exactly N. Two conditions on the gradient itself, or a tiling seam replaces the snap:

- first and last colour stops identical, and
- the angle **90deg** — a 100deg gradient tiled horizontally meets itself on a diagonal.

Only the *scrolling* variant gets the tile. The still ones (`fl-foil`, `fl-chrome`, `fl-bleed`,
and pulse/flicker tags) take `100% 100%` so the palette spans the word once, instead of showing
one slice of an oversized gradient — which on a short tag like "21" was a single flat colour.

`titleShine` and `shineSweep` are unaffected: they ping-pong 0% → 100% → 0%, so they return to
where they started whatever the percentages resolve to.
  - `tagChipHtml()` is shared by the profile header and the Shop swatch, so **what you buy is
    what you saw**. Themes got this wrong for months: the shop swatch and the real theme were
    separately invented and drifted.
  - The Mythic tag prize draws straight from `shop_items where kind='tag'`, so adding or
    removing a tag needs no second edit to the prize pool.
- **Name flair** — a paint job on the username, `owned_flairs` / `active_flair`. No size
  change and no layout change, deliberately: a cosmetic that moves the profile header around
  is a cosmetic that breaks somebody else's page.
- **Avatar frames** — `owned_frames` / `active_frame`, drawn on a `.pa-wrap` wrapper rather
  than on the `<img>`, which already uses its own border and box-shadow. Card Sleeve is a
  border rather than a filled panel behind the avatar: a filled `::before` needs `z-index:-1`
  to sit behind its own wrapper, and that only holds while nothing up the tree creates a
  stacking context.
- **Boosts** — `kind = 'boost'`, bought and never owned, so it can be bought again and again.
  **This is the Shop's floor.** Every cosmetic can be finished; an account that owns all of
  them has nowhere left to put Discs, and a currency with nowhere to go stops being a
  currency. Streak Freeze is the only one left (Album Banner Pick went with the banner), and
  it tops up an entitlement that already exists rather than inventing one. **Nothing here
  raises a daily cap** — caps are the anti-forgery defence for the minigames, not a balance
  lever, and selling a way round one would be selling a way to forge awards.
- Themes and banners, unchanged.

Tags, flair and frames are three copies of one shape, so they share `buyCosmetic` /
`equipCosmetic` and one `cosmeticRows()` renderer keyed on `OWN_KEY` / `ACT_KEY`. Themes and
banners keep their own pair because a theme also repaints the app and a banner has the
`album:` special case.

**Sections are `<details>` and none of them open.** Thirteen rows became nearly fifty, and
fifty rows in a 92vh modal buries the Motion setting under all of them — which matters,
because Motion is the one control in the Shop a logged-out visitor can actually use. Producer
tags opened by default at first; nineteen rows unfolding on open put the scroll straight back,
and picked a favourite besides. Which section is open is not remembered between opens on
purpose: a shop resets to its front window.

**A purchase keeps your place.** `renderShop()` rebuilds the whole list, so buying a tag used to
collapse every section and throw you back to the shop front — you bought one thing and then had
to walk back to where you were standing to buy the next. The open section titles and the panel's
`scrollTop` are read at the top of the render and put back at the bottom, after the sections
exist again so the scroll is not clamped against a collapsed list. Restoring is not the same as
skipping the re-render: the row still has to redraw to say Equipped instead of Buy.

**Buying draws a stamp, it does not throw confetti.** `stampBought()` sweeps a light across the
row while the request is in flight, then draws a ring and a tick onto it and says *Purchased*.
Deliberately unlike `burst()`, which in this app means a **win** — a Mythic, a tournament,
seven days running. A purchase is a transaction clearing, not a win, and reusing the win
animation would flatten both: if everything celebrates, nothing does. It is the only animation
in VINALL that draws a line rather than throwing particles.

All four kinds buy through one `doBuy()` helper rather than four copies of the same handler,
because the version with four copies is the version where the animation is on three of them.
The dash lengths in the stamp CSS are the measured path lengths (2πr ≈ 94.2, tick ≈ 22) —
guessing them leaves a visible stub at the end of the draw.

**A first one is equipped automatically** when it comes out of The Draw and the slot is empty.
Winning a producer tag and seeing nothing change anywhere is how a prize becomes a line of
text. Only when the slot is empty — overwriting something you chose would be worse than doing
nothing.

The profile header validates `active_tag` against the `TAGS` map rather than printing what is
stored. It cannot currently be anything else, since the pin trigger only accepts a key the
account owns — but it is the one place in the app where a stored string is rendered at size,
and "it can only be a known key" is exactly the assumption that stops being true the day
somebody writes an admin grant.

## The Draw

A case-opening reel bought with Discs, a pane inside Collection
(`..._20260911230000_the_draw.sql`, then `..._20260913140000_rarities_and_inflation.sql`,
now `..._20260913180000_mythic_tags_and_shop.sql`). Own module near the bottom of
`index.html`.

**It is not gambling, and the distance is load-bearing:**

- Discs **cannot be bought**. Earned only, no purchase path, and `terms.html` already says so.
- Nothing it awards has cash value or leaves the app.

**If a way to buy Discs for money is ever added, this becomes a regulated gambling product in
the UK and elsewhere. Take advice before doing that** — and published odds stop being a
courtesy at that point and become a legal requirement.

### The rarities, and the odds panel that used to publish them

Five tiers, renamed for the third time and now named the way everybody else names them:
**Common 30% / Rare 25% / Epic 20% / Legendary 15% / Mythic 10%**. Weights sum to 1000, so the
percentages are exact rather than rounded.

The previous set (Bargain Bin / B-Side / Deep Cut / White Label / Holy Grail) read better and
**nobody could rank it on sight**, which is most of what a rarity name is for. Colour follows
the same ladder: grey, cyan, violet, gold, and Mythic prismatic — Mythic had to differ *in
kind* from Legendary rather than in brightness, because gold was already the top of the old
ladder.

**The odds panel is back; the paragraph above the reel is not.** It was removed at the
owner's request and `spin_items` kept its public select policy the whole time, so the numbers
never stopped being true — they stopped being printed. Apple's guideline 3.1.1 wants published
odds for anything loot-box shaped and this is one, so `paintOdds()` prints them again.

**It computes them from the pool rather than restating them.** The percentages come out of the
same `loadItems()` rows the strip is built from, which are the rows `wallet_spin` walks, so
there is no second copy to go stale — the same rule `LADDER` against `v_ladder` exists to
avoid, applied where it can actually be enforced instead of merely warned about. Weights sum
to 1000, so the tier figures are exact rather than rounded, and `fmtPct` keeps two decimals at
the bottom end so the one-in-333 jackpot reads 0.3% rather than 0%.

A **`<details>`, collapsed**, under the reel. A table of percentages printed above it is
exactly the manual the rest of the Discs page was cleared of; a disclosure that opens when
somebody wants it is not. It carries the two facts that change what the percentages *mean* —
spins are independent, and winning a duplicate pays its shop price back in Discs — and that
Discs cannot be bought, which is the sentence keeping this out of UK gambling regulation.

**It is behind login**, because the whole Discs page is. App Review therefore needs the demo
account to see it, which `STORE-SUBMISSION.md` says in the notes.

### One Disc value per tier

`..._20260921100000_spin_tier_payouts.sql`. **Common 1,000 · Rare 1,750 · Epic 3,500 ·
Legendary 10,000**, and every row in a tier pays that — so a duplicate Mono Fade and a
duplicate Card Sleeve both pay 1,750, where they used to pay 1,600 and 3,500. "Rare pays
1,750" is a sentence somebody can hold in their head; "Mono Fade pays 1,600 and Card Sleeve
pays 3,500 and they are both Rare" is a table.

**These are half the figures that were asked for, and the ratios are identical.** The brief
was 2,000 / 3,500 / 7,000 / 20,000, which is 1 : 1.75 : 3.5 : 10 — and so is this. At full
value the expected return is **5,735 against a 5,000 spin**, which is not a sink, it is a
printer, and `..._20260915100000` would have refused to apply it. At half it is **3,047
(0.61)**, against 2,993 (0.60) before. Materially unchanged, which is the point: this
re-shapes what the tiers pay and not what the machine returns.

Mythic is untouched — 360 of the 3,047 lives there and the jackpot at any larger multiple
undoes the pass on its own. The migration's guard **exempts Mythic from the one-value rule**
deliberately: a 1,000 tag consolation beside a 100,000 jackpot is not two prices for one
tier, it is the tier's two completely different outcomes, and folding them gives either a
jackpot that is not a jackpot or a consolation that is the whole expected return.

**Shop prices were NOT re-priced with it**, and that is a decision. The brief said Mono Fade
and Card Sleeve should be "valued at 3,500 in the store"; they cost 8,000 and 17,500, a
cosmetic priced below one spin is not a sink, and a duplicate paying 100% of an item's price
makes winning the duplicate worth as much as winning the item. If the shop is re-priced it
wants its own pass with the tags and the Collection divisor in the same file.

### A Disc prize prints what landed, never the row's label

Reported as: *win 10,000 Discs from a spin, the balance does not update, and the 10,000
cannot be spent.*

Nothing was wrong with the money. `wallet_spin` pays Discs at **a quarter** on the daily free
spin (`v_share`), so the row labelled "10,000 Discs" pays 2,500 — and the result panel
printed the LABEL as its headline with the real figure underneath. The screen said you had
won 10,000 and the balance went up 2,500. The discs were written, persisted and spendable
throughout; **the panel was lying about the amount.**

The row's name is what a *paid* spin pays. The balance is the truth, so the truth is the
headline now, and the quarter is named where the number is rather than only on the button
above it. **A rule explained where it costs you something is a rule; a rule you have to work
out by subtracting two numbers is a bug report.**

### Mythic, and why the spin costs 5,000

Mythic is exactly three things: **100,000 Discs** (0.3% absolute — one spin in 333),
**3 albums of your choice** (3.4%), and **a producer tag** (6%, a random one you do not own).
Legendary carries **1 album of your choice**, so picks run 1 at Legendary and 3 at Mythic.

The whole pool's expected return is **~2,993 Discs against a 5,000 cost**, computed for the
worst case — somebody who owns every drawable cosmetic and therefore converts every duplicate
to Discs. That margin is the safety property, and it is the reason the earning rates can be as
inflated as they are. **An economy whose only sink pays out more than it takes is not a sink,
it is a printer.** Before changing any weight, any `amount`, or `v_cost`, redo the sum; it is
written out line by line at the top of `..._20260915100000_harder_progression.sql`, **and
that file now also recomputes it from the table and refuses to apply if it ever reaches the
cost** — the rule is enforced by the database rather than by a comment somebody has to
remember to read.

**Mythic is the only tier `..._20260915100000` did not multiply.** Every other prize went up
5x with the cost, which would have held the old 0.89 ratio exactly; leaving Mythic alone is
what drops it to **0.599**, because 360 of the old 886.6 lived there. The jackpot at 5x would
be 500,000 and worth 300 of expected return on its own, which would have undone the pass.

**A duplicate pays 20% of its shop price, not all of it.** A 5,000-Disc spin cannot hand back
a 30,000-Disc theme's worth of Discs thirty times in a hundred and stay a sink. Cosmetic
`amount`s and cosmetic shop prices have gone up together at every pass, so the fifth holds
exactly — 1,600/8,000, 3,500/17,500, 4,500/22,500.

**Tags now break that rule and it is deliberate.** They went up 12x while the Mythic tag
prize's `amount` stayed at 1,000, so a duplicate tag pays about 2% of the cheapest tag. The
consequence, stated rather than discovered: **once somebody owns all nineteen tags, Mythic's
most likely outcome pays 1,000 Discs against a 5,000 spin.** That is a bad moment and it is a
long way off — all nineteen is 1,770,000 Discs of buying — but it is the number to raise when
anyone gets close, and each 1,000 added costs the pool 60 of expected return, which 0.599
absorbs easily.

That sum is also why **a record claimed with an album pick cannot be sold**. At the 70%
refund, free records are pure arbitrage, and enough of it flips the pool from a sink to a
faucet. `collection.via_pick` marks them and `collection_sell` refuses them.

**The tag prize has no fixed `ref`.** It grants a random tag you do not own yet, drawn from the
same `shop_items` rows you could buy, so the strip tile says "Producer tag" and only the result
says which one — hence `granted` alongside `label` in what `wallet_spin` returns. Own them all
and it pays its price back in Discs like any other duplicate.

`wallet_spin()` charges, rolls weighted, grants and returns. **The browser is told what it won
and never asked** — the animation is theatre played out after the result already exists, the
same relationship the Bid War reveal has with `bid_war_submit`. Duplicates pay their shop
price back in Discs, which is the only thing keeping the rare tiers worth landing on once you
own them.

**The celebration eyebrow is a caller's word, not a fixed one.** `celebrate()` hardcoded
"Achievement Unlocked" over everything the overlay has ever shown — a tournament win, a
seven-day streak, a Bid War, and a theme out of the reel. **A theme is not an achievement.**
Renaming the string outright was the other option and is wrong for the same reason: a war win
labelled "Cosmetic Unlocked" is the same lie pointing the other way. So it takes an optional
third argument and defaults to what it always said, and `eyebrowFor()` in the Draw returns
*Cosmetic Unlocked* for a theme, banner, flair, frame or tag, and *Already Yours* for a
duplicate. Discs and album picks keep the plain word — they are neither.

The motion, since it is the whole feature and is easy to ruin:

- One strip, one transform, one transition. No per-frame JS, no per-tile animation — it holds
  60fps on a phone.
- 70 tiles with the prize at index 62. **Landing on tile 62 rather than tile 3 is what makes
  it read as spun rather than picked.**
- **Every rarity goes past on every spin**, via `SEED_PLAN` — one of each tier dropped at
  fixed positions, clustered toward the end so the run gets visibly more valuable as it
  slows. Left to pure weighting the strip is mostly grey, and most spins showed nothing to
  react to on the way down. This is theatre and it is honest theatre: **what goes past has no
  bearing on what you get**, which the server decided before the strip was built. `SEED_PLAN`
  never writes at or past `WIN_INDEX`.
- Each rarity owns a vibrant colour — cyan, violet, gold, prismatic — driving the tile, the
  result text, the landing glow and the window border. **Common stays grey on purpose**: a
  strip where everything glows is a strip where nothing does.
- **The result handler must not call `renderCollection()`.** The Draw is a pane inside
  Collection, so that call re-enters `render()`, hits the `tab === 'draw'` branch and runs
  `resetStrip()` — wiping the result you are still looking at. Winning album picks therefore
  does not refresh the Market; the Market reads `album_picks` from Wallet state when you
  switch to it, which `applyWallet()` has already updated.
- The stop is **jittered a few pixels off centre**. Stopping perfectly centred twice running
  reads as mechanical.
- `cubic-bezier(.12,.72,.12,1)` — long, late deceleration. Linear feels like a slot machine
  cheating; too soft and it never felt like it was moving.
- `TILE` in the module must match the tile width plus margins in the CSS. They are two
  numbers that have to agree and nothing enforces it.

### The pin trigger's escape hatch must be `current_user`, not the JWT

Fixed in `..._20260909160000_fix_economy_pin.sql`. Worth reading before touching any pin
trigger, because the broken version looked completely reasonable.

`pin_profile_economy` originally let legitimate writes through with
`if auth.role() is distinct from 'authenticated'`, commented "the wallet functions all pass
straight through". They did not. **`auth.role()` reads the request's JWT claim from a
request-scoped GUC, and `security definer` does not change that** — it changes the executing
role. So inside `wallet_record_rating()` the claim was still `authenticated`, the guard never
fired, and the trigger reverted the award with `new.discs := old.discs`.

Every server-side economy write was being silently undone: `wallet_record_rating`,
`wallet_buy`, `award_lore_disc` and the `bid_war_submit` payouts. **The Discs economy was
inert for every non-admin user from the day it went server-side.**

Two things hid it for days, and both are worth remembering:

- `wallet_record_rating` returns `earned` from a local variable but `discs` from
  `returning *` — the row *after* triggers. So the client toasted "+3 Discs" next to a number
  that never moved, and the RPC reported success.
- The only person likely to notice was an admin, and an admin's balance renders as the
  literal `∞` regardless of what is stored. **The admin view hid the bug from the one person
  looking for it.** Be wary of any admin short-circuit that replaces a real value with a
  symbol.

`current_user` is the boundary that actually exists: PostgREST issues `SET LOCAL ROLE` per
request, so a client write arrives as `authenticated`, while inside a definer function it is
the function's owner, and the SQL editor and `service_role` are neither. The transaction-local
flag in `..._groove_roles.sql` (`vinall.role_ok`) is the other correct answer. **Any check
based on the JWT is wrong by construction, because the JWT is identical on both sides of a
definer boundary.**

Nothing was back-paid, deliberately — the award counters were reverted by the same trigger, so
there is no record of what anyone would have earned, and reconstructing it from row counts
would ignore the daily caps. The fix migration ends with a commented one-off grant if you want
to make good as an explicit decision.

Client side, `recordRating()` now reports through `window.reportIssue()` both when the RPC
errors and when `earned > 0` while the balance does not move — the second is the exact
signature of a reverted server write, and it lands in `client_errors` where the admin panel
shows it. `if (res.error) return;` is how this stayed invisible; **a handled error with no
report is worse than an unhandled one**, because an exception at least reaches a console.

That gap where a `groove_members` row could be updated by its own member — including their
role — is closed. See Groove roles below.

## Daily Drop

One album puzzle and one song puzzle a day, six guesses each, scored Wordle-style across
five attributes. Client code is one IIFE near the bottom of `index.html`
(`window.openDailyDrop`); there is no schema and no server route.

Two invariants hold it together. Breaking either is how the first version broke:

- **Every attribute is static data, baked into `ALBUM_ROWS` / `SONG_ROWS` in that IIFE.**
  Nothing is looked up at play time, so the game needs no token, works offline, scores
  instantly and scores the same on every device. The previous version resolved the answer
  through Spotify search on each load, which failed twice over: Spotify stopped returning
  `popularity`, so the tie-break that chose between a 1971 master, a 1997 compilation cut
  and a 2021 remix silently became "whatever came back first", and the day's answer then
  differed between loads. Rows replayed from localStorage were re-scored against a
  different record than the one they were played against, which is how a board ends up
  self-contradictory — one guess green on Length and a closer one grey. Two concurrent
  loads (flip Album/Song mid-fetch) could also interleave rows from both answers into the
  same list.
- **You guess from the same list the answer is drawn from**, searched locally. Searching
  the whole of Spotify while the answer came from a hidden hundred is not difficulty, it is
  a raffle: no clue can eliminate anything, because the candidate set is unbounded. With a
  closed list the board narrows, and the status line prints how many records still fit
  every clue on screen — computed by re-scoring each candidate through the same
  `scoreGuess`, so it can never promise a candidate the board contradicts.

The rest:

- **`render()` is synchronous and rebuilds everything from storage.** There is no in-flight
  state, so switching mode, reopening, and reloading all land in the same place, and the
  old race cannot come back.
- **Genres are curated, not fetched.** Twelve buckets, one per artist with a few per-record
  overrides. Apple's `primaryGenreName` is what the app uses elsewhere, but it is missing
  for streaming-only records, erratic across one artist's catalogue, and a game needs the
  same buckets every day for a green Genre tile to mean anything. `FAMILIES` groups
  neighbouring buckets so Rock against Alternative reads amber rather than a flat no.
- **The day's pick is a seeded shuffle indexed by day number**, not `hash(date) % length`:
  the modulo version can repeat a record within a fortnight, a shuffled cycle plays the
  whole list first. Both halves are pure, so every device agrees without a server.
- **Storage keys are `vinal_drop2_<mode>_<date>`.** The v1 keys held Spotify ids and mean
  nothing to this version.
- Two free hints, on a timer rather than a button (decade after three guesses, first letter
  and word count after five) — being stuck with no way forward is a dead end, not
  difficulty, and nobody should have to decide whether taking a hint is cheating.
- **Column widths are weighted, and the song board swaps columns 4 and 5.** Five equal
  columns do not survive a 375px phone: the two prose columns (Artist, Genre) need more
  than the small integers, and the wide numeric value is Runtime for albums but Length for
  songs. Sizes step down by the *longest single word*, not the whole string, because that
  word is what has to fit on one line.
- `baseName`, `collapseEditions` and the iTunes `artistGenre` lookup used to live in this
  module and are still used by Earworm and the diary; they moved to their own IIFE
  underneath it and still export as `window.VinalTitles` / `window.VinalGenre`.

Refreshing the baked data means re-resolving each pool entry against Spotify (search limit
**10** — anything larger is a 400) for year, track count, runtime, duration and track
number, then spot-checking: a song that lands on a greatest-hits package or a box set takes
the compilation's year and track number, and an album that exists only as a later remaster
takes the remaster's year.

Finishing a guess buzzes, and a win pays through `Wallet.awardGame('drop')` and
`notePlay('drop')` like every other game — never `awardDiscs`, which now reports itself as
an issue.

## Earworm

The other half of the Daily Drop: that one asks you to deduce a record from its
attributes, this one gives you the record's shape and asks you to spell it. The answer is
the TITLE of a famous album or song stripped to letters, the board is as wide as that
title rather than a fixed five, and six rows score like the game everyone already knows.
One IIFE in `index.html` (`window.openEarworm`), no schema, no server route.

Same two invariants as the Drop, for the same reasons:

- **The pool is static**, baked into `EW_ROWS` as title / artist / kind / genre / art.
  Genre and artwork are lifted from the Drop's table wherever the same record appears in
  both, so the two games label a record identically and neither needs the network. The
  previous version awaited an iTunes genre lookup *before drawing the board at all*: a
  measured 4.2s of empty "Loading…" on open, six when Apple was slow (that is the abort
  timeout), a blank Genre clue whenever it timed out, and a silently dead keyboard on top
  of the previous puzzle for the whole of that time whenever you switched mode. Two loads
  could also be in flight at once, and the one that resolved last won regardless of which
  mode was selected. `ewLoadAnswer()` is synchronous now and none of that is reachable.
- **A library pick is the one record with no baked genre** (it came out of your own
  crate, not the list). That clue is filled in afterwards if `VinalGenre` answers, guarded
  by a token so a late reply cannot paint a puzzle that has moved on — it never blocks the
  board.

What makes it playable:

- **The board draws the word shape**, and the clue row says it out loud ("11 letters",
  "5 + 2 + 4"). Forty-five per cent of these titles are more than one word, and as an
  unbroken run of letters "OKCOMPUTER" and "THANKUNEXT" are not puzzles, they are anagram
  homework. Measured over the pool, adding the shape takes the records sharing a clue set
  from a median of 14 down to 4.
- **There is deliberately no "how many still fit" counter**, unlike the Drop. Measured:
  kind + genre + word shape already leaves a median of **1** candidate, so the number
  would read "1 of 140" before you had typed anything — it would announce that the answer
  is pinned down without telling you which record it is. The Drop can show its count
  because you pick from a list you can see; here the list is invisible and the count would
  be a solver, not a progress bar.
- Word breaks are their own fixed grid tracks (`--ew-wordgap`) with an empty `.ew-gap` in
  each, so every letter stays exactly `1fr` and the gaps cost the cells nothing in
  evenness. At 375px the worst case — eleven letters in three words — still lands on 24px
  cells, the same size they were before the shape existed, because the panel gives back
  its side padding there.
- **No dictionary check.** Titles are not words and rejecting "SICKOMODE" for not being in
  a word list would be absurd; length is the only rule, and a short guess is refused with
  a shake rather than silently ignored or spent.
- The daily pick is a seeded shuffle indexed by day number, so the list plays through
  before anything repeats, and storage moved to `vinal_earworm2_<date>` — the v1 key
  belongs to a pool with no genre or artwork and a different pick for any given date.
- `ew-card-status` had been in the markup since the game shipped with nothing ever writing
  to it. It now carries today's result on the Minigames card, like the Drop's — though
neither was actually visible until the `.gc-best` selector was scoped. See **The status
line on the card** under Cover Fire.

The card is gated on three rated albums (see the unlock gates), so `window.openEarworm()`
opens it in a fresh browser where clicking the card will not.

## Cover Fire

Ten sleeves, about a minute a go. Three ways to play and one engine underneath:
**Today's Ten**, solo, and head to head against somebody you follow.

**It was called Album Blitz and the rename is display only.** Every id, table,
RPC, award key, notification type and localStorage key is still `blitz` —
`blitz_matches`, `wallet_award_game('blitz')`, `crate_blitz_daily`, the lot. A key
is what the server, the wallet and everybody's saved state hold, and renaming one
orphans all three; the producer tags make the same point from the other end, where
the chip says FUKUMEAN and the key never will. The display name lives in one
constant, `NAME`, which the share line reads from so anything a person copies out
cannot drift from the heading above it.
`..._20260916180000_album_blitz.sql`, plus the `Blitz` module (questions) and the
lobby/run IIFE under it in `index.html`.

**It creates no new music data.** Every question is generated from `ALBUM_ROWS` and
`SONG_ROWS` — the static tables the Daily Drop already bakes in, now exported as
`window.VinalPool` rather than copied. They carry title, artist, year, genre, track count
and runtime for albums, and for songs the album they are off *and that album's artwork*,
which is what makes the song-to-album round a wall of real sleeves rather than a list of
titles. No token, works offline, scores instantly.

**It is not Higher or Lower.** That asks which of *your* records has more streams and it
keeps that. Blitz asks about records everybody knows, from a shared list, so two people can
be asked the same question — which a game drawn from a personal crate can never do.

### The sleeve is the question, so the caption is not the answer

Every choice printed the album name and the artist under its cover while the
round was live — so "Which album is *Zombie* off?" had the answer captioned
directly beneath the artwork, and the game was a reading test. A game called
Cover Fire whose premise is ten sleeves.

The names are **in the markup from the start** and hidden by `.hide-names` on
the grid until an answer lands, rather than injected on reveal: `round()`
rebuilds that grid every round and a node the reveal added would be thrown away
by the next one. Same reasoning as the album page's track rows and the For You
equaliser.

**A sleeve that fails to load reveals its own caption and nobody else's.** A
blank unlabelled button is not a harder question, it is an unanswerable one, so
`onerror` marks only the card it fired on.

The `note` line under the prompt is untouched — it is question context (the
artist of the song being asked about), not the answer, and with the captions
gone it is a fair clue that still requires recognising a sleeve.

### Ten fixed rounds, no lives

Sudden death is the obvious shape for a fast quiz and the wrong one here: if a match ends
when you miss, two players answer a different number of questions and the scores stop being
comparable. **A fixed ten is what makes "2,400 to 2,050" mean anything.** A miss costs the
streak instead, which is where all the points are.

Nine question kinds — first/latest, most/fewest tracks, longest, by-this-artist,
this-song's-album, genre, year. **No kind appears more than twice in a match**: without
that cap a ten-round match could ask "which one is by X" four times, every question
technically different and the match still repetitive, because what people notice is the
*shape* of the question and not the records in it.

### Today's Ten

Everybody gets the same ten, seeded by day number, **one go**. That is the whole Wordle
trade, and the cap is the half that makes it work: "2,450" means nothing if the other
person could sit there until they got it.

It is called Today’s Ten rather than Today’s Cover Fire: the copy beside it
already says "same ten for everybody", and the long form does not fit a chip next to
two other buttons.

`dailySeed()` runs the day number through a multiply-and-xor rather than using it raw, so
today's daily is not the ten questions a solo run would build from the same number.

**The one go is only as good as its storage, so `crate_blitz_daily` is in `SYNC_KEYS`.**
Without that the cap was one device deep — the same ten were a fresh attempt on a phone,
which is exactly what a shared score is supposed to rule out. It needed a merge rule of
its own, like every other key there: a newer `day` supersedes, and on the **same** day the
**earlier** attempt wins, because the first go is the honest one and taking the later would
turn a second device into a retry. Same direction as the Earworm best taking the smaller
row count. Records written before `at` existed have none, read as 0 and therefore win —
which is right, since they were written before anything carrying a stamp.

A determined person can still clear their own storage. That is fine and is not worth
defending against: there is no payout difference between the three modes and nobody else's
score is affected.

**The share text is spoiler-free.** A row of filled and empty circles says how you did and
never which records came up:

```
Cover Fire #2449 — 1,163
○●●●○●●○○●  6/10
vinall.xyz
```

`marks[]` is pushed one per round in `answer()` and reset in `begin()`.

**A rejected `writeText` escapes the `try` around it**, so every clipboard call in the app
carries its own `.catch` now — the Blitz share, the Earworm share, the Daily Drop share, the
profile link and the Groove join link. A clipboard write is refused by *rejecting*, not by
throwing (no permission, not a user gesture, insecure context), so the surrounding code sees
nothing and the button cheerfully says "Copied" over an empty clipboard. Four of the five
were written that way.

### The multiplier is the game

100 for right, up to 100 more for speed, all times a streak multiplier stepping 1 / 1.5 /
2 / 3 at three, five and eight in a row. **A flawless run is exactly 3,600** and the back
half is worth more than double the front, so a miss at round nine costs far more than one
at round two — which is what makes the last three rounds tense rather than a formality.

Escalation runs on three dials at once and none is announced: choices 2 → 3 → 4, clock
7s → 6s → 5s, and comparisons narrowing from decades apart to a year or two (`tight`).
Difficulty you feel and cannot read is the kind people keep playing.

### RISK, and the one decision in the run

Streaks and a multiplier are not risk and reward. They are reward with a *tax* on
failure: the ladder climbs by itself and a miss knocks it down, and at no point
does the player choose anything. There was no decision anywhere in the run.

**RISK is one tap, once per run.** Arm it during a round (the chip, or `R`) and
that round doubles if you get it right, and costs you `100 x multiplier` if you
do not — on top of the streak you were going to lose anyway.

The interesting part is not the double, it is **when**. Spend it at round two and
it is nearly free and worth about 200. Hold it to round ten at a nine-streak and
it is worth 600 — but you are spending it on four choices and five seconds, with
the whole run behind it. That decision is available from the first round and gets
more expensive to keep putting off, which is the shape you want: no extra screen,
no menu, no second currency, and a reason for the last three rounds to be tense
rather than a formality.

Details that matter:

- **The chip prints this round's actual numbers**, not the rule. `RISK x2 -450` at
  a three-streak and `RISK x2 -100` at the start are the same rule, and only the
  first one tells you why you are hesitating.
- **The penalty is priced before the streak moves**, so it costs what the
  multiplier was when you took the risk, not what the answer just did to it.
- **Score floors at zero.** A negative number is not a position in a game anybody
  can read, and it would break the share row besides.
- **A wrong risk is a red `-450`, not a smaller green number.** Same element,
  opposite read — a penalty that looks like a gain is a penalty nobody notices.
- It disarms every round and cannot be re-armed once spent; the chip then says
  which round it went on.

**The ceiling moved and the server had to be told.** A flawless run is 3,600 and
always was; RISK on the best possible round — the tenth, at a nine-streak, worth
200 x 3 — adds another 600. So the ceiling is **4,200**, and `blitz_submit` clamps
to exactly that (`..._20260916210000_cover_fire_risk.sql`). `Blitz.MAX_SCORE`
mirrors it; change one and you must change the other, the same arrangement as
`LADDER` against `v_ladder`.

Leaving the clamp at 3,600 would not have errored. It would have filed a great run
as a worse one and decided a head to head on the wrong number — a silent
truncation, which this file already calls the worst failure shape available. So
**the client compares what came back with what it sent** and calls `reportIssue`
on a gap, which means an unapplied migration says so in `client_errors` instead of
quietly costing people matches.

### Fourteen kinds, and why adding one needed a column

The original nine ask about release order, track counts, runtime, artist,
song-to-album, genre and year. Five more were added with Cover Fire, all built
from the same seven columns — **no fetch, no table, no token**, because the pool
being static is what makes a round instant, offline and identically scored on
every device, and a kind that needed the network would spend all three:

| | |
|---|---|
| `notgenre` / `notartist` | odd one out — *which is NOT* |
| `decade` | from the 1990s, a wider net than an exact year |
| `avgtrack` | runtime / tracks |
| `opener` | which record opens with this song |

**The negation is the point of the first two.** Every other kind asks you to find
the match, and the eye gets very good at that very quickly — you learn to stop
reading at the first sleeve that fits. *Which is NOT* makes you check all four.
They are barred below three choices, where they collapse back into the question
they are the inverse of.

`avgtrack` is the only comparison on this pool that cannot be done by eye: a
40-minute record with eight tracks and a 40-minute record with twenty look
identical on every other question. It returns null rather than Infinity for a
trackless row, so `compareBy`'s `typeof` filter drops it instead of ranking it
top.

**Adding a kind changes every question built from every seed**, which is the whole
reason `blitz_matches.build_v` exists. `shuffled` draws one random number per
element, so a longer list orders the ten differently — it is not that the new
kinds get mixed in, it is that the old ones come out somewhere else. A match
created before the deploy where one player had already played would have dealt the
second player a different ten, and the two scores would have been compared as
though they answered the same questions, with nothing anywhere saying otherwise.

So `KINDS_V1` is frozen — contents **and** order — existing matches carry
`build_v = 1` and replay against it, and new ones take the column's default of 2.
No function changed for this: `blitz_create` returns the whole row so the column
rides back on its own, and `blitzList` selects `*`. The client defaults to **1**
and not to the newest when the field is missing, so a database without the
migration puts both players on v1 together rather than silently re-dealing matches
that were already half played.

The one-time cost is the day of the deploy: two people playing Today's Ten either
side of it get different tens. A daily already played is unaffected, because the
record stores its score and marks rather than re-deriving them.

### Solo is the mode about your own crate

`qYouHigh` and `qYouLow` — *which did you rate higher*, *which did you rate lowest*
— drawn from `crate_albums_v1` with your own artwork.

**They are barred from the daily and from a head to head, and that is not a
limitation, it is the rule that makes a shared seed mean anything**: a shared seed
has to produce a shared *question*, and two people do not have the same ratings.
Which turns solo from a warm-up into the one mode that is about your records
rather than the canon.

A personal kind that cannot be served is left **out of the list** rather than
allowed to return null from inside it — the list's length decides how many random
numbers `shuffled` draws, so a dead entry would still move every other question
along. Needs ten rated albums; below that, solo is simply the shared set.

### Streams and a shared rating question are deliberately absent

Both were asked for and neither is in. Worth recording so they are not
rediscovered as oversights:

- **Streams.** The data exists (`album_plays`, `/api/album-streams`) but the pool
  carries no stream totals, and the endpoint requires a Supabase JWT. A live fetch
  would cost the game offline play and, worse, break the shared seed — one player
  with the data and one without get different questions. Doing it properly means
  baking a `streams` column into `ALBUM_ROWS` in the same pass that refreshes the
  rest, which needs a machine that can reach the API. Until then a streams round
  would have to invent a number, and a wrong stream total reads as a bug — the
  same line Bid Wars draws against Discogs prices.
- **A rating question everyone gets.** Ratings are personal, so this can only ever
  be the solo kinds above. There is no version of it that survives a shared seed.

### The seed is the fairness mechanism, and it is sealed

Both players must get the same ten questions, so the match carries a seed and each client
builds the identical set from it with a mulberry32 — integer ops only, so two phones agree.
Verified over 200 seeds: same seed gives byte-identical questions, no kind repeats more
than twice, every correct index in range, every choice has artwork.

**`blitz_seeds` has RLS on and no policies at all**, exactly like `bid_war_values`. On the
match row anybody could read the seed, build the ten questions at their leisure, look the
answers up and then play. `blitz_start()` is the only route to it and refuses once you have
submitted. There is a guard in the migration that fails if a policy is ever added to that
table, and another if `blitz_matches` gains a write policy — scores may only come from
`blitz_submit()`.

**A table with RLS on and no policies returns an empty result, not an error.** Zero rows
back from a probe is the seal working, and a check that calls that a leak is a check that
is wrong — which is how the first probe of this table read. The migration's own guard is
the stronger proof anyway, because it raises rather than reporting.

That is not proof against a determined cheat; the game runs in a browser and the score is
client-reported, the same posture as every other minigame. `blitz_submit` clamps to 3,600
because a flawless run is the arithmetic ceiling, and the daily cap does the rest.

### Both players are paid the same, deliberately

Winning pays no more than losing. Bid Wars had to reason hard about collusion because its
payout differs by outcome; here there is no differential to farm, so two accounts playing
each other all day earn exactly what one account playing alone earns. **The prize for
winning is the head-to-head record** (`blitz_record`), which is the thing people replay
for — the result screen leads with "Against them: 4W 2L 1D" and a Rematch button.

1,600 × 3/day through `wallet_award_game('blitz')`, the same as Higher or Lower.

**Win streaks were deliberately not added.** The head-to-head record already carries the
rivalry, and a streak would need its own column and its own reset rules to say the same
thing a second time.

### The status line on the card, and the selector that wiped all four

`#blitz-card-status` shipped in the markup with nothing writing to it — precisely what
`ew-card-status` did for the whole life of Earworm, and the second time this exact defect
has been introduced. It says whether today's is unplayed, the best score, and — replacing
both once a fetch answers — **how many matches are waiting on you**, which is the only line
on that grid that is a reason to open the app rather than a statistic. The local half is
written first and unconditionally, so the card says something without the network, and
nothing is ever inferred from a cached count: "2 waiting on you" when there are none is the
stale-field shape that cost this app a week over `login_last_date`. The fetch is tokened,
because entering the view and closing the modal can both start one and the slower would
otherwise land last and win with the older number.

**Fixing it exposed the reason no card status was ever visible.** `renderBests()` ran
`document.querySelectorAll('.gc-best')` — *every* one of them — read `crate_best_<data-best>`
and blanked anything that came back empty. The five-round games carry `data-best`; the Daily
Drop, Earworm, Cover Fire and Higher or Lower each write their own status line into the same
`.gc-best` slot **with no `data-best` on it**, so all four were read as `crate_best_undefined`
and wiped.

What makes it worse than a wasted element is *when* it ran. `setMode('games')` calls
`renderGameBests()`, so the wipe fired on the way **into** the only view those cards appear
in — each module painted its line at load and this cleared it a moment before anybody could
see it. Today's Drop result, your Earworm score, runs left on Higher or Lower: all four had
been invisible since they shipped, and each looked like its own separate never-implemented
feature rather than one shared cause.

So the selector is scoped to `.gc-best[data-best]`, and `renderBests()` then calls the four
painters (`paintDropCard`, `paintEarwormCard`, `paintBlitzCard`, `paintHigherLowerCard`).
Scoping alone only stops the wipe — calling them is what makes the lines *show*, because
nothing else repaints them on entering the view. **One function now means "repaint the game
cards"**, which is also why the repaint was taken back out of `paintUnlocks()`: that paints
the lock overlays, it runs immediately after `renderGameBests()` on the same view change, and
having both call it gave the Blitz card two `blitzList()` round trips per visit.

### Two things that cost time

- **The timer bar did not animate.** `transition: none` + `width: 100%` then a
  `requestAnimationFrame` to set the transition and `0%` — rAF fires *before* style
  recalculation, so both landed in one computed style and the browser saw nothing to
  animate. The bar sat full for the whole round, which is worse than no clock because it
  says you have time. `void bar.offsetWidth` forces the reflow that commits the 100% so
  the next line has something to transition from — the same idiom as the multiplier bump
  in Higher or Lower.
- **A throttled tab lies about transitions.** `getBoundingClientRect()` on the draining bar
  returned a constant width while a `CSSTransition` was demonstrably running, because the
  pane was not painting. A screenshot forces a paint and showed the truth. Measure animation
  with a screenshot, not a rect, when the tab may be in the background.

## Bid Wars

A 1v1 sealed-bid auction, reachable from its own nav tab (`view-wars`) and from a card in
the Minigames grid. Client code is one IIFE at the bottom of `index.html`
(`window.renderWars`, `window.openBidWar`). Schema and resolution live in
`supabase/migrations/20260907130000_bid_wars.sql` and `..._160000_bid_wars_streams.sql`;
creation lives in `api/bid-war-create.js`.

How a war runs:

1. You challenge someone you follow. `/api/bid-war-create` picks five records, values each
   by its total play count, and stores those values where the client cannot read them.
2. Each player is **dealt the five records one at a time** and commits chips to each before
   seeing the next. Blind, one submission each.
3. When the second bid lands, `bid_war_submit` resolves the war in that same transaction.
   Higher bid takes each record; equal bids mean nobody takes it.
4. A record you won is worth its total plays. Most plays wins. Winner +3,000 Discs, loser
   +800, draw +1,500 each — **capped at three paid settlements a day**, and what was
   actually paid is stored on the war in `initiator_award` / `opponent_award` rather than
   inferred by the client from the outcome.

Design decisions worth not undoing:

- **The board is dealt, not laid out.** All five used to be on screen at once with chips you
  could move around freely until you were happy — which is an *allocation puzzle*: the set is
  known, so you are solving for the best split rather than deciding about a record. One at a
  time makes it a decision under uncertainty: you commit to this record not knowing whether
  something you want more is still in the deck, so holding back has a real cost and so does
  going big early.
  - **There is no back button, and that is the whole mechanism.** Going back would let you see
    all five and then revise, which is the old game with extra steps. The review screen at the
    end is **read-only** for the same reason — it exists so you see your board before sealing
    it, not so you can edit it.
  - Two layers of not-knowing now: what a record is worth (sealed, below) and what is coming
    next. Do not add a "records remaining" preview; the dots deliberately say *how many* are
    left and never *which*.
  - `_bids` holds only locked records. Chips-left counts the card in your hand as already gone
    (`paintChips(w, pending)`), so the number moves while you decide rather than after you
    commit, and the input is clamped to what is actually available — going over is no longer
    reachable at all.
  - **All in** is on every card, not just the last. Without it the final record takes twenty
    taps to put your pot on, and unspent chips buy nothing whatsoever.
  - One `#war-submit` button with two jobs (`warPrimary`): lock the card in hand, or seal the
    finished board. A submit error drops you back to the review, not into the deck — the board
    is still decided.
- **Value is total Spotify streams**: the sum of every track on the album. Spotify exposes
  no stream counts at all (not per track, not per album, and this app no longer receives
  even `popularity`), so `api/bid-war-create.js` takes the album's real tracklist from the
  Spotify API, reads per-track totals from kworb.net's artist table, and sums the matches.
  Cached in `album_plays` for 14 days, `source = 'kworb'`.
  An album is skipped unless at least **70%** of its tracks match (`MIN_MATCH` in
  `_streams.js`) and at least 4 match (`MIN_TRACKS`, so a 3-track EP matching 2 cannot pass
  on percentage alone), which stops a half-matched record being undervalued against a fully
  matched one. Measured match rates: 100% for american dream, Blonde, SOS, To Pimp A
  Butterfly, In Rainbows, The Money Store; 92% IGOR; 64% Rumours, where kworb omits very
  low-stream deep cuts that barely move a sum — note that Rumours now falls *below* the
  threshold and is skipped rather than undervalued.
  This replaced Last.fm album playcount, which was wrong by about a thousand times —
  scrobbles are not streams, and album-level scrobbles undercount further because plays
  scatter across singles and reissues. `LASTFM_API_KEY` is no longer used here.
  The kworb dependency is scraped HTML, so it is the most brittle part of the feature: if
  match rates collapse, check the table markup in `artistStreamTable`.
- **Wars settle by a 15s poll, not Realtime (2026-10-23).** The player who bid first is
  moved to the reveal by `startPoll()` while their war is pending. The client used to also
  hold a `postgres_changes` subscription on `bid_wars`; `pg_stat_statements` showed
  `realtime.list_changes` as the largest consumer of database time (~3x every app query
  combined), because Realtime decodes the whole WAL on a loop while anyone is subscribed.
  Do not add `postgres_changes` back; use Broadcast if a push is ever needed. `bid_wars`
  is still in the publication (harmless with no subscribers). `bid_war_bids` and
  `bid_war_values` must never be published — that would unseal bids or leak values.
- **Creation is a server route, not a Postgres function.** Postgres cannot make the HTTP
  call, and the browser must not: a player who fetches the playcounts themselves knows what
  every record is worth before bidding. The route verifies the caller's Supabase JWT and
  never trusts an id from the request body.
- **Records still come from `crate_feed`** (top 40 by rating count, shuffled), so the board
  is always albums this community has actually put in front of itself, with real artwork.
  Only the *valuation* changed from rating to plays.
- **Everything after creation is server-authoritative.** Clients have no INSERT or UPDATE
  policy on any bid war table. `bid_war_submit` and `bid_war_decline` are `security
  definer`; `bid_war_pool` and `bid_war_create_from` are service-role only. A player cannot
  write their own winner, score or Disc payout, and Bid War payouts remain the only part of
  the Discs economy a client cannot forge.
- **`album_plays` and `bid_war_values` have RLS on and no policies**, so neither is
  reachable from the browser. `bid_war_submit` folds the values into `bid_wars.records` at
  resolution, when revealing them is the whole point.
- **Bids are sealed** by the SELECT policy on `bid_war_bids`: your own row always, your
  opponent's only once `status = 'resolved'`.
- **Values are sealed, and the leak that made that meaningless is closed**
  (`..._20260912090000_reseal_war_values.sql`). This reverses
  `..._20260911170000_war_modes_open_values.sql`, and the round trip is worth understanding
  before anyone opens them again.

  They were opened because `/api/album-streams` was public and returned exactly the figure a
  war stores — so a player could price all five records on their own board before bidding,
  and the seal only held against whoever did not think to check the network tab. **That
  reasoning was right about the leak and wrong about the remedy.** Opening them turned the
  game into pure chip allocation and removed what it was for: backing your own read of which
  record the world actually listens to.

  So both halves move together. `bid_war_create_from` strips `value` from `records` again,
  and `/api/album-streams` now **requires a Supabase JWT** and refuses any album sitting on
  one of the caller's own pending boards, via `my_sealed_albums()` — which returns ids only,
  never values, and never sees anybody else's wars. Sealing without closing the endpoint
  would just restore hidden-from-you-and-one-request-away.

  The bidding board omits the value **unconditionally** rather than checking whether the
  field is present, so wars created during the open window are covered with no data
  migration. Higher or Lower and the kworb health button both send the session token now; an
  album that overlaps a live board comes back `sealed` and is dropped from the pool like any
  other unpriceable record.
- **It is async by design.** With a user base this small, anything needing both players
  online at once would never actually get played.
- Play counts are power-law distributed, unlike ratings, so one record on the board is
  usually worth more than the other four combined. That makes wars more lopsided but the
  bidding sharper: spotting and winning the big one is most of the game.

### War modes

**Market mode is parked, not deleted.** The picker in `war-new-modal` is `display:none` and
every war is created as `streams`. The `mode` column, `_discogs.js`, `/api/album-market`, the
`album_market` cache and the per-mode formatter are all still in place and still work —
bringing it back is removing one style rule. Keep it that way rather than ripping it out.

`bid_wars.mode` is `streams` | `market`, chosen before the opponent because it changes what
the game is rather than decorating it.

- **streams** — total Spotify streams, via kworb. Power-law distributed, so one record is
  usually worth more than the other four together and the whole game is taking that one.
- **market** — what a copy costs on Discogs, in `lowest_price`. Prices bunch up, so a market
  war is five tight calls instead of one big one.

Market mode is the only place a second external service is allowed, and Discogs earned it by
having a **real documented API** — token auth, rate-limit headers, a 429 when you cross the
line. That is a contract. AOTY, RateYourMusic and Metacritic have no API at all, sit behind
bot protection, and their scores are aggregated third-party critic content. One scrape
(kworb) is enough for any app.

Things that cost time to discover and should not be rediscovered:

- **Community stats are on a `/releases/{id}`, never on a `/masters/{id}`.** A master returns
  no `community` object whatsoever.
- **Discogs 403s any request without a User-Agent.** It looks exactly like an auth failure.
- Stats are per-pressing, so a famous album's have/want/rating counts fragment across every
  version of it. `_discogs.js` takes the master's `main_release` as a proxy rather than
  summing every version, which is fine *here*: a war value has to be identical for both
  players and unguessable, not accurate. Nobody knows the "true" market price of a record.
  That licence does not extend to stream totals, where a wrong figure reads as a bug — which
  is why that valuation has a match threshold and a debug endpoint and this one doesn't.
- **Price, not the Discogs rating.** `community.rating.average` clusters between about 3.7
  and 4.6 because collectors rate everything highly, which is unplayable as a war value.
  `lowest_price` has real spread.
- **Prices are stored in minor units** (pence/cents) because `bid_war_values.value` is
  `bigint` and £2.19 would truncate to 2. `album_market` carries the currency alongside, and
  each record carries `cur` so the client can render a symbol rather than a bare number.
- `album_market` caches for **3 days**, not 14 like `album_plays`: an asking price moves with
  what is actually for sale that week, where a stream total only goes up.

Client-side, every value goes through `fmtVal(n, war, rec)` rather than `fmtPlays`. £12.50
rendered through the streams formatter reads as "1,250".

## Recall

One second of a record, then three, then five, then ten. Naming it at one second is
worth 1,000 and naming it at ten is worth 250, so the entire game is **how long you
are willing to sit with not knowing**. `..._20260917120000_recall.sql`, the
`VinalAudio`, `Recall` and Recall-screen modules in `index.html`, and one new branch
in `api/preview.js`.

**It makes no new music data and needs no new provider.** The songs are `SONG_ROWS`
— the static table the Daily Drop has always baked in — and the audio is the same
Deezer 30-second preview the player already uses. Apply the migration by hand in the
SQL editor, like the others; **the game is fully playable before it is applied**, it
simply has no server record of anything.

### The provider seam is at resolution, not at playback

`VinalAudio`. Recall asks for "the audio for this song, for this many seconds" and
never learns who supplied it, so a licensed provider can be dropped in later without
the game being touched.

The seam is drawn where the difference between providers actually lives: one hands
back a **url** and one hands back a **player**. A provider supplies `resolve(track)`
and the shared element does the playing — unless it also supplies `play`/`stop`, in
which case it is driven directly. **`mock` is exactly that case and it exists to
prove the seam is real rather than decorative**: reached with `?audio=mock`, it
synthesises its own sound out of WebAudio and makes not one network request, so the
reveal ladder, the clock, the scoring and the animation can all be played and tested
with the network off. It is never reached automatically — falling back to a tone
when a real clip fails would be playing somebody a tune and asking them to name a
record.

Three things the engine owns so no provider has to think about them:

- **One `<audio>` element**, created once and reused forever. iOS will not let a
  *new* element play outside a gesture, and `prime()` carries the player's hard-won
  rule with it: the silent-clip tidy-up must only fire if the source is **still** the
  silent clip, and it refuses to prime at all once something real is loaded.
- **The window**, which is always `[0, seconds]`. The reveal is cumulative and always
  from the start; a clip that began somewhere different each time would be four clips
  and not one song.
- **The signature.** Deezer stamps every preview url with an expiry about ten minutes
  out, so nothing is cached longer than four minutes and **nothing is ever written to
  localStorage**. That is the bug that cost this app its audio for a week and it
  applies to every caller, not just the player. A failed `play()` gets exactly one
  silent retry against a fresh lookup, the same as the player.

**The window is enforced three times, and it needs to be.** `requestAnimationFrame`
is *suspended* in a background tab while media playback carries on — so pressing play
and switching apps would run the clip to the full thirty seconds and hand the answer
over on the way back. So: the rAF loop (which also moves the playhead), a `timeupdate`
listener on the element, which keeps firing when rAF does not, and a `setTimeout`
backstop for a provider with its own transport. **Measure a clip's cut with a
position read and not by listening, and remember that a throttled tab lies.**

`play()` also tells `NotAllowedError` apart from a dead clip. Autoplay refusal is not
a broken preview, and "could not reach the audio" over it would be a wrong answer in a
frightening register — it asks for a tap instead, which is all the browser wanted.

### `?track=` on `/api/preview`, and why both lookups stay

The album sweep is the right shape for a tracklist and the wrong one for a song game.
Measured over all 118 songs in the pool: asking Deezer for the **album** found 112,
asking for the **track** found 117, and **together they found 118**. They miss
different records — the album path misses *21* and *Metallica*, the track path misses
*HUMBLE.*, whose track index answers with a Skrillex remix, a parody, an 8-bit
emulation, a string-orchestra arrangement and two karaoke versions and nothing else.
So the provider asks for the track first and falls back to the album.

Two things not to rediscover:

- **Deezer's advanced query syntax returns a 200 and an empty list here.**
  `artist:"Metallica" track:"Enter Sandman"` finds nothing; the same words as a plain
  query find the record.
- **The covers guard is the whole branch.** Without it Recall is a karaoke game with
  extra steps. Same rule `collectionName` plays for Apple.

**A failed request and a record with no clip are different answers, and the daily
depends on the difference.** A transport failure comes back as `{error:true}` and is
never cached; a genuine miss is cached like any other fact. Falling through to the
next song because a phone lost signal would hand that person a different daily from
everybody else's with nothing anywhere saying so.

### Wrong guesses open the clip, which is where the scoring honesty lives

Four steps, one guess each. A skip opens the next step and **so does a wrong guess** —
without that a player sits at one second guessing forever and 1,000 means nothing.
Naming the **artist** is not naming the song: it says so, and costs nothing, because
it is the commonest near-miss and scoring it as a wrong guess would quietly eat a
reveal.

Matching is deliberately forgiving and is the same rule on both sides. Two things
easy to get backwards:

- **An apostrophe is deleted, never spaced.** "Don't" and "dont" have to land on the
  same string; replacing punctuation with a space gives "don t", which is the exact
  case the brief asked for by name.
- **A leading "the" goes**, so nobody loses a round over an article.

Then accents, case, brackets, `feat.` tails, `&`, and one typo in a short title or two
in a long one. Tighter and "Smells Like Teen Sprit" is a loss; looser and two
different songs collide.

### The score is the server's; the answer cannot be hidden, and that is said plainly

`recall_submit` computes the score from the step — the same rule as `wallet_buy`
taking a key and never a price — and decides correctness itself against
`recall_daily`. The client sends the title it is claiming and how far in it was,
**never a verdict and never a number**, and then compares what comes back with what
it worked out locally and reports a disagreement rather than papering over it.

What that cannot do is hide the answer. The browser has to fetch the clip and the
request names the artist and the title, so today's answer is one network tab away for
anybody who looks. **The only way to close that is to proxy the audio, which Deezer's
terms do not permit and this project will not do.** So the posture is the one every
minigame here already has: the daily cap bounds the money, a forged daily wins a row
in your own history, and nothing is claimed about it that is not true.

### The schedule is a table because a formula would be two copies of one rule

The client picks the day's song from a seeded shuffle of the pool, like the Drop and
Cover Fire. The server cannot re-derive that without mulberry32 and the pool in
plpgsql, and **that drift would be silent and total** — every answer marked wrong at
once. So the schedule was generated from the pool at authoring time and inserted as
760 literal rows, to 2028-10-15, and the two were checked against each other by
hashing both: identical, 13,336 bytes, day 2451 onwards.

- **Regenerate before October 2028, and regenerate whenever `SONG_ROWS` changes**,
  because the shuffle is over the whole pool and one more row re-deals every day of it.
- Going stale is handled rather than merely warned about: a day with no row is judged
  against what the client says it played, `verified` comes back false, and **nobody is
  told they are wrong about a song they actually named**.
- A **cycle** is one pass through all 118, so every song plays once before any plays
  twice. `GUARD` is the seam: two cycles are two independent shuffles, so the last
  song of one can be the first of the next — two days apart. The first 20 places of a
  cycle are swapped clear of the last 20 of the one before, which puts the shortest
  gap at **21 days**, measured over 3,000 of them.

`recall_daily` has RLS on and **no policies at all**, like `blitz_seeds` and
`bid_war_values`: a select policy on it publishes every future day at once. There is a
guard that fails the migration if one is ever added, and another if `recall_results`
gains a write policy.

### The rest

- **Modes are a registry, not two branches.** `Recall.MODES` is a map of key to
  behaviour — how a round is chosen, whether there is one go at it, whether the streak
  pays — and the screen reads those rather than asking which mode it is in. `mode` is
  plain text on the results table with no check constraint, so **a third mode is an
  object and not a migration**.
- **Scoring is one line you can do in your head**: 1,000 / 750 / 500 / 250, plus 100
  per streak in Endless, capped at 500. `recall_points()` in SQL is what is stored and
  `Recall.SCORES` is display; change one and you must change the other, the same
  arrangement as `LADDER` against `v_ladder`.
- `crate_recall_daily` and `crate_recall_best` are in `SYNC_KEYS`. The daily takes the
  same merge rule as Cover Fire's — newer day supersedes, and on the same day the
  **earlier** attempt wins, because the first go is the honest one. That function was
  called `mergeBlitzDaily` and is now `mergeDailyOnce`: two games use it and the name
  should not pretend otherwise. The best is a **map by mode**, like `crate_hl_best`,
  for the same reason — two modes are two games and a whole-blob merge would drop
  whichever device wrote first.
- **A finished run is marked `done` before anything is filed.** `close()` records an
  abandoned run so walking away still counts; without the flag, finishing properly and
  *then* closing the sheet files the same run twice.
- **Teardown is an observer on the sheet's own class, not more wiring at each exit.**
  Android's back and the iOS edge swipe are handled centrally for every modal and that
  handler simply removes `open` — so a close that never reached this module would leave
  the clip playing underneath whatever the person went back to.
- **Open on day one**, like the Drop. Recall asks nothing of your crate, and it is the
  game most likely to bring back somebody who has rated nothing — which is exactly the
  wrong thing to put behind a gate.
- Pays **1,600 x 3**, identical to Cover Fire and Higher or Lower. A day of everything
  goes from 30,800 to **35,600**; the sink is what holds the economy and the Draw's
  2,993-against-5,000 is untouched. What it moves is real terms — the cheapest tag is
  about three and a half days of everything rather than four — and that is a decision
  being made here rather than discovered later.
- **`vinall.xyz/#recall` opens straight into it.** There is no `/recall` path: this
  app is one static file with no router and no build step, so a real path would mean a
  `vercel.json` rewrite — a deploy-config change to reach a view the hash already
  reaches.
- The **blur is threefold** and has to be. Blur alone leaves a famous sleeve
  recognisable by its colours — Blonde is a white square, DAMN. is a red one — so it is
  blurred, desaturated and darkened together.
- The **waveform is a picture of the ladder, not a reading of the audio.** Bars come
  from a hash of the song, so the same record always looks the same; an analyser would
  need the clip decoded before anything could be drawn, which is a second of nothing on
  the one screen that has to feel instant.
- The input is **16px exactly**. Anything smaller and iOS zooms the page on focus,
  which on a bottom sheet throws the record off the top of the screen.
- The share text is **spoiler-free and structured first**: `shareCard()` returns an
  object and `shareText()` renders it, so the day this becomes an image is a second
  renderer over the same object rather than a parser over a string. Four cells say how
  long you held out and never which record it was.
- **Deezer's mark sits on the reveal** and links back to the record, because a clip is
  their content and their guidelines ask for both.

### Found and fixed on the way

`notePlay('blitz')` has been a **silent no-op since Cover Fire shipped** — `blitz` was
never added to `GAME_LABELS`, which is the map `notePlay` refuses unknown keys against,
so every match played counted for nothing on the favourite-minigame tile. Both `blitz`
and `recall` are in it now. Second time this exact defect has been found in that
module, after the `.gc-best` selector that wiped four cards' status lines.

## The five-round game modal — one input, and a Popular tab

`#game`, the shared start screen for the round-based minigames.

**Genre and Era are DELETED, not parked**, and that is the right call because there was
nothing working to bring back. Both built their pool with **Spotify query syntax** —
`genre:"rock"`, `year:1990-1999` — which `/api/catalogue` has not understood since the
catalogue moved to Deezer. They did not error. Every genre game since then was a plain text
search for the word "rock" and every era game a search for "1990". This file already listed
those operators under **Known regressions** on the catalogue switch; what it did not say is
that two whole game modes were riding on them.

An artist is also the only pool where "how well do you know this" means anything — a 90s
pool is a pool of records you have no particular relationship with.

**Popular replaces them and is an INPUT METHOD, not a third mode.** A chart tile sets
`selectedArtistId` and `artistName` and calls `start()`, so it goes down the artist path and
there is one place a pool can be wrong. One tap on a face is the whole point; a tap that
only fills in a field you then have to confirm is the typing path with an extra step.

**The leaderboard key is always `artist:` now.** Typing "Drake" and tapping Drake in the
Popular list are the same pool and have to land on the same board, or a leaderboard splits in
two for a reason nobody can see.

The list comes from Deezer's own chart through `/api/catalogue?path=chart-artists`, edge
cached a **day** (a chart that is a week stale is not a chart), and through the same
`dedupeArtists` as everything else so it cannot show one artist twice under two ids.

**Deliberately not baked.** A hand-maintained list of who is popular is wrong within a season
and wrong in a way nobody would ever notice — unlike the static game pools, where being fixed
is the whole point because two people have to be asked the same question. A dead chart says so
and points at the field that still works, rather than leaving an empty panel that reads as
broken.

Faces, not names: picking is only faster than typing if recognising is faster than reading,
and a column of text is not.

## Album Tournament — parked

Its card in the Minigames grid was its only way in, so removing that card retires it. The
module, `tourney-modal`, and the `'tournament'` case in `wallet_award_game` are all still
there — parked the same way market-mode Bid Wars is, so bringing it back is putting a card
back rather than rebuilding anything. `window.openTournament` is exported for exactly that.

Two things the removal had to touch, and both would have been silent failures:

- The module did `document.getElementById('tourney-card').addEventListener(...)` unguarded,
  which throws a TypeError the moment the card is gone — and it runs at load, inside the same
  script as the rest of the tournament. It is null-checked now.
- `GATES` in the unlock painter had a `tourney-card` entry. `paintUnlocks` does guard with
  `if (!card) return;`, so this one was harmless, but a gate for a card that cannot exist is a
  gate that can never be passed. Removed.

## Higher or Lower

Own modal, own module, near the bottom of `index.html`. Two records from your own crate, one
value showing, and the run continues until you are wrong — no round limit, because a score is
only worth telling somebody if there was no ceiling on it.

**The pool is your rated albums and nothing else**, deliberately. Higher-or-lower on the
global charts is trivia about strangers' records; on your own crate it asks how well you know
the things you chose.

Two modes that are different games, not a setting:

- **Streams** — the same valuation Bid Wars uses. Power-law, so gaps are enormous and the
  skill is knowing which of your records the world actually listens to.
- **Your ratings** — your own scores out of 100. Clustered, so gaps are tiny and the skill is
  remembering what you thought. **Needs no network at all**, which makes it the mode that
  works on a train and the mode that works on day one.

Streams mode pre-fetches its pool in batched `?albums=` requests — the first twelve before
the first round, the next twelve in the background once four playable records are left.
Per-round fetching puts a second of dead air between guesses and a chain game lives on
rhythm. An album kworb cannot match is dropped rather than valued at zero — a zero is an
answer and a wrong one. Ties go to the player, because ratings collide constantly and losing
a run to two albums you both scored 84 would feel like a cheat.

Three rules added after it shipped, every one of them something it looked broken without:

- **No album is asked about twice in a run.** `nextRight()` used to exclude only the two
  records on screen, so on a pool of twelve a run of fifteen was mostly repeats — which
  reads as the game being broken however correct the answers are. A `used` set enforces it;
  the background top-up is what stops the rule from cutting a good run short, and when the
  crate genuinely runs out the run ends saying so rather than starting again.
- **Every pause is skippable.** Tap, click, press Enter or press space while a verdict is up
  and the next round comes immediately. The correct-answer wait is 620ms rather than 950 and
  the wrong-answer wait 1250 rather than 1400, arrow up / arrow down answer, and covers are
  preloaded so the art does not swap in a beat late. The fixed unskippable wait was most of
  why this felt sticky. Clicking the backdrop mid-run skips the wait instead of closing,
  because a stray tap beside the panel should not cost a score and a run.
- **Three runs a day, unlocked at 25 rated albums** (`GATES['hl-card']`, was 8 — a crate of
  eight is not enough of a crate for "how well do you know your own records" to mean
  anything, and the pool ran dry inside a single run). The runs are counted by
  `game_start_run()` in `..._20260914233000_game_play_limits.sql`, which is a **play** limit
  and not the payout cap. `wallet_award_game` already capped Higher or Lower at three
  payouts a day, so the fourth run was allowed, paid nothing, and said so only in a toast —
  a limit you find by hitting it is a disappointment, a limit on the start screen is a rule.
  A localStorage mirror (`crate_hl_runs`) covers signed-out play and a browser running
  against a database where that migration has not been applied; it is a courtesy, not a
  defence, and the payout cap is still what bounds the money.

The run is spent by `claimRun()` **after** the pool is known to be playable, so a failed
`/api/album-streams` never costs somebody one of their three.

**`crate_hl_best` is in `SYNC_KEYS`**, and it was the last local score that did not follow
you between devices — the five-round bests have synced since they shipped, so a best set on
a phone simply was not there on a laptop and there was no way to tell that from never having
set one.

It is a **map** (`{ streams, rating }`), not a number, which is why it could not join the
`crate_best_*` line: the two modes are separate games and separate bests, and a whole-blob
newest-wins merge would drop whichever device wrote first. It merges per key with the larger
number winning — the same rule the game log's play counts want, so both now call one
`maxByKey()` rather than keeping two copies of the same loop. It is deliberately key-agnostic:
a third mode would merge correctly without that function being touched.

Note the asymmetry inside `mergeGameLog`, which is the reason that merge is field-by-field in
the first place: the play counts take the **larger** and the Earworm best takes the **smaller**
row count, because fewer guesses is better. `maxByKey` is only correct for the half that goes
up. Do not widen it over the other.

## Groove roles

Migration `supabase/migrations/20260908120000_groove_roles.sql` (apply it by hand in the SQL
editor, like the others).

The badges are literal gold and silver with a slow sheen across them, not `var(--gold)` —
the accent colour follows whatever theme is equipped, and a pink "PRESIDENT" chip is not a
gold one.

`groove_members.role` is `president` | `vp` | `member`. Whoever creates a groove is its
president; a president or vice president may promote a member to VP, demote a VP, remove a
member, and invite. **A VP has the same powers as the president**, with one asymmetry: the
president cannot be demoted or removed by anybody, including a VP, because otherwise handing
someone a promotion would be a way to lose your own groove. The president also has no Leave
button, since leaving would strand the groove with nobody able to run it.

How it is held together:

- **Role is pinned by a trigger.** `pin_groove_role` forces `role = 'member'` on any client
  insert and reverts any client update, unless a transaction-local flag
  (`vinall.role_ok`) is set — which only the `security definer` functions below do. This is
  what closes the old self-promotion gap; a member cannot write themselves a role even with
  direct API access.
- **Creation moved server-side.** `groove_create(name)` writes the `grooves` row and the
  creator's president row in one transaction, so `owner_id` cannot be supplied by the caller
  and a groove cannot end up with no one in charge. The client no longer inserts either row.
- `groove_set_role`, `groove_remove_member` — definer functions that check
  `groove_is_leader()` and refuse to touch a president.
- **The new RLS policies are `restrictive`**, deliberately. A restrictive policy ANDs with
  whatever permissive policies already exist, so these could be added without first knowing
  the existing policy set — which is not recorded in migrations. They narrow inserts to
  "yourself, or a leader inviting" and deletes to "yourself, or a leader removing".
- `grooves.owner_id` is still written and still correct, but **role is now the authority**,
  not ownership. Read the role, not `owner_id`, when deciding what someone may do.

**Joining by link is deliberate.** The insert policy allows a row where
`user_id = auth.uid()` precisely so `handleGrooveLink` can add you from a `?groove=` link
with no leader present. Groove ids are UUIDs, so they are not enumerable, and anyone holding
the link was given it.

What was not deliberate was doing it blind. `handleGrooveLink` used to `upsert` on every
visit with no `onConflict`, so a second visit either errored or added a duplicate membership
row depending on keys this file cannot see, and it silently promoted an `invited` row to
`member` without the person ever seeing the invite. It now selects first and inserts only
when there is genuinely no row, leaving any existing row alone.

### The invite list says what is true, not what failed

`inviteToGroove` used to blind-insert and report any unique-key clash as **"Already in"**.
A clash means a row exists, and that row is a *pending invite* far more often than a
membership — the list offered an identical Invite button to everyone you follow, including
people who had already been sent one on a previous visit, so clicking again labelled them
as being in a groove they had never joined. Three greyed "Already in" rows on a two-member
groove is exactly that, and nothing in the UI could tell you which of the two it meant.

Now `Cloud.grooveRoster()` reads every row of the groove before the list renders, and each
person is labelled **Member** (not a button — there is nothing inviting them would do),
**Invited**, or **Invite**. A second click on someone already invited re-sends the
notification and says "Reminded", because that is what pressing it again means. A clash
that still happens — a race with another leader, or a row RLS will not show us — is re-read
and named rather than guessed at; a genuine failure puts the row back instead of leaving a
greyed label that reads like something happened.

`..._20260914234500_groove_invite_visibility.sql` adds a permissive select policy so a
leader can see the `invited` rows of their own groove. The select policies on
`groove_members` predate this repo's migrations and are recorded nowhere, so whether that
was already allowed is unknown — a permissive policy ORs with whatever exists, so the worst
case is that it is redundant. The client does not depend on it: a row it cannot see is
still named correctly, because `grooveMembers()` can see every membership and the list has
already filtered those out.

One consequence worth deciding on rather than discovering: a member removed by a leader can
rejoin instantly with the same link. Fixing that needs a tombstone (a removed-members table,
or a `status = 'removed'` row kept instead of deleted) — there is no way to tell "removed"
from "never joined" once the row is gone.

## Lore — the core loop

The product thesis: VINALL is not a site where you rate music, it is where your relationship
with music accumulates. The loop is **listen/rate → VINALL notices → it asks something small
→ you tap → it remembers → it resurfaces it later.**

Rules that are easy to break by accident and must not be:

- **The word "meaning" never appears in this UI.** Asking what a song means makes people feel
  they owe you something profound, so they write nothing.
- **Every question answers in one tap.** Free text is offered *after* the tap and never
  instead of it. An answer is complete without a note.
- **The app has no personality and never nudges you.** No "Be honest", no "…didn't it?", no
  telling somebody what they are thinking. It states a situation flatly and the **options** do
  all the work. This is the rule the first rewrite broke — "Someone's face just came to mind,
  didn't it?" is the app being clever *at* you, and a question that performs charm is exactly
  what reads as machine-written. "Someone puts this on the aux." carries more than any amount
  of voice, because the answer is a verdict.

### The question library, rewritten

The original set asked you to *describe a feeling* — "Where does this take you?", "What era of
your life does this belong to?" That is a survey, and it read as one. The set now **puts you in
a situation and makes you take a side**.

Every entry passes three tests:

- **A mate could text it.** If it only works written down, it is dead.
- **There is a wrong answer** — something you would be embarrassed to pick, or would defend.
- **Every option survives the receipt.** `findReceipt` quotes answers back verbatim 45 days
  later as `You said "X" about <record>`, so an option that cannot finish that sentence is a
  dead end, not merely a weak choice. "Taking the aux back" works; "A room" never did. The old
  library had eleven that failed this, including three separate phrasings of "no idea".

**Three or four options beats six.** The old set padded to five and nine, and the extra entries
were always taxonomy. A three-way with real stakes is sharper than a six-way list of places.

Tones are the register a finder asks for, and they were renamed with the library because the
old ones (casual / silly / place / people / time / opinion) described *subject matter* rather
than register:

| tone | what it asks | n |
|---|---|---|
| `stance` | a verdict on the record, usually with someone watching | 17 |
| `habit` | when and how you actually play it | 11 |
| `origin` | how it reached you | 1 |
| `attachment` | how much of you is in it | 18 |
| `structure` | how the album is built (album-only) | 7 |

`origin` having one question is deliberate rather than an oversight — there is only one honest
way to ask how something reached you, and `questionFor` falls back to the whole pool when a
requested tone is exhausted.

**`OPT_FX` keys must exist as real options.** It maps option text to a decorative class, and
after the rewrite every one of its old keys (`faded`, `tipsy`, `3am specifically`) pointed at
text that no longer existed anywhere — a lookup that silently never matches. Check it whenever
options change.

Pieces:

- `lore_answers` (migration `..._180000_lore.sql`) — one row per question per item per person.
  `question_text` is snapshotted next to `question_id` because the library lives in the client
  and keeps changing; Receipts depends on quoting back exactly what was asked. `skipped`
  records a question waved away so the engine stops offering it.
- **Question library** — data, not code, at the top of the Lore module in `index.html`. Add
  questions by appending to `QUESTIONS`; the engine needs no changes.
- **Discovery finders** — `findFresh`, `findNostalgia`, `findArtistGap`, `findAlbumLove`,
  `findContradiction`, `findReceipt`. A discovery is a *reason to ask*, not the question: the
  line sets context and a library question does the asking, so the same question reads
  differently in different framings. That is where variety comes from without needing
  hundreds of questions.
- All finders run on data the app already has (local album/song ratings and `crate_feed`).
  **None of them need Spotify**, which matters — see the Spotify note below.
- **Today lives on Home.** It was its own first nav tab, alongside a separate Diary tab for
  Liner Notes. Both became sections of `view-home`. The loop only works if the asking and the
  looking-back are the same page — as two tabs they were two separate visits, and the nav was
  up to nine items. `setMode('home')` calls both `renderToday()` and `renderDiary()`;
  `renderToday()` no-ops when the stack is already built for the day, so re-entering Home is
  cheap.
  **Home is now Today and nothing else** — the Discover fold left to become the For You tab,
  and `renderRecommendations()` / `renderNewReleases()` moved with it, so `setMode('home')`
  no longer calls either. See **For You**.
- **Liner Notes is TEMPORARILY OFF.** Three switches, flip them together: `display:none` on
  `.ln-card` and on `#fold-year` in the Home markup, and `DIARY_ON` in the Liner Notes module.
  Nothing was deleted — the module, the entry modal, the schema and every `renderDiary()` call
  site are intact, so this is a switch and not a migration. `renderDiary` stays **defined as a
  no-op** rather than left undefined, because three call sites test `if (window.renderDiary)`
  and one of them sits inside a `try` that swallows what it catches: a missing function there
  would be silent, a no-op is honest. The render is stopped as well as the markup hidden,
  because building a year grid nobody can see is a full pass over every entry on every Home
  visit.
- **Answering advances the card by itself**, after 2.2s, with a draining line so the movement
  is expected rather than startling. Waiting for a second deliberate tap after every answer is
  what made this feel like a form. It is now a toggle — **Auto**, beside Refresh, remembered
  in `localStorage` under `crate_today_auto`. With it off there is no timer and no drain line
  (a countdown to nothing happening is worse than no countdown) and a **Next** button appears
  instead.

  **It never worked with a mouse, and it took two goes to fix — the lesson is in the second
  attempt.** The timer was cancelled on the confirmation panel's `pointerenter`, and that panel
  renders *directly under the cursor*, because you have just clicked an answer button inside
  the same card. The event fired the instant the panel appeared. Swapping it for `pointermove`
  was the same mistake one step along: any twitch of the hand cancelled it, which with a mouse
  is always.

  **Only a click inside the panel stops it now.** A click is the one thing there that is
  unambiguously intent, and the only reason to stay on a settled card is to reach "Add a
  note" — itself a click. Neither the presence nor the motion of a pointer over an element
  that appeared underneath it means anything at all.

  There was also a draining progress bar. It is gone: it asked you to watch a clock instead of
  reading the card, and once the pause stopped being cancellable it had nothing left to
  communicate. `AUTO_MS` is 1150 rather than 2200, so the slide reads as a consequence of
  answering rather than a wait.

- **Undo lives in the header**, next to Refresh — not on the card. With auto-advance on, the
  card you want to take back has already slid away by the time you want to take it back, which
  makes the card the one place the button cannot be.
  - **It does not expire.** `advance()` used to call `clearUndoable()`, so the button lived
    for exactly `AUTO_MS` — about a second — and the moment you reach for it is the moment
    after the card has gone. **A window that closes before you have finished reading is not
    an undo, it is a reflex test.** The only things that retire it now are another answer
    taking its place and the undo happening. The machinery already supported this:
    `undoLast` handles the card having slid away, and the button carries the record's name
    in its `title` so it still says what it would take back once nothing is on screen.

  It undoes the last answer wherever you
  are: if that card is still live it restores its options, and if it has gone the answer is
  simply deleted and the question returns to the pool on the next rebuild. Undo really deletes
  the `lore_answers` row — safe because `award_lore_disc` fires on INSERT only and is capped at
  20 discs a day, so answer/undo/answer cannot earn more than answering twenty different
  questions would. Its confirmation rides in the header hint because **`toast` is local to the
  Wallet module, not global.**
- **Today** — an endless stack, not a page. One card is live and
  the next rides up over the top of it; the one you dealt with recedes behind rather than
  flying off. Cards are absolutely positioned, so `#today-stream` has its height set in JS
  after every mount — without that the page below jumps on each advance. The queue rebuilds
  itself when it runs dry, and answered questions drop out of the finders, so it never
  repeats itself while there is anything left to ask.
- **Your Music Lore** — a profile section, deliberately not "Your Meaningful Music".

### Spotify listening data: the hard limit

Development Mode allows **5 authenticated users**, and the app owner needs Premium. Extended
Quota requires a registered business with **250k MAU** — circular and unreachable.
`recently-played` is a 50-item rolling window that cannot be paged past, there are no
per-user play counts anywhere in the API, and Audio Features is blocked for dev-mode apps.

There is also no Spotify user login any more (see Shape), so there is no per-user Spotify
data reaching this app by any route at all. That is not a gap to close later; it is the
permanent condition.

So listening history comes from **the user's own Spotify data export** — and now actually
does. See **Listening history** below. Design any listening feature against
`listening_plays`, never against the Spotify API directly.

Every question also carries an **Other…** option that opens a free-text field. The one-tap rule
is about never *demanding* text, not about refusing it — plenty of real answers are on no list.

### Listening history

`listening_plays` (migration `..._20260909120000_listening_history.sql`) is the internal
store the note above was describing. One row per track per person, and the client module
is the block commented `LISTENING HISTORY` near the bottom of `index.html`.

- **Aggregated in the browser, never uploaded raw.** A real Extended export is 100k–500k
  play events. The finders only want counts and dates, so the events are folded to one row
  per track before anything is sent, and only the top `CAP` (4000) rows go up. Nobody's
  play-by-play leaves their machine.
- **`k` is the merge key** — normalised `artist|track`, mirroring `normTitle` in
  `api/_streams.js`. That is what makes re-importing an overlapping export merge instead of
  doubling every count. Non-latin titles normalise to empty under that regex, so they fall
  back to the plain lowercased string rather than collapsing into one row.
- **Two export shapes exist** and people have both in the same zip: Extended streaming
  history (`ts`, `ms_played`, `master_metadata_*`, `spotify_track_uri`) and the basic
  one-year `StreamingHistory*.json` (`endTime`, `artistName`, `trackName`, `msPlayed`). The
  parser reads both. Only the Extended one carries track ids, and a Lore answer is keyed by
  item id — so someone who imports only the basic download gets the ratings-based finders
  exactly as before rather than an error.
- **30 seconds is a play**, matching Spotify's own definition. Counting skips would make
  "what have you been rinsing" mean the opposite of what it says.
- **The panel is dormant until the migration is applied.** One head query decides whether
  the table is reachable; if it is not, nothing renders at all. A feature that appears and
  then errors when touched is worse than one that waits.
- Two new finders read it: `findRinsed` (played a lot, never rated, never asked about) and
  `findAbandoned` (played 20+ times, nothing for eight months). They are first in
  `buildQueue` because they are the strongest signal in the pool when there is any
  listening data, and they return nothing when there is none.
- RLS is own-rows-only for all four operations. This is the most personal table in the
  database and it is never read to build somebody else's public profile.

## App shell — manifest, service worker, offline

Added so the site can be wrapped without failing review for the obvious reasons.

- `manifest.webmanifest` — installable, standalone display, VINALL's own dark
  ground. Icons are generated, not hand-drawn: `assets/icons/` holds 192/512
  plus **maskable** variants at 66% scale (a maskable icon whose art fills the
  square gets its edges cropped by Android's circular mask), a 180px opaque
  `apple-touch-icon`, 1024px for the store listing, and 16/32/48/96 PNG favicons (no `.ico`; `scripts/make-browser-icons.mjs` downscales in linear light so the thin lines stay crisp).
- `sw.js` — **network-first for navigations, deliberately.** `index.html` is
  one 650KB file that changes on every push, so a cache-first shell would serve
  last week's build with nothing to indicate it. The cache is a fallback for
  having no signal, never a fast path. Static media under `assets/` and
  `dither-frames/` is cache-first with a background refresh. `/api/*` is never
  touched — a cached `app-token` is an expired one. Cross-origin is left alone.
  Only `res.ok` responses are stored: the first version cached a 404 and would
  then have served that as the offline fallback for the path.
  Escape hatch: `navigator.serviceWorker.controller.postMessage('vinall-sw-purge')`
  clears every cache and unregisters the worker.
- `offline.html` — precached, and what a cold load with no connection gets.
  Returns to the app by itself on the `online` event.
- **Safe areas** — `viewport-fit=cover` plus `env(safe-area-inset-*)` on
  `.wrap`, `header`, the drawers and the modals, wrapped in
  `@supports (padding: max(0px))` and written as `max(28px, env(...))` so a
  phone with no insets keeps the normal gutter rather than collapsing to zero.
- **Hardware back / edge swipe** — switching views pushes history, and back
  returns through them. A sheet opening pushes its own entry, watched by a
  `MutationObserver` on `.modal`/`.activity` rather than wired at each
  `open()` site, so back closes the top sheet instead of leaving the app. Without
  the push-on-open, back on a shallow history stack walks off the page before the
  `popstate` handler can run — which is exactly what the first version did.

`STORE-SUBMISSION.md` holds the prepared App Privacy, Data Safety and
age-rating answers, drafted listing copy, and the shortlist of things only Ben
can do.

## The native app — Capacitor, in `app/`

iOS and Android wrappers around the same `index.html` the website serves.
`app/` has its own `package.json` and its own `node_modules`; **the repo root
stays flat and must**, because Vercel auto-detects a root `package.json` and
starts trying to build a site that is already finished. `.vercelignore`
excludes `app/` from the deploy as well, so the native source never reaches
vinall.xyz.

```
cd app && npm install      # once
npm run ios                # sync + open Xcode
npm run android            # sync + open Android Studio
```

`npm run sync` copies the web app into `app/www` (an explicit file list, not a
glob — a glob ships `api/`, `supabase/` and this file inside the binary) and
then runs `cap sync`.

**The assets are bundled, not loaded from the live site.** A wrapper that only
points a webview at a URL is the textbook App Store 4.2 rejection, and it has
no offline behaviour at all.

### Which origin problem, and why there was only ever one answer

Bundled assets are served from the app's own origin — `capacitor://localhost`
on iOS, `https://localhost` on Android — so every relative `/api/...` is
cross-origin, and none of the nine routes set a single CORS header, because
until now the page and the routes shared an origin.

The tempting fix is to alias the origin to `vinall.xyz` and make the whole
question disappear. **It cannot work, on either platform, and both reasons are
in Capacitor's own source rather than being a matter of taste:**

- **iOS.** `server.iosScheme` can never be `https`: WKWebView refuses to
  register a URL scheme handler for a scheme it already owns, which is stated
  in the CLI's own type declarations. So the origin is a custom scheme
  whatever `hostname` says — `capacitor://vinall.xyz` is still cross-origin
  to `https://vinall.xyz`.
- **Android.** `hostname` is worse than useless there. `WebViewLocalServer`
  routes anything whose host matches the bridge host through `handleLocalRequest`,
  which looks the path up **inside the app bundle** and returns 404 when it is
  not there. Aliasing to vinall.xyz would therefore make the local server own
  `/api/*` and the routes would never be reached at all.

So: `api/_cors.js`, called first in all nine routes, plus `Native.api` in front
of all eleven `/api/` call sites in `index.html`. The header block is exact
origins and never `*`, because these routes carry a Supabase bearer token.

**`Vary: Origin` is set unconditionally, including when the origin is not on
the list**, and that is the part worth not deleting. `/api/preview` and
`/api/catalogue` are edge-cached for a **week**. Without Vary the CDN serves
one caller's copy, headers and all, to everybody — and a copy cached for a
browser has no `Access-Control-Allow-Origin` on it, so the app's fetch of it is
blocked. A week at a time, on the route that is the audio.

**Two consequences of `Vary` that were measured rather than guessed.** A browser
sends no `Origin` header on a same-origin GET, so the site and the app occupy
**two different cache entries** per album — Deezer is hit about twice per record
ever rather than once. That is the price and it is small. The other is a window:
entries cached **before** this deploy carry no `Vary` and no
`Access-Control-Allow-Origin`, so the CDN will hand one of them to the app and
the fetch is blocked. Confirmed live — the first probe of `/api/preview` after
the deploy came back a stale-while-revalidate serve with no CORS headers on it,
and the next one was correct. It heals itself one path and one region at a time
and is fully gone within the week those entries live, which is long before
anybody can install this. If it ever needs forcing, the button is Purge Cache in
the Vercel dashboard.

`CapacitorHttp` would also have sidestepped CORS, by patching `window.fetch` to
go through native networking. It was rejected rather than missed: it replaces
the fetch the Supabase client and every one of these call sites rides on, in an
app with 1.25MB of vanilla JS and no test suite, and it would behave
differently from the web build in ways nothing here would catch.

### `Native` — the one place that knows which of the two this is

A small module near the top of `index.html`, next to the crash reporter,
defined before anything reads it. Everything in it feature-detects and falls
back to exactly what the web did, because the same file is still the site.

| | |
|---|---|
| `Native.on` | are we in the app |
| `Native.api` | `https://www.vinall.xyz` natively, `''` on the web |
| `Native.site` | what a link handed to another person has to say |
| `Native.hand` | `Share` or `Copy` — the verb the buttons print |
| `Native.call/has/share` | the bridge |

**`Native.site` exists because three links were being built out of
`location.origin`** — the profile share link, the Groove join link and the
password-reset `redirectTo` — and in the app that origin is a scheme nobody
else's phone can open. A share link that cannot be opened is worse than no
share button.

**Plugins are called through `Capacitor.nativePromise` rather than
`registerPlugin`.** Capacitor injects `native-bridge.js` at document start,
which gives `nativePromise`, `PluginHeaders` and `isNativePlatform` — but
**not** `registerPlugin`, which lives in `@capacitor/core`'s JS runtime and
only exists once something has bundled it. This app has no build step and is
not growing one for this. `nativePromise` is what `registerPlugin`'s proxy
calls underneath anyway. The npm plugin packages still have to be installed:
they carry the native code that `cap sync` installs.

### Haptics — the largest felt change in the port, and a few lines

`buzz()` has been global and called from thirty-odd sites since the feedback
primitives shipped, and **on iPhone every one of them did nothing**, because
iOS Safari has no vibration API. They go to the Taptic engine now.

The mapping is by **meaning, not duration**: iOS owns its own vocabulary and a
success there is a double thump whatever milliseconds the web pattern happened
to use. `tap` → light impact, `good` → SUCCESS, `bad` → ERROR, `big` → three
staggered impacts, because `big` is the word this app reserves for a win and a
single knock is what `tap` already gets.

### `handOff` — the share sheet, and one .catch instead of five

The three games build a spoiler-free result row and the profile and Groove
build a link; all five put it on the clipboard. In the app they open the system
sheet, which is what somebody holding a phone is reaching for and what a
spoiler-free row was built for — it can go into the thread it is about without
a paste.

Two things it keeps in one place that were previously five chances to get
wrong:

- **`writeText` refuses by REJECTING, not throwing**, so a `try/catch` around
  it catches nothing and the button cheerfully says Copied over an empty
  clipboard. Four of the five sites shipped exactly that way.
- **The share plugin also rejects when somebody backs out of the sheet**, which
  is the only way to tell a share from a change of mind. `Native.share`
  resolves `false` there and the label goes back to idle rather than claiming
  Shared — the same small lie pointing the other way.

**The buttons say `Share` in the app and `Copy` on the web**, from
`Native.hand`. A button labelled Copy that opens a share sheet names one action
and performs another, which this file already calls the worst shape a control
can have.

### The service worker is off in the app, from both ends

`sw.js` is left out of the bundle **and** registration is guarded on
`!Native.on`. Both halves are needed: on Android the app's origin is
`https://localhost`, which passes the existing `https:`-or-`localhost` test and
would have registered one. Inside the binary the assets are already local, so a
cache of them buys nothing and the only thing a worker could still do is serve
a stale shell — the exact failure `sw.js` is written to avoid.

### Lock-screen controls needed two things the webview does not get for free

`navigator.mediaSession` and `MediaMetadata` both exist in a WKWebView, which was the
open question and is answered: the player's existing metadata code needed no native
route. But a webview's audio session is **ambient** by default, which means the ringer
switch silences it and it stops dead the instant the screen locks — the one moment
lock-screen controls are for. Two lines fix it and both are needed:

- `AVAudioSession.setCategory(.playback)` in `AppDelegate`. Deliberately **not**
  `setActive(true)`: activating at launch would interrupt whatever the person is already
  listening to just because they opened the app, and the system activates it by itself
  when something starts.
- `UIBackgroundModes: [audio]` in `Info.plist`. The category alone does not survive
  backgrounding. Apple rejects apps that declare this and do not use it; VINALL plays
  audio, so it is honest, and `STORE-SUBMISSION.md` says so in the review notes.

Verified on the simulator rather than assumed. Playing Nikes off Blonde put a real entry
in the system's Now Playing centre — `kMRMediaRemoteNowPlayingInfoTitle = Nikes`,
`Artist = Frank Ocean`, `Album = Blonde`, artwork, duration 29.99 — and
`MRMediaRemoteSetCanBeNowPlayingApplication` flipped to YES. If this ever needs checking
again, that is where to look: `xcrun simctl spawn booted log show --last 90s` filtered on
`kMRMediaRemoteNowPlayingInfo`.

**Android gets foreground playback only.** Keeping audio alive there needs a foreground
service and a notification, which is a real piece of native work rather than a flag. For
thirty-second previews that is an acceptable place to stop; it is written down so it is a
decision and not a surprise.

### Safe areas, and a rule that had been losing for months

The header sat under the clock and the dynamic island the first time the app ran, and the
cause was not the app. The `@supports` block carrying every inset lived near the top of the
stylesheet next to `.wrap`, which reads better and is wrong: **`header` is declared 200 lines
further down with a padding SHORTHAND**, and a shorthand at equal specificity later in the
file resets the longhand above it. `.splash-content { padding: 24px; }` did the same to the
bottom inset.

**Nothing showed on the website**, because mobile Safari reports a top inset of zero while its
own chrome is on screen. So the bug needed the app — or anybody adding the site to their home
screen — to become visible at all.

That block is now the **last thing in the stylesheet** and should stay there. Third time this
app has shipped a rule outranked by one further down the file, after the `.song-row .idx` oval
and the checkbox before it. If a rule is meant to win, put it where it can.

### Icons and splash

`npm run assets` (`scripts/make-assets.mjs`) builds the sources from
`assets/icons/icon-1024.png`, which the web app already ships, and `npx @capacitor/assets
generate` fans them out. Nothing is hand-drawn. Two details that are not cosmetic: **iOS
refuses an app icon with an alpha channel**, so it is flattened onto `#0a0908`; and the
**Android adaptive foreground is the maskable icon**, already drawn at 66%, so the circular
mask does not crop the record.

### The plugins, and the one that was removed

`@capacitor/haptics`, `@capacitor/share`, `@capacitor/status-bar`, `@capacitor/keyboard`,
`@capacitor/app`. `@capacitor/browser` was installed and then taken out unused: an external
`target="_blank"` already hands off to the system browser, and an unused plugin is a line in a
privacy label and an answer to give App Review for nothing.

**`@capacitor/app` is not wired to the back button and must not be.** Capacitor's Android
default — go back in the webview's history, finish the activity when there is none — is
already what `index.html`'s history pushes and its `MutationObserver` on `.modal`/`.activity`
expect. Registering a `backButton` listener would take that over and break it.

### Do not change the scheme or hostname later

`localStorage` is keyed to the origin, and the entire working crate lives in
`localStorage`. Changing `iosScheme`, `androidScheme` or `hostname` after
anybody has the app moves the origin and takes every rating, every diary entry
and every local best with it. It syncs from `app_state`, so it would be
recoverable for a signed-in account and gone for everybody else.

### What is deliberately not in it

- **No push notifications.** No infrastructure for them, and they drag in a
  permission prompt, a token store and a privacy-label change.
- No deep links, so a password-reset mail opens the website rather than the
  app. `Native.site` points `redirectTo` at vinall.xyz on purpose: the
  capacitor scheme is not on Supabase's redirect allow-list and would silently
  fall back to Site URL anyway.

## The design system, and the mobile-first turn

### The service worker serves the shell, and says when it is stale

It was network-first for navigations, and its own comment explained why: a cache-first shell
would serve last week's build with nothing to indicate it. **That was right about cache-first
and wrong about this**, and the cost had never been measured. index.html is 375KB brotli, the
server sends `max-age=0, must-revalidate`, and a cold fetch measured **2.4 seconds** — paid on
every single load before anything appeared.

Stale-while-revalidate keeps the property that mattered. You are never more than **one load**
behind rather than a week, and when you are, the app says so: the background copy is compared
with what was actually served and every open page gets a *new version ready, tap to refresh*
button. The objection was a stale build nobody can detect; this answers it rather than
accepting it.

Measured on the live site, second load:

| | before | after |
|---|---|---|
| download | 237ms | **39ms** |
| DOM interactive | 865ms | **250ms** |
| load | 2,429ms | **340ms** |

**This changes how to verify a deploy.** A push is now one load behind on any browser that has
already been to the site — reload twice, or watch for the update button. `?anything=1` is its
own cache entry, which is the quickest way to force a cold one. None of it applies to the
native app, where the assets are already in the binary and the worker is switched off.

**Where the weight actually is**, since the obvious guesses are wrong: the stylesheet is
**286KB, 22% of the file**. The three static game tables everybody assumes are the problem
(`ALBUM_ROWS`, `SONG_ROWS`, `EW_ROWS`) are 65KB between them — **5%**. Splitting those out
would buy almost nothing; the CSS is where a real cut would come from.

Added when VINALL was wrapped as an app and it became obvious that it was a desktop layout
being poured into a phone. The numbers, measured on a 375x812 viewport rather than eyeballed:

| | before | after |
|---|---|---|
| content begins at | **362px of 812** — 45% chrome | 186 |
| nav | 651px of tabs in a 317px window, **334px hidden**, no affordance | nothing hidden |
| tap targets | 37px (Apple's floor is 44) | 53 |
| album grid | **one column**, 281px | two, 166px |
| Minigames | one column, 2,888px of scroll | two |
| page gutter | 28px = **15% of the width** | 16 |

### The scales, and why there were none

Every spacing, size and duration in this file had been chosen on the spot — 9px here, 11
there, 14, 16, 20, 22, 26 — so a reader could not tell a deliberate gap from a typed one,
and neither could the next person adding a rule. `:root` now carries **seven spaces
(`--s1`..`--s7`), six type sizes, three durations and three shadows**, plus `--gutter` and
`--nav-h`.

They are small on purpose. A scale you can hold in your head is a scale people use; reach
for a raw pixel only when the thing genuinely is not on the grid, like a 1px rule or a
measured dash length.

**Type is mobile first and clamps UP.** `--t-h1` is `clamp(21px, 5.2vw, 30px)`, so a phone
gets the lower bound and a desktop grows into the upper one. The old sizes were picked on a
desktop and then let loose on a phone, which is how a 32px page title ended up on a 375px
screen.

### The nav bar holds places; sheets hold status

A floating bar at the bottom under 700px, and the same inline strip it always was above it —
a bar hovering over a 1400px desktop would be silly. Mobile is the primary layout and the
desktop is what it grows into.

**Six destinations now**, on one rule: **the bar holds places.** Home, Crate, For You,
Games, Records and Shop are places you go. Achievements, notifications and recent
activity are things that *happened*, so they went to the account menu and the top bar.
That rule is what to apply when somebody wants a seventh item.

`#modes` keeps its `button[data-mode]` structure exactly, because `setMode` finds its buttons
that way and `positionNavIndicator` measures them. The one JS change is that the indicator
reads the nav's padding instead of a hardcoded `5` — that 5 *was* the padding, typed a second
time with nothing keeping the two in step, and the bar's padding changed.

#### Two labels are the short name, and that is a measurement not a taste

Measured at 375px with six items: every button is **55.2px**, which leaves about **45 for
the text**, and "Minigames" needs 56 and "Collection" 54. Both ellipsised to `Minigam…`.
Trimming the padding and the size recovers four or five pixels, which is not ten — at six
items the bar simply cannot carry a nine-letter word. So the chip says **Games** and
**Records** while the page headings are still Minigames and The Collection. Reversing it is
two words in the markup and a fifth destination.

#### Every destination owns a hue, and the map is POSITIONAL

It used to read `color: var(--section)`, which is the colour of the page you are already on
— so the bar had one colour at a time and it was the one you did not need telling. Worse,
**Minigames and Collection were both lime**, so the single thing the bar could have said was
ambiguous between two of its five items.

Each button now carries its own `--nav-c`, assigned by `nth-child` the way the stats strip
and the minigame grid already do it. `positionNavIndicator` reads that off the active button
rather than keeping a second copy of the map in JS.

**Identity SLOTS, never `--accent-2` or `--gold-dim`.** Superseded in part (2026-10-14):
the five slots are now themed into each skin's own family (see **Themes: the identity hues
follow the skin**), but each destination still owns a slot, so the bar stays five distinct
colours under every theme.

**`nth-child` is positional, so `body[data-section]` has to be kept in step BY HAND.**
Inserting For You at position three shifted every hue after it by one: the bar stayed unique
and correct, and the page temperature silently stopped agreeing with the button that got you
there. The rule in the CSS names the destination beside each line for exactly that reason.
Verified by walking the bar and comparing `--nav-c` against `--section` on each.

**The Crate's three sub-tabs all take the Crate's cyan.** Albums was violet and Songs pink,
which was a nice touch while nothing else wore those colours — but Games is violet and
Records is pink now, so opening Albums painted the page the colour of a destination you are
not in while the button you pressed stayed cyan. Under one nav button, one colour.

**The player bar moved above the nav and took its shape** — same width, same radius, same
float. Two things at the bottom of one screen should look like they belong to each other, and
you should be able to move around the app while something is playing.

### Interactions were mouse-shaped

The album card's entire affordance set was hover: a cursor-tracking spotlight, a 6px lift and
an art zoom. On a phone all three are dead — and worse, **iOS keeps `:hover` applied to the
last thing you tapped**, so a card stayed lit after you had left it. Under `(hover: none)`
they are all off and a press scale takes over. Do not add a hover-only affordance without an
`(hover: none)` answer beside it.

`buzz('tap')` fires on a nav change, which is the most repeated gesture in the app and was
the only one with no feedback at all.

### Views animate, and the transform lands on `none`

Switching tabs was a hard cut, which is most of what made this read as a website.
`.view.enter` runs 220ms and eight pixels. The keyframe ends at `transform: none` rather than
a value on purpose: a finished transform would create a containing block and quietly break
anything `position: fixed` inside a view.

The class is removed and `void offsetWidth` forces a reflow before it is re-added — same
idiom as the Cover Fire timer bar, and for the same reason.

### Modals are sheets on a phone

Anchored to the bottom, full width, rounded at the top, with a grab handle drawn by
`.modal-panel::before` rather than added to a dozen panels' markup. No handler changed; the
backdrop keeps its tap-to-close.

### Three traps worth not falling into again

- **`.stats` has `gap: 1px` and that is not a gap.** It is the hairline between tiles, drawn
  by the grid's own background showing through. Changing it to a real gap removes every
  divider on the Home stats strip.
- **Inline `style="margin-top:32px"` on all twelve views could not be overridden by a media
  query**, which is why a phone got desktop gaps. They are `class="view"` now. `setMode` only
  ever writes `display`, so the attribute was safe to replace.
- **Source order decides.** The safe-area block is deliberately last (see its own note), so
  anything it sets — including the page gutter — outranks the rule that looks like it owns
  that property. It reads `var(--gutter)` rather than a second literal for exactly that
  reason.

### Empty states are the first thing a new account sees

They were 128px of padding around a grey glyph — the least designed screens in the app, and
the only ones somebody with no ratings can see. The mark now takes `var(--section)` and sits
in a ring, so an empty Crate is cyan and an empty Collection is lime: the same language the
nav pill and the heading rule already speak. **A grey glyph on grey says "nothing here". A
coloured one says "not yet."**

### The album page leads with the record

It was a desktop hero that wrapped, and four controls of four different shapes sat on one
row — a filled pill, an outlined pill, a link-button and a 36px number. The sleeve is 62% of
the width now (full-bleed was tried and filled the entire screen, so you scrolled past the
record to find out what you thought of it), then one line of who and what with **the score
beside it at hero size**, then one obvious action with the two quiet ones under it.

`'Your score: 94/100'` became `'<i>Your score: </i>94<span>/100</span>'` purely so a phone can
drop the label. Beside the title at that size the number is the sentence.

### Three across, and two that lead

The grid is **three columns on a phone**, which is the whole thing on one screen
with no scrolling — what makes it read as a games console rather than a list. At
375px that is ~105px a tile, which the description cannot survive, so it is
hidden below 700px: a two-line sentence in a 105px box is four lines of three
words and nobody reads it twice. The lock pill drops to "Rate 25 more" for the
same reason; four words wrapped to three lines and dragged the whole grid row
down with it.

**Recall and Bid Wars lead, and they are marked rather than merely moved.** A
grid where every tile is the same shape has no way to say "start here", and
position alone does not carry it — the eye reads a grid as a set, not as a
ranking. `.gc-lead` gives them a lit border and one slow sweep in the card's
**own** hue, so they are the same eleven cards with two turned up rather than
two cards from a different design. A locked lead card stops sweeping, because it
must not advertise itself as the place to start.

**The hues are POSITIONAL** (`.games-grid > .game-card:nth-child()`), so
reordering that list reassigns every colour after the cards that moved. That is
fine — the hues exist to make the grid read as a set of different things, not to
identify any particular game — but it is the same trap the nav bar has, and worth
knowing before assuming a card "changed colour" is a bug.

### The minigame grid, and locked cards that still look worth having

Ten cards that were the same card ten times — one surface, one border, one small grey glyph,
the same gold "Play" on each. Three of them carried an **inline** gradient so they at least
looked different, which made the point: colour was what was missing, and it was being applied
by hand to the favourites.

Every card owns a hue now, assigned by `nth-child` the way the stats strip already does it, so
the grid reads as a set of different things. The icon sits in a tinted well at a size you can
see across the room, which is most of what makes a tile look worth pressing, and the
description clamps to two lines because a full sentence on a 166px tile is a paragraph.

**The corner glow used to be hover-only**, which on a phone means it never existed — the
card's one piece of life was invisible to everybody holding one. It is on at rest now.

Two things about the locked state, which on a fresh account is **eight of the ten cards**:

- `saturate(.25)` was fine when every card was the same grey. With a hue each it grinds the
  whole grid back to brown — the exact thing the colour was added to fix. It is `.5` now. A
  locked card should still look like something you want, just out of reach.
- **The lock pill took the "Play →" line's place instead of floating over the bottom.** It was
  absolutely positioned, so it landed on the description once that clamped to two lines — and
  reserving room for it put the same dead space into every *unlocked* card, because grid rows
  stretch to match. In flow, a card says either "Play" or "Rate 3 more albums" on one line,
  and they are the same height because they are the same thing.

### The profile page had no mobile rules at all

A 96px avatar beside a 30px name on a 343px row, and eight section titles with 30px of air
above each. It is also the longest page in the app — header, Depth, top three, lists,
statistics, every rated album and every Lore answer — so the air between sections *is* the
scrolling. Smaller identity block, tighter rhythm, nothing removed.

`.prof-head > div { min-width: 0 !important }` is the one honest `!important` in this pass:
that column is inline-styled `min-width:200px` from the JS that builds it, and an inline style
cannot be beaten any other way.

### Three more source-order traps, all the same shape

Every one of these was a rule further down the file quietly beating a newer one:

- `@media (max-width: 640px)` held `.detail-cover { width: 140px }` a thousand lines below the
  new album-page block, so a full-width sleeve came out 140px.
- The earlier sweep that turned twelve inline `margin-top:32px` into `class="view"` matched
  `id="view-[a-z]+"` and **missed `view-album-detail`**, whose id has a hyphen in it.
- `#view-album-detail.tinted` bled to the page edge with `margin: 0 -28px`, which was right
  only while the gutter happened to be 28. At 16 the tint overhangs the viewport and the page
  scrolls sideways. It is `calc(var(--gutter) * -1)` now — the same token twice rather than
  the same number twice.

### What was deliberately left alone

The colour system, the token discipline, the shared easing curve and the typefaces.
Instrument Sans has real character and Plex Mono is right for an app about numbers — the
problem was a 32px heading on a 375px screen, not the face it was set in.

### Found, not fixed

`removeAlbum()` takes **no confirmation** — the bin on a crate card deletes a rating on one
tap. That is pre-existing and a design pass is the wrong place to change behaviour, but it is
why the button was tucked into the card body's corner rather than onto the artwork, where a
thumb lands when somebody means to open the record.

## Colour

The app used to have two accents — `--gold` and `--accent-2` — on near-black grey, so every
surface looked like every other surface. **That is what "dull" was: not a lack of saturation
but a lack of difference.**

- **Five identity slots**: `--c-cyan`, `--c-violet`, `--c-pink`, `--c-lime`, `--c-blue` (plus
  `-dim` variants). **Themed since 2026-10-14** — they read `--hue-1..5`, which each theme
  sets in its own family; Classic keeps the original neons. `--red`/`--yellow`/`--green` stay
  fixed. See **Themes: the identity hues follow the skin**.
- Use them for **identity and for telling one number from another, never decoratively.** A
  palette applied at random is noise with more steps.
- **`--section`** is the current tab's hue. `setMode` writes `body[data-section]`, the CSS
  maps that to a hue, and the page background and every `.section-head` read from it — so the
  whole page changes temperature between tabs rather than just an accent.
- The **body background** is four radial washes in different hues and corners, all under 6%.
  It should be felt, not seen: anything stronger fights the album artwork, which is the real
  colour in this app.
- The **stats row** on Home is: albums ranked, songs ranked, net worth, level, streak, Discs.
  The two average-rating tiles were removed — an average of your own scores barely moves once
  there are fifty of them, so they were the only numbers on the strip that never changed, and
  a stat that never changes is furniture. **Net worth comes from `CollectionWorth`**, a cache
  in the Collection module, never an RPC in `renderStats()`: that function runs on every
  rating, every award and every view change. `get()` returns null until the single fetch lands
  and then re-renders, and will not retry in a loop if it fails. Both buy paths and the sell
  path return the new total in their own response, so the tile updates without a second trip.
- The **profile's Statistics block** (`done-grid`, was "What you've done") follows one rule:
  **every tile is a number that only goes up, or a personal best.** That is why Level and
  Discs-to-spend are not in it — a balance falls every time you buy something, so it measures
  what you have left rather than what you have done, and Level was a rendering of lifetime
  Discs sitting beside lifetime Discs. Same reasoning removed `avg` and `level` from the
  profile header.
  - **No subtext.** Every tile carried a line explaining it — "earned, all time",
    "discographies finished" — and a label under a label is the caption explaining
    the caption. `sub` survives on exactly the two tiles where it is not a
    description but DATA with nowhere else to go: which record the best Earworm
    was on, and how many rounds the favourite minigame has had.
  - **A figure that got somewhere glows.** `dt-hot`, on a four-second breathe of
    `text-shadow` and opacity only — nothing that touches layout, because a stat
    tile changing size on a loop would make the whole grid twitch. Thresholds are
    against a real account rather than a percentile (a seven-day streak is the
    full login cycle, level 50 is a quarter of the 200 ceiling): **a glow nobody
    ever sees is decoration in the source, and one that is always on is
    wallpaper.** It uses `--gold`, which is themed, so it is never a fixed pink on
    somebody's green skin.
  - **Lifetime Discs is `profiles.lifetime_xp`.** The pin trigger adds every *rise* in the
    balance to it and never subtracts, so it is already the running total of everything ever
    earned and spending cannot touch it. There is no separate lifetime column and there does
    not need to be.
  - Net worth comes from `collection_net_worth(prof.id)` — takes a user id, reads a publicly
    readable table, so it works on anybody's profile. The lore, Completionist and game-log
    tiles are local-only and therefore owner-only, because RLS keeps other people's out of
    reach, as it should.
  - **Favourite minigame and best Earworm come from `crate_gamelog_v1`**, a local store in
    `SYNC_KEYS` so it rides the same `app_state` mirror as ratings. It is not a server table
    because **nothing pays out from it** — it records what you reached for, and a client that
    lies about that gains nothing. The moment anything grants Discs off these numbers it has
    to move server-side like every other counter in the economy.
    - `notePlay(key)` fires at the **end** of a round, never when a modal opens: a setup screen
      you backed out of is not a game you played. Higher or Lower counts outside its payout
      gate, because a run that died at two was still a run played and "favourite" should mean
      what you reach for, not what you were good at.
    - `mergeGameLog` merges **per field, not newest-wins**, because the two halves want
      opposite comparisons — a bigger play count wins, a *smaller* Earworm row count wins.
      Taking the whole blob from whichever device wrote last would silently drop a best.
- The **stats row** and the **minigames grid** assign hues by `nth-child`, not per-element
  classes, so both keep working whatever they contain that day. Wallet and level tiles stay
  gold because those carry meaning and are not part of a rotation.

## Feedback primitives

`burst(el, opts)`, `ripple(el, ev)` and `buzz(kind)` are global, defined next to
`celebrate()`, and used by Today and every game — so a correct guess in Earworm feels like one
in Daily Drop feels like answering a question. Before them each surface invented its own
feedback or had none, and the ones with none were the ones nobody played twice.

All three **no-op entirely under `prefers-reduced-motion`**, by doing nothing rather than
doing something smaller. `buzz` is silent on iOS Safari, which has no vibration API, so
nothing may depend on it firing.

The lesson worth keeping: the wins already had eighty pieces of confetti. **What was missing
was the five guesses before them**, which were completely silent — and those are what a
session actually consists of. Put feedback on the frequent small moments before the rare big
one.

## Achievements say what you achieved

`celebrate()`'s eyebrow was hardcoded to "Achievement Unlocked" over everything
the overlay has ever shown — a tournament, a streak, a Bid War, a solved
Earworm. **"Achievement Unlocked / Earworm solved" says the same nothing twice**,
and solving it in one and solving it in five were called the same thing. Every
caller names the actual result now — *Earworm in 3*, *Daily Drop in 4*, *Cover
Fire — won*, *Bid War — won*, *Higher or Lower — new best* — with the record or
the number as the title. `opts.accent` tints the eyebrow and leads the confetti,
so the category is recognisable before the words are read.

**Two categories, two weights.** An album milestone keeps the full screen; 500
records is a year's work. A **discography does not**: there is one per artist in
a crate, which is dozens on a mature account, and a full-screen trophy for each
is the app congratulating itself. It stamps a ring and a tick onto its own card
— the Shop's purchase language, a line being *drawn* rather than particles
thrown, in green rather than gold so the two are not confused. The discs still
fly from the button. Completionist cards are violet and quieter throughout.

**AVAILABLE IS NOT CLAIMED**, which is the rule that was actually broken:

- Completing a discography threw the full-screen trophy the moment it completed,
  over a reward nobody had asked for and while somebody was mid-rating — and
  then the claim threw it again. It logs an activity line and waits.
- Passing a minigame gate threw it too. **Nothing is claimed and nothing is paid
  when a door opens.** The card lights up where the card is and the grid stays
  usable. With the seen-map fix (trap 9) that stops being nine of them on every
  load.

## Analytics and safety

`analytics_events` records event names with small prop bags — `question_shown`,
`question_answered`, `question_skipped`, `question_other`, `note_added`, `today_opened`,
`rating_saved`. Written through `window.track(name, props)`, fire-and-forget so a failed
insert never interrupts anything. Users may only read their own rows;
`analytics_summary(days)` is admin-gated and returns the funnel, including `answered_2_plus`
against `answerers` — whether anyone answers a **second** question is the number that says
whether this product works.

`reports` and `blocks` exist because App Store guideline 1.2 requires a filter, a report
path, a block and a contact before it will accept user-generated content. `hasSlur` was the
filter; the rest are new. Blocks are one-directional and silent — the blocked person is never
told.

Blocks are now applied everywhere a blocked person could otherwise reach you: the People list,
the crate feed, **album comments** (filtered by `feed_comments.user_id`), **notifications**
(by `notifications.actor_id`), **follower and following lists**, **username search** (a
blocked user returns "no user called…" rather than a Follow button) and **groove member
lists**. Filtering is client-side, which is right for a mute-style block — the rows are still
readable by policy, they are simply never shown.

**The ordering is the whole thing, and it is easy to get wrong.** `isBlocked()` reads a cache
that `loadBlocks()` fills, and it returns `false` when that cache is empty — so a filter that
runs before the load is not a weak filter, it is no filter, and it fails silently. Two call
sites shipped that way (album comments and groove member lists) and looked correct in the
diff. Every site that calls `isBlocked` now awaits `loadBlocks()` first; on the album page it
rides along in the same `Promise.all` as the ratings and comments.

`loadBlocks()` also used to cache an empty map for a logged-out visitor, which meant logging
in mid-session left the cache looking populated and quietly disabled every filter until a
reload. It now returns without caching when nobody is signed in.

Account deletion is `/api/delete-account`: `delete_my_data()` clears this project's rows as
the user, the route deletes the avatar folder from the `avatars` storage bucket with the
service role, then the Admin API removes the `auth.users` row. Apple has required in-app
deletion since June 2022.

The table/column list in `delete_my_data()` is walked dynamically, so naming a table this
project does not have is skipped rather than raising — but **the list itself is hand-written,
so a new table is not covered until somebody adds it**. Two were missing: `app_state`, the
cloud mirror of localStorage holding every rating and diary entry, and `listening_plays`.
Both are in the list now. `bid_wars` and `bid_war_bids` need no entry because their FKs to
`auth.users` cascade. `client_errors` deliberately holds no user id. The avatar *file* could
never be reached from SQL at all, which is why that half lives in the route.

**Adding a table that holds user rows means adding it to that array in the same migration.**

### Checking a Bid War valuation

`/api/album-streams?q=<search>` or `?album=<spotify id>` returns exactly what a war would
value an album at, plus the match ratio; add `&debug=1` for the per-track breakdown and the
list of tracks that did not match. It imports the same `_streams.js` the war route does, so
the two cannot drift.

Reach for it first whenever a total looks wrong. The first time these numbers were wrong the
algorithm turned out to be fine — the fault was stored data — and there was no way to tell
the two apart without this.

There is now a **kworb health** button on the admin panel that probes four albums with known
match rates and shows the ratio, the matched count and `kworbRows` for each. It exists
because the scrape is the most brittle thing in the app and nothing surfaced a failure: if
kworb changes its table markup, every album falls below `MIN_MATCH`, wars quietly stop being
creatable, and the first sign of it would be a war valuing a record at zero. `kworbRows` is
the signal that separates "kworb dropped some deep cuts" from "the scrape is dead" — a live
artist table has hundreds of rows, a broken one has none, and that holds even when the
search picks a different edition of the album. It runs on the button rather than on render
because each probe costs a Spotify call and a kworb fetch.

**A war's values are frozen at creation.** That is deliberate, so neither player can watch
them move mid-war, but it also means a war created under a broken or superseded valuation
carries those numbers for good. If the valuation method changes again, purge `album_plays`
and clear pending wars in the same migration, as `..._220000_purge_stale_values.sql` does.

## Admin stats, crash reports, legal

`renderAdminStats()` draws a panel on your own profile, and only if `profiles.is_admin` is
true — it renders nothing at all for everybody else. It calls `analytics_summary(14)`,
`analytics_questions(30)` and `recent_errors(8)`. The headline tile is deliberately
**"came back for a 2nd answer"**; the questions table is sorted worst-first, because a
question with a low answer rate is a question to rewrite rather than evidence the idea fails.

`#admin-stats` and `#listening-import` both live inside `view-profile`, which is *also* how
you look at somebody else's profile. Both now bail when `?u=` names anybody but you —
without that the admin panel followed you around and drew your own numbers under a
stranger's name. Any new section added to that view needs the same guard.

Crash reporting is the first script in the body so it catches failures in everything below.
No third-party script and no signup: errors go to `client_errors`, which anyone may insert
into (logged-out crashes are exactly the ones nobody would otherwise report) and only an
admin may read back, via `recent_errors()`. Capped at 8 per session and deduped by
message+line so one error in a loop cannot flood the table.

`privacy.html` and `terms.html` are plain static pages, linked from the footer. The contact
address is **`vinall.support@gmail.com`** — the real support address, used for data-rights
requests, App Review and `VAPID_SUBJECT`. `privacy.html` also covers imported listening history: what is
stored, that the aggregation happens on the device, and that it is private to the account.

### Spotify attribution — the mark, and a link to the record

Spotify's Developer Policy requires attribution wherever their content appears, and every
piece of artwork in this app is theirs. Apple will not raise it; Spotify can.

For a long time that was met with a **sentence** in the footer — "Artwork and catalogue data
from Spotify." — which is not what either document asks for. Two separate requirements were
being missed:

- Design Guidelines: *"you must always attribute content from Spotify with the logo."* The
  **logo**, not prose. There was no mark anywhere in the app.
- Developer Policy II.4.2: metadata and cover art must be *"accompanied by a link back to the
  applicable album, content or playlist on the Spotify Service."* Album pages linked nowhere.

So the mark now appears in the footer, in Settings and on the player bar (which shows Spotify
cover art while it plays), and every album page carries a **Play on Spotify** button pointing
at *that album* rather than at the service root — the policy asks for a link to the content,
not to Spotify in general. "Play on Spotify" is one of the three strings the guidelines permit
for that button; it is not a phrasing of ours to improve on.

**One definition of the mark**, in the `SpotifyMark` module, injected into every
`data-spotify-mark` placeholder. Not three copies in three places — the Shop swatch and the
real theme were separately invented once and drifted for months, and a brand mark is the worst
thing in the app to let drift, because the guidelines forbid altering it at all. `#1ED760` and
the viewBox are theirs: do not recolour it, squash it, redraw it, or lay it over album artwork.

### The games hold no Spotify content, and that was the point of moving the artwork

The policy says **"Do not create a game, including trivia quizzes"**, and the compliance notes
name *"a 'name that tune' quiz"* as the example — which is Earworm exactly, with Daily Drop and
Cover Fire as trivia quizzes beside it.

The way out was that the games run on **baked static tables**, and the only thing in them
Spotify owned was the artwork. Title, artist, year, genre, track count and runtime are plain
fact. So all **323** Spotify cover URLs in `EW_ROWS`, `ALBUM_ROWS` and `SONG_ROWS` were
re-pointed at Deezer. There is no `i.scdn.co` left anywhere in the file, and not one rule of
play changed.

Worth keeping from how it was done, because the same pass will be wanted again if the pool is
ever refreshed:

- **373 artwork cells, 236 unique covers.** Thriller appears in all three tables. Resolve each
  cover once and replace globally — which is also what preserves the property this file already
  calls out, that Earworm and the Drop label a record identically.
- **Diacritics were the whole failure mode.** The first pass got 231/236 and every single miss
  was the same bug: Deezer writes Beyoncé with an acute and JAY-Z as *JAŸ-Z*, and stripping
  non-alphanumerics **without folding diacritics first** turns those into `beyonc` and `jaz`,
  which match nothing. Normalise NFD and drop the combining marks before stripping. Dropping
  parentheticals (`(Remastered 2009)`, `(Explicit Version)`) fixed the rest.
- **Live albums, karaoke records and tributes are refused by name.** They carry the right title
  and the wrong sleeve, which is worse than no sleeve — the same reason `collectionName` guards
  the preview lookup.
- **Deezer does not carry everything.** *808s & Heartbreak* is simply absent, so Heartless comes
  from Apple, where 47 of these covers already came from. Expect one or two of these.
- **Every URL was fetched and checked for an image response before the file was touched**, and
  the apply step rebuilds the file region by region and **refuses** if any `i.scdn.co` sits
  outside the three tables — those would be runtime artwork from the live API and must not be
  rewritten by a data pass.

### `Covers` — a non-Spotify sleeve for the two surfaces that cannot keep one

The static game pools were the bulk of it; two surfaces read artwork **live** and needed the
same treatment:

- **Certification finishes.** Holographic and Prism are animated washes laid *on top of* the
  sleeve, and the guidelines say "Artwork must be kept in its original form. Don't animate or
  distort it in any way. This includes applying overlays."
- **Higher or Lower and Cover Fire's solo rounds**, which draw live from `crate_albums_v1` and
  were therefore still showing Spotify art inside a game.

`Covers` resolves a Deezer sleeve for those two and **nothing else changes anywhere**. Album
pages, search, the Crate and profiles keep Spotify artwork and should: a rating site showing
records, crediting Spotify with the logo and linking back to each release is what the API is
*for*. That use is intended, not tolerated.

- **Keyed by artist + album name, not by Spotify id**, because the callers do not agree on ids:
  the crate keys by Spotify album id, the Collection and Masters come back from the `collection`
  table, and a Crate feed row has neither. A name is the one thing all of them carry.
- **It rides `/api/preview`**, which already resolved the album on Deezer for the player's clips
  and now returns `cover` alongside them. One lookup serves both, and the week-long edge cache
  makes the second caller free.
- **A miss is cached too.** Deezer has no *808s & Heartbreak*; without that, every render of a
  shelf holding it would spend another request rediscovering the same absence.
- **The swap lives inside `Cert.art()`**, because that is the single renderer every plated
  surface goes through — the property this file already relies on for a finish bought in one
  place appearing in the others. A caller that does not pass `artist`/`album` renders exactly as
  before, so an un-updated one degrades rather than breaking.
- **Spotify's URL stays the fallback while a lookup is in flight, deliberately.** The
  alternative is a blank square, and on Cover Fire the sleeve *is* the question — a placeholder
  would break the game to win a second of purity. Game pools are warmed when they are built, so
  that window is first-visit only.

`STORE-SUBMISSION.md` holds the paste-ready **App Review notes**, and the decisions on the two
outside dependencies: the Spotify Development Mode cap does not apply (it limits authenticated
users, and there are none), and kworb is kept deliberately with the 14-day `album_plays` cache,
the admin health button and frozen war values as the things that make an outage survivable.

The privacy policy was extended to cover what review actually asks for and what the
code actually does: blocks and reports (data about two people, previously undisclosed),
the working copy held in browser storage, retention per data type, the UK/EU legal bases
(contract for the account and ratings, legitimate interests for analytics, crash reports
and moderation records), where the data is held (Supabase eu-west-1, Vercel global), and
the right to complain to the ICO.

### A profile showed twelve albums out of forty

Three faults compounding, fixed together. Worth reading whole, because only one of
them was visible and the other two were the ones that lose data.

**1. `.slice(0, 12)` on the profile album grid.** A hard cap with no button to lift it and
nothing on screen admitting it existed, so somebody who had rated forty albums read as having
rated twelve. Gone — every album renders, highest first. That is also the consistent choice:
the owner's own Crate has no paging, so a capped profile was the odd one out rather than the
careful one.

**2. `fetchUserRatings` had no pagination.** PostgREST caps a response at **1000 rows** by
default and reports nothing — a 200 and a short array. Albums and songs share the `ratings`
table, so a crate with a few hundred rated tracks sails past that and the songs simply stop
arriving. It pages now. **A silent truncation is the worst failure shape available**: it is
indistinguishable from "they rated fewer".

**3. `backfillRatingsOnce` was three bugs stacked, and is now `reconcileRatings`.**

- **The batching did nothing.** It built `jobs.push(syncRating(...))` then awaited the array
  ten at a time — but calling an async function *starts* it, so every request was already in
  flight before the loop began. The array held hundreds of running promises; the loop was
  decorative. A big library fired hundreds of simultaneous upserts on login.
- **`syncRating` swallows every error**, so whichever of those failed, failed silently.
- **The flag was set regardless of outcome.** A half-written backfill was permanent on that
  browser, because it never ran again.

Burst, silence, flag. The replacement runs **every login**, diffs ids rather than trusting a
flag, and pushes only what is genuinely missing — so an account already broken by the old code
repairs itself on next open, with no migration and no flag to bump. It bails rather than
re-pushing everything if the diff query fails, bulk-upserts 200 rows per request instead of one
per rating, and calls `reportIssue` when a chunk fails, because the old version's defining
characteristic was being quiet.

### Correction: the ratings sync is fine

An earlier note in this file called ratings a dangerous dual source of truth. That was
overstated. `pullAndMerge()` merges cloud `app_state` into localStorage using
`mergeItemMap`, which resolves **per item by `savedAt`** rather than clobbering whole blobs,
and `backfillRatingsOnce` repopulates the public `ratings` table on any new browser. It is a
sound local-first design. The one real gap — that it only ran at login, so a tab left open
could sit on stale data — is closed by re-merging on `visibilitychange`, throttled to once a
minute.

## Password reset

### The link was being burnt before anybody clicked it

Reported as: the reset email takes you to the site, which shows the reset form
again with *"that link has expired or was already used"* under it — on a link
that had never been used.

Supabase's default template links at `/auth/v1/verify?token=…`, and **that URL
CONSUMES the single-use token on a plain GET**. Anything that fetches a URL in
an email burns it: Gmail's image proxy, Outlook Safe Links, Apple Mail's privacy
relay, every corporate scanner. By the time a person taps it the token is spent,
and the error they get is truthful and completely baffling.

The fix is a **`token_hash` link plus `verifyOtp`**, which is inert until the
browser exchanges it — a scanner fetching it does nothing but load the page. It
has a second payoff: **reset from the native app could not work at all before**,
because the email opens Safari and anything origin-scoped from the webview that
asked is not there. `verifyOtp` needs none of it.

**It is two halves and the client half is already shipped.** The email template
has to be changed by hand in the dashboard:

**Authentication → Emails → Reset Password**, replace the link with:

```
<a href="{{ .SiteURL }}/reset.html?token_hash={{ .TokenHash }}&type=recovery">Reset your password</a>
```

Until that is done the old link shape still works — the `#type=recovery` and
`?code=` branches are untouched — so the two can land in either order.

### The splash does not stand in front of it, and the password is typed twice

Somebody arriving from a reset email has already chosen to do a thing, and
making them press GO first puts the one screen they need behind a tap on the
flow where they are already frustrated enough to have asked for a new password.
`dismissSplash()` is exported and called the moment an auth return is detected —
it still waits on `Cloud.ready`, so the app underneath is finished before it is
uncovered; only the press is gone. Detected at parse time as well, before
`Cloud.init` cleans the URL.

There is a confirm field, because this is the one input in the app nobody can
see and getting it wrong locks somebody out of the account they have just spent
five minutes recovering.

**The failure prints the raw reason under the friendly line**, small and dim. A
reset page is exactly where somebody needs to be able to say WHAT went wrong,
and "it did not work" is the report that costs a day. Where no session comes
back it also names the SHAPE of link that arrived — `token_hash`, `code`,
`fragment` or `no token at all` — which is the single fact that says whether the
email template is the problem.

### The origin has to be the one the link lands on

`vinall.xyz` 308s to `www.vinall.xyz`, so a `redirectTo` aimed at the apex
arrives on a **different origin** from the one that asked. On the web
`location.origin` is already www because Vercel has moved you there before the
call runs; in the app the origin is `capacitor://localhost`, which is not a web
origin at all, so it is the canonical site or nothing. That is why `redirectTo`
is `https://www.vinall.xyz/` natively rather than `Native.site`, which is the
apex because it is what goes in front of a person.

The client handles all four things that can arrive: `?token_hash=`,
`#type=recovery` (implicit), `?code=` (PKCE) and `#error=...`. That last case was
ignored entirely once, which is why a dead link used to dump people on the
normal app with no explanation at all.

**The reset link going to `localhost` is a Supabase dashboard setting, not app code.**
Authentication → URL Configuration:

- **Site URL** must be `https://vinall.xyz` (it defaults to `http://localhost:3000`)
- **Redirect URLs** must include `https://vinall.xyz/**` and
  `https://www.vinall.xyz/**`, plus
  `https://*.vercel.app/**` if preview deploys should work

Supabase silently falls back to Site URL whenever a requested `redirectTo` is not on the
allow-list, so a wrong Site URL breaks reset for everyone with no error anywhere.

Do **not** try to fix this with `supabase config push`. It pushes the whole `config.toml`,
and any auth setting absent from that file is reset to the CLI's default — which on a live
project can disable signups or change token expiry as a side effect of a two-field change.

## The polish pass — dialogs, the shell, the Collection, and a drawn record

A batch of small things, several of which turned out to be real defects rather
than cosmetics.

### `ask()` replaced every native dialog, and one of them was deleting ratings

`confirm()` and `alert()` draw a **system** dialog, and in a webview that dialog
is titled with the origin — so spending a Mythic album pick came with a box
saying *vinall.xyz says…*, which is an app admitting it is a web page. There
were seven confirms, six alerts and a prompt; there are now none.

`ask(opts)` is promise-based, themed, and carries three rules the native one
could not:

- **The confirm button names the action** — *Delete rating*, never *OK*. A
  dialog whose buttons are OK and Cancel makes you read the sentence twice to
  find out which one you want.
- **Destructive is red and is never the default focus.**
- Escape and the backdrop both answer no, which is the safe answer to every
  question it asks. `opts.input` turns it into a prompt, and the empty string
  is a cancel rather than an answer.

Two deliberate asymmetries in where it got applied:

- **An album pick now takes the record with no dialog at all.** It is the one
  purchase in the app that cannot cost anything you had not already won, the
  card says what a pick does and how many are left, and the button says *Use a
  pick*. That is the confirmation.
- **Deleting a rating now asks, and names the record.** This file has carried a
  *found, not fixed* note about that bin button since the design pass: one tap,
  no confirmation, on a control that sits inside a card you are usually trying
  to open. A rating is the most expensive thing in the app to lose, because it
  carries the score history — the one thing here that can only be earned by
  time and cannot be recreated.

### "Your call" on records you had already rated

The Crate's feed offered the rate-it button on albums people had definitely
rated, and it clustered by artist, which is what made it look mad — *all* the
Drake albums at once.

It is the catalogue switch. `myScoreFor` looked the album up by id, a rating
made before the move carries a Spotify base62 id and a feed row posted after it
carries a Deezer numeric one; same record, two keys, no match. Whole artists go
together because they were rated in one sitting on one side of the move.

It falls back to a **normalised name + artist** index now, built once per render
and cached against the size of the crate. Nothing is re-keyed and nothing is
written — this is a read, and the ids stay exactly as they are.

### The Collection was refetching everything, and racing itself

Two separate faults with one symptom, "it bugs out when you switch quickly".

- **No render token.** `render()` is async and every tab awaits at least once,
  so flicking between Yours and the Market put two renders in flight and the
  **slower one landed last and won** — the shelf under the Market's highlighted
  tab, or a half-painted grid. Same shape as the price sweep's `_sweep`, the
  player's `loadTok` and the Cover Fire card's fetch token, and the same fix.
- **Everything was `force`d.** The shelf was refetched from scratch on every
  visit *and every sort change* — a round trip and a "Loading your shelf…"
  between you and a list that had not changed in ten seconds. It paints from
  cache first and refreshes behind, and re-sorting is now an array operation on
  records already in memory rather than a trip to the server to put the same
  records in a different order.

**Standings reads two ways now** — net worth or number of records — because a
shelf of forty cheap albums and a shelf of two expensive ones are different
achievements and the page could only show one of them. One fetch, both orders,
and the reading you are not ranked by stays beside it in the quiet slot.

### The profile did seven round trips before painting anything

`drawProfile` awaited ratings, then follow counts, then net worth, then claims,
then following state, then lists, then the Masters shelf — **one after another,
and not one of them depends on another's answer**. At 150ms a trip on a phone
that is over a second of "Loading your profile…" on the slowest screen in the
app and the one people open most. `Promise.all`, each promise carrying its own
catch so a single failure degrades its own section instead of emptying the page.

### The record on the splash is drawn, not filmed

It was a 1280x720 clip of some grooves scaled up to cover a portrait phone — a
2.3x blow-up of a 720p source, and it looked like one. It is CSS now: a radial
body, `repeating-radial-gradient` grooves at a 3px pitch that are exactly one
hairline wide at any density, a conic sheen that turns **with** the record, and
a dark label with a gold rim.

- **Centred by transform, not by the grid.** An item larger than its track does
  not reliably overflow both edges of a centred grid area — it pins to one side,
  which is a record sitting in the bottom-right corner of the screen.
- **The label is dark on purpose.** The wordmark and the tagline sit directly
  over it, and a bright gold disc behind white type is the difference between a
  splash screen and a mess. A black label with a gold rim is also what a good
  pressing looks like.
- The old independent light sweep is gone. It existed because a `<video>` of
  grooves cannot be rotated — its corners swing into frame and shear the picture
  — so the turning had to be faked by a layer spinning over the top. A drawn
  circle turns for real, and two rotations at different rates over one object is
  noise.
- 451KB of video and its 76KB poster left the app, the service worker's
  precache list and the native bundle with it.

### Each minigame moves differently

Ten cards in ten colours still read as one card printed ten times. Every card
keeps its hue and gains a second layer that moves in its own way — drift, sweep,
breathe, orbit, tilt, rise, ripple, glint — assigned by `nth-child` like the
hues, so the grid stays correct whatever it contains.

Durations are 9–22s and mutually non-multiple, so two neighbours never fall into
step. Scrolling gradients travel in **pixels at 90deg with matching end stops**,
which is the rule this app has broken four times. And the one that barely moves
is what makes the others read as deliberate.

**`z-index: -1`, not `> * { position: relative }`.** Those look equivalent and
are not: `.gc-best` — the status line each game writes its result into — is
absolutely positioned in the card's corner, and forcing every direct child to
`position: relative` dropped it into flow at the bottom of the card where it
wrapped under the Play row.

### The shell

- **Portrait only**, on both platforms and in the web manifest. Nothing in this
  app has a landscape design, so allowing the rotation was offering a broken
  screen rather than a feature.
- **No pinch, no double-tap magnify.** `user-scalable=no` plus
  `touch-action: manipulation`, which is what actually kills the double-tap —
  and takes ~300ms off every tap on iOS as a side effect.
- **Shake-to-undo off** (`UIApplicationSupportsShakeToEdit`). It is a system
  alert thrown over the app by a gesture nobody performs on purpose.
- **No scrollbars anywhere.** The thin grey overlay is the OS's furniture, not
  this app's — it sits on a bottom sheet's rounded corner and over album
  artwork. Scrolling is untouched; only the indicator is hidden.

### The favourite-artist photo dissolves instead of ending

The old scrim faded down to `var(--bg)` with its middle stops typed out as
`rgba(10,9,8,…)`. Two faults, one visible result — a hard line across the bottom
of the photograph:

- **The page is not flat `--bg`.** It carries four radial washes, so a band of
  flat `--bg` laid over it meets a slightly different colour, and a seam between
  two almost-identical colours is exactly the edge an eye finds.
- Under any theme but the default those literals are simply the wrong colour.

The media is **masked** now instead. There is nothing to match: the image runs
out of opacity and whatever is behind it shows through, theme and washes
included.

### Groove taste match

The Grooves card has promised "see everyone's taste" since it shipped and
listed names. `grooveTaste()` is the mean of your individual matches with each
member, **weighted by how many records each is based on** — unweighted, a
91%-on-six drags the room's figure as hard as a 74%-on-ninety, and the whole
reason the individual chips print their shared count is that those are not the
same kind of fact. It costs no extra round trip: the per-person matches the rows
already fetched are the ingredients. Members with private rankings are absent
rather than counted as zero — "we do not agree" and "they did not say" are
different.

### Privacy and Terms read as documents now

Same substance, with the apparatus a policy needs: a masthead saying which
document and which version, an effective date, a numbered contents list you can
jump from and cite, one accent used only for links and numerals, a footer
saying who is responsible, and a print stylesheet. Terms gained sections on
music and artwork (VINALL hosts none; clips are Deezer's) and on governing law.

Two rules leaked into the contents list and both had to be shut off explicitly:
the section counter put a numeral on the *Contents* heading, and the global list
bullet put a dash in front of every entry's own number.

### The icon

The old one was a dark grey record on a dark ground with a small gold label —
three near-identical dark tones, which at 60px on a home screen is a black
square with a gold dot in it. The record is **gold** now: the one image that is
both a vinyl and an award, which is what an app for rating records should look
like, and it gives the tile a single high-contrast shape. Grooves are real
concentric hairlines so it holds up at 1024 in a store listing, and the label
carries a V so it is VINALL's record rather than a stock one. No spindle hole —
it lands inside the V and reads as a blemish.

Generated from `scripts`-style code rather than drawn by hand, so it is
reproducible: the SVG is written to `assets/icons/icon.svg` and rasterised from
there, then `npm run assets` fans it out.

## The handover, and four things that were showing their working

### The splash does not fade any more — the record becomes the logo

The dismiss was a dot-field dissolve: the gate stopped being there and the app
was there instead, with nothing connecting them. Which is a transition in the
sense that a PowerPoint slide is a transition.

Now the record you are looking at **flies to the header and becomes the mark in
the corner**. Object permanence is the whole trick — you are not shown a new
screen, you follow the one object on screen to where it lives from now on, and
the app is revealed to have been behind it the whole time.

Three movements: a **spin-up** (6s per revolution to a third of a second, with
blur, while the wordmark and the button lift away), a **flight** (880ms, to the
header mark's measured position and exact size), and a **landing** (the real
mark takes over at 1120ms, under a moving object, so the substitution is never
seen).

Three things it depends on:

- **Everything is measured, nothing is guessed.** The mark's size and position
  move with the viewport, the safe-area inset and the 700px rule that widens it
  to 52px. `--fx`, `--fy` and `--fs` are set at runtime from two
  `getBoundingClientRect()` calls.
- **The app is forced to its resting state before anything is read.** It still
  wears `is-entering` when the press lands, which puts a translate and a blur
  on `.wrap` — measuring then measures the header 26px out of place. The
  classes are swapped and the transition suppressed for one frame first.
- **The rotation and the flight are on different elements.** Two animations on
  one element fight over `transform`; `.sd-vinyl` spins and `.splash-disc`
  flies, which is the same split that already keeps the centring translate off
  the rotation.

It degrades to the old fade under reduced motion, and to the old fade if either
the record or the header mark is missing — a splash that will not go away is
the one failure that matters here.

#### The record landed 26% too big, and the number was different every time

Reported as "the incoming vinyl is slightly larger than the homepage vinyl". It
was, and it was a different amount on every single load, which is why it could
never be pinned down by reading the code — the arithmetic there is correct.

**`.brand-mark` carries `animation: vinylSpin 8s linear infinite`.** The header
record is always turning, and `getBoundingClientRect()` returns the
**AXIS-ALIGNED BOUNDING BOX OF A ROTATED ELEMENT**. A 32px square at angle θ
measures `32·(|cos θ| + |sin θ|)`: 32 at 0° and 90°, **45.25 at 45°**. Measured
live on two runs: 40.46 and 44.47.

So `fs = to.width / from.width` was computed against whatever the header record
happened to be doing at the instant somebody pressed GO. It averages about 27%
too large and is **never too small**, which is exactly what an intermittent "a
bit too big" reads like.

**The layout width is what a scale wants, and `getComputedStyle(mark).width`
gives it transform-free.** The CENTRE still comes off the rect, because a square
rotating about its own centre keeps the same centre — that half was always
right. Measured after: the disc lands **32.03px at (32.02, 51.04)** against a
mark of **32px at (32.00, 51.00)**.

**THE RULE WORTH KEEPING: never measure a spinning thing with
`getBoundingClientRect()`.** If an element has any rotation on it — and in this
app a great many do, because the record is the motif — that call answers a
different question from the one being asked. Layout size comes from
`getComputedStyle` or `offsetWidth`; only the centre survives rotation.

#### Two more at the same seam, both the `animation` shorthand replacing a list

Found while fixing the above, and they are the same defect twice:

- **`.brand-mark.is-landed { animation: markLand }` stopped `vinylSpin`.** The
  shorthand replaces the whole list, so the transform reverted to `rotate(0)` in
  one frame — a rotation SNAP at the exact moment the flight is trying to
  convince you the two objects are one, caused by the rule meant to celebrate
  the landing. The ring is its own element now, positioned over the mark and
  thrown away afterwards.
- **A crossfade added as a second animation would have restarted `discFlight`
  from the centre of the screen on its last frame.** opacity is the one property
  neither keyframe set touches, so the dissolve is a **transition**, which runs
  alongside an animation instead of replacing it.

The record also **winds down at 820ms** rather than arriving at 0.34s/rev into a
mark idling at 8s — a 23x speed discontinuity on the one frame you are asked to
believe they are the same object.

**The target is held still; the flight runs on the compositor (2026-10-22).**
`#artist-hero` sits ABOVE `<header>` and opens with a height transition when the
profile lands — usually right at GO, because the splash waits on `Cloud.ready` —
so a destination measured at GO landed the record ~330px high, on the artist
photo. Chasing the mark per frame (the 2026-10-21 fix) landed it but ran on the
main thread, which is busy loading the account at GO: a jagged flight. Now any
hero transition is finished instantly before measuring (under the splash),
`heroResize()` defers while `.splash-gate.is-handing` is on, the gate keeps
catching touches, and the flight is WAAPI keyframes. Every step is a timer
cleared by `finish()`, which always clears `is-receiving`; a hidden tab finishes
at once. `scripts/tests/splash-flight.spec.mjs` covers hero-opens, scroll,
hidden tab, repeated presses and that the flight is a running animation.

**YouTube in the app goes through `/yt.html` (2026-10-22).** YouTube refuses an
embed whose page has no web referrer (error 153); the app's page is
`capacitor://localhost`, so every Community Choice player failed in the app and
worked on the site. Natively `loadYT()` returns `{ Player: YTBridge }`, which
frames `https://www.vinall.xyz/yt.html` (the embed gets a real referrer) and
mirrors YT.Player's methods over postMessage. The web path is unchanged.

**`is-entering` is never added by anything.** The comment above about forcing the
resting state describes a state that no longer exists; the class swap is a
harmless no-op kept for safety. Worth knowing before trusting that paragraph.

### The Draw shows the prize and stops talking

Two things were in the way of the thing you just won.

**The description under it.** Every tier carried a sentence — "wear it under
your name in the Shop", "equip it in the Shop", "claim it in the Market". All
true, all *instructions*, and an instruction is the opposite of a prize: it
turns the half-second you are meant to enjoy into a task list. Anybody who just
won a theme knows where themes live.

What is left is the tier, the thing, and **a number where there is one** — a
Disc figure is not a description, it is the prize.

**The full-screen trophy.** A spin already has a result screen: the reel stops
on the thing and the panel names it. Throwing `celebrate()` over the top said
the same sentence twice and covered the one you came for — and it said
*Achievement Unlocked* over a cosmetic that was won by a reel stopping. Nothing
was achieved. The weight is carried where the prize is now: the panel scales
with the tier and the confetti fires from the reel and from the result itself.

`celebrate()` is untouched and still right for what it was built for — a
milestone claimed, a war won, a week of streaks. Those are achievements.

### Login was seventeen round trips in a queue

Pressing GO and waiting several seconds for your own profile was not the
profile. `onAuthed` awaited `pullAndMerge()`, which ended in `await pushAll()`,
which was **a for-loop of awaits over all seventeen sync keys** — seventeen
upserts, one after another, before login was allowed to finish. Almost all of
them re-uploading blobs identical to the ones just downloaded.

- It pushes **only what the merge changed**, compared against the copy the
  cloud just handed over, in parallel, and **without blocking**. The merged
  state is already in localStorage, which is what the UI reads; the upload is
  housekeeping, and housekeeping that fails is retried by the next write.
- `Wallet.load()` runs **alongside** the merge rather than after it. One reads
  `app_state` and the other reads `profiles`; neither was ever waiting on the
  other.
- `pushAll()` is `Promise.all` now, for the callers that genuinely want
  everything.

### The favourite artist photo is a backdrop, not a subject

It looked bad for every artist and the crop was not the reason.

**These images are not ours and are not consistent.** Deezer's artist pictures
are square, they are whatever the label supplied, and the quality varies
wildly. Drake's is an out-of-focus portrait *at source* — verified by
downloading it; there is nothing sharp in the file to show, so no
`object-position` rescues it. Others are 1000px upscales of thumbnails, some
are group shots, one or two are a logo.

Filling a wide band at 1:1 with a photo you do not control is the most
unflattering thing available: it displays an image of unknown quality at the
largest size the page has, and cuts half of every square off to do it.

So the photo is **blurred hard, darkened and pushed behind** as an ambient wash
in the artist's own colours — a job a bad photo does perfectly, because a
backdrop is supposed to be out of focus — and the face goes in a **96px round
portrait**, where a soft source reads as depth of field and nothing is cropped
off. A circle is the one crop that cannot cut a head off badly.

The wash's brightness is set for the **brightest plausible source**: a press
shot against a white background was putting a pale grey slab behind the status
bar. There is a top-down scrim as well as the bottom-up one for the same
reason.

The debug hook (`?debugArtist=`) has its own code path and had to be taught
about the portrait separately — missing that is a wash with an empty circle in
it, which is exactly what it looked like.

#### Superseded: it is a full-width banner again

Reverted at the owner's request. Everything above is still the honest account of
*why* the portrait existed, and the mitigation survives: **the same photo sits
behind the sharp one, blurred and scaled past the frame**, so a low-res or badly
cropped source lands on something in its own colours rather than on a letterbox.
The debug hook had to be taught about the bed separately, exactly as it once had
to be taught about the portrait.

**The hard edge at the bottom was never the photo.** That was already
gradient-masked, and masking is the right tool here because the page carries four
radial washes — a band of flat `--bg` meets a slightly different colour a pixel
below itself, and a seam between two almost-identical colours is exactly the edge
an eye finds. The line was `.artist-hero-fade`, which peaked at **55–78% black at
the hero's own bottom boundary** and then simply stopped. The photo dissolved; the
darkening drew a line. The scrim peaks a little way up now and returns to
transparent at the edge, so there is nothing left at the boundary to draw with.

**`object-position: center 28%`, not centre.** A square press shot cropped to a
wide band puts the face in the top third; centring it frames somebody's chest.

#### Superseded again: an editorial feature (`assets/artist.css`)

The banner read dark, empty and disconnected, because the only way to make a
photo of unknown quality survive a wide band was to darken it. Now the photo is a
**framed square portrait**, unfiltered — every Deezer artist picture is square,
so a square frame crops nothing — with a **fanned stack of up to four sleeves**
behind it (your highest-rated of theirs, the discography from `fetchStudioAlbums`
filling any gap; each opens its record). The colour comes from **those sleeves,
small and blurred behind everything** (For You's `.fy-glow` idea, no canvas
read), plus the photo as a faint bed. Only the words get a scrim, and it carries
the same bottom mask as the light, so nothing peaks at the boundary.

- The stat line is local only: records rated, songs, your average, your top
  record. Artist matching is id first, folded name second (traps 4 and 5).
- **Height is fixed per breakpoint** (318px phone, `clamp(380px, 26vw, 440px)`
  wide) and nothing inside changes it, so `heroResize` stays the only thing that
  moves the search field. Images fade in where room is already reserved.
- Sleeve nodes are reused by src and only moved when out of place — moving a
  node restarts its entrance, so the discography landing must not re-deal the
  crate's sleeves.
- A portrait that fails to load shows a monogram, never an empty frame.
- The old banner CSS was deleted from `index.html`, not overridden; the debug
  hook (`?debugArtist=&debugArtistName=&debugArtistId=`) calls the same
  `paintArtistHero` as the real path, so the two cannot drift layer by layer.

### Today: the kind of card is its colour

A stack where every card was the same grey with a gold kicker read as **one card shown
repeatedly**, which is exactly what it is not — a receipt quoting something you said in
November and a question about a record you have played forty times are different things
arriving, and the stack had no way to say so.

`mountCard` writes `data-kind` onto the slot (`kindOf(entry)`, applied there rather than in
each of the five card builders because a sixth would forget), and the CSS gives seven kinds a
hue: receipt violet, rethink cyan, contradiction pink, rinsed lime, abandoned blue, revisit
cyan, game lime.

**`any` — the ordinary ask, and by a distance the most common card — deliberately gets
nothing.** A stack where everything is coloured is one where the colour says nothing. Same
argument that keeps Common grey in The Draw and the inactive nav items unlit.

**Every animation runs once, on arrival, and stops.** A card you are meant to read and answer
is the wrong place for something moving in the corner of your eye, and the auto-advance
already gives the screen all the motion it needs. The rule down the left edge draws in over
320ms; the sleeve settles over 380; the three kinds that are about TIME — receipt, rethink,
abandoned, the ones that cannot exist on a first visit — get one pass of light across the
kicker.

**`-webkit-text-fill-color: transparent` belongs INSIDE those keyframes, not on the rule.**
With it static and the animation holding its end state, the gradient's white band stops
wherever the last frame left it and sits there for good — a permanent bright patch partway
through the word, on the three kinds that were supposed to get the nicest treatment. Ending
on `currentColor` is what makes "one pass, once" mean what it says. Its gradient travels in
**pixels at 90deg with matching end stops**, the rule this app has now broken four times
elsewhere.

### The search field was innocent

Reported as "the UI teleports while typing and the input shifts position mid-interaction".

**`#artist-hero` is a sibling ABOVE `<header>`**, so expanding it pushes the header, the
search field and everything else down. Measured at 375px: the input's top goes from **96 to
300** — a 204px jump, with the field sliding out from under whatever was typing into it.

And it lands late **by construction**: `renderArtistHero()` awaits `fetchProfile` and then
`fetchArtistImage`, so on a cold load it resolves a second or two in, which is exactly when
somebody who opened the app to look something up is halfway through a word. Nothing about it
looked like a search bug because it is not one — the field was standing on something that
moves.

Two rules, both needed:

1. **Nothing resizes the hero while the search is being used** (`searchBusy()` — the input
   focused, or the suggestions open). The change is queued.
2. **When it does resize, the scroll is compensated.** Growing a block above the viewport
   shifts everything you are looking at downwards for no reason; adding the delta back to
   `scrollTop` means only the space above your eyes moves. At scrollY 0 there is nothing to
   compensate and nothing needs it, because the hero is then the thing you are looking at.

**The pending resize WATCHES FOR ITS OWN MOMENT rather than waiting to be told.** The first
version hung this on `blur` plus a document click and simply never fired — `blur` does not
happen if the person never leaves the field, which is the normal case (they type, the results
come, they tap a result), and it does not fire for a programmatic blur of an already-blurred
input either, which is how it was caught. A poll is the right shape when the state is rare,
transient and stops itself, and when **no event reliably means "the search is finished
with"**. Measured after: 0px of movement while focused, and the hero applies in full on
release.

### The wordmark could not be made bigger on its own

`.brand` is `min-width: 0` and `.head-actions` is `flex-shrink: 0` — the brand is the thing
that gives way, because a button squeezed to nothing is a button nobody can press. So making
the wordmark bigger without taking something out of the controls **does not make it bigger,
it makes it disappear**: VINALL rendered as `VIN…` on the first attempt.

Measured at 375px, signed in: the bar is 343 wide, the controls take 200.8 and the header gap
another 12, leaving the brand 130.2 — a 44px record, a 12px gap, and 74 left for a wordmark
that wants 88. Sixteen pixels came out of three places that could afford them, and the account
chip's inline `margin-right: 10px` went with them: it was spacing counted twice against a flex
gap, and it was exactly what the wordmark was short of.

**Those phone overrides sit AFTER `.brand` in the stylesheet on purpose.** The first attempt
put them in the media block two hundred lines up and was silently outranked by
`.brand { gap: var(--s3) }` further down — **the fourth time this app has shipped a rule
beaten by one later in the file**, after the safe-area insets, the 24×26 song-row oval and the
checkbox.

### The legal pages sat under the notch

`.doc-top` had the LEFT and RIGHT safe-area insets and **not the top one**, so on a notched
phone — and inside the app, which sets `viewport-fit=cover` — the masthead sat under the
status bar and the Dynamic Island. Back-to-the-app and the Privacy/Terms switch were both up
there, covered and hard to hit. `max(14px, calc(env(safe-area-inset-top) + 10px))`, not a bare
`env()`, so a phone with no inset keeps its 14. Both controls also gained a **44px** target;
they were text links at their line height, about 30.

### A preview button on a rated song row

Every row in the Crate's songs tab is a record you already have an opinion about and no way to
check it against. Thirty seconds from Deezer, the same clip everything else plays.

**Delegated on the document, never wired per row.** `renderSongs()` rebuilds the whole list on
every rating, every sort, every keystroke in the filter and every cloud merge — a listener
attached to a row is one thrown away a moment later, and the row the audio belongs to is gone
by the time it ends. Same reasoning as the album page's track rows. The row is found by id
rather than held as a node, for the same reason.

**Playing draws a SQUARE, not a second triangle.** A play glyph on the row that is already
sounding says "press to play" over something that is playing — the wrong-verb problem the
player bar's own toggle exists to solve.

Stopped on tab change and on `visibilitychange`: `display:none` does not stop an `<audio>`
element.

### The icon, third time

- **v1** — a dark grey record on a dark ground. Three near-identical dark
  tones, which at 60pt is a black square with a gold dot on it.
- **v2** — a gold record with real groove hairlines. Good at 1024 in a store
  listing; at 60pt the grooves are grey mush. **Detail you cannot see is not
  detail, it is dirt.**
- **v3** — one disc, one V, nothing else. The V is a **knockout** rather than a
  drawn letter, so the mark and the object are the same thing rather than a
  logo sitting on one, and a cut-out survives any size because it is pure
  silhouette. One groove ring inside the rim, because without it this is a
  circle with a letter in it rather than a record.

The colour is an anodised sweep — gold, rose, violet, cyan and back to gold,
**first and last stop identical so the seam cannot be seen**. That is the same
rule the scrolling gradients follow, for the same reason.

It is generated by a script from an SVG written to `assets/icons/icon.svg`, so
it is reproducible rather than a file somebody once exported.

## You: Taste Match, Depth, About You, Your music

`assets/taste.js` (`window.TasteCore`, pure, no DOM) is the arithmetic and
`assets/you.js` (`window.YouUI`) draws it. `node scripts/taste.selfcheck.mjs`
asserts the properties below on synthetic crates. Every older entry point
delegates: `TasteMatch.compare` → `TasteCore.match`, `tasteMatchHtml` →
`YouUI.tasteHtml`, the Depth tile and profile block → `YouUI.depthTile/depthHtml`,
`aboutYouHtml` → a teaser into `view-about`. Each falls back to the old code if the
new file is missing, so a failed load degrades rather than blanks.

### Taste Match is computed on z-scores

The old measure (`1 − mean gap / chance gap`, square-rooted) compared raw
numbers, so a generous marker and a tough one with identical ORDER read as
strangers. Now each person's scores are z-scored against their own mean and
spread (spread floored at 8, so a narrow rater is not punished for being
consistent — the old `FLOOR` argument, kept), and the match is:

- **agreement** — half Spearman rank correlation, shrunk by `n/(n+10)` so six
  records cannot claim a perfect order, half closeness (`1 − mean |Δz| / 1.13`,
  1.13 being the expected gap between two unrelated standard normals);
- **favourites** — shared top-z records out of either person's top-z records;
- **artists** — the same closeness on per-artist means, where both have three+;
- minus a quarter of the **clash rate** (one loves what the other dislikes).

Weights .55 / .25 / .20. **Genre and era similarity are printed as context and
are not in the number**, deliberately: they would make two people who both rate
a lot of hip-hop "match" while disagreeing about every record in it, which is the
"overlap is not agreement" rule this app already holds to.

Confidence is `1 − e^(−n/12)`. Below 0.5 the percentage is **rounded to fives**
and labelled an early read — 73% on six records is a rumour wearing a decimal.
Five shared records is still the floor (`MIN_SHARED`), and below it nothing is
printed but what is missing. Records pair by id **or** folded name + artist
(trap 4). The headline uses ratings only, so the profile, People, the Crate chip
and Grooves all show the same number for the same pair.

Under it: where you meet, a surprise (a shared love in a genre neither usually
rates), hidden gems you share (≤1 other rater, fetched after paint via
`fetchAlbumScores`), furthest apart, and introductions **both ways**, one per
artist, flagged when the artist is new to the other person. `unheard` now exists
before the five-record floor, which is why the shortlist buttons are wired off
`taste.unheard.length` rather than `taste.enough`.

### Depth is six ratios and an identity

Exploration, diversity, commitment, curiosity, consistency, obscurity. **Each is
a ratio, so rating more of the same never raises it** — the self-check asserts
that thirty records by one artist score lower on exploration and diversity and
higher on commitment than thirty by thirty. Fifteen albums before anything is
shown; scores are rounded to fives. Obscurity needs a community big enough to be
a reference and is otherwise shown as unavailable rather than guessed.

The identity (Crate Digger, Completist, Wanderer, Scout, Loyalist, Regular,
All-rounder) is a set of rules over those dimensions, each printing the number
that earned it. **Regular is lowest priority**: consistency alone describes a
habit, not a taste. Private and local, as before.

### About You is a view, not a block

`view-about`, off the account menu and the profile teaser. Insight cards from
`TasteCore.insights` — your core artists, your scale (histogram), the crowd
(network), a genre or era contradiction, focus or spread, a find, drift, minds
changed, played-low and rated-rare (both need imported listening). **Every card
is conditional**: the genre contradiction appears only when the most-rated and
best-rated genre differ by a real margin, and the self-check asserts it does not
appear on a flat crate. Ten albums minimum. The page paints from local data
first and repaints once community scores and listening rows arrive.

The global `header` rule styles every `<header>` as the app bar — the first
build of this page used one for its hero and came out as a flex row. Use a div.

### Your music — rate what you brought in from Spotify

`view-yourmusic`, entered from the account menu and from **Start rating** at the
end of a Spotify import (which used to drop people on For You). Albums and Songs
tabs, one record at a time.

- **Candidates**: `crate_spotify_v1.imported`, Spotify-sourced liked songs, and
  shortlist rows saved from Spotify. Each imported track also proposes its
  **album** — which is why the import now keeps `album` and `albumId` on every
  matched track. Older imports have neither and simply offer songs.
- **Order** is `TasteCore.queue`: plays and recency from `listening_plays`,
  liked/saved, artists you already rate, then an interleave that avoids the
  same artist twice running. Deterministic.
- **Ratings go through `saveAlbum` / `saveSong`** — same keys, same score
  history, same wallet, same feed. There is no second rating model. Details are
  prefetched three ahead so pressing a number never waits on the network.
- **Skip** hides a record for seven days (`crate_yourmusic_v1`, in `SYNC_KEYS`,
  merged per key with the later skip winning). **Undo** deletes the rating it
  made and puts the card back where you are. Undo + re-rate can pay a rating
  twice; the server's 10-a-day cap bounds it, as with deleting and re-rating
  anywhere else.
- Keys: albums take one digit as tens (8 → 80, 0 → 100) and a second digit
  within 0.9s as exact (8, 5 → 85), arrows nudge, Enter rates; songs take 1–9 and
  0 for 10. S skips, U / Backspace / Ctrl-Z undoes.
- On a phone the rating controls are sized to clear the nav without scrolling —
  measured at 375x812, not assumed.

## Streak Freeze and 2× Discs

`..._20261013180000_freeze_and_double_discs.sql`, **apply by hand**. Until it is
applied the 2× row errors with a named reason and the freeze keeps its old price.

- **Streak Freeze is 5,000** and covers **one missed day each**:
  `wallet_record_rating` (extracted programmatically from `20260914160000`, not
  retyped) consumes `gap − 1` freezes when you have that many, stamps
  `streak_freeze_used_on`, and otherwise resets the streak **and keeps the
  freezes** — burning them on a gap they cannot cover was the old behaviour.
  Days are UTC, like every other date in the economy.
- **2× Discs is 10,000 for three hours** via `wallet_activate_double()`. The
  price is a constant in the function, not a `shop_items` row, so no client can
  name it, and the function refuses while one is running — no stacking, no
  extending. `boost_until` is a server timestamp; the client only counts down.
- **Doubling is a trigger**, `boost_profile_awards_trg`, which fires before
  `pin_profile_economy_trg` (triggers fire in name order; a guard asserts it). It
  doubles a Disc rise **only when an award counter moved in the same write** —
  `rating_awards_count`, `lore_awards_count`, `game_awards` (not `bidwar`),
  `missions_claimed`. So spins, refunds, sales, the login ladder, referrals and
  Bid Wars are untouched without any of those functions being re-declared.
  Both new columns are pinned against client writes.
- The client prints what **landed** (balance after minus before) with a
  "· 2×" label, never `amount × 2` — the same rule as the Draw's quarter.

## The arcade, and Recall's Enter key

`assets/games.css`. The games page is grouped — **Featured** (Recall and Bid Wars,
same size, side by side), **Daily**, **Quick play** — on a 12-column grid that
falls to two on a phone with the features full width. Hues are set **by id**, not
`nth-child`, so reordering no longer recolours everything after the move.

**The hover flash** was the card's `::after` at `z-index: −1` with no stacking
context of its own: the hover transform created one and the layer jumped for a
frame. `isolation: isolate` on the card.

**Recall's Enter** submitted the half-typed text, and a wrong guess opens the
next clip length by design — so pressing Enter to accept an autocomplete cost a
reveal. Enter now takes, in order: the highlighted suggestion, the only
suggestion, an exact folded match, and otherwise highlights the first rather than
guessing. Tapping a suggestion **picks** it (it used to submit). IME composition
and key repeat are ignored. `scripts/tests/recall.spec.mjs` covers it.

### Recall: the ten-second limit, sudden death, and resuming (2026-10-20)

- **A round is ten seconds from the first press of play**, whatever the reveal
  step. A visible clock (`#recall-timer`) drains; running out is a miss
  (`timeUp`). Past 10s a guess used to still pay 250, so a run could sit on a
  song for ever. `..._20261020140000_recall_ten_second_limit.sql` (**apply by
  hand**) makes the server agree: `recall_points` is 0 and `recall_submit`
  judges a miss past 10,500ms (500ms grace for the gap between the timer and
  the request). Covered by `launch-db.selfcheck.mjs`.
- **Endless is sudden death.** Any miss — wrong at 10s, Give up, out of time —
  ends the run; it is filed at that moment (`fileRun`: best, game log, payout,
  board, `recall_session`), and the reveal offers only *See your score*. The
  tutorial (`oneRound`) and the daily are unchanged.
- **Closing pauses, opening resumes.** `crate_recall_live` (crate_ prefix, so an
  account switch wipes it; not synced) holds the mode, the song (pool index),
  the step, attempts, the elapsed clock and the run. `open()` resumes it before
  the lobby; the clock restarts on the next play or keystroke. Going to the
  background pauses it the same way. A daily only resumes on its own day; a
  run left over twelve hours is filed as abandoned and dropped.
- **Game sheets close only from their X** (or Escape / system back). One
  capture-phase guard in `assets/interactions.js` swallows backdrop clicks for
  `#game`, the Drop, Cover Fire, Higher or Lower, Recall, Earworm, Bid Wars and
  the Tournament. Higher or Lower's "tap beside the panel to skip the wait"
  went with it; tapping inside the panel still skips.
- **Layout.** The panel scrolls (`overflow-y: auto`, x hidden) instead of
  clipping, so a 720px desktop window no longer cut off Submit. The sleeve is
  sized by height too (`--rc-w`). The rings were at a fixed `top: 210px`; they
  are now centred on the measured sleeve (`placeRings()` sets `--rx/--ry/--rs`
  on show and resize — only the centre of the spinning lobby record is read,
  trap 3). `scripts/tests/recall.spec.mjs` covers the limit and the resume.

### One rule for naming an album

`VinalTitles.albumBase()` / `albumMatch()` (next to `baseName`). Every game
that types an album name — the five-round `#game` (cover, Cover EXTREME,
tracklist) through `nameMatch`, and Earworm's library picks through
`albumBase` — uses it. The record names its pressings: "For All the Dogs" is
right for "For All the Dogs Scary Hours Edition", likewise Deluxe, Expanded,
Remastered, "25th Anniversary Edition", "(Taylor's Version)", "Pt. 1". It never
crosses numbers ("Views" ≠ "Views 2", "Pt 2" ≠ "Pt. 1", "21" ≠ "25") and an
unbracketed "X Edition" tail only matches from the front ("Scary Hours" is not
the record). Recall matches songs and keeps its own `Recall.matches`. The
Daily Drop picks from a list and does not match text. Cases are asserted in
`recall.spec.mjs`.

### Arcade marquee, Community Choice stage

The Arcade head was a kicker "The arcade" over a title "Arcade"; it is one
marquee (`.arc-marquee`): the letters flicker on as the view arrives (a CSS
animation restarts on display:none → block) and bulbs chase along both edges
as a 14px pixel tile (trap 6). Community Choice has its own stage
(`.cc-hero`): the five category hues as an equaliser that plays while a moment
in the feed plays (`#view-choice.cc-live`, set in `paintPlaying`), the CTA with
a slow sheen, and agreeing pops the count and lights the card once. All of it
stops under reduced motion.

`.crate-layout` was `1fr`, which is min-content wide: one long line in a Crate
feed card held the column at 420px on a 375px phone and cut every card off.
`minmax(0, 1fr)` now.

## Smaller things in the same pass


- **For You's top was cut off** because the window itself could scroll by the
  body's nav padding (102px) and scroll restoration put it there. On For You the
  body has no bottom padding and the window is pinned to 0 before `fitFeed`
  measures.
- **Buy Me a Coffee is gone** — Home, footer, Settings and the store notes.
- **Privacy and Terms** have a "Back to VINALL" that uses `history.back()` only
  when the referrer is this site and not another legal page, otherwise `/`; the
  app records the view you left from (`vinall_return` in sessionStorage) and
  reopens it, splash skipped. Both documents are v1.3. **The privacy policy's
  paragraph on Replay / About You / Taste Match replaced a flat "no profiling"
  line and wants a legal read** before it is relied on.
- `scripts/serve.mjs` takes `PORT`. Port 4173 is often occupied by another local
  project on this machine, and the Playwright config's `reuseExistingServer`
  would then run the whole suite against the wrong app without complaint.

## The Shop is a page, and Records leads with the shelf

`assets/store.css`, loaded last.

- **The Shop modal is gone.** `#shop-list`, `#shop-balance-val` and the catalogue
  live on `view-rewards` now: a balance hero (`paintShopHero`, `#rw-hero`, which also
  carries the 2× countdown, freezes held and album picks), Daily, Boosts
  (`#store-feat`), Spin, then the Catalogue with category tabs (`#store-cats`,
  `_shopCat`). `openShop()` just goes to the page. This also resolves the old
  "two things called Shop" note. Every buy and equip path is unchanged —
  `doBuy`, `buyCosmetic`, `buyTheme`, `buyBanner`, `buyBoost` — and the handlers
  query the whole view, because boosts are no longer inside the list.
- **Cards preview the real thing**: themes as a tiny app in their colours, flair on
  the real `fl-*` class with your username, frames on the real `pa-wrap fr-*`.
  The deal-in animation runs only when the category changes (`st-enter`), never on
  a purchase re-render.
- **Records (`view-collection`, Yours)** opens on a portrait of the shelf: net worth,
  rated share, your average, collecting since, a value-share bar of the six biggest
  records, and three tiles — most valuable, held longest, grown on you — all read
  from the collection rows and your ratings. Cards are sleeve-first. Standings gets
  a podium for the top three. The header line is blank on Yours because the hero
  already says it.
- `.col-grid > *` has a taller `contain-intrinsic-size` in `store.css` to match the
  new cards; the old 96px hint made the scrollbar jump as skipped cards rendered.

## Navigation, the rating drag, For You's first card, the Spin

`assets/glow.js` and `assets/glow.css`.

- **The account menu is three doors**, not eleven: you (avatar, name → profile),
  People & Grooves, then Settings and Log out. Everything about *you* is a
  **hub tab** on the profile — Profile · Replay · About you · Your music ·
  Achievements · Activity — and People and Grooves share one bar.
  `paintHubTabs(mode)` (called from `setMode` beside `paintCrateTabs`) injects the
  bars exactly the way the Crate's sub-tabs are injected, so no section moved and
  no render function changed. The You bar hides on somebody else's profile.
  Activity is an action in the bar, opening the same drawer it always did.
- **Messages (DMs) were removed from the client (2026-10-14).** The `messages`
  table, `mark_message_read`, and the `messages` branch of `/api/push` (with its
  `pg_net` trigger) are untouched server-side; a stale `/?dm=` push link is
  stripped from the URL and ignored.
- **Profile lists** (`assets/profile2.css`): Top 5, Top 10 and Liked songs are
  disclosure shelves (sleeve strip + count) inside one Lists block with the user's
  own lists. Open/shut is local (`vinall_prof_shelves_v1`); hidden is
  `profiles.hidden_lists` (`'now' | 'alltime' | 'liked' | <list id> | '*'`),
  `..._20261014160000_list_visibility.sql`, **apply by hand**. Before it lands the
  eye reverts and says "not switched on yet". Presentation only — `lists` stays
  publicly readable.
- **`GlowSlider.enhance(input)`** sits on a real `<input type=range>`, which stays
  focusable and remains the source of truth: every drag writes `input.value` and
  fires a genuine `input` event, so existing listeners work unchanged. Pointer
  capture, rAF-coalesced paints on transform/clip-path, rubber-band stretch past
  either end, squash by velocity, a haptic tick per tenth, a spring and a ring on
  release, and `pointercancel` restores the value it started from. Call
  `input._gs.sync()` after setting `.value` from code. **It is For You's
  rating control** (and Your music's); the album sheet keeps the plain range.
  On For You it runs with `axis: true` and `touch-action: pan-y`: a touch waits
  until it has moved — sideways (>6px, more x than y) starts a drag, vertical
  (>10px) is left to the feed, and a tap that never moved sets the score where it
  landed. New cards are enhanced by a MutationObserver on `#fy-feed`. On desktop
  ← / → rate the card in the middle of the feed.
- The album sheet takes **← / →** (Shift for tens) whenever it is open and focus is
  not in a text field. On a phone **Rate Album is pinned above the nav**, and rides
  above the player bar when that is up (`body:has(#player-bar.up)`).
- **For You's first card waited on the slowest of six album lookups.**
  `warmHeads()` awaited `Promise.all`; it now fires them and `albumTracks()`
  shares in-flight requests, so each draw waits only for its own album. Prewarm
  starts ~0.7s after the session settles and immediately on hover/press of the
  tab. The first card's art is `fetchpriority="high"`, cards past the third are
  `loading="lazy"`. The background refresh no longer blanks a feed you can see:
  it builds off-screen, and if you come back before it is ready the old feed and
  its state are restored rather than swapped under you.
- **The Spin** winds up while `wallet_spin` answers: the strip draws back 30px
  (`WIND`, at least `CHARGE_MS` 360ms, so a fast answer still reads as a press),
  the needle and the button charge. Then WAAPI keyframes run 5,000ms: a launch,
  a long deceleration, and a spring — past the winner by `OVER` (19.5px), short
  by `UNDER` (3.9px), onto it. **`JITTER` (36.4px) plus the larger of those stays
  inside half a tile (65px)**, so the needle never points at anything but the
  server's prize — the module reports an issue if the constants ever break it.
  Speed lines ride the fast stretch (one opacity track), the needle flicks per
  tile crossed (one computed-style read per frame), haptics tick on the slow half
  and on release, the window charges for Epic and up in the last ~1.1s. On
  landing: the needle settles, the tile pops, a tier-coloured flare opens
  *behind* the strip where the prize stopped (Rare and up), particles leave the
  tile in tier colours (`TIER_COLORS`), the result pops by tier, and Legendary
  and Mythic glow the screen edges (`.draw-edge`). Common gets six white dots
  and nothing else. A Disc prize counts up to what landed. Reduced motion (system
  or the Settings toggle) keeps the old single transition and none of the above.

## Every minigame has its own move

`assets/play.js` (`window.Play`: `roll`, `flipYear`, `count`) and `assets/play.css`.
All display only — each settles on exactly the value it was given — and all jump
straight to it under reduced motion.

| game | signature |
|---|---|
| Guess the Year | split-flap digits flip **forward** from your guess to the real year, last two digits with an extra lap, slowing as they land |
| Guess the Cover | on a correct answer the record slides out of the sleeve and spins |
| Middle square | the reveal opens like a camera aperture from the crop |
| Tracklist | the list prints line by line; the sleeve drops in on reveal |
| Earworm | the key you typed pops; the winning row hops |
| Daily Drop | "N of M still fit" rolls down like an odometer |
| Higher or Lower | the hidden number counts up into place, then takes the verdict colour |
| Bid Wars | chips left is an odometer |
| Cover Fire | sleeves are dealt each round, the right one flashes, the score rolls |
| Recall | the sleeve pulls into focus on reveal; the live step pulses |

- **The odometer loops forward**: each strip holds two laps of 0-9, so 8 → 1 travels
  8, 9, 0, 1 and never jumps back. Up rolls wrap, down rolls fall straight.
- **Earworm used to replay every past row's flip on every keypress**, because the
  board is rebuilt per key. Only `ewState.fresh` (the row just submitted) animates
  now; `ewState.typed` marks the one cell that pops.
- The win hop uses the independent `translate` property, because the flip already
  owns `transform` and a second animation on it would cancel the flip.
- Cover Fire's deal uses `backwards`, not `both` — the picks hover (trap 12).

## The game cards move

`assets/cards.css`, plus `yearCard()` in `play.js`. Recall, Daily Drop and Bid Wars
already animated; now Earworm's tiles flip through green/amber/grey, Cover Fire's
fan shuffles, the record slides out of Guess the Cover's sleeve, Cover EXTREME's
crop has marching ants (a 12px dash tile moved exactly 12px) and a breathing
square, a now-playing light steps down Tracklist, Higher or Lower's arrows trade,
and **Guess the Year is a real split-flap** (static top/bottom halves plus two
flaps) ticking '84, '85… — only changed digits flip and 99 rolls to 00, and it only
ticks while the card is on screen and the tab is visible. Only children and
pseudo-elements animate, using `translate`/`rotate`/`scale`: `.gc-art` itself owns
the hover lift.

## For You: the card answers the slider

`assets/foryou.css`, plus small hooks in the `ForYou` module and `glow.js`.

- **One colour.** `tintFor()` now uses `albumColor()`, the same function that
  paints the glow pill, so the halo behind the sleeve, the stamp and the Rate
  glow are exactly the slider's colour. `--fy-v` (0–1) carries the score.
- **Depth between songs** is a scroll-driven `view-timeline` per card
  (`--fy`): sleeve `scale`/`opacity`, words `translate`, bed `opacity`.
  Compositor-run, no listener; browsers without it keep the plain snap. It
  animates `scale`/`translate`, never `transform`, because those hold for ever
  and the drag lean and the commit press own `transform` on `.fy-art` (trap 2).
- **Dragging** (`.fy-card:has(.gs-drag)`) lifts the halo and leans the sleeve
  by score. **Rating** plays one beat — press, flare, tray — replacing the
  confetti. A rated sleeve keeps a thin ring in its score colour. There is NO
  score badge on the art: one shipped and the owner rejected it.
- **Momentum:** a FIRST rating moves to the next song after 820ms. A re-rate
  never does; any touch, wheel, non-Enter key or slider move cancels it.
- The clip shows as a 30s line under the sleeve (`.is-playing`), the next two
  sleeves are de-lazied on settle so nothing decodes mid-snap, and desktop
  Enter rates the card in view. Reduced motion keeps the light, drops movement.

## Leaderboards — every minigame, scored and timed by the server

`..._20261014100000_game_leaderboards.sql` (**applied 2026-10-13** via
`supabase db query --linked -f`), `assets/boards.js` (`window.Boards`) and
`assets/boards.css`. Replaces the old speed board: `leaderboard_times` and
`Cloud.submitLeaderboardTime` are left in place and no longer written.

- **The server owns the clock and the score.** `game_start` stamps the run;
  `game_finish` measures elapsed against it and calls `game_score`. The browser
  sends only what happened (`correct`, `guesses`, `streak`…), never a number to
  rank — except Cover Fire, whose in-round score is held to ≤ 4,200 and ≤ 600 a
  right answer, as `blitz_submit` already did. Recall's daily score comes from
  `recall_results`; Higher or Lower's points are recomputed from the streak.
- **Integrity:** a run finishes once (`already_finished`), a new non-daily run
  voids any open one (no starting ten and filing the best), dailies are unique
  per `(user, game, mode, day)` and their clock resumes from first sight, 60
  starts an hour per game, per-game "too fast" floors, a max duration. A
  rejected run is kept as `void` with the reason in `detail`.
- **Correctness is still client-reported** for games whose questions are built
  in the browser (the five-round artist games, Drop, Earworm, Cover Fire). Same
  posture as every other minigame; nothing here pays Discs.
- **Scoring, per kind of game** (all in `game_score`, guards assert it):
  five-round artist games — 1,000 a right round (Year: 700 within one),
  speed ≤ 300 per RIGHT round vs a par, × game difficulty, × a pool factor
  (`0.55 + 0.45·ln(pool)/ln 20`, capped at 1) so the all-artists board does not
  favour small discographies. Drop/Earworm — guesses decide (1,000 each), time
  adds ≤ 500/400, so it only breaks ties. HL — the game's own multiplier sum.
- **Boards** are `game_bests` rows, one per (game, mode, artist_key, day,
  user): artist games write their artist board and `'*'`; dailies write the
  day and `day = -1` ("best day"). Reads are `game_board` (index range, top
  50, your rank by count) and `game_board_artists` for the search box. Friends
  = people you follow, plus you. Not boarded, deliberately: Earworm Unlimited
  and HL "Your ratings" (your own crate), Cover Fire head-to-heads, Bid Wars.
- `game_spec()` is the list of boards; `Boards.GAMES` mirrors it for display.
  Change one, change the other.
- Each game mounts `Boards.clock` in a `.gb-clock-row` and puts the results card
  (`Boards.result`) in a slot on its end screen. Drop and Earworm rebuild their
  end screens, so they re-paint the cached result with `Boards.paint`.
- Known limits: HL streams ranks across different crates (a bigger crate allows
  a longer run); the pool factor trusts the client's pool size.

## More themes, and Shop previews drawn on you (2026-10-14)

`assets/themes2.css` (loaded after store.css) adds eight themes — Reel to Reel,
Deep Canopy, Chrome Frost, Soul Train, Hard Bop, Midnight Velvet, Vapor Sunset,
Strobe — priced 12,000–35,000 by `..._20261014150000_more_themes.sql`
(**apply by hand**; until then the cards render and `wallet_buy` refuses the
key). Same contract as the originals: tokens and a body texture only, no
`--font-display`, no `--c-*`, no score colours, no motion. `--text-dim` is
>= 6.9:1 against `--surface-2/3` in all eight.

Theme, flair and frame previews use the signed-in name and photo from
`Wallet.get().username / avatar_url`, which `load()` takes off the profile row
it already fetches and `Cloud.saveProfile` refreshes via `Wallet.noteProfile`.
No card fetches anything. Signed out or no photo: the initial in a gradient
circle, which also sits under the photo so a broken image leaves the letter.

## For You comments (song_comments)

`assets/comments.js` (`window.SongComments`), `assets/comments.css`,
`..._20261014140000_song_comments.sql`. **Apply by hand**; until then the sheet
says "Not switched on yet" and the card shows no count.

- **One thread per song, keyed by the feed's `skey`** (artist|title), not by an
  id — trap 4. **Comments belong to the song, never to a second of it**
  (2026-10-20): the audio is a 30-second preview, so a pin at 0:14 pointed at a
  moment most people never hear. The playhead bubbles, the faces along the
  sleeve, the Timeline sort and the composer's pin chip are gone; the client
  always sends `p_at_ms: null` and no longer selects `at_ms`. The column and
  old rows are untouched (no migration). The card shows the thread's best
  comment (most liked, not hidden) as one line under the sleeve, `.fy-peek`,
  absolutely placed so its arrival moves nothing; tapping it opens the sheet.
- **The server is the safeguard.** No insert/update policy (guarded); only
  `song_comment_add()` writes: 2–280 chars, whitespace collapsed, control chars
  stripped, slurs/targeted abuse refused (folded and squashed, so `f@gg0t`
  is caught), links refused, 10+ repeated chars refused, 4/minute and 60/day,
  same text twice in 24h refused. The client mirrors the obvious rules only to
  answer instantly. Strong swearing is SOFTENED on display (`f••••`), not
  refused — lyrics get quoted. Verified in a rolled-back transaction.
- Likes: `song_comment_likes`, own rows only, not on your own comment, the
  count moved only by a definer trigger. Reports go through the existing
  `openReport('comment', 'sc:<id>')`; three distinct reporters hide a comment
  (`song_comment_autohide` on `reports`, wrapped so it can never block a report).
  Blocks are filtered client-side after `loadBlocks()`. Deleted accounts
  cascade; a missing profile renders as "deleted account".
- Everything user-written reaches the DOM through `esc()` or `textContent`.
  `ask()` takes HTML, so the delete confirm escapes the quoted body.
- The sheet is a `.modal` at z 198 so `ask()` and the report sheet (200) sit
  above it, and it is light enough that the record stays visible and playing.

The glow: `.fy-glow` is a second copy of the sleeve behind the art, blurred and
saturated, turning (`rotate`) and breathing (`scale`) while the clip plays —
independent properties so neither replaces the other or the drag's
`transform` (trap 2). Reduced motion keeps the light and drops the movement.

## The seven-day ladder, third shape

`..._20261014170000_login_ladder_v3.sql` (**apply by hand**), `assets/ladder.css`,
the Rewards module (`rewardFor`, `LADDER`), `Wallet.dailyLogin`.

| day | week one of a run | every week after |
|---|---|---|
| 1–4 | 1,500 / 2,000 / 2,500 / 3,000 | same |
| 5 | **VINALL Wrapped** — sets `profiles.replay_unlocked` | I GOT TOO MUCH PROFIT tag (10,000 if owned) |
| 6 | 25,000 | 25,000 |
| 7 | album pick + **IT'S VIRJI ISN'T IT** | **???** mystery box, rolled server-side |

- The week is `v_cycle = (login_streak - 1) / 7`; a broken run starts at week one
  again, Wrapped included (harmless: already unlocked).
- `granted {kind,label,tag,picks,discs}` comes back and the client celebrates
  exactly that. The box: 40% 15k · 25% 30k · 15% a record · 12% an unowned
  shop tag · 6% 60k · 2% three records.
- **`virji` is not a `shop_items` row on purpose** (guarded): not buyable, not in
  the Draw's tag pool. `TAGS.virji.exclusive` makes the Shop row read "Not for
  sale" for anybody who has not earned it.
- `replay_unlocked` is pinned by its own trigger (`pin_replay_unlocked`, keyed
  on `current_user`), not by re-declaring `pin_profile_economy`. Accounts with
  `login_best >= 5` were back-unlocked.
- **`window.ReplayGate`** (`unlocked()`, `progress()`) is the one place Replay's
  lock is decided. Absent column → open, so nothing locks before the migration;
  wallet not loaded yet → locked, and `vinall:replay-gate` fires on load/change.
- The economy moved: a first week is now 34,500 Discs + a record + Replay (was
  18,000 + a record), and day six alone is 25,000. Asked for explicitly.

## Artist Charades and Music Passport (2026-10-14)

**Artist Charades** — `assets/charades.js` / `charades.css`, `#charades-card` under
a Party label in the Arcade, `charades` in `GAME_LABELS`. Pass-the-phone, two equal
teams, **60-second turns** (`TURN_MS`), +1 / Skip / −1, rounds or first-to, sudden
death on a tie, a round ends only when both teams have had a turn. The pool's
level is how hard a NAME is to act (1 picture / 2 sounds-like / 3 needs a plan),
never obscurity. **The pool is curated for a room, not for completeness**
(2026-10-20, ~200 names): chart regulars and household names a mixed UK group
would shout; specialist picks (Kraftwerk, Sleaford Mods, Peggy Gou…) were cut.
A new name has to pass "would most of the room get it once acted?".
Live game mirrored to sessionStorage (`vinall_charades_live`) so Back, a lock
screen or a reload resumes it; players and settings in `vinall_charades_v1`.
`.cz` is a `.modal` at z 199 so `ask()` sits above it. Pays no Discs, on purpose.

**Music Passport** — `view-passport` (hub tab after About you, teasers on the
profile and About you), `assets/passport-core.js` (pure; `node
scripts/passport.selfcheck.mjs`, in `npm run check`), `assets/passport.js`,
`assets/passport.css`, `assets/passport-world.json` (Natural Earth 1:50m,
pre-projected Equal Earth, built by `scripts/passport/world.mjs`) and
`assets/passport-seed.json` (built by `scripts/passport/seed.mjs`).
- **Origins come from MusicBrainz, never a guess**: `country`, or `area` when it is
  a Country; exact name or alias only; two equal matches in two countries are
  settled by a rated record's release group or left unplaced (and listed).
- Browser asks MusicBrainz directly (CORS `*`) at 1 req/1.1s, cached for good in
  `vinall_origins_v1` (public facts, survives account switch); misses retried
  after 30 days. The seed carries common artists so the map lights at once.
- "Where next" artists ship only if the seed script's MusicBrainz lookup places
  them in that country — it dropped e.g. Rihanna (MB: US) from Barbados.
- Seen stamps: `crate_passport_v1`, merged never replaced (trap 9), local only.
- Windows has no flag emoji: `flag()` draws a code badge there.
## Themes: the identity hues follow the skin (2026-10-14)

Reported as blue buttons and pink net-worth figures under a green theme. The cause was the
rule above that `--c-*` were fixed neons: the Shop's section colour was `--c-blue`, the
Records net worth is `var(--section)` = `--c-pink`, the stat tiles cycled the neons, and the
arcade cards and game sheets sat on a hardcoded violet-black.

- **`--hue-1..7` on `:root`** are the identity slots (cyan/violet/pink/lime/blue plus a warm
  and a cool extra for game cards). `--c-*` are `var(--hue-N)` and their `-dim`s are
  `color-mix` 13%. **Every theme block sets all seven in its own family** (Canopy: leaf, moss,
  brass, emerald, teal). Classic's values are the old neons, so nothing moved there. Slots keep
  each destination distinct inside a skin; `--red/--yellow/--green` stay fixed.
- **Chrome tokens on `:root`**: `--accent`, `--accent-ink`, `--btn-bg`/`--btn-ink`
  (`.btn-primary`, Shop category tabs), `--hl`, `--glow`, `--focus-ring`, `--card-ground`,
  `--sheet-ground`, `--stat-1..6` (stat tiles). All derive from `--gold`/`--accent-2`/`--hue-*`,
  so a theme only sets those and the surfaces. **Do not put a var that reads `--section` in
  `:root`** — a custom property resolves where it is declared, so it would freeze at Home's gold.
- The 48 `rgba(245,200,66,…)` gold literals in the main stylesheet are
  `color-mix(in srgb, var(--gold) N%, transparent)` now; the celebrate/onboarding gold sweeps,
  `boards.js` game hues, `games.css` card/sheet grounds, `ladder.css` wraps, `glow.css` default
  and the confetti palette read tokens. Canvas inks (`DitherField`) keep hex — canvas has no vars.
- `positionNavIndicator()` copies a hue off the active button as a value, so `applyTheme()`
  re-runs it.
- **Consolidation.** Reel to Reel was Soul Train with sharper corners — the fourth warm-gold
  skin. It is `retired: true` in `THEMES`: hidden from the Shop and onboarding unless owned or
  equipped, `buyTheme` refuses it, and `[data-theme="reel"]` is aliased onto Soul Train's block
  in `themes2.css`. Its `shop_items` row is untouched (no migration). Citrus is lime-led now
  (lime + blood orange) and Cassette's secondary is tape-label coral, because blue made it
  Chrome Frost's twin. Sundown, VHS, Bone, Neon, Citrus and Cassette gained grounds that keep
  `--section-dim` as their first layer.
- **Theme shop**: no descriptions, a 156px-min grid, 4:3 previews. The mini app carries
  `data-theme="<key>"` so the theme's own token block paints it (including a strip of its five
  hues); `.sw-th[data-theme="classic"]` restates the `:root` values because Classic has no block.

## Safety, age and moderation (2026-10-14)

`assets/safety.js` and `..._20261015200000_launch_safety_and_moderation.sql`
(**apply by hand, after 20261015100000**). See `LAUNCH-FIXES.md`.

- **Age**: `AgeCheck.ensure(u)` asks once per account (auth `user_metadata.age_band`:
  `under13` | `13-17` | `adult`), after sign-in so Apple/Google sign-in is covered.
  Under 13 is signed out. 13–17 starts `ratings_visibility = 'friends'`. Only the
  band is kept. Not a `.modal` (Back must not dismiss it). Onboarding waits on it.
- **Non-public ratings never reach `crate_feed`**: `postToFeed` and `tellFollowers`
  skip, `saveProfile` deletes your feed rows on leaving public, and the
  `crate_feed_guard` trigger refuses them and stamps the real username/avatar.
- **Text filter**: `is_abusive_text()` (server) and `hasSlur` (client) fold
  accents/leetspeak and match WORDS. Never go back to substring matching: it
  rejected "Scunthorpe". Feed notes are blanked, not refused, so a bulk import
  cannot fail on one row.
- **Reports**: any `[data-report]` button (kind, `data-rid`, `data-ruid`,
  `data-rlabel`) is handled by one capture-phase listener. Album comments are
  `fc:<id>`, song comments `sc:<id>`, reviews/feed posts the `crate_feed` id.
  Admins work the queue on their own profile (`ModQueue`, `admin_reports`,
  `admin_resolve`); suspension sets `auth.users.banned_until` and drops sessions
  (an access token lives up to an hour).
- **Album comments** use `feed_comments.album_id`; `feed_id` is a uuid FK to
  `crate_feed` and `album:<id>` never fitted it.
- **YouTube** loads nothing until `vinall_yt_ok` consent; `/api/youtube` needs a session.

### UK compliance pass (2026-10-15)

The DPIA and the Online Safety Act assessments live in `compliance/`, which is
**gitignored on purpose**: this repo is public. Never force-add it.

- **Admin:** Ben's own account (`ben.e.wild@icloud.com`) is `is_admin`; the two test
  accounts (`vinall.support@gmail.com`, `spam30491@gmail.com`) are not.
  `scripts/verify-ratings-privacy.mjs --accounts` prompts for their passwords
  (masked, paste-safe) and restores both accounts exactly.
- **The queue** (`ModQueue` in `assets/safety.js`, top of the admin's own profile):
  safety reasons first (`URGENT` regex: child safety, meet up/personal details,
  threats, self-harm, illegal, sexual) with a 24h target, everything else 48h,
  overdue flags, the reported photo shown, and Open/Actioned/Dismissed tabs.
  Removing a profile **deletes the avatar files**: `admin_resolve` only clears
  `avatar_url`, so the queue then POSTs `{moderate:'avatar', user}` to
  `/api/delete-account`, which checks `is_admin()` **as the caller** before using
  the service role. It is there because Hobby caps routes at twelve (trap 11).
- **`push_fanout()` broke every notification insert from 3 Oct 2026** (it read
  `new.recipient_id` on `notifications`; PL/pgSQL resolves the field even on the
  untaken branch). That silently killed follow alerts and game turns, and made
  every `admin_resolve` fail. Fixed by `20261016110000_fix_push_fanout.sql` (applied 15 Oct).
  **A trigger shared by two tables must not name a column only one of them has.**
- **User-written notifications were a second DM channel:** the insert policy only
  checks `actor_id = auth.uid()`. `20261016120000` adds an INVOKER guard (five
  client types; blocks via `can_message`; real username, avatar and groove name;
  item text capped at 120 and filtered; 60/hour) plus admin report alerts and
  pg_cron retention (`analytics_events` 13 months, `client_errors` 90 days, both
  stated in privacy v1.5). Applied 15 Oct. `api/push.js` shows the actor's real name.
- **VINALL is operated by Excus Ltd** (company no. 17517058), the data controller and Online Safety Act provider. The director signs off company-level matters; Ben is the day-to-day admin. Terms and privacy are **v1.6**, and both name the company. Report reasons include "Asking to meet up or for
  personal details"; safety reports signpost Childline, Samaritans and 999.
  YouTube search uses `safeSearch: 'strict'`.
- Birth year: the question is gone, the values are deleted, and
  `profiles_birth_year_unused` keeps the column empty. DMs: there is no insert policy
  on `messages` (`20261016100000`).

## Scalability pass (2026-10-23)

From a production `pg_stat_statements` read plus local load counts. None of it changes
what a user sees.

- **`?v=` assets are cached for good.** `vercel.json` sends `immutable` for any `/assets/`
  URL carrying `?v=`, and `sw.js` (now `vinall-v7`) serves a cached `?v=` file with no
  network request, pruning older builds of the same path. Measured locally: 46 → 11
  server requests per warm load. **Edit an asset → bump its `?v=`**, or nobody who has the
  old one ever gets it. `traps.mjs` (`asset-version`) now fails a push that forgets; it had
  happened in 6 of the previous 74 asset edits. Unversioned media keeps the old
  serve-then-refresh behaviour.
- **Taste match** (`fetchScoresByUsers`) keeps each person's library for 10 minutes, shares
  in-flight fetches, only caches complete libraries, and pages ordered on
  `(user_id, album_id)`.
- **Notification dot**: an unforced refresh within 30s of the last (same account) is
  skipped; opening the panel forces one. The 60s poll is unchanged.
- **`app_state`**: `pushKey` skips a blob identical to what the cloud last held.
- **Analytics**: `track()` queues and sends one insert per ~4s (or on hide / logout); a
  refused batch is resent row by row.
- **Ratings RLS**: `..._20261023180000_ratings_rls_consolidate.sql` — **NOT APPLIED**.
  Same rules, four policies instead of six, `auth.uid()` wrapped.
  `scripts/rls.selfcheck.mjs` proves old and new agree on 1,248 read/write outcomes.

## Performance pass (2026-10-14) — For You's first card, and setMode's forced layouts

Measured with Playwright + Edge at 390×844, CDP CPU throttle 4×, `/api` proxied
to production. Logged out, For You's first card went from **~13.4s to ~0.5s**
(first sleeve decoded ~13.7s → ~0.8s) and a reload straight to For You from
~13s to ~0.25s. Requests on opening it: 23 → 6.

- **The catalogue queue ran ONE request at a time.** `_spPump` awaited each
  `_spExec` before starting the next, so every `Promise.all` over
  discographies was serial (0.5–1.7s each). It runs four in flight now
  (`SP_CONC`); the rate is still held by `SP_GAP` between starts, which is now
  *reserved* (`_spLast = at`) so concurrent jobs cannot start together, and a
  429 still pauses everything.
- **The community pool was always empty.** `Cloud.fetchTrending()` returns
  `{id, name, artist, art, avg}`; For You read `album_id`/`album_name`…, every
  row failed `add()`, and logged out the feed fell through to the chart chain
  for its first card. Both shapes are read now, in `remotePools` and
  `expand()` step 2.
- `expand()` used `spotifyFetch` (no cache, no in-flight sharing) and awaited
  ALL eight chart discographies (step 3) or TWENTY one-by-one (step 1) before
  adding anything. `discography()` goes through `spotifyGet` (a day's cache,
  same path shape as `remotePools`), `landFirst()` resolves when the first
  source adds records and lets the rest land behind it, and `chartArtists()`
  keeps the public chart for six hours (`fy_chart_v1`). With no local pools the
  chart is asked for alongside the community fetch, unless Data Saver is on.
- `albumTracks` shares one `/api/preview` request per artist+album NAME
  (editions carry different ids and the route is asked by name — three
  identical requests were measured); each id still gets its own song list.
- `warmHeads(count)` warms in MIX order and sized to the batch — it used to
  fire eight lookups (including the `pushed` pool For You never draws from)
  for a first page of two.
- **The stash** (`crate_fy_stash_v1`): on leave/pagehide/hidden, up to four
  cards AFTER the furthest one reached are written down — metadata only,
  **never a clip url** (signed, ~10 min). The next build paints them in the
  same frame and builds the real feed behind. Taken (removed) on use, refused
  unless stamped with the same user id (`'anon'` logged out), 48h TTL, and
  under `crate_` so `claimLocalState`/logout wipe it. These songs were marked
  seen when dealt and were never reached — that is why they may come back
  exactly once. `render()` also rebuilds a feed built for a different owner.
- Bed and halo are blurred, so they take `thumb(art, 120)`; the sleeve takes
  500/750/1000 by devicePixelRatio (it is never wider than 460 CSS px). Three
  1000² decodes per card became one sized decode and two tiny ones.
- **Boot awaited `/api/app-token` before `Cloud.init()`.** No catalogue call
  uses that token any more; it is fetched on demand by `getAnyToken()`.
- **setMode forced layout synchronously.** `positionNavIndicator()` (and the
  hub-tab scroll) read geometry right after the `display` swap and BEFORE the
  view's render mutated it, so every switch laid out twice; the CPU profile put
  ~80% of setMode in that call. Both reads run in the next rAF now. Synchronous
  time in the nav handler fell e.g. Crate 145→8ms, Games 150→40ms, Profile
  30→10ms at 4× throttle; click-to-frame is unchanged (the one real layout
  still happens in the frame) — this is input responsiveness, not paint.
- `renderCrate` appended a card then read its footer's height, per card — one
  forced layout each. It appends all, then reads all.

Not changed, and why: startup is dominated by style recalc/layout/text shaping
of a 286KB stylesheet (4,450 rules) and the splash animations, not by JS (JS
self-time on load is well under a second at 4×). That is a CSS job.

## Final polish pass (2026-10-20)

- **Login is a screen.** `body:has(#auth-modal.open)` hides `.wrap` and friends, the
  overlay is opaque, and with a keyboard up every sheet's overlay keeps `inset: 0`
  and is lifted by `padding-bottom: var(--kb)` (was pinned to the visual viewport,
  which let iOS show the live app under the login). `assets/interactions.css`.
- **For You remembers spent records** (`crate_fy_spent_v1`, 30 days): a record whose
  songs are all rated/served is skipped without a `/api/preview` fetch, and the next
  four in a pool are fetched alongside. Heavy-account first card: 8.06s → 0.83s
  (measured, 30-record crate, 25 spent). A fetch failure never marks a record spent.
  Away-rebuild threshold is 15 minutes, not 10s.
- **Profile paints from a session cache** (`_profCache`), revalidates behind and
  redraws only on a change; `saveProfile/follow/unfollow/saveList/deleteList` bust it.
- **Replay gate remembers per account** (`crate_replay_gate_v1`); `ReplayGate.known()`
  stops the wallet's arrival reading as a fresh unlock on every launch.
- The Draw's needle never moves. Crate grid: no `content-visibility` and no `cardIn`
  past card 12 on touch (both blanked cards on a fling). Status-bar scrim on `body::before`.
- Onboarding: needle-drop welcome, Recall hype, a payoff with the real score and the
  Endless-board rank (the tutorial round files on `endless` via `boardMode`), and a
  `finale` step. `window.RecallLast` carries the last filed run.
- Your music's Songs tab is a snap feed (`#ymf`) with 30s previews and 1–10 taps.
- `assets/discover.js` + `discover.css`: one "check it out" prompt a session, 18h apart,
  each once ever, retired by use. The native reminder opt-in is one of them.
- Reminders now schedule tomorrow's Recall/streak when today is done, plus a 3-day
  return nudge (`RETURN_ID 8803`).

## Feel-good polish (2026-10-21)

- **Recall has no time limit.** The ten seconds are the most AUDIO you can hear (1/3/5/10s);
  a wrong guess at 10s, or giving up, is the miss. Score = `SCORES[step] × (0.5 + 0.5 ×
  (1 − min(elapsed, 30s)/30s))`, so hearing less and naming faster both pay. The meter under
  the deck shows what naming it now would score. `Recall.points` ↔ `recall_points()` in
  `..._20261021100000_recall_heard_and_speed.sql` (**apply by hand**; until then the server
  still refuses answers past 10.5s of real time and the client reports the mismatch).
- **Levels**: step is `1,500 × L^1.6` (`..._20261021110000_level_curve.sql`, **apply by hand**;
  mirrors `xpStep` in the Wallet). First session ≈ 3, a week ≈ 8, a month ≈ 14. Existing
  accounts keep their level via `profiles.level_floor` and the `zz_level_floor_trg` trigger.
  `levelUp(level, from)` counts through every level gained and merges overlapping pops.
- **Sound** is `assets/sound.js` (`window.Sfx`). **Superseded 2026-10-27** — see
  **Sound, haptics and the audio session**: `buzz()` no longer plays sound.
- **The player keeps two albums**: `shown` (the open page) and `album` (what is playing).
  Opening a record while a song plays used to swap the bar's sleeve and next/prev.
- **Singles** (≤3 tracks, ≤25 min — `isSingle`) open the album route as a song page
  (`paintSingle`, `.is-single`): preview, 1–10 drag, album furniture hidden.
- **Album score**: GlowSlider over 1–100 plus −/+ steppers (hold to run) in `assets/glow.js`.
- **For You slider**: the axis is claimed on the first touchmove by cancelling it, so a
  sideways drag can no longer be stolen by the feed. Vertical swipes from the slider still scroll.
- **Tutorial** is six beats: welcome, username, one album, one song (with preview), a real
  Recall round, finale. Old saved step indexes are migrated (`migrate()` in Onboard).
- **Discovery** (`assets/discover.js`): contextual prompts (reward waiting, game unlocked,
  milestone ≤3 away, today's Recall) before introductions; side-docked, tucks into an edge tab.
  New accounts get up to three a session. `window.UnlockGates` exposes the gate table.

## Pre-submission pass (2026-10-21)

- **Splash.** The tagline is "Best with sound on" with a headphones glyph. The
  black dot in the middle of the disc was `.splash-bloom`: a 2px box whose glow
  is a box-shadow, and a box-shadow never paints inside its own box. It is
  filled now. The flying record had no edge, so on the dark app it vanished and
  the hand-off read as a fade plus a ring; it carries a gold rim and its label
  warms to the header mark's gold. GO answers on `pointerdown`, pops on click
  and holds a three-dot loading state until the flight starts. A header mark
  with no box falls back to the fade.
- **Levels.** `applyWallet` only fires `levelUp` once `load()` has run. Before
  that `state.level` is the default 1, so an award landing first (the daily
  login on every load) read a level-200 account as climbing 1 -> 200 with a
  rising pitch per tick (`note(203)`). Big jumps count their last six levels
  and `levelTick` pitch is capped.
- **Class collision.** `.pl-strip` was both the odometer's digit strip
  (play.css) and the profile shelf's sleeve strip (profile2.css, loaded later,
  `display:flex`), so every odometer — Bid Wars chips, Drop, Cover Fire — laid
  its digits out sideways. The shelf's is `.pls-strip`. Prefix new classes.
- **/api/preview.** Deezer answers a rate limit with HTTP 200 and an `error`
  body; the route read it as "no preview" and edge-cached the miss for a day,
  and its catch-all returned 200 + empty tracks. `dz()` throws on `j.error` and
  failures are 502 `no-store`. The client resolver treats an error body as an
  error, retries transport failures twice (0.5s, 1.5s) and cuts a request at 9s.
- **Recall "could not reach the audio".** A superseded play (double tap, or
  Hear 3s while 1s loads) resolves `false` in VinalAudio and Recall called that
  a network failure. `hearTok` ignores superseded presses; every Recall stop
  bumps it. `--app-h` (visualViewport height) sizes the sleeve, and
  `body.kb-up` shrinks it to 96px; in the native app `kb-up` comes from the
  Capacitor keyboard events because the webview resizes and `--kb` reads 0.
- **For You.** Rating never moves the feed. A clip that ends replays on the
  same card (only while For You is on screen and no sheet is open).
- **Higher or Lower.** `/api/album-streams?albums=` answers from `album_plays`
  (14 days) first and values the rest four at a time, writing new totals back.
  It used to cold-scrape kworb for all twelve albums in series.
- **Market.** `buy()` reads the record from what the grid drew (`_shown`), so a
  record from the "rated but not in the pool" backfill no longer lands on the
  shelf as "Unknown". The price sweep never rewrites "Rate to unlock" into a
  dead Buy. Pick buttons are drawn disabled while pricing (no card growth).
  After a purchase `syncGrid()` re-applies affordability, picks and the chip;
  "already own" marks the card owned and re-reads the shelf; searches are
  tokened; a failed sell restores its label.
- **Lists.** Hide all hides each list by key (an old `'*'` is expanded for the
  owner), so lists can be switched back on one at a time. The 2/3/4 column
  choice rides `hidden_lists` as one `cols:N` entry — no migration.
- **Native feel.** Viewport is `maximum-scale=1, user-scalable=no` (owner's
  launch call) and `gesturestart` is refused; images never drag or show the
  long-press menu; `html, body { overflow-x: clip; overscroll-behavior: none }`.
  Two-column grids are `repeat(2, minmax(0, 1fr))` — `1fr 1fr` let a long
  Cover Fire title widen the sheet. `scripts/tests/overflow.spec.mjs` checks
  every view and game sheet at 375px.
- Earworm shows the artist from the start (no Reveal). Guess the Cover's
  sleeve never moves. Today's album covers play the record's opening track.
- **Audio engine.** `cut()`'s 72ms fade is tokened (`fadeIv`, cleared by
  `halt()`): `'end'` fires right after `cut()`, and a listener starting the next
  clip (For You's loop, Choice's play-all) had it paused by the old fade.
  `hardStop` is armed once playback has started, from `currentTime`, not at
  resolve time. A caller that supplies `opts.clip` gets `false` on failure,
  never a by-name retry. Crate/Today preview `stop()` only stops audio they
  started (setMode calls them on every view change). Your music's song feed
  loops and no longer advances on rating; Replay's preview stops on a no-clip.
- **Auth.** `onAuthStateChange` handles `SIGNED_OUT` (another tab, suspension)
  with the local half of `logout()`, and a `SIGNED_IN` for a different user
  re-runs `onAuthed` — only after `authInitDone`. A completed password reset
  calls `onAuthed`. `Wallet.load()` drops its result if the account changed
  while it was in flight. `_profCache` is cleared on logout and account change.
- **Games.** Closing Cover Fire mid Today's Ten / head-to-head files the run
  (the next-round timer is tracked in `nextT` and cleared). Closing Higher or
  Lower mid-run ends it (Go used to stay dead). Bid Wars ignores a second
  Lock tap within 400ms. Earworm's keydown ignores fields and sheets above it.
  The tracklist round ignores a late fetch for a previous round. A lost Drop
  still counts as played. `scripts/tests/prelaunch.spec.mjs` covers the
  odometer, Earworm, For You not advancing and the pre-load level-up.

## Liked songs, Drop clues, one-guess Earworm (2026-10-24)

- **Liked songs** are VINALL's own: `crate_liked_songs_v1` (SYNC_KEYS, per-item
  merge), never sent to Spotify or Deezer. **An unlike is a tombstone**
  (`{off: true, savedAt}`), because a deleted key came back from the other
  device's union merge. `loadLikedSongs()` is live likes only; writers use
  `loadLikedRaw()`. `likedSongHas(id, name, artist)` also matches by folded
  title + first artist, so For You's `artist|title` key and an album page's
  track id are one like (trap 4). The Crate has a **Liked** sub-tab
  (`view-liked`, in `views`, `CRATE_GROUP` and the Crate TABS), drawn by
  `assets/liked.js`, whose `LikedSongs.heart()` is the heart on Crate song rows.
- **The reminder** is a Discover prompt added by `liked.js`: 3+ likes, list not
  opened for 14 days (`crate_liked_seen_v1`), one instance per 21 days, off for
  good after two dismissals — inside Discover's own once-a-session cap.
- **Daily Drop** gives a clue after every wrong guess (`cluesFor`), broad to
  narrow, skipping anything the tiles already answered, title rung last.
  Scoring and the board are untouched.
- **Earworm is one guess a round** with Skip. Daily: today's record, one go,
  the streak is days in a row (`crate_earworm_v2.days`, SYNC_KEYS, the earlier
  answer wins a merge, so a second device is not a second guess). Endless:
  sudden death, `100 + 10/letter` × a tenth per record in a row (max 2×).
  The server board still gets `{guesses: 1, solved}`; no migration.
- Tests: `scripts/tests/features.spec.mjs`. `window.__vinallTest` (set by the
  fixtures) exposes the day's answers to the suite only.
- **Crate Minimal view** (2026-10-24): a View control beside Size on Albums
  (`#albums-view`, `setAlbumView`). Same markup, CSS decides
  (`#albums-grid[data-view="minimal"]` in `assets/crate.css`): cover plus one
  small score, no body, badge or "/100" — so delete lives in Standard view and
  on the album page. `crate_album_view` is stored as JSON (`"minimal"`) because
  the app_state sync JSON-parses every value; `crate_album_size` is stored raw
  and therefore never actually syncs. The switch is a View Transition over the
  on-screen cards (max 36) plus the nav and player bar, named so they stay on
  top; the root does not crossfade.

## Collection pricing, the album sheet, the Home Replay bar (2026-10-26)

- **"Cannot be priced" had two real causes, both server-side.** (1) `normTitle` only
  stripped a remaster tag straight after the dash, and kworb lists Prince as
  "When Doves Cry - 2015 Paisley Park Remaster": Purple Rain matched 1 of 9. It now
  strips a version tail after a spaced dash, and `artistStreamTable` keeps a `base`
  map (title before " - ") as a fallback (Rumours went 64% → 11/11). (2) Artists
  missing from Wikidata (Malcolm Todd) rely on MusicBrainz, which rate-limits shared
  Vercel egress; a 503 was cached as "no Spotify id" and shown as a permanent
  "cannot be priced". `getJsonT` throws `Transient` on 429/5xx/timeouts, failures are
  never cached, and `valueAlbum` returns `transient: true` → the card says "price
  unavailable just now" with a Retry, and retries once by itself after 12s.
- **`priceAlbum()` in `collection-buy.js` is the one price** for the card
  (`/api/collection-prices` POST) and the till: fresh cache → valuation → on an
  outage, the last valuation ever made (stream totals only rise) → else no price.
  The buy route refuses without a price (503 transient / 400 real) and with **409
  if the price is above `expect`** (the card's number) — nothing is charged.
  POST takes `albums: [{id, name, artist}]` so a legacy id nobody posted can be
  found by name. `node scripts/collection.selfcheck.mjs` (in `npm run check`).
- **Client:** collection caches are per account (`own()`); a failed shelf read is
  `_mineOk = false` and pauses buying (it used to read as "owns nothing" and show Buy
  on owned records); the Market re-reads the shelf when it is >30s old; owned cards
  on the Market show what you paid; `vinall:wallet` (dispatched by `Wallet.load` and
  `applyWallet`) re-syncs Buy buttons.
- **The wallet now loads itself.** A restored session can run `onAuthed` while the
  page is still parsing, before the Wallet script exists, and the boot load was
  skipped — balance 0, every Buy "Not enough Discs". The Wallet module loads on
  definition if signed in, and again on `Cloud.ready`.
- **Album sheet** (`#albumpage-modal`, `assets/albumpage.css`): square sleeve on a
  blurred bed, close button on its own layer (it used to paint under the banner),
  average + your score + spread, no nested scrollers, sticky composer at 16px.
  Ratings are read by id AND exact name+artist (trap 4).
- **Home:** the Replay hero card is a one-line `.rp-door` bar beside the teaser
  (`.rp-bar` was already the story's progress bar — prefix new classes). Locked it
  opens the Replay page; unlocked it plays the year.
- Default theme `classic` displays as **Vinall** (client name only; the
  `shop_items` row still says Crate and is not shown anywhere).
- `scripts/tests/collection.spec.mjs` covers the Market, the paused shelf, Home and
  the album sheet. On this Mac run Chromium with
  `CHROME_PATH=$PWD/.browsers/chromium_headless_shell-1248/chrome-headless-shell-mac-arm64/chrome-headless-shell`.

## Sound, haptics and the audio session (2026-10-27, Phase 1)

- **`buzz(kind)` is haptics only.** Kinds by meaning: `select` (detents: slider
  tenths, nav, the Draw's ticks, level counts), `tap`, `soft` (a limit), `press`
  (slider released), `good`, `warn`, `bad`, `big`. Native goes to the local
  **`VinallNative`** plugin (prepared UIKit generators, soft/rigid, selection), else
  `@capacitor/haptics`, else `navigator.vibrate`. The second `silent` argument is
  ignored now.
- **Six sounds, each asked for by name**: `rate` (saveAlbum/saveSong), `correct`/`fail`
  (game answers: Recall, Earworm, Drop, Higher or Lower, Cover Fire, the five-round
  game), `discs` (claims only: `payoutFrom`, the daily ladder — never on a balance
  change), `celebrate` (`celebrate()`, Draw Legendary/Mythic), `levelUp`. Taps,
  ticks, sheet opens, prompts and level ticks are silent. The voices are still
  synthesised placeholders; Phase 2 swaps in recorded foley with the same names.
- **The silent switch.** WebKit picks its own audio category and picked
  `MediaPlayback` (ignores the ringer) whenever any `<audio>` element existed, so
  every effect bypassed silent mode. `AudioMode` (sound.js) sets
  `navigator.audioSession.type`: `ambient` at idle, `playback` from the moment a real
  `<audio>` plays (hooked `HTMLMediaElement.prototype.play`, before the first sample),
  back to `ambient` 2.5s after the last stops (it was 30s, which held every effect
  back for half a minute after a preview), never while the page is hidden. The
  silent `data:audio` unlock clips never claim it (`prime()` reads `src`, not
  `currentSrc`, which lags). YouTube in Community Choice refreshes a heartbeat
  `hold('yt')` from `watchYT`. Effects are gated off while `playback` (they would
  pass the switch). Safari on iPhone honours the same API, so the website is fixed too.
- **Ambient must be ACTIVATED natively** (`VinallAudio.apply` calls `setActive(true)`
  for ambient, and `applicationDidBecomeActive` re-activates). WebKit only activates
  the session for media elements, so on a real iPhone 13 Pro the Web Audio effects
  rendered (context running, not gated) into an inactive session and were silent.
  The simulator cannot show this — it plays no audio. Diagnosed with a Debug build
  and `xcrun devicectl device process launch --console`, which streams the app's
  console (Capacitor's `[log]` lines) from a plugged-in phone.
- **Native**: `AppDelegate` starts **`.ambient` + mixWithOthers** (the first effect no
  longer stops somebody's Spotify) and `VinallNative.audioMode` mirrors JS. The plugin
  lives in `AppDelegate.swift` and is registered by `VinallViewController`, which
  **`SceneDelegate`** sets as root — the storyboard is not what creates the root
  controller. Verified in the simulator's WebKit log: AmbientSound at idle,
  MediaPlayback while playing, an album preview kept playing on the lock screen with
  Now Playing info. For You pausing on lock is its own JS (pre-existing), not this.
- Tests: `polish.spec.mjs` (no haptic sounds; prime vs music session).

## Tutorial and sign-in pass (2026-10-29)

- **Apple / Google login failed because both providers are DISABLED in Supabase**
  (`/auth/v1/settings` → `external.apple: false, google: false`), so the redirect
  landed on raw JSON "Unsupported provider". Enabling them is dashboard work
  (Authentication → Providers: Apple needs a Services ID, Team ID, Key ID and .p8;
  Google an OAuth web client ID + secret, callback
  `https://cqfxyebejpkyhswolrwi.supabase.co/auth/v1/callback`). Add
  `xyz.wildcrate.vinall://auth` to Redirect URLs for the app. Note the same
  settings report `mailer_autoconfirm: true` — email confirmation is OFF, which
  weakens the Reach referral gate (see Reach).
- `wireSocialAuth()` asks that public endpoint and draws only enabled providers.
  The web flow sets `vinall_oauth_pending` in sessionStorage so a `#error=` return
  (Cancel) gets the login view, not the password-reset "expired link" screen, and
  a provider `?code=` is never read as a recovery.
- **iOS app**: `VinallNative.webAuth({url, scheme})` (AppDelegate.swift) opens the
  supabase-js provider URL (`skipBrowserRedirect`) in ASWebAuthenticationSession;
  the callback's tokens (fragment or `?code=`) are set on the client. Shown only on
  iOS when the installed binary lists `webAuth` in PluginHeaders. Android: hidden.
- **Onboarding**: one album (Thriller → Graduation on "Don't know it" → skip).
  "Or rate one you love" and, on the finale, "Rate a few more first" open
  `findAny()` — real catalogue search, saveAlbum/saveSong, not a STEP. A searched
  album counts as the album beat.
- **Tutorial Recall is "Memories" (David Guetta feat. Kid Cudi)**, `Recall.TUTORIAL`,
  pinned to Deezer track 5594020 via `t.dzId` (by name, `/api/preview` returns the
  Continuous Mix). It is NOT a SONG_ROWS row — adding one re-deals the daily
  schedule and Cover Fire. One round; the sheet closes itself ~2.5s after the
  reveal (`endTutorial`), never shows the summary or Go again, and does not pause:
  closing after the first clip files a miss, before it records nothing.
  Onboarding stores `S.recallDone` so a reload shows the payoff, not a second round.
- **`recall_tutorial`** (`..._20261029120000_recall_tutorial_board.sql`): one row per
  account, first attempt kept, misses included. `recall_tutorial_start` stamps the
  first clip; `recall_tutorial_submit` judges against `recall_tutorial_answer()`
  and scores with `recall_points` on `greatest(client ms, server ms − 400)`, so a
  client can claim slower, never faster. Board: `recall_tutorial_board`, same shape
  as `game_board`, under Recall → **Tutorial** in the leaderboard sheet. No write
  policies (guarded). The tutorial no longer files on the Endless board.
- Tests: `scripts/tests/onboarding.spec.mjs`.

## Audit fixes (2026-10-29)

`..._20261029180000_audit_fixes.sql` — **NOT APPLIED** (tested against production
inside a rolled-back transaction). Until it lands, items 4, 10 (expiry half),
11 (re-post half), 12 and 13 are client-only or not yet in effect.

- **The daily login claims itself** (`Wallet.autoClaim`), once the splash, the age
  question and the tutorial are gone and the page is visible; re-armed on
  `visibilitychange` and `vinall:onboarded`. Supersedes "The ladder is the claim,
  and it is the only one" — the ladder still works and still claims. 7 of 11
  accounts active in October had used the app on a day they never claimed.
- **Logout is this device only** (`signOut({scope:'local'})`), and asks before
  wiping anything that did not reach the cloud (`unsyncedKeys`). The under-13
  refusal passes `{force:true}`.
- **Albums pay only for a first rating**, like songs.
- **Feed posts use the crate's key** and drop same-name/artist twins after a
  successful upsert (`dropFeedTwins`); `removeFromFeed` takes name + artist.
- **Imports count what landed**; feed posts over the daily cap wait in
  `crate_feed_pending_v1` and go up via `VinallImport.flushFeedPending()` on login.
- **Recall Endless keeps its board run across a reload** (`Boards.snapshot/adopt`,
  stored in `crate_recall_live.board`); the migration lets an Endless run finish
  up to 12.5h after it starts.
- **Tutorial Recall start is retried** (0.5s, 1.5s), and once more at submit with
  a 1.1s wait so the server's one-second floor holds.
- **`/api/collection-buy` checks `my_sealed_albums`** before pricing (fails closed).
- **The Draw's odds note** now says duplicates pay HALF their shop price — the
  live `wallet_spin` pays `cost * 0.5`. The quarter-payout and 20% figures in
  The Draw section above are stale; the payouts themselves were not changed.
- Migration: `milestone_comp_items` (each rating pays toward one Completionist
  claim, back-filled from existing claims), `unpost_deleted_album` trigger plus a
  feed delete in `rating_delete`, `daily_row_cap` passes feed re-posts,
  `guard_rating_state` merges the ratings blob per item instead of replacing it.
- Tests: `scripts/tests/auditfixes.spec.mjs`, `collection.selfcheck.mjs` (sealed).

## Outage and second sweep (2026-10-29)

- **OUTAGE, ~16:00 UTC to the hotfix the same evening.** 20261029180000 made the
  SHARED `daily_row_cap()` read `new.album_id`. PL/pgSQL resolves a record field
  when it plans the expression — the `tg_table_name = 'crate_feed'` guard beside
  it short-circuits nothing — so every direct client insert on follows,
  lore_answers, analytics_events, liked_songs, listening_plays, grooves, lists
  and leaderboard_times failed ("record new has no field album_id"). Same
  mechanism as push_fanout (20261016110000). Fixed by 20261029200000:
  `daily_row_cap()` back to its pre-audit body, feed re-posts handled by
  `crate_feed_row_cap()` on crate_feed alone, with a guard that refuses a
  table-specific column in the shared function. **A trigger function attached to
  more than one table must only read columns through `to_jsonb(new)`.**
- `scripts/sql-checks/*.sql` run against production inside a transaction that is
  rolled back (persist nothing): `daily-caps.sql` inserts into EVERY capped table,
  `smoke.sql` covers daily reward, ratings, sync, deletion, Recall and purchases,
  `moderation-and-feed.sql` the sweep below. Run all three after any change to a
  trigger or shared function: `supabase db query --linked -f <file>`.
- 20261029210000 (applied): a duplicate crate entry's delete keeps the
  survivor's post (`unpost_deleted_album` checks for a remaining rating; the
  client only name-matches when no survivor is left in the crate); a report's
  `target_user_id` is derived on the server (`report_derive_target`), never the
  client's word, and open reports were corrected; avatars bucket limited to
  JPEG/PNG/WebP at 2MB; `crate_feed_guard` keeps sleeves only from the catalogue CDNs (dzcdn, i.scdn.co, mzstatic),
  the same list `safeArt` applies in api/share.js, whose /a/ page now takes the
  record from Deezer, else the majority of posts.
- The songs slider removes a rating at zero on RELEASE via `removeSong`, which
  records the deletion; deleting the key mid-drag let the per-item merge restore it.
- Rollbacks: supabase/rollback/. Pre-change copies of every replaced function and
  the affected tables: ~/VINALL-db-backups/ (outside the repo; Supabase has no
  managed backups or PITR on this project).
- 20261029220000: album names/artists are NOT word-filtered — real titles trip
  `is_abusive_text` ("Nigga Please", the "Kill Yourself" EPs) and the refusal was
  silent. Share cards stay safe through Deezer metadata, the majority vote and
  the sleeve allowlist. `safeArt` also allows VINALL's own avatars bucket, which
  `/u/` previews use.

## Final polish (2026-11-02)

- **The tutorial's welcome is a record you spin** (`spinDeck` in the Onboard
  module, styles in `assets/discover.css`). The needle drop is gone entirely.
  The record starts still; it follows a finger or mouse exactly, keeps the speed
  it was released at and coasts down on friction; one real spin (a release over
  0.45°/ms, 300° of drag, or a tap/Enter) starts the motor, which pulls it to
  33⅓ and back there after any fling. A press held still stops it and pushes
  nothing. The light (`.onb-glint`) does not turn — the printed label is what
  shows the rotation. Haptics only (`select` per 30°, `good` when the motor
  catches), no sound. Reduced motion: no motor spin and no coast.
- Sleeves in the tutorial arrive tipped back and settle (`.onb-sleeve`, with a
  blurred bed of the same art); the finale deals the records just rated into a
  fan and says **Let’s go!**. Its 70-particle burst is gone.
- **Level-ups are held while onboarding is open** (`Onboard.active()`, true
  from `maybeStart` deciding to open until `finish`). They merge into one queue
  (lowest start, highest finish) and play once, 1.1s after `vinall:onboarded`.
  The level itself is the server's and is unaffected.
- **Earworm is three guesses** (`EW_GUESSES`). Each guess is its own row;
  solving within three wins, three misses or Skip loses. The day stores every
  guess (`gs`, with `g` kept as the first for older builds), and a half-played
  daily is kept on the device in `vinal_earworm2_live_<date>` (account-wiped by
  prefix, not synced). The board is sent `guesses: rows.length`; `game_score`
  already accepts 1–6, so no migration.
- **No numeral in an Earworm or Daily Drop answer.** Any `\p{N}` in the TITLE
  rules a record out as an answer (artist and metadata do not matter). Both
  dailies keep their cycle over the whole pool and walk forward to the next
  answerable record, so no day that was already fine changed. Drop records with
  numerals stay guessable but are not counted in "still fit". A Drop game is
  stamped with its answer (`a`); an unstamped one saved against a numeral pick
  starts fresh. `scripts/tests/polish2.spec.mjs` checks 1,500 days.
- **Splash record on desktop**: `min(90vh, 132vw)` (was `132vh`), so a landscape
  window shows the whole disc. A portrait phone is unchanged.
