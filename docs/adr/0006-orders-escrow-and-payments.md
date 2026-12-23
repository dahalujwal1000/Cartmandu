# ADR 0006: Orders, escrow and payments (Phase 3, slice 1)

- Status: Accepted (Phase 3). ERD changes confirmed by the owner 2026-12-07
- Date: 2026-12-07

## Context

Phase 3 turns the checkout quote (ADR 0005) into real orders. The state machine
(`docs/state-machines.md`) and the double-entry ledger (ADR 0002) were approved in Phase 1, but
building them raised questions those documents leave open: which module owns the tables, when
stock is held, how a payment that covers several sellers maps to orders, and what the ledger
invariant means for an account that represents the outside world. This ADR records the answers.
No real money is involved: payments are mock or sandbox only (AGENTS.md rule 1).

## Decision

1. **Escrow owns the order tables.** `checkouts`, `orders`, `order_items`, `order_events` and
   `ledger_entries` live in `app/modules/escrow/models.py`, because escrow is the only code
   allowed to change order state or write the ledger. `orders` serves the buyer's read views and
   cancel button through `escrow.service`, which re-exports the types other modules may use
   (`__all__`). `tests/unit/test_module_boundaries.py` enforces this: a module may import another
   module's `service`, never its repository or models.
2. **One allow-list, tested against the document.** `escrow/machine.py` holds the 26 rows of
   `state-machines.md` section 4 (T1 to T25 plus T10b). `test_state_machine.py` parses the table
   from the markdown and fails if code and document differ, then checks every unlisted move is
   illegal. `transition()` runs, in order: lock the order row, idempotency check, allow-list
   lookup (409 `illegal_transition`), actor and ownership check (403 `transition_forbidden`),
   reason check (400 `reason_required`), guard check (409 `transition_guard_failed`), ledger
   postings, status change, stock release, audit event.
3. **Stock is reserved at placement** (row locks taken in offer id order, so two checkouts cannot
   deadlock) and released on every move to `CANCELLED` or `REFUNDED` before shipping (T3, T6,
   T8, T10, T10b, T17, T18). Returned goods (T21, T24) are not restocked automatically; the
   seller decides.
4. **Payments are per checkout.** One eSewa or Khalti payment covers every seller's order in the
   checkout, so `payments.checkout_id` is required and `payments.order_id` is null for prepaid
   payments and COD deposits (ADR 0007); it is kept for per-order refunds. Verifying the payment runs T4 for each
   order still in `PAYMENT_PENDING`; a failed payment runs T6. A gateway transaction id can be
   used once (partial unique index). A payment that succeeds after the orders were cancelled is
   kept as `completed` and flagged `paid_after_cancel_refund_due`; the gateway refund arrives
   with the sandbox adapters.
5. **Ledger invariant, made precise.** The `buyer` account stands for money outside the platform,
   so its balance (credits minus debits) is always zero or negative: a buyer can never get back
   more than they paid. `escrow` and `platform` never go negative, `cod_collected` is zero
   whenever no posting is in progress, a `CANCELLED` order has no entries, and escrow is empty in
   every terminal state. `escrow.service.invariant_violations()` checks all of this and the
   seeded random-walk tests call it after every step.
   Since 2026-12-23 the rules are pure functions in `escrow/invariants.py`, and `escrow/books.py` runs
   them over all orders once a day (`LEDGER_CHECK_HOURS`). It reads orders and entries in one
   statement, so an order that changes meanwhile is never seen half. Each result is a row in
   `ledger_checks`; admins see it under Money check. The check never corrects anything.
6. **Consolidated legs.** Some postings credit one account twice (a return refunds both the
   seller's and the platform's share to the buyer). Legs are summed per account and direction
   before writing, which satisfies `unique(idempotency_key, account, direction)` from ADR 0002.
7. **Commission** is 500 basis points, rounded half up, taken when escrow is released (T13, T22,
   T25). The return window is 7 days. Both are settings (`PLATFORM_COMMISSION_BPS`,
   `RETURN_WINDOW_DAYS`).
8. **COD risk is a stub until Phase 4.** `checkout.service.cod_risk()` returns `medium` with
   `risk_fallback = true`, so every COD order goes straight to `COD_PENDING` (T2). The deposit
   path for high-risk orders (T1 then T5, `deposit_paisa`) is built and tested; the amount rule
   is ADR 0007.
9. **Guests.** Guest checkout creates a `users` row with `is_guest = true`. The checkout stores
   the SHA-256 of the guest cart cookie (`guest_token_hash`), so a guest sees the orders placed
   from that browser and nothing else.
10. **Order numbers.** Checkouts get a number from an identity column starting at 1001; an order
    is `CM-{checkout number:06d}-{position}`, e.g. `CM-001001-1`.
11. **Idempotency.** `POST /checkout` and `POST /orders/{id}/cancel` require an
    `Idempotency-Key` header. Replaying a key returns the first result; reusing it for a
    different cart is 409 `idempotency_key_reused`. `POST /checkout` also takes
    `expected_total_paisa` and answers 409 `price_changed` if the price moved after the review.
12. **Payment modes.** `ESEWA_MODE` and `KHALTI_MODE` are `off`, `mock` or `sandbox`. `mock`
    sends the buyer to a local mock pay page and is refused when `APP_ENV=production`.
    `sandbox` counts as unavailable until the sandbox adapters land (slice 3). With the default
    `off`, only cash on delivery is offered.

## Alternatives considered

- **Orders module owns the tables and calls escrow for money only.** That splits the
  state change and its ledger posting across two modules, so one could happen without the other.
  Rejected.
- **One payment per order.** Simpler to map, but the buyer would pay several times for one
  basket. Rejected.
- **Reserving stock at payment.** A COD order has no payment step, and a prepaid buyer could
  pay for stock someone else took. Rejected.
- **Property-based tests with Hypothesis.** Hypothesis is not installed (AGENTS.md asks before
  adding major dependencies), so 12 seeded random walks with a fixed `random.Random(seed)` cover
  the same ground reproducibly. Hypothesis can replace them if the owner approves it.

## Consequences

- The ERD changes: `checkouts` gains `number` and `guest_token_hash`; `payments` is linked to the
  checkout; `orders` gains risk and delivery date columns.
- Until the payment timeout job (T6 by `system`) is built, an abandoned prepaid order stays in
  `PAYMENT_PENDING` holding stock. The buyer can still cancel it.
