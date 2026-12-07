# Release docs, legal and ASO: handover (2026-12-05)

Session `s/release-docs` in `C:\dev\vinall-wt\release-docs`, cut from `integrate/1.01-r2`. No app code was touched. No `.js` or `.css` file, `index.html`, `privacy.html` or `terms.html` was changed. Nothing was pushed, deployed, or entered in App Store Connect or Supabase.

## What changed (one commit on `s/release-docs`)
- `docs/legal/GAP-LIST-1.01.md` (new). Gaps in the privacy policy and terms against the 1.01 code. Every row cites the code it rests on.
- `docs/legal/POLICY-DRAFTS-1.01.md` (new). Diff-style drafts: Privacy v1.9 → **v1.10**, Terms v1.8 → **v1.9**. Each block is tagged [1.01], [ONB3] (only if onboarding v3 ships) or [OTP] (only once Confirm email is on, after release).
- `app-store-submission/APP-STORE-CONNECT-COPY.md`. New "1.01 PROPOSAL" section with name, subtitle, keywords for en-GB and en-US, promo text, description and two What's New variants. All counts were checked with a script and are within limits. The section records the corrections made to the ASO draft and lists what is false in the live 1.0 copy. Also adds notes on the age-rating questionnaire and the privacy label.
- `app-store-submission/REVIEWER-NOTES.md`. The 4.2 paragraph no longer cites RocketRun. A "1.01 deltas" section was added.
- `app-store-submission/CHECKLIST.md`. The stale `UIBackgroundModes: audio` ✅ is corrected, and the 4.2 line no longer cites lock-screen controls.
- `docs/release/RELEASE-CHECKLIST-1.01.md` (new). Covers the device matrix, Supabase providers and 4.8, the migration table (nothing goes to prod without approval), App Store Connect steps, the demo account (2.1), and the 2.5.4 history.

## Tests run
- `node scripts/traps.mjs`: ok, 11/12 routes, all traps clear.
- `node scripts/lab-leakcheck.mjs`: clean. It skips `*.md`, and only Markdown files changed.
- Playwright was not run. No runtime file changed, and the legal pages are untouched. When master applies the policy drafts to the HTML, run `rights.spec.mjs` and `audit.spec.mjs`, the two specs that read `privacy.html`.

## Findings that need someone other than this session
1. **A2: the first name becomes the public username** (`assets/onb.js:868-885`, `ensureUsername`). This applies to 13–17s too, which conflicts with the Terms' advice and with Children's Code minimisation. Owner decision L1. The fix is in the auth-onb session's files.
2. **B7: Grooves, public or private?** The privacy policy says memberships are public. The store copy said "private groups". The base RLS for `groove_members` is not in the repo. Needs a read-only `pg_policies` check on Lab (requires `npx supabase login`, D16).
3. **B6: the Bid Wars "Score" (market) mode button is still in the markup** (`index.html:11166`), although CLAUDE.md calls the mode parked. If `DISCOGS_TOKEN` is unset it returns 500. Product call for master or the UI2 session.
4. **No in-app "policy updated" notice exists**, but the privacy policy's Changes clause promises one when stored data changes (L3).
5. **Resend** (email code SMTP) is a new US processor. The transfer mechanism is not verified (L2).

## Unverified
- How any game behaves on a device under `Rights.ON`. Only Guess the Year has a test. The store copy names only Daily Drop (⏳ check), Earworm, Guess the Year and Guess from Tracklist.
- The "Listen on Apple Music" badge on For You cards after UI2. The test covers the album page only.
- Apple's current 4.8 text and the revised 2025 age-rating questionnaire were not re-read this session. Both are marked "verify in ASC".
- The production migration history (not read from this PC).
- The DPIA in `compliance/` (gitignored) has not been opened or updated.

## Requests for master
- Apply policy blocks P0, P4, P5, P7 and T0 (plus T3 if L-approved) to `privacy.html` / `terms.html` for 1.01, or let this session do it on instruction. Then run `rights.spec` and `audit.spec`. Add the ONB3 blocks only if D1 = v3. Add the OTP blocks only at the email-code flip.
- Raise A2 with the auth-onb session (do not derive a public username from the first name, at least for non-adult bands).
- Record in MASTER W12/W13 that the drafts, copy proposal and checklist exist (MASTER is master-owned).

## Decisions for the owner
| # | Decision | Recommendation |
|---|---|---|
| L1 | Should onboarding v3 build the public username from the first name? | No. Use a neutral handle (e.g. `listener_4821`) and let people choose. If kept, the privacy policy must say so (draft P1, alternative sentence). |
| L2 | Resend transfer safeguard (UK IDTA/Addendum or Data Bridge) | Confirm before the email code is switched on. Update the DPIA in `compliance/`. |
| L3 | In-app notice for the policy change | Show a one-time "We've updated our privacy policy" line when the ONB3/OTP blocks ship. P4, P5 and P7 are clarifications and do not need one. |
| L4 | One support email (`hello@excus.co.uk` vs `vinall.support@gmail.com`) | Pick one for the support page, the legal pages and App Store Connect before 1.01. |
| L5 | Name change to `VINALL: Rate Albums & Songs` | Yes (ASO §4). It needs this build, so decide before archiving. |
| L6 | Secondary category | Social Networking (ASO §5) or Entertainment. |
| L7 | Terms T3 (The Draw clause) | Add it. It states the "no cash value, odds shown" basis in the Terms. |
| — | D1, D2, D6 | Open in MASTER §10; several drafts here depend on D1. |
