# ADR 0034: Festival sale pricing

Status: accepted (2026-12-11; Nepal roadmap N9, decision D3)

## Context

Dashain, Tihar, Baisakh 1 and 11.11 are the busiest shopping days in Nepal, and shoppers expect a sale with a clock on it. A sale changes the price a buyer pays, so it touches the cart, checkout, the order lines and the money held in escrow (ADR 0002). Decision D3 asked who sets a sale price: the seller, opting an offer in, or the admin, for everyone. If the admin set it, Cartmandu would have to pay the difference to the seller. That needs new ledger entries, and it would mean promising sellers money for prices they never agreed to.

## Decision

- An admin creates a **sale event**: a name in English and optionally in Nepali, `starts_at` and `ends_at` (at most 31 days apart). The sale runs from `starts_at` (inclusive) to `ends_at` (exclusive). The admin can end it early, which sets `ended_at`. Creating and ending a sale are both audited (`sale_created`, `sale_ended`).
- A seller **opts in** their own offer with their own sale price and a unit cap. The sale price must be at least 5% below the offer's current price, or the request gets 422 `sale_price_too_high`. A seller can join until the sale ends; each offer joins a given sale once.
- **One price function.** `catalog_service.get_offer_infos` attaches the running sale to each offer: the lowest sale price below the regular price, with units left. `OfferInfo.unit_price(quantity)` gives the sale price when the whole line fits in the units left, otherwise the regular price. The cart prices every line through it. Checkout reads its prices from the cart, so the quote, the order lines, the receipt and the escrow amounts all carry the sale price, and no new ledger entry is needed: the seller is paid the price the buyer saw. `current_price(offer_id, at)` exposes the same rule for one offer.
- **The cap holds under concurrency.** After `reserve_stock`, checkout calls `claim_sale_units`. It locks the offer's running sale rows (`SELECT ... FOR UPDATE`, in id order) and adds the line's quantity to `units_sold`. A database check (`units_sold <= unit_cap`) backs this up. If a line was priced at a sale price that has meanwhile sold out or ended, checkout fails with 409 `sale_sold_out` and places nothing. The shopper sees the new total and places the order again. A quote that is already stale fails earlier, with `price_changed`.
- The home page shows a **countdown banner** for the running sale, or failing that the next upcoming one. It is Cartmandu's own event, not an ad slot (ADR 0032), so it carries no "Ad" label. It links to `/sale/:slug`, which lists every offer in the sale, biggest saving first. The countdown updates every second only while it is on screen and the tab is visible; with reduced motion it shows minutes and updates once a minute. The product page shows a sale price next to the regular one and links to the sale.

## Consequences

- No ledger change, no subsidy, and no price a seller did not choose.
- Units sold on a sale are not returned to the cap when an order is cancelled. The cap counts units ordered at the sale price. This is simpler and errs on the side of the seller's stated limit.
- Product cards and the headline price still show the regular best price. The sale price appears on the sale page, on the product page's offers and in the cart. Showing sale prices in search results would need the price filter and sort to know about sales, which is left for later.
- `claim_sale_units` is tested by claiming twice in a row in one transaction. A real two-connection race is not exercised in the test suite, because the tests run inside one rolled-back transaction. The row lock and the database check are the guarantees.
