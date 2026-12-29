# ADR 0046: Guests find an order by its number and phone

Status: accepted (2026-12-24). The owner chose it from a comparison with real shops.

## Context

Someone who orders without an account sees the order only in the browser they ordered with (a cookie). With a new phone, or after clearing the browser, the order is out of reach until the rider calls. Real shops ask for the order number and the phone number.

These two are no secret here. The rider and the shop know both, order numbers count upwards, and the delivery code is what releases the money. Whoever finds an order this way must not be able to take the parcel or the money.

## Decision

**A page to look, not to act.** `/track` takes the order number and the mobile number of the delivery address. It shows the state, the expected days, the shop, the items and what happened when.

**What it leaves out.** The delivery code, prices, the name and address, reasons, and the order's internal id. For an order that is collected it says so, but not at which counter (2026-12-29). The page says that the code, cancelling and returns stay on the device used for ordering.

**The device keeps its key (2026-12-29).** Signing in used to move the guest's cart to the account and throw the key away, and the orders were out of reach on the very device they were placed on. Now a key that has orders stays, with an empty cart, and opens them again after signing out. The orders are not moved to the account: on a shared phone they would show somebody else's address and code.

**Only orders without an account.** A buyer with an account signs in, which works on every device and proves more than a phone number does.

**One answer for "no".** A wrong number, a wrong phone and an order from an account give the same 404, so nobody can learn which orders or phones exist.

**Guessing is slow.** After five wrong answers in 15 minutes the phone number, or the order number, is closed for the rest of that time, from any address. On top, one address may ask 20 times in 10 minutes. Right answers do not count, because people look at their own order again and again. Something that is no order number, such as `CM-001001` without the parcel's own `-1`, does not count either: it can find nothing. Both the website and the app say what is missing before they ask (2026-12-29).

## Alternatives considered

- **A code by SMS, then full access.** Better, but no SMS is sent in this project.
- **A secret link on the page after ordering.** People do not save such links, and it would hand full access to whoever sees it.
- **Orders from accounts too.** It would show more people's orders for no gain: those buyers can sign in.

## Consequences

- Somebody can close the lookup of a phone number for 15 minutes by asking wrongly five times. The order itself is not touched, and the ordering device still shows it.
- A guest who lost the device cannot read the code. They must be told by Cartmandu; the complaint page (ADR 0047) is the way to ask.
- New: `POST /orders/lookup`. No new table.

## Tests

`tests/integration/test_order_lookup.py`, `tests/integration/test_guest_orders_after_sign_in.py`; app `SessionTest.kt`; web `src/tests/trackOrder.test.tsx`.
