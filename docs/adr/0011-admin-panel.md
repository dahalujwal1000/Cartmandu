# ADR 0011: Admin panel: seller verification, disputes, failed deliveries and the audit log (Phase 3, slice 5)

- Status: Accepted (Phase 3)
- Date: 2026-12-08

## Context

R21 asks for an admin who verifies sellers, handles flagged orders and leaves an audit trail.
Two kinds of order already wait for a person with no screen to act from: orders in `DISPUTED`
after five wrong delivery codes (T15, ADR 0008), and orders in `FAILED_DELIVERY` after the
seller's third and last attempt (T16 refuses a fourth). The state machine already lists the
admin's moves (T17, T18, T24, T25); the ERD already planned `audit_logs`. ADR 0010 left one
question open: what rejecting a seller does to the listings they already have.

## Decision

1. **An `admin` module** with its own router under `/admin`, admins only, 60 requests a minute.
   It owns one table, `audit_logs`, and reads and changes everything else through the other
   modules' services (users, catalog, escrow, delivery, orders). Money moves only through
   escrow transitions, as everywhere else.
2. **The audit log** has one row per admin decision: actor, action, entity (seller or order),
   details as JSON (the decision, the reason, amounts held, listings hidden; no contact
   details) and the request id. A database trigger makes it append-only, like the ledger and
   order events (ADR 0002). Decisions that move money also store the request's
   Idempotency-Key in a unique column, so a retried request finds the first decision and
   changes nothing.
3. **Seller verification.** The queue lists sellers by status, oldest application first, with
   their business details and listing counts. Verify is one click. Reject needs a reason, which
   is stored for the seller. Rejecting, or revoking a verification, **hides every listing the
   seller has** (`is_active = false`), answering ADR 0010's open question: a marketplace that
   calls itself trusted should not keep selling for a seller it refused. Orders already placed
   carry on: their money is in escrow either way. Verifying again does not show the listings;
   the seller chooses what to put back on sale (they can, once verified). The same decision
   twice is a no-op with no audit row.
4. **Disputes.** Each case shows how it started (code locked at the door, a buyer dispute after
   delivery, a contested return), the items, who is involved, the money held and the delivery
   facts (attempts, rider, wrong codes, resends), and both outcomes in rupees before the admin
   chooses: refund the buyer (T24) or release to the seller after commission (T25). A reason is
   required (5 to 500 characters).
5. **COD disputed at the door.** Releasing a cash-on-delivery order that never completed used to
   release only what escrow held (the deposit, often zero), because the doorstep cash never
   reached the ledger. T25 now requires the admin to confirm the rider has the cash, records it
   (`cod_collected`) and releases it with the deposit, as T13 would have. Refunding such an
   order returns only what was held, since no cash was recorded as taken.
6. **Orders to review** lists failed deliveries (flagged "no attempts left" after the third)
   and high-risk COD orders still on their way. An admin closes a failed delivery with a reason:
   a refund of the held money (T17) or, with nothing held, a cancellation (T18); both put the
   stock back. High-risk orders are shown to watch only; no action is offered.
7. **Web.** An admin signs in to `/admin`: tabs for Overview, Sellers, Disputes, Orders to
   review and Audit log, with counts of what waits. Decisions open inline, show the amounts in
   words, and keep one idempotency key per form, so a retry after a dropped connection acts
   once.
8. **Demo data.** The seed adds `admin@example.com` and two synthetic applications with no
   listings, so the verification queue is not empty in a demo.

## Alternatives considered

- **Keep a rejected seller's listings on sale without the badge.** Today's behaviour before this
  slice. Rejected: buyers would keep paying a seller the platform refused.
- **Re-show listings automatically when a seller is verified again.** Would bring back listings
  the seller may have stopped selling. Rejected; the seller turns them on.
- **A separate `admin_actions` table per kind of decision.** More tables for the same three
  fields; one log with JSON details is easier to read in order and to filter.
- **Let an admin create riders from the panel.** Useful, but not needed for R21; riders come from
  the seed for now.

## Consequences and limits

- No notifications yet: the seller is not emailed the rejection reason (slice 6).
- Buyers cannot open a dispute or a return from the web yet; the queue handles those orders
  when they exist (T20, T23).
- The audit log records admin decisions only; automatic transitions are in `order_events`.
