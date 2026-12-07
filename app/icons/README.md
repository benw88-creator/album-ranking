# App icons

- `original-1024.png`: the standard VINALL icon (as shipped in 1.0, recovered from git `86e040a^`).
- `festive-1024.png`: Christmas 2026 icon, made from the owner's approved "Festive Snowfall VINALL Icon.png"
  by `app/scripts/make-festive-icon.mjs` (pure crop + uniform scale of the area inside the baked glass frame, no pixel edits; the
  square stays clear of the frame rim under the iOS mask; opaque RGB; iOS applies its own corner mask).

Live icon: `app/ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png` (festive for 1.0.1).

**After Christmas:** `cp app/icons/original-1024.png app/ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png`,
bump the build number, ship an update. In the production repo the AppIcon file is the same path.
