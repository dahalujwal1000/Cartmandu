# ADR 0037: Seller self-serve ads and seller analytics

Status: accepted (2026-12-15; Nepal roadmap N16); amended 2026-12-22

## Context

ADR 0032 added home page ad slots, but only an admin (or the seed) could create campaigns. Sellers also had no way to see which products are found, added to carts and bought. Both are standard on Daraz-style marketplaces. The rules of ADR 0032 still apply: ads fill only reserved slots, each ad names who paid, and no money moves.

## Decision

**Campaigns.** A verified seller creates a campaign at `POST /seller/ads`: a paid slot (sponsored cards, home banner, side banner or shop row), one to three of their own products, a shopping area for "Why this ad?", a bid per click (Rs. 5 to Rs. 200) and a daily budget (at least one click, at most Rs. 10,000). Banners need a headline; a shop row needs exactly three products. House slots stay Cartmandu's own. The server sets the label (brand) to the seller's business name and the link to their shop (banners) or the product (sponsored card), so a seller cannot advertise someone else or link off-site. Every product must be live, sold by the seller and in stock.

**Approval.** `ad_campaigns` gains `review_status` (`pending`, `approved`, `rejected`) and `review_note`. A seller's campaign starts `pending`. The serving query only takes `approved` campaigns, so a pending or rejected campaign never shows. Admins approve or reject at `POST /admin/ads/{id}/review`; a rejection needs a reason, which the seller sees. Both are audited (`ad_approved`, `ad_rejected`). Existing and house campaigns default to `approved`. Sellers can pause and resume their own campaigns; resuming does not skip approval.

**Spend.** Spend is billable clicks times the bid, as in ADR 0032. It is shown to the seller and the admin and never charged: no ledger entry, payout deduction or payment is created.

**Analytics.** A new `analytics` module keeps two daily counters:
- `product_view_days(product_id, day, views)`: the product page calls the public, rate-limited `POST /products/{slug}/viewed` once per opening;
- `cart_add_days(product_id, seller_id, day, adds)`: incremented inside the cart's add, in the same transaction.

Neither stores a visitor, cookie or user, so there is nothing personal to export or delete. Orders, units and item sales come from the seller's escrow order lines (orders never paid or cancelled before shipping are left out); returns are orders that reached `return_requested`. `GET /seller/analytics?days=7|30` returns per product: views, add-to-carts, orders, units, item sales, conversion (orders per view) and returns rate (returned orders per order), with nulls when there is nothing to divide by.

## Consequences

- One migration (`c6e8a0b2d4f5`): two columns and two counter tables. No new dependency.
- Views count every opening of the product page, whichever seller's offer the shopper chose. With several sellers on one product, a seller's conversion understates their own. Splitting views by offer would need to know which offer the shopper looked at, which the page does not track.
- A reload counts as a view, and the endpoint can be called without opening the page. The rate limit bounds this; the numbers are guidance, not billing.
- Day boundaries use Kathmandu time for the counters and a rolling window for orders, so a 7-day report can differ from the order list by a few hours at its edge. (No longer so: see the amendment.)

## Amendment (2026-12-22): figures by day

`GET /seller/analytics` also returns `daily`: one entry for every day of the window, oldest first, with the views, add-to-carts, orders and item sales of all the seller's products together. Quiet days are zeros, not gaps. The Analytics page draws one of the four at a time, as bars by day and as the five best products. Conversion and returns stay figures: with a few orders a day they would only jump between nothing and everything.

Orders now cover the same whole Kathmandu days as the counters, and an order counts on the day it was placed. Before, orders used the last 7 or 30 times 24 hours. The days therefore add up to the totals.
