# ADR 0041: A last day to send an order

Status: accepted (2026-12-23). It changes the order state machine, under the owner's general go for improvements of that day.

## Context

A seller could leave a paid order lying for ever. Nothing told them it was waiting, and the money stayed in escrow until the buyer thought of cancelling. A seller who had run out of something could not say so either: the state machine allowed them to cancel, but no page or route did.

## Decision

**Every new order has a last day to send it** (`orders.ship_by`, a Kathmandu date): the longest delivery time the seller promises on that listing, and at least two days (`SHIP_MIN_DAYS`). The extra days that a far district takes on the road are not the seller's, so they do not count. After a failed delivery the seller has three more days to send it again (`RESHIP_DAYS`).

**A reminder.** From 08:00 on the day before, the seller gets one message per order and last day. In the panel the order that must leave first is at the top, each with its day, and the overview says how many must leave today.

**After that day the order ends by itself.** A job (`SHIP_DEADLINE_MINUTES`) cancels it, or refunds it if escrow holds money for it (T8, T10, T10b, T17, T18), sends the refund through the gateway and puts the items back on sale. Escrow checks the day again in the same transaction, so the system cannot end an order early, and an order that leaves at the last moment stays sent.

**A parcel that leaves late comes late, and the buyer reads so (2026-12-29).** For a buyer nearby the last day to send is often the last day the parcel was promised for. The deadline stays as it is: it decides when an order ends, and a shorter one would end orders that could still be kept. Instead the order page says next to the last day that a parcel sent only then also comes later. As soon as the promised days cannot be kept any more, the order and the lookup carry `expected_now`: the days counted from the day it left, or from today while it waits, with the days on the road of its district and at least until the next day. Once these have passed too, only "late" is left. `earliest_date` and `latest_date` never change, because the shop's record (ADR 0043) is measured by them.

**A seller can say they cannot send it.** `POST /seller/orders/{id}/cancel` takes a reason: sold out, damaged, cannot deliver there, or their own words. The buyer gets everything back at once. What is sold out gets a stock of 0 instead of going back on sale. It works after a failed delivery too, so the seller joined T17 and T18.

**Both sides read why.** The order page names the last day and what the buyer gets back, and later the reason. The buyer's message says that the seller could not send it, not only "refunded". Both ways count in the shop's record (ADR 0043), except when the parcel had already been to the buyer's door.

**Older orders are left alone.** They have no last day and are never ended by the job.

## Alternatives considered

- **Only a button for the buyer.** It exists: an order can be cancelled until it leaves. It needs a buyer who comes back and notices.
- **Hours instead of days.** Nobody packs by the hour. A day that ends at midnight in Kathmandu is something both sides can plan with.
- **Let an admin decide each case.** There is nothing to judge: the parcel never left, so the money is the buyer's.
- **Charge the seller.** No real money moves here, and the rate on the shop's page already costs them buyers.

## Consequences

- A shop that closes for a holiday has to raise its delivery days or hide its products first.
- An order placed for a demonstration and left alone is cancelled after its last day. `SHIP_DEADLINE_MINUTES=0` turns that off.
- A same-day promise still leaves two days before the order ends, so it can be late (the order page says so, with new days) without being cancelled yet.
- One migration (`b4d6f8a0c2e4`, one nullable column). `OrderDetail` and `SellerOrder` gained `ship_by`, `SellerOrder` gained `can_cancel`, the dashboard's order counts gained `last_day`, and a notification can carry `ship_by`.
