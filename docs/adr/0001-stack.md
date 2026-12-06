# ADR 0001: Technology stack and conventions

- Status: Accepted (Phase 1)
- Date: 2026-12-06

## Context

Solo developer, 14 weeks, a final year project that must ship a working buy flow, four ML
features and a test suite. Tools must be well documented, free, and runnable from one command.

## Decision

| Layer | Choice |
| --- | --- |
| Frontend | React 18, TypeScript strict, Vite 6, Tailwind CSS 4, TanStack Query 5, React Router 6, react-i18next |
| Frontend tests | Vitest 3, Testing Library; Playwright for the single e2e buy flow |
| API client | `openapi-typescript` generates types from `docs/api/openapi.json`; `openapi-fetch` calls the API |
| Backend | Python 3.12, FastAPI, Pydantic v2, SQLAlchemy 2.0, Alembic |
| Database | PostgreSQL 16 (`pg_trgm` for fuzzy search) |
| ML service | Separate FastAPI service; scikit-learn and friends added in Phase 4 |
| Python tooling | `uv` for environments and lockfiles; `ruff`, `mypy --strict`, `pytest` |
| Packaging | One Dockerfile per service in `infra/docker/`, Docker Compose for the stack |
| CI | GitHub Actions: lint, type-check, tests, migration up/down, OpenAPI drift check, image build |

### Conventions fixed by this ADR

- **Primary keys are UUIDs** (`uuid4`, `Uuid` column type) on every table. Reasons: order and
  payment ids appear in URLs and gateway callbacks, so they should not be guessable or reveal
  volume; ids can be created before insert, which helps idempotent writes. Cost: larger indexes
  than bigint, acceptable at project scale.
- Money is integer paisa in `BIGINT` columns.
- Timestamps are `timestamptz`, stored in UTC.
- Errors are RFC 7807 `application/problem+json` with a stable `code` field.
- Constraint names follow the naming convention in `app/core/db.py` so migrations are reversible.

## Alternatives considered

- **Django + DRF**: batteries included, but heavier and less natural for typed, OpenAPI-first
  contracts. FastAPI also matches the ML service.
- **Next.js**: server rendering is not needed for the project goals and adds deployment surface.
- **bigint primary keys**: smaller and faster, but sequential ids leak order volume and are
  guessable in URLs.
- **pip + requirements.txt**: no lockfile by default; `uv` gives reproducible installs and is fast
  in CI.

## Consequences

- Two Python services share tooling and conventions.
- The frontend never hand-writes request types; `make openapi` must run when the API changes, and
  CI fails if the committed client is stale.
- Developers need Docker (or Podman with a compose provider) to run the full stack.
