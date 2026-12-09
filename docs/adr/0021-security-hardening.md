# ADR 0021: Security hardening after the Phase 5 security test

- Status: Accepted (Phase 5)
- Date: 2026-12-09
- Extends: ADR 0003 (revocation and rate limiting)

## Context

On 2026-12-09 the app was attacked on purpose against a throwaway copy of the stack and database:
SQL injection (744 requests, 19 payload types), role checks on all 76 routes as every role, IDOR,
business logic races, sessions, payments, uploads and XSS (by reading the code). Those held. The
test found twelve problems, ranked by how much damage they allow:

| # | Level | Problem |
| --- | --- | --- |
| 1 | Critical | Compose published Postgres, the API, the ML service and the web app on every interface; the database password was the default, so anyone on the same Wi-Fi could read and change the database |
| 2 | High | `.env` used the public default `JWT_SECRET`, so anyone could sign a session for any seller |
| 3 | Medium | A NUL byte in four inputs caused a 500, dropped the connection and wrote the query's values (name, phone) to the error log |
| 4 | Medium | Rate limits counted per client address, but every request reaches the API from one proxy address, so ten wrong logins locked everyone out, and guests used up the admin panel's limit; an API run on a host trusted a forged `X-Forwarded-For` |
| 5 | Medium | `npm audit` flagged react-router-dom, zod (high), i18next (moderate), vitest and tinypool (critical, test tools only) |
| 6 | Low | Signing out only cleared the cookies; copies of both tokens kept working until they expired (the test report said the refresh token was revoked; that was wrong) |
| 7 | Low | Registration answers `email_taken`, which tells a stranger who has an account |
| 8 | Low | Weak passwords such as `12345678` and `password` were accepted |
| 9 | Low | No limit per account, so guesses spread over many addresses were not slowed |
| 10 | Low | No content security policy or HSTS, a `server: uvicorn` header, API and ML docs open in every environment |
| 11 | Low | Request ids were sent to the client but not written to the log (section 10 asks for both) |
| 12 | Low | No request size cap: a 50 MB body was read in full before being refused |

## Decision

1. **Ports and secrets (1, 2).** Compose publishes every port on `127.0.0.1` only. The web app
   can be shown to another device with `WEB_BIND=0.0.0.0`, which still keeps the database, API
   and ML service local. `make env` (run by `make up`) creates `.env` with a random 64-character
   `JWT_SECRET` and a random database password, mode 600, and never overwrites an existing file.
   `make rotate-secrets` changes the running database's password first, then writes `.env` and
   restarts the stack; everyone is signed out once. The API refuses to start outside tests when
   `JWT_SECRET` is empty, the public default or shorter than 32 characters (production already
   refused).
2. **Request guard (3, 12).** A pure ASGI middleware (`app/core/middleware.py: RequestGuard`)
   runs before every route. A NUL in the path or query, or in the body of a write request (raw
   or as the JSON escape `\u0000`), gets 400 `invalid_characters`. A body over 2 MB gets 413
   `payload_too_large`, either from its declared length or while it streams in, so it is never
   held in full. The CSV import's own 1 MB limit still applies. The database engine uses
   `hide_parameters=True`, so a failed query never writes its values to the log.
3. **Sessions that end at sign-out (6).** A new `auth_sessions` table holds one row per signed-in
   browser. Both tokens carry its id (`sid`, required when decoding); every request checks the
   row exists, belongs to the token's user, is not revoked and has not expired, next to the
   existing role and `token_version` checks. Refresh keeps the session and moves its end date.
   Sign-out revokes it, using whichever cookie still decodes, so copies of both tokens stop at
   once while the same user's other browsers stay signed in. A new sign-in deletes that user's
   finished sessions, so the table does not grow. Tokens issued before this change have no `sid`
   and are refused, which signs everyone out once.
4. **Rate limits (4, 9).** Signed-in routes (admin, seller, seller import, rider, delivery code,
   restock, notifications) count per user, after authentication (`limit_per_user`): a guest's
   401 counts against nobody, and one user cannot use up another's allowance. Sign-in has two
   limits: 30 attempts a minute per client address (a flood guard, loose because many people can
   share one address), and 10 wrong passwords per account per 15 minutes from any address. While
   an account is at its limit, even the right password waits, so guessing gains nothing; other
   accounts are unaffected. Public routes (search, cart, checkout) still count per address. The
   dev API runs with `--no-proxy-headers`, so a forged `X-Forwarded-For` is ignored. Behind a
   real reverse proxy (Phase 6), set `FORWARDED_ALLOW_IPS` to the proxy's address so per-address
   limits see each client; until then, they see the web container.
5. **Passwords (8).** New passwords at registration and reset are checked against NIST SP
   800-63B 5.1.1.2: refused if repetitive (`aaaaaaaa`), sequential (`12345678`, `qwertyui`), on
   a short list of the most common passwords and words anyone would try against this shop
   (`password`, `nepal`, `cartmandu`, with trailing digits and symbols ignored), or built from
   the user's email name or own name. No character-mix rules: they make passwords harder to
   remember, not to guess. The error is 400 `weak_password`; the page explains what to avoid in
   English and Nepali. Existing passwords are not affected until they are changed.
6. **Dependencies (5).** react-router-dom 7.18.7 (v8 needs React 19, a separate change), zod
   4.6.7, i18next 27.2.11 with react-i18next 18.0.3, vitest 5.1.2. `npm audit`: 0
   vulnerabilities; `pip-audit` for the API and ML service: none. Code changes: the router's
   `v7_startTransition` flag is now the default and was removed; two tests that checked the page
   before React Router 7's navigation transition finished now wait for it.
7. **Headers, docs and logs (10, 11).** Every API answer carries `nosniff`, `X-Frame-Options:
   DENY`, a referrer policy, `Cache-Control: no-store` and a content security policy that allows
   nothing (the API serves JSON; the Swagger page is exempt in development). Production adds
   HSTS and publishes no OpenAPI schema or docs page, on the API and the ML service. Neither
   server sends a `server` header. The Vite dev server sends the same basic headers; it cannot
   use a content security policy, because hot reload injects scripts. `vite preview` (the real
   build) sends a full policy, checked in a browser with no violations on the home, products,
   sign-in, register, orders and cart pages: scripts from the site and Google sign-in only, Google
   Fonts, product photos over https, and forms posting only to the site or the eSewa sandbox. It
   is the starting point for the production server's policy in Phase 6. Every log line now shows
   the request id (`[-]` outside a request), the same id the client gets in `X-Request-ID`.
8. **Registration enumeration (7) stays.** Hiding it needs a verify-first sign-up (an email
   link before the account exists), which this demo cannot deliver because email goes to the
   log. ADR 0003 accepted the 409 for usability. The risk is a list of which emails have
   accounts, not access to them, and registration is limited to 5 per 10 minutes per address.
   Login and forgot-password still reveal nothing.

## Consequences

- Setting up needs `make env` (or `make up`), not copying `.env.example`; the example's secrets
  are placeholders the API refuses.
- Every request makes one more primary-key lookup (the session). Sign-out needs the database.
- Rate limits are still in memory per process: several API replicas would need a shared store
  (ADR 0003). Per-account login counting also lives in memory, so a restart clears it.
- The password list is short on purpose: it stops the guesses an attacker tries first, not a
  full dictionary attack, which the per-account limit slows instead.
- The eSewa form address in the web policy must change with `ESEWA_FORM_URL` if production ever
  uses a live merchant (not allowed in this project, AGENTS.md rule 1).

## Tests

`tests/integration/test_security_hardening.py` (guard, headers, production docs and HSTS, the
startup check, sessions ending at sign-out, per-user and per-account limits, weak passwords),
`tests/unit/test_passwords.py`, and additions to `test_security.py`, `test_rate_limit.py` and
`test_logging.py`; ML `test_production_publishes_no_docs`; web "explains how to pick a stronger
password". Checked live on the dev stack on 2026-12-09: LAN ports closed, the old database
password refused, a copied cookie refused after sign-out, a weak password refused, a NUL in a
query refused, the security headers present.
