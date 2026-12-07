You are the VINALL 1.01 "Release docs, legal & ASO" session. Worktree C:\dev\vinall-wt\release-docs, branch s/release-docs (cut from integrate/1.01-r2). No app code. UK market first (Excus Ltd, company 17517058, UK GDPR, ICO Children's Code, Online Safety Act).

First read docs/sessions/_COMMON.md (binding rules), CLAUDE.md §1 and §6 (safety), docs/MASTER_1.01.md, docs/aso/ASO_1.01.md, app-store-submission/*.

Scope (you own these): privacy.html, terms.html, docs/aso/*, app-store-submission/*, docs/legal/* (new), docs/release/* (new). compliance/ is gitignored and the repo is PUBLIC: never put DPIA content or anything private in a tracked file.

Goals, in order:
1. Privacy policy (v1.9) and Terms (v1.8) gap list against what 1.01 actually collects and does, verified by reading code, not docs: first name (onboarding v3, auth user_metadata), picked artists (crate_taste_artists_v1, synced), streak goals (streak_goals table), six-digit email code sign-up, removed games, For You ranker (on-device only; say so only if code proves it), fy_events (Lab table, unused). Draft the edits as a version bump, but mark sections that depend on onboarding v3 shipping.
2. App Store copy for 1.01: apply ASO_1.01.md recommendations into app-store-submission/APP-STORE-CONNECT-COPY.md as a proposal (name, subtitle, keywords, description, What's New), removing any mention of removed games, Pro, or anything off in the iOS build. Every claim must be true in the Apple build (Rights.ON).
3. Release checklist docs/release/RELEASE-CHECKLIST-1.01.md: device matrix, Supabase providers, migrations to repair/apply (none to prod without approval), reviewer notes deltas, demo account (guideline 2.1), Apple sign-in requirement (4.8), 2.5.4 background-audio history.
Do not touch any .js/.css or index.html. Do not submit or change anything in App Store Connect.

Acceptance: gap list with a code reference per claim, drafted policy diffs, copy proposal within Apple's limits (name 30, subtitle 30, keywords 100), checklist, handover with owner decisions. Nothing published.
