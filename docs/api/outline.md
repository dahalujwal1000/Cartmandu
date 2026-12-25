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
| GET | `/products/{slug}` (variants, offers by landed price, 30-day price history, `lowest_in_30_days`; today's price and the badge count only sellers with stock) | public | 2 (done) |
| GET | `/search/suggest?q=` (rate limited, ADR 0004) | public | 2 (done) |
| GET | `/locations` (7 provinces, 77 districts) | public | 2 (done) |
| GET | `/delivery/estimate?district=&offer_id=` (repeat `offer_id`, up to 20; ADR 0005) | public | 2 (done) |
| GET | `/deals` with optional category, cursor, limit and sort (`discount`, `price_asc`, `price_desc`) before pagination | public | N8 |
| GET | `/sales/current` (running and upcoming, each with `available_offers`), `/sales/{slug}` (ended sales return no offers) | public | N9 |
| GET / POST | `/admin/sales` (list with enrolled seller and offer counts, create with optional theme defaulting to classic) | admin | N9 |
| PATCH | `/admin/sales/{event_id}` (name and schedule of upcoming events only, stable slug, audited) | admin | N9 |
| PATCH | `/admin/sales/{event_id}/theme` (theme and, optionally, the names of a running or upcoming sale, audited; same slug, no schedule or price changes) | admin | N9 |
| POST | `/admin/sales/{event_id}/end` (cancel upcoming or end running, audited) | admin | N9 |
| GET | `/festival/look` (`calendar`, a festival, or `classic` for none) | public | N9 (ADR 0038) |
| GET | `/festival/picks?theme=&by=&district=&limit=` (things to buy for a festival; with `by`, only what can arrive that day, each with its last day to order) | public | N9 (ADR 0038) |
| GET | `/festival/gifts?theme=&by=&district=&who=&max_price=&offset=&limit=` (a page of gifts by person and budget, each with its last day to order and the day it should arrive; also the total, and which people and budgets have gifts) | public | N9 (ADR 0048) |
| PUT | `/admin/festival/look` (what the shop wears, audited) | admin | N9 (ADR 0038) |
| **Cart and checkout** | | | |
| GET / POST / PATCH / DELETE | `/cart`, `/cart/items`, `/cart/items/{id}` (rate limited; guest cart cookie, ADR 0005; `buy_now` on `POST` sets the line to that quantity and leaves only it ticked) | buyer or guest | 2 (done) |
| GET / POST / PUT / DELETE | `/addresses`, `/addresses/{id}` (landmark format, quality flags) | buyer | 2 (done) |
| POST | `/checkout/quote` (shipments per seller, delivery dates, totals, payment options; nothing charged) | buyer or guest | 2 (done) |
| POST | `/coupons/validate` | buyer or guest | 3 |
| POST | `/checkout` **(idem)** (`expected_total_paisa`; `deposit_method` when a high-risk COD deposit applies; reserves stock, creates one order per seller, returns a payment redirect for eSewa/Khalti or the deposit; ADR 0006, 0007) | buyer or guest | 3 (done) |
| **Orders and payments** | | | |
| GET | `/orders` (cursor pages, optional `q`, `status`, `active_first`), `/orders/{id}` (timeline, `can_cancel`, nullable `delivery_code_expires_at`, `delivery_code_on_page`) | buyer (own) or guest (this browser) | 3 (done) |
| POST | `/orders/{id}/delivery-code` (the code for the rider at the door, only with `OTP_SENDER=order_page`; safe to repeat; 409 `delivery_code_not_ready`; ADR 0039) | buyer or guest (own) | 3 (done) |
| POST | `/orders/{id}/cancel` **(idem)** (cancels, or refunds from escrow if money is held) | buyer or guest (own) | 3 (done) |
| POST | `/orders/{id}/pay` (back to the open payment of an unpaid order; safe to repeat, one payment per checkout; 409 `payment_not_open`; ADR 0009) | buyer or guest (own) | 3 (done) |
| POST | `/payments/{payment_id}/confirm` (verifies with the gateway server-side, then T4 or T6 for each order; after a failed payment `unpaid_items` says how much of each item is back in the cart) | buyer or guest (own checkout) | 3 (done, mock adapter) |
| POST | `/payments/callback/esewa`, `/payments/callback/khalti` | gateway (verified) | 3 |
| POST | `/orders/{id}/return`, `/orders/{id}/dispute` | buyer | 3 |
| **Reviews** | | | |
| GET | `/products/{id}/reviews` | public | 3 |
| POST | `/order-items/{id}/review` | buyer (verified purchase) | 3 |
| POST | `/reviews/{id}/vote` | buyer | 3 |
| **Seller** | | | |
| GET | `/seller/products?q=&view=all\|low_stock\|hidden&offset=` (25 a page, with counts per view) | seller (own) | 3 (done, ADR 0010) |
| POST | `/seller/products` (new product and offer; verified sellers only) | seller | 3 (done) |
| PATCH | `/seller/offers/{id}` (price, stock, delivery, COD, visibility; price history; price not above MRP; verified sellers only) | seller (own) | 3 (done) |
| POST | `/seller/products/import?dry_run=` (raw `text/csv` body, 1 MB, 1,000 rows; dry run by default, applies all rows or none) | seller | 3 (done) |
| GET | `/seller/products/export` (CSV in the import's format) | seller (own) | 3 (done) |
| GET | `/seller/orders?view=to_ship\|failed_delivery\|on_the_way\|awaiting_payment&q=&offset=` (25 a page; no view: all, newest first; work to do: longest waiting first; `q` is an order number or product) | seller (own) | 3 (done, ADR 0008) |
| GET | `/seller/returns?offset=` (to decide), `/seller/disputes?offset=` (Cartmandu is deciding); longest waiting first, 25 a page with `total` and `next_offset` | seller (own) | 3 (done, ADR 0022) |
| GET | `/seller/dashboard` (orders to act on, returns to decide, unanswered questions, 30-day sales, best sellers, low stock) | seller (own) | 3 (done) |
| GET | `/seller/analytics?days=7\|30` (per product: views, add-to-carts, orders, item sales, conversion, returns; the totals; and the first four for every day) | seller (own) | 3 (done, ADR 0037) |
| GET | `/seller/payouts?offset=` (released, taken back, commission, held; history from the ledger) | seller (own) | 3 (done) |
| POST | `/seller/orders/{id}/ship` **(idem)** (rider assigned automatically; also re-ships after a failed attempt) | seller (own) | 3 (done) |
| GET | `/seller/forecast?product_id=` | seller (own) | 4 |
| **Rider** | | | |
| GET | `/rider/tasks`, `/rider/tasks/{id}` (address, items, cash to collect; no prices) | rider (assigned) | 3 (done) |
| POST | `/rider/tasks/{id}/arrived` (issues OTP), `/rider/tasks/{id}/resend-otp` | rider | 3 (done) |
| POST | `/rider/tasks/{id}/verify-otp` (rate limited; safe to retry: a delivered task is returned as it is) | rider | 3 (done) |
| POST | `/rider/tasks/{id}/failed` (reason code and note) | rider | 3 (done) |
| **Admin** | | | |
| GET | `/admin/overview` (counts of what waits) | admin | 3 (done, ADR 0011) |
| GET / POST | `/admin/sellers`, `/admin/sellers/{id}/verification` | admin | 3 (done) |
| GET | `/admin/orders?q=&offset=` (every order, newest first; `q` is an order number, shop, product or delivery phone; read only) | admin | 3 (done) |
| GET / POST | `/admin/disputes`, `/admin/disputes/{id}/resolve` **(idem)** | admin | 3 (done) |
| GET / POST | `/admin/flagged-orders`, `/admin/flagged-orders/{id}/close` **(idem)** | admin | 3 (done) |
| GET | `/admin/flagged-reviews` | admin | 4 |
| GET | `/admin/audit-log` | admin | 3 (done) |
| GET | `/admin/models` (metrics from ML reports) | admin | 4 |
| **Recommendations** | | | |
| GET | `/recommendations?context=home|product&product_id=` | public / buyer | 4 |
