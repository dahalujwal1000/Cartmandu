# ADR 0015: Coupons, paid for by Cartmandu

- Status: Accepted
- Date: 2026-12-12

## Context

R19 (AGENTS.md section 5, Phase 3 slice 6) asks for coupons. Who pays for a discount decides
how escrow pays the seller. The project owner chose: Cartmandu pays (marketplace-wide vouchers),
admins create the codes, and codes support one use per shopper, a cap on percent discounts and
first-order-only offers, on top of the ERD's percent or fixed value, minimum order, validity
window and total use limit.

## Decision

1. **Table.** `coupons` in the `checkout` module: code (upper case, unique), kind (`percent`,
   whole percent 1 to 100; `fixed`, paisa), optional cap (percent only), minimum items total,
   valid_from, optional valid_to, optional max_uses, once_per_shopper (default on),
   first_order_only, active, created_by. Database checks enforce the value ranges.
2. **What it discounts.** Items only, never delivery, and never more than the items subtotal.
   Percent discounts round down to the paisa. The discount is split across the checkout's orders
   in proportion to their items subtotals (largest remainder, so shares add up exactly), and
   stored on `checkouts.discount_paisa` / `orders.discount_paisa`, with `checkouts.coupon_id`
   and a `coupon_code` snapshot. The buyer pays `subtotal + delivery - discount`.
3. **Who pays: a promotion ledger account.** New account `promotion` (ADR 0002 extended). When
   escrow releases a discounted order (T13, T25), the release takes the order's discount from
   `promotion` along with the escrow (and COD cash), so the commission and the seller's payout
   are computed on the full price. It is posted once per order, whatever happens later. A refund
   after completion (T21, T24) gives the buyer back what they paid and returns the coupon's share
   to `promotion`. A refund before delivery never touches it. New invariants: `promotion` is
   never positive, never pays more than the order's discount, and has paid exactly the discount
   on a completed order. Sellers see the full sale value in their panel.
4. **Counting uses** from checkouts that carry the coupon and have at least one order that was
   not cancelled. A checkout whose payment failed or timed out (all orders cancelled) gives the
   use back without extra bookkeeping. This replaces the ERD's stored `used_count`.
5. **One shopper** is the signed-in account or the delivery phone number (guests get a new
   account per checkout, so the phone is what identifies them). First order only means no
   earlier checkout by that account or phone with an order that was not cancelled.
6. **Races.** Placing an order locks the coupon row (`SELECT ... FOR UPDATE`) before counting
   uses, in the same transaction that creates the checkout, so two buyers cannot both take the
   last use.
7. **Checkout flow.** The quote takes an optional `coupon_code` and answers whether it applied,
   with a reason when not (`not_found` also covers switched-off codes, `not_started`, `expired`,
   `min_order`, `used_up`, `already_used`, `first_order_only`). Totals include the discount only
   when it applied, and the web never sends a code that did not apply. Placing an order with a
   code that stopped applying answers 409 `coupon_not_applicable` and places nothing.
8. **Admin.** `GET/POST /admin/coupons`, `PATCH /admin/coupons/{id}` (switch off or on, change
   the end or the use limit). Each change writes an audit row. Codes cannot be deleted, since
   checkouts refer to them.

## Consequences

- Migration `f2c8d4a6b1e3` adds `coupons`, the checkout columns and the `promotion` enum value
  (the downgrade cannot remove an enum value and leaves it).
- Usage and first-order checks match on the checkout's address phone without an index: fine at
  demo scale, worth an expression index if checkouts grow.
- No seller-funded coupons yet: they would need a seller-side page and a different release.
