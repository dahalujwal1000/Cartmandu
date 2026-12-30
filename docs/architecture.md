# Architecture

## System context

```mermaid
flowchart TD
    U["Buyer / Seller / Rider / Admin<br/>(one React app, role-gated routes)"]
    N["Android app for buyers<br/>(Kotlin, Jetpack Compose; ADR 0051)"]
    W["web: Vite dev server or static build"]
    A["api: FastAPI<br/>auth, RBAC, rate limits, domain modules"]
    D[("PostgreSQL 16<br/>catalogue, orders, ledger, reviews")]
    M["ml: FastAPI + scikit-learn<br/>recommend, cod-risk, review-fraud, forecast"]
    P["Payment adapters<br/>COD, eSewa sandbox, Khalti sandbox, mock"]
    O["OTP / notification sender<br/>console or local mail catcher in dev"]

    U -->|HTTPS + JSON| W
    W -->|/api proxy, same origin| A
    B["Buyer on an Android phone"] --> N
    N -->|HTTPS + JSON, session in headers| W
    A --> D
    A -->|HTTP, short timeout, fallbacks| M
    A --> P
    A --> O
```

- The browser only talks to `/api` on its own origin. It never calls the ML service.
- The Android app uses the same public address and the same API as the website. It is for buyers only and offers
  cash on delivery; prepaid methods, sellers, riders and admins stay on the website. Its session travels in
  headers instead of cookies. New versions come from the shop itself (ADR 0053). See [android.md](android.md).
- The ML service is stateless at request time; it loads versioned artifacts produced offline by
  `make train`.
- If ML is slow or down the API uses fallbacks (AGENTS.md 9.5). Checkout never fails because of ML.

## Backend module map

Each module in `apps/api/app/modules/` follows `router -> service -> repository -> models`. Modules
call each other only through `service`.

| Module | Responsibility | Phase |
| --- | --- | --- |
| `health` | Liveness and readiness probes | 1 |
| `auth`, `users` | Registration, login, JWT cookies, CSRF, `require_roles`, rate limits (done, ADR 0003); guest users in Phase 3 | 2 |
| `catalog` | Categories, products, variants, offers, price history, catalogue import (done) | 2 |
| `search` | Query normalisation and Devanagari/Romanized/English expansion (pure); `/search/suggest`. Matching is applied by `catalog` with `pg_trgm` (ADR 0004) (done) | 2 |
| `cart`, `checkout` | Persistent cart with guest token and merge on sign-in; landmark addresses and quality check; delivery estimate by district; checkout quote (done, ADR 0005). Placing the order split per seller and coupons paid by Cartmandu (ADR 0015) | 2 to 3 |
| `orders` | Buyer order list, detail, timeline and cancel; reads and moves orders only through `escrow.service` | 3 (done) |
| `payments` | `PaymentGateway` protocol and adapters: eSewa and Khalti sandbox, mock (ADR 0009, 0033); verifies returns server-side | 3 (done) |
| `escrow` | **Only** place that changes order state and writes ledger entries; owns the checkout, order and ledger tables (ADR 0006) | 3 (done) |
| `delivery` | Rider assignment, delivery attempts, delivery codes; asks `escrow` for every state change (ADR 0008) | 3 (done) |
| `delivery` | Rider tasks, OTP issue and verify, failed-delivery reasons | 3 |
| `reviews`, `disputes` | Verified reviews, returns, disputes | 3 |
| `sellers`, `admin` | Seller inventory/CSV/payouts, admin verification, flagged orders, audit log | 3 (done: sellers ADR 0008 and 0010, admin ADR 0011) |
| `notifications` | Order updates: in-app list and email/SMS stub to the log (done, ADR 0016) | 3 |
| `ml_client` | HTTP client with timeouts and fallbacks | 4 |

## Cross-cutting concerns (already in place)

| Concern | Where |
| --- | --- |
| Settings from environment, unsafe production config rejected | `app/core/config.py` |
| RFC 7807 problem details for domain, validation and HTTP errors | `app/core/errors.py` |
| Request id (`X-Request-ID`) and baseline security headers | `app/core/middleware.py` |
| Password hashing, JWT, CSRF token helpers | `app/core/security.py` |
| Per-IP sliding-window rate limits | `app/core/rate_limit.py` |
| Role check and default deny (test-enforced) | `app/modules/auth/dependencies.py`, `tests/integration/test_rbac.py` |
| CORS limited to `CORS_ORIGINS`, credentials allowed | `app/main.py` |
| UUID primary keys, UTC timestamps, constraint naming | `app/core/db.py` |
| OpenAPI contract and generated frontend types | `scripts/export_openapi.sh`, `docs/api/openapi.json` |

## Data flow: a prepaid order (Phase 3)

All five steps are built (ADR 0006 and 0008). COD risk comes from the ML service (ADR 0017), and coupons are paid from the `promotion` ledger account (ADR 0015).

1. Buyer checks out; `checkout.service` validates cart, address and stock, applies coupon, splits
   by seller, and asks `escrow.service` to create orders in `PLACED`.
2. `ml_client` scores COD risk (fallback `medium`); `escrow.service` moves the order to
   `PAYMENT_PENDING` or `COD_PENDING`.
3. Gateway redirects back; `payments.service` verifies server-side and calls `escrow.service`
   (`PAID_HELD`, ledger buyer -> escrow).
4. Seller ships; rider reaches the buyer; `delivery.service` issues an OTP.
5. Rider enters the OTP; `escrow.service` verifies, moves to `COMPLETED` and releases escrow to
   seller and platform in the same transaction.
