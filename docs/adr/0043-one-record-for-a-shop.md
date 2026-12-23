# ADR 0043: One record for a shop

Status: accepted (2026-12-23), under the owner's general go for improvements of that day. It replaces the two rates of ADR 0025.

## Context

A buyer who compares three sellers saw a price, "Verified" and nothing about how the seller does. The shop page had two rates, on time and cancelled, each of a different number of orders, and neither said anything about returns or bad reviews. An order that the buyer refused at the door counted as cancelled by the shop.

## Decision

**One number: how many of the shop's orders went well.** "93% of 48 orders went well." An order went well if it came by the promised day, the shop did not cancel it, it was not paid back because of a problem, and it was not rated 1 or 2 stars.

**The reasons stand below it**, as counts: late, cancelled or not sent in time, paid back, rated 1 or 2 stars. Each order counts once, for the first of these that is true, so the numbers add up.

**Which orders.** Those placed in the last 90 days that have ended. Orders that the buyer cancelled, did not pay for or did not accept at the door don't count for or against the shop. An order that needed a second trip to the door is not called late. A return or dispute that is still open waits for its decision.

**From 10 orders.** Below that the shop page says that there are too few, so one bad day never looks like a pattern. The seller sees their own count from the first order.

**Where it stands.** Beside the best offer and every seller's price on a product page, on the shop page, and on the seller's overview. Under 80% the words change to "Only 59% of 22 orders went well". The percentage is rounded down, so 100% means every order.

**The cheapest offer stays first.** The record informs, it does not sort. Changing the order would hide the lowest price, which is a promise of this shop.

## Alternatives considered

- **A score out of 100 with weights** for each part. Nobody can check it, and every weight would need a reason.
- **A badge ("Top seller").** It says less, and new shops look bad beside it without having done anything wrong.
- **Stored in a table and refreshed at night.** One grouped query for the sellers of a product is fast at this size. The jobs do not run on a sleeping host.

## Consequences

- `GET /shops/{slug}` has `record` and `record_from` instead of `cancellation_rate` and `on_time_rate`. An offer has `seller_record`. The seller's overview has `record` and `record_from`, and a seller's account their shop's address (`slug`).
- The catalogue cannot ask escrow (escrow builds on the catalogue), so the product route hands the records in.
- A product page makes two more database queries.

## Tests

`tests/integration/test_shop_record.py`; web `src/tests/shopRecord.test.tsx`.
