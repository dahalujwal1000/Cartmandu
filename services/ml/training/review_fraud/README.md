# Fake-review detector

Model card: `docs/ml/review-fraud.md`. Data rules: `docs/ml/synthetic-reviews.md`. ADR 0019.

| File | What it does |
| --- | --- |
| `data.py` | Generates the synthetic reviews over the catalogue and splits them by posting time, 70/15/15 |
| `baseline.py` | TF-IDF words + logistic regression |
| `model.py` | Text plus behaviour features in one logistic regression, `C` chosen on validation PR-AUC |
| `evaluate.py` | Threshold with the best validation F1, then precision, recall, F1, PR-AUC, ROC-AUC and recall by kind of ring; same code for both models |
| `train.py` | Runs everything, the seed check, writes the artifact, its metadata and the report |

Features, scoring and flags are in `app/review_fraud.py`, shared by training and the service.

```bash
make train                # from the repo root
podman compose restart ml # load the new artifact
```

Results are on synthetic data: they show the method works, not real-world accuracy.
