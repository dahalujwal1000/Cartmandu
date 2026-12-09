# ADR 0003: Authentication, sessions and role checks

- Status: Accepted (Phase 2); revocation and rate limiting extended by ADR 0021
- Date: 2026-12-06

## Context

AGENTS.md requires Argon2 password hashing, JWT in httpOnly cookies, four roles, one shared role
dependency with default deny, CSRF protection, short token expiry and rate limiting on login.

## Decision

| Concern | Choice |
| --- | --- |
| Password hashing | Argon2id via `argon2-cffi`, library-recommended parameters; hashes upgraded on login when parameters change |
| Tokens | Two HS256 JWTs signed with `JWT_SECRET`: access (30 min) and refresh (7 days). Claims: `sub`, `role`, `ver`, `typ`, `iat`, `exp`, `jti` |
| Cookies | `tcn_access` (httpOnly, path `/`), `tcn_refresh` (httpOnly, path `/api/v1/auth` only), `tcn_csrf` (readable by JS). All `SameSite=Lax`, `Secure` when `COOKIE_SECURE=true` (enforced in production) |
| CSRF | Double-submit: unsafe methods on authenticated routes must send `X-CSRF-Token` equal to the `tcn_csrf` cookie, compared in constant time |
| Revocation | Each request re-loads the user. Token `ver` must equal `users.token_version` and `role` must equal the stored role, so deactivation, role change or "sign out everywhere" (increment `token_version`) take effect at once |
| Role checks | `require_roles(...)` in `modules/auth/dependencies.py` is the only role check. Default deny is enforced by `tests/integration/test_rbac.py`, which fails if any route outside an explicit public list lacks `get_current_user` |
| Self-registration | Buyers and sellers only. Riders and admins are created by an admin or the seed script. Sellers supply business name and 9-digit PAN/VAT (synthetic) and start as `pending` |
| Enumeration | Login returns one generic error and always runs a hash check, so timing does not reveal registered emails. Registration does reveal a taken email (409), accepted for usability |
| Rate limiting | In-memory sliding window per client IP: login 10/min, register 5/10 min, refresh 30/min. Returns 429 problem details with `Retry-After` |

New dependencies: `argon2-cffi` (Argon2, required by the stack), `PyJWT` (JWT, required by the
stack), `email-validator` (needed by Pydantic `EmailStr`), and `zod` on the web (schema-validated
forms, AGENTS.md 13).

## Alternatives considered

- **Server-side sessions table**: simplest revocation, but the stack names JWT; `token_version`
  gives the revocation we need with one indexed lookup per request.
- **Tokens in localStorage with Authorization header**: readable by any injected script. Rejected.
- **`slowapi` for rate limiting**: an extra dependency for about 40 lines of code at this scale.

## Consequences

- Limits are per API process. Running several API replicas would need a shared store (Redis).
- The client IP is the direct peer. Behind a reverse proxy, trusted `X-Forwarded-For` handling must
  be added before deployment, or every user shares one limit.
- Email-validator rejects special-use domains such as `.test`; fixtures use `example.com`
  (RFC 2606 documentation domain).
