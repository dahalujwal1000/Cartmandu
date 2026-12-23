# Performance check (Phase 5)

Gate (AGENTS.md Phase 5): p95 under 500 ms on the key shopper endpoints.

## How it was run

- `make test-db && make e2e`, then `make load-test` (`scripts/load_test_stack.sh`): one API process
  (uvicorn, one worker, `APP_ENV=development`, no ML service) on the seeded throwaway database
  `commerce_e2e` (695 products, 15 sellers), PostgreSQL 16 in a container with its data in memory.
  Laptop: 12 CPU threads, 15 GB RAM, Fedora. Client and server on the same machine.
- Catalogue reads: 400 requests, 20 at a time, spread evenly over home (categories and new
  arrivals), a product search, a product page and search suggestions.
- Cart, quote and place order are rate limited per address (ADR 0021: cart 60, quote 30, place 10
  a minute), and a load test comes from one address. So 20 new guests ran one after another below
  those limits: view the cart, add an item, quote a Kathmandu address; 8 of them placed a COD order.
  A 429 would be counted separately and left out of the latencies; none happened.

## P0 verification (2026-12-20)

The stock single-worker benchmark ran against the disposable database with
`RATE_LIMIT_DB` pointing to a fresh SQLite file in `/dev/shm`. Search suggestions
missed the 500 ms target at 596 ms when opening a connection for each request.
With one reusable connection per process, all nine endpoints passed in a 49 s
run with no errors or HTTP 429 responses. This measures one local API worker.
An independent two-process check admitted 7 of 60 attempts under a shared limit of 7.

| Endpoint | Requests | p95 ms |
| --- | ---: | ---: |
| Cart add | 20 | 47 |
| Cart view | 20 | 10 |
| Checkout quote | 20 | 31 |
| Categories | 100 | 194 |
| New arrivals | 100 | 261 |
| Place COD order | 8 | 61 |
| Product search | 100 | 318 |
| Product page | 100 | 298 |
| Search suggestions | 100 | 320 |

## Results (2026-12-10, after M3)

| Endpoint | Requests | p50 ms | p95 ms | Max ms | 429 | Errors | Gate |
|---|---:|---:|---:|---:|---:|---:|---|
| home (categories) | 100 | 113 | 177 | 240 | 0 | 0 | pass |
| home (new arrivals) | 100 | 163 | 260 | 330 | 0 | 0 | pass |
| product list (search) | 100 | 238 | 319 | 410 | 0 | 0 | pass |
| product page | 100 | 178 | 278 | 301 | 0 | 0 | pass |
| search suggest | 100 | 196 | 272 | 338 | 0 | 0 | pass |
| cart (view) | 20 | 3 | 6 | 6 | 0 | 0 | pass |
| cart (add item) | 20 | 12 | 15 | 20 | 0 | 0 | pass |
| checkout quote | 20 | 9 | 18 | 22 | 0 | 0 | pass |
| place order (COD) | 8 | 29 | 67 | 72 | 0 | 0 | pass |

All endpoints pass. The catalogue numbers are mostly queueing: 20 requests at a time share one
Python worker, so each waits for the others (the cart and checkout calls, made one at a time, take
3 to 70 ms). Production would run several workers behind nginx (M13).

## A rush of requests (2026-12-22)

Nine browsers opening home pages at the same moment froze the local shop for about four minutes.
In ten days of logs normal use never had.

- **Cause.** FastAPI runs each step of a request in one of 40 threads, and one process has 15
  database connections. A request keeps its connection until it is answered. In a rush all 40
  threads waited for a connection, while the 15 requests that had one waited for a free thread to
  send their answer. Nothing moved until the waits timed out after 30 seconds, and then it began
  again. More connections alone would only need a bigger rush.
- **Fix.** `request_turn` in `app/core/db.py` lets in as many requests as there are connections.
  The others wait their turn without holding a thread, and are answered in order.
- **Check.** `tests/integration/test_request_rush.py` sends 120 requests at once: it failed before
  the fix, and takes a quarter of a second now. The nine browsers were repeated on a throwaway
  copy: no error, and the health check always answered within 1.2 seconds.

## The first visit (2026-12-23)

A phone on slow 4G (1.6 Mbit/s, 150 ms, processor slowed four times), nothing in its cache, a
production build; the middle of three visits.

| Page | First text | Largest photo or text | Code, styles and fonts |
|---|---|---|---|
| Home, English | 2.6 → 1.7 s | 4.0 → 2.9 s | 557 → 287 KB |
| Product, English | 2.5 → 1.6 s | 4.0 → 2.7 s | 541 → 258 KB |
| Home, Nepali | 2.7 → 2.0 s | 5.7 → 3.9 s | 841 → 454 KB |
| Product, Nepali | 2.6 → 1.9 s | 5.1 → 3.4 s | 770 → 399 KB |

- **Pages.** The first download has the pages a shopper lands on: home, lists, product, shop, sale
  and cart. Sign-in, orders and checkout are fetched five seconds later, when the photos are there,
  so they still open at once (not for people who save data). Help and policies, documents and the
  panels come when they are opened (`src/app/laterPages.ts`).
- **Texts.** English comes with the app. Nepali is fetched by readers who choose it, and the panels'
  texts with the first panel (`src/i18n/*.panels.json`).
- **Fonts.** Headings use a cut of Merriweather with our letters, and Hind has lost its hints for old
  Windows screens (`src/assets/fonts/README.md`). Small fonts are no longer packed into the
  stylesheet.
- **Packing.** The build makes a Brotli copy of every script and stylesheet, which the live site's
  server sends (`infra/railway/serve.py`). nginx packs with gzip level 6; its default is 1.
- **After a release** the files of the old one are gone. A tab that was open meanwhile loads itself
  afresh, once, when it needs one of them.

`firstDownload.test.ts` fails when a page or text that can wait gets into the first download, and
`fonts.test.ts` when the fonts grow.

## Limits of this check

- One machine; no network between client, API and database.
- No ML service, so COD risk and recommendations take their fallbacks (their own timeouts are 500
  and 300 ms, ADR 0017 and 0018).
- Rate-limited endpoints were measured below their limits, not under contention.

Re-run with `make load-test`; the script prints this table.
