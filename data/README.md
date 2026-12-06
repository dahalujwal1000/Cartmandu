# Data

| Folder | Committed? | Contents |
| --- | --- | --- |
| `raw/` | No | Downloads exactly as obtained. Never edited in place |
| `interim/` | No | Intermediate pipeline output |
| `processed/` | No | Model-ready tables |
| `synthetic/` | Small samples only | Output of `scripts/generate_synthetic.py` (fixed seed) |
| `catalogue/` | Yes | `catalogue.csv` (100 to 200 products) and images, with `ATTRIBUTION.md` |

Rules (AGENTS.md section 15):

- Every dataset, scrape or image is recorded in `data_sources.md` before use.
- No real personal data. Users, addresses, phones and orders are synthetic.
- Synthetic results are labeled "synthetic data: shows the method works, not real-world accuracy".
