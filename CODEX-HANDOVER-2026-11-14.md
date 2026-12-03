# Codex handover: merge VINALL's App Store release into `main` (14 Nov 2026)

You are taking over a finished, tested release branch for VINALL. Your job is to
re-verify it, fast-forward `main` to it and push, then do the post-merge checks.
Everything below is established fact as of this handover; do not redo the work.

## Hard rules (from the owner, Ben)
- **Never modify the production database** (Supabase project "Crate", ref `cqfxyebejpkyhswolrwi`). Read-only `select` queries are fine. Never run `supabase db push`, `migration up`, or any SQL that writes.
- **No manual deploys** (`vercel --prod` etc.). Pushing `main` to `origin` is the normal deploy path: Vercel builds it automatically. That push is approved, but only after every check below passes.
- **Stop and report to Ben** instead of merging if you find anything serious: a real test regression (not one of the two known intermittent tests), a Lab address/key in shipped files, a missing production database object, a secret in the diff, or a non-fast-forward merge.
- No feature changes, no licensing-driven removals. The two "recommended" fixes at the end need Ben's approval first.
- Read `C:\Users\email_qufcjsy\dev\vinal-release\CLAUDE.md` for project rules (traps, asset `?v=` versioning, "push to main = live").

## Repositories and state
| Path | Branch | State |
|---|---|---|
| `C:\Users\email_qufcjsy\dev\vinal` | `main` @ `1b82d0a` (= `origin/main`) | Production checkout. Supabase CLI linked to **production**. One untracked file `scripts/sql-checks/demo-account.sql` is Ben's; leave it alone, don't commit it. |
| `C:\Users\email_qufcjsy\dev\vinal-release` | `release/apple-resubmission` @ `b2d2773` | **The release.** A git worktree of the `vinal` repo. 15 commits ahead of `origin/main`, fast-forward, working tree clean, **not pushed anywhere**. `scripts\node_modules` and `scripts\.browsers` are directory junctions to the Lab worktree's (both gitignored). |
| `C:\Users\email_qufcjsy\dev\vinal-lab` | `lab` @ `9b2525b` | Experimental copy, pushed to `labrepo` (github.com/benw88-creator/vinall-lab → vinall-lab.vercel.app). Supabase CLI linked to the **Lab** project `obqwjntjlyuawmybkddm`. Never merge `lab` into `main` (a pre-push hook blocks `LAB-ONLY.md` from `album-ranking`). |
| `C:\Users\email_qufcjsy\dev\vinal-migration-copies-2026-11-14\` | (not a repo) | Backup of six migration files that were untracked in `vinal`; identical to the branch's. Keep; nothing to do. |

Remote `origin` = github.com/benw88-creator/album-ranking (production, vinall.xyz; the apex 308s to www).
Tools: Supabase CLI `C:\Users\email_qufcjsy\dev\tools\bin\supabase` (v2.116), Node 24, `gh` authenticated. Tests use Edge as Chromium:
`CHROME_PATH="C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"`.

## What the release contains
Built by cherry-picking Lab's 12 feature commits onto `main` (Lab-only config commits, `LAB-ONLY.md`, Lab baseline/scripts excluded), plus 3 release commits.
- **Redesign:** five places (Home, Discover, Rate, Arcade, Profile), new nav, scroll memory. The website gets this too.
- **Apple build for App Review** (`assets/apple.js`, `window.Rights`): ON in the native app always (the app ignores `?rights=deezer`), OFF on the website.
  - Catalogue, art and previews come from Apple's iTunes Search API on the device, with the Apple Music badge and "courtesy of iTunes".
  - Deezer image urls are rewritten before reaching the DOM. No background audio.
  - Terms and Privacy show only build-true lines (`data-app` / `data-web`).
- **VINALL Value** replaces kworb (Wikipedia pageviews, CC0). The server no longer trusts client-sent album names: caller-named valuations are never cached and never accepted for album-pick claims.
- **RocketRun:** daily MusicBrainz music game.
  - A 30-second clock per question, owned by the server and judged on request arrival.
  - Exact-first answer box: autocorrect never submits.
  - Readable type. Server-side judging in `api/rocketrun.js` (route 12 of 12: the Vercel Hobby cap is full).
- **OG numbers #001–#999:** a pinned `profiles.og_number`, and a metal-plate tag beside the OG badge on profiles and in the tutorial.
- **Final iOS Arcade (Ben's decision):** RocketRun, Bid Wars, Artist Charades, Daily Drop, Earworm, Cover Fire, Higher or Lower, Guess from Tracklist, Guess the Year.
  - Hidden on iOS only (code kept): Recall, Guess the Cover, Cover EXTREME (`Rights.gameOff`).
  - Guess the Year on iOS shows the title and artist as text (no sleeve in games).
- **Splash fix:** the page holds still during the 1-second logo flight.
- **Submission material** (in the branch):
  - `app-store-submission/REVIEWER-NOTES.md`
  - `APPLE_REVIEW_FIXES/evidence/APP_REVIEW_RESPONSE.md` (Version 1)
  - `APPLE_REVIEW_FIXES/store-screenshots/01-05*.png` (shot from the Apple build, fictional records)
  - `APPLE_REVIEW_FIXES/IMPLEMENTATION.md`

## Production database: already done, do not repeat
Ben applied these six by hand to production, and they are recorded in its migration history (`migration repair`):
`20261113120000_moments_apple_ids`, `20261113140000_vinall_value`, `20261113160000_rocketrun`, `20261113200000_og_numbers`, `20261113210000_rocketrun_timer`, `20261113220000_rocketrun_og_hardening`.
- Verified read-only: all 77 RPCs the release calls exist; every table exists; `og_numbers` 34 rows = 34 users = 34 profiles numbered; anon cannot read `og_numbers` or call `war_award`; `rr_*` writers are service-role only; kworb rows = 0.
- `20261113140000` already **cancelled pending streams-mode Bid Wars** and purged kworb rows in production (done; not reversible; nobody lost Discs).
- `20261023180000_ratings_rls_consolidate` shows local-only in `migration list`. That is **intentional** (never applied). Leave it.
- `supabase/lab/` files are Lab-only and are not in the branch. Never run them on production.

## Step 1: verify the release (from `vinal-release`)
```bash
cd /c/Users/email_qufcjsy/dev/vinal-release
git fetch origin
git status --short                                    # expect: empty
git log --oneline origin/main..HEAD | wc -l           # expect: 15
git merge-base --is-ancestor origin/main HEAD && echo FF-OK
cd scripts
npm run check                                         # all self-checks + traps must pass
# No Lab addresses in shipped files (expect no output):
cd .. && git grep -n -I -E "obqwjntjlyuawmybkddm|vinall-lab|wildcrate\.vinall\.lab" -- . ':!*.md' ':!scripts'
# No non-production Supabase keys in shipped files (expect no output):
for f in $(git ls-files '*.html' '*.js' '*.json' | grep -v -E "^scripts/|supabase-js"); do node -e "const s=require('fs').readFileSync('$f','utf8');for(const m of s.matchAll(/eyJ[A-Za-z0-9_-]{10,}\.([A-Za-z0-9_-]{20,})\./g)){let r;try{r=JSON.parse(Buffer.from(m[1],'base64url').toString()).ref}catch(e){continue}if(r&&r!=='cqfxyebejpkyhswolrwi')console.log('$f',r)}"; done
# No Lab-only files (expect no output):
git ls-files LAB-ONLY.md supabase/lab scripts/lab-leakcheck.mjs scripts/lab-retarget.mjs
# No private keys added (expect no output):
git diff origin/main HEAD | grep -E "^\+" | grep -i -E "service_role\"?\s*[:=]\s*['\"]ey|BEGIN (RSA|EC|PRIVATE)|sk_live" 
```
Browser tests (about 15 minutes for Chromium, 5 for WebKit). Run them one after the other, never in parallel: they share the local server and parallel runs cause false failures.
```bash
cd /c/Users/email_qufcjsy/dev/vinal-release/scripts
export CHROME_PATH="C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" PORT=4392
npx playwright test --project=chrome --reporter=line
npx playwright test tests/rights.spec.mjs tests/rocketrun.spec.mjs tests/onboarding.spec.mjs tests/redesign.spec.mjs tests/splash-flight.spec.mjs --project=webkit --reporter=line
```
Last results: Chromium 147 passed / 1 failed / 5 skipped; WebKit 40 passed / 1 failed. **Two known intermittent tests**; re-run them alone, up to 3 times, before judging:
- `auditfixes.spec.mjs` "#1 nothing is claimed under the tutorial; it claims when the tutorial ends". This is a timing flake: the auto-claim sometimes lands after the test's 5s poll. It is equally flaky on the commit before the final changes (4/6 vs 5/6 passes).
- `splash-flight.spec.mjs` "lands on the mark when the hero opens above the header mid-flight" (WebKit). It failed once under load, then passed 3/3 alone.

Any **other** failure is a regression: stop and report it.
Lab-only scripts (`scripts/rocketrun.route-test.mjs`, `scripts/rocketrun-live.mjs`) deliberately refuse non-Lab keys; don't run them.

## Step 2: merge and push (from `vinal`)
```bash
cd /c/Users/email_qufcjsy/dev/vinal
git status --short                 # expect only: ?? scripts/sql-checks/demo-account.sql
git fetch origin
git rev-parse main; git rev-parse origin/main   # both must be 1b82d0a462e3...; if origin/main moved, STOP and report
git merge --ff-only release/apple-resubmission
git log --oneline -1               # expect b2d2773
git push origin main               # this is the production deploy (Vercel auto-build)
```
Then confirm the Vercel build:
```bash
until s=$(gh api repos/benw88-creator/album-ranking/commits/b2d2773/status --jq .state) && [ "$s" != pending ]; do sleep 15; done; echo "$s"
```
`failure` → stop and report. Don't redeploy manually.
A rejected deploy most often means the 12-function cap (trap 11), but the branch has exactly 12 routes.

## Step 3: post-merge production checks (read-only)
```bash
curl -s -o /dev/null -w "%{http_code}\n" https://www.vinall.xyz/                       # 200
curl -s "https://www.vinall.xyz/api/rocketrun?op=day" | head -c 200                   # JSON with "day" and 5 "questions"
curl -s https://www.vinall.xyz/arcade/rocketrun/index.html | grep -o 'main.js?v=[0-9]*'  # main.js?v=4
curl -s https://www.vinall.xyz/ | grep -o 'apple.js?v=[0-9]*'                         # apple.js?v=7
```
The service worker is stale-while-revalidate, so a browser may need two reloads to show the new build.

Then report to Ben. These checks need his account, so list them for him rather than doing them:
- Open vinall.xyz signed in: the profile shows OG `#0NN` beside the OG badge, and RocketRun plays a question with the 30s clock.
- `/?rights=apple` previews the Apple build: no Recall or cover games; Guess the Year shows text clues.

## Step 4: after the merge, before TestFlight
1. **Bring Lab up to date** (optional, keeps Lab honest). Cherry-pick **only `b2d2773`** onto `lab` in `C:\Users\email_qufcjsy\dev\vinal-lab`. Do NOT take `da5ee6c` or `1f4f23c`: they switch addresses and keys to production. Resolve any `?v=` conflicts by taking the higher number. Run `node scripts/lab-leakcheck.mjs` (must print "Clean") and push with `git push labrepo lab:main`.
2. **Native build (Ben, on the Mac):** pull `main`, then:
   ```bash
   cd app
   npm install
   npm run sync
   ```
   Archive in Xcode (team EXCUS LTD `9BS9SUW9B3`, bundle `xyz.wildcrate.vinall`) and upload to TestFlight. `sync` copies `index.html`, `offline.html`, `privacy.html`, `terms.html`, `manifest.webmanifest`, `assets/`, `dither-frames/` and `arcade/`.
3. **iPhone checks in TestFlight:**
   - Sign up a new account: the OG badge and number appear together in the tutorial.
   - Play RocketRun, and background the app mid-question: the clock keeps time, and it auto-passes at 0.
   - No Recall, Guess the Cover or Cover EXTREME anywhere: Arcade, Discover prompts, reminders, the leaderboard list, `#recall`.
   - Guess the Year shows text clues; Tracklist works.
   - Previews stop when the app leaves the foreground.
   - Terms and Privacy show no Deezer or website wording.
   - Sign in with Apple works.
4. **App Store Connect (Ben):**
   - Upload the 5 screenshots from `APPLE_REVIEW_FIXES/store-screenshots/` (remove all old ones and any preview video).
   - Paste the notes block from `app-store-submission/REVIEWER-NOTES.md`.
   - Fill in the demo account (still a placeholder there): it must be able to sign in and have at least 25 rated albums so every Arcade game is unlocked (Bid Wars and Higher or Lower need 25, Guess the Year 12).
   - Send **Version 1** of `APPLE_REVIEW_FIXES/evidence/APP_REVIEW_RESPONSE.md` with its listed attachments.
   - Check the privacy label and age rating against `STORE-SUBMISSION.md`, then submit.

## Known risks and recommended follow-ups (need Ben's approval; not part of the merge)
- **[Recommended before submitting] The Apple build can stall up to ~60s.** `assets/apple.js` `slot()` allows 20 iTunes calls a minute per device (Apple's limit) in one shared queue. At start-up the app resolves each existing rated record by name (2 searches each), so an account with 10+ ratings uses the whole minute. A user tap then waits: search, an album page, or an artist game ("Loading albums…" for ~60s, reproduced in tests). A reviewer with a seeded demo account could hit this.
  - Fix idea: two priority lanes, so user-initiated `/api/catalogue` and `/api/preview` calls take the next free slot ahead of background prefetch (For You warm, the art and name resolution). Keep the 20-a-minute total.
  - This was already in the build before this round.
- **MusicBrainz rating counts** (RocketRun's early rarity estimate) are CC BY-NC-SA, not CC0. Fine while VINALL is non-commercial and credits MusicBrainz, which it does. If VINALL ever charges money, swap that estimate for something else.
- **Arcade nav badge** sits at 3–4 most of the time (counts the dailies). It's a UX note, not a release blocker.
- **The website gets the redesign:** returning web users will see the new navigation at the same time.
- **Every signup consumes an OG number**, test and spam accounts included (numbers are permanent and never reused).
