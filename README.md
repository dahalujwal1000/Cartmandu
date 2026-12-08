# Cartmandu

A multi-seller ecommerce platform for Nepali buyers and sellers, built as a Final Year Project
(BIT Honours, Lincoln University College). Buyer payments are held in an escrow-style ledger and
released only after an OTP-verified delivery. Supports COD, eSewa and Khalti (**sandbox only, no
real money**), landmark-based addresses, and Nepali plus Romanized search, with four ML trust
features compared against honest baselines.

> Status: **Phase 2 (core shop and search).** Phase 1 gate passed on 2026-12-06. See `AGENTS.md` for the full plan, rules and phase gates.

## Quick start

Requirements: Docker with Compose (or Podman with a compose provider), `make`.

```bash
make up          # creates .env from .env.example, starts db, api, ml, web
make migrate     # create the database tables
make seed        # load the demo catalogue: 695 products, 15 sellers, offers, price history
```

The 500 Amazon Berkeley Objects products need their photos, which are not committed (about 30 MB).
Run `make abo-catalogue` once to download and resize them (needs internet); without it those products
show a placeholder.

| Service | URL |
| --- | --- |
| Web | http://localhost:5173 |
| API health | http://localhost:8000/api/v1/health |
| API docs | http://localhost:8000/api/docs |
| ML health | http://localhost:8001/health |

Without Docker, `make` falls back to `podman compose` (install a provider with `uv tool install podman-compose`). SELinux hosts are supported via `:z` mounts.

## Local development without containers

Requirements: [uv](https://docs.astral.sh/uv/), Node 22.

```bash
make setup                                             # install deps and pre-commit hooks
(cd apps/api && uv run uvicorn app.main:app --reload)  # terminal 1: API on :8000
(cd apps/web && npm run dev)                           # terminal 2: web on :5173, proxies /api
```

## Common tasks

| Command | Purpose |
| --- | --- |
| `make test-db` | Start the throwaway PostgreSQL for API integration tests |
| `make test` | API, ML and web tests |
| `make lint` | ruff, mypy, eslint, prettier, tsc |
| `make openapi` | Export OpenAPI and regenerate frontend types |
| `make migrate` | Apply database migrations |
| `make seed` | Load or refresh the synthetic catalogue (safe to re-run) |
| `make help` | List all targets |

## Repository layout

```
apps/api       FastAPI backend (modules per domain)
apps/web       React + TypeScript frontend
services/ml    ML inference service and offline training
data/          Dataset docs, catalogue, synthetic data
docs/          Architecture, ERD, state machines, ADRs, API, ML model cards, report
infra/docker   Dockerfiles
scripts/       Seeding, synthetic data, OpenAPI export
```

## Documentation

- [AGENTS.md](AGENTS.md): operating manual and phase plan
- [docs/architecture.md](docs/architecture.md)
- [docs/state-machines.md](docs/state-machines.md)
- [docs/erd.md](docs/erd.md)
- [docs/adr/](docs/adr/)
- [docs/api/outline.md](docs/api/outline.md)

## Demo accounts (synthetic)

`make seed` creates 15 seller accounts, `s001.seller@example.com` to `s015.seller@example.com`,
with the password `cartmandu-demo` (override with `SEED_DEMO_PASSWORD`). They are fake: the
domain is the RFC 2606 documentation domain and the PAN/VAT numbers are made up. It also creates
a demo buyer, `buyer@example.com` (same password), with one saved synthetic address in Lalitpur.
Other buyer accounts are created through the register page; guests can shop without one.

Product photos are generic Unsplash stand-ins credited in
[data/catalogue/ATTRIBUTION.md](data/catalogue/ATTRIBUTION.md). Price history is synthetic.
