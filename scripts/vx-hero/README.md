# Sign-in hero tooling (dev only, not shipped, not loaded by the app)

Source art: `OneDrive/Vinall improvement refs/sign in ref/ref 1.png` (851x1847, owner's reference; NOT in the repo).
Scripts use absolute Windows paths and `scripts/node_modules/sharp`; edit paths before use. Outputs go to `.vx/n/` (gitignored work dir).

1. `hero.cjs`  crop rows 0-1150, paint out status bar + baked wordmark, fade to black -> `.vx/n/hero.png` and `assets/auth-hero.webp` (q90).
2. `rim.cjs`   find rim points per column (ignore x 310-420: sun glare).
3. `trace.cjs` ridge-trace one bright groove from a seed, e.g. `node trace.cjs '[[300,858]]'` -> `trace.json`.
4. `fitcam.cjs` Nelder-Mead pinhole+ground-plane fit (physically bounded) -> `cam.json` = [F,Y0,pitch,cx,cz,R,rho]. Result is hard-coded as `CAM` in `assets/auth.js`.
5. `ov2.cjs`   overlay projected groove circles on the hero to verify the fit by eye.
6. `cmp.cjs`   side-by-side render vs reference.
Render check: `cd scripts && WAIT=2500 node vx-capture.mjs out.png <t> 390 844 2`.
