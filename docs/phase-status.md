# Phase status

## Where the project stands on 2026-12-30

| Part | State |
| --- | --- |
| Website for buyers, sellers, riders and admins | Built, online for demonstration ([Railway](railway.md)) |
| Android app for buyers, version 2.8.0 | Built in Kotlin (ADR 0051 to 0053), downloaded from the shop, updates itself ([guide](android.md)). First run on a real phone on 2026-12-30 ([record](phone-test.md)) |
| Machine learning | Four models, trained and tested on synthetic data ([limits](report/implementation.md#limits-of-these-results)) |
| Tests | Counts of the last full run are in the [README](../README.md#quality-and-testing) |
| Open | Usability sessions ([plan](usability.md)), questionnaire, a completed eSewa payment and any real Khalti sandbox payment ([record](payment-demo.md)), the rest of the [phone test](phone-test.md) |

What was done day by day is in the log of [market-plan.md](market-plan.md). The sections below are the record of
each phase and keep the numbers of their time.

## Record of the phases

Phase 1 was checked on **2026-12-06** against AGENTS.md section 7. Every "Pass" below was observed on that date
(commands run, pages opened); nothing is estimated. Update this file at each phase gate.

## Phase 1: Requirements and design (14 to 27 Dec 2026)

### Exit gate

| Gate item | Result | Evidence |
| --- | --- | --- |
| `make up` starts db, api and web | **Pass** | All four containers started (db healthy); `make migrate` applied cleanly |
| `GET /api/v1/health` returns OK | **Pass** | `{"status":"ok","version":"0.1.0"}` direct on :8000 and through the web proxy on :5173; ML `/health` also OK |
| Web shows a placeholder page | **Pass** | Home page renders (checked with Nepali selected) with the live API status badge |
| CI green on `main` | **Pass** | GitHub Actions run 47632631717 on commit `3304c41`: success |
| State machines reviewed (12.4) | **Pass** | `docs/state-machines.md` section 7, approved by owner 2026-12-06 |

**The exit gate passes.** Phase 1 deliverables that are not part of the gate are listed below.

### Deliverables

| Deliverable | Status | Notes |
| --- | --- | --- |
| Monorepo, Makefile, Docker Compose, `.env.example`, pre-commit, CI | Done | |
| ERD | Done (draft) | Review in `docs/erd.md`; owner to approve three index additions |
| Order and escrow state machines | Done | Approved |
| API outline, OpenAPI snapshot | Done | `docs/api/` |
| ADR 0001 stack, ADR 0002 escrow | Done | Plus ADR 0003 auth and sessions |
| Requirement to module to test map | Done | `docs/requirements-traceability.md` (30 Core requirements) |
| `data/data_sources.md` with licenses checked | Mostly done | UCI Online Retail II (CC BY 4.0) and MovieLens (GroupLens research license) verified. Amazon Reviews 2023 publishes no license: research use with citation only. Deceptive Opinion Spam: source page offline, confirm license from the archive README. Public COD/delivery data source not yet identified |
| Questionnaire to 15 to 20 shoppers and sellers | **Not done** | Questions written (`docs/research/questionnaire.md`). Must be sent by the owner; summarise in `docs/research/questionnaire-results.md` |
| Learning spikes (React + TS, FastAPI + SQLAlchemy, scikit-learn) | Owner to confirm | Not visible in the repo |

### Tests at Phase 1 close

| Suite | Result |
| --- | --- |
| API (unit + integration against Postgres) | 60 passed |
| ML service | 2 passed |
| Web (Vitest) | 16 passed |
| `make lint` (ruff, mypy, eslint, prettier, tsc) | Clean |

## Phase 2: Core shop and search (28 Dec 2026 to 17 Jan 2027)

| Deliverable | Status | Notes |
| --- | --- | --- |
| Auth with four roles, RBAC, secure cookies, rate limiting | Done (early) | R1 to R3 in the traceability map |
| Catalogue of 100 to 200 products | Done, expanded to 695 | 195 hand-written products and 15 sellers in `data/catalogue/` (Unsplash photos being fetched by `scripts/fetch_unsplash_images.py`, demo key, 50 requests/hour), plus 500 products from Amazon Berkeley Objects (CC BY 4.0) in 12 categories with real names, brands, feature bullets, colour, material and up to five photos (480 products have more than one); their prices, sellers and Nepali search terms are synthetic. Built by `make abo-catalogue` (photos are not committed, about 130 MB), loaded by `make seed` (NPR converted to paisa). Product pages show "About this item" and the photo credit. Data source row 8 |
| Categories, variants, stock, offers, price history (`catalog` module) | Done (API and web: home, `/products` with filters, `/products/:slug`) | `GET /categories`, `/products`, `/products/{slug}`; migration; 100% service coverage |
| Search: autosuggest, filters, sorting, Devanagari + Romanized | Done (API and web) | `juta`, `जुत्ता`, `shoes` and the typo `jutaa` all find the same 34 shoes (6 before the ABO products were added); header search box with keyboard-accessible suggestions; ADR 0004 |
| Cart, guest checkout, addresses, landmark form, delivery estimate | Done (API and web) | Guest cart cookie with merge on sign-in; live pricing and stock checks; landmark address form with quality hints; delivery estimate by district on the product page and per shipment at checkout; `POST /checkout/quote`. ADR 0005. The zone surcharges and extra days are demo assumptions |
| Product page with price history and offer comparison | Done (API and web) | Offers sorted by landed price; 30-day daily price history; "Lowest in 30 days" only after a real drop |
| `make seed` | Done | Idempotent: re-running updates rows and never duplicates price history |

**Demo 1 gate (17 Jan):** the buy path to checkout works by hand: search "juta" or "जुत्ता" → product page → add to cart → checkout (guest or `buyer@example.com`) → priced review with delivery dates. Tests pass (213 API, 55 web) and API coverage is 98% against the 80% floor (AGENTS.md section 11). Remaining for the gate: the walk-through with the supervisor. Placing the order (payment, escrow, OTP) is Phase 3.

## Phase 3: Orders, escrow and panels (18 Jan to 28 Feb 2027)

Started early, 2026-12-07. Built in slices, each with tests and docs.

| Slice | Status | Notes |
| --- | --- | --- |
| 1. Orders, escrow and payments core | Done (API and web) | `POST /checkout` places one order per seller (COD, or prepaid through the mock adapter when `ESEWA_MODE`/`KHALTI_MODE=mock`); stock reserved at placement; orders list, detail with timeline, and cancel for buyers and guests; state machine checked against `state-machines.md`; append-only ledger and audit tables. ADR 0006 |
| 2. Rider app and delivery OTP | Done (API and web) | Seller ships (rider assigned automatically); rider screens for arrival, the 6-digit code (5 tries, 3 re-issues, 10 minutes, then dispute), cash tick for COD and failed-delivery reasons; `make otp` shows development codes. ADR 0008 |
| 3. eSewa and Khalti sandbox adapters, mock pay page | Done (API and web) | eSewa ePay v2 against UAT (signed form, status check; signature, form, cancel and status check verified live 2026-12-08); Khalti KPG-2 against dev.khalti.com (needs your own test key in `KHALTI_SECRET_KEY`, so not yet run live); payment return page and mock pay page; payment timeout sweep (T6 after 30 minutes, `make expire-payments`); refunds on cancel and for late payments (Khalti API, eSewa recorded as manual). ADR 0009 |
| 4. Seller panel | Done (API and web) | `/seller` panel with Overview, Orders, Products and Payouts tabs; listings with search, low-stock and hidden views, edited in place (price history on every price change, price not above MRP); new products; CSV export and import by SKU (dry run first, then all rows or none); dashboard from orders and escrow; payouts read from the ledger (no bank transfers in the demo); only verified sellers change listings. ADR 0010 |
| 5. Admin panel | Done (API and web) | Seller verification, flagged orders, disputes, audit log (ADR 0011) |
| 6. Reviews, coupons, notifications | Done (API and web) | Reviews (verified purchase, helpful votes; photos need a storage decision), ADR 0014. Coupons paid by Cartmandu through a promotion ledger account, ADR 0015. Order notifications: in-app bell and list, email/SMS stub to the log (`make notifications`), ADR 0016 |
| Extra: sign-in popup, mobile number + SMS code, keep me signed in, password reset | Done (API and web) | Design in docs/design/login; codes and links in the dev log. ADR 0013 |
| Extra: sign in with Google | Done (API and web) | Shoppers and sellers; riders and admins keep passwords. Needs `GOOGLE_CLIENT_ID`. ADR 0012 |
| 7. End-to-end buy flow in CI | Done | `tests/e2e/buy-flow.spec.ts`: a guest searches "juta", checks out with cash on delivery, the seller ships, a rider confirms with the code from the API log, escrow releases. Three browsers, phone viewport, fresh migrated and seeded database (`scripts/e2e.sh`, `make e2e`, CI job `e2e`). Runs in about 5 seconds; passed 5 times in a row locally |

Tests after slice 2: 503 API (coverage 98%; delivery service 96%, escrow 100%) and 73 web.

Tests after slice 3: 592 API (coverage 97%; payments 96%, escrow 100%) and 93 web.

Tests after slice 4: 651 API (coverage 97%; escrow 99%, payments 96%, orders 100%, sellers 97%) and 103 web.

Tests after slice 5: 677 API (coverage 97%; escrow 99%, payments 96%, orders 100%, admin 98%) and 110 web.

## Phase 4: Machine learning (1 Mar to 4 Apr 2027)

All results are on synthetic or public data: they show the method works, not real-world accuracy.
The recommender knows all 759 products since version 1.1.0 (2026-12-31). The review and forecast results were made with the 695 products before; the 64 added on 2026-12-31 are not in them.

| Model | Status | Notes |
| --- | --- | --- |
| COD risk scorer (R24) | Done (synthetic data) | Random forest against logistic regression on 30,000 synthetic COD orders (rules in `docs/ml/synthetic-cod-orders.md`), split by time. Test: ROC-AUC 0.855 against 0.843, PR-AUC 0.627 against 0.578; at the cut-offs both ask about 16% of COD buyers for a deposit, about 64% of whom fail. Over five more generated datasets the forest's PR-AUC is better every time (0.625 ± 0.021 against 0.559 ± 0.037); cut-off metrics are close. Thresholds learned on validation; reasons from feature contributions. `POST /v1/cod-risk`; the API uses it at quote and order time with a 500 ms medium fallback (R27), keeps score, reasons and model version on the order, shows reasons to the buyer when a deposit is asked and to admins on flagged orders. Model card `docs/ml/cod-risk.md`, ADR 0017, `make train` |
| Hybrid recommender (R23) | Done (synthetic data) | Item-based collaborative filtering mixed with TF-IDF (`alpha` 0.8, tuned on validation) over the real 759-product catalogue (version 1.1.0) and 4,000 synthetic shoppers (rules in `docs/ml/synthetic-shoppers.md`), split by time. Test @10: precision 0.078, recall 0.361, NDCG 0.248, against 0.072 / 0.344 / 0.234 for popularity in the shopper's subcategories and 0.010 / 0.033 / 0.023 for plain popularity; better than the subcategory baseline on all five extra datasets. Hardly better than behaviour alone on ranking, but can suggest new products; star RMSE no better than the bias baseline (0.763). `POST /v1/recommend`; the API serves product-page and home-page lists with a 300 ms popularity fallback (R27); reasons ("Often chosen with X", "Similar to X") in English and Nepali. Model card `docs/ml/recommender.md`, ADR 0018 |
| Fake-review detector (R25) | Done (synthetic data) | TF-IDF words plus eight reviewer-behaviour features in one logistic regression, against TF-IDF and logistic regression, on 11,124 synthetic reviews of the real catalogue with 80 ring campaigns, half of them careful (rules in `docs/ml/synthetic-reviews.md`; the public corpus could not be used), split by posting time. Test: F1 0.858 against 0.800, PR-AUC 0.950 against 0.844; careful promotion recall 0.48 against 0.31. Better on precision, recall, F1 and PR-AUC in all five extra datasets (F1 0.915 ± 0.038 against 0.843 ± 0.090). `POST /v1/review-fraud` with up to three flags. Reviews are published at once and checked in the background every 30 s (R27: published and unchecked while the service is down); flagged reviews are held for an admin, who publishes or removes them (audited). Model card `docs/ml/review-fraud.md`, ADR 0019, `make train`, `make check-reviews` |
| Demand forecaster (R26) | Done (synthetic data, checked on real sales) | Damped Holt-Winters with a weekly season against seasonal naive, 14 days ahead, on 730 days of synthetic sales of the real catalogue (rules in `docs/ml/synthetic-sales.md`) and on the 300 best-selling products of UCI Online Retail II, split by calendar day. Synthetic test MAE 1.490 against 1.917; real retail 29.8 against 36.2. A direct multi-day random forest has the lowest MAE (1.421; 25.4) but forecasts 16% (37%) too low, so it is not served; corrected for bias it is worse than Holt-Winters on synthetic data and level on real. All beat the baseline in five of five extra datasets. Restock rule: reorder point = lead-time forecast + 1.65 σ √lead; order up to the 14-day forecast plus safety stock. Daily batch in the API (`make forecast`); R27: last forecast kept, no alert after 36 hours or without one. Seller Restock page, tab badge and overview link. Model card `docs/ml/forecast.md`, ADR 0020, `make forecast-data`, `make train` |
| Synthetic data pipeline | Done | `make synthetic` (`training/generate_synthetic.py`) writes all four synthetic datasets to `data/synthetic/` as CSV (30,000 COD orders, 66,369 shopper events, 11,124 reviews, 507,350 product-days), seed 42; each model's `data.py` calls the same generators, so the files are exactly what it trains on. Rules in `docs/ml/synthetic-*.md` |
| Admin model metrics | Done | `GET /admin/models` reads the ML service's model list (1 s; says so when it is down); the admin Models page shows each model's test metrics beside its baseline's, with the synthetic-data label |

Tests after the demand forecaster: 900 API (forecasts module 100%, overall 97%), 106 ML, 176 web, e2e buy flow.

## Phase 5: Testing and hardening (weeks 11 to 12)

| Deliverable | Status | Notes |
| --- | --- | --- |
| Security review against section 10; dependency audit | Done 2026-12-09 | Attacked a throwaway copy of the stack: SQL injection (744 requests, 19 payload types), role checks on all 76 routes as every role, IDOR, races on stock and coupons, sessions, payments, uploads. Those held. Twelve problems found and fixed (ADR 0021): every port now on 127.0.0.1 and random secrets from `make env` (the database had been open to the LAN with the default password, and the default JWT secret let anyone sign sessions); a guard that refuses NUL bytes (400) and bodies over 2 MB (413); sessions that end at sign-out; rate limits per user on signed-in routes and per account on sign-in; weak passwords refused; security headers, content security policy for the built web app, HSTS and no docs in production; request ids in logs. Registration still reveals a taken email (accepted, ADR 0003 and 0021). `npm audit` 0 vulnerabilities after upgrading react-router-dom 7, zod 4, i18next 27 and vitest 5; `pip-audit` clean for the API and ML service |
| Coverage floors; flaky tests fixed | In progress | API 97% (escrow 99%, payments 94%, orders 100%). Fixed a timing race in the background review-check test, and two web tests that checked the page before React Router 7 finished navigating |
| Performance check | Done 2026-12-10 | `make load-test`: every key endpoint (home, product list and search, product page, suggestions, cart, quote, place order) has p95 under 500 ms on one API worker; worst is product search at 319 ms with 20 requests at a time. Method, table and limits in `docs/performance.md` |
| Usability walkthrough | Waiting for the owner | Tasks for buyers, sellers, admins and riders and a results table in `docs/usability.md`; the owner runs it with people who have not used Cartmandu |
| Cold start | Done 2026-12-10 | Fresh clone of local main: `make env`, `uv sync` (API, ML), `npm ci`, then 993 API (1 skipped: the ABO photos are not committed), 107 ML, 194 web tests, the production web build and `make e2e` (which migrates and seeds a new database) all pass. `make up` was run on the working copy (rebuilt with Pillow) rather than the clone, because the running demo stack holds the same ports |
| Nepal marketplace roadmap (`docs/superpowers/plans/2026-12-11-nepal-marketplace-roadmap.md`) | N1 to N14 and N16 done on local main, waiting for the owner's test | N1 Nepali calendar dates, N2 buy again, N3 searches with no results and admin synonyms, N4 gift orders, N5 Fonepay QR and ConnectIPS (mock, ADR 0033), N6 rider cash reconciliation, N7 order updates by SMS, N8 deals backed by price history, N9 festival sales (ADR 0034), N10 category pages and admin categories, N11 choose cart items and save for later, N12 seller PAN/VAT documents, N13 pickup points (ADR 0035), N14 chat with the seller (ADR 0036), N16 seller self-serve ads and analytics (ADR 0037). Traceability R45 to R59 |
| Bug triage | Ongoing | Problems found while building the roadmap features are fixed on their branches |
| Real-world features (roadmap `docs/superpowers/plans/2026-12-09-real-world-features-roadmap.md`) | Done on local main, waiting for the owner's test | M1 returns and problem reports (ADR 0022), M2 photo uploads (ADR 0023), M3 ratings and brand filters, M4 account settings (ADR 0024), M5 shop pages, seller replies and policy pages (ADR 0025), M6 wishlist and alerts (ADR 0026), M7 product Q&A (ADR 0027), M8 receipts and packing slips (ADR 0028), M9 page titles, share links and sitemap (ADR 0029), M10a admin users and two-step sign-in (ADR 0030), M13 production readiness (ADR 0031), redesign to the owner's reference with labelled home-page ads (ADR 0032). Traceability R31 to R44. Not pushed until the owner has tested them. M10b/c, M11 and M12 are future work |

Tests after the security fixes: 951 API (coverage 97%), 107 ML, 177 web, e2e buy flow.
Tests after M3: 994 API (coverage 97%), 107 ML, 194 web, e2e buy flow.
Tests after the redesign: 1083 API, 233 web, e2e buy flow and accessibility checks (ML suite unchanged since M3).

## Phase 6: Report and demo (weeks 13 to 14)

| Deliverable | Status | Notes |
| --- | --- | --- |
| `docs/deployment.md` | Done 2026-12-10 | Development and production-style stacks, jobs, logs, backups, the restore drill, release checks |
| `docs/user-guide.md` | Done 2026-12-10 | Walkthroughs for buyer, seller, rider and admin with the demo accounts |
| Production-style stack | Done 2026-12-10 | `make prod-up`: nginx build, worker, nightly backups, Mailpit, JSON logs (ADR 0031). Checked live: headers and CSP, secure-cookie sign-in through nginx, seeded catalogue, reset email in Mailpit |
| [Report](report/implementation.md), [demo script](report/demo.md), [slides](report/presentation.html) | Drafts ready | Participant results and academic review pending |
| `v1.0.0` tag | Pending | Owner release decision |

## Open decisions for the owner

1. ~~Final project name~~ Decided 2026-12-06: **Cartmandu** (UI, docs and API titles renamed).
2. ~~Approve the three ERD index additions~~ Approved 2026-12-07.
3. The `product catalog/` folder holds files from a different project; the owner asked to leave it untouched. It stays out of git.
4. ~~Unsplash key~~ Added to `.env` 2026-12-06.
5. ~~COD deposit rule~~ Decided 2026-12-07 (ADR 0007): the larger of the delivery fee and 10% of the order, rounded up to Rs 10, at least Rs 100. Applies only to high-risk orders, so it takes effect with the Phase 4 risk model.
6. ~~Approve the ERD changes in ADR 0006~~ Approved 2026-12-07.
7. Optional: add Hypothesis as a test dependency to replace the seeded random walks with property tests.
