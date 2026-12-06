# Trusted Commerce Nepal

A multi-seller ecommerce platform for Nepali buyers and sellers, built as a Final Year Project
(BIT Honours, Lincoln University College). Buyer payments are held in an escrow-style ledger and
released only after an OTP-verified delivery. Supports COD, eSewa and Khalti (**sandbox only, no
real money**), landmark-based addresses, and Nepali plus Romanized search, with four ML trust
features compared against honest baselines.

> Status: **Phase 1 (setup and design).** See `AGENTS.md` for the full plan, rules and phase gates.

## Quick start

Requirements: Docker with Compose (or Podman with a compose provider), `make`.

```bash
make up          # creates .env from .env.example, starts db, api, ml, web
```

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

Demo accounts (synthetic) will be listed here from Phase 2.
