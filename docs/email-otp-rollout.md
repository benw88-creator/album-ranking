# Email-code sign-up: production rollout (for 1.01)

Production = Supabase `cqfxyebejpkyhswolrwi`. Nothing here has been applied to it. Do it by hand in the dashboard (never `supabase config push`), after the Lab pass is green (`OUT=<dir> node scripts/lab-otp-live.mjs` all PASS).

## The ordering rule
"Confirm email" is project-wide. The released 1.0 app bundles the old sign-up screen, which has no code box. If Confirm email is ON while 1.0 is still in people's hands, a new 1.0 user signs up, gets a code email, and has nowhere to type it.

1. Ship the web build (vinall.xyz) and 1.01 to the App Store first. Behaviour is unchanged while Confirm email is OFF (signup returns a session, straight in; covered by a test).
2. Wait until 1.0 is not a meaningful share of new sign-ups, or accept that gap knowingly.
3. Only then flip the dashboard settings below. Web users on the new build are fine immediately.

## Before flipping (read-only)
- [ ] SQL editor: `select count(*) filter (where email_confirmed_at is null), count(*) from auth.users;` Anyone unconfirmed will hit the code screen on next login (tested against a mock; not against prod).
- [ ] App Review demo account (guideline 2.1) must be pre-created and confirmed; a reviewer cannot read a code from your inbox.
- [ ] Reach referrals: the "confirmed email" gate only starts meaning something once this is on. No code change needed.

## Dashboard, in this order
1. **Resend**: production domain verified (SPF, DKIM, and a DMARC record); a separate production API key, sending access only. Do not reuse the Lab key.
2. **Auth → SMTP**: host `smtp.resend.com`, port 465, user `resend`, password = that key, sender on the verified domain. Same From name as Lab.
3. **Auth → Rate limits**: custom SMTP defaults to a low hourly email cap. Raise it above expected sign-ups per hour, keep the per-address resend interval at 60s (the app's countdown assumes it).
4. **Auth → Email**: OTP length **6**, OTP expiry **3600** (the email says "an hour"). Check both on the Lab dashboard first (not verified by me: no API access).
5. **Auth → Templates → Confirm sign up**: subject `{{ .Token }} is your VINALL code`; body = `supabase/email-templates/confirm-signup.html` pasted whole. Leave Reset password / Magic link / Change email templates alone (they stay link-based on www with `token_hash`).
6. **Auth → Providers → Email**: Confirm email **ON** (last step).
7. Site URL / redirect allow-list: unchanged (this flow has no redirect).

## After flipping
- [ ] Real sign-up with a fresh address on the live site: code arrives, subject shows digits, Continue works, lands on Home.
- [ ] Same on a TestFlight 1.01 build on a phone: "From Mail" suggestion appears above the keyboard.
- [ ] Sign-up with an existing confirmed address: "already exists, log in".
- [ ] Log in with an existing account: unchanged.
- [ ] Inbox placement: Gmail, iCloud, Outlook, not spam.
- [ ] Watch `client_errors` for `auth signup failed` (a 500 means SMTP is down; users see "couldn't send your code").

## Rollback
Turn Confirm email OFF. Accounts created while it was ON and never confirmed stay unconfirmed and cannot password-log-in; confirm them deliberately (`update auth.users set email_confirmed_at = now() where email_confirmed_at is null and created_at > '<flip time>'`). Not rehearsed on Lab.

## Template notes
`supabase/email-templates/confirm-signup.html` is pasted whole, starting at `<!DOCTYPE`; it has no comments because everything in it is sent. Subject: `{{ .Token }} is your VINALL code`. Keep the six digits as one unbroken run of text (no spaces or spans between them) or iOS AutoFill will not see them. The client is fixed at six digits, so Email OTP Length must be 6. Designed dark-only (`color-scheme: dark`, bgcolor on the canvas) so it reads the same in light and dark mode.
