# ADR 0044: Open the parcel with the rider before the code

Status: accepted (2026-12-24). The owner chose it from a comparison with real shops. The order states and the ledger are unchanged.

## Context

The code at the door releases the money. Until now the page told buyers to take the parcel first and then give the code. They saw what was inside only after the seller had been paid, and had to ask for a return. A buyer who opened it at the door and found the wrong shoes could only refuse. That was recorded as "buyer refused the parcel" and counted against the buyer: a higher cash-on-delivery risk, so perhaps a deposit next time.

Flipkart calls this "open box delivery" and offers it for some products. Here every order already has a code that works like that promise, so it can hold for all of them.

## Decision

**The parcel is opened first.** When the rider is there, the order page lists what has to be in the parcel. Only then come the cash and the code. The rider's page starts with the same step.

**"Something is wrong" stops the code.** The buyer picks one of four problems (wrong item, damaged, incomplete, not as described) and may add a sentence. From that moment the code is not shown, not accepted and not sent again. A wrong code typed meanwhile does not count.

**The rider reads it within five seconds** and has one button: the parcel is back. That is transition T14 as before, with the reason `problem_found: wrong_item`. The seller then has three days to send the right one, or the order is cancelled and paid back (ADR 0041).

**The buyer can take it back** as long as the rider is there.

**It is the shop's doing.** Such a failed delivery does not count against the buyer's cash-on-delivery risk (ADR 0017). If the order then ends without a delivery, it counts in the shop's record as given back (ADR 0043).

**The rider can record it too**, for a buyer who cannot open the order page. If the buyer has already said something, that counts, whatever reason the rider picks.

## Alternatives considered

- **A new order state "opened".** The money stays where it is and T14 already leads to the right next steps. A state would touch the ledger rules for no gain.
- **Let the buyer end the delivery alone.** The parcel would be on record as given back while it is still in the buyer's hands. The rider has to confirm that they have it.
- **Require photos.** The rider is waiting, and the parcel goes back to the seller, who sees it.
- **Only for expensive products.** The promise would need explaining on every page. Without exceptions it is one sentence.

## Limits

- A buyer can now refuse a parcel without a mark by naming a problem that is not there. The seller gets the parcel back unharmed and pays the trip. The number of attempts and the reason are on the admin's page of the case. No limit is set yet.
- What was wrong is not checked by anyone at the door.
- For a gift, the recipient stands at the door but the buyer has the page. The recipient tells them or asks the rider to record it.

## Consequences

- One migration (`b0d2f4a6c8e1`): `delivery_tasks` gained `problem`, `problem_note` and `problem_at`, and the failure reasons the value `problem_found`.
- New: `POST` and `DELETE /orders/{id}/door-problem`, `door_problem` on the buyer's and the seller's order, `problem` on the rider's task and in `POST /rider/tasks/{id}/failed`, and the message `parcel_given_back` for buyer and seller.

## Tests

`tests/integration/test_open_parcel.py`; web `src/tests/openParcel.test.tsx`, `src/tests/doorCode.test.tsx`.
