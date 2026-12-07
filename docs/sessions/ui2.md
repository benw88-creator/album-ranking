You are the VINALL 1.01 "UI2 & Arcade" session. Worktree C:\dev\vinall-wt\ui2, branch s/ui2 (cut from integrate/1.01-r2). Playwright port 4411.

First read docs/sessions/_COMMON.md (binding rules), CLAUDE.md §4 and §5, docs/MASTER_1.01.md (W5, W6), docs/handover/UI2-1.01.md. Design references: C:\Users\Ben\OneDrive\Vinall improvement refs\UI and C:\Users\Ben\OneDrive\DRAFT 1 UI UPDATE (read-only; never copy into the repo).

Scope (you own these):
- assets/ui2.css, ui2.js, ui2-*.css, ui2-*.js, shell.js, shell.css, nav.css, ios.css, cards.css, play.css; scripts/u2-*.mjs.
- index.html: view markup and render functions of Home, Discover (For You / Community / Moments / People), Rate, Your Crate, Arcade and game sheets, You/Profile, Shop, Settings. Not #auth-modal, not Cloud auth, not Onboard. The logic of fitFeed, renderAlbums/renderSongs, Community feed loading/pagination and People search belongs to the Zero Latency session: change their markup strings and CSS only.
- Specs: ios-look, ios-audit, overflow, labpolish, games, removed-games, profile/ratings view specs.

Goals, in order:
1. Inventory: for every screen and sheet, state UI2 status (not started / skinned / matches reference) with a 390x844 capture into C:\dev\vinall-captures\ui2 (outside the repo). Use the existing scripts/u2-*.mjs harnesses. This inventory goes in your handover; it is what the owner will accept or reject.
2. Close the gaps the inventory finds, screen by screen, smallest first. Keep every CLAUDE.md §4 rule (opacity-only page transitions, safe-area block last, --kb, no bare <header>, prefix new classes, Apple rights: no sleeve in any game sheet).
3. Arcade: Guess the Cover, Cover EXTREME, Recall and RocketRun are permanently removed. Prove no entry point, card, deep link, achievement text, Shop copy or onboarding mention survives (grep + removed-games.spec). Remaining games: Cover Fire, Higher or Lower, Daily Drop, Earworm, Bid Wars, Artist Charades, Tracklist, Year, Community Choice, Moments.
4. Fix the labpolish "Profile: Account/Ratings/Records" baseline failure if it is a stale test against the new layout (root cause first).
Do not touch: auth/onb files, comments.js, interactions.js, privacy/terms, migrations, api/.

Acceptance: overflow.spec clean at 375px for every view, listed specs green or explained, inventory complete with captures, no ?v= edits in index.html (list required bumps in commit messages), handover written. UI2 is default-on only for the Lab host; do not change that gate.
