# Demand forecaster

Model card: `docs/ml/forecast.md`. Data rules: `docs/ml/synthetic-sales.md`. ADR 0020.

| File | What it does |
| --- | --- |
| `data.py` | Synthetic daily sales over the catalogue, and the real retail series if converted; calendar split 70/15/15 |
| `retail.py` | Turns the downloaded Online Retail II zip into `daily_units.csv` (standard library only; run with `python -I`) |
| `baseline.py` | Seasonal naive: the same weekday last week |
| `model.py` | Holt-Winters constants chosen on validation; the direct multi-day random forest, its settings and its bias correction |
| `evaluate.py` | Rolling origins every 7 days, 14-day forecasts, MAE, RMSE and bias; same code for every method |
| `train.py` | Runs everything on both datasets, picks the served method, the seed check, writes the artifact, metadata and report |

Forecasting, the forest's features and the restock rule are in `app/forecast.py`, shared by
training and the service.

```bash
make forecast-data        # download and convert Online Retail II (once; checks its sha256)
make train                # from the repo root: all four models, about 3 minutes for this one
podman compose restart ml # load the new artifact
make forecast             # run the API's batch once against the demo database
```

Without the retail data the report has only the synthetic results. Results on synthetic data
show the method works, not real-world accuracy.
