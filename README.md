# Cartmandu

**A multi-seller marketplace for Nepal.** Search for `juta` or `जुत्ता`, compare sellers by the
price including delivery, and inspect the parcel before sharing a one-time delivery code.

[![Live demo](https://img.shields.io/badge/live%20demo-cartmandu.up.railway.app-1d1e47?style=for-the-badge)](https://cartmandu.up.railway.app)
[![CI](https://github.com/dahalujwal1000/Cartmandu/actions/workflows/ci.yml/badge.svg)](https://github.com/dahalujwal1000/Cartmandu/actions/workflows/ci.yml)
![Python](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)

Final Year Project, BIT (Honours), Lincoln University College.

[**Open the web demo**](https://cartmandu.up.railway.app) · [Screenshots](#screenshots) · [Project status](#project-status) · [Quick start](#quick-start) · [Demo accounts](#demo-accounts-synthetic) · [User guide](docs/user-guide.md)

> **University demonstration.** Payments use sandbox or mock gateways. No real money moves.
> Sellers, prices and purchase histories are synthetic. Email and SMS are simulated.
> Try guest checkout with sample details. Hosted account credentials are private.

[![The Cartmandu desktop storefront with the New Year banner, categories and gift prices for Kathmandu](docs/screenshots/storefront.jpg)](docs/screenshots/storefront.jpg)

*Desktop storefront · New Year gifts for Kathmandu, 28 December 2026. [See the mobile shop and dashboards](#screenshots).*

## Project status

**31 December 2026 · Sprint 3 of 14** (28 December–3 January). Development began on
6 December, ahead of the proposal's assumed 14 December start. Two calendar weeks have
elapsed. The table tracks the original sprint objectives, including work delivered early.

| Progress | Proposal objectives | Evidence or next step |
| --- | --- | --- |
| 9 implemented | 2–4 and 6–11 | System design, accounts, catalogue, search, price comparison, payments, delivery, role panels, four ML models and automated testing. See [requirements](docs/requirements-traceability.md) and [test results](#quality-and-testing). |
| 3 in progress | 1, 12 and 13 | Collect [questionnaire](docs/research/questionnaire.md) responses from 15–20 shoppers and sellers, run [usability sessions](docs/usability.md) with 3–5 new participants, then add the findings to the [report](docs/report/implementation.md) and slides. |
| 1 ready to demonstrate | 5 | **17 January 2027** · Search, compare offers and complete guest checkout. |
| 1 scheduled | 14 | **21 March 2027** · Demonstrate all four roles, a disputed delivery and the model results. Complete the final handover. |

### Web and Android releases

| Version | What is available |
| --- | --- |
| [Railway web demo](https://cartmandu.up.railway.app) | The shop for buyers, sellers, riders and admins, with the phone layout. Last deployed on 31 December 2026. The live checks covered browsing only; creating an account and ordering there still need a check. |
| [Android app 2.8.0](docs/android.md) | A Kotlin app for buyers with its own screens, connected to the live shop. It is a signed APK file and not in Google Play. From 2.6.0 on it updates itself from the shop with one tap. Tested in the emulator and, for most points, on a [real phone](docs/phone-test.md). |

The [requirements matrix](docs/requirements-traceability.md) maps **93 requirements** to code and tests,
and the [release log](docs/market-plan.md#log) records what changed and what was checked.

**Next release checks** · Finish the [phone test](docs/phone-test.md), try Google sign-in on a phone, arrange regular
backups of the live database and persistent storage for uploads. The [Railway profile](docs/railway.md#limitations-to-verify-before-public-use)
uses temporary disk for uploaded files, so they are lost with the next deploy.

## Contents

- [Features](#features) and [screenshots](#screenshots)
- [Machine learning results](#machine-learning-results)
- [Quality and testing](#quality-and-testing)
- [Tech stack and architecture](#tech-stack-and-architecture)
- [Quick start](#quick-start) and [demo accounts](#demo-accounts-synthetic)
- [Local development](#local-development-without-containers) and [common tasks](#common-tasks)
- [Repository layout](#repository-layout) and [documentation](#documentation)
- [Contributing](#contributing) and [licence](#licence)

## Features

### Shopping in English and Nepali

- Search **759 products from 15 demo sellers** using Devanagari, Romanized Nepali or English.
  Suggestions, fuzzy matches, synonyms and category filters help narrow the results.
  A misspelled search such as `shose` shows the results for `shoes`, and says so.
- Compare the same product across sellers by **item price plus delivery**. Check 30-day price
  history, discounts against the seller's own median price, stock by size and up to five photos.
- Browse festival gifts by recipient and budget. District delivery estimates show when to order
  for Dashain, Tihar, Christmas and other festivals. Themed sales have countdowns and seller limits.
- Save items for later, select cart items, apply coupons, send a gift message or check out as a guest.
  Use a landmark for home delivery or choose a pickup point.
- Track orders, print VAT receipts, request returns and buy again. A guest can check status on
  another device with the order number and phone number. The lookup hides the code, address and price.
- Get wishlist alerts, ask questions, chat with sellers and leave verified-purchase photo reviews.
  The installable web app supports Bikram Sambat dates, a compact mobile header and bottom navigation.

### Payment and delivery

1. **Choose a payment method.** Pay cash on delivery (COD), try eSewa or Khalti in a sandbox,
   or simulate Fonepay QR or ConnectIPS. Higher-risk COD orders can require a deposit with an explanation.
2. **Track the order.** A double-entry ledger records prepaid funds in escrow. The seller ships
   the parcel and the rider sees the remaining cash due. Checkout and payment retries are idempotent.
3. **Inspect the parcel.** If the items are correct, give the rider the six-digit code to complete
   delivery. If something is wrong, report it before giving the code. The code stops working and
   the parcel goes back to the seller.
4. **Review the outcome.** The ledger records the release or refund. Sellers can see when funds
   become available. Buyers can submit evidence in a dispute or track a complaint by reference number.

### Android app

The app covers the whole path of a buyer, in English and Nepali. It asks for no permission to read photos or files.

- **Shop:** search, filters, deals, sellers side by side, a size guide, products that go well together,
  wishlist, and cash on delivery with or without an account.
- **Talk to sellers:** a page for every shop, messages with contact details hidden, and product questions.
- **After delivery:** reviews with stars and photos, and returns or problem reports with photos.
- **On the phone:** pages grow out of the card you tap and shrink back into it. Pages you opened are there
  at once the next time, also offline or while the server is starting. If Android closes the app, you come
  back to the same place. A fingerprint can lock the account and orders.
- **New versions:** the app fetches them from the shop and installs them with one tap ([decision 0053](docs/adr/0053-the-shop-brings-new-versions-of-the-app.md)).

Order messages on the phone are built, but stay hidden until a Firebase project is connected.
[Decision 0052](docs/adr/0052-buying-matters-stay-in-the-app.md) explains what is in the app and what stays on the website.

### Role panels

| Role | Main tasks |
| --- | --- |
| Buyer | Manage addresses, orders, payments, messages, returns, reviews and alerts. |
| Seller | Import and export CSV listings, manage stock and sizes, print packing slips, ship orders, review forecasts, run ads, join sales and export payouts. |
| Rider | Manage delivery tasks, verify handover codes, record failed deliveries and reconcile cash collected. |
| Admin | Enable two-step sign-in, verify sellers, manage roles, decide disputes, check the ledger and review the audit log. Manage campaigns, categories, pickup points, search synonyms and ads. |

## Screenshots

Captured on 28 December 2026 from the local web app using synthetic data. The phone views use a
390 × 844 browser viewport. Select any image to see it at full size.

### Android app

Version 2.3.0 in the emulator. Home, product and shop pages show the live shop. The conversation is
from a test shop with synthetic accounts, where the app hid a phone number.

<p align="center">
  <a href="docs/screenshots/app-home.jpg"><img src="docs/screenshots/app-home.jpg" alt="Home page of the Android app with categories and popular products" width="24%"></a>
  <a href="docs/screenshots/app-product.jpg"><img src="docs/screenshots/app-product.jpg" alt="Product page in the app with sizes, size guide and price including delivery" width="24%"></a>
  <a href="docs/screenshots/app-shop.jpg"><img src="docs/screenshots/app-shop.jpg" alt="A seller's shop page in the app with its record and products" width="24%"></a>
  <a href="docs/screenshots/app-messages.jpg"><img src="docs/screenshots/app-messages.jpg" alt="Messages with a seller in the app, with a phone number hidden" width="24%"></a>
</p>

### Shopping on a phone

The Nepali storefront returns shoes for `juta`. After switching to English, the buyer selects
a size and checks the estimated delivery fee in the cart.

<p align="center">
  <a href="docs/screenshots/mobile-home-ne.jpg"><img src="docs/screenshots/mobile-home-ne.jpg" alt="New Year gifts and mobile navigation in Nepali" width="24%"></a>
  <a href="docs/screenshots/mobile-search-ne.jpg"><img src="docs/screenshots/mobile-search-ne.jpg" alt="Nepali results for the Romanized search term juta" width="24%"></a>
  <a href="docs/screenshots/mobile-product.jpg"><img src="docs/screenshots/mobile-product.jpg" alt="Goldstar shoes with size 42 selected and the price including delivery" width="24%"></a>
  <a href="docs/screenshots/mobile-cart.jpg"><img src="docs/screenshots/mobile-cart.jpg" alt="Cart showing the item price and estimated delivery fee" width="24%"></a>
</p>

### From checkout to delivery

The buyer pays through the eSewa simulator, opens their account and tracks the shipment.
The rider sees the same order marked as prepaid.

<p align="center">
  <a href="docs/screenshots/mobile-checkout.jpg"><img src="docs/screenshots/mobile-checkout.jpg" alt="Checkout with district delivery dates and eSewa selected" width="24%"></a>
  <a href="docs/screenshots/mobile-account.jpg"><img src="docs/screenshots/mobile-account.jpg" alt="Buyer account with the active order and tracking link" width="24%"></a>
  <a href="docs/screenshots/mobile-tracking.jpg"><img src="docs/screenshots/mobile-tracking.jpg" alt="The buyer’s order timeline after the seller shipped the shoes" width="24%"></a>
  <a href="docs/screenshots/mobile-rider.jpg"><img src="docs/screenshots/mobile-rider.jpg" alt="Rider queue with a prepaid delivery in Lalitpur" width="24%"></a>
</p>

### Seller and admin dashboards

The seller sees sales, pending orders and low stock. The admin monitors order volume across
the marketplace and reviews seller applications.

<p align="center">
  <a href="docs/screenshots/seller-dashboard.jpg"><img src="docs/screenshots/seller-dashboard.jpg" alt="Seller dashboard with sales, an order to ship and low stock" width="49%"></a>
  <a href="docs/screenshots/admin-dashboard.jpg"><img src="docs/screenshots/admin-dashboard.jpg" alt="Admin dashboard with order volume, delivered sales and seller applications" width="49%"></a>
</p>

## Machine learning results

The four models run in a separate service. Each row links to a saved evaluation on **held-out
synthetic data**. These comparisons measure performance under simulated conditions. Field
performance with Nepali shoppers remains unmeasured.

| Task and saved run | Test metric | Baseline | Model used by Cartmandu |
| --- | --- | --- | --- |
| [Recommendations](services/ml/reports/recommender/recommender-1.1.0-e2caf71c.json) | Precision@10 / Recall@10 | Subcategory popularity · 0.0720 / 0.3440 | Hybrid · **0.0780 / 0.3605** |
| [COD risk](services/ml/reports/cod_risk/cod_risk-1.0.0-b6090544.json) | Recall for flagged orders | Logistic regression · 0.7955 | Random forest · **0.8291** |
| [Review screening](services/ml/reports/review_fraud/review_fraud-1.0.0-9aa7ac69.json) | F1 score | Text-only logistic regression · 0.8000 | Text and reviewer behaviour · **0.8583** |
| [Demand forecasting](services/ml/reports/forecast/forecast-1.0.0-c6480c80.json) | Mean absolute error, units per day (lower is better) | Seasonal naive · 1.9174 | Holt-Winters · **1.4900** |

The COD model caught more risky orders, while precision fell from 0.4411 to 0.4267.
Reviews appear immediately. A background check holds flagged reviews for an administrator. The
[forecast comparison](docs/ml/forecast.md) explains why Cartmandu uses Holt-Winters despite
a lower average error from a forest that systematically underestimated demand.
The [model cards](docs/ml/) describe the data, limitations and fallbacks. Shopping still works
when the service is unavailable.

## Quality and testing

These counts come from the full run on 1 January 2027, after the review of version 2.8.0.
See [Run the checks](#run-the-checks) for prerequisites.

| Suite | Passed | Run locally |
| --- | ---: | --- |
| API unit and PostgreSQL integration tests | 2,059 | `make test-api` |
| Web components and flows (Vitest and Testing Library) | 1,243 | `make test-web` |
| ML service and training tests | 109 | `make test-ml` |
| Browser flows (Playwright, including phone layouts and accessibility checks) | 31 | `make e2e` |
| Android app (rules, data and screens, without a phone) | 553 | `make test-android` |

The [20 December load test](docs/performance.md#p0-verification-2026-12-20) met the 500 ms
p95 target on all nine endpoints. Search suggestions had the highest p95 at **320 ms**.
The run used one local API worker without ML. Hosted latency remains unmeasured by this test.

[CI](.github/workflows/ci.yml) runs on pull requests and pushes to `main`. It checks lint,
types, migrations in both directions, schema drift, API contract changes, tests and builds.
See the [security decisions](docs/adr/0021-security-hardening.md) for session revocation,
rate limits, cookie settings and response headers.

## Tech stack and architecture

```text
React web app ──┐
                ├──► FastAPI /api/v1 ──► PostgreSQL
Android app ────┘          │
                           └──► ML service over HTTP
```

| Layer | Technology |
| --- | --- |
| Storefront and panels | React 18, TypeScript, Vite, Tailwind CSS, TanStack Query, React Router and react-i18next |
| Android app | Kotlin and Jetpack Compose, for Android 7 and later |
| API | Python 3.12, FastAPI, Pydantic v2, SQLAlchemy and Alembic |
| Data | PostgreSQL 16 with `pg_trgm` for fuzzy search. The ledger stores integer paisa. |
| ML | FastAPI, scikit-learn and pandas with offline training and HTTP inference |
| Operations | Docker or Podman Compose for local development. The production-style stack adds nginx, a worker and nightly backups. Railway uses a [separate deployment profile](docs/railway.md). |

See the [architecture overview](docs/architecture.md), [database diagram](docs/erd.md),
[order and payment states](docs/state-machines.md) and [decision records](docs/adr/).

## Quick start

Install Docker with Compose or Podman with a Compose provider, plus Make, Python 3 and
[uv](https://docs.astral.sh/uv/). The seed script uses `uv` on the host. Run these commands
from the repository root against a **fresh local database**.

```bash
make up       # Create .env if missing and start PostgreSQL, API, ML, web and Mailpit
make migrate  # Apply migrations once the API container is running
make seed     # Load products, offers, price history and demo accounts
```

Open **[localhost:5173](http://localhost:5173)**. Search for `juta`, choose a size in stock,
compare offers, then try guest checkout with a sample Kathmandu landmark and cash on delivery.
For the full buyer-to-rider walkthrough, follow the [demo script](docs/report/demo.md).

| Local service | Address |
| --- | --- |
| API health and interactive docs | [Health](http://localhost:8000/api/v1/health) · [API docs](http://localhost:8000/api/docs) |
| ML health | [localhost:8001/health](http://localhost:8001/health) |
| Captured development email | [Mailpit](http://localhost:8025) |

**Catalogue photos.** The seed combines 259 original listings with 500 Amazon Berkeley Objects
products. Some photos are excluded from Git. Run `make commons-photos` for Wikimedia Commons
images and `make abo-catalogue` to rebuild the ABO catalogue and resize its photos (about 850 MB
to download once). Products with missing images use placeholders.
To use photos you took yourself, run `make own-photos REF=P0186 PHOTOS="front.jpg side.jpg"` and seed again. The place and time
a phone stores in a photo are removed. The file names may not contain spaces or brackets.

**Local network.** Ports bind to `127.0.0.1` by default. To test from a phone on trusted Wi-Fi,
set `WEB_BIND=0.0.0.0` in the root `.env`, run `make up` again and open the computer's LAN address
on port 5173. Restore `WEB_BIND=127.0.0.1` and rerun `make up` when finished. Use `make down`
to stop the development stack.

## Demo accounts (synthetic)

For a fresh **local** seed, choose **Email** at sign-in and use `cartmandu-demo` for the
accounts below. To change the default, export `SEED_DEMO_PASSWORD` before the first seed.
The hosted site uses separate, private credentials.

| Role | Local email | Try this |
| --- | --- | --- |
| Buyer | `buyer@example.com` | Check out with the saved Lalitpur address and track the order. |
| Seller | `s001.seller@example.com` through `s015.seller@example.com` | Open **My shop** (`/seller`) to edit stock or ship an order. |
| Rider | `rider1@example.com` or `rider2@example.com` | Open **Deliveries** (`/rider`) to complete an assigned handover. |
| Admin | `admin@example.com` | Open **Admin** (`/admin`) to review two sample seller applications. |

**Codes and reset emails.** Locally, use a synthetic ten-digit phone number starting with 9
and run `make otp` after requesting a code. It shows recent sign-in and delivery codes and
password reset links. On Railway, use email sign-in or guest checkout. The buyer can select
**Show my code** on the original order page when the rider arrives. Phone sign-in sends no real
SMS. Password reset links go to real mailboxes only where an
[email service is set up](docs/railway.md#emails-for-a-new-password).

**Optional Google sign-in.** Register the exact web origin with Google. For Compose, set
`GOOGLE_CLIENT_ID` and `VITE_GOOGLE_ORIGINS=http://localhost:5173` in the root `.env` and rerun
`make up`. For standalone Vite, set the origins in `apps/web/.env.local` and restart Vite.
Separate origins with commas. Admins and riders use email and password.

### Test payments (sandbox only)

For a self-contained checkout, set `ESEWA_MODE=mock` and `KHALTI_MODE=mock` in `.env` and
rerun `make up`. To exercise the [sandbox adapters](docs/adr/0009-sandbox-gateways-timeout-and-refunds.md),
use only provider test accounts.

| Sandbox | Test setup |
| --- | --- |
| eSewa | `ESEWA_MODE=sandbox`. UAT IDs `9711111111` to `9711111113`, test password `Test@123`, MPIN `1122`, token `123456`. |
| Khalti | `KHALTI_MODE=sandbox` needs a test key in `KHALTI_SECRET_KEY`. Test wallets `9800000000` to `9800000005`, MPIN `1111`, OTP `987654`. |

## Local development without containers

Use Node.js 22, `uv` and a running PostgreSQL 16 database. Set `DATABASE_URL` to your local
SQLAlchemy connection URL (`postgresql+psycopg://…`). The commands below generate a development
JWT secret for this API process and load the sample data into the selected database.

```bash
make setup
(
  set -e
  export DATABASE_URL="${DATABASE_URL:?Set DATABASE_URL to a fresh local database}"
  export JWT_SECRET="$(python3 -c 'import secrets; print(secrets.token_urlsafe(48))')"
  (cd apps/api && uv run alembic upgrade head)
  SEED_DATABASE_URL="$DATABASE_URL" make seed
  cd apps/api && uv run uvicorn app.main:app --reload
)
```

In a second terminal, run `(cd apps/web && npm run dev)`. Vite proxies `/api` to port 8000.
For local inference, start `(cd services/ml && uv run uvicorn app.main:app --port 8001)`
in a third terminal.

## Common tasks

### Run the checks

With Node.js 22, `uv` and Compose installed, run the following from the root.

```bash
make setup          # Install dependencies and Git hooks
make lint           # Ruff, mypy, ESLint, Prettier and TypeScript
make test-db        # Disposable PostgreSQL on port 5433
make test           # API, ML and web suites
(cd tests/e2e && npm ci && npx playwright install chromium)  # First browser run
make e2e            # Separate disposable browser test stack
make test-db-down
```

### Development and operations

| Command | Purpose |
| --- | --- |
| `make logs` / `make notifications` | Follow service logs or inspect simulated order notifications. |
| `make seed` | Import demo data. Repeating this can overwrite listing prices and stock. |
| `make demo-history YES=1` | **Irreversible.** Add twelve weeks of synthetic completed orders for reports and payouts. Use only with disposable demo data. |
| `make train` | Train all four models into `services/ml/artifacts/`. Restart the ML container with `docker compose restart ml` or `podman compose restart ml`. |
| `make forecast-data` | Optionally fetch UCI Online Retail II before training for the external forecast comparison. |
| `make check-reviews` / `make forecast` | Run review screening or seller restock forecasts once. |
| `make expire-payments` / `make late-orders` | Process payment timeouts and refunds, or remind sellers and cancel overdue orders. |
| `make check-ledger` | Reconcile each order and inspect exceptions in the admin money check. |
| `make openapi` | Export the API contract and regenerate TypeScript types. |
| `make android` | Build, sign and check the Android app. See the [Android guide](docs/android.md) for JDK 21, the Android SDK and the release key. |
| `make test-android` | Run style, lint and tests of the Android app. Needs no phone and no release key. |
| `make prod-up` | Start the separate [production-style stack](docs/deployment.md) on [localhost:8080](http://localhost:8080). |
| `make rotate-secrets` | Replace the development database password and JWT secret. This signs everyone out. |
| `make help` | List available targets. |

## Repository layout

```text
apps/api         FastAPI backend and migrations
apps/web         React storefront and role panels
apps/android     Buyers' Android app (Kotlin, Jetpack Compose)
services/ml      Inference service, training code and evaluation reports
data             Catalogue, data sources and synthetic datasets
docs             Requirements, architecture, model cards, guides and FYP report
infra            Container builds and Railway packaging
scripts          Catalogue import, demo data, tests and development utilities
tests/e2e        Playwright browser tests
tests/shared     Examples of rules that the website and the app both follow
```

## Documentation

- **FYP** · [Implementation report](docs/report/implementation.md), [demo script](docs/report/demo.md), [presentation](docs/report/presentation.html) (open locally in a browser) and [phase history](docs/phase-status.md)
- **Project progress** · [Requirements and test mapping](docs/requirements-traceability.md), [market plan and release log](docs/market-plan.md), [buyer fixes](docs/buyer-fixes-plan.md)
- **Running Cartmandu** · [User guide](docs/user-guide.md), [deployment](docs/deployment.md), [Railway](docs/railway.md) and [Android](docs/android.md)
- **Engineering** · [API overview](docs/api/outline.md), [OpenAPI contract](docs/api/openapi.json), [data sources](data/data_sources.md) and [project instructions](AGENTS.md)

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

The code uses the [MIT License](LICENSE). Catalogue data and photos retain their own licences.
See the credits for [Amazon Berkeley Objects (CC BY 4.0)](data/catalogue/ATTRIBUTION-ABO.md)
and [Unsplash and Wikimedia Commons](data/catalogue/ATTRIBUTION.md).
