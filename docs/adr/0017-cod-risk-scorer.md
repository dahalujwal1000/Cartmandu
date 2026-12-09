# ADR 0017: COD risk scorer at checkout

- Status: Accepted (Phase 4)
- Date: 2026-12-09

## Context

AGENTS.md 9.2 asks for a COD risk scorer (random forest against a logistic-regression baseline)
whose level picks the payment step, with plain-language reasons (9.4) and a fallback to medium
when the ML service fails (9.5). Until now the API gave every COD order the fallback. ADR 0007
built the deposit for high-risk orders and was waiting for this.

No public data on Nepali COD refusals was found, so the model is trained on synthetic orders made
by written rules (`docs/ml/synthetic-cod-orders.md`).

## Decision

1. **Where the score is used.** The checkout quote asks the scorer whenever every shipment can be
   paid in cash; placing the order asks again with the same facts. The level only sets the
   payment step: high adds the ADR 0007 deposit; low and medium are plain COD. Prepaid orders and
   remote districts (no COD) never call it.
2. **Features.** Ten facts known before payment (model card table): order value, units, furthest
   zone, account age, guest, phone verified by sign-in code, earlier completed and failed orders
   by the same account **or phone number** (the coupon rule's notion of a shopper, ADR 0015),
   address warnings, and night (22:00 to 05:59 Kathmandu). They live in one file,
   `services/ml/app/cod_risk.py`, used by training and serving, so they cannot drift.
3. **Thresholds from validation data** under two written goals: medium maximises F2 (catch risky
   orders; a code at the door is cheap), high is where the calibrated failure rate reaches 50%
   (ask a deposit only when the order itself is more likely to fail than not).
4. **Reasons from the model.** Occlusion against a typical trusted order: each feature in turn is
   set back to that order's value and the fall in score is its contribution. Up to three, with a
   minimum effect. Guests get one combined reason for guest, account age and phone.
5. **The API keeps the answer** on each order: `risk_level`, `risk_fallback`, and new columns
   `risk_score`, `risk_reasons` (codes) and `risk_model` (artifact version), for the admin queue
   and the report. The buyer sees reasons only when a deposit is asked, as translated codes,
   never the score. Admins see them on flagged orders.
6. **Fallback.** 500 ms timeout (`ML_TIMEOUT_MS`); off, slow, down, no model loaded, or an answer
   out of shape all mean medium, `risk_fallback = true`, and a logged warning. Unknown reason
   codes are dropped so the web app only ever gets codes it can translate. The client uses the
   standard library (`app/core/ml.py`), so no new API dependency.
7. **Serving.** The ML service loads the newest artifact of each model at start-up from a
   read-only folder (`make train` builds them; joblib, so only files this project built). With no
   artifact, `POST /v1/cod-risk` answers 503 and the API falls back.
8. **Low and medium look the same to the buyer.** AGENTS.md 9.2 describes low as plain COD and
   medium as COD with an OTP. In this build every delivery is already confirmed with the buyer's
   code, because escrow only releases money on it (docs/state-machines.md, T13). Making low-risk
   orders skip the code would weaken escrow for most orders, so the code stays for all. **Owner
   to confirm.**

## Consequences

- A high-risk score now asks real (sandbox) deposits; with no gateway switched on, COD is shown
  as unavailable for those orders (ADR 0007), so `ESEWA_MODE` matters more in demos.
- The e2e buy-flow test runs with `ML_SERVICE_URL` empty, so it always takes the fallback and
  never depends on a trained model; the scorer has its own unit and integration tests.
- Retraining on outcomes from a period when high-risk buyers paid deposits would understate their
  risk (feedback loop, model card "Limits").
- Results are on synthetic data and say nothing about real buyers.
