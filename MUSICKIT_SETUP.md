# MusicKit — what is built, what you must do (NOT ACTIVE)

**Built, inert:** `api/_musickit.js` (ES256 developer-token signer, reached as
`/api/catalogue?path=musickit-token`, no new Vercel function), `assets/musickit.js`
(`MusicKitBridge`, `ENABLED = false`), `scripts/musickit.selfcheck.mjs` (in the
token test: signature verified against a throwaway key; route 404 when off).
Playback, previews, catalogue and artwork paths are untouched.

## Manual steps (Apple Developer, only you can do these)
1. developer.apple.com → Certificates, IDs & Profiles → **Keys** → `+` → tick **Media Services (MusicKit, ShazamKit, Apple Music Feed)** → create, download the `.p8` once. Note the **Key ID** and your **Team ID**.
2. Identifiers → your App ID (`xyz.wildcrate.vinall`) → Capabilities → enable **MusicKit** (App Services tab) and re-generate the provisioning profile.
3. Add `NSAppleMusicUsageDescription` to `Info.plist` (e.g. "VINALL plays full songs from your Apple Music subscription.") — the native build needs it before it may call MusicKit.
4. Vercel env (production + preview): `MUSICKIT_ENABLED=1`, `MUSICKIT_TEAM_ID`, `MUSICKIT_KEY_ID`, `MUSICKIT_PRIVATE_KEY` (paste the .p8 text; `\n` escapes are fine).
5. Apple Music identity/marketing: keep the unaltered Apple Music badge wherever Apple artwork or previews show (already in the app).

## Still to build once you decide to activate (needs a device + a subscription to test)
- Native: a `VinallNative.musicKit` plugin (MusicKit for Swift: `MusicAuthorization`, `MusicSubscription.current.canPlayCatalogContent`, `ApplicationMusicPlayer`); the JS bridge's web path covers desktop/PWA only.
- Flip `ENABLED` in `assets/musickit.js`, bump its `?v=`, then wire `play()` as an *option* for subscribers beside the 30-second preview. Do not replace the preview path until MusicKit playback is verified on a real iPhone, in the background, and on the lock screen.
- Catalogue matching: ISRC first, then folded artist+title (`match()`); never re-key stored ratings.
- Reviewer-facing: App Review must be able to use it — a demo account with an Apple Music subscription, or the feature must degrade silently for non-subscribers.

Not a fix for: artwork/preview licensing (still Apple-badge-only, never in games) or unreleased songs (no catalogue entry exists to play).
