# VINALL Calendar 1.0.2: handover

Lab only, on branch `calendar-1.02` rebased onto `main`. There is no database change and no migration. Production, the release branches and the archive branches are untouched.

## See it
- **In the app:**
  - Home has a calendar glyph in the top bar. It shows a gold dot while today has no song.
  - There is a **VINALL Calendar** card under the Home tiles (scroll down) and a row on You.
- **Deep links:** `/?cal=open|today|week|mosaic`. These open once the sign-in gate and onboarding have gone.
- **First open:** a one-time intro ("Your life, remembered through music."). It is stored in `crate_cal_local_v1.intro`.

## Files
| File | Role |
|---|---|
| `assets/cal/cal.js` (`window.Cal`) | Data, rules, screens (intro, month, day, week, recap, year), pick sheet, prompts, share cards, notification plan, entry points |
| `assets/cal/cal.css` | Art direction. Every class is `cal-*`. The overlay is at z 205 and the sheet at 215; the picker (240), `ask()` (300) and the ∞ paywall (10050) all sit above them |
| `index.html` | Four edits:<br>• the CSS link after `rx.css`<br>• the script tag after `rx.js`<br>• `crate_calendar_v1` added to `SYNC_KEYS`<br>• `['crate_calendar_v1', window.Cal]` added to the merge list in `pullAndMerge` |
| `scripts/tests/calendar.spec.mjs` | 15 WebKit tests |

## Data
- One synced key, `crate_calendar_v1`:
  - `d` is keyed by `YYYY-MM-DD`.
  - `w` is keyed by the Monday that starts the week.
  - `m` is keyed by `YYYY-MM`.
  - An entry is `{ s: {id, name, artist, album, art}, mood, note, at, late }`. A removal is `{ x: 1, at }`.
- `Cal.merge` keeps the newer `at` for each entry, so a removal cannot come back from the cloud.
- It rides `app_state`, which `delete_my_data()` already covers.
- Clip and preview URLs are never stored.
- Prompt state (`pd`/`pw`, the last day and week a prompt was shown) is local only, in `crate_cal_local_v1`, and an account switch wipes it.
- Days are local calendar days built from date parts. Weeks run Monday to Sunday.

## Rules
| What | Rule |
|---|---|
| Day | Today and yesterday are open. Two to six days back can be added and are marked **Added later**. Older days are closed and show as quiet missed days. Future days are inert. Mood and note can be edited on any day that has a song. |
| Week | The Song of the Week opens on that week's Sunday and stays open for seven days. It is chosen from that week's days or by search. |
| Month (∞) | The Song of the Month opens on the 22nd and stays open through the following month. It is chosen from that month's days. |
| Prompt | The daily prompt comes at 20:00 or later when today is blank. The weekly prompt comes on Sunday from 18:00, chained straight after the daily pick. On Monday, last week is offered again if it has no crown. Each prompt shows at most once a day or week. It never appears over the gate, onboarding, a modal, the ∞ paywall or the open Calendar. Automatic triggers are off under `__vinallTest` unless `__calAuto` is set. |

## Tiers
- **Basic (free):** the whole diary.
  - Daily and weekly picks, mood and note.
  - All history, browsable by month, week and day, with sleeves.
  - Missed-day backfill.
  - The **Share this day** card.
- **VINALL ∞**, through `window.Entitlements` (owned by `assets/inf/`):
  - The Memory Mosaic year view.
  - The month recap and Song of the Month.
  - Week, month and year share cards.
- Gating is via `Entitlements.require('unlimited', {from: 'calendar', onUnlock})`. After an unlock, `onUnlock` carries on to the screen the person tapped.
- If `teasers()` is false (ages 13–17), the ∞ surfaces are not rendered at all.
- **Why this split:** picks come from the Deezer catalogue (non-commercial), and baseline §5 says no artwork on paid surfaces. Every ∞ surface and every share card is therefore VINALL-drawn (mood or title hues, no sleeves), so no canvas is tainted. **The owner should confirm this split.**

## Notifications
- `Cal.notify.plan(now)` returns the next daily prompt (20:00) and the next weekly prompt (Sunday 18:30). The copy rotates. Each comes with a deep link (`/?cal=today`, `/?cal=week`).
- `Cal.notify.sync()` schedules them through Capacitor `LocalNotifications` when that plugin exists. The Lab app does not bundle it, so today `sync()` returns `{ok: false, why: 'plugin-absent'}` and the in-app prompt carries the habit.
- To wire it up:
  1. Add `@capacitor/local-notifications` in `app/`.
  2. `cap sync`.
  3. Ask for notification permission at a sensible moment, such as after the first kept song.
  4. Route the tap's `extra.link`.

  This needs a native rebuild and the owner's sign-off.

## Open before release
- Real-iPhone pass:
  - Web Share of PNG files in WKWebView (Replay has the same open item).
  - Sleeve hydration under Rights (Apple) in the month grid.
  - Keyboard over the note field in the sheet.
  - Frame rate of the disc animations.
- Owner decision on the free / ∞ split and on wiring local notifications.
