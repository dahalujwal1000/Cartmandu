# ADR 0014: Verified-purchase reviews and helpful votes

- Status: Accepted
- Date: 2026-12-11

## Context

R18 (AGENTS.md section 5, Phase 3 slice 6) asks for verified-purchase reviews with photos and
helpful votes. The fake-review detector (R25) comes in Phase 4 and must be able to act on them.

## Decision

1. **New `reviews` module** with `reviews` and `review_votes` tables. It reads other modules only
   through their services: `catalog.product_ref` (product id and every offer id) and
   `escrow.has_completed_purchase` (a COMPLETED order of this buyer containing one of the offers).
2. **Who.** Only a buyer whose order for the product is COMPLETED (delivery confirmed with the
   OTP) may review it; shipped, awaiting-OTP, cancelled or refunded orders do not count. One
   review per buyer per product (unique constraint). The author edits or deletes it; anyone
   else's review answers 404 (object-level check). Sellers, riders and admins do not review.
3. **Content.** Rating 1 to 5, optional headline (up to 120 characters), text 10 to 2,000
   characters. The author is shown as first name and last initial ("Maya G."), never the full
   name or email. Every listed review is a verified purchase by construction.
4. **Helpful votes.** One per buyer per review (unique constraint), not on one's own review;
   `helpful_count` is kept on the review and changed in the same transaction as the vote.
5. **Reading** is public: `GET /products/{slug}/reviews` gives the summary (count, average to one
   decimal, count per star) and a page sorted by most helpful or most recent, optionally one star
   rating only. `GET /products/{slug}/reviews/mine` tells a buyer whether they may review, their
   own review and which reviews they found helpful.
6. **Moderation hook.** A `status` column (`published`, `hidden`); hidden reviews are not listed
   or counted. Nothing hides reviews yet: Phase 4's detector (AGENTS.md 9.3: publish, then
   re-check asynchronously) and an admin action will.
7. **No photos yet.** The project has no file upload or object storage; adding one is its own
   decision (storage, size limits, image checks, attribution). Recorded as a gap.
8. **No seeded reviews.** Demo data has none, so the product page never shows invented reviews
   (PRODUCT.md); reviews appear only when demo buyers write them.
9. **How the size fits** (added 2026-12-23). A review keeps the size from the order (`size`) and may say
   `small`, `right` or `large` (`fit`); a product without sizes refuses it. `products.fit_counts` holds
   the answers of published reviews, written together with the rating, so the product page needs no
   second request and nothing jumps when it arrives. The page says something from three answers on
   (`catalog/fit.py`), and calls it mixed when no answer has more than half.

## Consequences

- Migration `e5b7a3d1c9f2`. Reviews keep products and users from being deleted (RESTRICT), like
  orders already do.
- The average shown under a product title and in the summary comes from published reviews only.
