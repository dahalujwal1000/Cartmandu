# Data sources

Every dataset must be listed here **before** it is used. Licenses were checked against each
source's own pages on **2026-12-06**. "Rows used" is filled in when the loader for that model is
written in Phase 4. If a dataset cannot be used, record why and switch to the documented synthetic
fallback.

| # | Name | URL | License (verified) | Access date | Rows used | Columns used | Purpose | Fallback |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Amazon Reviews 2023 (McAuley Lab), small category subset | https://amazon-reviews-2023.github.io/ | **No explicit license published** (site footer: "Copyright © 2024, McAuley Lab"; Hugging Face card lists none). Treat as academic research use only: cite Hou et al. 2024 (arXiv:2403.03952), do not redistribute raw files, do not show its product images in the storefront | 2026-12-06 | | user, item, rating, text, timestamp | Recommender training and review text | Synthetic ratings over own catalogue |
| 2 | MovieLens latest-small (GroupLens) | https://grouplens.org/datasets/movielens/ | **GroupLens usage license** (from `ml-latest-small` README): research use allowed; acknowledge in publications; no implied endorsement; no commercial use without permission; redistribution only under the same terms. GroupLens notes `latest` data "is not appropriate for reporting research results", so use it only as a sanity benchmark | 2026-12-06 | | user, item, rating, timestamp | Recommender benchmark check only | None needed (benchmark only) |
| 3 | Deceptive Opinion Spam Corpus v1.4 (Ott et al.) | https://myleott.com/op-spam.html | **Not verified**: the original page now returns 404 and the Kaggle mirror lists no license. Commonly distributed as CC BY-NC-SA 3.0; confirm from the README inside the downloaded archive before use and cite Ott et al. 2011 and 2013 | 2026-12-06 | | text, label | Fake-review detector | Synthetic fake reviews from documented templates |
| 4 | UCI Online Retail II | https://archive.ics.uci.edu/dataset/502/online+retail+ii | **CC BY 4.0** (UCI page: "This dataset is licensed under a Creative Commons Attribution 4.0 International (CC BY 4.0) license"). 1,067,371 rows available; credit Chen (2019) and UCI | 2026-12-06 | | InvoiceDate, StockCode, Quantity | Demand forecaster | Synthetic seller sales with seasonality |
| 5 | Public delivery / COD data (to identify) | | To verify | | | | Inform COD synthetic rules | Rules from literature and survey context |
| 6 | Own catalogue (195 products, 15 sellers) | `data/catalogue/`, built by `scripts/generate_catalog.py`, loaded by `make seed` | Own work (synthetic, nothing scraped); images per-photo from Unsplash, credited in `data/catalogue/ATTRIBUTION.md`. Price history is synthetic (rules in `scripts/import_catalogue.py`) | 2026-12-06 | 195 | | Storefront, search, recommender content features | n/a |
| 7 | Synthetic generator output | `scripts/generate_synthetic.py` | Own work | | | | Users, orders, COD outcomes, seller sales | n/a |
