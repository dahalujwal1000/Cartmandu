# ADR 0008: Riders, delivery attempts and the delivery code (Phase 3, slice 2)

- Status: Accepted (Phase 3)
- Date: 2026-12-07

## Context

Escrow is released only after an OTP-verified delivery (AGENTS.md section 2). The state machine
(`docs/state-machines.md` T7 to T16) and the OTP defaults (AGENTS.md 8.4: 6 digits, hashed,
10 minutes, 5 attempts, then dispute) were approved in Phase 1. Building the rider flow raised
questions those leave open: who picks the rider, how the code reaches the buyer in a demo with
no SMS, what counts toward the attempt limit, and what a rider may see.

## Decision

1. **The `delivery` module owns `delivery_tasks` and `delivery_otps`.** One task is one attempt
   by one rider. Delivery never changes order state itself: it checks the facts (assigned rider,
   code verified, cash collected, attempts so far) and asks `escrow.service` for the transition
   in the same database transaction.
2. **Riders are assigned automatically when the seller ships.** The rider with the fewest open
   deliveries gets the parcel; ties go to the oldest rider account. There is no area matching
   or route planning (route optimisation is out of scope, AGENTS.md section 5). If no rider
   exists the seller gets 409 `no_rider_available` and nothing changes. Demo riders come from
   `make seed` (`rider1@example.com`, `rider2@example.com`); admins create riders in slice 5.
3. **Shipping is a seller action now.** `POST /seller/orders/{id}/ship` (Idempotency-Key) and
   `GET /seller/orders` start the `sellers` module early, because the rider flow needs them.
   The rest of the seller panel is slice 4.
4. **The code.**
   - 6 digits from `secrets`; only an HMAC-SHA256 is stored, keyed with the server secret and
     bound to the task id, so a leaked table cannot be brute-forced offline.
   - Issued when the rider taps "I have arrived" (T11), and sent only after that commits.
   - Valid for 10 minutes. The rider can ask for a new code up to 3 times while at the door,
     not only after expiry, because a lost SMS should not make the rider wait 10 minutes. The
     new code replaces the old one. A 4th request locks the code.
   - **5 wrong codes per attempt in total**, counted across re-issues (so a new code does not
     reset the count). The 5th wrong code locks it. A locked code moves the order to
     `DISPUTED` (T15) for an admin.
   - A wrong attempt is committed before the error is returned, and the code row is locked
     while it is checked, so parallel or repeated guesses cannot get around the limit.
5. **No SMS in this project.** The `console` sender writes the code to the API log in
   development and test only (`make otp` shows the latest codes); elsewhere it logs only that a
   code was sent. Tests use a fake sender. A real SMS gateway is out of scope (AGENTS.md rule:
   never text a real phone number).
6. **Cash on delivery.** The rider must tick "I collected Rs X in cash" before confirming; this
   is checked before the code, so a forgotten tick never costs an attempt. The amount is the
   order total minus any deposit (ADR 0007). A rider sees the address, landmark, phone, item
   names and the cash to collect, and no prices or totals (AGENTS.md 8.1).
7. **Failed attempts.** The rider records a reason: `not_home`, `refused`, `wrong_address`,
   `unreachable` or `other`, with an optional note (T12 before arrival, T14 at the door). The
   seller can send the parcel again up to 3 attempts in total (T16). After the third failure
   the order waits in `FAILED_DELIVERY` for an admin to refund or cancel it (T17, T18, slice 5).
8. **Rate limits.** Code checks 10 per minute per client; other rider calls 60 per minute.
9. **Logging.** The app's own `app.*` loggers now write to stderr (they were silent under
   uvicorn), and Alembic's logging setup no longer disables existing loggers.

## Alternatives considered

- **Seller picks the rider.** Closer to some marketplaces, but needs a rider directory in the
  seller panel and gives sellers data about riders. Automatic assignment is simpler and fair.
- **Showing the code on the buyer's order page.** Convenient for a demo, but it would need the
  code stored in a readable form, which AGENTS.md 8.4 forbids. (Since 2026-12-23 a hosted demo
  does show it, without storing it: ADR 0039.)
- **Resetting attempts with each new code.** Gives a guesser 5 tries per code (20 in total).
  Rejected.
- **Automatic refund after the third failed attempt.** Saves admin work, but some failures
  (wrong address) are better fixed by talking to the buyer. Left to the admin.

## Consequences

- New tables `delivery_tasks` and `delivery_otps` (migration `04e3f056cf4f`).
- Orders that fail delivery three times stay in `FAILED_DELIVERY` until the admin panel lands.
- Two riders created in the same transaction share a creation time, so the tie-break between
  them falls back to their ids. This only affects who gets the very first parcel.
