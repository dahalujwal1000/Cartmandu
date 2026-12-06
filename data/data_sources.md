# Data sources

Every dataset must be listed here **before** it is used. Licenses below are **not yet verified**:
read each source's terms and fill in the License and Access date columns during Phase 1. If a
dataset cannot be used, record why and switch to the documented synthetic fallback.

| # | Name | URL | License (verified) | Access date | Rows used | Columns used | Purpose | Fallback |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Amazon Reviews (subset, e.g. 2018 or 2023 release) | https://amazon-reviews-2023.github.io/ | To verify | | | user, item, rating, text, timestamp | Recommender training and review text | Synthetic ratings over own catalogue |
| 2 | MovieLens (small) | https://grouplens.org/datasets/movielens/ | To verify | | | user, item, rating, timestamp | Recommender benchmark check only | None needed (benchmark only) |
| 3 | Deceptive Opinion Spam Corpus (Ott et al.) | https://myleott.com/op-spam.html | To verify | | | text, label | Fake-review detector | Synthetic fake reviews from documented templates |
| 4 | UCI Online Retail II | https://archive.ics.uci.edu/dataset/502/online+retail+ii | To verify | | | invoice date, stock code, quantity | Demand forecaster | Synthetic seller sales with seasonality |
| 5 | Public delivery / COD data (to identify) | | To verify | | | | Inform COD synthetic rules | Rules from literature and survey context |
| 6 | Own catalogue (100 to 200 products) | `data/catalogue/` | Own work / per-image attribution | | | | Storefront, search, recommender content features | n/a |
| 7 | Synthetic generator output | `scripts/generate_synthetic.py` | Own work | | | | Users, orders, COD outcomes, seller sales | n/a |
