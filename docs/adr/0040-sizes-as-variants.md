# ADR 0040: A size is a variant with its own stock

Status: accepted (2026-12-23).

## Context

Shoes and clothes were sold without a size. A buyer could order a pair of shoes and nobody, not the seller and not the rider, knew which size to bring. The tables could hold sizes from the start (`product_variants.attributes`), but the import made one variant without options per product, and no page asked for one.

## Decision

**One variant per size.** "EU 41" is a row in `product_variants` with its own SKU (`CM-MEN-0138-EU41`), and every seller has one offer per size with its own stock. Cart, checkout, stock reservation, orders, returns and the ledger work on offers, so none of them changed.

**An order for the sizes.** `product_variants.position` puts 9 before 10 and S before XL. Before, the SKU decided the order.

**The buyer chooses; the shop never does.** No size is selected in advance. "Add to cart" and "Buy now" without a size ask for one and take the buyer to the choice. The size stands in the address (`?variant=`), so a shared link keeps it. A size that nobody has in stock is crossed out and can't be chosen.

**The size goes along.** It shows in the cart, at checkout, on the order, receipt, packing slip and gift slip, in the seller's order list, on the rider's task and in a dispute.

**A shop counts once.** With six offers per shop, everything that counted offers would have counted sizes. "3 sellers" now counts shops, a sale lists a shop's product once with the units of all its sizes, and one delivery estimate may ask about 100 offers instead of 20.

**Which products.** `data/catalogue/sizes.json` names them by group: men's and women's shoes in EU sizes, clothes in letters, jeans by waist in inches. The sizes and how the stock is divided are synthetic. Helmets and gloves have none, because no source for their sizes was found.

**Shops that already run.** Each deploy (`import_catalogue.py --details`) gives those products their sizes and divides the stock each seller had, so prices, totals and price history stay. The old variant without a size is deleted if nothing points to it. If an order or a cart does, it stays with no stock and hidden from buyers and sellers. A buyer who has it in the cart sees that it is no longer available. Nobody is given a size they did not choose.

**Sellers' own products.** A seller who adds a product gives it sizes in the form, up to 30, each with its own stock. Later they can add more to a product they added themselves. One rule names a size in the whole shop (`catalog/sizes.py`): "41" on a shoe and "eu41" are both "EU 41", "2xl" is "XXL". The size guide and the buyer's filter depend on it. A product without sizes can be divided into sizes by the same rule as above: the past prices go along and the old listing leaves the shop for good. That is refused when another shop sells the product too, because nobody knows how many of each size that shop has. A product from the shared catalogue keeps the sizes it has.

**The CSV file.** It has one line per size, and a `size` column. A file from before a product was divided does not bring the old listing back: the check asks for the sizes.

## Alternatives considered

- **A size as a note on the order line.** Quick, but there is no stock per size: a shop would sell its last 42 twice.
- **One product per size.** Six cards in the search results for one shoe, and reviews and price history split six ways.
- **A table of options and values.** It allows size and colour together. No product here needs that: a colour is its own product with its own photos, as in the source data.

## Consequences

- One migration (`a2c4e6f8b0d2`, reversible) adds `position`. The demo catalogue grows from 1,292 to 1,900 offers.
- The demand forecast and the "what to order" list work per offer, so they are now per size.
- Sellers see one product with its sizes together, and one form changes them all. A product joins a sale in all its sizes at one price, or in one size at its own.
