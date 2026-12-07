# Phase status

Checked on **2026-12-06** against AGENTS.md section 7. Every "Pass" below was observed on that date
(commands run, pages opened); nothing is estimated. Update this file at each phase gate.

## Phase 1: Requirements and design (14 to 27 Dec 2026)

### Exit gate

| Gate item | Result | Evidence |
| --- | --- | --- |
| `make up` starts db, api and web | **Pass** | All four containers started (db healthy); `make migrate` applied cleanly |
| `GET /api/v1/health` returns OK | **Pass** | `{"status":"ok","version":"0.1.0"}` direct on :8000 and through the web proxy on :5173; ML `/health` also OK |
| Web shows a placeholder page | **Pass** | Home page renders (checked with Nepali selected) with the live API status badge |
| CI green on `main` | **Pass** | GitHub Actions run 47632631717 on commit `3304c41`: success |
| State machines reviewed (12.4) | **Pass** | `docs/state-machines.md` section 7, approved by owner 2026-12-06 |

**The exit gate passes.** Phase 1 deliverables that are not part of the gate are listed below.

### Deliverables

| Deliverable | Status | Notes |
| --- | --- | --- |
| Monorepo, Makefile, Docker Compose, `.env.example`, pre-commit, CI | Done | |
| ERD | Done (draft) | Review in `docs/erd.md`; owner to approve three index additions |
| Order and escrow state machines | Done | Approved |
| API outline, OpenAPI snapshot | Done | `docs/api/` |
| ADR 0001 stack, ADR 0002 escrow | Done | Plus ADR 0003 auth and sessions |
| Requirement to module to test map | Done | `docs/requirements-traceability.md` (30 Core requirements) |
| `data/data_sources.md` with licenses checked | Mostly done | UCI Online Retail II (CC BY 4.0) and MovieLens (GroupLens research license) verified. Amazon Reviews 2023 publishes no license: research use with citation only. Deceptive Opinion Spam: source page offline, confirm license from the archive README. Public COD/delivery data source not yet identified |
| Questionnaire to 15 to 20 shoppers and sellers | **Not done** | Questions written (`docs/research/questionnaire.md`). Must be sent by the owner; summarise in `docs/research/questionnaire-results.md` |
| Learning spikes (React + TS, FastAPI + SQLAlchemy, scikit-learn) | Owner to confirm | Not visible in the repo |

### Tests at Phase 1 close

| Suite | Result |
| --- | --- |
| API (unit + integration against Postgres) | 60 passed |
| ML service | 2 passed |
| Web (Vitest) | 16 passed |
| `make lint` (ruff, mypy, eslint, prettier, tsc) | Clean |

## Phase 2: Core shop and search (28 Dec 2026 to 17 Jan 2027)

| Deliverable | Status | Notes |
| --- | --- | --- |
| Auth with four roles, RBAC, secure cookies, rate limiting | Done (early) | R1 to R3 in the traceability map |
| Catalogue of 100 to 200 products | Data ready, not imported | 195 products, 15 sellers in `product catalog/`. To do: move to `data/catalogue/`, convert NPR to paisa on import, fetch Unsplash images, resolve project naming |
| Categories, variants, stock, offers, price history (`catalog` module) | Not started | |
| Search: autosuggest, filters, sorting, Devanagari + Romanized | Not started | Catalogue already carries Romanized tags (`juta` finds 5 shoes) |
| Cart, guest checkout, addresses, landmark form, delivery estimate | Not started | |
| Product page with price history and offer comparison | Not started | |
| `make seed` | Not started | |

**Demo 1 gate (17 Jan):** not yet reachable. Search, product page, cart and checkout are all still to build.

## Open decisions for the owner

1. Final project name: repository is **Cartmandu**; `AGENTS.md`, README, UI and Compose project say **Trusted Commerce Nepal**.
2. Approve the three ERD index additions.
3. The two `SmartHire_Nepal_*.pdf` files in `product catalog/` belong to a different project. Remove or move them before the catalogue is committed.
4. Add the Unsplash access key to `.env` as `UNSPLASH_ACCESS_KEY`.
