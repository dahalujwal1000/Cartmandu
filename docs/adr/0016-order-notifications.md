# ADR 0016: Order notifications

- Status: Accepted
- Date: 2026-12-13

## Context

R22 (Phase 3 slice 6) asks for notifications through a console or email stub. No real email or
SMS provider is used in the demo (AGENTS.md 8.4), and buyers, guests and sellers all need to
hear when an order changes.

## Decision

1. **New `notifications` module.** Escrow calls `order_changed` inside every transition, in the
   same transaction, so a change that rolls back leaves no notification (an outbox in the same
   database). Notifications never import escrow; escrow passes plain values.
2. **Who hears what** is a table from transition id to message, one for the buyer and one for
   the seller (`notifications/service.py`). Nobody is told about their own action. Sellers hear
   of an order only once it is theirs to ship (T2, T4, T5), never while it waits for payment.
   Riders and admins are not notified: their work queues already show what to do.
3. **Delivery.** After the transaction commits, a stub writes one log line per message: by email
   if the person has an email, otherwise by SMS to their phone (guests). The address is masked
   outside development. A failing stub is logged and never undoes the order change. `make
   notifications` shows the latest lines.
4. **In the app.** Buyers and sellers get a header bell with the unread count (checked every
   minute) and a page listing their notifications, newest first; opening one marks it read and
   goes to the order. Everyone sees only their own (404 otherwise).
5. **Wording lives in the web app** (English and Nepali): the row stores a message key such as
   `buyer.order_shipped` and the order number, never contact details or codes. Delivery codes
   are still sent only by the delivery module.

## Consequences

- Migration `a7e1c5b9d3f4`. Orders that existed before it have no notifications.
- No sent_at column: the stub delivers on commit. A real provider would add a sender that
  records delivery and retries, reading the same rows.
- Notification preferences stay a Nice item.
