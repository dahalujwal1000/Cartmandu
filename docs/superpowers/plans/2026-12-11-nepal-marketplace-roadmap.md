# Nepal Marketplace Features Roadmap

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan milestone by milestone. Each milestone gets its own task-level plan (`docs/superpowers/plans/YYYY-MM-DD-<milestone>.md`) written just before it starts; this document fixes the order, scope and decisions. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the gaps between Cartmandu and Daraz-style marketplaces that matter most to shoppers and sellers in Nepal, in order of importance and effort.

**Architecture:** Same modular monolith (FastAPI modules, React features). Every milestone is a branch `feat/<milestone>` merged `--no-ff` to local main after its checks pass. A new decision gets an ADR (next: 0033). A new table gets a hand-written Alembic migration.

**Tech Stack:** FastAPI, SQLAlchemy 2, Alembic, Postgres 16, React 18, TanStack Query, i18next (en/ne), Tailwind v4, vitest, pytest, Playwright.

**Spec:** the owner's request of 2026-12-11 ("features that match a scenario like Nepal ... according to importance and effectiveness") and the ranked list given in reply. The earlier roadmap `2026-12-09-real-world-features-roadmap.md` and AGENTS.md still apply.

## Global Constraints

- No real money, ever: payment methods are mock or sandbox only; nothing is charged; seller and ad spend is reported, never collected.
- Synthetic data only. No real SMS or email providers: SMS stays a logged stub, email goes to Mailpit.
- Module boundary: a module imports only another module's `service` or `schemas`.
- Every user-visible string is in `en.json` and `ne.json` (dotted keys nested). Nepali spelling follows the existing files (e.g. "विक्रेता").
- Every new public route goes in `PUBLIC_ROUTES` in `tests/integration/test_rbac.py`. Signed-in routes use `limit_per_user`; public ones `limiter.dependency()`.
- Every admin decision is audited through `admin_service._record(...)`.
- Escrow coverage stays at or above 90%; `ledger_problems()` invariants must keep passing. Only N15 may change escrow postings, and only with an ADR.
- Checks before each merge: ruff, ruff format, mypy, the full pytest suite, `alembic check`; in `apps/web` prettier, `tsc --noEmit`, eslint, vitest; `make e2e` (buy flow and axe).
- No new runtime dependency without the owner's yes (see D1).
- Don't push, and don't open PRs, until the owner has tested and confirmed.

## Decisions the owner must make first

| # | Decision | Options | Recommendation | Blocks |
|---|---|---|---|---|
| D1 | How to draw a QR code | Add the `segno` Python library (pure Python, makes SVG) / write a QR encoder ourselves | `segno`: small and well tested; writing QR encoding by hand is a week of risk | N5 |
| D2 | Fonepay and ConnectIPS: mock or sandbox | Mock gateway only / real sandbox if merchant test credentials are available | Mock first (same flow as eSewa's mock); sandbox adapters only if test credentials exist | N5 |
| D3 | Who sets a festival sale price | The seller opts an offer in with its own sale price / the admin sets it | Seller opts in. No ledger change, and it's honest: the seller is paid the price the buyer saw | N9 |
| D4 | Pickup points | A synthetic list of courier branches in 10 to 15 districts / skip | Synthetic list; out-of-valley buyers benefit most | N13 |
| D5 | Seller chat | Text only, phone numbers and emails masked, reportable / skip | Text only, with polling (no websockets), masking and reports | N14 |

## Order of work

Value for Nepal divided by effort, quick wins first. Phases A and B are the core; C and D follow if time allows.

| Milestone | Why it matters in Nepal | Size | Depends on |
|---|---|---|---|
| **Phase A: quick wins** | | | |
| N1 Nepali calendar dates | People think in Bikram Sambat dates | S | none |
| N2 Buy again | Groceries and daily goods are re-ordered often | S | none |
| N3 Searches with no results, and admin synonyms | Romanised spellings vary (juta, jutta, जुत्ता) | S | none |
| N4 Gift orders | Nepalis abroad buy for family at home | S | none |
| **Phase B: payments and operations** | | | |
| N5 Fonepay QR and ConnectIPS (mock) | QR is the most common digital payment | M | D1, D2 |
| N6 Rider cash reconciliation | Most orders are cash on delivery | M | none |
| N7 Order updates by SMS | Phones get SMS; many shoppers ignore email | S | none |
| **Phase C: merchandising** | | | |
| N8 Deals backed by price history | Fake "MRP" discounts erode trust | M | none |
| N9 Festival sales with a countdown | Dashain, Tihar, Baisakh 1 and 11.11 are the peaks | M | D3 |
| N10 Category pages and admin categories | Clearer browsing; no database edits for new categories | M | none |
| N11 Choose cart items, and save for later | Common Daraz habit; useful on slow, prepaid mobile data | S | none |
| **Phase D: trust and sellers** | | | |
| N12 Seller PAN/VAT documents (KYC) | Businesses are verified by PAN/VAT registration | M | none |
| N13 Pickup points | Door delivery outside the valley is slow and costly | L | D4 |
| N14 Chat with the seller | Buyers ask before they buy (Facebook and Viber habit) | L | D5 |
| N15 Follow a shop, and seller vouchers | Shop loyalty; vouchers paid from the seller's share | L | ADR (escrow change) |
| N16 Seller self-serve ads and analytics | Sellers run their own campaigns and see what sells | M | ADR 0032 |

Not planned (less useful in Nepal now, or out of scope): bank instalment plans (EMI), loyalty coins, delivery time slots, bundle offers, real courier tracking, native apps.

## Review Focus

These are the inputs most likely to break features for real users without any milestone's main tests noticing. Each line names the milestone that owns the test.

1. A BS date at a month boundary or on Chaitra 30/31 (lengths vary by year) shows the wrong day. N1: table-driven test over every month start in 2080 to 2090 BS.
2. Buy again on an order whose offer has since sold out, changed price or lost its seller. N2: those items are listed as unavailable, and the cart is never filled at the old price.
3. A search query that is a phone number gets stored in `search_misses`. N3: queries with 7 or more digits are never stored (test with "9841234567").
4. A gift receipt leaks the price through the receipt page or the packing slip. N4: test that no amount appears on either.
5. A rider marked as having handed over more cash than they collected, or a handover recorded twice by a double-click. N6: amount must be at most cash in hand; the endpoint takes an idempotency key.

---

## Phase A: quick wins

### N1 Nepali calendar (Bikram Sambat) dates

**Scope:** show the BS date beside the AD date wherever a date is shown to buyers: order list, order page, delivery estimates, receipts, notifications. Nepali UI shows BS first in Devanagari digits ("२०८३ पुस २५"); English UI shows "25 Poush 2083 BS" in muted text after the AD date. No backend change: dates stay ISO in the API.

**Files:**
- Create: `apps/web/src/lib/bikramSambat.ts`, a month-length table for BS 2070 to 2100 (no dependency), with the anchor 1 Baisakh 2070 BS = 14 April 2013 AD.
- Modify: `apps/web/src/lib/dates.ts`, adding a `bs` option to `formatDay`, `formatDate` and `formatDateTime`.
- Test: `apps/web/src/tests/bikramSambat.test.ts`.

**Interfaces:**
- Produces: `toBS(date: Date): { year: number; month: number; day: number }` (month 1 = Baisakh); `formatBS(date: Date, language: "en" | "ne"): string`; `formatDay(iso, language, { bs?: boolean })`.

- [ ] Write a table-driven test of known pairs checked against an official BS calendar (Nepal Panchang Samiti), including 1 Baisakh of every year 2080 to 2090 and the last day of Chaitra in each. The pair list must be copied from the official table, not computed.
- [ ] Implement `toBS` and `formatBS`; out-of-range dates return `null`, and callers then show AD only.
- [ ] Wire the BS date into the order list, order page, receipt and delivery estimate. Update the snapshot tests that assert date text.
- [ ] Run the web checks, then commit `feat(dates): show Bikram Sambat dates beside AD`.

**Done when:** every buyer-facing date shows the BS date, and the boundary test passes.

### N2 Buy again

**Scope:** "Buy again" on completed, cancelled or refunded orders adds each item back to the cart at the current best offer from the same seller (or any seller if that one is gone), up to available stock. Unavailable items are listed, never silently dropped.

**Files:**
- Modify: `apps/api/app/modules/orders/router.py` and `service.py` (new route); use `cart_service` and `catalog_service`.
- Create: `apps/web/src/features/orders/BuyAgainButton.tsx`.
- Test: `apps/api/tests/integration/test_buy_again.py`, `apps/web/src/tests/buyAgain.test.tsx`.

**Interfaces:**
- Produces: `POST /api/v1/orders/{order_id}/buy-again` returns `BuyAgainResult { added: list[CartLine], unavailable: list[{product_slug, name_en, reason: "out_of_stock" | "no_seller" | "removed"}] }`, owner-only (404 otherwise), with `orders_limiter`.

- [ ] Tests: adds at the current price, not the old one; same seller preferred; out-of-stock and delisted items come back in `unavailable`; another buyer's order gives 404; a guest's device order works.
- [ ] Implement it. The button shows on `OrderPage` and on `OrdersPage` rows, then routes to `/cart` with a notice listing unavailable items.
- [ ] Run the checks, then commit `feat(orders): buy again`.

### N3 Searches with no results, and admin synonyms

**Scope:** store normalised queries that return 0 results (count, last seen); drop queries with 7 or more digits. Add an admin page listing the top misses with an "Add synonym" form that maps a word to existing terms. Admin synonyms merge into the search index at query time.

**Files:**
- Create: in `apps/api/app/modules/search/`, a `models.py` (`SearchMiss`, `SearchSynonym`) and a migration.
- Modify: `search/service.py` (`_synonyms` also reads admin synonyms, cached for 60s) and `admin/router.py` (routes, audited `synonym_added` / `synonym_removed`).
- Create: `apps/web/src/features/admin/SearchMissesPage.tsx`, plus an AdminLayout tab, a route and a title.
- Test: `tests/integration/test_search_misses.py`, `src/tests/searchMisses.test.tsx`.

**Interfaces:**
- Produces: `GET /api/v1/admin/search-misses?limit=50`, then `[{query, count, last_seen}]`; `POST /api/v1/admin/search-synonyms {term, expands_to: list[str]}`; `DELETE /api/v1/admin/search-synonyms/{id}`.

- [ ] Tests: a miss is counted and repeat misses increment; "9841234567" is never stored; a new synonym makes the next search for that term find products; synonym changes appear in the audit log.
- [ ] Implement, run the checks, commit `feat(search): report searches with no results; admin synonyms`.

### N4 Gift orders

**Scope:** at checkout, "This is a gift" adds an optional message (up to 200 characters). The buyer's receipt is unchanged. A gift slip without prices is available, and the seller's packing slip shows the message and no prices. The delivery code already goes to the address's phone (the recipient), so the copy says so.

**Files:**
- Modify: checkout schemas (`gift: bool`, `gift_message: str | None`), `Order` (two columns plus a migration), `orders/schemas.py`, the receipt and packing slip.
- Modify: web `CheckoutPage` (a checkbox with a textarea and a counter), `ReceiptPage` (a "Gift slip" view without prices), `PackingSlipPage`.
- Test: `tests/integration/test_gift_orders.py`, `src/tests/gift.test.tsx`.

- [ ] Tests: the message is stored and trimmed; over 200 characters gives 422; HTML is escaped; neither the gift slip nor the packing slip contains any "Rs." amount; checkout copy says the code goes to the recipient's phone.
- [ ] Implement, run the checks, commit `feat(checkout): gift orders`.

---

## Phase B: payments and operations

### N5 Fonepay QR and ConnectIPS (mock gateways)

**Scope:** two new prepaid methods with the same escrow flow as eSewa and Khalti. Fonepay shows a QR code on a mock payment page (the code encodes a mock payment URL) with "I've paid" to simulate the callback. ConnectIPS redirects to the existing mock page. Sandbox adapters follow only if D2 provides test credentials.

**Files:**
- Modify: `escrow/models.py` (`PaymentMethod.FONEPAY`, `CONNECTIPS`; migration for the enum), `payments/service.py` (`gateway_for` reads `fonepay_mode`, `connectips_mode`: "off" | "mock"), `core/config.py`.
- Create: `payments/qr.py` (`qr_svg(text: str) -> str` via `segno`, if D1 says yes).
- Modify: web checkout payment options (logos as text badges, no brand images) and `/pay/mock` (renders the QR for Fonepay).
- Test: `tests/integration/test_payments_fonepay.py`, `src/tests/payFonepay.test.tsx`.

- [ ] Tests: each method off by default; mock success holds the money in escrow (`ledger_problems` empty); a failed or abandoned payment cancels like eSewa; the QR endpoint returns SVG for the payment's own buyer only.
- [ ] ADR 0033: new methods, mock-only, why no real merchant integration.
- [ ] Implement, run the checks, commit `feat(payments): Fonepay QR and ConnectIPS mock gateways`.

### N6 Rider cash reconciliation

**Scope:** track the physical cash riders carry. "Cash in hand" is the cash collected on delivered COD tasks minus recorded handovers. Riders see their cash in hand. An admin records a handover (amount, note) and sees each rider's balance, with riders over Rs. 20,000 highlighted. The ledger is unchanged: COD money is already settled at delivery (ADR 0002), so this is an operational record.

**Files:**
- Create: in `delivery/`, a `CashHandover` model (rider_id, amount_paisa, note, recorded_by, idempotency_key unique) plus a migration; `delivery_service.cash_in_hand(rider_id) -> int`.
- Modify: `admin/router.py` (`GET /admin/rider-cash`, `POST /admin/rider-cash/{rider_id}/handovers`, audited `cash_handover`) and the rider router (`GET /rider/cash`).
- Create: web `features/admin/RiderCashPage.tsx`, a cash card on the rider home.
- Test: `tests/integration/test_rider_cash.py`, `src/tests/riderCash.test.tsx`.

- [ ] Tests: cash in hand equals the sum of cash collected on the rider's completed COD tasks minus handovers; a handover over cash in hand gives 409; the same idempotency key twice records once; riders see only their own; handovers appear in the audit log.
- [ ] Implement, run the checks, commit `feat(delivery): rider cash reconciliation`.

### N7 Order updates by SMS

**Scope:** for users with a phone number, send key order events (placed, shipped, rider at door, delivered, refund) through the existing SMS stub, as well as email. Users turn this on or off in account notification settings (M4).

**Files:**
- Modify: `notifications/service.py` (send on both channels when both contacts exist and the preference allows), the account preferences schema and UI.
- Test: extend `tests/integration/test_notifications.py`; `src/tests/account.test.tsx`.

- [ ] Tests: an event sends SMS to the phone and email to the address; turning SMS off sends email only; a user without a phone gets email only; the SMS log never contains the delivery code except in the dedicated code message.
- [ ] Implement, run the checks, commit `feat(notifications): order updates by SMS`.

---

## Phase C: merchandising

### N8 Deals backed by price history

**Scope:** `/deals` lists offers whose current price is at least 10% below their 30-day median price history, showing "Rs. X, was usually Rs. Y". Discounts from MRP alone never qualify. Add a home section "Real deals" (organic, not an ad slot) and an entry in the header category row.

**Files:**
- Modify: `catalog/service.py` (`list_deals(limit, cursor)`), the catalog router (`GET /api/v1/deals`, public).
- Create: web `features/catalog/DealsPage.tsx`, a home section.
- Test: `tests/integration/test_deals.py`, `src/tests/deals.test.tsx`.

- [ ] Tests: 10% below the median qualifies and 9% doesn't; an offer with fewer than 7 days of history is excluded; MRP is ignored; out-of-stock offers are excluded; sorted by percentage drop.
- [ ] Implement, run the checks, commit `feat(catalog): deals backed by price history`.

### N9 Festival sales with a countdown

**Scope:** an admin creates a sale event (name en/ne, starts_at, ends_at). Sellers opt offers in with a sale price (at least 5% below their current price) and a unit cap. While the event runs, the sale price is the price at checkout until the cap is sold. The home page shows a countdown banner (not an ad) linking to `/sale/:slug`. The seller is paid the sale price, so there's no ledger change.

**Files:**
- Create: in `catalog/`, `SaleEvent` and `SaleOffer` models plus a migration; seller routes to opt in; admin routes to create and end events (audited).
- Modify: `catalog_service.current_price(offer_id, at)`, used by cart and checkout quotes.
- Create: web `SalePage.tsx`, a countdown component (respects reduced motion; updates every second only while visible), a seller opt-in form.
- Test: `tests/integration/test_sales.py`, `src/tests/sale.test.tsx`.

- [ ] Tests: the price applies only between starts_at and ends_at (boundaries inclusive at start, exclusive at end); the unit cap is enforced under two concurrent checkouts (row lock); a sale price not at least 5% lower gives 422; the receipt shows the sale price; `ledger_problems` is empty after completion.
- [ ] ADR 0034: sale pricing model.
- [ ] Implement, run the checks, commit `feat(catalog): festival sales`.

### N10 Category pages and admin categories

**Scope:** `/c/:slug` shows subcategories, top rated, new arrivals and deals in that category; the home tiles and header row link there. Admins create, rename (en/ne), reorder and hide categories. A category with products can't be deleted, only hidden.

**Files:** catalog router and service (admin CRUD, audited `category_*`); web `CategoryPage.tsx`, `features/admin/CategoriesPage.tsx`.

- [ ] Tests: a hidden category disappears from navigation and search filters but its products stay reachable by URL; deleting a category with products gives 409; a duplicate slug gives 409; an unknown slug gives 404 with a link to all categories.
- [ ] Implement, run the checks, commit `feat(catalog): category pages and admin categories`.

### N11 Choose cart items, and save for later

**Scope:** each cart line gets a checkbox (all ticked by default), and checkout includes only ticked lines. "Save for later" moves a line to a saved list under the cart, and saved lines survive sign-in merges.

**Files:** `CartItem.selected: bool` and a `SavedItem` table plus a migration; cart routes `PATCH /cart/items/{id} {selected}`, `POST /cart/items/{id}/save`, `POST /cart/saved/{id}/move-to-cart`; web cart page.

- [ ] Tests: quote and checkout use ticked lines only; no ticked lines means checkout is disabled; save then move back keeps the quantity; the guest-to-account merge keeps saved items.
- [ ] Implement, run the checks, commit `feat(cart): choose items and save for later`.

---

## Phase D: trust and sellers

### N12 Seller PAN/VAT documents (KYC)

**Scope:** registration and the seller profile accept a PAN or VAT certificate image (M2 media, `purpose="kyc"`, private: no public URL). Only admins see it, on the verification screen. It's deleted 30 days after the decision (worker job).

- [ ] Tests: the upload is not reachable without an admin session (401 or 403 for everyone else); the file is gone 30 days after the decision; jpg, png and pdf only, up to 5 MB.
- [ ] Commit `feat(sellers): KYC documents`.

### N13 Pickup points

**Scope:** an admin-managed list of pickup points (synthetic, D4). At checkout, "Collect from a pickup point" lowers the delivery fee by a setting (default Rs. 50). The rider task goes to the point, the buyer gets an SMS when the parcel is ready, and the code is given at collection.

- [ ] Tests: the fee is lowered only for pickup; the code flow is unchanged; a point outside the buyer's district is still allowed but sorted last; inactive points are hidden.
- [ ] ADR 0035. Commit `feat(delivery): pickup points`.

### N14 Chat with the seller

**Scope (D5):** text threads between a buyer and a seller about a product or order, polled every 15 seconds while open. Phone numbers (Nepali mobile patterns), emails and links are masked server-side. Either side can report a message, and admins review reports.

- [ ] Tests: "9841234567" and "a@b.com" arrive masked; only the two parties read a thread; message rate limit; reported messages appear in the admin queue.
- [ ] ADR 0036. Commit `feat(chat): buyer-seller messages`.

### N15 Follow a shop, and seller vouchers

**Scope:** follow a shop (notified of new products and vouchers). Sellers create coupons for their own items only, paid from the seller's share at release (new escrow postings).

- [ ] Tests: ledger invariant tests extended (a seller voucher reduces the seller's credit, never the promotion account); escrow coverage stays at 90% or more.
- [ ] ADR 0037. Commit `feat(sellers): follows and seller vouchers`.

### N16 Seller self-serve ads and analytics

**Scope:** sellers create campaigns (slot, products, bid, daily budget) within ADR 0032's rules, with admin approval before going live. A seller analytics page shows views, add-to-carts, orders, conversion and returns rate per product for 7 and 30 days.

- [ ] Tests: a seller can only promote their own in-stock products; unapproved campaigns never serve; spend is reported, never charged.
- [ ] Commit `feat(ads): seller self-serve campaigns; seller analytics`.

---

## After each milestone

- [ ] Update `docs/phase-status.md` and `docs/requirements-traceability.md` (next row R45), and `docs/user-guide.md` for anything a user sees.
- [ ] Secrets scan of the staged diff, merge `--no-ff` to local main, and tell the owner what to test. Don't push.
