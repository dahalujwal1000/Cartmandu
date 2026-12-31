# ADR 0013: Sign in by mobile number, "keep me signed in", password reset, sign-in popup

- Status: Accepted
- Date: 2026-12-10

## Context

The owner supplied a login design (`docs/design/login/`: spec and HTML prototype) with mobile
number + SMS code as the main way in, email + password second, Google, "Keep me logged in" and
"Forgot password?". On 2026-12-10 they chose: a **popup** rather than a full page, the site's
**indigo** brand rather than the prototype's crimson, phone sign-in **with codes in the dev log**
(no SMS provider), "keep me signed in" and password reset, and **no Facebook**.

## Decision

1. **Phone sign-in.** `POST /auth/otp/request {phone}` texts a 6-digit code (202
   `{resend_after}`); `POST /auth/otp/verify {phone, code, full_name?, remember}` signs in.
   - Codes are HMAC-SHA256 hashed with the server secret, live 5 minutes, allow 5 wrong tries,
     and are single use. A new code ends the old one. One code per 30 seconds and 5 an hour per
     number; per address, 10 requests per 10 minutes and 20 checks a minute.
   - A number with no account answers 422 `name_required` without using up the code; the popup
     asks for a name and sends the same code again, which creates a **buyer** (no email, no
     password).
   - The number lives in a new unique `users.sign_in_phone`. The existing `users.phone` is a
     contact number typed at checkout, never proven and sometimes shared, so it never signs
     anyone in. A shopper who later proves the same number gets a separate account; linking is
     future work.
   - No SMS provider: the console sender writes the code to the API log in development and test
     only (AGENTS.md 8.4). `make otp` shows it.
2. **Keep me signed in.** Login, phone and Google requests take `remember` (default true). False
   gives cookies with no `Max-Age`, which end when the browser closes. The choice rides in the
   refresh token (`rem` claim) so a refresh keeps it. The popup shows the box on the email form
   (unticked, as in the design); phone and Google sign-ins remember.
3. **Password reset.** `POST /auth/password/forgot {email}` always answers 202 and, for an active
   account, logs a link `…/reset-password#token=…` (token in the fragment, so it never reaches a
   server log or Referer). Tokens are random 256-bit values stored as SHA-256 hashes, last 30
   minutes, work once, and a newer link ends older ones; at most 3 links an hour per account.
   `POST /auth/password/reset {token, password}` sets the password and bumps `token_version`,
   signing out every device. Google-only and phone-only accounts with an email can use it to add
   a password.
4. **The "Continue with email" step from ADR 0012 is removed**, with its `POST /auth/email-check`
   route: the design has an Email tab with both fields, so the API no longer says whether an
   email is registered (registration still does, as `email_taken`).
5. **Popup.** Sign-in links in the header, footer, checkout and register page open a dialog over
   the current page (a bottom sheet on phones); shoppers stay where they were, staff go to their
   own area. `/login` remains a full page (protected pages, shared links, new tabs) with the
   design's brand panel. `?next=` and `state.from` are followed only for same-site paths.

## Deviations from the design files

- Indigo brand tokens, Eczar/Mukta fonts and the current logo instead of crimson, Anek
  Devanagari and the pagoda mark (owner's choice: one brand across the site).
- "Sign in" wording, as everywhere else on the site, instead of "Log in".
- Perk copy changed to what Cartmandu does: no SMS order updates exist, and buyers cancel (with
  refund) rather than start returns.
- The phone tab says that no real SMS is sent, instead of promising a texted code (2026-12-22).
  Mobile number stays the first tab.
- Where codes or emails reach nobody (`OTP_SENDER=order_page`, `EMAIL_SENDER=log`, as on the
  hosted demo), the phone tab and the form for a reset link are not shown; "Forgot password?" says
  what helps instead (2026-12-29). `/site/policies` tells the website and the app. With
  `EMAIL_SENDER=resend` the link goes to real mailboxes ([ADR 0055](0055-real-emails-for-a-new-password.md)).
- No Facebook button, no Terms/Privacy line (those pages do not exist), no separate top bar (the
  site header already has the language switch and links), Google only when configured.

## Consequences

- Two tables (`login_codes`, `password_resets`) and one column; migration `d9a4c6e2f1b8`.
- Rate limits are per process, like the rest (ADR 0003).
- A real SMS or email provider replaces the console sender behind the same two methods.
