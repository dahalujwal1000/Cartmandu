# ADR 0020: Demand forecaster and restock alerts, as a daily batch

- Status: Accepted (Phase 4)
- Date: 2026-12-09

## Context

AGENTS.md 9.2 asks for a demand forecaster that gives sellers restock alerts, judged on MAE
against a seasonal naive baseline (the same weekday last week). 9.3 defines `POST /v1/forecast`.
9.5 says forecasting is a batch: if the ML service is down, show the last known value and raise
no alert. The data plan (data source row 4) pairs synthetic seller sales with the UCI Online
Retail II dataset, so the method can also be checked on real sales.

The shop has no sales history yet, and the demo database has almost none: on 2026-12-09 two of
1,292 listings had any recent sales. A model cannot be trained on that, so it is trained on
synthetic daily sales of the real catalogue and checked on the real retail data.

## Decision

1. **Data.** Synthetic daily units for the 695 catalogue products over two years
   (`docs/ml/synthetic-sales.md`): a usual level per product, weekday pattern with Saturday
   highest, a festival season (Dashain and Tihar) that comes 11 days earlier in the second year,
   a yearly trend per product, short promotions, products launched partway through, and
   negative binomial noise. Real check: daily units of the 300 best-selling products in Online
   Retail II (CC BY 4.0, 2009-12 to 2011-12), cancellations and non-product lines removed.
2. **Split and evaluation.** Calendar days 70/15/15. From an origin every 7 days in a window,
   each method forecasts the next 14 days using only sales before the origin; MAE and RMSE are
   in units per product-day, plus bias (mean forecast minus mean actual).
3. **Candidates.** Seasonal naive (baseline); damped Holt-Winters with a weekly season (one set
   of smoothing constants for all products, chosen from 72 on validation MAE); a random forest
   that forecasts each of the 14 days directly from the last 14 days, weekday averages, the
   time of year and how far ahead, with a log-target option (chosen on validation MAE); and the
   same forest with a validation-learned factor that removes its bias.
4. **What is served.** Between the two methods whose forecasts are right on average
   (Holt-Winters and the corrected forest), whichever has the lower validation MAE. On the
   synthetic shop that is **Holt-Winters** (1.165 against 1.175). The uncorrected forest has
   the lowest MAE but forecasts about 16% too low on the test window, which would mean running
   out of stock; it is reported, not served.
5. **Restock rule.** Safety stock = 1.65 × standard deviation of the last 28 days × √lead time
   (about a 95% service level). Reorder point = forecast demand over the lead time + safety
   stock. A listing needs restocking when stock is below the reorder point; the suggested order
   brings stock up to the whole 14-day forecast plus safety stock. Lead time 7 days, a setting.
6. **Batch.** The API runs it once a day (and `make forecast`): for each active listing it sends
   the daily units since the listing went on sale (at most 365 days, Kathmandu calendar,
   excluding cancelled and refunded orders) and its stock, and stores one row per listing in
   `demand_forecasts` (daily forecast, reorder point, order-up-to level, model version). The
   seller page compares the stored levels with today's stock, so restocking clears the alert
   at once without waiting for the next run.
7. **Fallback (R27).** If the forecaster is off, slow (2 s), errors or answers oddly (wrong
   length, negative or non-finite values, a reorder point below the forecast), the listing keeps
   its last forecast. A forecast older than 36 hours is shown as "from an earlier run" and
   raises no alert. A listing with no forecast shows last week's sales and no alert.
8. **Seller page.** `GET /seller/restock` lists active listings, those to restock first, with
   stock, units sold in the last 7 days, forecast units over 14 days, days of cover and how many
   to order. The seller panel shows a Restock tab with the alert count, and the overview links
   to it.
9. **Model metrics for admins.** `GET /admin/models` reads `GET /v1/models` from the ML service
   (1 s) and returns each model's test metrics next to its baseline's; the admin Models page
   shows them with the synthetic-data label. If the service is down the page says so.

## Consequences

- On the synthetic test window every method beats the baseline (MAE: naive 1.917, Holt-Winters
  1.490, forest 1.421, corrected forest 1.552), and all three do on five more generated datasets.
- On the real retail data the same code also beats the baseline (MAE: naive 36.2, Holt-Winters
  29.8, forest 25.4, corrected forest 30.0). There the corrected forest would have been chosen on
  validation, and on test it is slightly worse than Holt-Winters on MAE but better on RMSE and
  bias. The choice between them is close; neither wins everywhere.
- Correcting the forest's bias costs MAE: a forecast that is right on average is not the one
  with the smallest absolute error when sales are bursty. For restocking, being right on average
  matters more, so the served method is picked among unbiased ones.
- Forecasts follow each listing's own past. They cannot foresee a festival rush or promotion the
  listing has not lived through (a listing under a year old has never seen Dashain), and they
  know nothing about a seller's planned sales.
- In the demo database almost every listing forecasts zero, so the restock page is mostly
  "about 0 in the next 14 days" until there are more orders. The web and API tests cover the
  alert cases.
