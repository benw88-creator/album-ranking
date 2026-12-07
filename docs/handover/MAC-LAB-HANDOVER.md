# VINALL Lab on a Mac and an iPhone (1.01)

Written 2026-12-05 by the master integration session on the Windows PC. **Nothing in this file has been run on a Mac or an iPhone yet.** Every native and device claim below is "expected", not "verified", until the Mac session records a result in `docs/MASTER_1.01.md` §4/§5.

## What you get

A permanent **VINALL Lab** app on the iPhone, installed **beside** the App Store VINALL:

| | App Store VINALL | VINALL Lab |
|---|---|---|
| Bundle id | `xyz.wildcrate.vinall` | `xyz.wildcrate.vinall.lab` (`project.pbxproj`, `capacitor.config.json`) |
| Home-screen name | VINALL | **VINALL Lab** (`Info.plist` `CFBundleDisplayName`) |
| Icon | white mark | **gold mark with a LAB pill** (`app/lab/icon-1024.png`, made by `app/scripts/make-lab-icon.mjs`) |
| Backend | vinall.xyz, prod Supabase | **vinall-lab.vercel.app, Lab Supabase `obqwjntjlyuawmybkddm` only** (inlined in `index.html`; `lab-leakcheck.mjs` refuses prod addresses; `phone.sh` refuses a config naming vinall.xyz) |
| Sign-in return | `xyz.wildcrate.vinall://auth` | `xyz.wildcrate.vinall.lab://auth`, caught by ASWebAuthenticationSession itself (no URL type is registered, so a return cannot land in the other app) |
| Universal Links | vinall.xyz | `applinks:vinall-lab.vercel.app`; the Lab AASA lists `9BS9SUW9B3.xyz.wildcrate.vinall.lab` |

Two ways to run it (both from `app/scripts/phone.sh`):
- **Bundled (default)** — the web app is copied into the binary, exactly how a release ships. Use this for every release check. A web change needs `phone.sh` again (a 1–2 minute rebuild, no Xcode UI).
- **Remote (`--remote`)** — the app loads `https://vinall-lab.vercel.app`. After this one build, every Lab deploy reaches the phone on the next cold launch with **no Xcode and no rebuild**. Native plugins keep working (Capacitor injects its bridge into the configured server; `Native.on` keys on `Capacitor.isNativePlatform()`). It is **not** the release shape: origin (`https://vinall-lab.vercel.app` vs `capacitor://localhost`), local storage, the service worker path and offline behaviour differ, so anything you sign off must be re-checked in bundled mode. Local data does not carry between the two modes (localStorage is per origin); sign in again after switching.

Sync is **GitHub only**: `https://github.com/benw88-creator/vinall-lab.git`, branch **`main`**. Never clone into OneDrive or iCloud Drive (OneDrive placeholders corrupted the PC's `.git`; MASTER §2).

## One-time Mac setup

Needs: Xcode (current, signed in with the Apple ID on team `9BS9SUW9B3`), Node 20+ (`node -v`), git, an iPhone with **Developer Mode** on (Settings → Privacy & Security → Developer Mode, needs one reboot) and trusted with this Mac.

```bash
mkdir -p ~/dev && cd ~/dev
git clone https://github.com/benw88-creator/vinall-lab.git
cd vinall-lab
git checkout main
git merge-base --is-ancestor d000bdb HEAD && echo ok   # the integrated 1.01 commit is in your checkout (docs-only commits on top are expected)
node scripts/lab-leakcheck.mjs  # must print "Clean"
cd app && npm ci && npm run sync && cd ..
```

Do **not** add a `prod` (`album-ranking`) remote on the Mac. The pre-push guard `LAB-ONLY.md` describes lives in the PC's `.git/hooks` and is not in the repo, so on the Mac the only protection is that the production repo is never a remote.

### Xcode, first time only
1. `open app/ios/App/App.xcodeproj`
2. Target **App** → **Signing & Capabilities**: *Automatically manage signing* on, Team = the `9BS9SUW9B3` team, Bundle Identifier `xyz.wildcrate.vinall.lab` (already set; do not change it). Xcode registers the id and makes a development profile the first time.
3. Capabilities present: **Associated Domains** with `applinks:vinall-lab.vercel.app` (from `App.entitlements`). Nothing else is needed for Apple/Google sign-in (web flow in ASWebAuthenticationSession).
4. Plug in the iPhone, pick it as the run destination, **Product → Run** once. On the phone: Settings → General → VPN & Device Management → trust the developer profile if asked.
5. If Xcode offers a different team: the Lab project and AASA use `9BS9SUW9B3`; the old 1.0 guide (`IOS-ON-YOUR-PHONE.md`) names `92R3V4JXWU`. Ask the owner which Apple team the Lab id belongs to before changing anything; a different team also needs the AASA app id changed.
6. Check the home screen shows **VINALL Lab** with the gold icon next to the App Store VINALL.

After that, use the script; Xcode's UI is not needed again:

```bash
./app/scripts/phone.sh            # pull main, sync, build, install, launch (bundled)
./app/scripts/phone.sh --remote   # same, but the app loads vinall-lab.vercel.app
./app/scripts/phone.sh --no-pull  # build what is checked out, without git
```

### Flags inside the bundled app
The UI2 redesign is default-on only for the Lab **host** and onboarding v3 is opt-in, so the bundled app (origin `capacitor://localhost`) starts in the classic UI and the old onboarding. Remote mode gets UI2 automatically (it is the Lab host). To switch flags in bundled mode: iPhone Settings → Apps → Safari → Advanced → Web Inspector on; on the Mac, Safari → Develop → *your iPhone* → VINALL Lab → Console:

```js
localStorage.setItem('vinall_ui2', '1');   // UI2 on ('0' = classic)
localStorage.setItem('vinall_onb2', '1');  // onboarding v3 for the next new account
localStorage.setItem('vinall_pro', '1');   // only to look at Pro (hidden until 1.02)
location.reload();
```

## What to test first (record results in MASTER §4/§5 and `docs/release/RELEASE-CHECKLIST-1.01.md` §2)

Order matters: the first three decide whether the rest is meaningful.
1. App launches, signed out, cinematic sign-in renders. Turn on the fps readout (expected, not yet verified on a phone): in the Safari Web Inspector console attached to VINALL Lab run `location.search = '?lab=1'` (Safari itself has separate storage, so visiting the URL in Safari does nothing for the app), then measure. Record the number and the device.
2. Email sign-up with a fresh address, then sign in again; wrong password; already-registered address (`docs/qa/AUTH-TEST-MATRIX.md` rows; keyboard: one animation, no stutter).
3. **Sign in with Apple / Google will say they are switched off** until the owner enables both providers on Lab Supabase (MASTER D17; redirect URLs `https://vinall-lab.vercel.app/` and `xyz.wildcrate.vinall.lab://auth`). That on-screen message is the expected result today.
4. Audio: a preview plays; locking the phone or leaving the app **stops** it (no background audio since 2026-11-13).
5. Onboarding v3 (`vinall_onb2=1`, new account): every screen, flame frame rate, the public-username line on screen 1, streak copy on screens 5–6.
6. UI2 on every place at both phone sizes; nothing clipped at the notch / Dynamic Island / home indicator.
7. Under `Rights.ON` (always on in the app): no sleeve in any game screen; Apple badge on album page and For You card.

## Copy-paste prompt for Claude on the Mac

> You are the Mac/iPhone session for **VINALL Lab** (repo `https://github.com/benw88-creator/vinall-lab.git`, branch `main`, cloned at `~/dev/vinall-lab`; never OneDrive/iCloud). Read `CLAUDE.md`, `docs/MASTER_1.01.md` and `docs/handover/MAC-LAB-HANDOVER.md` first.
>
> Rules: this is the Lab app (`xyz.wildcrate.vinall.lab`, display name VINALL Lab). Never touch production: no `album-ranking` remote, no vinall.xyz, no prod Supabase `cqfxyebejpkyhswolrwi`, no archive, TestFlight or App Store Connect upload. Run `node scripts/lab-leakcheck.mjs` before any build you hand to the phone. Pull before editing, push to `origin main` as soon as a change is done (another machine works on the same branch). The master session on the PC owns `?v=` bumps in `index.html` and Lab deploys; if you change web code, commit it and say which `?v=` needs +1 rather than deploying.
>
> Tasks, in order:
> 1. `git pull`, confirm `git merge-base --is-ancestor d000bdb HEAD` succeeds (the integrated commit; MASTER §1 "Deployed Lab" names the deploy), run the leakcheck, `cd app && npm ci && npm run sync`.
> 2. Open `app/ios/App/App.xcodeproj`, set signing to team `9BS9SUW9B3` (automatic), keep the bundle id, run once on my iPhone. Confirm VINALL Lab installs **beside** the App Store VINALL with the gold LAB icon. Report any signing/provisioning error verbatim.
> 3. From then on use `./app/scripts/phone.sh` (bundled) and `./app/scripts/phone.sh --remote`. Confirm both modes launch and that remote mode shows the UI2 redesign.
> 4. Walk the "What to test first" list in the handover. For each item record: device model, iOS version, mode (bundled/remote), commit, pass/fail, and a screenshot or screen recording path. Measure frame rates with `?lab=1`; do not estimate.
> 5. Write the results into `docs/MASTER_1.01.md` §4 (tests) and §5 (W14 real-device row), and into `docs/release/RELEASE-CHECKLIST-1.01.md` §2. Only call something "verified on device" if you watched it work on the phone. Commit and push.
> 6. Stop and ask me before: enabling Supabase providers, any database change, any change to signing beyond the team, or anything that would leave the Lab.

## Known limits of this setup (not verified)
- Remote mode depends on the network and on the current Lab deploy; a broken Lab deploy breaks the app until the next deploy. Bundled mode has no such dependency.
- Capacitor documents `server.url` as a development feature. It is fine for a Lab app that never ships; it must never appear in a release config (`phone.sh` writes it into the generated iOS config only, which `cap sync` rewrites on every run).
- The Home Screen widget, PiP walkthrough, Rewind and subscriptions are deferred to 1.02; nothing here sets them up.
