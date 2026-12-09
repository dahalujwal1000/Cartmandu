# Synthetic seller sales

> **Synthetic data: shows the method works, not real-world accuracy.**

Generator: `services/ml/training/synthetic/sales.py` (`SalesRules`, `generate`). Used by the
demand forecaster (`docs/ml/forecast.md`, ADR 0020). Seed 42 from `training/common/seeds.py`.

## Why synthetic

The shop has no sales history: the demo database has a handful of orders, and on 2026-12-09
only two of 1,292 listings had sold anything recently. The products and their categories are
real (the 695-product catalogue, data sources 6 and 8); only how many sell on each day is made
up. The forecaster is also checked on real sales from UCI Online Retail II (data source row 4).

## Rules

Every rule is a field of `SalesRules`; the training report repeats the values used.

| Rule | Value | Meaning |
| --- | --- | --- |
| Period | 730 days from 2025-01-01 | two years, so each product sees the festival season twice |
| Usual level | median 0.8 units a day, log-normal spread 1.0 | most products sell less than one a day; a few sell many |
| Weekday | Mon to Wed 0.95, Thu 1.0, Fri 1.1, Sat 1.25, Sun 1.0 | Saturday is Nepal's weekly holiday |
| Festival season | peak on day 285 (mid-October), width 14 days | Dashain and Tihar, a bell shape around the peak |
| Festival drift | −11 days in the second year | the lunar calendar moves the festivals, so "same date last year" is not enough |
| Festival lift | 0.3 (books) to 1.6 (clothes) per category | extra sales at the peak: 1.0 doubles them |
| Trend | normal, spread 0.3 log units a year, per product | some products grow, some fade |
| Promotions | 1.5% of product-days, +100% to +200% | short unannounced spikes |
| Launches | 10% of products start between day 60 and 120 days before the end | new listings with short histories |
| Noise | negative binomial, shape 2 | counts are bursty, many days are zero |

Expected units = level × trend × weekday × (1 + lift × festival) × promotion, zero before
launch; the day's count is drawn from a negative binomial with that mean.

## Limits

- The festival peak, its width and the category lifts are assumptions, not measurements of
  Nepali shopping. So are the weekday pattern and the promotion rate.
- Products are independent: no product steals sales from another, and no stock-outs hide
  demand (real sales stop when stock runs out; these do not).
- No price changes, no seller-wide sales, no delivery disruptions (strikes, floods).
- Because the data follows the same rules the models' features describe (weekday, time of
  year), results here flatter the method. The real retail check is the fairer test.
