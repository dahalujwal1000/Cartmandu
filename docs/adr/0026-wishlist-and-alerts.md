# ADR 0026: Wishlist with price-drop and back-in-stock alerts

Status: accepted (2026-12-10, roadmap M6)

## Context

Shoppers had no way to keep a product for later or hear when it got cheaper. Price alerts are
also an easy place to mislead: a seller can raise a price and drop it back, and a naive
alert would call that a discount.

## Decision

- **Module `wishlist`** with table `wishlist_items` (user, product, `price_at_add_paisa`,
  `notified_price_paisa`, `wants_stock_alert`, `seen_out_of_stock`), unique per user and
  product, at most 200 per shopper (409 `wishlist_full`). Buyers only. Products cascade, so
  a product deleted from the database takes its items with it. The job and the list also
  drop soft-deleted products.
- **Routes:**
  - `GET /wishlist`
  - `PUT /wishlist/{slug}` saves; saving again is a no-op.
  - `PATCH /wishlist/{slug}` turns the stock alert on or off.
  - `DELETE /wishlist/{slug}`
- **Heart button** on product cards and the product page. Guests get the sign-in popup and
  stay on the page; sellers, riders and admins see no heart.
- **Alert job** runs every `WISHLIST_ALERT_MINUTES` (60) in the API's job thread, and can
  be run by hand with `python -m app.jobs.wishlist_alerts`.
  - **Price drop:** the lowest landed price must be at least `WISHLIST_DROP_PERCENT` (5%)
    under the price last told to the shopper (at first, the price when saved). It must
    also be lower than the lowest landed price seven days ago, read from price history.
    So a price raised and lowered again within a week is never announced. Each alert
    stores the new price, so one drop sends one message.
  - **Back in stock:** fires once when a product the job (or saving) saw with no stock has
    stock again.
- **Delivery:** alerts are notifications `buyer.price_drop` and `buyer.back_in_stock`, with
  the product's slug, name and price in the payload, linking to the product. Both kinds can
  be muted outside the app in the notification settings (ADR 0024). The account export
  lists the wishlist, and account deletion removes it.

## Consequences

- The job reads every wishlist item each hour. That is fine for a demo. At scale it would
  run per changed product (on price or stock change) instead of over every item.
- Price history records item prices only, so the week-ago landed price uses today's
  delivery fee.
