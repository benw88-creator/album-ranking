# Privacy policy v1.10 and Terms v1.9: draft edits for 1.01

**Draft. Not published.** `privacy.html` and `terms.html` are unchanged. Gap numbers (A1…) refer to [`GAP-LIST-1.01.md`](./GAP-LIST-1.01.md).

When applying these edits to the HTML:

- Keep each line's `data-app` / `data-web` attribute. The documents hide whichever build a line does not apply to.
- Apply a block only when its condition is met:
  - **[1.01]**: always.
  - **[ONB3]**: only if onboarding v3 ships (D1).
  - **[OTP]**: only when "Confirm email" is switched on, which happens after 1.01 is on the App Store (`docs/email-otp-rollout.md`).
  - If ONB3 or OTP blocks are added later, bump the version again then.
- After editing, run `scripts/tests/rights.spec.mjs` and `audit.spec.mjs`, the two specs that read the legal pages, plus `node scripts/traps.mjs`. Bumping the `?v=` of anything that links to these pages is master's job.

---

## Privacy policy: v1.9 → v1.10

### P0 [1.01] Header
```diff
- Effective 13 November 2026 · Version 1.9
+ Effective <release date> 2026 · Version 1.10
```

### P1 [ONB3] What we collect → Account (A1, A2)
Add after the existing Account sentence:
```diff
  <li><b>Account.</b> Your email address and an encrypted password, handled by Supabase Auth; we never see the password. If you sign in with Apple or Google, we receive the email address (or Apple's private relay address) and the name they share, and no password.
+ The first name you give when you join is kept with your login and used to greet you in the app. It is not shown to anyone else.</li>
```
**The last sentence is only true if decision L1 is taken** (stop `ensureUsername()` deriving the public username from the first name, `assets/onb.js:868-885`). If the code stays as it is, use this sentence instead:

> If you have not chosen a username, we suggest one made from your first name, which other people can see. You can change it at any time in your profile.

For a 13–17 account the replacement still conflicts with the Terms' advice to choose a username that does not identify you. The recommendation is the code change.

### P2 [OTP] What we collect → Account (A5)
```diff
+ When you sign up we email you a six-digit code to confirm your address.
```

### P3 [ONB3] What we collect → Your music and profile (A3, A4)
```diff
  <li><b>Your music and profile.</b> The albums and songs you rate, with scores, notes, lists, diary entries, the answers you give on Today, comments and Community Choice picks.
+ The artists you pick when you join and, if you set one, your streak goal and when its reward was paid.
  Your username, avatar, bio and anything else you add to your profile.</li>
```

### P4 [1.01] What we collect → Usage events (B1)
```diff
- <li><b>Usage events and crash reports.</b> Which questions were shown, answered or skipped (linked to your account, with no message content), and the error message and page address when something breaks.</li>
+ <li><b>Usage events and crash reports.</b> Which parts of VINALL you use, for example that a rating was saved, a Today question was answered or skipped, a game was played or an import finished. These are linked to your account and never include what you wrote. When something breaks, we record the error message and page address.</li>
```

### P5 [1.01] On-device paragraph (B2, A6)
```diff
- The app also keeps a working copy of your ratings, diary, game progress and Replay summaries on your device, along with your login session and theme, so it is fast and works offline.
+ The app also keeps a working copy of your ratings, diary, game progress and Replay summaries on your device, along with your login session, theme and the sign-in method you used last, so it is fast and works offline. For You's record of what you skipped or marked Not for me stays on your device only.
```

### P6 [OTP] Services we use (A5)
Add a list item:
```diff
+ <li><b>Resend</b> sends our account emails (sign-up codes and password resets) on our behalf, so it receives your email address and the message.</li>
```
Before publishing, check two things. First, that password-reset mail also goes through Resend: custom SMTP in Supabase applies to all auth mail, so it should. Second, that a transfer safeguard covers Resend (US). If it relies on the UK International Data Transfer Addendum rather than the Data Bridge, add to **Where it is held**:
```diff
+ Resend, which sends our emails, is based in the United States; transfers to it are covered by the UK International Data Transfer Addendum.
```
(Use whichever mechanism is actually in place. The owner has to confirm it. Not verified here.)

### P7 [1.01] Legal basis and profiling (B2)
```diff
  Replay, Music DNA, About You and Taste Match analyse your ratings and listening to describe your taste.
+ For You chooses records and songs from your ratings, the artists you rate and pick, and what you skip. That choosing is done on your device. The list of cards you have already been shown is saved with your account, so you are not shown them twice on another device.
  The results are shown to you and, for Taste Match, to the person you are compared with, only where your ratings are public.
```
"The artists … you pick" depends on ONB3. Without v3, drop "and pick".

### P8 [1.01] Changes (B11)
No text change. The current clause promises: "If we change what we store or who can see it, we will … tell you in the app." P4 and P5 are clarifications. P1 to P3 and P6 are new data, and they trigger that promise. **Owner decision L3** (see the handover): build a one-time notice, or ship P1–P3/P6 only together with a release that has one.

---

## Terms: v1.8 → v1.9

### T0 [1.01] Header
```diff
- Effective 13 November 2026 · Version 1.8
+ Effective <release date> 2026 · Version 1.9
```

### T1 [OTP] Your account (C2)
```diff
  You must be 13 or over. We ask your age group when you first sign in and close accounts belonging to under-13s.
+ When you sign up with an email address, you confirm it with a code we send you.
```

### T2 [ONB3] Discs and in-app items (C1)
Add after "Boosts such as Streak Freeze…":
```diff
+ If you set a streak goal, its Discs are paid once, when your daily streak first reaches the goal. Nothing is taken away if your streak breaks; the goal simply waits. We may change the rewards for goals set in future.
```
The reward amounts are **not** stated, because D6 (3k/10k/25k/75k) is still open.

### T3 [1.01, recommended] Discs and in-app items: The Draw (C3)
```diff
+ The Draw gives a random prize for Discs. The odds of every prize are shown in the app before you spin. Prizes are in-app items or Discs and, like Discs, have no cash value.
```
This states the point that keeps The Draw outside UK gambling regulation: Discs cannot be bought and nothing can be cashed out. Have it read by whoever gives the gambling advice CLAUDE.md §6 asks for, if that advice is ever taken.
