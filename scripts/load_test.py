"""Load test for the key shopper endpoints (Phase 5 gate: p95 under 500 ms).

Run it against a throwaway stack, never the demo database when placing orders:

    make test-db && make e2e            # leaves the seeded commerce_e2e database behind
    ./scripts/load_test_stack.sh        # API on :8100 against commerce_e2e, then this script

or by hand:

    uv run --project apps/api python scripts/load_test.py --base-url http://127.0.0.1:8100 \
        --requests 400 --concurrency 20 --orders 8

Public catalogue reads (home, list, product page, search suggest) run at full concurrency.
Cart, quote and place order are rate limited per address (ADR 0021), so they run one shopper
after another, below those limits; any 429 is counted on its own and left out of the latencies.
Prints a Markdown table to paste into docs/performance.md.
"""

import argparse
import asyncio
import statistics
import time
import uuid
from collections import defaultdict
from dataclasses import dataclass, field

import httpx

ADDRESS = {
    "recipient_name": "Load Test",
    "phone": "9800000009",
    "province": "Bagmati",
    "district": "Kathmandu",
    "municipality": "Kathmandu Metropolitan City",
    "ward": 10,
    "tole": "Baneshwor",
    "landmark": "Load test, synthetic order",
}
SEARCHES = ["juta", "kettle", "जुत्ता", "shirt", "bag", "rice", "phone", "lamp"]


@dataclass
class Results:
    times: dict[str, list[float]] = field(default_factory=lambda: defaultdict(list))
    limited: dict[str, int] = field(default_factory=lambda: defaultdict(int))
    errors: dict[str, int] = field(default_factory=lambda: defaultdict(int))

    def record(self, name: str, started: float, response: httpx.Response) -> None:
        if response.status_code == 429:
            self.limited[name] += 1
        elif response.status_code >= 400:
            self.errors[name] += 1
        else:
            self.times[name].append((time.perf_counter() - started) * 1000)


async def timed(
    results: Results, name: str, client: httpx.AsyncClient, method: str, url: str, **kw: object
) -> httpx.Response:
    started = time.perf_counter()
    response = await client.request(method, url, **kw)  # type: ignore[arg-type]
    results.record(name, started, response)
    return response


async def catalogue(base: str, total: int, concurrency: int, results: Results) -> None:
    async with httpx.AsyncClient(base_url=base, timeout=10) as client:
        first = (await client.get("/api/v1/products", params={"limit": 48})).json()["items"]
        slugs = [p["slug"] for p in first] or ["missing"]
        queue: asyncio.Queue[int] = asyncio.Queue()
        for i in range(total):
            queue.put_nowait(i)

        async def worker() -> None:
            while not queue.empty():
                i = queue.get_nowait()
                kind = i % 4
                if kind == 0:  # home: categories + new arrivals
                    await timed(results, "home (categories)", client, "GET", "/api/v1/categories")
                    await timed(
                        results, "home (new arrivals)", client, "GET", "/api/v1/products",
                        params={"limit": 12, "sort": "newest"},
                    )
                elif kind == 1:
                    await timed(
                        results, "product list (search)", client, "GET", "/api/v1/products",
                        params={"q": SEARCHES[i % len(SEARCHES)]},
                    )
                elif kind == 2:
                    slug = slugs[i % len(slugs)]
                    await timed(results, "product page", client, "GET", f"/api/v1/products/{slug}")
                else:
                    await timed(
                        results, "search suggest", client, "GET", "/api/v1/search/suggest",
                        params={"q": SEARCHES[i % len(SEARCHES)][:3]},
                    )

        await asyncio.gather(*(worker() for _ in range(concurrency)))


async def checkout(base: str, shoppers: int, orders: int, results: Results) -> None:
    async with httpx.AsyncClient(base_url=base, timeout=10) as probe:
        items = (await probe.get("/api/v1/products", params={"limit": 48})).json()["items"]
    offers: list[str] = []
    async with httpx.AsyncClient(base_url=base, timeout=10) as probe:
        for item in items:
            if not item["in_stock"] or not item["cod_available"]:
                continue
            detail = (await probe.get(f"/api/v1/products/{item['slug']}")).json()
            offers += [
                o["id"]
                for v in detail.get("variants", [])
                for o in v.get("offers", [])
                if o.get("stock", 0) > 5 and o.get("cod_available", True)
            ]
            if len(offers) >= shoppers:
                break
    if not offers:
        print("No offer with stock and cash on delivery found; skipping cart and checkout.")
        return
    for n in range(shoppers):
        # Each shopper is a new guest (own cart cookie), one after another (rate limits).
        async with httpx.AsyncClient(base_url=base, timeout=10) as guest:
            await timed(results, "cart (view)", guest, "GET", "/api/v1/cart")
            await timed(
                results, "cart (add item)", guest, "POST", "/api/v1/cart/items",
                json={"offer_id": offers[n % len(offers)], "quantity": 1},
            )
            quote = await timed(
                results, "checkout quote", guest, "POST", "/api/v1/checkout/quote",
                json={"address": ADDRESS},
            )
            if n < orders and quote.status_code == 200:
                await timed(
                    results, "place order (COD)", guest, "POST", "/api/v1/checkout",
                    json={
                        "address": ADDRESS,
                        "payment_method": "cod",
                        "expected_total_paisa": quote.json()["total_paisa"],
                    },
                    headers={"Idempotency-Key": str(uuid.uuid4())},
                )
        await asyncio.sleep(2.1)  # quote: 30 a minute per address


def p95(values: list[float]) -> float:
    if len(values) < 2:
        return values[0] if values else 0.0
    return statistics.quantiles(values, n=20, method="inclusive")[18]


def report(results: Results, gate_ms: float) -> bool:
    names = sorted(set(results.times) | set(results.limited) | set(results.errors))
    print("| Endpoint | Requests | p50 ms | p95 ms | Max ms | 429 | Errors | Gate |")
    print("|---|---:|---:|---:|---:|---:|---:|---|")
    ok = True
    for name in names:
        t = results.times.get(name, [])
        passed = bool(t) and p95(t) < gate_ms and not results.errors.get(name)
        ok &= passed
        print(
            f"| {name} | {len(t)} | {statistics.median(t) if t else 0:.0f} | {p95(t):.0f} | "
            f"{max(t) if t else 0:.0f} | {results.limited.get(name, 0)} | "
            f"{results.errors.get(name, 0)} | {'pass' if passed else 'FAIL'} |"
        )
    return ok


async def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--base-url", default="http://127.0.0.1:8100")
    parser.add_argument("--requests", type=int, default=400, help="catalogue requests")
    parser.add_argument("--concurrency", type=int, default=20)
    parser.add_argument("--shoppers", type=int, default=20, help="guests who quote a cart")
    parser.add_argument("--orders", type=int, default=0, help="of them, how many place an order")
    parser.add_argument("--gate-ms", type=float, default=500)
    args = parser.parse_args()
    results = Results()
    started = time.perf_counter()
    await catalogue(args.base_url, args.requests, args.concurrency, results)
    await checkout(args.base_url, args.shoppers, args.orders, results)
    print(f"\nRan in {time.perf_counter() - started:.0f} s against {args.base_url}\n")
    return 0 if report(results, args.gate_ms) else 1


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
