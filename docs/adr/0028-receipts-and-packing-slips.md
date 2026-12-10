# ADR 0028: Receipts and packing slips

Status: accepted (2026-12-10, roadmap M8, decision D4)

## Context

Buyers had no document for an order, and sellers had nothing to put in or on the parcel. A real
shop gives both. A student project must not pretend to issue tax invoices.

## Decision

- **Printable pages, no PDF library (D4).** The pages are styled for print: the site header,
  footer and seller tabs hide with `print:hidden`. The browser's "Save as PDF" makes the
  file, so no new dependency is added.
- **Receipt,** at `GET /orders/{id}/receipt` and `/orders/:id/receipt`. It is open to the
  order's buyer, or the guest whose browser placed it; anyone else gets 404.
  - It shows the seller's name, synthetic PAN/VAT number and ships-from district.
  - It shows the order number and date, the buyer's name with municipality and district
    (no phone), the lines, the delivery fee, any coupon discount and the total.
  - It is titled "Receipt for a demo order" and says "Not a tax invoice". There is no claim
    of IRD compliance.
- **VAT.** `seller_profiles.vat_registered` (synthetic, default false); the seed marks every
  third seller registered. For those sellers, prices are taken as VAT-inclusive and the
  receipt shows "Includes VAT 13%" = total × 13 / 113, rounded half up to the paisa. That
  is `(26 t + 113) // 226` in integers, with no floats. The value never lands exactly on
  half a paisa, because 26t is even and 113 odd. A test compares it with Decimal
  `ROUND_HALF_UP` for every total up to Rs 500.
- **Packing slip,** at `GET /seller/orders/{id}/slip` and `/seller/orders/:id/slip`, for the
  order's seller only.
  - It shows the order number large, the items without prices, and the full address with
    tole, ward, municipality, landmark and phone.
  - It shows the cash to collect: the total less any deposit, and only while cash is still
    due (COD pending, shipped, or failed delivery).

## Consequences

- PDFs depend on the browser's print dialog; there is no emailed attachment.
- If VAT registration became real, invoice numbering and IRD rules would need their own
  design. This page only shows how much VAT the price includes.
