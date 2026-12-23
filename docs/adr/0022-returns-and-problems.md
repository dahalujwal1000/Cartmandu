# ADR 0022: Returns and problems after delivery

- Status: Accepted (Phase 5)
- Date: 2026-12-10

## Context

The escrow state machine (ADR 0002, `docs/state-machines.md`) has had T19 to T25 since Phase 3:
a buyer asks to return a delivered order (T19) or reports a problem (T20); the seller refunds once
the item is back (T21), rejects with a reason (T22) or contests (T23); an admin settles disputes
(T24, T25). Guards (the return window from `completed_at`, the `item_received` fact), ledger
postings and notifications existed, but no route or page called T19 to T23, so AGENTS.md's Core
"refunds, disputes" could not be reached after delivery.

## Decision

1. **Policy (roadmap decision D5).** The window is `return_window_days` (7) from delivery, the
   same for returns and problem reports, and it is not restarted by a rejected return. Reasons:
   damaged, wrong item, not as described, items missing, something else (which needs at least 10
   characters of details). No change-of-mind returns. The return trip is arranged by the buyer and
   seller outside the app; courier integration is out of scope.
2. **One of each per order.** A buyer may send one return request and one problem report per
   order. After a rejected return they cannot return again, but can still report a problem within
   the same window. The reason and details are kept in `order_issues` (orders module): the
   order's state stays in escrow, and the issue rows only describe what the buyer said.
3. **Who decides.** The seller decides returns (Returns tab): refund once the item is back, reject
   with a note, or send to Cartmandu (an admin dispute). Admins can refund or reject any return
   the seller leaves waiting (Returns tab, audited as `return_refunded` / `return_rejected`).
   Problem reports and contested returns go to the existing Disputes tab with their origin.
4. **One place for the mapping.** `orders_service.decide_return` turns refund / reject / escalate
   into T21 / T22 / T23 for both the seller and admin services, and sends the gateway refund.
5. **Refunds.** Ledger: T21 takes back what the seller and platform were paid; the buyer gets what
   they paid; a coupon's share goes back to the promotion account (ADR 0015). Money: prepaid totals
   and COD deposits go back through `payments_service.refund_order` (at most one refund per order).
   The rest of a COD order (`total - deposit`) was paid in cash at the door, so the order page
   tells the buyer it is returned in cash when the item is collected.
6. **Idempotency.** Every request carries an `Idempotency-Key`; repeating it returns the same
   result and writes nothing new.

## Consequences

- No automatic escalation when a seller does not decide: admins see waiting returns, longest first,
  with a count on the overview. Since ADR 0042 the seller has a last day, and the return is marked
  late after it.
- The 7 days appear in the seller page copy; if `return_window_days` changes, that copy changes too.
- Return pickups by riders would need a new delivery task type: future work with courier
  integration.

## Tests

`apps/api/tests/integration/test_returns.py` (buyer, guest, window edges, double submit, seller and
admin decisions, prepaid and COD refunds, ledger invariants); web `orders.test.tsx` ("after
delivery"), `seller.test.tsx` ("seller returns"), `admin.test.tsx` ("returns").
