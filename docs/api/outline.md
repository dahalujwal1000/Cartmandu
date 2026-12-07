# API outline

Status: **Phase 1 outline.** The generated `openapi.json` in this folder is the binding contract;
this file is the plan it grows into. Base path `/api/v1`. Lists use `?limit=&cursor=` and return
`{items, next_cursor}`. Errors are RFC 7807 with a `code`. Endpoints marked **(idem)** require an
`Idempotency-Key` header.

| Method | Path | Role | Phase |
| --- | --- | --- | --- |
| GET | `/health`, `/health/ready` | public | 1 (done) |
| **Auth** | | | |
| POST | `/auth/register` | public | 2 (done) |
| POST | `/auth/login`, `/auth/logout`, `/auth/refresh` | public | 2 (done) |
| GET | `/auth/me` | any signed-in | 2 (done) |
| **Catalogue and search** | | | |
| GET | `/categories` | public | 2 (done) |
| GET | `/products?q=&category=&sort=&min_price=&max_price=&limit=&cursor=` (`sort=relevance` default with `q`; response has `match`) | public | 2 (done) |
| GET | `/products/{slug}` (variants, offers by landed price, 30-day price history, `lowest_in_30_days`) | public | 2 (done) |
| GET | `/search/suggest?q=` (rate limited, ADR 0004) | public | 2 (done) |
| GET | `/locations` (7 provinces, 77 districts) | public | 2 (done) |
| GET | `/delivery/estimate?district=&offer_id=` (repeat `offer_id`, up to 20; ADR 0005) | public | 2 (done) |
| **Cart and checkout** | | | |
| GET / POST / PATCH / DELETE | `/cart`, `/cart/items`, `/cart/items/{id}` (rate limited; guest cart cookie, ADR 0005) | buyer or guest | 2 (done) |
| GET / POST / PUT / DELETE | `/addresses`, `/addresses/{id}` (landmark format, quality flags) | buyer | 2 (done) |
| POST | `/checkout/quote` (shipments per seller, delivery dates, totals, payment options; nothing charged) | buyer or guest | 2 (done) |
| POST | `/coupons/validate` | buyer or guest | 3 |
| POST | `/checkout` **(idem)** (`expected_total_paisa`; `deposit_method` when a high-risk COD deposit applies; reserves stock, creates one order per seller, returns a payment redirect for eSewa/Khalti or the deposit; ADR 0006, 0007) | buyer or guest | 3 (done) |
| **Orders and payments** | | | |
| GET | `/orders` (cursor pages), `/orders/{id}` (timeline, `can_cancel`) | buyer (own) or guest (this browser) | 3 (done) |
| POST | `/orders/{id}/cancel` **(idem)** (cancels, or refunds from escrow if money is held) | buyer or guest (own) | 3 (done) |
| POST | `/payments/{payment_id}/confirm` (verifies with the gateway server-side, then T4 or T6 for each order) | buyer or guest (own checkout) | 3 (done, mock adapter) |
| POST | `/payments/callback/esewa`, `/payments/callback/khalti` | gateway (verified) | 3 |
| POST | `/orders/{id}/return`, `/orders/{id}/dispute` | buyer | 3 |
| **Reviews** | | | |
| GET | `/products/{id}/reviews` | public | 3 |
| POST | `/order-items/{id}/review` | buyer (verified purchase) | 3 |
| POST | `/reviews/{id}/vote` | buyer | 3 |
| **Seller** | | | |
| GET / POST / PATCH | `/seller/products`, `/seller/offers/{id}` | seller (own) | 3 |
| POST | `/seller/products/import` (CSV) | seller | 3 |
| GET | `/seller/orders` | seller (own) | 3 (done, ADR 0008) |
| GET | `/seller/dashboard`, `/seller/payouts` | seller (own) | 3 |
| POST | `/seller/orders/{id}/ship` **(idem)** (rider assigned automatically; also re-ships after a failed attempt) | seller (own) | 3 (done) |
| GET | `/seller/forecast?product_id=` | seller (own) | 4 |
| **Rider** | | | |
| GET | `/rider/tasks`, `/rider/tasks/{id}` (address, items, cash to collect; no prices) | rider (assigned) | 3 (done) |
| POST | `/rider/tasks/{id}/arrived` (issues OTP), `/rider/tasks/{id}/resend-otp` | rider | 3 (done) |
| POST | `/rider/tasks/{id}/verify-otp` (rate limited; safe to retry: a delivered task is returned as it is) | rider | 3 (done) |
| POST | `/rider/tasks/{id}/failed` (reason code and note) | rider | 3 (done) |
| **Admin** | | | |
| GET / POST | `/admin/sellers`, `/admin/sellers/{id}/verify` | admin | 3 |
| GET / POST | `/admin/disputes`, `/admin/disputes/{id}/resolve` **(idem)** | admin | 3 |
| GET | `/admin/flagged-orders`, `/admin/flagged-reviews` | admin | 3 to 4 |
| GET | `/admin/audit-log` | admin | 3 |
| GET | `/admin/models` (metrics from ML reports) | admin | 4 |
| **Recommendations** | | | |
| GET | `/recommendations?context=home|product&product_id=` | public / buyer | 4 |
