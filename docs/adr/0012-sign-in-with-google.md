# ADR 0012: Sign in with Google for shoppers and sellers

- Status: Accepted
- Date: 2026-12-09

## Context

The owner asked for "Continue with Google". Accounts so far use email and password (ADR 0003:
argon2 hashes, JWTs in HttpOnly cookies, CSRF double submit). Admins hold the most power in the
system (verification, refunds, releases) and need stronger protection, not a second way in.

## Decision

1. **Google Identity Services in the browser, ID token check in the API.** The web loads
   Google's script and renders Google's own button (its branding rules ask for it). Google
   returns a signed ID token; the web posts it to `POST /auth/google`. The API checks the RS256
   signature against Google's published keys (cached, refetched when Google rotates them), the
   audience (our client ID), the issuer (`accounts.google.com`), the expiry (30 seconds of
   leeway) and that Google verified the email. Then it sets the same session cookies as a
   password sign-in. No client secret exists in this flow; the client ID is public by design and
   is served by `GET /auth/google/config` (null hides the button).
2. **New dependency: `pyjwt[crypto]`** (adds `cryptography`), approved by the owner on
   2026-12-09. PyJWT was already used; RS256 needs `cryptography`.
3. **Who.** Buyers and sellers may sign up and sign in with Google. A new seller gives a business
   name and PAN first and starts `pending` like any seller. **Riders and admins cannot**: a
   Google sign-in whose email belongs to one answers 403 `google_not_allowed`, and nothing is
   linked.
4. **Matching accounts.** By Google's stable account id (`sub`, stored in `users.google_sub`,
   unique) first; then by email, which links the Google account to an existing buyer or seller
   (Google has verified that the person owns the email). An email already linked to a different
   Google account is refused. An existing account signs in as what it is: asking to "sell" with
   a Google account that is already a shopper does not turn it into a seller.
5. **Stored data.** Email, name (or the email's local part) and the `sub`. No photo, no Google
   tokens. Google-only accounts have no password; the password form cannot sign them in.
6. **Limits.** The same rate limit as the password sign-in (10 a minute per client).

## Continue with email (superseded)

A "Continue with email" step and `POST /auth/email-check` were added the same day and removed on
2026-12-10 by ADR 0013, when the owner's login design replaced that screen.

## Admin accounts

Admins keep email and password, and should get a second factor next: a 6-digit code from an
authenticator app (TOTP, RFC 6238), required at every admin sign-in, with one-time recovery
codes, a shorter admin session and a re-check before money decisions. It needs no new library
(HMAC-SHA1 from the standard library) and works offline. Not built in this change.

## Alternatives considered

- **Authorization code flow with a client secret.** No new library, but a redirect page, state
  and PKCE handling and a secret in `.env`. More moving parts for the same result.
- **Google's tokeninfo endpoint.** Google documents it for debugging, and it adds a network call
  to every sign-in.
- **Google for every role.** Rejected for admins and riders: a compromised Google account would
  open the admin panel, and staff accounts are created, not self-registered.

## The language of Google's window

The button follows the language of the shop. The window that Google opens after it does not: it is
Google's own page, in the language of the browser or the Google account. Checked on the live site
on 2026-12-31: neither the button's `locale` nor `hl` on Google's script changes it. In the Android
app Google's sheet uses the language of the phone. The shop can't set either.

## Setup

Google Cloud Console → APIs & Services → Credentials → Create OAuth client ID → Web application.
Authorised JavaScript origin: `http://localhost:5173` (and the hosted address later). Put the
client ID in `.env` as `GOOGLE_CLIENT_ID`, then restart the API.
