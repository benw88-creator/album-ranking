# VINALL ∞ (1.0.2, Lab only): simulated membership + paywall

**Files:** `assets/inf/inf.js` (loaded last in `index.html`; injects `assets/inf/inf.css`, whose `?v=` lives inside inf.js: bump both on any edit), `scripts/tests/infinity.spec.mjs`.

**Safety.** No billing exists: no StoreKit, no server call, no product ids. Membership is a local flag per account id in `vinall_inf_sim_v1` (never in `SYNC_KEYS`). The file returns before doing anything unless the host is `vinall-lab*.vercel.app` / `vinall-*.vercel.app` / localhost, or the native app's `Native.api` is the Lab's. Elsewhere `window.Entitlements` stays absent and every seam stays free. Archived paywall/entitlement code was not reactivated; this is new code implementing the archived contract shape.

**Contract** (`window.Entitlements`, shared with VINALL Calendar and the Arcade seams): `has('unlimited')`, `require('unlimited',{from,onUnlock,onDismiss})`, `open(from)`, `gated()` (true), `teasers()` (false for 13–17: no invitation anywhere), `source()`, `state()`; window events `vinall:entitlement` + `vinall:entitlements` `{unlimited, source, was}`; `<html>.is-unlimited`.

**What ∞ really unlocks today (paywall rows, 2026-12-10):** Memory Mosaic of your year, month recaps + Song of the Month, week/month/year share cards (Calendar), Music Crossword archive, untimed Imposter practice. Basic keeps rating/ranking/Crate, Calendar diary, Replay and every daily Arcade game. Nothing unbuilt is advertised (no monthly Replay, themes, finishes, early access, unlimited Arcade). Adding a row means the feature ships first; `ROWS`/`OPENED` in inf.js and the `benefits are only what is built` test move together.

**Identity:** one mark everywhere: `InfinityLab.mark()` (woven geometric ∞, open path with an under-crossing gap, stroke matching the wordmark) and `InfinityLab.lockup()` (the real sign-in wordmark polygons + mark: "VINALL ∞"). Never an ∞ icon next to typed "VINALL ∞". Used by the paywall hero, the ∞ column, the You card, the nav mark and the Calendar chip.

**Paywall layout:** one non-scrolling screen at 375×667, 390×844, 430×932 with real insets (spec asserts `.inf-scroll` does not scroll and every block is in view). If content outgrows the screen (large text) `is-tall` turns scrolling on instead of clipping. The X is "Close, continue with Basic"; links Restore purchases · Terms · Privacy.

**Entry points:** Profile (You) card above the account block; Settings → Membership (Upgrade / Manage / Reset); Imposter practice door; Calendar upsells. Lab shortcuts `?inf=open`, `?inf=reset`. Back closes the paywall (hidden `.modal` proxy on `__watchLayer`).

**Upgrade sequence** (≈2.9 s, haptics only, silent by rule; close/Back/Continue work at any point): the table folds toward its centre, the ∞ draws itself over a faint ghost in one stroke with rising ticks, lights (heavy haptic), the wordmark resolves beside it, "Welcome in." and what is now open, success haptic, Continue. No particles, confetti or ticks. Reduced motion: straight to the reveal.

**Pricing shown (UK):** Basic free; ∞ 7 days free, then £1.99 a month, renews monthly until cancelled, cancel 24 h before the trial ends and you are not charged. Monthly only (£2.99/mo and £24.99/yr removed 2026-12-10). Footer discloses "Lab preview: simulated, no payment is ever taken." Before any real tier: Deezer catalogue must move (non-commercial terms), StoreKit + server-verified entitlements, no artwork on paid surfaces, owner sign-off on every claim.
