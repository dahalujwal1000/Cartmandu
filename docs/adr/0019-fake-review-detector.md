# ADR 0019: Fake-review detector, checked after publishing

- Status: Accepted (Phase 4)
- Date: 2026-12-09

## Context

AGENTS.md 9.2 asks for a fake-review detector: TF-IDF text features plus reviewer-behaviour
features (burst posting, duplicate text, rating deviation), compared with TF-IDF and logistic
regression on precision, recall and F1. 9.3 defines `POST /v1/review-fraud` returning a score and
flags. 9.5 says the check is asynchronous: if the ML service is down, the review is published as
normal and queued for a re-check. The success measure (AGENTS.md 1) is F1 on a held-out test set.

Reviews are already verified-purchase only (ADR 0014), so a fake here is not a stranger's review:
it is a real order placed to earn the right to post, usually by a ring of accounts working for
or against a seller.

The data plan named the Deceptive Opinion Spam corpus (data source row 3). Its page now returns
404 and its license could not be confirmed (sources disagree between CC0 and CC BY-NC-SA), and it
contains hotel reviews written without any reviewer history, so it could not train the behaviour
half of the model anyway. The documented fallback, synthetic fake reviews, is used instead.

## Decision

1. **Data.** Synthetic reviews of the real catalogue (`docs/ml/synthetic-reviews.md`): 10,000
   genuine reviews and 80 ring campaigns (60 promoting the ring's own seller, 20 attacking a
   rival). Half of the campaigns are careful: old accounts, spread over 25 days, wording copied
   from genuine reviews. Romanized Nepali phrases appear at the same rate in every kind of
   review, so the model cannot learn that writing Nepali looks suspicious.
2. **Model.** One logistic regression over TF-IDF words and word pairs plus eight standardised
   behaviour features (character n-grams are used only to measure duplicate text): account age (log), reviews by this account in the last 24 hours, distance from the
   product's average rating, highest similarity to the last 50 reviews of the same seller's
   products, days since delivery (log), share of the account's reviews about this seller,
   extreme rating, length (log). `C` is chosen on validation PR-AUC; the flagging threshold is
   the one with the best validation F1. The baseline gets the same threshold rule.
3. **Split.** Posting time, 70/15/15. Every feature uses only what was known when the review was
   posted.
4. **Reasons.** Each behaviour feature's push (z-score × weight) above 0.5 log-odds becomes a
   flag, and the text part's push becomes "Wording like known fake reviews"; at most three, the
   strongest first, and only when the review is flagged. Flags are codes; the API drops codes it
   does not know and the web app words them in English and Nepali.
5. **When it runs.** Never during the request. A new or edited review is published at once and
   left unchecked. A background job in the API (every 30 seconds, `REVIEW_CHECK_SECONDS`; once by
   hand with `make check-reviews`) sends unchecked reviews to the detector with a 2-second
   timeout. Rows are taken with `FOR UPDATE SKIP LOCKED`, so two API workers never check the same
   review.
6. **What a flag does.** A flagged review becomes `held`: not listed and not counted in the
   rating, until an admin publishes it or removes it (`hidden`). The author still sees it, with a
   note. An edit clears the check and any earlier admin decision, so changed words are checked
   again; a held review whose edit passes goes back to published.
7. **Fallback (R27).** If the detector is off, slow, errors or answers oddly, the review stays
   published and unchecked, its attempt count goes up and a warning is logged; on a timeout the
   round stops and the rest wait for the next one. The service being down can never hide a
   review.
8. **Admin.** `GET /admin/reviews` lists held reviews, longest waiting first, with the score and
   flags. `POST /admin/reviews/{id}/decision` publishes or removes; removing needs a reason.
   Both go to the audit log with the score, flags and model version. The overview counts held
   reviews.
9. **New columns.** `reviews.seller_id` and `delivered_at` (from the completed order that made
   the purchase verified, set when the review is written), the detector's `fraud_score`,
   `fraud_flags`, `fraud_model`, `fraud_checked_at`, `fraud_attempts`, and `moderated_at`;
   status gains `held`. Migration `c4e8a2f6b1d3`.

## Consequences

- On the test window the detector beats the baseline on every metric (F1 0.858 against 0.800,
  PR-AUC 0.950 against 0.844) and on all four metrics in five of five extra generated datasets.
  The gain is on careful rings: their recall goes from 0.31 to 0.48 here. Careless rings are
  caught by both. The model card (`docs/ml/review-fraud.md`) reports this and the failure cases.
- A held review is hidden until a person looks. With a false-positive rate of about 0.1% of
  genuine reviews on the test window this is a small queue, but it is real buyers' words held
  back, so the admin page says the flags are signs, not proof.
- Reviews written before this migration have no seller or delivery time. Days since delivery is
  then sent as unknown and pushes neither way; with no seller there is nothing to compare the
  text with, so duplicate text and seller share count as zero, which leans towards genuine.
- The detector learns from synthetic rings. A real ring that behaves differently (for example,
  ages its accounts and writes original text) would pass. Removals by admins could become
  labelled data for a later version; that is not built.
