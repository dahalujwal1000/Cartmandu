# ADR 0030: Admin user management and two-step sign-in for admins

Status: accepted (2026-12-10, roadmap M10a)

## Context

Admins settle disputes, release escrow and approve sellers. A stolen admin password
reaches all of that, and until now the only way to stop a bad account was a manual
database update.

## Decision

**Users.** `GET /admin/users` lists accounts newest first, 25 to a page, with a search over
name, email and phone and a role filter. Guests and deleted accounts are left out.
`POST /admin/users/{id}/deactivate` and `/reactivate` need a reason (3 to 500 characters)
and write `user_deactivate` or `user_reactivate` to the audit log.

Deactivating does three things:
- clears `is_active`;
- bumps `token_version`, so access tokens already issued stop working at once;
- revokes every open session, so refresh tokens stop working too.

Nothing is deleted, so reactivating restores the account. An admin cannot deactivate
themselves. The last active admin cannot be deactivated: through the API the caller is
always another active admin, so this guard is a backstop for a race between two admins.

**Two-step sign-in (TOTP, RFC 6238).** It is built on the standard library (`hmac`,
`struct`, `base64`) in `app/modules/auth/totp.py`. The settings are the ones every
authenticator app uses: SHA-1, 6 digits, 30-second steps. One step of clock drift is
accepted either side.

The code is tested against the RFC 6238 appendix B vectors for SHA-1, SHA-256 and
SHA-512, and the RFC 4226 HOTP vectors. The last step used is stored, so a code works once.

- Admins only (`two_factor_admins_only` for other roles). It is optional, so the demo
  admin keeps working and the examiner can turn it on.
- Setup shows the base32 secret and an `otpauth://` link. There is no QR library: the link
  opens the app on a phone, and the key can be typed by hand. The secret stays pending
  until one valid code confirms it.
- Confirming returns 10 recovery codes (`xxxxxxxx-xxxxxxxx`, 64 bits each). They are
  shown once and stored only as Argon2 hashes. Each works once at sign-in.
- Sign-in: after the right password, an admin with 2FA gets `401 two_factor_required`,
  and the form shows a code field. A wrong code gives `two_factor_invalid` and counts
  against the same per-account limiter as wrong passwords (10 in 15 minutes).
- Admins cannot sign in by SMS code or Google. Those routes never reach an admin account,
  and the SMS route now refuses one explicitly.
- Turning 2FA off needs the password and a current code. New recovery codes need a code.

## Consequences

- The TOTP secret is stored in plain text, as most services store it: it has to be read to
  check a code. A database dump with both the password hash and the secret would bypass
  the second step. Encrypting it with a key held outside the database is future work.
- A lost phone plus lost recovery codes needs another admin to help. Today that means
  turning 2FA off in the database, because there is no admin reset.
