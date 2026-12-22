# ADR 0034: Festival sale pricing

Status: accepted (2026-12-11; Nepal roadmap N9, decision D3); amended 2026-12-18 and 2026-12-22. What the shop wears is no longer decided here: see ADR 0038.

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
- Product cards and the headline price still show the regular best price. The sale price appears on the sale page, on the product page's offers and in the cart. Showing sale prices in search results would need the price filter and sort to know about sales, which is left for later. (Done on 2026-12-22, see the amendment below.)
- `claim_sale_units` is tested by claiming twice in a row in one transaction. A real two-connection race is not exercised in the test suite, because the tests run inside one rolled-back transaction. The row lock and the database check are the guarantees.

## Amendment (2026-12-18): what the home page shows

- The running sale moved into the home hero (its theme, name, countdown and "Shop the sale"), and the countdown banner now shows the next upcoming sale, stepping aside while the hero shows a running one. One festival surface on the page, not two.
- A sale starts empty: sellers opt in offers after the admin creates it, and its status follows the clock, so it cannot be held back until it has offers. Instead `GET /sales/current` returns `available_offers` for each sale: the offers its sale page would list (active, in stock, units left, sale price still below the regular price, product not deleted). The hero, the upcoming banner and the Deals page link only to a sale with at least one. A running sale with none still shows its theme, so the hero never points at an empty page. The field is an addition, so existing clients are unaffected.

## Amendment (2026-12-18): the festival across the shop

- A running festival sale now dresses every page a shopper browses, not only the hero: a 5px stripe in its colours along the navy header, decorations hanging under the header (candy canes and baubles for Christmas, kites for Dashain) and a light moving layer over the page (snow, kites, petals). One pause button at the right end of the decorations stops all of it in the browser; reduced motion keeps the decorations still and drops the moving layer.
- Checkout, payment, order tracking and messages keep only the stripe, so nothing moves while a buyer pays or confirms a delivery. Seller, admin and rider screens stay plain and no longer fetch `/sales/current`. A sale page wears its own festival, even before the sale starts.
- Ads, product cards, prices and the navy header itself are never recoloured, so a theme still cannot be mistaken for a paid placement (ADR 0032).

## Amendment (2026-12-22): one price everywhere

- Shoppers saw a higher price in categories and search than on the product page while a sale ran. Now every place asks what a shopper pays today for one unit: the lowest running sale price with units left, else the regular price, plus delivery. This covers product cards, search, the price filter and price order, recommendations, saved items, sponsored cards, the Deals page and link previews.
- The rule sits in the offer statistics (`_offer_stats` in `catalog/repository.py`), which every list already uses, so no list can forget it. No response changed its shape.
- In the same place: a seller without stock no longer sets a product's price while another seller has stock.
- Price history still records regular prices only. The product page lowers today's point of the chart to a running sale price, so "Now" is the price shoppers pay. "Lowest price in 30 days" still compares regular prices.
- A running sale counts as a price drop for a saved item (ADR 0026), and is told once.

## Amendment (2026-12-22): a sale no longer dresses the shop

ADR 0038 replaces two parts of the amendments of 2026-12-18. The shop's festival look is now its own setting, so a running sale dresses only its own page, its slide in the home banner and its links. And a running sale without anything to buy no longer shows its theme in the hero: it gets no slide until a seller joins. The name of a running sale can be changed together with its theme; its link, dates and prices cannot.
