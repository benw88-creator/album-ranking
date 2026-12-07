# UI2 & Arcade session handover (1.01, 2026-12-05)

Branch `s/ui2` (worktree `C:\dev\vinall-wt\ui2`), cut from `integrate/1.01-r2` at `f476ccb`. Not pushed, not merged, not deployed.
Captures (outside the repo): `C:\dev\vinall-captures\ui2\` — `before\` = state at branch start, `final\` = state at `af037df`. All at 390x844 @2x, signed in with a seeded crate, web build unless the file says `apple-`. Pictures in captures are the draft's sample sleeves via the local harness, never served by the app.

## 1. Commits

| Commit | What | Needs (master applies) |
|---|---|---|
| `d536648` | Grooves: "+ New Groove" glass capsule opposite Back (draft 17/03). Bid Wars: title, line, then full-width gold "Start a war" (08/15); `ui2.js` moves the line above the button only when UI2 is on. Moments: chips 36, sleeve 60, play 46, one-line titles, title and CTA level (04/01; was ~1.4x the draft). `overflow.spec`: UI2 pass + an element-level check (see §2). `u2-discover.mjs` art path. | `ui2.js ?v=+1`, `ui2-social.css ?v=+1`, `ui2-discover.css ?v=+1` |
| `9009a40` | Start a war sheet: the close sat on the title (it inherited the full-screen games' top-left safe-area close); now top-right like every sheet; Value/Score full width (08/16). | `ui2-arcade.css ?v=+1` |
| `af037df` | For You: spent pushes read "Push · 0" (disabled) instead of "None le…" (the ~100px pill cut "None left today"). `suggestion_quota()` returns `jsonb`, so real users see 0 only when the day's pushes are spent; the capture's "Push · 0" is a harness state (it mocks the RPC as `[]`). `u2-discover.mjs` defaults to 390x844. | none (index.html only) |
| `cedbc9f`, `90b03cc` | This handover; `u2-social.mjs` harness fixes (`ask()` takes `confirm:`, not `ok:`; Missions toggle is a class). | none |
| `b5f91fd` | `removed-games.spec` runs a UI2 pass (16 tests: old UI / UI2 x web / Apple). `overflow.spec` spill check finds fixed views (The Crate drawer was invisible to it) and stops at the view. `u2-discover.mjs` `moment-play` scenario. | none |

No `?v=` edited in `index.html`. `traps.mjs` reports exactly the four expected asset-version traps above and nothing else.

## 2. Tests (Edge, chrome project, one worker)

| Run | Result |
|---|---|
| Baseline at `f476ccb`, port 4411: ios-look, ios-audit, overflow, labpolish, games, removed-games, ratings | 26 pass, 2 skip, **2 fail**: `ratings.spec:23` and `ratings.spec:36` (= K2, auth-modal focus; not UI2 files; same names as MASTER §4) |
| After `9009a40`, port 4417: ios-look, ios-audit, overflow, labpolish, games, removed-games | **27 pass**, 2 skip, 0 fail |
| After `af037df`, port 4418: foryou-variety, foryou-rank, labpolish, overflow | **20 pass**, 0 fail |
| Final, branch tip, port 4427 (§2a) | 41 pass, 2 skip, 2 fail (K2 only) |
| `traps.mjs` / `lab-leakcheck.mjs` | 4 asset-version traps only (expected, listed above) / clean |

**Finding on test coverage (important for acceptance item "overflow clean at 375px"):** every spec runs on `127.0.0.1`, where the UI2 flag is **off** (it is default-on only for `vinall-lab.vercel.app`). Before this branch, ios-look, ios-audit, overflow, labpolish and games tested the old UI only; only `zero-latency.spec` set `vinall_ui2`. Also, the page-level spill check in `overflow.spec` could never fail: `html`/`body` are `overflow-x: clip`, so `scrollWidth` always equals the viewport (verified: a planted 600px element passed). Fixed in `d536648`: the spec now runs a UI2 pass over 20 views (`home crate albums songs foryou games collection rewards profile liked choice people rate wars achievements grooves replay about yourmusic passport`) and four game sheets, and names any visible element past the right edge that no ancestor scrolls or clips (verified it catches the planted element: `view-wars div. right=616`). A second probe planted the element in **every** view: 19 of 20 UI2 views caught it, `#view-crate` did not (the drawer is `position: fixed`, so `offsetParent` is null and the view lookup skipped it). Fixed in `b5f91fd`; the probe then caught it in all 20 UI2 and all 9 old-UI views with no other hits. **All UI2 views and game sheets are clean at 375px.** ios-look, ios-audit, labpolish and games still cover the old UI only (labpolish asserts five tabs, UI2 has three); a UI2 variant of those is not written.

### 2a. Final run (port 4427, branch tip)
`ios-look ios-audit overflow labpolish games removed-games ratings foryou-variety foryou-rank`: **41 pass, 2 skip, 2 fail**. The two failures are `ratings.spec:23` and `ratings.spec:36`, the same K2 tests by name as the baseline and MASTER §4 (auth-modal focus, Auth & Onboarding files; not touched here). `traps.mjs`: the 4 expected asset-version traps only. `lab-leakcheck`: clean. Coverage by UI: overflow and removed-games run both the old UI and UI2; ios-look, ios-audit, labpolish, games and ratings run the old UI only.

## 3. Goal 4: labpolish "Profile: Account / Ratings / Records…"

Passes on this branch at baseline and after every commit (`labpolish.spec:144`, 2.0s), as MASTER §4 also found on integrate. Root cause of the RELEASE_1.01 failure not reproducible here; the test is not stale against UI2 because it never runs UI2 (see §2). Nothing changed in the spec.

## 4. Goal 3: removed games (Guess the Cover, Cover EXTREME, Recall, RocketRun)

- `removed-games.spec`: **16/16 pass**: old UI and UI2 (`vinall_ui2=1`, `html.u2` asserted, Home tiles awaited), each in the web and `?rights=apple` builds: Home, Arcade, Discover, `Boards.GAMES`, five-round sheet, legacy links, stored state, history entries. (Before this branch it ran the old UI only.)
- Grep `guess the cover|cover extreme|coverx|\brecall\b|recall_|rocket ?run|rocketrun|#recall|game=cover|crate_best_cover` (case-insensitive) over `index.html`, `assets/`, `sw.js`: **26 hits, all in `index.html`, 0 in `assets/` and `sw.js`.** Classified: 14 code comments (history notes), 6 the boot stripper that removes old links and transient keys, with its comment (`13877–13892`), 6 kept-on-purpose sync keys and their merge (`crate_best_cover/coverx`, `crate_recall_daily/best`, CLAUDE.md §1). **0 user-visible strings**, no card, entry point, deep link, achievement text, Shop copy or onboarding mention.
- Settings label reads "Streak nudges"; the draft's own settings frame (18/02) still says "Streak & Recall nudges" — the draft is out of date there, the app is right.
- Outside my files (for master / release-docs): `IOS-ON-YOUR-PHONE.md:110,117` tells the tester to "play a Recall round" / "open search or Recall"; `docs/aso/ASO_1.01.md` and the App Store description (W7/W13) still list removed games.

## 5. Inventory (goal 1)

Status words: **matches** = same layout and density as the draft frame, differences only where the draft is invented or obsolete; **skinned** = UI2 tokens, type, radii and colour applied, but layout differs from the frame; **not started** = old UI or no screen. "Obsolete" = the reference draws a removed game. Ref paths are under `OneDrive\vinall-lab\DRAFT 1 UI UPDATE\`; captures under `C:\dev\vinall-captures\ui2\final\`.

### Places and pages
| Screen | Ref | Capture | Data | Status | Gaps against the frame |
|---|---|---|---|---|---|
| Home | 01/01 | `home.png` | seeded | **matches** | Arcade tile draws a disc + letter tiles instead of the draft's rocket / "?" sleeve (both removed-game art). Today/Replay/Jump back in sit below the tiles (draft unresolved). |
| For You card | 02/01 | `discover/foryou.png` | seeded | skinned | Top bar carries Your mix / Suggestions / refresh / Push (real features) where the draft has Back + "For You" chip; slider shows "Drag to score" (no pre-filled score, CLAUDE.md §7) where the draft shows a live score + community. |
| For You comments | 02/05 | `discover/foryou-comments.png` | no comments | skinned | Empty thread only; filled thread not captured. |
| For You actions | 02/06 | `discover/foryou-actions.png` | seeded | skinned | Sheet shows Save to shortlist, Open album, Cancel; draft also has "Not for me" and Share rows. Check whether they are hidden or absent before building. |
| For You heard-it-all | 02/07 | `discover/foryou-end.png` | injected | skinned | Harness injects the markup; real trigger not exercised. |
| The Crate (Community) | 03/01, 03/05 | `discover/community.png` | seeded | skinned | Drawer form as 03/05; feed cards close. "Live" label is invented copy (§7). |
| Community empty | 03/02 | `before/crate.png` | empty | skinned | |
| Album reviews | 03/06, 13/04 | `rate/reviews.png` | seeded | skinned | No compact sticky header (Back, mini sleeve, title, Rate) when scrolled; content scrolls under the floating Back circle. |
| Moments hub | 04/01 | `discover/moments.png` | seeded | **matches** (since `d536648`) | Extra "All" chip (real filter). |
| Moments empty | 04/02 | `choice.png` | empty | skinned | |
| Pick a moment: search | 04/04 | `discover/moment-pick.png` | seeded | skinned | Sheet sits low with a large blurred gap above; draft is a tall sheet with results. |
| Moment playback | 04/03 | `more/moment-play.png` | seeded | skinned | Full-screen player with real waveform, window line, Agree ring, Up next. Harness has no matching clip, so the hub behind shows "Deezer has no clip"; the player itself rendered. |
| Pick a moment: reading the clip, window drag, who-has-the-feature, added (04/05–08) | — | not captured | | not captured | Needs a real clip (harness preview mock does not match the picked song). |
| Arcade hub | 05/01–02 | `games.png` | seeded | **matches** | Draft's RocketRun and Recall cards are obsolete. |
| Bid Wars hub | 08/15 | `wars.png` (empty), `wars-data.png` (one war) | both | skinned: **header matches** (since `d536648`), hero card pending decision 3 | Hero art card (fanned sleeves, "SEALED") and "100 chips a war" pill not built; the art card needs the Apple-rights answer (§7). |
| People | 17/01 | `people.png` | empty | skinned | Grooves row leads; draft leads with matches list + Following avatars + Reach banner. Not captured with people data. |
| Grooves | 17/03 | `grooves.png` | empty | **matches** header (since `d536648`) | Draft subtitle "Small circles, shared taste." not added (copy decision); filled list not captured. |
| Rate | 12/02 | `rate.png` | seeded | skinned | IA differs by design: Rate is a page with search + Recently rated; draft is a search sheet with Cancel and recents. |
| Search results | 12/03 | `rate/search.png` | seeded | skinned | No Artists section; rows carry "Rate" buttons where the draft shows score chips for rated records. |
| Plus menu | 12/01 | — | | not started | `+` opens Rate directly; no menu. |
| Album page | 13/01 | `rate/album.png`, `rate/albumtracks.png` | seeded | skinned (close) | |
| Song expanded | 13/03 | `rate/song.png` | seeded | skinned (close) | |
| Rate sheet | 13/05 | `rate/sheet.png`, `rate/sheetnew.png` | seeded | **matches** | |
| Score reveal | 13/06 | `rate/reveal2.png` | seeded | skinned | No S–F tier row, no Done button, no record behind the sleeve. |
| Ratings · Albums | 11/02 | `crate-seeded/albums.png` | seeded | skinned | Standard grid is 2 columns, draft is 3. |
| Ratings · Songs | 11/04 | `crate-seeded/songs.png` | seeded | skinned | Every row shows its slider; draft is a compact ranked list with score chips (expansion on tap). Behaviour change, not CSS. |
| Liked | 11/05 | `crate-seeded/liked.png` | seeded | skinned | |
| Records · Yours | 11/06 | `crate-seeded/collection.png` | seeded | skinned | Net-worth card and shelf differ from the draft's worth bar + tiles. |
| Records · Market | 11/07 | `more/market.png` | seeded | skinned | 2-column sleeve grid where the draft is a priced list with Buy / Owned / Sealed; prices show "unavailable just now" (harness has no valuation route). |
| Records · Standings | 11/08 | `more/standings.png` | empty | skinned | Empty only (harness has no standings RPC). |
| Records buy ask | 11/09 | — | | not captured | needs a priced record (valuation route) |
| Crate hub | 11/01 | — | | not started | No hub screen; the Home tile opens Ratings · Albums. |
| Empty states (albums/songs/liked/records) | 11/10, 20/08–09 | `crate-empty/*.png` | empty | skinned | No call-to-action button under the ring (draft: "Search albums"). |
| Profile (You) | 14/01–02 | `profile.png` | seeded | skinned | Hero differs: draft has Edit profile chip top-left, bell + settings, level / Discs / streak chips, top-three sleeves, stats card. |
| Edit profile | 14/04 | `more/edit-profile.png` | seeded | skinned (close) | Top 3 albums as empty slots + "Add song" buttons where the draft shows filled rows; visibility control not on this sheet. |
| Public profile, crop (14/03, 14/05) | — | not captured | | not captured | public profile needs another user's ratings RPC; crop needs a file upload |
| About You | 15/01–03 | `about.png` | seeded | skinned | Draft opens on the radar with all six numbers; app opens on the Taste card and shows the radar lower. |
| Your music | 15/04–05 | `yourmusic.png` | empty | skinned | Only the empty state captured. |
| Replay | 15/06 | `replay.png` | seeded | skinned | No page title/subtitle (hidden on purpose, see `ui2-you.css:74`); segmented Weekly/Monthly/Yearly vs Week/Month/Year; layout differs. |
| Music Passport | 15/09 | `passport.png` | seeded, offline | skinned | Different layout; harness has no MusicBrainz so it shows the retry line. |
| Achievements | 16/02 | `achievements.png` | seeded | **not matched** | App: list of claim cards with bars. Draft: grid of ring tiles + Artist completionist list. Largest gap. |
| Shop | 16/04–05 | `rewards.png` | seeded | skinned | App leads with balance + daily login; draft leads with The Draw hero, category chips, theme tiles. |
| The Draw | 16/06 | `social/draw.png` | seeded | skinned | |
| Draw odds | 16/07 | `more/draw-odds.png` | no spin_items | skinned | Odds sheet renders as a bottom sheet; harness has no `spin_items`, so the Shop's own odds panel says "Odds unavailable just now". **Shop shows a Pro teaser** ("Looks you can't buy · See Pro"), see §7. |
| Draw result | 16/08 | — | | not captured | needs `wallet_spin` |
| Daily missions | 16/01 | — | | not captured | the toggle does not open in the harness: it needs the wallet/missions RPCs, which the harness answers with `[]` |
| Level up | 16/03, 20/04 | `social/levelup.png` | injected | skinned | |
| Achievement unlocked | 20/03 | `social/celebrate.png` | | skinned | |
| Notifications | 18/01 | `social/notif.png` | empty | skinned | Sheet, draft is a page; empty only. |
| Settings | 18/02–03 | `social/settings.png` | | skinned | Sheet with grouped sections; draft is a page with a profile row and iOS list. |
| Confirm / destructive | 20/01–02 | `social/ask.png`, `social/askdel.png` | | skinned | Centred card; draft is a bottom sheet. |
| Toasts | 20/05 | `social/toast.png` | | skinned | |

### Game sheets (lobby state; `games\` folder, web and `apple-` for each)
| Game | Ref | Status | Notes |
|---|---|---|---|
| Earworm | 07/09–12 | skinned | lobby only |
| Daily Drop | 07/06–08 | skinned | lobby only |
| Cover Fire | 08/01–08 | skinned | lobby only; gameplay/answer/result not captured |
| Higher or Lower | 08/09–14 | skinned | lobby only |
| Start a war | 08/16 | **matches** (since `9009a40`) | |
| Bid flow (08/17+) | — | not captured | needs a live war from `bid_war_*` RPCs |
| Artist Charades | 08 | skinned | |
| Guess from Tracklist / Guess the Year | 09/01, 04, 05 | skinned | draft's year dial is invented (real game takes typed digits) |
| Leaderboards | 10/01–02 | skinned (`more/leaderboards.png`, empty board) | full-screen sheet with game chips + Everyone/Friends; draft's RocketRun / Guess the Cover tabs are obsolete |
| Daily Recall, Guess the Cover, Cover EXTREME, RocketRun | 06/*, 07/01–05, 09/02–03 | obsolete | removed games |

**Apple build:** every game lobby captured with `--apple` shows no sleeve. Gameplay states were not captured in either build, so "no sleeve in any game sheet" is verified for lobbies only (`rights.spec` covers the rest in code).

Summary: 5 **matches** (Home, Moments hub, Rate sheet, Arcade hub, Start a war) plus 2 headers (Bid Wars, Grooves); about 40 skinned; Achievements not matched; Plus menu and Crate hub not started; 9 frames not captured, each with the reason in its row (they need server RPCs or a real clip the harness does not mock).

## 6. Not verified
- Nothing measured on a phone (blur/backdrop-filter cost, frame rate, safe areas on a real notch).
- WebKit project not run.
- Game sheets beyond the lobby, the ~12 uncaptured frames above, and any screen with live Lab data (harness data only).

## 7. Decisions for the owner
1. **Accept or reject per screen** from the inventory and the captures in `final\`.
2. **Invented copy shipped in UI2:** "Live" on The Crate (`ui2-discover.css:97`) and "Records picked for you" on the For You tile. The draft's own handover lists both as invented. Keep, reword, or drop?
3. **Apple "unaltered artwork" rule:** under `Rights.ON` the Home tiles show rotated (unblurred) sleeves; the blurred washes are already replaced by colour (`ui2.js wash()`). The draft asks you to confirm rotation is acceptable. The Bid Wars hero art card is waiting on the same answer.
4. **Pro teaser on the Shop** (`more/draw-odds.png`): "PROFILE PERKS · PRO · Looks you can't buy · See Pro" with a membership card. Pro is out of scope for 1.01 (MASTER §0). `Pro.surface()` allows it on the Lab host (and localhost), so Lab testers see it. Hide for 1.01 or leave as Lab-only? Not a UI2 file (`pro.js`), so not changed here.
5. Biggest remaining gaps, if you want them in 1.01: Achievements ring grid, Shop led by The Draw, Profile hero, Ratings · Songs compact list (behaviour change), album page sticky header, Plus menu / Crate hub (IA).

## 8. Requests for master
- Apply `?v=` bumps: `ui2.js +1`, `ui2-social.css +1`, `ui2-discover.css +1`, `ui2-arcade.css +1`.
- `IOS-ON-YOUR-PHONE.md:110,117` still tells testers to use Recall (not my file).
- Consider a UI2 run of ios-look / ios-audit / games (they test the old UI only, §2).
