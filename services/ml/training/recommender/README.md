# Hybrid recommender

Model card: `docs/ml/recommender.md`. Data rules: `docs/ml/synthetic-shoppers.md`. ADR 0018.

| File | What it does |
| --- | --- |
| `data.py` | Loads the catalogue, generates the synthetic shoppers and splits their events by time, 70/15/15 |
| `baseline.py` | Popularity, popularity in the shopper's subcategories, and the star-rating bias baseline |
| `model.py` | TF-IDF and behaviour similarity, the `alpha` and shrinkage search on validation NDCG@10, and the item-neighbour star model |
| `evaluate.py` | Test cases, Precision/Recall/NDCG@10, hit rate and RMSE; same code for every ranker |
| `train.py` | Runs everything, writes the artifact, its metadata and the report |

Scoring and reasons are in `app/recommender.py`, shared by training and the service.

```bash
make train                # from the repo root
podman compose restart ml # load the new artifact
```

Results are on synthetic data: they show the method works, not real-world accuracy.
