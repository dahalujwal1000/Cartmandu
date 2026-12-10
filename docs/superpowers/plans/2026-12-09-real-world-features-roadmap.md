# Real-World Features Roadmap

> **For agentic workers:** this is the master plan. Each milestone below gets its own task-level
> plan in `docs/superpowers/plans/` when it starts (M1's is written:
> `2026-12-09-m1-returns-and-problems.md`). Implement from those, not from this file. Use
> superpowers:subagent-driven-development or superpowers:executing-plans.

**Goal:** Close the gaps between Cartmandu and real marketplaces (Daraz, Amazon, Flipkart) found in
the comparison of 2026-12-09, in an order that finishes the Core scope first and respects the
Phase 5 feature freeze.

**Architecture:** Every feature is a module under `apps/api/app/modules/<name>/` (models,
repository, service, router, schemas) plus a folder under `apps/web/src/features/<name>/`, the
existing pattern. Order and money changes go through `escrow_service.transition`. New background
work runs in the API's existing job threads until M13 moves jobs to a worker container.

**Tech Stack:** FastAPI, SQLAlchemy 2, Alembic, PostgreSQL 16, React 18, TanStack Query,
react-i18next, Vitest, Playwright. No new dependency unless a decision below approves it.

**Spec:** the comparison in this session (2026-12-09) and AGENTS.md sections 2, 4, 7 and 10.

## Global Constraints

Copied from AGENTS.md; every milestone inherits them.

- "No real money, ever. Payments run against eSewa and Khalti sandbox or mock adapters only."
- "No real personal data." Fixtures and seeds stay synthetic.
- "Money is integer paisa." Never floats for money, including VAT.
- "Only `modules/escrow/service.py` may change escrow or order-payment state."
- "No invented numbers." Copy, docs and the report show only measured or configured values.
- "No secrets in git."
- "Stay in scope": Nice items only until the Phase 5 exit gate; "Feature freeze: no new Nice or
  Stretch work after this gate."
- "Tests ship with code." Coverage floors: 80% API overall; 90% for `escrow`, `orders`, `payments`.
- Ask the owner before any major dependency (section 3 changes need an ADR).
- Every UI string in `apps/web/src/i18n/en.json` and `ne.json`; mobile-first layouts.
- A module imports only another module's `service` (or `schemas`), never its repository or models.
- Section 10 security checklist applies to every new route: role check, object-level check,
  Pydantic validation, rate limit (`limit_per_user` on signed-in routes, ADR 0021), CSRF on writes.
- One ADR per milestone that makes a design decision (next number: 0022).
- Out of scope, never built: real money movement, real courier integration, native mobile apps,
  voice call assistant, group buying, rider route optimisation, fraud ring detection, visual
  search, live rider map.

## Decisions the owner must make first

| # | Decision | Options | Recommendation | Blocks |
| --- | --- | --- | --- | --- |
| D1 | Add features that are on no AGENTS.md list (shop pages, account settings, policy pages, page titles and share links, admin users and 2FA, seller-funded coupons, KYC upload, deals, banners, search report) | Approve as Nice / leave as future work | Approve M4, M5, M9 and M10a (trust and security value, small); the rest are future work unless time remains | M4, M5, M9 to M12 |
| D2 | Where uploaded images live | Docker volume served by the API under `/media` / MinIO (S3-compatible container) | Docker volume: no new service; files outside the web root; one path to move to object storage later | M2, M11, M12 |
| D3 | Image library | Pillow / none | Pillow: needed to check that a file really is an image, strip EXIF (GPS), and re-encode to fixed sizes; without it uploads cannot be made safe | M2 |
| D4 | Invoices | Printable page with print CSS / PDF library (reportlab, WeasyPrint) | Printable page: no dependency, the browser's "Save as PDF" gives the file | M8 |
| D5 | Return policy | Window, change-of-mind returns, return shipping | Keep the configured 7 days from delivery (`return_window_days`), no change-of-mind returns, seller and buyer arrange the return trip outside the app (courier integration is out of scope) | M1 |
| D6 | Background jobs in production | Worker container running the same code with Postgres advisory locks / Redis plus RQ or Celery | Worker container: no new dependency | M13 |
| D7 | Dev email | Mailpit container plus an SMTP adapter on the standard library / keep the log stub | Mailpit: the demo shows real emails without sending any | M13 |
| D8 | Test tooling | `@axe-core/playwright` in `tests/e2e` for accessibility; load test as a plain Python script on `httpx` (already installed) | Both | Phase 5, M13 |

## Order of work

Sizes count task-level plan tasks: **S** up to 3, **M** 4 to 6, **L** 7 or more.

| Milestone | Scope label | Size | Needs | Before the freeze? |
| --- | --- | --- | --- | --- |
| M1 Returns and post-delivery problems | Core gap | M | D5 | Yes, first |
| M2 Image uploads: seller product photos, review photos | Core gap | L | D2, D3 | Yes |
| M3 Ratings in listings, rating and brand filters | Core ("filters and sorting") | S | none | Yes |
| Phase 5 remainder: load test, usability walkthrough, cold start | Phase 5 deliverable | S | D8 | Yes |
| M4 Account settings and privacy | Nice (notification preferences) + D1 | M | D1 | If time |
| M5 Shop pages, seller replies, policy and help pages | D1 | M | D1 | If time |
| M6 Wishlist, price-drop and back-in-stock alerts | Nice | M | none | If time |
| M7 Product questions and answers | Nice | M | none | If time |
| M8 Invoices and packing slips | Nice (PDF invoices) | S | D4 | If time |
| M9 Page titles, share links, sitemap | D1 | S | D1 | If time |
| M10 Admin tools: a) users and 2FA, b) categories, c) COD cash reconciliation | D1 | L | D1 | a) if time; b), c) future work |
| M11 Seller tools: seller-funded coupons, KYC documents | D1 | L | D1, M2 | Future work |
| M12 Merchandising: real deals, category pages, banners, zero-result report | D1 | M | D1, M2 for banners | Future work |
| M13 Production readiness | Phase 6 | L | D6, D7, D8 | Phase 6 (not a feature, so the freeze does not apply) |

Limits and thresholds in the milestones (upload sizes, photo counts, alert percentages, minimum
order counts, retention periods) are proposed defaults, not measurements. Each goes in
`app/core/config.py` and can be changed before its milestone starts.

Correction to the comparison: the seller dashboard already has a daily sales chart
(`features/seller/SalesChart.tsx`), so "sales charts over time" is dropped.

---

## M1 Returns and post-delivery problems (Core gap)

The escrow machine already has T19 (buyer requests a return), T20 (buyer reports a problem after
delivery), T21 (refund once the item is back), T22 (seller rejects, reason required), T23 (seller
contests, goes to dispute), with guards (return window from `completed_at`, `item_received` fact
for T21), ledger postings and notifications. Nothing calls them. M1 adds the routes and pages.

- Buyer, on the order page, within 7 days of delivery: "Return this order" (reason + details) or
  "Report a problem" (goes straight to an admin dispute). One of each per order.
- Seller: a Returns tab: "Item received, refund", "Reject" (reason), "Send to Cartmandu" (reason).
- Admin: a Returns tab for requests the seller has not decided: refund or reject. Disputes from
  T20 and T23 use the existing Disputes tab.
- Refunds: prepaid orders and COD deposits go back through `payments_service.refund_order`; the
  cash part of a COD order (total minus deposit) is shown to the buyer as returned in cash when the
  item is collected.
- ADR 0022. Full task plan: `2026-12-09-m1-returns-and-problems.md`.

## M2 Image uploads (Core gap)

Sellers cannot add photos to new listings, and reviews have no photos (ADR 0014 waits on storage).

- New module `media`: table `media_files` (id, owner_id, purpose `product|review|kyc|banner`,
  `status pending|attached`, widths, created_at). Upload is a raw body (`image/jpeg`,
  `image/png`, `image/webp`), the same no-multipart pattern as the CSV import, so `python-multipart`
  is not needed.
- Checks: declared type must match the decoded image; Pillow opens and re-encodes to WebP at
  widths 320, 640 and 1200 (EXIF and GPS dropped); 5 MB per upload, 8 photos per product, 3 per
  review; per-user rate limit. `RequestGuard` caps bodies at 2 MB (ADR 0021), so it gets a
  per-path allowance for `POST /api/v1/media` only.
- Storage: Docker volume `media-data` mounted at `/data/media`; `GET /media/{id}/{width}.webp`
  served by the API with `Cache-Control: public, max-age=31536000, immutable` and
  `nosniff`. KYC files (M11) never get a public route.
- Seller: photo picker on New listing and on the listing editor (order, remove, set main).
  Reviews: up to 3 photos, held with the review when the fraud check holds it.
- Unattached uploads older than 24 hours are deleted by a job.
- Tests: wrong type, polyglot file (valid image header with HTML after it), oversize, too many
  photos, another user's file, EXIF removed, the 2 MB guard still applies elsewhere.
- ADR 0023 (storage and image rules). Needs D2, D3.

## M3 Ratings in listings, rating and brand filters (Core)

- Products get `rating_count int` and `rating_sum int` (migration), kept in step by
  `reviews_service` through a new `catalog_service.set_rating(session, product_id, count, total)`
  whenever a review is published, edited, held or removed.
- `GET /products` gains `min_rating` (1 to 5), `brand` (repeatable) and sort `rating`; the response
  gains `rating_average` (one decimal) and `rating_count` per product, and `brands`: the top 20
  brands in the current result with counts.
- Web: stars and count on `ProductCard`; filters panel gets "4 stars and up" and brand checkboxes;
  sort "Top rated".
- Backfill in the migration from published reviews. Tests: held reviews do not count; a removed
  review lowers the average; filters combine with `q` and `category`.

## Phase 5 remainder (not features, but they block the gate)

- Load test: `scripts/load_test.py` (httpx, asyncio) against the e2e stack on the key endpoints
  (home, product list, product page, search suggest, cart, quote, place order); record p95 per
  endpoint in `docs/performance.md`. Gate: p95 under 500 ms.
- Usability walkthrough: the owner runs it with test users (buyer, seller, admin tasks); findings
  and fixes go in `docs/usability.md`.
- Cold start: fresh clone, `make up`, `make migrate`, `make seed`, `make test`, `make e2e`;
  record in `docs/phase-status.md`.

## M4 Account settings and privacy (Nice + D1)

- `PATCH /auth/me` (full name, phone); `POST /auth/password/change` (current + new, weak-password
  check, bumps `token_version` so other browsers sign out, re-issues this browser's cookies).
- Notification preferences (Nice): `users.notification_prefs` JSONB, per kind and channel (in-app
  always on; email and SMS on or off); `notifications_service` reads it before sending.
- Delete account: orders, ledger and audit rows must stay (escrow and payouts depend on them), so
  the account is anonymised: name "Deleted user", email and phone null, addresses deleted,
  sessions revoked, password hash removed, Google link removed; reviews stay with the name
  "Deleted user". Sellers with money held or orders in progress, and admins, are refused.
- Data export: `GET /auth/me/export` returns JSON of profile, addresses, orders, reviews and
  notifications. Rate-limited to one per hour per user.
- Web: `/account` gains Profile, Password, Notifications and Privacy sections.
- Tests: wrong current password; other sessions end; deleted user cannot sign in, their orders
  still show to the seller without personal data; export contains only their rows.

## M5 Shop pages, seller replies, policy and help pages (D1)

- `sellers.slug` (unique, migration with backfill from business name). Public `GET /shops/{slug}`:
  business name, verified badge, member since, ships from, rating (from `reviews.seller_id`),
  orders completed, cancellation rate and on-time rate over 90 days (from escrow events, each
  shown only when the seller has at least 10 orders, so small numbers are not shown as rates),
  and their listings. Web `/shops/:slug`, linked from each offer on the product page.
- Seller replies to reviews: `reviews.seller_reply` (≤ 1000 chars), `replied_at`; only the
  review's `seller_id`; one reply, editable; shown under the review.
- Static pages `/help`, `/terms`, `/privacy`, `/returns-policy`, `/contact` in English and Nepali,
  linked from the footer. Every figure in them comes from config (`return_window_days`, delivery
  zones), and each page says Cartmandu is a student project.

## M6 Wishlist and alerts (Nice)

- Module `wishlist`: `wishlist_items` (user_id, product_id, created_at, `price_at_add_paisa`,
  `notified_price_paisa`, `wants_stock_alert`), unique (user_id, product_id), 200 per user.
- Heart button on cards and product page (signed-in; guests are asked to sign in and come back).
- Job (hourly, in the existing job thread): price-drop alert when the lowest landed price falls at
  least 5% below `notified_price_paisa`; back-in-stock alert when a product with no stock gets
  stock. Each alert updates the stored values, so it fires once per drop.
- Price history guard: no alert when the "drop" only reverses a rise in the last 7 days (no fake
  discounts).
- Tests: one alert per drop; stock alert once; deleted product removes items.

## M7 Product questions and answers (Nice)

- Module `questions`: `product_questions` (product_id, asker_id, body ≤ 500, status
  `published|hidden`), `product_answers` (question_id, author_id, author_role `seller|admin`,
  body ≤ 1000). Any signed-in buyer may ask; only sellers with an offer on the product, or admins,
  may answer; answers show the shop name.
- Sellers with an offer are notified of new questions; the asker is notified of answers.
- Admin can hide a question or answer (audited). Rate limit: 5 questions per user per hour.
- Web: Questions section on the product page; seller panel "Questions" tab with unanswered first.

## M8 Invoices and packing slips (Nice, D4)

- `sellers.vat_registered bool` (synthetic, default false; seed marks some sellers registered).
- Buyer: `/orders/:id/invoice`, a print-styled page: seller name, PAN/VAT number, order number
  and date, lines, delivery fee, discount, total. For VAT-registered sellers prices are taken as
  VAT-inclusive and the page shows "includes VAT 13%" = round-half-up(total × 13 / 113) paisa.
  Labelled "Receipt for a demo order", never "tax invoice" (no claim of IRD compliance).
- Seller: `/seller/orders/:id/slip`, a packing slip: order number large, items, address with
  landmark and ward, phone, COD amount to collect.
- Tests: VAT rounding at the paisa boundary; non-registered seller shows no VAT line; another
  buyer gets 404.

## M9 Page titles, share links, sitemap (D1)

- `usePageTitle(key, values)` hook sets `document.title` on every page ("Product name · Cartmandu").
- Social previews need HTML before JavaScript runs. `GET /share/products/{slug}` on the API returns
  a small HTML page with Open Graph and Twitter tags (title, price, first photo) and a link to the
  SPA page; the product page's Share button copies this URL. No server-side rendering of the app.
- `GET /sitemap.xml` (API, active products and categories), `public/robots.txt`.
- Tests: share page escapes product names; inactive product returns 404; sitemap has no hidden
  listings.

## M10 Admin tools (D1)

- a) Users: `GET /admin/users` (search, role filter), `POST /admin/users/{id}/deactivate` and
  `/reactivate` (reason required, audited; deactivation bumps `token_version` and revokes sessions;
  an admin cannot deactivate themselves or the last admin). Admin TOTP 2FA: RFC 6238 on the
  standard library (`hmac`, `hashlib`, `base64`), tested against the RFC's test vectors; enrolment
  shows the secret and an `otpauth://` link (no QR library); login for admins asks for the code;
  10 single-use recovery codes stored as Argon2 hashes; the account limiter also counts wrong codes.
- b) Categories: create, rename (en/ne), hide; a category with products cannot be deleted.
- c) COD cash reconciliation: riders' collected cash shows on an admin page; "mark deposited"
  needs a new ledger account and posting, so it changes ADR 0002 and escrow; future work unless
  the owner asks.

## M11 Seller tools (D1, needs M2)

- Seller-funded coupons: `coupons.seller_id` (null = Cartmandu-funded, ADR 0015). A seller coupon
  applies only to that seller's items; at release the discount comes out of the seller's share
  instead of the promotion account. This changes escrow postings: new ADR, escrow coverage stays
  at least 90%, and the ledger invariant tests extended.
- KYC documents: PAN certificate image on seller registration (M2 `purpose=kyc`, private), viewable
  only by admins on the verification screen; deleted 30 days after a decision.

## M12 Merchandising (D1)

- Real deals: `/deals` lists offers whose current price is at least 10% below their 30-day median
  in price history, the drop shown with the median. No strike-through prices from MRP alone.
- Category landing pages `/c/:slug`: subcategories, top rated (M3), new arrivals.
- Banners (needs M2): admin-managed, image + en/ne text + internal link only (paths starting with
  `/`), start and end dates.
- Zero-result search report: `search_misses` (normalised query, count, last seen; queries with
  7 or more digits are dropped as possible phone numbers); admin page with the top misses.

## M13 Production readiness (Phase 6)

- Worker: `python -m app.jobs.worker` runs the payment sweep, review check, forecasts and the
  wishlist job; each job takes a Postgres advisory lock so only one copy runs; the API stops
  starting job threads when `RUN_JOBS=false`. Compose gets a `worker` service.
- Email: SMTP adapter (`smtplib`) behind the existing notification sender; Mailpit service in
  compose for development, web UI on 127.0.0.1:8025.
- Web production build served by nginx: the CSP from `vite.config.ts` moves to nginx; nginx
  proxies `/api` with `X-Forwarded-For`, and the API runs with `FORWARDED_ALLOW_IPS` set to
  nginx's address (ADR 0021).
- Images: `srcset` from M2's three widths; long cache headers.
- Backups: nightly `pg_dump` into a volume, 7 kept; a restore drill recorded in
  `docs/deployment.md`.
- Errors: JSON logs with the request id; no external error service (privacy).
- PWA (Nice, before the freeze only): web manifest and a hand-written service worker that caches
  the app shell, never API responses.
- Accessibility: axe checks in the e2e run on home, product, cart, checkout and login; serious
  issues fail the run.
- `docs/deployment.md`, `docs/user-guide.md` complete (Phase 6 deliverables).

## Future work for the report

Real money movement, courier integration (return pickups too), native apps, live rider map, visual
search, fraud ring detection, voice assistant, group buying, rider routes (all out of scope), and
anything D1 leaves out: Fonepay QR and ConnectIPS sandbox gateways, buyer and seller chat, loyalty
points, referral codes, delivery slots, one-click reorder, unit pricing.
