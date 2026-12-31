# ADR 0018: Hybrid recommender with a popularity fallback

- Status: Accepted (Phase 4)
- Date: 2026-12-09

## Context

AGENTS.md 9.2 asks for a hybrid recommender: TF-IDF content similarity plus SVD or item-based
collaborative filtering, mixed by a weight `alpha` tuned on validation data, and compared with a
popularity baseline on Precision@10, Recall@10, NDCG@10 and RMSE. 9.3 defines
`POST /v1/recommend`, 9.4 asks for a reason with each item, and 9.5 asks the API to fall back to
the popularity list for the category if the call takes more than 300 ms. The success measure
(AGENTS.md 1) is Precision@10 and Recall@10 above the popularity baseline.

The shop has no real shoppers yet. The Amazon Reviews 2023 subset in the data plan (data source
row 1) is about products Cartmandu does not sell, so a model trained on it could not recommend
anything in this shop.

## Decision

1. **Data.** The real catalogue (695 products, data sources 6 and 8) with synthetic shoppers
   generated from written rules (`docs/ml/synthetic-shoppers.md`). The rules use only
   subcategory, brand, price and a hidden appeal per product, never product text, so the text
   model gets no head start. Subcategories that go together (phone, then phone case) are a
   pattern only behaviour reveals. 15% of products launch partway through, as sellers keep adding
   products. Results carry the synthetic-data label.
2. **Model.** Item-based collaborative filtering (cosine over the shopper-by-product matrix,
   shrunk when few shoppers touched both products) mixed with TF-IDF cosine similarity. Item-based
   was chosen over SVD because its reasons are direct ("chosen with X") and it is cheap at this
   size. Views count 1, cart 2, purchases 3. `alpha` and the shrinkage are tuned on validation
   NDCG@10. RMSE is reported for star ratings with an item-neighbour model against a bias
   baseline.
3. **Split.** Event time, 70/15/15. Tuning predicts the validation window from the first 70%;
   test predicts the last 15% from the first 85%, with the chosen settings. The served model
   learns from every event.
4. **Two baselines.** Plain popularity (AGENTS.md) and popularity within the shopper's own
   subcategories, which is what the API's fallback serves, so the report shows how good the
   fallback is.
5. **Reasons.** Each product's reason is the product in the shopper's history that contributed
   most to its score; whichever vote (behaviour or text) contributed more names the reason:
   `chosen_together` or `similar`. Behaviour includes views, so the wording is "often chosen
   with", not "bought with".
6. **Privacy.** The API sends the recommender product slugs and kinds of touch, never who the
   shopper is. Recently viewed products are kept in the browser (at most 20) and sent with the
   request; the server stores no browsing history.
7. **API.** `GET /products/{slug}/recommendations` (public; seeds on the product) and
   `GET /recommendations` (guests and buyers, through `get_shopper`; seeds on recent orders, cart
   and recently viewed). Model picks are kept only if the product is live and in stock; the list
   is topped up from the fallback.
8. **Fallback (R27).** On no answer within 300 ms, an error or an answer that does not parse:
   best sellers of the shopper's categories (units ordered in the last 90 days, newest first among
   equals), then best sellers overall, then the newest product of each category that is not in the
   row yet (since 2026-12-23; before, simply the newest products), with `fallback: true` and a
   logged warning. Fallback items say why ("More in Footwear", "Popular on Cartmandu", "New on
   Cartmandu") and never claim to be personal.
9. **Web.** "You may also like" under every product page and "Picked for you" on the home page,
   shown only once the list holds something personal (otherwise it would repeat New arrivals).
   Sellers, riders and admins are not asked.

## Consequences

- On the test window the hybrid beats both baselines (P@10 0.083 against 0.074 for the fallback
  and 0.012 for plain popularity) and does so on all five extra generated datasets. Against
  behaviour alone it ties on ranking (within noise) and adds the ability to recommend products
  nobody has touched yet. Star-rating RMSE does not improve on the bias baseline. The model card
  (`docs/ml/recommender.md`) reports all of this.
- Products created after training (new seller listings) are unknown to the model until the next
  `make train`, which reads the catalogue files, not the database. They still appear through the
  fallback.
- A real-data check of the same code on Amazon Reviews 2023 (data source row 1) is not done in
  1.0.0; it is listed as a follow-up in the model card.

## Note, 2026-12-31

Version 1.1.0 was trained in the same way on all 759 products. The figures above are those of 1.0.0;
the model card has the new ones. The decision stays.
