# App Review Information — reviewer credentials & notes

## Demo account
```
Email:    ⏳ fill in once created — see CHECKLIST.md §1
Password: ⏳ fill in once created
```
Not generated here — the account doesn't exist yet, and credentials for one that does exist should never be guessed or invented.

## Notes (paste into App Store Connect → App Review Information → Notes)

Rewritten 2026-11-13 for the second submission (the Apple build, `Rights.ON`).
Every line is checked against the Lab build; re-check it against the binary you
actually upload.

```
VINALL is a music rating and journalling app. Seven notes.

1. Sign-in is required for most of the app, so please use the demo account in
the fields above. Accounts are email and password, or Sign in with Apple, both
handled by Supabase. Sign in with Apple opens Apple's own system sheet
(ASWebAuthenticationSession) and returns to the app.

2. Catalogue and audio. Album names, artwork, track listings and 30-second
previews come from Apple's iTunes Search API, requested from the device. The
album page and each discovery card carry the unaltered "Listen on Apple Music"
badge linking to the record, and previews are credited "provided courtesy of
iTunes". Previews are streamed, never downloaded or stored. The app plays no
full tracks and hosts no audio. Playback stops when the app leaves the
foreground; the app declares no background audio mode.

3. Games. No game screen shows album artwork or plays a preview. There are no
game modes built on artwork or audio clips. The Arcade has seven games: Bid
Wars, Daily Drop, Earworm, Cover Fire, Higher or Lower, Guess from Tracklist
and Guess the Year. (Artist Charades is temporarily hidden in 1.01; add it
back here only if it returns in the submitted build.) The last two show an album's title, artist
or track titles as text only.

4. Community Choice (Discover → Moments) plays some picks through YouTube's own
visible embedded player, at a timestamp the user chose. Nothing from YouTube
loads until the user agrees. VINALL never downloads or proxies its audio.

5. "The Draw" is a randomised in-app reward. Full odds for every prize are
shown in the app under the reel (Profile → Shop → The Draw → Odds). "Discs" are
in-app points, earned only. They cannot be bought, there is no in-app purchase
and no advertising, and they cannot be exchanged for anything outside the app.

6. Imported listening history is optional: a user may add the data file
Spotify gives them on request. It is their own copy of their own data, matched
on the device; only per-track totals are stored. VINALL does not use Spotify's
API.

7. Native features. The interface ships inside the app bundle (it does not load
a remote website). It uses Sign in with Apple through
ASWebAuthenticationSession, Universal Links so confirmation emails open the
app, Taptic Engine haptics, the native share sheet, local notification
reminders for the daily game, and keyboard handling tied to the system
keyboard.

Account deletion is in-app: Profile → Settings → Delete my account. It removes
all stored rows, the uploaded avatar, any listening history and the login
itself, with no waiting period.
```

## If guideline 4.2 (minimum functionality) is raised
The app bundles its assets (it is not a webview pointed at a website), uses native sign-in, Universal Links, haptics, the share sheet and local notifications, and has accounts, a server-authoritative economy, original games (Daily Drop, Earworm, Bid Wars, Cover Fire among them; never name the removed RocketRun, Recall, Guess the Cover or Cover EXTREME) and social features. Do NOT cite lock-screen controls or background audio: both were removed for guideline 2.5.4.

## Verified before writing these notes (2026-11-13, Lab)
- Apple catalogue, badge and "courtesy of iTunes" wording: `assets/apple.js`; `scripts/tests/rights.spec.mjs` checks no Deezer request and no Deezer or website wording on any Apple-build view or legal page.
- Removed games (Recall, Guess the Cover, Cover EXTREME, RocketRun; owner decision 2026-12-04): no code, cards, links, badge counts, prompts or reminders remain (`scripts/tests/removed-games.spec.mjs`); the app ignores `?rights=deezer` (test). Guess the Year gives its clue as title and artist text in this build (test); Guess from Tracklist shows track titles only.
- No background audio: `app/ios/App/App/Info.plist` has no `UIBackgroundModes`.
- Account deletion: `api/delete-account.js`.

## 1.01 deltas (2026-12-05, release-docs session). Re-check against the uploaded binary
- **Note 1 (sign-in):** if the Apple and Google providers are enabled for 1.01, add "or Sign in with Google" and keep Sign in with Apple. Guideline 4.8 applies once any third-party login is offered. If the email code is switched on in Supabase **before** review, the demo account must already be confirmed: a reviewer cannot read a code from our inbox.
- **Note 1 (onboarding):** if onboarding v3 ships (D1), add: "A new account is asked for a first name, an age group and a few favourite artists. The demo account has finished this."
- **Note 2 (badge):** "the album page and each discovery card carry the badge". UI2 re-skinned both. `rights.spec.mjs:52` asserts the badge on the album page only. ⏳ Confirm it on a For You card in the release candidate, or reduce the sentence to "the album page".
- **Note 3 (games):** the list of eight is still the Arcade grid in `index.html`. ⏳ "No game screen shows album artwork" must be re-checked on the release candidate for Cover Fire, Bid Wars (UI2 "Bid Wars art"), Higher or Lower and Daily Drop. Only Guess the Year is covered by a test.
- **Note 7:** unchanged. No widget, no PiP and no background audio in 1.01.

## Not verified in this pass (needs you or a live check)
- That the demo account, once created, actually clears every gate described above — test it yourself after creation.
