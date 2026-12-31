# AGENTS.md

Operating manual for humans and AI coding agents working on **Cartmandu**, a Trusted Multi-Seller Ecommerce Platform for Nepal.
Read this file fully before changing anything. If this file and another document disagree, this file wins until an ADR (Architecture Decision Record) says otherwise.

| Item | Value |
| --- | --- |
| Project | Final Year Project, Bachelor of Information Technology (Honours), Lincoln University College (Phoenix College of Management, Kathmandu) |
| Owner | Ujwal Dahal (LCID LC0003002110) |
| Supervisor | Mr. Sisab Bhattrai |
| Status | Built, tested and online for demonstration (website and Android app). Open: the usability sessions, the questionnaire, the rest of the phone test, completed sandbox payments ([phase status](docs/phase-status.md)). |
| Plan | 14 weeks, assumed start 14 Dec 2026, final demo 21 Mar 2027 (adjust dates if the college calendar differs) |
| Product name and repo | **Cartmandu** (`github.com/dahalujwal1000/Cartmandu`); Compose project and paths keep the internal id `trusted-commerce-nepal` |

---

## 1. Project in one paragraph

A multi-seller ecommerce platform for Nepali buyers and sellers. Payment is held in an escrow-style ledger and released only after an OTP-verified delivery. It supports COD, eSewa and Khalti (sandbox only), landmark-based addresses, and Nepali (Devanagari) plus Romanized search. Four machine learning features support trust: a hybrid recommender, a COD risk scorer, a fake-review detector and a demand forecaster. Every model is compared with a simple baseline and reported honestly.

**Primary users:** buyers, sellers, riders, admins (role-based access).

**What success looks like (from the proposal):**

| Target | Success measure |
| --- | --- |
| Buy flow | One automated end-to-end test passes: search, cart, checkout, delivery OTP, escrow release |
| Recommender | Precision@10 and Recall@10 above the popularity baseline |
| COD risk scorer | Higher recall of risky orders than the logistic-regression baseline, with a reason shown to admins |
| Fake-review detector | F1-score reported on a held-out test set |
| Demand forecast | MAE lower than the seasonal naive baseline |
| Quality | Pytest suite, role-based access checks, documented synthetic data generator, Docker Compose setup |

---

## 2. Non-negotiable rules

1. **No real money, ever.** Payments run against eSewa and Khalti sandbox or mock adapters only. Never add production keys or real merchant IDs to any file.
2. **No real personal data.** All users, orders, addresses and reviews are synthetic or public proxy data. Never commit real phone numbers, emails or addresses (the owner's contact details do not belong in code or fixtures).
3. **Money is integer paisa.** Store NPR as integers (1 NPR = 100 paisa). Never use floats for money.
4. **Escrow state changes go through one place.** Only `modules/escrow/service.py` may change escrow or order-payment state. Everything else calls it.
5. **Baseline first.** No ML model is accepted until it is compared with its baseline on the same split.
6. **No invented numbers.** Metrics in docs, slides or the report must come from a saved run in `services/ml/reports/`. Synthetic-data results are labeled as such.
7. **No secrets in git.** Use `.env` (ignored) and `.env.example` (committed, fake values only).
8. **Stay in scope.** Work only on Core items until the current phase exit gate passes. See section 4.
9. **Small, reviewable changes.** One concern per branch and pull request.
10. **Tests ship with code.** A feature without a test is not done (section 11).

---

## 3. Tech stack (defaults, change only through an ADR)

| Layer | Choice | Notes |
| --- | --- | --- |
| Frontend | React 18, TypeScript (strict), Vite | TanStack Query for server state, React Router, Tailwind CSS, `react-i18next` (en, ne) |
| Android app (buyers) | Kotlin, Jetpack Compose, Material 3 | ADR 0051 to 0053; texts and rules shared with the website, OkHttp, no DI or database library |
| Frontend tests | Vitest, Testing Library, Playwright | Playwright only for the e2e buy flow |
| Backend API | Python 3.12, FastAPI, Pydantic v2 | REST under `/api/v1`, OpenAPI is the contract |
| ORM and migrations | SQLAlchemy 2.0, Alembic | Every schema change is a migration |
| Database | PostgreSQL 16 | `pg_trgm` for fuzzy search, UTC timestamps |
| ML service | Python 3.12, FastAPI, scikit-learn, pandas, numpy, scipy, `surprise` or `implicit` for SVD/CF, joblib | Separate service, called over HTTP |
| Explainability | Feature contributions, SHAP if time allows | Reasons returned with each score |
| Auth | Argon2 password hashing, JWT in httpOnly cookies (in headers for the Android app, ADR 0051), role claims | Roles: `buyer`, `seller`, `rider`, `admin` |
| Quality tools | `ruff`, `mypy`, `pytest`, `pytest-cov`, `eslint`, `prettier`, `pre-commit` | Enforced in CI |
| Packaging | Docker, Docker Compose | One command brings up the whole stack |
| CI | GitHub Actions | Lint, type-check, tests, image build |
| Free-tier hosting (demo) | Render or similar | Optional, not required for submission |

Prefer boring, well-documented tools. A new dependency needs a one-line justification in the pull request.

---

## 4. Scope and priorities

**Priority labels** (same as the proposal): **Core** must ship. **Nice** only after the current phase gate passes. **Stretch** only after Phase 5 starts and never at the cost of Core.

### In scope (Core)

- Discovery: search with autosuggest, Nepali and Romanized search, filters and sorting, category browsing
- Product page: variants, stock status, 30-day price history, delivery estimate by area, multi-seller offer comparison by total landed price
- Cart and checkout: guest checkout, saved addresses, landmark address form (Tole/Chowk, ward, nearest landmark), COD, eSewa and Khalti (sandbox), coupons
- Trust: escrow-style ledger released on OTP-verified delivery, refunds, disputes, verified-purchase reviews
- Seller panel: product and stock management, bulk CSV upload, order management, sales dashboard, payouts view
- Delivery: status updates, OTP verification at delivery, failed-delivery reasons
- Admin: seller verification, dispute handling, flagged-order review, audit log
- ML: hybrid recommender, COD risk scorer, fake-review detector, demand forecaster (with restock alerts)
- Platform: role-based access, input validation, rate limiting, secure sessions, mobile-first responsive UI, Docker Compose, Pytest, one end-to-end buy-flow test

### Nice (after gates)

Wishlist price alerts, loyalty points, referral codes, English/Nepali toggle polish, PWA install, PDF invoices, product Q&A, unit pricing, save for later, one-click reorder, delivery slots, notification preferences, A/B comparison of recommender variants.

### Out of scope (list as future work in the report, do not build)

Real money movement, real courier integration, native mobile apps (one exception, decided by the owner: the Android app for buyers, ADR 0051), voice call assistant, group buying, rider route optimisation, fraud ring detection, visual search, live rider map.

---

## 5. Repository structure

```
trusted-commerce-nepal/
├── AGENTS.md
├── README.md                     # Quick start for a new reader
├── Makefile                      # Single entry point for common tasks
├── docker-compose.yml            # db, api, ml, web
├── docker-compose.test.yml       # ephemeral stack for integration and e2e tests
├── .env.example                  # Fake values only
├── .editorconfig
├── .gitignore
├── .pre-commit-config.yaml
├── .github/
│   ├── workflows/ci.yml
│   ├── pull_request_template.md
│   └── ISSUE_TEMPLATE/
├── apps/
│   ├── api/                      # FastAPI backend
│   │   ├── pyproject.toml
│   │   ├── alembic.ini
│   │   ├── migrations/           # Alembic versions
│   │   ├── app/
│   │   │   ├── main.py           # App factory, router registration
│   │   │   ├── core/             # config, db, security, logging, errors, rate_limit
│   │   │   └── modules/          # One folder per domain, see below
│   │   │       ├── auth/
│   │   │       ├── users/
│   │   │       ├── catalog/      # products, variants, categories, price history
│   │   │       ├── search/       # autosuggest, Devanagari/Romanized matching
│   │   │       ├── cart/
│   │   │       ├── checkout/     # addresses, coupons, delivery estimate
│   │   │       ├── orders/
│   │   │       ├── payments/     # PaymentGateway interface + cod, esewa, khalti adapters
│   │   │       ├── escrow/       # ledger, state machine, OTP release
│   │   │       ├── reviews/
│   │   │       ├── disputes/     # returns, refunds
│   │   │       ├── sellers/      # inventory, CSV import, payouts view
│   │   │       ├── delivery/     # rider tasks, OTP verify, failed reasons
│   │   │       ├── admin/        # verification, flagged orders, audit log
│   │   │       ├── notifications/
│   │   │       └── ml_client/    # HTTP client, timeouts, fallbacks
│   │   └── tests/
│   │       ├── unit/
│   │       ├── integration/
│   │       ├── factories/
│   │       └── conftest.py
│   ├── android/                  # The buyers' Android app: Kotlin, Jetpack Compose (docs/android.md)
│   └── web/                      # React frontend
│       ├── package.json
│       ├── vite.config.ts
│       ├── tsconfig.json
│       └── src/
│           ├── app/              # providers, router, layout
│           ├── features/         # storefront, product, cart, checkout, orders, seller, rider, admin
│           ├── components/       # shared UI only
│           ├── api/              # client generated from OpenAPI (do not edit by hand)
│           ├── hooks/
│           ├── i18n/             # en.json, ne.json (the shop), en.panels.json, ne.panels.json
│           ├── styles/
│           └── tests/
├── services/
│   └── ml/
│       ├── pyproject.toml
│       ├── app/                  # Inference API
│       │   ├── main.py
│       │   ├── schemas.py
│       │   ├── registry.py       # loads versioned artifacts
│       │   └── routers/          # recommend.py, cod_risk.py, review_fraud.py, forecast.py
│       ├── training/             # Offline training code
│       │   ├── common/           # seeds, splits, metrics, io
│       │   ├── recommender/
│       │   ├── cod_risk/
│       │   ├── review_fraud/
│       │   └── forecast/
│       ├── artifacts/            # Trained models (git-ignored, rebuilt by `make train`)
│       ├── reports/              # Metrics JSON, plots, model cards (committed)
│       └── tests/
├── data/
│   ├── README.md
│   ├── data_sources.md           # Every dataset: source, license, date, rows, what we use it for
│   ├── raw/                      # Git-ignored downloads
│   ├── interim/                  # Git-ignored
│   ├── processed/                # Git-ignored
│   ├── synthetic/                # Generated; small samples may be committed
│   └── catalogue/                # Demo catalogue (259 own + 500 from ABO) with image attribution
├── scripts/
│   ├── seed_db.py
│   ├── generate_synthetic.py     # Seeded, documented rules
│   ├── import_catalogue.py
│   └── export_openapi.sh
├── notebooks/                    # Exploration only, never imported by app code
├── tests/
│   └── e2e/                      # Buy-flow end-to-end test
├── infra/
│   └── docker/                   # api.Dockerfile, web.Dockerfile, ml.Dockerfile
└── docs/
    ├── proposal/                 # Proposal PDF, DOCX, slides
    ├── architecture.md
    ├── erd.md
    ├── state-machines.md         # Order and escrow state diagrams
    ├── adr/                      # 0001-title.md, one per decision
    ├── api/                      # openapi.json snapshot
    ├── ml/                       # Model cards, evaluation write-ups
    ├── testing.md
    ├── deployment.md
    ├── user-guide.md
    └── report/                   # Final report drafts and figures
```

### Module layout rule (backend)

Each folder in `app/modules/<name>/` contains the same files, so any module is readable in the same order:

```
router.py       # HTTP only: parse, call service, return schema
schemas.py      # Pydantic request and response models
service.py      # Business rules. No HTTP, no raw SQL
repository.py   # Database access only
models.py       # SQLAlchemy models
```

Dependency direction: `router -> service -> repository -> models`. A module may call another module's `service`, never its `repository` or `models`.

---

## 6. Architecture overview

```
Buyer / Seller / Rider / Admin (React, one app, role-gated routes)
                    | HTTPS + JSON
                    v
        FastAPI backend (auth, RBAC, rate limiting, modules)
          |            |                  |
          v            v                  v
     PostgreSQL    ML service       Payments and OTP
   (catalogue,     (scikit-learn)   (eSewa, Khalti sandbox,
   orders, ledger,                   SMS/email stub in dev)
   reviews)
```

- The frontend never calls the ML service directly.
- The API calls the ML service with a short timeout. If ML is down or slow, the API uses the fallbacks in section 9.5. Checkout must never fail because ML failed.
- The OpenAPI schema is exported by `scripts/export_openapi.sh`, and the frontend client is generated from it. Contract changes must update both in the same pull request.

---

## 7. Phases, deliverables and exit gates

Dates follow the proposal Gantt chart (assumed start 14 Dec 2026). A phase is finished only when every item in its **exit gate** is true. Do not start the next phase's Core work before the gate passes, except learning spikes.

| Phase | Weeks | Dates | Focus |
| --- | --- | --- | --- |
| 1 | 1 to 2 | 14 to 27 Dec 2026 | Requirements and design, repo and tooling setup |
| 2 | 3 to 5 | 28 Dec 2026 to 17 Jan 2027 | Core shop and search (Demo 1 on 17 Jan) |
| 3 | 6 to 7 | 18 to 31 Jan 2027 | Escrow, payments, seller/rider/admin panels |
| 4 | 8 to 10 | 1 to 21 Feb 2027 | Four ML features |
| 5 | 11 to 12 | 22 Feb to 7 Mar 2027 | Testing, hardening, fixes |
| 6 | 13 to 14 | 8 to 21 Mar 2027 | Report, demo preparation, final demo (21 Mar) |

### Phase 1: Requirements and design (weeks 1 to 2)

**Deliverables**
- Monorepo created with the structure in section 5, `Makefile`, Docker Compose (db, api, web), `.env.example`, pre-commit, CI running lint and an empty test suite
- ERD, order and escrow state machines, API outline, ADR 0001 (stack) and ADR 0002 (escrow design)
- Questionnaire sent to 15 to 20 online shoppers and sellers; results summarised in `docs/`
- `data/data_sources.md` started; licenses checked for every candidate dataset
- Learning spikes: React + TypeScript basics, FastAPI + SQLAlchemy, one scikit-learn tutorial end to end

**Exit gate**
- `make up` starts db, api and web; `GET /api/v1/health` returns OK; web shows a placeholder page
- CI is green on `main`
- State machines reviewed (self-review checklist in section 12.4)

### Phase 2: Core shop and search (weeks 3 to 5), milestone Demo 1

**Deliverables**
- Auth with four roles, RBAC dependency, secure cookies, rate limiting
- Catalogue (100 to 200 products), categories, variants, stock, seller offers, price history
- Search: autosuggest, filters, sorting, Devanagari and Romanized matching
- Cart (persistent), guest checkout, saved addresses, landmark address form, delivery estimate by area
- Product page with price history, "Lowest in 30 days" badge, offer comparison by total landed price
- Seeded database via `make seed`

**Exit gate (Demo 1, 17 Jan)**
- A buyer can search ("juta" and "जुत्ता" both find shoes), open a product, add to cart and reach checkout
- Unit and integration tests for auth, catalog, search, cart pass; coverage floor in section 11 met
- Demo recorded or walked through with the supervisor

### Phase 3: Escrow, payments and panels (weeks 6 to 7)

**Deliverables**
- `PaymentGateway` interface with COD, eSewa sandbox and Khalti sandbox adapters
- Escrow ledger and order state machine, OTP generation and verification, refunds, disputes, returns
- Seller panel (inventory, CSV bulk upload, orders, sales dashboard, payouts view)
- Rider view (assigned deliveries, OTP confirm, failed-delivery reasons)
- Admin panel (seller verification, dispute handling, flagged-order queue, audit log)
- Reviews: verified-purchase only, photos, helpful votes
- Coupons, order tracking timeline, notifications (email or SMS stub)

**Exit gate**
- Full buy flow works by hand: search, cart, checkout, pay (each method), ship, OTP deliver, escrow release
- Every escrow and order state transition has a test, including illegal transitions
- Ledger invariant test passes (section 9.1)
- The e2e test exists and runs in CI (it may use a stub ML client at this point)

### Phase 4: Machine learning (weeks 8 to 10)

**Deliverables**
- Data pipeline: `generate_synthetic.py` with documented rules, proxy dataset loaders, fixed seeds
- Four models with baselines, evaluation reports and model cards (section 9)
- ML inference service with the four endpoints, versioned artifacts, health and metadata endpoints
- API integration with timeouts and fallbacks; ML results visible in buyer, seller and admin screens with a plain-language reason
- Admin page showing model metrics

**Exit gate**
- Each model has a committed report in `services/ml/reports/` comparing it with its baseline on the same split
- If a model does not beat its baseline, the report says so and the feature ships with the simpler method. Do not hide it
- Fallback tests pass with the ML service stopped

### Phase 5: Testing and hardening (weeks 11 to 12)

**Deliverables**
- Coverage floors met; flaky tests fixed
- Security review against section 10 checklist; dependency audit
- Performance check: API p95 under 500 ms on key endpoints in a local load test (record result)
- Usability walkthrough with test users for buyer, seller and admin tasks; fixes applied
- Docker Compose cold-start verified on a clean machine or fresh clone
- Bug triage: only Core defects block the release

**Exit gate**
- No open Core bug of severity high
- `make test` and the e2e test are green from a fresh clone
- Feature freeze: no new Nice or Stretch work after this gate

### Phase 6: Report and demo (weeks 13 to 14)

**Deliverables**
- Final report (use the college format), all figures regenerated from real runs
- Demo script, seeded demo data, backup screen recording
- Slides in the college template
- `README.md`, `docs/user-guide.md`, `docs/deployment.md` complete
- Tag `v1.0.0`

**Exit gate**
- Demo rehearsed twice with the exact seeded data
- Every number in the report traces to a file in `services/ml/reports/` or a test output

---

## 8. Domain rules

### 8.1 Roles and permissions

| Role | Can | Cannot |
| --- | --- | --- |
| buyer (or guest at checkout) | Search, order, pay, track, review (verified purchases only), request return or dispute | See other users' orders, seller payouts |
| seller | Manage own products, stock, orders, view own sales and payouts | See other sellers' data, change order payment state |
| rider | See assigned deliveries, confirm OTP, record failed-delivery reason | See payment amounts beyond COD to collect |
| admin | Verify sellers, resolve disputes, review flagged orders, view audit log and model metrics | Edit ledger entries directly (only through escrow service actions) |

Every endpoint declares its required role through one shared dependency. Default is deny. Each role gets a test that proves it cannot reach the others' endpoints.

### 8.2 Order and escrow state machine (design default)

States: `PLACED`, `PAYMENT_PENDING`, `PAID_HELD` (prepaid, funds in escrow), `COD_PENDING`, `SHIPPED`, `DELIVERED_AWAITING_OTP`, `COMPLETED` (escrow released or COD collected), `DISPUTED`, `REFUNDED`, `RETURN_REQUESTED`, `CANCELLED`, `FAILED_DELIVERY`.

Rules:
- Transitions are listed in one table in `docs/state-machines.md` and in code as a single allow-list. Anything not in the table raises an error.
- Prepaid: `PLACED -> PAYMENT_PENDING -> PAID_HELD -> SHIPPED -> DELIVERED_AWAITING_OTP -> COMPLETED`.
- COD: `PLACED -> COD_PENDING -> SHIPPED -> DELIVERED_AWAITING_OTP -> COMPLETED`. Risk level changes the payment step only (section 9.2), not the delivery steps.
- OTP failure after the retry limit moves the order to `DISPUTED` for admin decision. Admin decisions are `REFUNDED` or release to seller.
- Every transition writes an audit log row: actor, role, from, to, reason, timestamp.
- Illegal transitions return HTTP 409 with a problem-details body.

### 8.3 Ledger rules

- The ledger is append-only. Corrections are new reversing entries, never updates or deletes.
- Balances are derived by summing entries, never stored as the source of truth.
- Each entry: id, order id, account (`buyer`, `escrow`, `seller`, `platform`, `cod_collected`), amount in paisa, direction, reason, created at, idempotency key.
- **Invariant:** for every order, debits equal credits, and escrow balance is zero after `COMPLETED` or `REFUNDED`. A test asserts this after every state-machine test.
- Payment creation and release calls accept an idempotency key. Repeating a call must not create duplicate entries.

### 8.4 OTP rules (defaults)

- 6 digits, generated with a cryptographically secure generator
- Store only a hash; expire after 10 minutes; 5 attempts; then lock and move to dispute
- In development the OTP goes to console logs or a local mail catcher; never to a real phone number
- A hosted demo sends no SMS (`OTP_SENDER=order_page`): the buyer opens the code on the order page while the rider is at the door. It is worked out from the server's secret on request, so still only a hash is stored (ADR 0039)

### 8.5 Nepal-specific rules

- Currency is NPR, shown as `Rs. 1,250` style with a locale-aware formatter; stored as integer paisa
- Store timestamps in UTC, display in `Asia/Kathmandu` (UTC+05:45)
- Addresses: province, district, municipality, ward, Tole/Chowk, nearest landmark, optional map pin. An address quality check flags missing landmark or ward
- Search must match Devanagari and Romanized forms of the same word (for example `juta` and `जुत्ता`). Keep a small transliteration table in `modules/search/` and test it with a fixed word list
- UI strings live in `i18n/en.json` and `i18n/ne.json`, those of the seller, admin and rider panels in `i18n/en.panels.json` and `i18n/ne.panels.json`, which shoppers never download; no hard-coded text in components. Bikram Sambat dates are Nice, not Core
- Seller registration data follows the E-Commerce Act 2024 direction: capture business name and PAN or VAT number for verification (synthetic values only)

---

## 9. Machine learning rules

### 9.1 General

- Every model lives in `services/ml/training/<name>/` with: `data.py` (load and split), `baseline.py`, `model.py`, `evaluate.py`, `train.py`, and a `README.md`.
- Fixed random seed in one place (`training/common/seeds.py`). Runs must be reproducible: same data and seed give the same metrics.
- Splits: 70/15/15 train, validation, test. **Time-based** for forecasting. Split by user or order time, never random rows, where leakage is possible (recommender, COD risk). The test set is used once per reported result.
- No target leakage: features must be available at prediction time. Document each feature in the model card.
- Baseline and model are evaluated by the same `evaluate.py` on the same split, and the output is saved as JSON in `services/ml/reports/<model>/<run-id>.json`.
- Each model has a **model card** in `docs/ml/` (purpose, data, features, metrics, limits, known failure cases, how to retrain).
- Synthetic-data results must be labeled **"synthetic data: shows the method works, not real-world accuracy"** in reports, slides and the final report.
- Training never runs inside the API container. Artifacts are built by `make train`, are git-ignored, and are named `<model>-<version>-<datehash>.joblib` with a metadata JSON.

### 9.2 Models

| Model | Baseline | Method | Data | Metrics |
| --- | --- | --- | --- | --- |
| Hybrid recommender | Popularity | TF-IDF content similarity + SVD or item-based CF, weighted hybrid (`alpha` tuned on validation) | Amazon review subset plus own catalogue; MovieLens only as benchmark check | Precision@10, Recall@10, NDCG@10, RMSE |
| COD risk scorer | Logistic regression | Random forest; output low, medium, high; thresholds tuned on validation data (do not hard-code guesses) | Synthetic orders from documented rules, informed by public delivery data | Recall of risky orders, precision, F1, ROC-AUC |
| Fake-review detector | TF-IDF + logistic regression | TF-IDF text features + reviewer-behaviour features (burst posting, duplicate text, rating deviation) | Public deceptive-opinion corpus plus synthetic fake reviews | Precision, recall, F1 |
| Demand forecaster | Seasonal naive | Exponential smoothing; random forest with lag features | UCI Online Retail II plus synthetic seller sales | MAE, RMSE |

COD payment handling by risk level: **low** plain COD, **medium** COD with OTP, **high** deposit required. The risk score only changes the payment step.

Verify licenses and access terms of every dataset before use and record them in `data/data_sources.md`. If a dataset cannot be used, replace it with a documented synthetic one and say so in the report.

### 9.3 Inference API (ML service)

| Endpoint | Input | Output |
| --- | --- | --- |
| `POST /v1/recommend` | user id or session items, k | ranked items with a `reason` string each |
| `POST /v1/cod-risk` | order features | `level`, `score`, top 3 `reasons` |
| `POST /v1/review-fraud` | review text and reviewer features | `score`, `flags` |
| `POST /v1/forecast` | seller, product, horizon | forecast series, restock suggestion |
| `GET /health`, `GET /v1/models` | none | status, loaded model versions |

All requests and responses are Pydantic models in `schemas.py`. Responses include `model_version`.

### 9.4 Explainability

Return plain-language reasons the UI can show: "Recommended because you viewed X", "Risk is medium: new account, high order value". Reasons come from feature contributions, not hand-written guesses.

### 9.5 Fallbacks (API side, must be tested)

| ML call | Timeout | If it fails |
| --- | --- | --- |
| Recommend | 300 ms | Popularity list for the category |
| COD risk | 500 ms | Treat as **medium** (COD with OTP) and log a warning |
| Review fraud | async, not blocking | Publish as normal, queue for re-check |
| Forecast | batch | Show last known value, no alert |

---

## 10. Security checklist

Review this list at the end of Phases 2, 3 and 5.

- [ ] Passwords hashed with Argon2; no plain-text secrets or tokens in logs
- [ ] JWT in httpOnly, Secure, SameSite cookies; short expiry; CSRF protection for state-changing requests
- [ ] Role check on every endpoint; object-level checks (a seller can only touch their own products and orders)
- [ ] Input validated with Pydantic; SQL only through SQLAlchemy parameters
- [ ] Rate limiting on login, OTP verify, search and checkout
- [ ] File upload (CSV, images): size and type limits, content checks, stored outside the web root
- [ ] CORS limited to the web origin; security headers set
- [ ] Payment callbacks verified (signature or server-side verification call) and idempotent
- [ ] Dependency audit (`pip-audit`, `npm audit`) with no unresolved high issues
- [ ] No personal data in logs; request ids for tracing
- [ ] `.env` never committed; `.env.example` has fake values only

---

## 11. Testing rules

| Level | Tool | What | Where |
| --- | --- | --- | --- |
| Unit | pytest | Services, pure functions, state machine, ledger | `apps/api/tests/unit` |
| Integration | pytest + real Postgres (Docker) | Routers, repositories, migrations | `apps/api/tests/integration` |
| ML | pytest | Split logic, metric functions, no-leakage checks, endpoint contracts | `services/ml/tests` |
| Frontend | Vitest + Testing Library | Components with logic, forms, i18n | `apps/web/src/tests` |
| End to end | Playwright (or pytest + httpx) | **Buy flow:** search, cart, checkout, delivery OTP, escrow release | `tests/e2e` |

**Coverage floors (targets, enforced in CI once Phase 3 ends):** 80% overall for the API; 90% for `escrow`, `orders` and `payments`.

Rules:
- Every bug fix starts with a failing test that reproduces it.
- Tests use factories and fixtures, never the shared development database.
- Tests must not call real external services. Payment gateways and OTP senders are faked.
- The web tests' mocked API refuses an address that `docs/api/openapi.json` would refuse (`src/tests/contract.ts`), so export the description before the web tests when a query parameter changes.
- The e2e test is the release gate. If it fails, nothing merges to `main`.
- Property-style test for the ledger: random sequences of valid transitions always keep the invariant.

---

## 12. Engineering workflow

### 12.1 Branches and commits

- Trunk-based: `main` is always releasable. Work on short-lived branches: `feat/<area>-<short-name>`, `fix/...`, `docs/...`, `chore/...`, `ml/...`.
- **Conventional Commits:** `feat(escrow): release funds after otp verify`. Types: `feat`, `fix`, `docs`, `test`, `refactor`, `chore`, `ml`, `perf`.
- Aim for 3 to 5 meaningful commits per week (proposal target). Do not squash history into one huge commit.
- Tag milestones: `v0.1.0` (Demo 1), `v0.2.0` (end of Phase 3), `v0.3.0` (end of Phase 4), `v1.0.0` (final).

### 12.2 Pull request checklist (copy into `pull_request_template.md`)

- [ ] One concern, under about 400 changed lines where possible
- [ ] Tests added or updated, and they pass locally (`make test`)
- [ ] `make lint` and type checks pass
- [ ] Migrations included and reversible; no edits to old migrations
- [ ] OpenAPI export and generated client updated if the API changed
- [ ] Docs, ADR or model card updated if behaviour or design changed
- [ ] No secrets, no real personal data, no large binaries
- [ ] Screenshots for UI changes (mobile width and desktop)

### 12.3 Definition of done (every feature)

1. Works in Docker Compose from a clean start
2. Role checks and validation in place
3. Tests at the right level, including at least one failure path
4. Error states and empty states handled in the UI; usable at 360 px width
5. English and Nepali strings present (Nepali may be a placeholder for Nice items)
6. Documented where a reader would look for it

### 12.4 Design review checklist (Phase 1 gate)

- Every state in the state machine has an owner and at least one exit
- Every transition has a role that may trigger it
- Every table has primary keys, foreign keys, and indexes for known queries
- Each Core requirement maps to a module and to a test

### 12.5 Decisions

Record any decision that is hard to reverse in `docs/adr/NNNN-title.md`: context, decision, alternatives, consequences. Examples: stack choices, escrow design, search approach, ML service split.

---

## 13. Code conventions

### Python (api and ml)

- `ruff` for lint and format, `mypy --strict` on `app/` for the API (relaxed for training scripts)
- Type hints everywhere; Pydantic models at every boundary
- Business rules only in `service.py`; routers stay thin
- Raise domain errors (`DomainError` subclasses); one handler maps them to RFC 7807 `application/problem+json`
- No bare `except`; no business logic in migrations
- Use `Decimal` or integer paisa for money; `datetime` always timezone-aware UTC
- Logging with structured JSON in non-dev environments; never log OTPs, passwords or tokens
- `logging.getLogger(__name__)` everywhere in `app/`, jobs included; no `print` outside CLI scripts
- Swappable infrastructure (payment gateways, OTP/SMS/email senders, file storage) sits behind a
  `typing.Protocol` chosen by settings; services never touch the concrete class or the disk directly

### Size, complexity and boundaries (quality gates)

These apply to new and changed code now. The refactor plan brings the existing code in line, and
then CI enforces them.

- Source files: aim for 200 to 400 lines; about 500 is the ceiling (backend) and 400 (web). Tests and
  generated files (`schema.d.ts`, `openapi.json`) are exempt. When a `service.py` outgrows this,
  turn it into a `service/` package whose `__init__.py` re-exports the public names, so callers
  don't change.
- Functions: radon grade C or better (`uvx radon cc -s -n D app` prints nothing), and new functions
  aim for B. Pull validation, lookups and object building into named helpers instead of growing one
  long function.
- Module boundaries: `core` never imports `modules`. Inside a module, the import direction is
  router → service → repository → models. Other modules are reached only through their `service`,
  never their `repository` or `models`.
- `noqa`, `type: ignore` and `eslint-disable` need a reason on the same line.
- Refactors keep behaviour the same: the existing tests pass with their assertions unchanged.

### TypeScript (web)

- `strict: true`; no `any` without a comment explaining why
- Server state through TanStack Query; no data fetching in components without it
- Components are small and presentational where possible; feature logic lives in `features/<name>`
- Forms validated with a schema (for example Zod) matching the API schema
- Accessibility: labels on inputs, keyboard focus order, contrast, alt text; mobile-first layout
- No hard-coded strings; use i18n keys
- State that changes together (or more than about 5 `useState` calls) goes into `useReducer` or a
  `useX` hook in the feature folder. Pages over about 300 lines are split into section components
  plus a hook that owns the queries and mutations.
- Styling follows `DESIGN.md` and the Tailwind theme tokens in `src/styles`: reuse the existing
  components and tokens before adding new colours, spacing or one-off classes. Outside design
  systems (for example Meta's Astryx, via its MCP) are for reference only; don't add their packages.

### API conventions

- Base path `/api/v1`; plural nouns; JSON only
- Pagination: `limit` and cursor; consistent list envelope `{items, next_cursor}`
- Errors: RFC 7807 problem details with a stable `code` field
- Idempotency-Key header on payment, order creation and release endpoints
- Never break a released response shape without a version bump or a documented change

### Database conventions

- Table names plural `snake_case`; primary key `id` (UUID or bigint, pick one in ADR 0001 and keep it)
- `created_at` and `updated_at` on every table, UTC
- Soft delete only where the business needs history (products, users); the ledger is never deleted
- Indexes for foreign keys and for search (`pg_trgm` on product names)
- Migrations are forward and reversible; test `upgrade` then `downgrade` in CI

---

## 14. Commands (Makefile targets, created in Phase 1)

| Command | Purpose |
| --- | --- |
| `make setup` | Install tools, hooks, dependencies |
| `make up` / `make down` | Start or stop the stack with Docker Compose |
| `make migrate` | Apply Alembic migrations |
| `make seed` | Load catalogue, users, orders from seeded generators |
| `make demo-history YES=1` | Add twelve weeks of synthetic, finished orders; they cannot be deleted again |
| `make test` | Run API, ML and web unit and integration tests |
| `make e2e` | Run the buy-flow end-to-end test against a fresh stack |
| `make android` | Build, sign and check the Android app; needs the owner's release key |
| `make test-android` | Style, lint and tests of the Android app; needs JDK 21 and the Android SDK, but no phone and no key |
| `make lint` | `ruff`, `mypy`, `eslint`, `prettier --check` |
| `make train` | Train all ML models and write reports and artifacts |
| `make openapi` | Export OpenAPI and regenerate the frontend client |
| `make clean` | Remove caches and build output (never touches `data/raw`) |

If a command in this table does not exist yet, create it as part of the task that needs it rather than working around it.

### Environment variables (`.env.example`, fake values)

```
APP_ENV=development
DATABASE_URL=postgresql+psycopg://app:app@db:5432/commerce
JWT_SECRET=change-me-in-real-env
COOKIE_SECURE=false
ML_SERVICE_URL=http://ml:8001
ML_TIMEOUT_MS=500
ESEWA_MODE=sandbox
ESEWA_MERCHANT_CODE=EPAYTEST
ESEWA_SECRET_KEY=8gBm/:&EnhH.1/q
KHALTI_MODE=sandbox
KHALTI_SECRET_KEY=test_secret_key_replace_me
GATEWAY_TIMEOUT_SECONDS=10
PAYMENT_SWEEP_SECONDS=60
OTP_SENDER=console
CORS_ORIGINS=http://localhost:5173
```

Use the official sandbox credentials from each provider's documentation; never put live keys here.

---

## 15. Data rules

- Every dataset, scrape or image is listed in `data/data_sources.md` with: name, URL, license, access date, rows, columns used, and purpose.
- Raw data is never edited in place. Pipelines read `raw/` and write `interim/` and `processed/`.
- Catalogue images need attribution or must be your own photos; record this in `data/catalogue/ATTRIBUTION.md`.
- `generate_synthetic.py` documents every rule (for example "COD refusal probability rises for new accounts and for high order value") in its docstring and in `docs/ml/synthetic-data.md`. Changing a rule means regenerating data and rerunning all reports.
- Large files and models are not committed. Small samples (under a few MB) may be.

---

## 16. Documentation rules

| Document | Owner phase | Must contain |
| --- | --- | --- |
| `README.md` | 1, final in 6 | What it is, quick start (`make up`), demo accounts (synthetic), screenshots |
| `docs/architecture.md` | 1, updated through 4 | Diagram, modules, data flow, ML integration |
| `docs/erd.md` | 1, updated through 3 | Tables and relations |
| `docs/state-machines.md` | 1, updated in 3 | Order and escrow states, allowed transitions, roles |
| `docs/adr/*` | any | One file per hard-to-reverse decision |
| `docs/ml/*` | 4 | Model cards, synthetic data rules |
| `docs/testing.md` | 5 | How to run tests, coverage numbers, load test result |
| `docs/deployment.md` | 6 | Compose and optional hosting steps |
| `docs/user-guide.md` | 6 | Buyer, seller, rider, admin walkthroughs |
| `docs/report/` | 6 | Report text and figures traced to runs |

Docs change in the same pull request as the behaviour they describe.

---

## 17. Rules for AI agents

**Always**
- Read this file, then the code you will touch, before editing
- State a short plan, then make the smallest change that meets the task
- Run `make lint` and the relevant tests before saying a task is done, and report the actual results
- Keep changes inside the current phase and the Core scope
- Update tests, docs and migrations with the code
- Say clearly when something could not be verified (for example a sandbox you could not reach)

**Ask first (stop and ask the owner)**
- Adding or replacing a major dependency, service, or framework
- Changing the escrow state machine, ledger shape or role model
- Changing a public API shape after Demo 1
- Deleting data, history, or files you did not create
- Anything that touches real payment providers, real messaging providers, or hosting accounts
- Starting Nice or Stretch work before the phase gate

**Never**
- Commit secrets, real personal data, large datasets or trained model binaries
- Fabricate metrics, citations, dataset sizes or test results
- Disable, skip or weaken a test to make it pass; fix the cause
- Rewrite published git history on `main`
- Edit generated files by hand (API client, migrations already applied)
- Bypass the escrow service to change payment state
- Add real phone numbers, emails or addresses to fixtures or docs

**When blocked:** write what you tried, what failed and what you need, then stop. A clear question is better than a guessed change.

**Handoff note:** at the end of a task leave a short summary in the pull request: what changed, how to verify, what is left, and any risk.

---

## 18. Risk register

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Solo developer, 14 weeks | Schedule slip | Hard Core/Nice/Stretch split; exit gates; cut Nice first |
| New skills (React, ML tuning) | Slow early progress | Learning spikes in Phase 1; reuse the previous recommender and API patterns; keep tools boring |
| No real Nepali transaction data | Weak ML credibility | Documented synthetic rules, public proxy data, honest labels on every result |
| ML does not beat baseline | Disappointing result | Report it honestly; ship the simpler method; discuss why |
| Payment sandboxes limited or change | Blocked Phase 3 | `PaymentGateway` interface with a local mock adapter that behaves like the sandbox |
| Nepali and Romanized search quality | Poor demo | Small transliteration table, fixed test word list, fuzzy fallback with `pg_trgm` |
| Dataset licenses or access | Cannot use a dataset | Check in Phase 1; keep a synthetic fallback for each model |
| Demo failure | Bad final impression | Seeded demo data, rehearsal twice, backup recording |

---

## 19. Glossary

| Term | Meaning |
| --- | --- |
| COD | Cash on Delivery |
| Escrow-style ledger | Internal record that holds buyer funds until delivery is confirmed; not a real bank escrow |
| OTP | One-time password used to confirm delivery |
| NPR / paisa | Nepali rupee / 1/100 of a rupee |
| Tole / Chowk | Local neighbourhood and junction names used in Nepali addresses |
| Romanized Nepali | Nepali typed in Latin letters, such as "juta" |
| ADR | Architecture Decision Record |
| MoSCoW | Prioritisation used to split Core, Nice and Stretch |
| Landed price | Item price plus delivery and fees the buyer actually pays |

---

## 20. Quick start for a new session

1. Read sections 2, 4 and 7. Find the current phase and its exit gate.
2. Check `git status` and the latest tag. Confirm the stack runs: `make up`.
3. Pick one task from the current phase. Write a 3 to 5 line plan.
4. Implement on a branch, with tests. Run `make lint` and `make test`.
5. Open a pull request using the checklist in section 12.2.
6. Update the relevant doc and leave a handoff note.
