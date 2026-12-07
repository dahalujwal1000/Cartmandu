# ADR 0005: Cart, guest sessions and delivery estimates

- Status: Accepted (Phase 2)
- Date: 2026-12-07

## Context

Phase 2 needs a persistent cart, guest checkout, saved landmark addresses and a delivery
estimate by area (AGENTS.md section 5, 8.5). Default-deny RBAC (ADR 0003) must stay intact while
guests, who have no account, use the cart. No public Nepali courier rate or delivery-time data
was found (see the open COD/delivery data item in `docs/phase-status.md`).

## Decision

1. **One cart per owner.** A signed-in buyer has one cart (`carts.user_id`, unique). A guest's
   cart is keyed by a random 256-bit token in the `tcn_cart` cookie (HttpOnly, SameSite=Strict,
   path `/api/v1`, 30 days); only its SHA-256 is stored. A token that matches no cart is never
   reused as a key: the server issues a fresh one.
2. **No prices in the cart.** Lines store offer and quantity only; every view reads live price,
   stock and availability, and flags lines that became `unavailable`, `out_of_stock` or
   `exceeds_stock`. Checkout is blocked until those are fixed. Limits: 10 per line, 30 lines.
3. **Merge on sign-in.** When a request carries both a session and a guest cart cookie, the guest
   cart is merged into the buyer's (quantities added, capped at stock and the per-line limit)
   and the guest cookie is cleared.
4. **One extra door through default deny.** `get_shopper` (in `auth/dependencies.py`) is the only
   dependency besides `get_current_user` that admits a request to a non-public route. With a
   session cookie it applies every signed-in check (token, CSRF, and the buyer role); without
   one, the request is a guest. `test_rbac.py` lists these routes in `GUEST_ROUTES` and checks
   each depends on `get_shopper`.
5. **CSRF for guests** without a CSRF cookie: the cart cookie is SameSite=Strict, request bodies
   must be JSON (FastAPI rejects form and text bodies with 422, tested), and PATCH and DELETE
   need a CORS preflight that only the web origin passes.
6. **Delivery estimate by district.** Sellers record a dispatch district
   (`seller_profiles.ships_from_district`). The seller's own days, fee and COD apply in their
   area; other zones add days and a surcharge (`checkout/locations.py`):

   | Zone (destination relative to seller) | Extra days | Surcharge | COD |
   | --- | --- | --- | --- |
   | Local: same district, or both in Kathmandu valley | +0 | Rs 0 | if seller offers it |
   | City: Terai and highway hub districts | +1 | Rs 50 | if seller offers it |
   | Hill: other road-connected districts | +2 | Rs 100 | if seller offers it |
   | Remote: 13 mountain districts with limited road access | +4 to +6 | Rs 250 | no |

   **These numbers are demo assumptions, not measured courier data.** They are kept in one table
   so they can be replaced if a real source is found, and the tests check only their shape
   (further never cheaper or faster) plus the worked examples.
7. **One shipment per seller.** The cart charges each seller's highest item fee once; the quote
   adds the area surcharge per shipment and gives Kathmandu calendar dates.
8. **Quote, not order.** `POST /checkout/quote` prices the cart for an address and lists payment
   options. Nothing is reserved or charged; `POST /checkout` with payment and escrow is Phase 3.

## Alternatives considered

- **Guest cart in browser storage only:** simpler, but the cart would vanish across devices on
  sign-in and the server could not check stock or price. Rejected.
- **Storing the price at add time:** lets the cart show "price changed", but risks charging a
  stale price. Live pricing is simpler and always correct; a price-change notice can come later.
- **Municipality-level zones:** more precise, but 753 local levels with no data to set them.
  District is the smallest unit the demo can justify.

## Consequences

- Guest carts are never cleaned up yet; a periodic job can delete carts idle for 30 days.
- The zone table must be explained honestly in the report as an assumption.
- Phase 3 checkout reuses the quote: the order snapshots the address and the quoted fees.
