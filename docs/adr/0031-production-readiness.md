# ADR 0031: Production readiness: worker, email, nginx, backups, PWA, accessibility

Status: accepted (2026-12-10, roadmap M13; decisions D6, D7, D8)

## Context

The development stack runs the Vite dev server, a reloading API that also runs every background
job in threads, and logs emails instead of sending them. Several API processes would each run
every job. A copy of the database exists only in its volume, and nothing checks accessibility
automatically.

## Decision

**Background jobs (D6).** `app/jobs/worker.py` holds the one list of jobs and their intervals.
The API starts them in daemon threads unless `RUN_JOBS=false`. Production sets that and runs
`python -m app.jobs.worker` in a `worker` container built from the API image.

Each round first takes `pg_try_advisory_lock` on a key derived from the job's name (CRC-32). If
another process holds the lock, the round is skipped. The lock is released in a `finally`
block, so a failed round never leaves it held. No queue and no new dependency.

Since 2026-12-23 there is a third way, for the hosted demo. That server goes to sleep 5 to 10
minutes after it last sent anything, and jobs that run every minute would keep it awake for good.
With `RUN_JOBS=false` and `JOBS_ON_VISIT=true` a request starts the jobs that are due, 15 seconds
later and one after another (`app/jobs/visits.py`). Every job is due at the first request after a
start, then again after its own interval. Without visitors nothing runs, which is late but never
wrong: each job looks for what is due by now, not for what became due since its last round.
Railway's own scheduled runs would need one more service there.

**Email (D7).** `app/core/email.py` sends with `smtplib` when `EMAIL_SENDER=smtp`. With the
default `log`, it only logs. Order notifications and password reset links use it. Both compose
files point it at Mailpit, which keeps every message in a web inbox and delivers none. A failed
send is logged and never breaks the request.

**Web in production.** A multi-stage image builds the app and serves it with
`nginx-unprivileged`. nginx:
- proxies `/api`, `/sitemap.xml` and `/robots.txt`, setting `X-Forwarded-For`,
  `X-Forwarded-Proto` and `X-Request-ID`;
- sends the security headers and the content security policy, which moved here from
  `vite.config.ts` so one copy exists;
- caches hashed `/assets/` for a year and uploaded photos for 30 days. The page and `sw.js` are
  `no-cache`.

The API trusts `X-Forwarded-For` only from nginx's fixed address on the compose network
(`--forwarded-allow-ips 172.30.77.10`), so per-address rate limits see the real client (ADR 0021).

**Images.** Uploaded photos get a `srcset` of their three widths (ADR 0023), so phones download
the 320 or 640 px file.

**Logs.** `LOG_FORMAT=json` writes one JSON object per line with the request id. There is no
external error service, so logs never leave the server (privacy).

**Backups.** A `backup` container (`postgres:16-alpine`) runs `pg_dump --format=custom` every
night and keeps the newest 7. `restore.sh` restores a dump into a new database. The drill is
recorded in `docs/deployment.md`.

**PWA.** A web manifest with PNG icons (one maskable), plus a hand-written `sw.js`. It caches the
app shell: the page is network-first with the cached copy only offline, and hashed assets are
cache-first. It never caches `/api/`, so prices, stock and orders always come from the server. It
registers only in the production build.

**Accessibility (D8).** `@axe-core/playwright` in `tests/e2e/a11y.spec.ts` checks home, product,
cart, checkout and sign-in against WCAG 2.1 A and AA. A serious or critical violation fails
`make e2e`. A throwaway spec confirmed that the check fails on a nameless button and an image
without alt text.

## Alternatives

- Redis with RQ or Celery for jobs: a new service and dependency for five periodic jobs.
  Advisory locks give the one guarantee needed.
- A third-party email service: forbidden (no real messaging providers) and needs an account.
  Changed by [ADR 0055](0055-real-emails-for-a-new-password.md), for the reset link only.
- Workbox for the service worker: a dependency for about 60 lines.

## Consequences

- Production-style runs need `make prod-up`. The dev stack is unchanged except for Mailpit.
- With rootless Podman, nginx sees connections from its own address, so the API logs that as the
  client. Docker, or a host proxy in front, passes the real address.
- Secure cookies need HTTPS. `localhost` counts as secure; any other host needs TLS in front of
  nginx.
