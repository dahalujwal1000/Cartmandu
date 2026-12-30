#!/usr/bin/env python3
"""Fill a LOCAL demo shop with what the tasks in docs/usability.md need.

    make sessions   (or: python3 scripts/prepare_sessions.py http://localhost:5173)

Run it again before each participant. Everything goes through the shop's own API, as the demo
buyer, seller, riders and admin, so all rules of the shop hold. It refuses every address that is
not localhost or 127.0.0.1, follows no redirect and uses no proxy. Standard library only.
"""

from __future__ import annotations

import argparse
import http.cookiejar
import json
import re
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
import uuid
from collections.abc import Iterator
from datetime import datetime
from pathlib import Path
from typing import Any
from urllib.parse import urlencode, urlsplit

LOCAL = {"localhost", "127.0.0.1"}
PASSWORD = "cartmandu-demo"
BUYER, SELLER = "buyer@example.com", "s001.seller@example.com"
ADMIN, RIDERS = "admin@example.com", ("rider1@example.com", "rider2@example.com")
COUPON = "TEST10"
PAGE = (
    20  # orders on one page of "My orders": B8 only means something with more than that
)
DEAREST_PAISA = 800_000  # cheap things keep the cash-on-delivery risk low
FILLER_KINDS = 4  # the unrelated older orders are of these few things
ENOUGH = 5  # pieces in stock
SHORT_NAME = 60
MAX_SENT = 12  # parcels sent while waiting for one to be given to rider1
CODE_TRIES, CODE_WAIT = 10, 1.0
PHOTOS = Path(tempfile.gettempdir()) / "cartmandu-session-photos"
MAX_WAIT = 90  # seconds: the longest rate limit that is waited for


def stop(message: str) -> None:
    sys.exit(f"STOPPED: {message}")


def local_address(text: str) -> str:
    parts = urlsplit(text)
    try:
        port = parts.port
    except ValueError:
        port = None
    plain = parts.path in ("", "/") and not (
        parts.query or parts.fragment or parts.username
    )
    if parts.scheme != "http" or parts.hostname not in LOCAL or not plain:
        stop(
            f"{text!r} is not a local shop. Only http://localhost:PORT or http://127.0.0.1:PORT."
        )
    return f"http://{parts.hostname}" + (f":{port}" if port else "")


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *_: Any) -> None:
        return None


class Person:
    """One signed-in browser, as far as the API is concerned."""

    def __init__(self, site: str) -> None:
        self.site, self.jar = site, http.cookiejar.CookieJar()
        self.open = urllib.request.build_opener(
            urllib.request.ProxyHandler({}),
            NoRedirect,
            urllib.request.HTTPCookieProcessor(self.jar),
        ).open

    def ask(self, method: str, path: str, body: Any = None) -> tuple[int, Any]:
        headers = {
            "Content-Type": "application/json",
            "Origin": self.site,
            "Idempotency-Key": str(uuid.uuid4()),
        }
        while True:
            token = next((c.value for c in self.jar if c.name == "tcn_csrf"), None)
            if token:
                headers["X-CSRF-Token"] = token
            data = (
                None if method == "GET" else json.dumps(body).encode() if body else b""
            )
            request = urllib.request.Request(
                f"{self.site}/api/v1{path}", method=method, headers=headers, data=data
            )
            try:
                with self.open(request, timeout=30) as answer:
                    text = answer.read().decode()
                    return answer.status, json.loads(text) if text else {}
            except urllib.error.HTTPError as error:
                text = error.read().decode()
                wait = int(error.headers.get("Retry-After") or 0)
                if error.code == 429 and 0 < wait <= MAX_WAIT:
                    print(f"  (the shop asks for a pause of {wait} s)")
                    time.sleep(wait + 1)
                    continue
                return error.code, text
            except (urllib.error.URLError, json.JSONDecodeError) as error:
                stop(f"no shop answers at {self.site}: {error}")

    def do(self, method: str, path: str, body: Any = None) -> Any:
        status, answer = self.ask(method, path, body)
        if status >= 400 or status in (301, 302, 303, 307, 308):
            stop(f"{method} {path} answered {status}: {str(answer)[:400]}")
        return answer


def sign_in(site: str, email: str) -> Person:
    person = Person(site)
    person.do("GET", "/categories")
    status, answer = person.ask(
        "POST", "/auth/login", {"email": email, "password": PASSWORD}
    )
    if status != 200:
        stop(
            f"cannot sign in as {email} with the demo password ({status}): {str(answer)[:200]}"
        )
    return person


class Codes:
    """The delivery code: from the order page if the shop shows it there, else from the messages."""

    def __init__(self, log: Path | None, command: str) -> None:
        self.log, self.command = log, command

    def _text(self) -> str:
        if self.log:
            return self.log.read_text(errors="replace")
        done = subprocess.run(
            self.command,
            shell=True,
            capture_output=True,
            text=True,
            timeout=60,
            check=False,
        )
        return done.stdout + done.stderr

    def find(self, buyer: Person, order: dict[str, Any]) -> str:
        status, answer = buyer.ask("POST", f"/orders/{order['id']}/delivery-code")
        if status == 200:
            return str(answer["code"])
        number = re.escape(order["number"])
        pattern = re.compile(rf"delivery code for order {number} to \S+ (\d{{6}})")
        for _ in range(CODE_TRIES):
            if found := pattern.findall(self._text()):
                return str(found[-1])
            time.sleep(CODE_WAIT)
        where = self.log or f"`{self.command}`"
        stop(
            f"no delivery code for {order['number']} in {where}. Run this in the project folder, "
            "so that `make otp` works, or give --code-log or --code-command."
        )
        raise AssertionError


class Shop:
    def __init__(self, site: str, codes: Codes) -> None:
        self.site, self.codes = site, codes
        self.buyer, self.seller = sign_in(site, BUYER), sign_in(site, SELLER)
        self.riders = {email: sign_in(site, email) for email in RIDERS}
        self.admin = sign_in(site, ADMIN)
        self.orders = list(self._all_orders())
        self.address = self._address()
        self.goods = self._goods()

    def _all_orders(self) -> Iterator[dict[str, Any]]:
        cursor = None
        while True:
            page = self.buyer.do(
                "GET",
                "/orders" + ("?" + urlencode({"cursor": cursor}) if cursor else ""),
            )
            yield from page["items"]
            cursor = page["next_cursor"]
            if not cursor:
                return

    def _address(self) -> str:
        saved = self.buyer.do("GET", "/addresses")
        if saved:
            return str(saved[0]["id"])
        made = {
            "recipient_name": "Demo Buyer", "phone": "9800000001", "province": "Bagmati",
            "district": "Lalitpur", "municipality": "Lalitpur Metropolitan City", "ward": 3,
            "tole": "Pulchowk", "landmark": "Opposite the engineering campus gate",
        }  # fmt: skip
        return str(self.buyer.do("POST", "/addresses", made)["id"])

    def _goods(self) -> list[dict[str, Any]]:
        """Seller s001's things to buy: cheap, in stock, cash allowed; short names first, because
        they are read aloud. Never the thing in the oldest order: B8 has to find just one."""
        found, offset = [], 0
        while True:
            page = self.seller.do("GET", f"/seller/products?offset={offset}")
            found += page["items"]
            offset = page.get("next_offset") or 0
            if not offset:
                break
        slugs = [
            o["first_item"]["product_slug"] for o in self.orders if o["first_item"]
        ]
        self.had = set(slugs)
        good = [
            g for g in found
            if g["is_active"] and g["cod_available"] and g["stock"] >= ENOUGH
            and g["price_paisa"] <= DEAREST_PAISA and not g["variant_attributes"]
            and g["product_slug"] not in slugs[-1:]
        ]  # fmt: skip
        return sorted(
            good, key=lambda g: (len(g["name_en"]) > SHORT_NAME, -g["price_paisa"])
        )

    # --- one order -----------------------------------------------------------------------------

    def take(self, *, new: bool = False) -> dict[str, Any]:
        """Something not used in this run yet. `new`: the buyer has never ordered it, so it is in
        one order only and has no review. Otherwise rather something they had before."""
        fresh = [g for g in self.goods if g["product_slug"] not in self.had]
        again = [g for g in self.goods if g["product_slug"] in self.had]
        choice = fresh if new else again or fresh
        if not choice:
            stop(
                "seller s001 has nothing left that the demo buyer has not ordered yet. "
                "Start with a fresh demo shop."
            )
        self.goods.remove(choice[0])
        return choice[0]

    def plain_goods(self, kinds: int) -> list[dict[str, Any]]:
        """The things with the most stock, so that the older orders sell nothing out."""
        plain = sorted(self.goods, key=lambda g: -g["stock"])[:kinds]
        self.goods = [g for g in self.goods if g not in plain]
        if len(plain) < kinds:
            stop(
                "seller s001 has too few different things in stock. Start with a fresh demo shop."
            )
        return plain

    def place(self, goods: dict[str, Any]) -> dict[str, Any]:
        self.buyer.do(
            "POST",
            "/cart/items",
            {"offer_id": goods["offer_id"], "quantity": 1, "buy_now": True},
        )
        quote = self.buyer.do("POST", "/checkout/quote", {"address_id": self.address})
        cash = next(o for o in quote["payment_options"] if o["method"] == "cod")
        if not cash["available"] or cash["deposit_paisa"]:
            stop(
                f"cash on delivery is refused or needs a deposit for {goods['name_en']}: {cash}"
            )
        placed = self.buyer.do(
            "POST",
            "/checkout",
            {
                "payment_method": "cod",
                "address_id": self.address,
                "expected_total_paisa": quote["total_paisa"],
            },
        )
        return {
            "id": placed["orders"][0]["id"],
            "number": placed["orders"][0]["number"],
            "name": goods["name_en"],
        }

    def send(self, order: dict[str, Any]) -> str:
        """The seller ships; the answer says which rider got it (the shop picks the less busy)."""
        self.seller.do("POST", f"/seller/orders/{order['id']}/ship")
        for email, rider in self.riders.items():
            for task in rider.do("GET", "/rider/tasks")["items"]:
                if task["order_id"] == order["id"]:
                    order["task"] = task["id"]
                    return email
        stop(f"{order['number']} was sent, but neither rider1 nor rider2 has it.")
        raise AssertionError

    def deliver(self, order: dict[str, Any]) -> dict[str, Any]:
        rider, task = self.riders[self.send(order)], f"/rider/tasks/{order['task']}"
        rider.do("POST", f"{task}/arrived")
        code = self.codes.find(self.buyer, order)
        rider.do("POST", f"{task}/verify-otp", {"code": code, "cash_collected": True})
        return order

    def delivered(self, *, new: bool = False) -> dict[str, Any]:
        return self.deliver(self.place(self.take(new=new)))

    def for_rider1(self) -> dict[str, Any]:
        for _ in range(MAX_SENT):
            order = self.place(self.take())
            if self.send(order) == RIDERS[0]:
                return order
            print(f"  ({order['number']} went to rider2 and stays on its way)")
        stop("rider1 has too many open deliveries. Finish some of them first.")
        raise AssertionError

    # --- what is not an order --------------------------------------------------------------------

    def coupon(self) -> None:
        found = [
            c
            for c in self.admin.do("GET", "/admin/coupons")["items"]
            if c["code"] == COUPON
        ]
        if not found:
            body = {
                "code": COUPON,
                "kind": "percent",
                "value": 10,
                "once_per_shopper": False,
            }
            self.admin.do("POST", "/admin/coupons", body)
        elif not found[0]["active"]:
            stop(
                f"the coupon {COUPON} is switched off. Switch it on under Admin, Coupons."
            )

    def cash_to_hub(self) -> None:
        """Hand in the cash of the older orders: else the rider reads that they carry too much."""
        for row in self.admin.do("GET", "/admin/rider-cash"):
            if (cash := row["cash_in_hand_paisa"]) > 0:
                self.admin.do(
                    "POST",
                    f"/admin/rider-cash/{row['rider_id']}/handovers",
                    {"amount_paisa": cash, "note": "Sample: session preparation"},
                )

    def waiting_seller(self) -> str:
        path = "/admin/sellers?status=pending"
        waiting = self.admin.do("GET", path)["items"]
        if not waiting:
            tag = uuid.uuid4().hex[:6]
            Person(self.site).do(
                "POST",
                "/auth/register",
                {
                    "email": f"waiting-{tag}@example.com", "password": PASSWORD,
                    "full_name": "Sample Applicant", "role": "seller",
                    "business_name": f"Sample Pasal {tag}", "pan_vat_number": "600000000",
                },
            )  # fmt: skip
            waiting = self.admin.do("GET", path)["items"]
        return str(waiting[0]["business_name"])

    def photos(self, folder: Path) -> list[Path]:
        """Three photos from the shop itself, for B5 and S1."""
        folder.mkdir(parents=True, exist_ok=True)
        found: list[Path] = sorted(folder.glob("test-photo-*"))
        for item in self.buyer.do("GET", "/products?limit=48")["items"]:
            if len(found) >= 3:
                break
            url = (item["image"] or {}).get("url", "")
            if not url.startswith("/") or url.startswith("//"):
                continue  # on another server: not fetched
            try:
                with self.buyer.open(self.site + url, timeout=30) as answer:
                    kind, data = answer.headers.get_content_type(), answer.read()
            except urllib.error.URLError:
                continue
            if kind in ("image/webp", "image/jpeg", "image/png"):
                file = folder / f"test-photo-{len(found) + 1}.{kind.split('/')[1]}"
                file.write_bytes(data)
                found.append(file)
        return found


def prepare(shop: Shop, photo_folder: Path) -> list[tuple[str, str]]:
    def say(text: str) -> None:
        print(text, flush=True)

    say("Older orders (delivered) ...")
    if not shop.orders:
        first = shop.delivered(new=True)
        say(f"  the oldest one: {first['number']} {first['name']}")
    fillers = PAGE + 1 - len(list(shop._all_orders()))
    plain = shop.plain_goods(FILLER_KINDS) if fillers > 0 else []
    for n in range(fillers):
        order = shop.deliver(shop.place(plain[n % FILLER_KINDS]))
        say(f"  {n + 1} of {fillers}: {order['number']} {order['name']}")
    oldest = list(shop._all_orders())[-1]
    say("Two delivered orders for the buyer ...")
    damaged, review = shop.delivered(new=True), shop.delivered(new=True)
    say("A return and a dispute ...")
    returned, disputed = shop.delivered(), shop.delivered()
    shop.buyer.do(
        "POST", f"/orders/{returned['id']}/return",
        {"reason": "not_as_described", "details": "Sample: the colour is not the one shown."},
    )  # fmt: skip
    shop.seller.do(
        "POST", f"/seller/returns/{returned['id']}/decision",
        {"decision": "accept", "note": "Sample: please hand it to our rider."},
    )  # fmt: skip
    shop.buyer.do(
        "POST", f"/orders/{disputed['id']}/problem",
        {"reason": "damaged", "details": "Sample: it does not switch on."},
    )  # fmt: skip
    say("Two deliveries for rider1 ...")
    expired, delivery = shop.for_rider1(), shop.for_rider1()
    task = shop.riders[RIDERS[0]].do("POST", f"/rider/tasks/{expired['task']}/arrived")
    until = datetime.fromisoformat(
        task["otp"]["expires_at"].replace("Z", "+00:00")
    ).astimezone()
    say("Two orders waiting at seller s001 ...")
    waiting = [shop.place(shop.take()) for _ in range(2)]
    queue = shop.seller.do("GET", "/seller/orders?view=to_ship")["items"]
    say("A coupon, a waiting seller, photos ...")
    shop.coupon()
    shop.cash_to_hub()
    applicant, photos = shop.waiting_seller(), shop.photos(photo_folder)
    two = ", ".join(map(str, photos[-2:])) if len(photos) > 1 else "NONE FOUND"
    first_out = queue[0]["number"] if queue else "?"
    first_in = min(queue, key=lambda o: o["placed_at"])["number"] if queue else "?"

    def named(order: dict[str, Any]) -> str:
        return f"{order['name']} ({order['number']})"

    return [
        ("B3", f"{BUYER} has {len(list(shop._all_orders()))} orders"),
        ("B4", f"say the product: {named(damaged)}"),
        ("B5", f"say the product: {named(review)}; photo: {photos[0] if photos else 'NONE FOUND'}"),
        ("B7", f"say the coupon code: {COUPON} (10%)"),
        ("B8", f"say the product: {oldest['first_item']['name_en']} ({oldest['number']})"),
        ("S1", f"photos: {two}"),
        ("S2", f"{len(queue)} waiting. Must leave first (top of the list): {first_out}. "
               f"Placed first: {first_in}. Made now: {', '.join(o['number'] for o in waiting)}"),
        ("S3", f"accepted, waits for the item: {named(returned)}"),
        ("A1", f"waiting seller: {applicant}"),
        ("A2", f"dispute: {named(disputed)}"),
        ("R1", f"rider1 has {named(delivery)}. Have the code ready: it is made when the rider "
               "presses I have arrived (`make otp`, or the buyer's order page)"),
        ("R2", f"rider1 has {named(expired)}. Its code expires by itself at {until:%H:%M}. "
               "Do not start R2 before that"),
    ]  # fmt: skip


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument(
        "site", help="the shop's website, for example http://localhost:5173"
    )
    parser.add_argument("--code-log", type=Path, help="file with the API log")
    parser.add_argument(
        "--code-command", default="make otp", help="prints the latest codes"
    )
    parser.add_argument("--photos", type=Path, default=PHOTOS)
    args = parser.parse_args()
    site = local_address(args.site)
    card = prepare(Shop(site, Codes(args.code_log, args.code_command)), args.photos)
    print(f"\nREADY. For the person who watches (not for the participant), {site}\n")
    for task, text in card:
        print(f"{task}  {text}")


if __name__ == "__main__":
    main()
