# Order and escrow state machines

Status: **Reviewed and approved by the owner (2026-12-06).** Changes need owner approval (AGENTS.md 17). Source of truth for the transition
allow-list implemented in `apps/api/app/modules/escrow/` in Phase 3. Any transition not listed in
the table below is illegal and returns HTTP 409 with problem details (`code: illegal_transition`).

## 1. Scope of one order

Checkout over a multi-seller cart creates one **checkout** and one **order per seller**. Each order
has its own state, its own escrow balance and its own delivery OTP. This keeps the escrow
invariant per order simple and lets one seller ship while another is still packing.

## 2. States

| State | Meaning | Owner (who acts next) |
| --- | --- | --- |
| `PLACED` | Order created, payment method chosen, not yet routed | system |
| `PAYMENT_PENDING` | Waiting for the gateway to confirm a prepaid payment or a COD deposit | buyer / gateway |
| `PAID_HELD` | Prepaid funds confirmed and held in escrow | seller |
| `COD_PENDING` | COD order accepted (deposit paid if high risk), waiting for seller to ship | seller |
| `SHIPPED` | Handed to rider | rider |
| `DELIVERED_AWAITING_OTP` | Rider at the door, OTP issued to buyer | rider (enters OTP) |
| `COMPLETED` | OTP verified; escrow released to seller or COD cash recorded | buyer (may raise return/dispute in window) |
| `FAILED_DELIVERY` | Delivery attempt failed, reason recorded | seller / admin |
| `RETURN_REQUESTED` | Buyer asked to return within the return window | seller / admin |
| `DISPUTED` | Admin decision needed (OTP lockout, contested return, buyer complaint) | admin |
| `REFUNDED` | Buyer refunded. **Terminal** | none |
| `CANCELLED` | Cancelled before any money was captured, or COD order abandoned. **Terminal** | none |

`REFUNDED` and `CANCELLED` are the only terminal states. `COMPLETED` is terminal once the return
window closes (enforced by the time check on its outgoing transitions, not by a separate state).

## 3. Diagram

```mermaid
stateDiagram-v2
    [*] --> PLACED
    PLACED --> PAYMENT_PENDING: prepaid or COD deposit
    PLACED --> COD_PENDING: COD (low/medium risk)
    PLACED --> CANCELLED

    PAYMENT_PENDING --> PAID_HELD: prepaid confirmed
    PAYMENT_PENDING --> COD_PENDING: deposit confirmed
    PAYMENT_PENDING --> CANCELLED: failed / timed out / buyer cancels

    PAID_HELD --> SHIPPED
    PAID_HELD --> REFUNDED: cancelled before shipping
    COD_PENDING --> SHIPPED
    COD_PENDING --> CANCELLED: no deposit held
    COD_PENDING --> REFUNDED: deposit held

    SHIPPED --> DELIVERED_AWAITING_OTP
    SHIPPED --> FAILED_DELIVERY

    DELIVERED_AWAITING_OTP --> COMPLETED: OTP verified
    DELIVERED_AWAITING_OTP --> FAILED_DELIVERY: buyer unavailable / refused
    DELIVERED_AWAITING_OTP --> DISPUTED: OTP attempts exhausted

    FAILED_DELIVERY --> SHIPPED: re-attempt
    FAILED_DELIVERY --> REFUNDED: prepaid or deposit
    FAILED_DELIVERY --> CANCELLED: COD, no deposit

    COMPLETED --> RETURN_REQUESTED: within window
    COMPLETED --> DISPUTED: within window

    RETURN_REQUESTED --> REFUNDED: return accepted, item received
    RETURN_REQUESTED --> COMPLETED: return rejected
    RETURN_REQUESTED --> DISPUTED: seller contests

    DISPUTED --> REFUNDED: admin rules for buyer
    DISPUTED --> COMPLETED: admin releases to seller

    REFUNDED --> [*]
    CANCELLED --> [*]
```

## 4. Transition allow-list

Roles: `buyer`, `seller` (owner of the order only), `rider` (assigned rider only), `admin`,
`system` (server-side job or verified gateway callback, never a user request).

| # | From | To | Allowed actor | Guard | Ledger effect (ADR 0002) |
| --- | --- | --- | --- | --- | --- |
| T1 | `PLACED` | `PAYMENT_PENDING` | system | method is eSewa/Khalti, or COD with risk `high` (deposit) | none |
| T2 | `PLACED` | `COD_PENDING` | system | method is COD and risk is `low` or `medium` (risk call falls back to `medium`) | none |
| T3 | `PLACED` | `CANCELLED` | buyer, admin | none | none |
| T4 | `PAYMENT_PENDING` | `PAID_HELD` | system | gateway payment verified server-side, amount matches | buyer -> escrow (order total) |
| T5 | `PAYMENT_PENDING` | `COD_PENDING` | system | deposit verified server-side | buyer -> escrow (deposit) |
| T6 | `PAYMENT_PENDING` | `CANCELLED` | buyer, system | gateway failure or payment timeout (30 min default) | none |
| T7 | `PAID_HELD` | `SHIPPED` | seller | stock reserved, rider assigned | none |
| T8 | `PAID_HELD` | `REFUNDED` | buyer, seller, admin, system | not yet shipped; system: last day to send is over | escrow -> buyer (full) |
| T9 | `COD_PENDING` | `SHIPPED` | seller | rider assigned | none |
| T10 | `COD_PENDING` | `CANCELLED` | buyer, seller, admin, system | no deposit held; system: last day to send is over | none |
| T10b | `COD_PENDING` | `REFUNDED` | buyer, seller, admin, system | deposit held in escrow; system: last day to send is over | escrow -> buyer (deposit) |
| T11 | `SHIPPED` | `DELIVERED_AWAITING_OTP` | rider | rider at address; OTP generated and sent to buyer, or opened by them on the order page (ADR 0039) | none |
| T12 | `SHIPPED` | `FAILED_DELIVERY` | rider | reason code required | none |
| T13 | `DELIVERED_AWAITING_OTP` | `COMPLETED` | rider | OTP hash matches, not expired, attempts < 5; COD cash collected flag set for COD | prepaid: escrow -> seller + platform. COD: buyer -> cod_collected, then cod_collected -> seller + platform (deposit from escrow counted toward total) |
| T14 | `DELIVERED_AWAITING_OTP` | `FAILED_DELIVERY` | rider | reason code required; `problem_found` when the buyer opened the parcel and it was not right (ADR 0044) | none |
| T15 | `DELIVERED_AWAITING_OTP` | `DISPUTED` | system | 5th wrong OTP or expiry after re-issue limit | none |
| T16 | `FAILED_DELIVERY` | `SHIPPED` | seller, admin | attempts < 3 | none |
| T17 | `FAILED_DELIVERY` | `REFUNDED` | seller, admin, system | funds held in escrow (prepaid or deposit) | escrow -> buyer (held amount) |
| T18 | `FAILED_DELIVERY` | `CANCELLED` | seller, admin, system | nothing held in escrow | none |
| T19 | `COMPLETED` | `RETURN_REQUESTED` | buyer | within return window (7 days default) | none |
| T20 | `COMPLETED` | `DISPUTED` | buyer | within return window | none |
| T21 | `RETURN_REQUESTED` | `REFUNDED` | seller, admin | item received back | seller -> buyer, platform -> buyer (commission reversed) |
| T22 | `RETURN_REQUESTED` | `COMPLETED` | seller, admin | rejection reason required | none |
| T23 | `RETURN_REQUESTED` | `DISPUTED` | seller | reason required | none |
| T24 | `DISPUTED` | `REFUNDED` | admin | decision note required | if escrow holds funds: escrow -> buyer; else seller -> buyer and platform -> buyer |
| T25 | `DISPUTED` | `COMPLETED` | admin | decision note required | if escrow holds funds: release as T13; else none |

A seller who accepts a return changes no state: `RETURN_REQUESTED` goes on until the item is back
(T21). The seller's last days for a return (ADR 0042) change none either, they only call Cartmandu in.

`CANCELLED` always means no money was captured; any path that holds money ends in `COMPLETED`
or `REFUNDED`.

### The last day to send (ADR 0041)

`orders.ship_by` is a Kathmandu date: the longest delivery time the seller promises, at least 2 days
after the order. A failed delivery (T12, T14) moves it to 3 days later. It matters only in
`PAID_HELD`, `COD_PENDING` and `FAILED_DELIVERY`, while the parcel is with the seller. Once that day
is over, the job `app/jobs/ship_deadline.py` ends the order (T8, T10, T10b, T17 or T18) with the
reason `not_sent_in_time` or `not_sent_again`. Orders from before this rule have no last day and are
never ended this way.

## 5. Rules that apply to every transition

1. Only `modules/escrow/service.py` changes order state or writes ledger entries.
2. Every transition writes an `order_events` audit row: order, actor user id, actor role, from, to,
   reason, request id, timestamp (UTC).
3. A transition and its ledger entries commit in one database transaction, or neither does.
4. Each transition call carries an idempotency key. Repeating the same key returns the first result
   and writes nothing new.
5. Concurrency: the order row is locked (`SELECT ... FOR UPDATE`) during a transition and read again
   once the lock is held, so two riders or two callbacks cannot both move it.
6. The COD risk score only selects T1 or T2. It never changes the delivery steps.

## 6. Delivery OTP sub-machine

| State | Next | Trigger |
| --- | --- | --- |
| `ISSUED` | `VERIFIED` | correct code before expiry (moves order via T13) |
| `ISSUED` | `ISSUED` (attempts + 1) | wrong code, attempts < 5 |
| `ISSUED` | `EXPIRED` | 10 minutes pass |
| `ISSUED` / `EXPIRED` | `ISSUED` (new code) | rider requests re-issue, re-issues < 3 (allowed before expiry too; ADR 0008) |
| `ISSUED` / `EXPIRED` | `LOCKED` | 5th wrong attempt, or re-issue limit hit (moves order via T15) |

Codes are 6 digits from `secrets`, stored only as a hash, sent to the console or a local mail
catcher in development. Where no SMS is sent, the buyer opens the code on the order page: it is then
worked out from the server's secret, and still only its hash is stored (ADR 0039). Wrong attempts are counted per delivery attempt across re-issues, so a new
code does not reset the count (ADR 0008).

The buyer opens the parcel with the rider before giving the code. While they say on the order page
that something is wrong, the code is not shown, checked or sent again, and a try does not count. It
ends when the rider has the parcel back (T14), or when the buyer says it is fine after all. That is
not a state of the code or of the order (ADR 0044).

## 7. Phase 1 design review (AGENTS.md 12.4)

| Check | Result |
| --- | --- |
| Every state has an owner and at least one exit | Pass. All non-terminal states have an exit; `REFUNDED` and `CANCELLED` are terminal by design |
| Every transition has a role that may trigger it | Pass. See the "Allowed actor" column |
| Illegal transitions are defined | Pass. Anything absent from section 4 is rejected with 409 |
| Every path that captures money ends with escrow at zero | Pass. Each path through `PAID_HELD` or a deposit ends in T13/T25 (release) or T8/T10b/T17/T24 (refund) |

### Decisions confirmed by the owner (2026-12-06)

1. Return window: 7 days (config value).
2. Platform commission: 5% (500 basis points, config value). Placeholder for demo numbers only; not
   a business claim.
3. A buyer may cancel at `PAID_HELD` without seller approval until the order is shipped (T8).
4. Added transitions T5 (`PAYMENT_PENDING -> COD_PENDING`, high-risk COD deposit) and T10b
   (`COD_PENDING -> REFUNDED`, cancel after deposit) are accepted.

### Changed on 2026-12-23, under the owner's general go for improvements

Not looked at one by one by the owner yet. No state and no transition is new, only who may trigger
them: the system may use T8, T10 and T10b after the last day to send, and the seller may use T17 and
T18 (ADR 0041).
