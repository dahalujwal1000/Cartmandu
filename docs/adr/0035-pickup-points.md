# ADR 0035: Pickup points

Status: accepted (2026-12-15; Nepal roadmap N13, decision D4)

## Context

Outside the Kathmandu valley, delivering to the door is slow and costs more, and many buyers already collect parcels from a courier counter in town. Cartmandu has no courier integration (out of scope, AGENTS.md section 4). Decision D4 chose a synthetic list of counters over skipping the feature.

## Decision

**The list.** A new `pickup` module owns the table `pickup_points` (name, district, address, opening hours, phone, active). Admins add and change points at `/admin/pickup-points`; every change is audited (`pickup_point_created`, `pickup_point_updated`). Points are hidden, never deleted. `make seed` adds twelve synthetic counters in twelve districts, most outside the valley. Their names, addresses and phone numbers are made up.

**Checkout.** `GET /pickup-points?district=` is public and lists active points, the buyer's district first. A point in another district is allowed, only listed later. The quote and the order take an optional `pickup_point_id`. With a point:
- each parcel's delivery estimate uses the point's district, since that is where the rider takes it;
- each parcel's delivery fee is lowered by `PICKUP_DISCOUNT_PAISA` (default Rs. 50), never below zero. A seller who already delivers free has nothing to lower;
- an unknown or hidden point is refused (422 `pickup_point_unavailable`).

The order's address snapshot keeps the point (`address.pickup_point`), so the buyer, the seller and the rider see the point as it was, even if an admin changes it later. The buyer's own address and phone stay on the order: the phone receives the SMS messages, and the address still feeds the COD risk check.

**Delivery.** Nothing in the escrow state machine changes. The rider's task shows the point, and "I have arrived" means the parcel is at the counter. That transition sends the buyer a `buyer.pickup_ready` SMS (stub) and the usual delivery code. The buyer gives the code at the counter, and for cash on delivery pays there. The counter stands in for the rider at the door: the rider (or counter staff on the rider's phone) enters the code, and escrow releases as for a door delivery.

**Words (2026-12-29).** Order texts were written for a rider at the door. Where that is wrong for a collected order there is a second text, `<key>_pickup`, in English and Nepali; `handover()` (website) and `Texts.handover` (app) choose it. Lists and the lookup of ADR 0046 don't carry the address, so they say `pickup: true` or `false`. The app can meet an older server that doesn't say it; then it uses `<key>_any`, which fits both.

**Money.** The discount is a lower delivery fee on the order, so the ledger is unchanged: the buyer pays less delivery and the seller's delivery income is lower by the same amount.

## Consequences

- One new table and migration (`a2c4e6f8b0d1`); one new setting.
- How long a parcel waits at a counter, and returns of uncollected parcels, are not modelled. An uncollected parcel follows the existing failed-delivery path (the rider records it, T12).
- Real courier counters later would replace the admin list with a courier's API. Checkout and the order snapshot would stay as they are.
