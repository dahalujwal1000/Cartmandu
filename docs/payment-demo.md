# Payment test record: eSewa and Khalti

What was tried, when, and what happened. No real money moves. **Simulated** means the shop's own test page
(`ESEWA_MODE=mock`) stood in for the provider. **Sandbox** means the provider's real test server answered. Only a
sandbox row may be called an eSewa or Khalti payment.

The tests run on a throwaway or local shop, never on the live site, where online payment is switched off. The Android app
offers cash on delivery only, so everything here is on the website.

## Results

| Date | Provider | Kind | Case | Result | Ledger check |
| --- | --- | --- | --- | --- | --- |
| 2026-12-08 | eSewa | Sandbox | Signed form, cancelling and the status check, tried by hand without completing a payment | Form accepted, a changed signature refused; a cancelled page reports `NOT_FOUND` ([ADR 0009](adr/0009-sandbox-gateways-timeout-and-refunds.md)) | Not run |
| 2026-12-30 | eSewa, Khalti | Simulated | Paid | Order "Paid · held safely", stock down by one | No problems |
| 2026-12-30 | eSewa, Khalti | Simulated | Paid, then cancelled before shipping | Order refunded in full, stock back | No problems |
| 2026-12-30 | eSewa, Khalti | Simulated | Cancelled on the payment page | Order cancelled, item back in the cart, stock back | No problems |
| 2026-12-30 | eSewa, Khalti | Simulated | Never finished (start time set back two hours) | Cancelled by the 30-minute check, buyer told, stock back | No problems |
| 2026-12-30 | eSewa | Simulated | The same payment reference used for a second order | Refused (409) | Not run separately |
| 2026-12-30 | eSewa | Sandbox | **Server not reachable** (it really was away) | After 10 seconds: "The payment service could not be reached. Try again in a moment." Order keeps waiting; after the time limit it is cancelled, stock back | No problems |
| 2026-12-30 | Khalti | Sandbox | No test key set | Khalti can't be chosen; no order is made | Not needed |
| open | eSewa | Sandbox | Paid | Needs eSewa's test server and a person (it asks for a captcha) | |
| open | eSewa | Sandbox | Cancelled and never finished, through the whole checkout | Needs eSewa's test server | |
| open | eSewa | Sandbox | Refund | Will be recorded as "by hand": eSewa documents no refund interface ([ADR 0009](adr/0009-sandbox-gateways-timeout-and-refunds.md)) | |
| open | Khalti | Sandbox | Paid, cancelled, never finished, refund | Needs a test key | |

| Simulated page | After paying | After cancelling |
| --- | --- | --- |
| ![Test payment page for eSewa that says no money moves](screenshots/payment-simulated-page.jpg) | ![Order marked as paid and held safely](screenshots/payment-paid-order.jpg) | ![Message that the payment was not completed](screenshots/payment-cancelled.jpg) |

## How to run the sandbox tests

1. **Key.** Sign up as a merchant at develop-admin.khalti.com. Put the test key into `KHALTI_SECRET_KEY` in `.env`. Never into
   the chat, a document or git. eSewa needs no key of your own.
2. **Setting.** `ESEWA_MODE=sandbox` and `KHALTI_MODE=sandbox` in `.env`, then `make up`.
3. **Is the server there?** `curl -m 15 https://rc-epay.esewa.com.np/` must answer. If it times out, write that down with
   the date and try later.
4. **Test accounts.** They are in the [README](../README.md#test-payments-sandbox-only). Use no account of your own.

For each provider, sign in as `buyer@example.com`, put one cheap item into the cart and choose the provider at checkout:

| Case | Do this | Expected |
| --- | --- | --- |
| Paid | Finish the payment with the test account | "Paid · held safely" |
| Cancelled | Press cancel on the provider's page | "Payment not completed", item back in the cart |
| Never finished | Close the provider's page and wait 30 minutes | Order cancelled by itself |
| Refund | Pay, then press **Cancel order** before it ships | Khalti: refunded. eSewa: "by hand" |

After each case run `make check-ledger`. It must report no problem orders. Then fill in a row above with the date, the kind,
what you saw and a picture without personal data. If something is different from "Expected", write down what happened; don't
repeat it until it passes.
