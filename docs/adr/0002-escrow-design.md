# ADR 0002: Escrow-style ledger design

- Status: Accepted (approved by owner, 2026-12-06)
- Date: 2026-12-06

## Context

Buyers in Nepal often distrust prepaid online payment. The platform holds buyer money until an
OTP confirms delivery, then releases it to the seller. No real money moves: payments are sandbox or
mock. The design must still be correct enough that a test can prove money is never created or lost.

## Decision

### Double-entry, append-only ledger

Table `ledger_entries` (one row per leg):

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid | |
| `order_id` | uuid FK | every entry belongs to one order |
| `posting_id` | uuid | groups the legs of one business event; legs of a posting balance |
| `account` | enum | `buyer`, `escrow`, `seller`, `platform`, `cod_collected`, `promotion` (coupons, ADR 0015) |
| `direction` | enum | `debit` or `credit` |
| `amount_paisa` | bigint | `> 0`, check constraint |
| `reason` | text | e.g. `prepaid_captured`, `escrow_released`, `refund` |
| `idempotency_key` | text | unique together with `account` and `direction` within a posting |
| `created_at` | timestamptz | |

Rules:

1. Rows are never updated or deleted. A database trigger rejects `UPDATE` and `DELETE` on the table.
   Corrections are new reversing postings.
2. Balances are computed by summing entries: balance(account) = credits - debits. No stored balance
   is the source of truth (a cached view is allowed for dashboards).
3. Each posting is written by `escrow.service` inside the same transaction as the state transition
   that caused it (see `docs/state-machines.md`).
4. Each posting has an idempotency key. A unique index on `(idempotency_key, account, direction)`
   makes a repeated call a no-op that returns the original posting.

### Postings per event

Notation: `debit A / credit B, amount` moves value from A to B.

| Event (transition) | Legs |
| --- | --- |
| Prepaid captured (T4) | debit `buyer` / credit `escrow`, total |
| COD deposit captured (T5) | debit `buyer` / credit `escrow`, deposit |
| Prepaid release on OTP (T13, T25) | debit `escrow` total; credit `seller` total - commission; credit `platform` commission |
| COD completed (T13) | debit `buyer` / credit `cod_collected`, total - deposit; then debit `cod_collected` (total - deposit) and debit `escrow` (deposit); credit `seller` total - commission; credit `platform` commission |
| Refund from escrow (T8, T10b, T17, T24) | debit `escrow` / credit `buyer`, held amount |
| Refund after completion (T21, T24) | debit `seller` / credit `buyer`, seller share; debit `platform` / credit `buyer`, commission |

With a coupon (ADR 0015), each release also debits `promotion` by the order's discount, so
`total` in the release and commission is the full price before the discount.

Commission is `round_half_up(total * PLATFORM_COMMISSION_BPS / 10000)` in integer paisa. The
placeholder is 500 bps (5%) for demo data only.

A refund after completion can make a seller's balance negative. That is recorded honestly and is
netted against the seller's next payout in the payouts view.

### Invariants (tested after every state-machine test and in a property test)

1. For every posting and every order: sum of debits = sum of credits.
2. For every order in `COMPLETED`, `REFUNDED` or `CANCELLED`: escrow balance = 0.
3. For every order in `PAID_HELD`: escrow balance = order total. In `COD_PENDING` with a deposit:
   escrow balance = deposit.
4. No account other than `seller` may go negative. (Clarified in ADR 0006: `buyer` stands for money outside the
   platform and is always zero or negative; `escrow`, `platform` and `cod_collected` never go negative.)

### Payment gateway boundary

`modules/payments` exposes a `PaymentGateway` protocol with `initiate`, `verify` and `refund`.
Adapters: `cod`, `esewa_sandbox`, `khalti_sandbox`, and `mock` (used in tests and when a sandbox is
unreachable). A gateway callback never changes state directly: the payments module verifies the
payment server-side, then calls `escrow.service` with an idempotency key derived from the gateway
transaction id.

## Alternatives considered

- **Single `payment_status` column on orders**: simple, but cannot show where money is or prove
  that refunds and releases balance. Rejected.
- **Stored balance columns updated in place**: fast reads but easy to drift and impossible to audit.
  Rejected; balances are derived.
- **Event sourcing for the whole order**: more power than needed for 14 weeks. The order table keeps
  current state; the ledger and `order_events` keep history.

## Consequences

- Every money-moving feature (refunds, disputes, payouts) is expressed as postings, which makes the
  report's trust claims testable.
- The escrow module is the riskiest code and carries the 90% coverage floor.
- Changing account names or posting shapes later is a breaking change and needs a new ADR.
