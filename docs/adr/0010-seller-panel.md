# ADR 0010: Seller panel: listings, CSV import and export, dashboard and payouts (Phase 3, slice 4)

- Status: Accepted (Phase 3)
- Date: 2026-12-08

## Context

Slice 2 gave sellers an orders page and the Ship button (ADR 0008). R20 asks for the rest of a
seller's work: their products and stock, a CSV upload for many products at once, sales figures
and payouts. The data already exists: a seller's listing is an `offers` row on a catalogue
variant (ERD), prices have a `price_history`, and every paisa of an order is in the escrow
`ledger_entries` (ADR 0002). This slice adds no table and no column.

## Decision

1. **A listing is the seller's offer.** The panel lists, searches and edits the signed-in
   seller's offers only. Editing changes the offer: price, stock, delivery fee, delivery days,
   cash on delivery and whether buyers see it. Product facts (name, brand, category,
   description) belong to the shared catalogue and are set once, when a seller creates a
   product. Another seller's offer answers 404, like a missing one, so ids reveal nothing.
   Amended 2026-12-23: the seller who added a product can correct these facts afterwards
   (`PATCH /seller/offers/{offer_id}/details`: names, brand, description, MRP). The English name is
   fixed once buyers have reviewed the product, or good reviews could be moved to another one. The
   MRP can't go below a price that any shop sells it at. The category stays, because sizes and
   filters depend on it. The address stays too, and orders keep the name they were placed under.
2. **Price rules.** A price change writes a `price_history` row, so the product page's 30-day
   chart and "lowest in 30 days" stay true. A price cannot be set above the product's MRP. The
   rule applies when the price changes, not to unrelated edits: some seed offers sit above
   their MRP, and a seller must still be able to change their stock.
3. **New products.** `POST /seller/products` creates the product, its one variant and the
   seller's offer in one transaction. English name, category (a category slug), price and stock
   are required. The SKU is optional (`CM-` and 8 hex digits when left out) and must be unique.
   The slug is the name plus 6 random hex digits. The product is searchable at once (same
   tables). It has no photo: photo upload is not in this slice, and the storefront shows its
   neutral placeholder.
   Amended 2026-12-23: a product that the shop has already is offered with
   `POST /seller/products/{slug}/offers`: a price, delivery terms and a stock, or a stock for each of
   the product's sizes that the seller has. It adds the seller's offers and changes nothing else. A
   product or size the seller offers already, hidden or not, answers 409 `already_selling`.
   Before a product is added, `GET /seller/products/similar?name=` names up to three live products
   whose English names are at least 0.45 alike (trigrams, `pg_trgm`). The page asks if it is one of
   them. It never refuses: two shops can really have two different products with nearly one name.
   `SellerListing.to_add` says what a product the seller added still lacks (`photos`, `description`,
   `name_ne`), and `view=to_improve` lists those products.
4. **Only verified sellers change what buyers see.** Creating, editing and applying a CSV return
   403 `seller_not_verified` for a pending or rejected seller. Viewing, export and a CSV dry run
   stay open so a new seller can prepare. This keeps the promise the account page already made
   ("You can list products once an admin approves it"). Verification itself is the admin panel
   (slice 5); the demo's sellers are seeded verified. Open for slice 5: whether rejecting a
   seller also hides offers they already have (today the storefront shows them without the
   verified badge).
5. **CSV import.** The body is the CSV itself (`text/csv`), not a multipart form, so no new
   dependency is needed. Limits: 1 MB, 1,000 rows, UTF-8 with or without a byte-order mark.
   - One row per SKU. Required columns: `sku`, `price_npr`, `stock`. Optional: `delivery_fee_npr`,
     `cod_available`, `active`, and for new products `name_en`, `name_ne`, `category`, `brand`,
     `description`, `mrp_npr`. An empty cell keeps the current value.
   - A SKU the catalogue has updates the seller's offer, or starts one (several sellers can
     offer the same product; buyers compare them). An unknown SKU creates a product and needs
     `name_en` and `category`.
   - Money is rupees with at most two decimals ("1,250.50", "Rs. 1250"), turned into integer
     paisa through `Decimal`, never a float. Yes/no cells accept yes, no, true, false, 1, 0.
   - `dry_run=true` is the default: the answer lists every row's action (create, add, update
     with the changed fields, unchanged) and every problem by line, column and code. The web
     shows the codes in words.
   - `dry_run=false` saves only when the whole file has no problem, in one transaction, with
     the seller's offers locked. If anything fails while saving (a row gone stale since the
     check), everything is rolled back. All or nothing, never half a price list.
   - A CSV changes only the seller's offer. Product columns filled in for a product the
     shop already has (name, category, brand, description, MRP) are not applied; when they
     differ from the catalogue, the report lists them per row, so nothing is dropped silently.
   - A new SKU already used by a product removed from the shop is reported in the check
     (`sku_taken`), so the check never passes a file that saving would refuse.
   - Imports have their own rate limit (10 a minute).
   - Since ADR 0040 there is a `size` column. New SKUs with the same name and category and a size
     each are the sizes of one product. A new SKU with a size also adds that size to a product the
     seller added before. A known SKU keeps its size; a different one is reported, not applied.
6. **CSV export** writes every listing in the import's format, with a byte-order mark so Excel
   reads Nepali text. A cell that starts with `=`, `+`, `-`, `@`, a tab or a carriage return gets
   a leading apostrophe, so a spreadsheet does not run it as a formula (CSV injection); the
   import removes the apostrophe again. An unedited export imports as "unchanged" (tested, and
   checked by hand on a seed seller's 57 listings).
7. **Dashboard.** Orders that need the seller (to ship = `PAID_HELD` and `COD_PENDING`; failed
   deliveries; returns and disputes), orders on the way and awaiting payment; sales over the last
   30 days by Kathmandu calendar day, counting an order on the day delivery was confirmed and
   leaving out refunded orders (gross = the order total, delivery fee included); the five best
   sellers by units; and active listings with 5 or fewer left.
8. **Payouts come from the ledger.** Released = credits to the seller account; taken back =
   debits to it (a return refunded after completion); commission = the platform account's net;
   held = the escrow balance of the seller's orders (prepaid payments and COD deposits not yet
   released). The demo has no posting for a transfer to a bank, so the balance is released minus
   taken back and is never paid out; the page says so in words. The history groups ledger rows
   by posting.
   - Since 2026-12-23 the page leads with what is ready to be paid out. The ledger still pays the
     seller at delivery, but as long as a buyer can ask for a return (7 days) or a return or dispute
     is open, that money counts as on hold, with the day on which it becomes ready
     (`escrow/payouts.py`). It is worked out from the ledger and the order's state on every read, so
     nothing is stored and escrow has not changed.
   - `GET /seller/payouts/statement` gives the same postings as CSV, all of them, with Kathmandu
     days; its last column adds up to the balance. Added 2026-12-23.
9. **Web.** The seller's header link is "My shop" and goes to `/seller`, a panel with four tabs:
   Overview, Orders, Products and Payouts. Products are edited in place in their row (no
   dialog). Adding a product and the CSV page live under Products. The product page now shows
   the SKU under "About this item", so a seller can find the code to start selling a product the
   catalogue already has.

## Alternatives considered

- **Multipart file upload.** The usual form, but FastAPI needs `python-multipart` for it, a new
  dependency for one endpoint (AGENTS.md asks before major dependencies). Rejected; the web
  sends the file's bytes as the body.
- **Saving the good rows and skipping the bad ones.** Faster for the seller, but a half-applied
  price list leaves the shop in a state nobody chose. Rejected: fix the file and upload again.
- **A payouts table with transfer records.** Needed for real money, which this project never
  moves. The ledger already holds every figure the page shows.
- **Letting pending sellers list at once, hidden from buyers.** Would need a visibility rule in
  search and on product pages. Rejected for now in favour of the simpler rule in point 4.

## Consequences and limits

- No photo upload: seller-created products show the placeholder.
- A CSV cannot delete an offer; `active=no` hides it, which keeps order history intact.
- Products had one variant when created here. Since ADR 0040 they can come in sizes.
- A seller cannot change a product's name or category after creating it.
