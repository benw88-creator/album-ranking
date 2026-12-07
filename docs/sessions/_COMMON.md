# Rules every VINALL 1.01 session follows (read before anything else)

- Read `CLAUDE.md` and `docs/MASTER_1.01.md` first. MASTER is the single source of truth; RELEASE_1.01.md is history.
- Lab only. Never touch production (`album-ranking`, vinall.xyz, Supabase `cqfxyebejpkyhswolrwi`, the App Store build). This repo has no `prod` remote and a pre-push hook that refuses album-ranking: do not add or bypass either.
- Work only in your own worktree and branch. Do not commit to `integrate/*`, `main` or another session's branch. Do not merge. Do not deploy (no `vercel`, no `--prod`). Do not push unless the owner tells you to.
- Do not run `supabase db push`, `migration repair`, `config push`, or any SQL that writes to the Lab database without the owner's explicit OK in this session. Read-only queries are fine once `npx supabase login` has been done.
- Never edit another session's owned files (see MASTER §6). If you need a change there, write it down under "Requests for master" in your handover instead.
- `index.html` is shared. Keep edits to the regions your scope names. **Do not edit `?v=` query strings in `index.html`.** When you change an asset, say in the commit message which asset needs which bump (e.g. `needs: onb.js ?v=+1`); master applies version bumps at integration.
- Before every commit: `node scripts/traps.mjs`, `node scripts/lab-leakcheck.mjs`, and the specs listed in your scope. Run Playwright with Edge and a fresh port:
  `cd scripts; $env:CHROME_PATH="C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"; $env:PORT=<your port>; npx playwright test --project=chrome <specs>`
- Memory: one Playwright worker (the config already says so), no sub-agent swarms, at most one helper agent at a time.
- "Done" means implemented + tested here. Never write "accepted"; only the owner accepts. Never claim device behaviour you did not measure on a device.
- Finish by writing `docs/handover/<SESSION>-HANDOVER.md` on your branch: what changed (commits), tests run with results, what is unverified, requests for master, decisions for the owner.
