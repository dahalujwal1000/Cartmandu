# Deployment

For a small Railway demonstration, see the [local packaging and verification guide](railway.md).

Cartmandu runs as containers from two compose files. Both work with Docker Compose or Podman
(`make` picks whichever is installed). No step in this guide moves real money or sends a real
message: payments stay in sandbox or mock mode (AGENTS.md rule 1), and every email goes to a
local Mailpit inbox.

| Stack | File | Start | Open |
| --- | --- | --- | --- |
| Development | `docker-compose.yml` | `make up && make migrate && make seed` | http://localhost:5173 |
| Production-style | `docker-compose.prod.yml` | `make prod-up` | http://localhost:8080 |

The production API workers share a sliding window through `RATE_LIMIT_DB` in the
container's shared memory directory (`/dev/shm`). SQLite serializes updates. Restarting
the container resets limits. This works for one API container only. Multiple replicas
require a shared external store. Development uses an in-memory window per process.

## 1. Development stack

```bash
make up          # creates .env with random secrets (make env), builds and starts everything
make migrate     # create or update the tables
make seed        # synthetic catalogue, sellers, a buyer, riders and an admin
```

A fresh shop has no past: graphs, shop records, best sellers and payouts are empty. For a demo,
`make demo-history YES=1` adds about 400 finished cash orders over the last twelve weeks, with the
views and cart adds that belong to them. The rules are at the top of `scripts/demo_history.py`. The
orders go through the escrow like any other and **cannot be deleted again**, because the ledger and
the audit trail are append-only. If you may want to go back, save the database first:

```bash
podman compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -Fc "$POSTGRES_DB"' > before-history.dump
```

A deploy never runs it. It makes no reviews (ADR 0014).

| Service | What it is | URL (this machine only) |
| --- | --- | --- |
| web | Vite dev server with hot reload; proxies `/api` to the API | http://localhost:5173 |
| api | FastAPI with `--reload`; runs the background jobs in threads | http://localhost:8000/api/docs |
| ml | The four models' inference service | http://localhost:8001/health |
| db | PostgreSQL 16, volume `db-data` | 127.0.0.1:5432 |
| mailpit | Catches every email the API sends (order news, reset links) | http://localhost:8025 |

`make up` rebuilds images but does not restart containers that are already running. After
changing a Dockerfile or `vite.config.ts`, recreate the service:
`podman compose up -d --force-recreate --no-deps web` (or `docker compose ...`).

## 2. Production-style stack

`docker-compose.prod.yml` runs the same code the way a server would (ADR 0031). It uses its own
compose project (`cartmandu-prod`) and its own volumes, so it never touches the development
database.

```bash
make env         # once: .env with a random JWT secret and database password
make prod-up     # build and start; the API applies migrations before it starts serving
```

| Service | Image | Role |
| --- | --- | --- |
| web | `infra/docker/web.prod.Dockerfile` | `npm run build`, served by unprivileged nginx on 8080. Proxies `/api`, `/sitemap.xml`, `/robots.txt` to the API. Sends the security headers and the content security policy (`apps/web/nginx/`). |
| api | `infra/docker/api.Dockerfile` | `APP_ENV=production`: secure cookies, no API explorer, JSON logs, two uvicorn workers. Trusts `X-Forwarded-For` only from nginx's fixed address (172.30.77.10). `RUN_JOBS=false`. |
| worker | same image | `python -m app.jobs.worker`: payment sweep, last day to send, review check, forecasts, media sweep, wishlist alerts. |
| ml | `infra/docker/ml.Dockerfile` | Serves the trained artifacts (run `make train` first). |
| db | `postgres:16-alpine` | Volume `db-data`; not published. |
| backup | `postgres:16-alpine` | `pg_dump` every night at 02:30 into volume `backups`; keeps the newest 7. |
| mailpit | `axllent/mailpit` | Inbox at http://localhost:8026. |

Only nginx (8080) and the Mailpit inbox (8026) are published, on 127.0.0.1. Set `WEB_BIND=0.0.0.0`
in `.env` to reach the shop from another device on the network.

**Settings the production stack sets for you:** `APP_ENV=production`, `COOKIE_SECURE=true`,
`LOG_FORMAT=json`, `EMAIL_SENDER=smtp` (to Mailpit), `ESEWA_MODE=sandbox`, `KHALTI_MODE=off`,
`OTP_SENDER=order_page` (no SMS: the buyer opens the delivery code on the order page, ADR 0039).
Override the payment modes with `PROD_ESEWA_MODE` and `PROD_KHALTI_MODE`. `mock` is refused in
production, and Khalti needs your own sandbox key. Set `PROD_WEB_URL` if the site is not on
http://localhost:8080.

**Load the demo data** into the production-style database. Its port is not published, so run the
importer on the compose network with the source mounted:

```bash
podman run --rm --network cartmandu-prod_internal --env-file .env -e PYTHONPATH=/src/apps/api \
  -e DATABASE_URL="postgresql+psycopg://app:$(grep ^POSTGRES_PASSWORD= .env | cut -d= -f2-)@db:5432/commerce" \
  -v ./:/src:ro,z -w /src/apps/api localhost/cartmandu-prod_api python ../../scripts/import_catalogue.py
```

Secure cookies need HTTPS. Browsers treat `localhost` as secure, so sign-in works on
http://localhost:8080. On any other address, put a TLS terminator (Caddy, a cloud load
balancer) in front of nginx and keep `COOKIE_SECURE=true`.

**Stop:** `make prod-down` (volumes kept). `podman compose -f docker-compose.prod.yml down -v`
also deletes the database, photos and backups.

## 3. Background jobs

`app/jobs/worker.py` is the one list of jobs, used by the API's threads in development and by the
worker container in production. Before each round a job takes a PostgreSQL advisory lock named
after it (`pg_try_advisory_lock`). If another process holds the lock, the job skips that round.
So two API workers, or an API and a worker, never run the same job at once. An interval of 0
turns a job off.

| Job | Setting | Default | Run once by hand |
| --- | --- | --- | --- |
| Payment sweep (timeouts, refund retries, refunds never sent) | `PAYMENT_SWEEP_SECONDS` | 60 s | `make expire-payments` |
| Last day to send: reminders, and ending what was not sent (ADR 0041) | `SHIP_DEADLINE_MINUTES` | 15 min | `make late-orders` |
| Money check: does the money of every order add up (ADR 0006) | `LEDGER_CHECK_HOURS` | 24 h | `make check-ledger` |
| Fake-review check | `REVIEW_CHECK_SECONDS` | 30 s | `make check-reviews` |
| Demand forecasts | `FORECAST_BATCH_HOURS` | 24 h (first run 60 s after start) | `make forecast` |
| Unused photo sweep | `MEDIA_SWEEP_MINUTES` | 60 min | `python -m app.jobs.media_sweep` |
| Wishlist alerts | `WISHLIST_ALERT_MINUTES` | 60 min | `python -m app.jobs.wishlist_alerts` |

`make worker` runs the worker in the foreground against the development database.

On a server that sleeps while nobody is there, set `RUN_JOBS=false` and `JOBS_ON_VISIT=true`: a
request then starts the jobs that are due (ADR 0031). `infra/railway/start.py` does that for the
hosted demo.

## 4. Logs

The API and worker write one line per event to stderr; read them with `make logs` or
`podman logs <container>`. With `LOG_FORMAT=json` (production) each line is a JSON object with
`time`, `level`, `logger`, `request_id` and `message`. The request id is the `X-Request-ID`
header that nginx sets, so you can follow one request through the log:

```bash
podman logs cartmandu-prod_api_1 2>&1 | grep '^{' | jq 'select(.request_id == "<id>")'
```

Logs stay on the server: there is no external error service (privacy). OTPs, passwords and tokens
are never logged in production. In development the delivery codes and reset links are logged on
purpose, so `make otp` can show them.

## 5. Backups and restore

The `backup` service writes `commerce-<UTC time>.dump` (pg_dump custom format) to the `backups`
volume every night and deletes all but the newest 7. A dump is written to a `.part` file first,
so a half-finished file never looks like a backup.

```bash
make backup                                   # take one now
podman compose -f docker-compose.prod.yml exec backup ls -lh /backups
```

**Restore** into a new database, never over the live one, then check it before switching over:

```bash
podman compose -f docker-compose.prod.yml exec backup \
  /scripts/restore.sh /backups/commerce-<time>.dump commerce_restore
```

To switch over, stop `api` and `worker`, rename the databases (`ALTER DATABASE commerce RENAME
TO commerce_old; ALTER DATABASE commerce_restore RENAME TO commerce;`), then start them again.

### Restore drill (2026-12-10)

Run against the seeded development database with the same scripts. The backup ran in a one-off
`postgres:16-alpine` container on the development network, and the restore went into a scratch
database that was dropped afterwards.

| Step | Result |
| --- | --- |
| `backup.sh once` | wrote `commerce-20261210T122234Z.dump`, 580 KB |
| Live database | users 29, orders 14, ledger entries 5 |
| `restore.sh <dump> commerce_restore_drill` | completed with `--exit-on-error`; users 29, orders 14, ledger entries 5 |
| Retention (8 older dumps plus a new one) | 3 oldest removed, 7 kept |
| Clean-up | `dropdb commerce_restore_drill` |

## 6. Checks before a release

```bash
make lint && make test-db && make test   # ruff, mypy, eslint, tsc; API, ML and web tests
make e2e                                 # buy flow + axe accessibility checks (release gate)
make load-test                           # p95 per endpoint; see docs/performance.md
```

`make e2e` runs the buy flow and the accessibility check (`tests/e2e/a11y.spec.ts`). The check
runs axe with WCAG 2.1 A and AA rules on home, product, cart, checkout and sign-in, and a serious
or critical issue fails the run.

## 7. Hosting (optional)

Not required for submission. Any host that runs containers can run `docker-compose.prod.yml`
behind HTTPS. The database needs a persistent disk, and the `backups` volume should be copied off
the machine. Keep the payment modes at sandbox, and point `SMTP_HOST` only at a mail catcher:
real messages are ruled out, except the link for a new password
([ADR 0055](adr/0055-real-emails-for-a-new-password.md)).
