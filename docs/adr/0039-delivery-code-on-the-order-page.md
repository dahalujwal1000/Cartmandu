# ADR 0039: The delivery code on the order page, where no SMS is sent

Status: accepted (2026-12-23). Takes up an alternative that ADR 0008 had rejected.

## Context

The project sends no real SMS (AGENTS.md: never text a real phone). In development the delivery code goes to the API log, and `make otp` shows it. A hosted demo runs in production mode, where a code must not be logged, so there it reached nobody. The rider could never enter it, and no order on the hosted demo could be completed.

ADR 0008 had turned down showing the code on the buyer's order page, because the code would have to be kept in a readable form, which AGENTS.md 8.4 forbids.

## Decision

**A setting.** `OTP_SENDER=order_page` sends nothing and lets the buyer open the code on the order page. `console` stays the default. Both hosted set-ups turn it on: `infra/railway/start.py` (unless the service sets its own `OTP_SENDER`) and `docker-compose.prod.yml` (`PROD_OTP_SENDER` overrides it).

**Nothing readable is stored.** The code that the buyer opens is not random but worked out from three things: the server's secret, the delivery, and how many new codes the rider has asked for. It is the method authenticator apps use (RFC 4226, `auth/totp.py`, the same function as two-step sign-in). `POST /orders/{id}/delivery-code` works it out, stores its hash in place of the old one and answers with the digits. A reload or a second phone shows the same digits, and a new code from the rider changes them.

**The rules at the door stay.** The code opens only for the order's own buyer or guest (404 for everyone else), only while the rider is there, and only until it expires. Opening it gives nobody more time, more tries or more new codes, and it changes no order state.

**Only on request.** The order says that its code is opened here and until when (`delivery_code_on_page`, `delivery_code_expires_at`), never the digits. The page fetches them when the buyer presses "Show my code" and keeps them in memory. The log says only that the code is on the page.

**The page notices by itself.** No message goes out, so an open order page looks again every 30 seconds while the parcel is on its way, and every 5 seconds while the rider is at the door. When the rider asks for a new code, the old digits disappear.

## Alternatives considered

- **Store the code encrypted.** It needs a column and a key, and whoever has the key can read it. Working the code out needs neither.
- **Keep the code in the server's memory.** It is lost on a restart, and two API workers do not share it.
- **Send it by email.** The hosted demo sends no real email, and a guest may not give an address.
- **Put the digits in the order's data.** They would travel with every read of the order, also when nobody needs them.

## Consequences

- An order on a hosted demo can be completed by its buyer and rider, without access to the logs.
- It proves a little less than an SMS: that the person at the door can open the buyer's order, not that they hold the phone in the delivery address. The recipient of a gift does not see the order, so the page asks the buyer to pass the code on.
- Someone with both the server's secret and the database could work out a code that is in use. That was so before: with the secret, all million codes can be tried against the stored hash at once.
- No migration and no new dependency. `OrderDetail` gained `delivery_code_on_page` and the rider's `otp` gained `on_order_page`.
- Phone sign-in codes still reach nobody on a hosted demo, and neither do password reset links where no mail catcher runs, as at Railway. Visitors there use an email address and a password.
