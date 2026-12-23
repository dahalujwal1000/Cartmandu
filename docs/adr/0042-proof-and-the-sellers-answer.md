# ADR 0042: Proof, the seller's answer and a last day for a return

Status: accepted (2026-12-23), under the owner's general go for improvements of that day. The order states and the ledger are unchanged.

## Context

A buyer could say that an item arrived damaged, but not show it. The seller could refund, reject or pass it on, with nothing in between: there was no way to say "yes, send it back like this". Nothing happened when a seller did not answer (ADR 0022 left that to an admin who looks). In a dispute the seller could only wait, although Cartmandu was deciding about their money.

## Decision

**Photos as proof.** A buyer, also a guest, can add up to three photos to a return or a report. The seller can add three to their side of a dispute. They go through the same checks as every photo (ADR 0023): decoded, written again as WebP, without the place where they were taken.

**Only the people of that order see them.** The files lie apart from listing photos, where the public photo route cannot reach them. Whoever may read the order gets links that open one photo and stop working after one to two hours. The link is signed with the server's key, like a delivery code, so nobody can make one.

**The seller accepts first.** Accepting takes a note that the buyer reads: how the item goes back. The money moves when the item is there, as before (T21). A seller who accepted can no longer reject, because the buyer is sending the item back on their word. They can still pass it to Cartmandu.

**A last day.** The seller has 3 days to answer (`RETURN_ANSWER_DAYS`) and, after accepting, 7 days to get the item back and refund it (`RETURN_COLLECT_DAYS`). Days end at midnight in Kathmandu. After that the return is marked late for everyone, and Cartmandu steps in. The seller can still act until an admin has decided.

**The seller's side, once.** While Cartmandu decides, the seller can write what happened from their side, with photos. Once, so that a decision is not made on something that changes.

**Everyone reads the same record**: what the buyer sent, how the item goes back, and the seller's side, each with its date.

## Alternatives considered

- **Refund by itself after the last day.** That is right for an order that was never sent (ADR 0041), because there is nothing to judge. Here the buyer has the item, so somebody has to look.
- **A new order state for "accepted".** The money and what may happen next stay the same, only the promise is new. A state would touch the ledger rules for no gain.
- **Photos through a route that checks the sign-in.** A plain `<img>` sends the cookie, so it would work for people with an account. The same cookie rules would then have to hold for guests, sellers and admins on one more route. A link that expires is one rule for all.
- **Require photos.** An item can be missing, and not everyone can take a photo. The form says that photos help.

## Consequences

- Photos of a case stay as long as the order. Uploads that are never sent go after a day, with the other unused uploads.
- A link that somebody passes on can be opened by others until it expires.
- The files need the same disk as other uploads. On a host without a volume they are lost at the next deploy.
- One migration (`c5e7a9b1d3f5`): `order_issues` gained `photos`, `accepted_at`, `accept_note`, `answer`, `answer_photos` and `answered_at`, and `media_files.purpose` the value `evidence`. Going back removes these photos' rows, not the files.
- An API client sees more in `issue` and `issues` (`photos`, `accepted_at`, `accept_note`, `answer`, `answer_by`, `late`), the new decision `accept`, `POST /orders/{id}/photos`, `POST /seller/orders/{id}/photos` and `POST /seller/disputes/{id}/answer`.

## Tests

`tests/integration/test_case_evidence.py` (who sees a photo, expired and changed links, accepting, last days, the seller's side), `tests/integration/test_returns.py`; web `src/tests/cases.test.tsx`.
