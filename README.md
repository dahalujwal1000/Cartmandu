# Cartmandu

**A Nepal-first, multi-seller marketplace where the buyer's money is held in escrow until an OTP-verified delivery.**

[![Live demo](https://img.shields.io/badge/live%20demo-web--production--dbe50a69.up.railway.app-1d1e47?style=for-the-badge)](https://web-production-dbe50a69.up.railway.app)
[![CI](https://github.com/dahalujwal1000/Cartmandu/actions/workflows/ci.yml/badge.svg)](https://github.com/dahalujwal1000/Cartmandu/actions/workflows/ci.yml)
![Python](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)

Final Year Project, BIT (Honours), Lincoln University College.

> **Live demo:** <https://web-production-dbe50a69.up.railway.app>
>
> This is a demonstration. All payments are sandbox or mock (**no real money moves**), SMS and email
> are simulated, and the catalogue, sellers and prices are synthetic. Demo sign-ins for the hosted
> site are shared privately; locally, `make seed` creates the [demo accounts](#demo-accounts-synthetic).

![Cartmandu home page](docs/report/screens/home1366.jpg)

## Contents

- [Features](#features)
- [Project phases](#project-phases)
- [Quality and testing](#quality-and-testing)
- [Tech stack and architecture](#tech-stack-and-architecture)
- [Quick start](#quick-start)
- [Documentation](#documentation)
- [Contributing](#contributing)
- [Licence](#licence)

## Features

All 76 tracked requirements are implemented and linked to tests in the
[requirements traceability matrix](docs/requirements-traceability.md).

### For shoppers
- **Search that speaks Nepali:** Devanagari and Romanized words match (`juta` = `जुत्ता`), with fuzzy
  matching, autosuggest, filters, sorting and admin-managed synonyms.
- **Compare sellers** for the same product by total landed price (price plus delivery).
- **Honest prices:** 30-day price history chart, a "Lowest in 30 days" badge, and *real deals* that are
  measured against each offer's own median price, not an inflated MRP.
- **Sizes** for shoes and clothes, each with its own stock at every seller.
- Product pages with up to five photos: swipe on a phone, tap for full screen and zoom.
- **Festival calendar:** from two weeks before Teej, Dashain, Tihar, Holi, Lhosar, Eid, Christmas and
  more, the shop wears its decorations, greets in English and Nepali, and suggests what to buy,
  with the last day to order for your district.
- **Festival sales** with themed artwork, countdowns and per-seller unit caps.
- Persistent cart with tick-to-buy and save for later; **guest checkout**; gift orders with a message.
- **Landmark-based addresses** (Nepal has few street numbers), delivery estimates by district, and
  pickup points with a lower delivery fee.
- Wishlist with price-drop and back-in-stock alerts, product Q&A, verified-purchase reviews with
  photos, chat with the seller (contact details masked), and *buy again*.
- Order tracking, returns and problem reports, printable receipts with VAT, and Bikram Sambat dates.
- Sign in with email and password, a phone OTP or Google. English and Nepali, mobile-first, installable as a PWA.

### Payments and trust
- **Cash on delivery, eSewa and Khalti (sandbox), Fonepay QR and ConnectIPS (mock)**, all behind one
  `PaymentGateway` interface.
- **Escrow ledger:** a double-entry ledger with a strict order state machine. Money is released to
  the seller only after the buyer gives the rider a one-time delivery code. Illegal transitions are refused (409).
- **COD risk scoring:** high-risk COD orders pay a small deposit first, with the reasons shown to the buyer.
- Coupons, refunds, disputes, idempotent checkout and payments, and rider cash reconciliation.

### For sellers
- Seller panel: listings, stock, CSV import and export, orders to ship, packing slips, payouts from the ledger.
- Shop pages, replies to reviews, opt-in to festival sales, self-serve ads and per-product analytics.
- Demand forecasts with restock alerts. PAN/VAT document upload for verification.

### For riders
- Delivery tasks, OTP handover, failed-delivery reasons and cash-in-hand totals.

### For admins
- Seller verification, flagged orders, disputes, users and roles, two-step sign-in (TOTP) for admins.
- Categories, festival sales, pickup points, ad approval, chat moderation, search misses and synonyms,
  ML model metrics and a full audit log.

### Machine learning (each compared against an honest baseline)

| Model | Purpose | Baseline |
| --- | --- | --- |
| COD risk scorer | Flags risky cash-on-delivery orders, with reasons | Logistic regression |
| Hybrid recommender | "You may also like" and "Picked for you" | Popularity |
| Fake-review detector | Holds suspicious reviews for checking | Held-out F1 |
| Demand forecaster | Restock alerts for sellers | Seasonal naive |

Every model has a fallback, so the shop keeps working if the ML service is down. Reports are in
[services/ml/reports](services/ml/reports/) and model cards are in [docs/ml](docs/ml/). The results
come from synthetic or public data: they show the method works, not real-world accuracy.

## Project phases

| Phase | Scope | Status |
| --- | --- | --- |
| 1. Requirements and design | Requirements, ERD, state machines, ADRs, tooling, CI | ✅ Complete (exit gate passed) |
| 2. Core shop and search | Auth and roles, catalogue, Nepali search, cart, addresses, delivery estimate | ✅ Complete |
| 3. Orders, escrow and panels | Escrow ledger, payments, OTP delivery, returns, seller and admin panels, reviews, coupons, notifications, e2e tests | ✅ Complete |
| 4. Machine learning | COD risk, recommender, fake-review detector, forecaster, fallbacks | ✅ Complete |
| 5. Testing and hardening | Security review (12 issues found and fixed), load test (p95 < 500 ms), accessibility checks, cold-start check | ✅ Complete; usability sessions with participants are run by the author |
| 6. Report and demo | Deployment, user guide, production stack, live demo on Railway, report, slides, demo script | ✅ Deployed; report and slides in final review |

On top of the core plan, two roadmaps are also complete: **real-world features** (M1 to M13: returns,
photo uploads, wishlist, Q&A, receipts, SEO, admin 2FA, production readiness) and the **Nepal
marketplace roadmap** (N1 to N16: Bikram Sambat dates, Fonepay and ConnectIPS, rider cash, SMS
updates, deals, festival sales, category pages, KYC, pickup points, chat, seller ads). Details and
evidence are in [docs/phase-status.md](docs/phase-status.md).

## Quality and testing

| Check | Result |
| --- | --- |
| API tests (unit + integration on real PostgreSQL) | 1,350 passing, 96% coverage |
| Web tests (Vitest + Testing Library) | 626 passing |
| ML service tests | 107 passing |
| End-to-end | Playwright buy flow and axe accessibility checks (WCAG 2.1 A/AA) |
| Static checks | ruff, mypy (strict), ESLint, Prettier, `tsc` |
| CI | Every push: lint, types, migrations up/down/up, `alembic check`, all tests, production build |

Security: strict content security policy, HSTS, secure cookies, rate limits per address, account and
user, server-side session revocation, and a request guard. See [ADR 0021](docs/adr/).

## Tech stack and architecture

| Layer | Technology |
| --- | --- |
| Frontend | React 18, TypeScript (strict), Vite, Tailwind CSS, TanStack Query, React Router, react-i18next (en, ne) |
| Backend API | Python 3.12, FastAPI, Pydantic v2, SQLAlchemy, Alembic; REST under `/api/v1`, RFC 7807 errors |
| Database | PostgreSQL 16 with `pg_trgm` for fuzzy search |
| ML service | Python 3.12, FastAPI, scikit-learn, pandas; a separate service called over HTTP |
| Operations | Docker/Podman Compose, nginx, background worker, nightly backups, Mailpit, JSON logs |
| Hosting | Railway (live demo) |

```
Browser (React PWA) ──► FastAPI API (/api/v1) ──► PostgreSQL
                             │
                             └──► ML service (risk, recommend, reviews, forecast; with fallbacks)
```

Design decisions are recorded in 37 [architecture decision records](docs/adr/). See also the
[architecture overview](docs/architecture.md), [ERD](docs/erd.md) and [state machines](docs/state-machines.md).

### Screenshots

| Seller panel | Admin panel | Rider task |
| --- | --- | --- |
| ![Seller panel](docs/report/screens/seller1366.jpg) | ![Admin panel](docs/report/screens/admin1366.jpg) | ![Rider task](docs/report/screens/riderdetail1366.jpg) |

| Product (phone) | Bag (phone) | Checkout (phone) | Order (phone) |
| --- | --- | --- | --- |
| ![Product](docs/report/screens/detail360.jpg) | ![Bag](docs/report/screens/bag360.jpg) | ![Checkout](docs/report/screens/checkout360.jpg) | ![Order](docs/report/screens/ordersdetail360.jpg) |

## Quick start

Requirements: Docker with Compose (or Podman with a compose provider), `make`.

```bash
make up          # creates .env with random secrets (make env), starts db, api, ml, web
make migrate     # create the database tables
make seed        # load the demo catalogue: 695 products, 15 sellers, offers, price history
```

The 500 Amazon Berkeley Objects products need their photos, which are not committed (about 130 MB).
Run `make abo-catalogue` once to download and resize them (needs internet); without it those products
show a placeholder.
Run `make commons-photos` once for the Wikimedia Commons product photos (about 4 MB).

| Service | URL |
| --- | --- |
| Web | http://localhost:5173 |
| API health | http://localhost:8000/api/v1/health |
| API docs (not in production) | http://localhost:8000/api/docs |
| ML health | http://localhost:8001/health |
| Email inbox (Mailpit: order emails, reset links; nothing is delivered) | http://localhost:8025 |

For a production-style run (nginx build, background worker, nightly backups, JSON logs) use
`make prod-up` and open http://localhost:8080. See [docs/deployment.md](docs/deployment.md) and,
for each role, [docs/user-guide.md](docs/user-guide.md).

Every port is published on this machine only (127.0.0.1). To open the shop from a phone on the same
network, set `WEB_BIND=0.0.0.0` in `.env`; the database, API and ML service stay local. To replace
the JWT secret and database password, run `make rotate-secrets` (signs everyone out). See ADR 0021.

Without Docker, `make` falls back to `podman compose` (install a provider with `uv tool install podman-compose`). SELinux hosts are supported via `:z` mounts.

## Local development without containers

Requirements: [uv](https://docs.astral.sh/uv/), Node 22.

```bash
make setup                                             # install deps and pre-commit hooks
(cd apps/api && uv run uvicorn app.main:app --reload)  # terminal 1: API on :8000
(cd apps/web && npm run dev)                           # terminal 2: web on :5173, proxies /api
```

The API refuses to start with a missing or weak JWT secret. Before terminal 1, export `DATABASE_URL`
for your PostgreSQL and a random `JWT_SECRET`:
`export JWT_SECRET="$(python3 -c 'import secrets; print(secrets.token_urlsafe(48))')"`.

## Common tasks

| Command | Purpose |
| --- | --- |
| `make test-db` | Start the throwaway PostgreSQL for API integration tests |
| `make test` | API, ML and web tests |
| `make train` | Train the ML models (COD risk scorer, recommender) into `services/ml/artifacts/`; then `podman compose restart ml` |
| `make e2e` | The buy-flow test in real browsers against a throwaway stack (needs `make test-db`; first run: `cd tests/e2e && npm ci && npx playwright install chromium`) |
| `make notifications` | The latest order notifications the email/SMS stub "sent" |
| `make lint` | ruff, mypy, eslint, prettier, tsc |
| `make test-android` | Style, lint and tests of the Android app (needs JDK 21 and the Android SDK) |
| `make android` | Build, sign and check the Android app (needs the release key too) |
| `make openapi` | Export OpenAPI and regenerate frontend types |
| `make migrate` | Apply database migrations |
| `make seed` | Load or refresh the synthetic catalogue (safe to re-run) |
| `make demo-history YES=1` | Give the demo shops twelve weeks of synthetic, finished orders, for graphs, shop records and payouts. **Cannot be undone:** the ledger is append-only |
| `make expire-payments` | Run the payment timeout sweep once (it also runs every minute inside the API) |
| `make late-orders` | Remind sellers of orders to send, and end the ones past their last day (it also runs every 15 minutes inside the API) |
| `make check-ledger` | Check that the money of every order adds up (it also runs once a day inside the API; admins see it under Money check) |
| `make help` | List all targets |

## Repository layout

```
apps/api       FastAPI backend (modules per domain)
apps/web       React + TypeScript frontend
apps/android   The buyers' Android app (Kotlin, Jetpack Compose)
services/ml    ML inference service and offline training
data/          Dataset docs, catalogue, synthetic data
docs/          Architecture, ERD, state machines, ADRs, API, ML model cards, report
infra/docker   Dockerfiles
scripts/       Seeding, synthetic data, OpenAPI export
```

## Documentation

- [Implementation report](docs/report/implementation.md), [demo script](docs/report/demo.md) and
  [slides](docs/report/presentation.html) (open locally in a browser)
- [User guide](docs/user-guide.md) for buyers, sellers, riders and admins
- [Market plan](docs/market-plan.md): what the shop needs to compete, with the status of each step
- [Buyer fixes](docs/buyer-fixes-plan.md): what is being fixed for shoppers, with the status of each
  fix
- [Deployment guide](docs/deployment.md) and [Railway notes](docs/railway.md)
- [Android app](docs/android.md): how it is built, signed and tested, and the steps for order messages
  and Google sign-in
- [AGENTS.md](AGENTS.md): operating manual and phase plan
- [docs/architecture.md](docs/architecture.md)
- [docs/state-machines.md](docs/state-machines.md)
- [docs/erd.md](docs/erd.md)
- [docs/adr/](docs/adr/)
- [docs/api/outline.md](docs/api/outline.md)

## Demo accounts (synthetic)

These are for a local stack. The hosted demo uses a private password.

`make seed` creates 15 seller accounts, `s001.seller@example.com` to `s015.seller@example.com`,
with the password `cartmandu-demo` (override with `SEED_DEMO_PASSWORD`). They are fake: the
domain is the RFC 2606 documentation domain and the PAN/VAT numbers are made up. It also creates
a demo buyer, `buyer@example.com` (same password), with one saved synthetic address in Lalitpur.
Other buyer accounts are created through the register page; guests can shop without one.

A seller account opens the seller panel ("My shop"): orders to ship, products and stock,
CSV import and export, sales and payouts (ADR 0010).

**Sign in with a mobile number (ADR 0013).** Any 10-digit number starting with 9 works; no
real SMS is sent. After "Send code", run `make otp` to read the code from the API log. A new
number asks for a name and becomes a buyer. Password reset links appear in `make otp` too.

**Google sign-in (optional, ADR 0012).** Register the exact web origin with Google.
For Compose, set `GOOGLE_CLIENT_ID` and `VITE_GOOGLE_ORIGINS=http://localhost:5173` in
the root `.env`, then run `make up`. For standalone Vite, set the origins in
`apps/web/.env.local` and restart Vite. Separate origins with commas. The development
button stays hidden on unlisted origins. Admins and riders use email and password.

`admin@example.com` (same demo password) opens the admin panel: seller applications to verify
(two synthetic ones are seeded), disputes, failed deliveries to close, and the audit log
(ADR 0011).

### Test payments (sandbox only)

With `ESEWA_MODE=sandbox`, checkout sends you to eSewa's UAT payment page. Log in with eSewa's
published test account: eSewa ID `9711111111` (or `9711111112`, `9711111113`), password
`Test@123`, MPIN `1122`, token `123456`. Khalti in sandbox mode needs your own test key from
test-admin.khalti.com in `KHALTI_SECRET_KEY`; its test wallets are `9800000000` to
`9800000005`, MPIN `1111`, OTP `987654`. Set a mode to `mock` to use the built-in test payment
page instead. No real money moves in any mode (ADR 0009).

Product photos are generic Unsplash stand-ins credited in
[data/catalogue/ATTRIBUTION.md](data/catalogue/ATTRIBUTION.md). Price history is synthetic.

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

The code is released under the [MIT License](LICENSE). Catalogue data and photos keep their own
licences: the Amazon Berkeley Objects products are CC BY 4.0, and the Unsplash photos are credited in
[data/catalogue/ATTRIBUTION.md](data/catalogue/ATTRIBUTION.md).
