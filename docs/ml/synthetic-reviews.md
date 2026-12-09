# Synthetic reviews: the rules

> **Synthetic data: shows the method works, not real-world accuracy.**

`services/ml/training/synthetic/reviews.py` builds the training data for the fake-review
detector (`docs/ml/review-fraud.md`). The **products and sellers are real** (the 695-product
catalogue, data sources 6 and 8). The **reviews, reviewers and rings are made up**: the shop has
no reviews yet, and the public deceptive-review corpus (data source 3) could not be used (ADR
0019). The rules are assumptions chosen to be plausible and easy to read, not measurements. They
live in one dataclass, `ReviewRules`, and the report repeats them (`data.rules`).

## Genuine reviews

| Rule | Value |
| --- | --- |
| Volume | 10,000 reviews by 5,000 reviewers over 180 days, seed `42` |
| Which products | In proportion to a hidden appeal per product (log-normal, spread 1.0) |
| Stars | round(4.0 + quality + noise), clipped to 1 to 5; quality hidden per product (spread 0.7), noise spread 0.9 |
| Account age | Accounts made an exponential number of days before the period (mean 240) |
| Delivery to review | Exponential, mean 6 days |
| Text | An opener matching the stars, one or two things liked or disliked about the product's category (14 categories of phrases), sometimes a delivery note (35%) |
| Hard cases | 25% of 5-star reviews gush like an advert, sometimes with a "highly recommended" ending; 15% are a single short sentence |
| Romanized Nepali | A phrase such as "ekdam ramro" in 25% of reviews |

## Rings

| Rule | Value |
| --- | --- |
| Who | 4 of the 15 sellers run rings |
| Campaigns | 60 promoting the ring's own seller (4 or 5 stars), 20 attacking a rival seller (1 star) |
| Size | 4 to 10 accounts, each reviewing the same 1 to 3 products |
| Wording | One script per product per campaign; each account changes about 30% of its words (dropping or adding filler words) |
| Careless (half) | Accounts made 0 to 10 days before, all reviews within 2 days, written within hours of delivery, advert-style or abusive wording |
| Careful (half) | Old accounts (same ages as genuine reviewers), spread over 25 days, the usual delivery gap, wording built like a genuine review |
| Romanized Nepali | The same 25% as genuine reviews, so the language says nothing about honesty |

## What each review carries

Exactly the facts the API can compute when a review is posted (`app/review_fraud.py`
`ReviewFacts`): text, stars, account age, the account's reviews in the last 24 hours, the
product's average and number of ratings before it, days since delivery, the account's earlier
reviews and how many were about this seller, and the newest 50 reviews of the same seller's
products. Kind ("genuine", "promo", "attack") and careful are kept for the report only, never as
features.

## What the data looks like (seed 42)

11,124 reviews, 1,124 of them fake (10%). Split by posting time: 7,786 train (819 fake), 1,669
validation (162 fake), 1,669 test (143 fake). The careful attack campaigns happen to fall outside
the test window in this seed; the five extra seeds in the report cover them.

## What this data can and cannot show

- It can show that the pipeline (time split, features computed only from the past, threshold
  tuning, flags, async fallback) works, and that behaviour features help when the text alone is
  not enough (careful rings).
- Which model wins depends on these rules. Careless rings are easy for both models because their
  wording is unusual; careful rings are hard because their wording is not.
- Real rings change tactics, buy aged accounts, use many sellers and write original text. None
  of that is simulated, and real genuine reviews are more varied than 14 phrase banks.
