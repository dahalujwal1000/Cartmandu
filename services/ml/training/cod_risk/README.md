# COD risk scorer

Model card: `docs/ml/cod-risk.md`. Data rules: `docs/ml/synthetic-cod-orders.md`. ADR 0017.

| File | What it does |
| --- | --- |
| `data.py` | Generates the synthetic orders and splits them by time, 70/15/15 |
| `baseline.py` | Logistic regression (standardised) |
| `model.py` | Random forest; depth and leaf size chosen on validation PR-AUC |
| `evaluate.py` | Thresholds from validation (F2 for medium, calibrated 50% for high) and metrics; same code for both models |
| `train.py` | Runs everything, writes the artifact, its metadata and the report |

Features and explanations are in `app/cod_risk.py`, shared by training and the service.

```bash
make train                # from the repo root
podman compose restart ml # load the new artifact
```

Results are on synthetic data: they show the method works, not real-world accuracy.
