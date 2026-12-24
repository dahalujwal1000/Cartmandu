# ADR 0045: What goes with a product

Status: accepted (2026-12-24). The owner chose it from a comparison with real shops, as "often bought together, with one button for both".

## Context

The idea was to use the recommender (ADR 0018), which says for each product what was "chosen together" with it. Before building it, its answers were read for all 695 products: 1,375 of 1,386 pairs are from the same category. A phone goes with two other phones, a laptop with other laptops. The generated shoppers it learned from compare similar things, and its own document names this limit. That suits "You may also like". In a box with one button it would offer three phones at once.

The words matter too. "Often bought together" is a statement about real orders, and a new shop has few.

## Decision

**Real orders first.** What at least three buyers put in one order with the product, in the last 180 days, leads the box. Unpaid, cancelled and refunded orders do not count, and one person who orders three times counts once.

**Then our own list.** `data/catalogue/goes_with.json` names what is used with a product: a charger that fits the phone, a wall mount of the right size for the television, sugar with tea. 106 of the 695 products have such a list. It was written by hand, because the kinds of the catalogue are too coarse: its phone cases are for phones the shop does not sell.

**The heading says which it is.** "Often bought together" only if all of the box comes from orders, otherwise "Goes well with this".

**Only what can be added at once.** Things that are sold out or need a size are left out. There are at most two, and the buyer can untick each.

**The offer that costs least beside the chosen one.** Things from one shop travel in one parcel for its highest fee, so the same shop is often cheaper than the cheapest one. The total has the delivery in it, like every price in the shop.

**Without an answer there is no box.** Most products have none, and an empty promise is worse than a missing one.

## Alternatives considered

- **Teach the recommender to pair different kinds.** It would learn from shoppers that we generated, so we would only get back the pairs that we put in.
- **Pairs of categories** ("phones with chargers"). The charger group also holds HDMI switches and a headphone splitter.
- **Let sellers choose.** Good for later. It needs a page in the seller panel and a check, or it becomes advertising.

## Consequences

- One index on `order_items.product_slug` (migration `c1e3a5b7d9f2`).
- The list reaches a running shop with `python scripts/import_catalogue.py --details`, as photos and texts do.
- New: `GET /products/{slug}/together?offer=`.

## Tests

`tests/integration/test_together.py`, `tests/unit/test_catalogue_files.py`; web `src/tests/together.test.tsx`.
