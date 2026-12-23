# ADR 0025: Shop pages, seller replies and policy pages

Status: accepted (2026-12-10, roadmap M5)

## Context

Buyers chose between offers knowing only a seller's name and a "verified" tag. Real
marketplaces show a shop page with a track record, let sellers answer reviews, and publish
their rules. Our rules (return window, delivery zones, COD deposit, commission) lived in
settings and code only.

## Decision

- **Shop address.** `seller_profiles.slug` (unique), made from the business name
  (`hamro-juta-pasal`, then `-2`, `-3`). The migration backfills existing sellers in
  creation order. Offers carry `seller_slug`; the product page links each seller name.
- **`GET /shops/{slug}`** is public and has no contact details. It shows business name,
  verified badge, member since, ships-from district, rating and orders delivered.
  Listings come from the existing `GET /products?seller={slug}`, so search, sorting and
  paging are reused.
- **Rates need 10 orders.** (Replaced by one record, ADR 0043.) Cancellation rate and on-time rate cover the last 90 days and
  are null under 10 orders, so two orders never show as "50% cancelled". Cancellations
  by the buyer and payment timeouts (T6) do not count against the seller. "On time"
  means completed on or before the order's promised `latest_date`, in Kathmandu time.
- **Shop rating** averages published reviews whose `seller_id` is this seller (reviews
  record who sold the item). Product ratings are unchanged.
- **Seller replies.** `reviews.seller_reply` (≤ 1000 characters) and `replied_at`. Only
  the review's seller can reply, through `PUT /seller/reviews/{id}/reply`. There is one
  reply, editable, on published reviews only. Another seller's review returns 404, so
  review ids are not confirmed. The reply shows under the review with the shop's name.
- **Policy pages** `/help`, `/returns-policy`, `/terms`, `/privacy` and `/contact`, in
  English and Nepali, linked from the footer. Every figure comes from
  `GET /site/policies`, which reads the settings and `ZONE_RULES`, so a changed setting
  changes the page. Each page says Cartmandu is a student project with no real money.

## Consequences

- One more unique column on seller registration. A rename does not change the slug, so
  links keep working.
- Rates are computed per request with indexed counts. That is fine at demo scale; a
  nightly cache would be the next step.
