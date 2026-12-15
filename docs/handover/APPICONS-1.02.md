# VINALL ∞ app icons (1.0.2, Lab): handover

Branch `feat/app-icons`. Not merged or deployed. Lab only. Nothing here touches production, the database or App Store Connect.

## What it is
- An **App Icon** page with twelve icons in four rows of three that fit one screen on every iPhone, no scrolling (tile = the smaller of a third of the width and a quarter of the free height; equal row and column gaps; centred). VINALL, the original, is always free and always restorable. The other eleven are the owner's artwork: Amethyst, Bauhaus, Sleeve, Blueprint, Acid, Prism, Slate, Glitch, Denim, Optic and Porcelain. Firefly and Zine were removed 2026-12-11 (owner); a device still set to one of them shows VINALL selected and keeps whatever iOS shows until another icon is picked.
- How to reach it:
  - **Settings → Appearance → App Icon**. The row shows the current icon. The page opens over Settings, so Back returns to Settings.
  - **The paywall's member view → Open to you → Exclusive app icons**.
  - In the Lab, `?appicon=open`.
- Files:
  - `assets/appicon/appicon.js|css` (`window.AppIcons`), with previews in `assets/appicon/*.webp` (384px, lossless: 3× a 105pt tile at 430pt).
  - Native code: `AppDelegate.swift` (`appIcon`/`setAppIcon`), `AppIcon-<Name>.appiconset` ×13, and in `project.pbxproj` the settings `ASSETCATALOG_COMPILER_ALTERNATE_APPICON_NAMES` plus `INCLUDE_ALL_APPICON_ASSETS` (Debug and Release).
  - Paywall: `inf.js` (the member-list row, and the proxy is re-appended on open).
  - `index.html` has one script tag.

## Artwork
- The masters are kept **byte-for-byte as supplied** in `app/icons/alternates/<name>.webp` (1254px).
- Each master draws its own rounded tile on a black frame. The owner decided on 2026-12-11 to **trim the black frame only**.
- `scripts/make-app-icons.mjs` uses the same method as `app/scripts/make-festive-icon.mjs`:
  - It crops the largest centred square whose iOS-masked area (superellipse n=5) stays 24px inside the tile's own rounded edge.
  - It then applies one Lanczos scale to 1024px, opaque RGB.
  - There are no pixel edits.
- All eleven were checked under the mask at full resolution: no black corners and no second rim.
- Re-run after changing a master: `cd scripts && node make-app-icons.mjs`.
- Names must match in four places: `ICONS` (js), `altIcons` (Swift), the pbxproj (×2) and the appiconset folders. `scripts/tests/appicon.spec.mjs` checks all four.

## Rules the code follows
- **Entitlement.** The code reads `window.Entitlements` and nothing else.
  - Alternate icons need `has('unlimited')`.
  - When `Entitlements` is missing (off the Lab), the entry doesn't appear.
  - When a free user taps an exclusive icon, `require('unlimited', {from:'appicons'})` opens the paywall. If they join, the icon they tapped is applied.
  - 13–17 non-members get no entry.
- **The truth is iOS.** The page asks native on open, on resume and after every change, and draws iOS's answer. That covers a decline, a failure and the icon after a restart.
  - Nothing is stored: no localStorage and no `SYNC_KEYS`.
- **One change at a time.** Taps are ignored while a change is in flight, and before the first read comes back.
- **Lapse or account switch: no automatic icon change.** iOS would show its alert out of nowhere.
  - The current icon stays.
  - Other alternates lock.
  - VINALL is always tappable.
- **Apple's confirmation alert is never suppressed.** No private API is used.
- Haptics only (`select` on change, `warn` on failure). No sounds.
- **Old binary.** Detection works per method: the plugin header must list `setAppIcon`. Builds before this one show "Update VINALL to change your app icon". The web shows "Change your app icon in the VINALL app".

## Verified (Windows, WebKit)
- `scripts/tests/appicon.spec.mjs`: 15/15.
  - Native config and assets: names, 1024 RGB PNGs without alpha, previews.
  - Grid geometry at 375/390/430: three even columns, equal gaps, centred, no labels, previews at least 2.5× density, no shift on refresh.
  - All six themes: the ring is `--accent` and the ground is `--bg`.
  - A mocked native bridge: truth on open and after a change, restore to default, failure, decline, rapid taps, old binary and web.
  - Entitlement: free → paywall → join applies; lapse; 13–17.
  - Settings row, Back layering with the paywall over the page, and the member-paywall link.
- `infinity.spec` 15/15. Its reveal list now includes "Exclusive app icons".
- `calendar`/`overflow` pass.
- `traps`, `lab-leakcheck` and `npm run check` are clean.
- `console-sweep` "song comment read failure" fails identically on unmodified `main`. That failure predates this branch.

## Not verified: needs a Mac and a real iPhone
- **The Swift has not been compiled.** The methods match the archived `archive/1.02-lab-main` code, which compiled there.
- To test, run `phone.sh` (bundled), then:
  - Settings → App Icon.
  - Pick each of the eleven, then check the Home Screen and the iOS alert.
  - Kill and relaunch: the selection must match the Home Screen.
  - Restore VINALL.
  - iOS's alert has only OK, so the "declined" path is defensive readback only.
  - Tap rapidly.
- Run the `?diag=` readout at 375/393/430 widths.
- Check that the built `Info.plist` lists the eleven names under `CFBundleIcons` → `CFBundleAlternateIcons`.
- **VINALL (default) restores the bundled primary icon**, which is currently the festive icon (`AppIcon-512@2x.png` = `festive-1024.png`). The VINALL tile previews that same file. After Christmas, swap the primary as `app/icons/README.md` describes, then re-run `make-app-icons.mjs`. If `make-lab-icon.mjs` has stamped the gold LAB icon into a Lab build, then restore gives LAB on that phone.

## Before anything is sold
- **Unlimited in `main` is simulated.** It's a local flag, and there's no StoreKit, so "verified active subscription" isn't true yet. The gate is only as real as `window.Entitlements`. When StoreKit or the server lands, this file needs no change.
- App Review: alternate icons must remain changeable only by the user (they are), and the icons must not mimic another app's (they don't).
