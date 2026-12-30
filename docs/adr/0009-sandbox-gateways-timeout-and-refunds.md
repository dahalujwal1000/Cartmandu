# ADR 0009: eSewa and Khalti sandbox adapters, payment timeout and refunds (Phase 3, slice 3)

- Status: Accepted (Phase 3); amended 2026-12-22
- Date: 2026-12-08

## Context

ADR 0006 built payments around a `PaymentGateway` protocol with a mock adapter, and left three
things for this slice: talking to the real eSewa and Khalti test servers, cancelling orders
nobody pays for (T6 after 30 minutes, `docs/state-machines.md`), and giving money back when an
order is cancelled after it was paid. No real money is involved: only the providers' sandbox
servers and the mock adapter are used (AGENTS.md rule 1), and no production key or merchant id
is in any file.

Sources, read 2026-12-08: eSewa ePay v2 (developer.esewa.com.np, "Epay" page) and Khalti
KPG-2 (docs.khalti.com, "Web Checkout" and "Refund"). Where the docs and the UAT server
disagreed, the server's behaviour is recorded below and pinned in tests.

## Decision

1. **No new dependency.** Gateway calls use a small client over the standard library's
   `urllib` (`payments/http.py`): HTTPS only, a timeout (`GATEWAY_TIMEOUT_SECONDS`, default 10),
   JSON in and out. A 4xx answer is returned to the adapter, which knows what it means; a 5xx,
   a network error or a non-JSON body raises `GatewayUnavailable`.
2. **The result always comes from a server-to-server check.** Query parameters on the return URL
   are passed to the adapter but never trusted on their own:
   - eSewa: the status-check API (`rc.esewa.com.np/api/epay/transaction/status/`) for the
     transaction. The signed `data` parameter eSewa adds on success is decoded and its
     signature checked, and the outcome is stored next to the payment for audit, but only the
     status check decides. `COMPLETE` captures; `CANCELED`, `FULL_REFUND` and `PARTIAL_REFUND`
     fail; `PENDING`, `AMBIGUOUS` and anything new mean wait.
   - Khalti: the lookup API for the `pidx` stored when the payment started (from
     `raw_response.initiation`), not the `pidx` in the return URL. `Completed` captures;
     `Expired`, `User canceled` and `Refunded` fail; `Pending` and `Initiated` mean wait. A 401
     (wrong key) counts as unreachable, not as a failed payment.
3. **What the eSewa UAT server actually does** (checked by hand on 2026-12-08):
   - The example signatures printed in the docs do not match the docs' own UAT key. A signature
     made as the docs describe (HMAC-SHA256, Base64, over `total_amount,transaction_uuid,
     product_code`) is accepted (HTTP 302 to the payment page), and a changed one is refused
     with `ES104 Invalid payload signature`. The unit test pins a server-accepted value.
   - A second form with a `transaction_uuid` eSewa has already seen is refused with "Duplicate
     transaction UUID". So when the page is started again (a retried "Place order"), the payment
     uses a new id: the payment id first, then `<id>-2`, `<id>-3`. All of them are kept in
     `raw_response.initiation.transaction_uuids`, and a check looks at the latest five, newest
     first, so a page paid in an older tab is still found.
   - A page the buyer opened and left reports `PENDING`. A page the buyer cancelled ("Cancel
     payment", then "yes, cancel it!") reports `NOT_FOUND` and sends them to the failure URL.
     So `NOT_FOUND` only counts as cancelled when the buyer came back through the failure URL
     (`?result=failed`), and then only for the newest page: an older page that merely reports
     `PENDING` does not keep the order open.
4. **Khalti needs the merchant's own test key.** Khalti publishes no shared sandbox key; each
   merchant signs up at develop-admin.khalti.com. Until `KHALTI_SECRET_KEY` holds a real test key
   (empty or the `.env.example` placeholder counts as missing), Khalti in sandbox mode is shown
   as unavailable at checkout. The adapter is tested against recorded answers from the docs,
   not against the live sandbox.
5. **Payment timeout (T6).** A sweep runs every `PAYMENT_SWEEP_SECONDS` (default 60; 0 turns it
   off) in a background thread of the API process, and on demand with `make expire-payments`.
   For each payment still open after `PAYMENT_TIMEOUT_MINUTES` (30) it asks the gateway once
   more. A completed payment is captured as usual. Otherwise every order still in
   `PAYMENT_PENDING` is cancelled with reason `payment_timeout` and its stock released, but the
   payment stays open: it is checked again every 10 minutes for 24 hours, so a payment that
   lands late is still found and refunded. After 24 hours it is marked failed (`abandoned`).
   Rows are locked with `SKIP LOCKED`, so two sweeps (or a sweep and a returning buyer) never
   handle the same payment at once.
6. **Refunds.** When a paid order is cancelled (T8, or T10b for a COD deposit), or a payment
   arrives for orders that were already cancelled (`paid_after_cancel_refund_due`), a refund
   row is written and committed first, then the gateway is asked. So a crash in between leaves
   a record to retry, never a refund nobody knows about.
   - Khalti: the merchant refund API, full or partial (amount in paisa). Khalti's docs do not
     name the HTTP method; the adapter uses POST.
   - eSewa documents no merchant refund API, so its refunds are recorded as `manual` (made from
     the merchant portal).
   - Mock: completed at once.
   - A gateway that cannot be reached leaves the refund `refund_retry`, and the sweep tries it
     again. A refund the gateway refuses is `failed` and needs a person.
   The order page shows the refund's state in words: sent, being sent, made by hand, or failed.
   - Since 2026-12-23 an admin's refund (T17, T24) is sent this way too; until then only the ledger
     changed. The sweep also looks at orders refunded in the last 7 days and sends the refund when
     none was ever recorded, for example because the server stopped in between.
7. **Gateway down at checkout.** If the payment cannot be started, `POST /checkout` answers 503
   `payment_gateway_unavailable` and rolls back: no order, no held stock, the cart is kept.
   `POST /payments/{id}/confirm` answers the same 503 and changes nothing.
8. **No ERD change.** The Khalti `pidx`, the eSewa attempt ids and the link from a refund to the
   payment it refunds (`refund_of`) live in the existing `payments.raw_response` JSON column.
9. **Web.** Gateways send the buyer back to `/checkout/payment/{payment id}`, which confirms
   with the API and then shows the placed order, a failure in plain words, "check again" while
   the gateway has not decided, or a note that a late payment is being refunded. In mock mode
   the buyer goes to `/pay/mock`, which only returns to this app's own payment page (no open
   redirect).

## Alternatives considered

- **`httpx` or a provider SDK.** Adds a dependency for three calls (AGENTS.md asks before major
  dependencies). Rejected for now; the `HttpClient` protocol makes a swap easy.
- **Trusting eSewa's signed `data` parameter.** It is signed with the merchant key, but the
  status check is a server-to-server answer that also covers buyers who never come back (the
  sweep has no `data` to read). Kept as a cross-check only.
- **Failing the payment at the timeout.** Simpler, but a payment that lands at minute 31 would
  be taken and never matched to anything. Rejected: the payment stays open for 24 hours.
- **New columns for `pidx` and refund links.** Cleaner to query, but needs an ERD change for
  data only the payments module reads. Rejected while the JSON column is enough.

## Consequences and limits

- A real eSewa payment cannot be driven by automated tests: the UAT login page has a
  reCAPTCHA. The signature, the form, the cancel path and the status check were checked live;
  a completed payment is checked by hand with eSewa's published test account.
- If a buyer pays in an older eSewa tab after cancelling the newest page, the payment is
  already marked failed and the sweep no longer looks at it. eSewa has no API to cancel the
  older page. This is rare (it needs two open payment pages) and would show up in the
  merchant statement.
- Khalti is untested against the live sandbox until a test key is added to `.env`.

## Amendment (2026-12-22): unpaid orders

- **The items go back in the cart.** When an unpaid order is cancelled (T6: the payment failed, was
  cancelled, or timed out), its items return to the cart they came from, in the same transaction.
  A line the buyer added again stays as it is, the usual limits hold, and withdrawn offers stay
  out. A buyer who cancels the order themselves gets nothing back in the cart. The answer to
  `/confirm` lists what was ordered and how much of it is in the cart now (`unpaid_items`), so
  the page names what did not come back (2026-12-23).
- **Pay later.** `POST /orders/{id}/pay` leads back to the payment while the 30 minutes last. It
  is the same payment for every order placed together, and the time does not start again.
- **Nobody pays twice.** The gateway is asked first. If the money already arrived (the buyer paid
  but never came back), the answer is the shop's own result page, which captures it. A gateway
  that cannot be reached gives 503 and changes nothing.
- Orders carry an optional `payment_due` (amount, method, `pay_by`) while they can still be paid.
