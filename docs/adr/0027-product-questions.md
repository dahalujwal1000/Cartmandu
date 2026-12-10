# ADR 0027: Product questions and answers

Status: accepted (2026-12-10, roadmap M7)

## Context

Shoppers had questions that a review cannot answer ("does it switch off by itself?") and no
way to ask the people selling the product.

## Decision

- **Module `questions`:**
  - `product_questions` (product, asker, body 5–500 characters, status `published|hidden`).
  - `product_answers` (question, author, `author_role` `seller|admin`, body 2–1000, status).
- **Asking:** any signed-in buyer can ask, through `POST /products/{slug}/questions`.
  - It is limited to 5 an hour per account.
  - Every seller with an offer on sale for the product gets a `seller.new_question`
    notification.
- **Answering:** `POST /questions/{id}/answers` is open to sellers with an offer on sale for
  the product, once each (409 `already_answered`), and to admins.
  - Answers show the shop's name, or "Cartmandu" for an admin.
  - The asker gets `buyer.question_answered`.
  - Another seller gets 403 `not_your_product`.
- **Lists:**
  - `GET /products/{slug}/questions` is public and shows answered questions first.
  - `GET /seller/questions` lists questions on what the seller has on sale, the ones they
    have not answered first.
- **Moderation:** `POST /admin/questions/{id}/hide` and `/admin/answers/{id}/hide` need a
  reason. They write an audit row (`question_hide`, `answer_hide`) with the product and the
  hidden text. Hidden posts stay in the database and drop out of every list. A hidden
  question cannot be answered.
- **Web:**
  - A Questions section under the reviews on the product page. Guests get a sign-in link;
    admins get a Hide button.
  - A seller panel Questions tab.
  - Both notification kinds can be muted outside the app (ADR 0024).
- The account export includes the shopper's questions.

## Consequences

- Questions are not checked automatically, unlike reviews. Admins hide what slips through,
  and the ask form warns against sharing phone numbers.
- A seller whose offer goes off sale loses the right to answer; their earlier answers stay.
