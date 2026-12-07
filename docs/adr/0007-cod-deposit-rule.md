# ADR 0007: COD deposit for high-risk orders

- Status: Accepted (Phase 3). Owner decision, 2026-12-07
- Date: 2026-12-07

## Context

AGENTS.md section 9.2 sets the COD payment step by risk level: low is plain COD, medium is COD
with OTP, high needs a deposit. It does not say how big the deposit is. ADR 0006 built the
deposit path in escrow (T1 then T5, `orders.deposit_paisa`) but left the amount open. The owner
asked for a rule on 2026-12-07.

No public data on Nepali COD refusal costs was found (see the open COD data item in
`docs/phase-status.md`), so this is a **policy choice for the demo, not a measured figure**.

## Decision

1. **Amount, per order (per seller):** the larger of the order's delivery fee and 10% of the
   order total, rounded up to the next Rs 10, at least Rs 100, and never more than the total.
   - The delivery fee floor means a refused parcel at least pays for the wasted trip.
   - The 10% share asks for a real commitment on expensive orders while most of the money is
     still cash at the door.
   - Rs 10 steps keep amounts easy to read; the Rs 100 minimum avoids trivial deposits.

   | Order (items + delivery) | Delivery fee | Deposit | Cash on delivery |
   | --- | --- | --- | --- |
   | Rs 2,100 | Rs 100 | Rs 210 | Rs 1,890 |
   | Rs 1,500 | Rs 250 (remote surcharge) | Rs 250 | Rs 1,250 |
   | Rs 500 | free | Rs 100 (minimum) | Rs 400 |
   | Rs 10,000 | Rs 100 | Rs 1,000 | Rs 9,000 |

2. **One payment per checkout.** The deposits of every order in the checkout are paid together
   through eSewa or Khalti (the buyer picks), like a prepaid payment (ADR 0006).
   `payments.purpose = deposit`, `order_id` null. Verifying it runs T5 for each order.
3. **No gateway, no high-risk COD.** If no online gateway is switched on, the COD option is
   shown as unavailable with reason `deposit_unavailable`, so the buyer is never asked for a
   deposit they cannot pay.
4. **Shown before the buyer commits.** The quote's COD option carries `deposit_paisa`; the
   review step shows the deposit, the cash still due, and a gateway choice. `POST /checkout`
   needs `deposit_method` when a deposit applies (400 `deposit_method_required`, checked before
   anything is written).
5. **Refunds.** Cancelling after the deposit is paid refunds it from escrow (T10b). On delivery
   the rider collects the total minus the deposit (T13, ADR 0002).
6. **Settings:** `COD_DEPOSIT_BPS=1000`, `COD_DEPOSIT_MIN_PAISA=10000`,
   `COD_DEPOSIT_STEP_PAISA=1000`. The rule is a pure function, `checkout/deposit.py`.

## Effect today

The COD risk scorer arrives in Phase 4. Until then `cod_risk()` returns the documented fallback,
`medium`, so **no live order pays a deposit yet**. The tests force `high` to prove the whole path.

## Alternatives considered

- **Fixed amount (e.g. Rs 200):** simple, but too much for small orders and too little for
  expensive ones. Rejected.
- **Delivery fee only:** covers the trip but is zero for free-delivery sellers. Rejected.
- **Full prepayment for high risk:** strongest protection, but it removes the cash option that
  many Nepali buyers want. Rejected.
- **Deposit scaled by risk score:** needs the Phase 4 model and calibration. It can replace this
  rule later without changing the payment flow.
