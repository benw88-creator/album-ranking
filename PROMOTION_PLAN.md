# Promoting Lab to vinall.xyz — state on 2026-12-03 (NOT promoted)

## Facts established
- Two repos: Lab = `benw88-creator/vinall-lab` (this checkout, `lab-premium`, Supabase `obqwjntjlyuawmybkddm`, vinall-lab.vercel.app); production = `benw88-creator/album-ranking` (`main`, Supabase `cqfxyebejpkyhswolrwi`, vinall.xyz). Lab is retargeted: production ref, anon key, `vinall.xyz`/`www.vinall.xyz` (collapsed into ONE host), bundle id and AASA were text-replaced (`scripts/lab-retarget.mjs`), so the change is not mechanically reversible.
- Common ancestor `1b82d0a`. Lab has 42 commits since; production has ~11 ("Release:" cherry-picks of Lab features with production-specific edits, iOS build 1.0 (2), RocketRun recovery, legacy-artwork fix, phone.sh).
- Trial `git merge lab-premium` onto production main (scratch worktree, aborted, nothing pushed): **29 conflicting files**, including add/add conflicts in `assets/shell.js` (13 hunks), `assets/apple.js`, `assets/nav.css`, all of RocketRun, `api/rocketrun.js`, `api/_streams.js`, plus `index.html`, `privacy.html`, `terms.html`.
- Production DB: only `20261023180000` (ratings RLS consolidate, perf-only) is unrecorded. Lab-only extras: `20261116120000_pro_foundation` (do NOT apply: Pro is not meant to ship yet), `20261117120000_challenge_respects_blocks`, `20261203120000_album_listens` (needed by Listened; applied and checked on Lab only).
- Backup taken before any change: `~/VINALL-db-backups/2026-12-03-prod/{schema,data}.sql` (pg_dump via Docker; production has no PITR).

## Why it was not promoted
The conflicts are production's own iOS-specific decisions (hidden games, iOS Arcade, RocketRun hardening) against Lab's redesign (five places, Apple pass, glass tab bar). Choosing sides per hunk unattended would risk the live site and the behaviour the reviewed binary expects from `/api/*`. That is a human-reviewed merge, not a script.

## Safe path when you want it
1. `git worktree` from `prod/main` (exists at `$TEMP/promo`, branch `promote/lab-1.2`, clean).
2. Merge `lab-premium`; resolve per file, preferring production for `api/*` response shapes the 1.0 binary uses (`/api/preview`, `/api/catalogue`, `collection-buy`) and Lab for UI. Reverse the retarget by hand (`vinall-lab.vercel.app` → `www.vinall.xyz` for API/links, apex for human-facing text; bundle id `xyz.wildcrate.vinall`; AASA app id).
3. `node scripts/lab-leakcheck.mjs` inverse check: no `obqwjntjlyuawmybkddm`, no `vinall-lab`.
4. Push the branch (not `main`) → Vercel preview of the production project → smoke test sign-in, rate, For You, Arcade, Market on a throwaway account.
5. Apply to production in order: `20261117120000_challenge_respects_blocks`, `20261203120000_album_listens` (both idempotent, additive), after a fresh dump. Skip `pro_foundation` and `20261023180000`.
6. Merge to `main`; watch the deployment status; keep `git tag pre-lab-promotion` on the old `main` for rollback (`git revert`/redeploy previous deployment in Vercel).
