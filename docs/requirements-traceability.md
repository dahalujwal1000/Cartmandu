# Requirements traceability

Maps every Core requirement (AGENTS.md section 4) to the backend module that owns it, the frontend
feature that shows it, and the test that proves it. This closes the fourth check of the Phase 1
design review (AGENTS.md 12.4). Update the **Status** column as modules land.

Status key: **Done** (code and tests merged), **Planned** (module and test location decided, not built).

| # | Core requirement | Phase | API module | Web feature | Test (location) | Status |
| --- | --- | --- | --- | --- | --- | --- |
| R1 | Register, log in, log out, secure cookie sessions, CSRF | 2 | `auth`, `users` | `features/auth` | `apps/api/tests/integration/test_auth.py`, `tests/unit/test_security.py`, `src/tests/auth.test.tsx` | Done |
| R2 | Four roles, default-deny role check on every endpoint | 2 | `auth/dependencies.py` | `RequireRole` | `apps/api/tests/integration/test_rbac.py` | Done |
| R3 | Rate limiting on login (later OTP, search, checkout) | 2 | `core/rate_limit.py` | n/a | `tests/unit/test_rate_limit.py` | Done (login, search suggest, cart, checkout, orders, OTP verify) |
| R4 | Problem-details errors, request ids, security headers | 1 | `core/errors.py`, `core/middleware.py` | n/a | `tests/unit/test_errors.py`, `tests/unit/test_health.py` | Done |
| R5 | Categories, products, variants, stock, seller offers | 2 | `catalog` | `features/product`, `features/storefront` | `tests/integration/test_catalog.py`, `src/tests/catalog.test.tsx` | Done |
| R6 | 30-day price history, "Lowest in 30 days" badge | 2 | `catalog` (price_history) | `features/catalog` (`PriceHistoryChart`) | `tests/unit/test_price_history.py`, `tests/integration/test_catalog.py`, `src/tests/catalog.test.tsx` | Done |
| R7 | Offer comparison by total landed price | 2 | `catalog` | `features/product` | `tests/integration/test_catalog.py` (`TestProductPage`), `src/tests/catalog.test.tsx` | Done |
| R8 | Search with autosuggest, filters, sorting | 2 | `search`, `catalog` | `features/search` (`SearchBox`), `features/catalog` | `tests/integration/test_search.py`, `src/tests/search.test.tsx` | Done |
| R9 | Devanagari and Romanized matching (`juta` = `जुत्ता`) | 2 | `search` (transliteration table) | `features/search` | `tests/unit/test_search_terms.py` (fixed word list), `tests/integration/test_search.py` | Done |
| R10 | Persistent cart, guest checkout | 2 | `cart`, `checkout` | `features/cart`, `features/checkout`, `features/orders` | `tests/integration/test_cart.py`, `tests/integration/test_checkout.py`, `tests/integration/test_orders.py`, `src/tests/cart.test.tsx`, `src/tests/checkout.test.tsx`, `src/tests/orders.test.tsx` | Done (guests place orders and see them on the same browser, ADR 0006) |
| R11 | Saved addresses, landmark form, address quality check | 2 | `checkout` (addresses) | `features/checkout` (`AddressForm`, `AddressBook`) | `tests/unit/test_address_rules.py`, `tests/integration/test_checkout.py` | Done |
| R12 | Delivery estimate by area | 2 | `checkout` (`locations.py`) | `features/checkout`, product page | `tests/unit/test_delivery_zones.py`, `tests/integration/test_checkout.py` | Done (zone rule is a demo assumption, ADR 0005) |
| R13 | Seeded catalogue (`make seed`), 695 products | 2 | `catalog` service, `scripts/import_catalogue.py`, `scripts/build_abo_catalogue.py` | n/a | `tests/integration/test_catalog.py::test_import_is_safe_to_rerun`, `::test_import_stores_and_updates_product_details`, `tests/unit/test_catalogue_files.py` | Done |
| R14 | COD, eSewa sandbox, Khalti sandbox behind `PaymentGateway` | 3 | `payments` | `features/checkout`, `features/payments` | `tests/integration/test_orders.py` (`TestPrepaid`, `TestPaymentEdgeCases`), `tests/integration/test_payments.py`, `tests/unit/test_payment_gateways.py`, `apps/web/src/tests/payments.test.tsx` | Done: COD, mock, eSewa UAT and Khalti sandbox adapters, timeout sweep and gateway refunds (ADR 0009); Khalti not yet run live (needs a test key) |
| R15 | Escrow ledger, order state machine, illegal transitions = 409 | 3 | `escrow`, `orders` | `features/orders` | `tests/unit/test_state_machine.py` (code = document), `tests/unit/test_ledger_math.py`, `tests/integration/test_escrow.py` (every transition, append-only triggers, 12 seeded random walks checking the invariant; Hypothesis not installed, ADR 0006) | Done (API; buyer views and cancel in web) |
| R16 | OTP-verified delivery, failed-delivery reasons | 3 | `delivery`, `escrow`, `sellers` (ship) | `features/rider`, `features/seller` | `tests/integration/test_delivery.py` (assignment, code limits, expiry, re-issue, failures, isolation), `src/tests/rider.test.tsx` | Done (ADR 0008) |
| R17 | Refunds, returns, disputes | 3 | `disputes`, `escrow`, `payments` | `features/orders`, `features/admin` | `tests/integration/test_payments.py` (refunds), `tests/integration/test_disputes.py` | In progress: refunds for cancelled and late-paid orders done (ADR 0009); returns and disputes Planned |
| R18 | Verified-purchase reviews | 3 | `reviews` | `features/reviews` | `tests/integration/test_reviews.py`, `src/tests/reviews.test.tsx` | Done (no photos yet, ADR 0014) |
| R19 | Coupons | 3 | `checkout` (coupons), `escrow` (promotion account) | `features/checkout`, `features/admin` | `tests/integration/test_coupons.py`, `tests/unit/test_coupon_math.py`, `src/tests/coupons.test.tsx` | Done (ADR 0015) |
| R20 | Seller panel: products, stock, CSV upload, orders, sales, payouts | 3 | `sellers` (with `catalog` and `escrow` read services) | `features/seller` | `tests/integration/test_sellers.py`, `tests/unit/test_csv_import.py`, `src/tests/seller.test.tsx` | Done (ADR 0010) |
| R21 | Admin: seller verification, flagged orders, audit log | 3 | `admin` | `features/admin` | `tests/integration/test_admin.py`, `src/tests/admin.test.tsx` | Done (ADR 0011) |
| R22 | Notifications (console / email stub) | 3 | `notifications` | `features/notifications` | `tests/integration/test_notifications.py`, `src/tests/notifications.test.tsx` | Done (ADR 0016) |
| R23 | Hybrid recommender vs popularity baseline | 4 | ML `recommender` (`training/recommender/`, `POST /v1/recommend`), API `recommendations` module | `features/recommendations` (product page, home page) | `services/ml/tests/test_recommender.py`, `test_service.py`, `apps/api/tests/integration/test_recommendations.py`, `apps/web/src/tests/recommendations.test.tsx`, report `services/ml/reports/recommender/`, model card `docs/ml/recommender.md`, ADR 0018 | Done (synthetic data) |
| R24 | COD risk scorer vs logistic regression, with reasons | 4 | ML `cod_risk` (`training/cod_risk/`, `POST /v1/cod-risk`), API `checkout/risk.py` | `features/checkout` (deposit reasons), `features/admin` (flagged orders) | `services/ml/tests/` (64 with the recommender), `apps/api/tests/integration/test_cod_risk.py`, report `services/ml/reports/cod_risk/`, model card `docs/ml/cod-risk.md`, ADR 0017 | Done (synthetic data) |
| R25 | Fake-review detector, F1 on held-out set | 4 | ML `review_fraud` | `features/admin` | `services/ml/tests/test_review_fraud.py` | Planned |
| R26 | Demand forecaster vs seasonal naive, restock alerts | 4 | ML `forecast` | `features/seller` | `services/ml/tests/test_forecast.py` | Planned |
| R27 | ML fallbacks when the ML service is down | 4 | `app/core/ml.py`, `checkout/risk.py`, `recommendations/service.py` | n/a | `tests/unit/test_cod_risk_client.py` (COD risk: timeout, errors, odd answers); `tests/integration/test_recommendations.py` (recommend: 300 ms, errors, odd answers, popularity fallback); review fraud and forecast still to come | In progress (COD risk and recommend done) |
| R28 | Mobile-first UI, English and Nepali strings | 1 to 6 | n/a | `i18n/` | `src/tests/i18n.test.ts` | Done (scaffold) |
| R29 | Docker Compose one-command start | 1 | n/a | n/a | Manual check: `make up` + health endpoints (2026-12-06, pass) | Done |
| R30 | End-to-end buy flow: search, cart, checkout, OTP, escrow release | 3 | all | all | `tests/e2e/buy-flow.spec.ts` (Playwright, `make e2e`, CI job `e2e`) | Done |

Every Core requirement in AGENTS.md section 4 appears above with a module and a test location.
