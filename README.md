# Cartmandu

A multi-seller ecommerce platform for Nepali buyers and sellers, built as a Final Year Project
(BIT Honours, Lincoln University College). Buyer payments are held in an escrow-style ledger and
released only after an OTP-verified delivery. Supports COD, eSewa and Khalti (**sandbox only, no
real money**), landmark-based addresses, and Nepali plus Romanized search, with four ML trust
features compared against honest baselines.

## Project progress · 17 December 2026

**59 of 59 tracked requirements are marked done** in the [requirements matrix](docs/requirements-traceability.md).
That count covers implementation and linked tests. Final validation and submission work remain.

| Area | Current state |
| --- | --- |
| Shopping and fulfilment | Search, multi-seller checkout, sandbox payments, OTP delivery, returns and the buyer, seller, rider and admin panels are implemented. |
| Machine learning | All four features have [evaluation reports](services/ml/reports/) and [model documentation](docs/ml/). Synthetic results demonstrate the method and cannot establish real-world accuracy. |
| Testing and hardening | The [phase log](docs/phase-status.md) records security, performance and fresh-clone checks. The [usability walkthrough](docs/usability.md), final defect review and release checks remain open. |
| Final submission | The [user guide](docs/user-guide.md) and [deployment guide](docs/deployment.md) are available. The report, slides and demo script are drafted. Participant feedback, supervisor review, rehearsal and release sign-off remain open. |

See the [implementation report](docs/report/implementation.md), [presentation](docs/report/presentation.html)
and [demo script](docs/report/demo.md). Open the presentation locally in a browser.

![Cartmandu shopping homepage](docs/report/screens/home1366.jpg)

## Quick start

Requirements: Docker with Compose (or Podman with a compose provider), `make`.

```bash
make up          # creates .env with random secrets (make env), starts db, api, ml, web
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
| API docs (not in production) | http://localhost:8000/api/docs |
| ML health | http://localhost:8001/health |
| Email inbox (Mailpit: order emails, reset links; nothing is delivered) | http://localhost:8025 |

For a production-style run (nginx build, background worker, nightly backups, JSON logs) use
`make prod-up` and open http://localhost:8080. See [docs/deployment.md](docs/deployment.md) and,
for each role, [docs/user-guide.md](docs/user-guide.md).

Every port is published on this machine only (127.0.0.1). To open the shop from a phone on the same
network, set `WEB_BIND=0.0.0.0` in `.env`; the database, API and ML service stay local. To replace
the JWT secret and database password, run `make rotate-secrets` (signs everyone out). See ADR 0021.

Without Docker, `make` falls back to `podman compose` (install a provider with `uv tool install podman-compose`). SELinux hosts are supported via `:z` mounts.

## Local development without containers

Requirements: [uv](https://docs.astral.sh/uv/), Node 22.

```bash
make setup                                             # install deps and pre-commit hooks
(cd apps/api && uv run uvicorn app.main:app --reload)  # terminal 1: API on :8000
(cd apps/web && npm run dev)                           # terminal 2: web on :5173, proxies /api
```

The API refuses to start with a missing or weak JWT secret. Before terminal 1, export `DATABASE_URL`
for your PostgreSQL and a random `JWT_SECRET`:
`export JWT_SECRET="$(python3 -c 'import secrets; print(secrets.token_urlsafe(48))')"`.

## Common tasks

| Command | Purpose |
| --- | --- |
| `make test-db` | Start the throwaway PostgreSQL for API integration tests |
| `make test` | API, ML and web tests |
| `make train` | Train the ML models (COD risk scorer, recommender) into `services/ml/artifacts/`; then `podman compose restart ml` |
| `make e2e` | The buy-flow test in real browsers against a throwaway stack (needs `make test-db`; first run: `cd tests/e2e && npm ci && npx playwright install chromium`) |
| `make notifications` | The latest order notifications the email/SMS stub "sent" |
| `make lint` | ruff, mypy, eslint, prettier, tsc |
| `make openapi` | Export OpenAPI and regenerate frontend types |
| `make migrate` | Apply database migrations |
| `make seed` | Load or refresh the synthetic catalogue (safe to re-run) |
| `make expire-payments` | Run the payment timeout sweep once (it also runs every minute inside the API) |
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

A seller account opens the seller panel ("My shop"): orders to ship, products and stock,
CSV import and export, sales and payouts (ADR 0010).

**Sign in with a mobile number (ADR 0013).** Any 10-digit number starting with 9 works; no
real SMS is sent. After "Send code", run `make otp` to read the code from the API log. A new
number asks for a name and becomes a buyer. Password reset links appear in `make otp` too.

**Google sign-in (optional, ADR 0012).** Register the exact web origin with Google.
For Compose, set `GOOGLE_CLIENT_ID` and `VITE_GOOGLE_ORIGINS=http://localhost:5173` in
the root `.env`, then run `make up`. For standalone Vite, set the origins in
`apps/web/.env.local` and restart Vite. Separate origins with commas. The development
button stays hidden on unlisted origins. Admins and riders use email and password.

`admin@example.com` (same demo password) opens the admin panel: seller applications to verify
(two synthetic ones are seeded), disputes, failed deliveries to close, and the audit log
(ADR 0011).

### Test payments (sandbox only)

With `ESEWA_MODE=sandbox`, checkout sends you to eSewa's UAT payment page. Log in with eSewa's
published test account: eSewa ID `9711111111` (or `9711111112`, `9711111113`), password
`Test@123`, MPIN `1122`, token `123456`. Khalti in sandbox mode needs your own test key from
test-admin.khalti.com in `KHALTI_SECRET_KEY`; its test wallets are `9800000000` to
`9800000005`, MPIN `1111`, OTP `987654`. Set a mode to `mock` to use the built-in test payment
page instead. No real money moves in any mode (ADR 0009).

Product photos are generic Unsplash stand-ins credited in
[data/catalogue/ATTRIBUTION.md](data/catalogue/ATTRIBUTION.md). Price history is synthetic.
