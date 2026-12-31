# ADR 0054: A deploy adds new catalogue products to the running shop

Status: accepted (2026-12-31, approved by the owner with the plan for K1 to K6). Extends what ADR 0040 and 0045 say about a deploy.

## Context

The catalogue files got 64 new products and a new main category, Kids' Fashion. Until now a deploy only brought new photos, texts and sizes to products that the shop had already. New products came with the full import (`make seed`) alone, and that one sets every price and stock back to the files. On the live shop, where sellers have changed theirs and buyers have ordered, it must never run.

## Decision

**The pre-deploy command adds what is missing, and only that.** `scripts/import_catalogue.py --details` first refreshes photos and texts as before, then calls `add_missing_products`. The command at Railway keeps its name.

- A product is missing when no product has its catalogue number (`external_ref`), deleted ones included. So a product that an admin or seller removed does not come back.
- It is added with its sizes, offers and price history, for sellers who are in the shop already, found by email. No account is made, and a seller whom an admin has rejected or switched off gets no new listings.
- A product is left out, with a line in the log, when none of its sellers is in the shop, or when its address or SKU belongs to another product. That does not stop the deploy.
- What is there keeps its prices, stock, names and orders. A second run changes nothing.
- A new main category can name the one it follows (`CATEGORY_AFTER`). The others keep their order; only their position numbers move up. A category that is there already is never moved, so an admin's order stays.

## Alternatives considered

- **Run the full import once.** It resets prices and stock, and creates demo accounts.
- **A migration.** Migrations are for the shape of the database. This one would also fill the empty databases of the tests.
- **Add the 64 products by hand as sellers.** 64 forms, and other shops of this code would not get them.

## Consequences

- Adding a product to the files is enough: the next deploy brings it. Whoever edits the files must know that.
- Removing a product from the files does not remove it from a running shop.
- The price history of a new product is synthetic, like that of the other sample products.
- Tried on a restored copy of the live database: 64 products, 5 categories and 502 offers added; no offer, order or account changed; the second run changed nothing.
