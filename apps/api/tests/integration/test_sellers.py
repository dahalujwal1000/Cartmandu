"""Seller panel: listings, new products, CSV import and export, dashboard and payouts (ADR 0010)."""

import dataclasses
import uuid
from collections.abc import Callable, Iterator
from datetime import UTC, date, datetime
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.modules.catalog import service as catalog_service
from app.modules.catalog.importing import import_catalogue
from app.modules.catalog.models import Offer, PriceHistory, Product, ProductVariant
from app.modules.escrow import service as escrow
from app.modules.escrow.models import ActorRole, Order, OrderStatus, PaymentMethod
from app.modules.sellers import csv_import
from app.modules.users.models import User
from app.modules.users.service import UserRole, find_by_email
from tests.factories.catalog import offer, product, seller
from tests.factories.users import csrf_headers, login, make_user

API = "/api/v1"
PASSWORD = "test-password-123"
S = OrderStatus
KETTLE_TOTAL = 210_000  # Rs 2,000 + Rs 100 delivery


@pytest.fixture
def shop(db_session: Session) -> dict[str, Any]:
    """SA sells a kettle (stock 8) and a tiffin box with an MRP (stock 3); SB sells socks."""
    sa, sb = seller("SA"), seller("SB")
    tiffin = dataclasses.replace(
        product("T1", name="Tiffin box", offers=[offer("SA", 90_000, stock=3)]),
        mrp_paisa=100_000,
    )
    import_catalogue(
        db_session,
        [sa, sb],
        [
            product("K1", name="Kettle", offers=[offer("SA", 200_000, fee=10_000, stock=8)]),
            tiffin,
            product("S1", name="Socks", offers=[offer("SB", 50_000, stock=20)]),
        ],
        demo_password=PASSWORD,
    )
    rows = db_session.execute(
        select(Product.external_ref, Offer.id)
        .join(ProductVariant, ProductVariant.product_id == Product.id)
        .join(Offer, Offer.variant_id == ProductVariant.id)
    ).all()
    return {
        "offers": dict(rows),
        "SA": find_by_email(db_session, sa.email),
        "SB": find_by_email(db_session, sb.email),
    }


@pytest.fixture
def as_user(app: FastAPI, db_session: Session) -> Iterator[Callable[..., TestClient]]:
    """A signed-in client per user, each with its own cookies, all on the test's transaction."""
    app.dependency_overrides[get_db] = lambda: db_session
    opened: list[TestClient] = []

    def make(user: User, password: str = PASSWORD) -> TestClient:
        c = TestClient(app)
        c.__enter__()
        opened.append(c)
        login(c, user, password)
        return c

    yield make
    for c in opened:
        c.__exit__(None, None, None)
    app.dependency_overrides.clear()


@pytest.fixture
def sa(as_user: Callable[..., TestClient], shop: dict[str, Any]) -> TestClient:
    return as_user(shop["SA"])


@pytest.fixture
def sb(as_user: Callable[..., TestClient], shop: dict[str, Any]) -> TestClient:
    return as_user(shop["SB"])


def patch(c: TestClient, offer_id: object, body: dict[str, Any]) -> Any:
    return c.patch(f"{API}/seller/offers/{offer_id}", json=body, headers=csrf_headers(c))


def upload(c: TestClient, *lines: str, dry_run: bool = True) -> Any:
    body = ("\r\n".join(lines) + "\r\n").encode()
    return c.post(
        f"{API}/seller/products/import?dry_run={str(dry_run).lower()}",
        content=body,
        headers={**csrf_headers(c), "Content-Type": "text/csv"},
    )


def listings(c: TestClient, **params: Any) -> Any:
    r = c.get(f"{API}/seller/products", params=params)
    assert r.status_code == 200, r.text
    return r.json()


def buyer_prices(c: TestClient, slug: str) -> list[int]:
    """Offer prices a buyer sees on the product page, cheapest landed price first."""
    r = c.get(f"{API}/products/{slug}")
    if r.status_code == 404:
        return []
    assert r.status_code == 200, r.text
    return [o["price_paisa"] for v in r.json()["variants"] for o in v["offers"]]


def history_rows(session: Session, offer_id: uuid.UUID) -> int:
    return session.scalar(
        select(func.count()).select_from(PriceHistory).where(PriceHistory.offer_id == offer_id)
    )


def offer_row(session: Session, offer_id: uuid.UUID) -> Offer:
    session.expire_all()
    found = session.get(Offer, offer_id)
    assert found is not None
    return found


# --- Listings --------------------------------------------------------------------------------


class TestListings:
    def test_a_seller_sees_only_their_own_listings(self, sa: TestClient) -> None:
        page = listings(sa)

        assert [i["name_en"] for i in page["items"]] == ["Kettle", "Tiffin box"]
        assert page["counts"] == {"all": 2, "low_stock": 1, "hidden": 0, "to_improve": 0}
        kettle = page["items"][0]
        assert kettle["sku"] == "SKU-K1" and kettle["price_paisa"] == 200_000
        assert kettle["delivery_fee_paisa"] == 10_000 and kettle["low_stock"] is False
        assert page["next_offset"] is None

    def test_search_by_name_or_sku_and_the_low_stock_view(self, sa: TestClient) -> None:
        assert [i["name_en"] for i in listings(sa, q="kett")["items"]] == ["Kettle"]
        assert [i["name_en"] for i in listings(sa, q="sku-t1")["items"]] == ["Tiffin box"]
        assert listings(sa, q="socks")["items"] == []  # another seller's product
        low = listings(sa, view="low_stock")
        assert [i["name_en"] for i in low["items"]] == ["Tiffin box"] and low["total"] == 1

    def test_pages(self, sa: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
        monkeypatch.setattr(catalog_service, "LISTING_PAGE_SIZE", 1)

        first = listings(sa)
        second = listings(sa, offset=first["next_offset"])

        assert first["total"] == 2 and first["next_offset"] == 1
        assert [i["name_en"] for i in second["items"]] == ["Tiffin box"]
        assert second["next_offset"] is None

    def test_only_sellers_use_the_panel(
        self, as_user: Callable[..., TestClient], client: TestClient, db_session: Session
    ) -> None:
        buyer = as_user(make_user(db_session), "correct-horse-battery")

        assert buyer.get(f"{API}/seller/products").status_code == 403
        assert buyer.get(f"{API}/seller/dashboard").status_code == 403
        assert client.get(f"{API}/seller/payouts").status_code == 401


class TestEditing:
    def test_a_new_price_is_recorded_and_shown_to_buyers(
        self, sa: TestClient, shop: dict[str, Any], db_session: Session
    ) -> None:
        kettle = shop["offers"]["K1"]
        before = history_rows(db_session, kettle)

        r = patch(sa, kettle, {"price_paisa": 180_000})

        assert r.status_code == 200, r.text
        assert r.json()["price_paisa"] == 180_000
        assert history_rows(db_session, kettle) == before + 1
        assert buyer_prices(sa, "product-k1") == [180_000]

    def test_stock_and_visibility(
        self, sa: TestClient, shop: dict[str, Any], db_session: Session
    ) -> None:
        kettle = shop["offers"]["K1"]
        before = history_rows(db_session, kettle)

        r = patch(sa, kettle, {"stock": 0, "is_active": False, "cod_available": False})

        assert r.status_code == 200, r.text
        assert (r.json()["stock"], r.json()["is_active"]) == (0, False)
        assert history_rows(db_session, kettle) == before  # no price change, no history point
        assert listings(sa)["counts"] == {
            "all": 2,
            "low_stock": 1,
            "hidden": 1,
            "to_improve": 0,
        }
        assert [i["name_en"] for i in listings(sa, view="hidden")["items"]] == ["Kettle"]
        assert buyer_prices(sa, "product-k1") == []

    def test_another_sellers_listing_is_not_found(
        self, sa: TestClient, shop: dict[str, Any], db_session: Session
    ) -> None:
        socks = shop["offers"]["S1"]

        r = patch(sa, socks, {"stock": 0})

        assert r.status_code == 404 and r.json()["code"] == "offer_not_found"
        assert offer_row(db_session, socks).stock == 20

    def test_price_cannot_go_above_the_mrp(self, sa: TestClient, shop: dict[str, Any]) -> None:
        r = patch(sa, shop["offers"]["T1"], {"price_paisa": 110_000})

        assert r.status_code == 400 and r.json()["code"] == "price_above_mrp"
        assert patch(sa, shop["offers"]["T1"], {"price_paisa": 100_000}).status_code == 200

    def test_delivery_days_must_make_sense(self, sa: TestClient, shop: dict[str, Any]) -> None:
        r = patch(sa, shop["offers"]["K1"], {"delivery_days_min": 9})

        assert r.status_code == 400 and r.json()["code"] == "delivery_days_invalid"

    def test_an_empty_change_and_a_missing_csrf_token_are_refused(
        self, sa: TestClient, shop: dict[str, Any]
    ) -> None:
        assert patch(sa, shop["offers"]["K1"], {}).status_code == 422
        r = sa.patch(f"{API}/seller/offers/{shop['offers']['K1']}", json={"stock": 1})
        assert r.status_code == 403


NEW_PRODUCT = {
    "name_en": "  Lokta paper   notebook ",
    "category": "mens-fashion",
    "price_paisa": 45_000,
    "stock": 12,
}


class TestNewProduct:
    def create(self, c: TestClient, **changes: Any) -> Any:
        return c.post(
            f"{API}/seller/products", json={**NEW_PRODUCT, **changes}, headers=csrf_headers(c)
        )

    def test_a_new_product_is_on_sale_and_searchable(
        self, sa: TestClient, db_session: Session
    ) -> None:
        r = self.create(sa)

        assert r.status_code == 201, r.text
        item = r.json()
        assert item["name_en"] == "Lokta paper notebook"
        assert item["sku"].startswith("CM-") and item["is_active"] is True
        assert item["product_slug"].startswith("lokta-paper-notebook-")
        assert buyer_prices(sa, item["product_slug"]) == [45_000]
        found = sa.get(f"{API}/products", params={"q": "lokta"}).json()
        assert [p["slug"] for p in found["items"]] == [item["product_slug"]]
        assert history_rows(db_session, uuid.UUID(item["offer_id"])) == 1

    def test_a_chosen_sku_must_be_free(self, sa: TestClient) -> None:
        taken = self.create(sa, sku="SKU-K1")
        mine = self.create(sa, sku="MY-NB-1")

        assert taken.status_code == 409 and taken.json()["code"] == "sku_taken"
        assert mine.status_code == 201 and mine.json()["sku"] == "MY-NB-1"

    def test_bad_input(self, sa: TestClient) -> None:
        unknown = self.create(sa, category="no-such-category")
        above_mrp = self.create(sa, mrp_paisa=40_000)
        bad_sku = self.create(sa, sku="has space")

        assert unknown.status_code == 404 and unknown.json()["code"] == "category_not_found"
        assert above_mrp.status_code == 422 and bad_sku.status_code == 422


class TestVerification:
    def test_a_seller_waiting_for_verification_can_look_and_check_but_not_list(
        self, as_user: Callable[..., TestClient], db_session: Session
    ) -> None:
        pending = seller("SP", verified=False)
        import_catalogue(
            db_session,
            [pending],
            [product("P1", name="Shawl", offers=[offer("SP", 300_000, stock=4)])],
            demo_password=PASSWORD,
        )
        c = as_user(find_by_email(db_session, pending.email))
        offer_id = listings(c)["items"][0]["offer_id"]

        refused = [
            patch(c, offer_id, {"stock": 0}),
            c.post(f"{API}/seller/products", json=NEW_PRODUCT, headers=csrf_headers(c)),
            upload(c, "sku,price_npr,stock", "SKU-P1,2500,4", dry_run=False),
        ]
        check = upload(c, "sku,price_npr,stock", "SKU-P1,2500,4")

        assert [(r.status_code, r.json()["code"]) for r in refused] == [
            (403, "seller_not_verified")
        ] * 3
        assert check.status_code == 200 and check.json()["rows"][0]["action"] == "update"
        assert c.get(f"{API}/seller/products/export").status_code == 200
        assert c.get(f"{API}/seller/dashboard").status_code == 200


# --- CSV ---------------------------------------------------------------------------------------

FULL_HEADER = "sku,name_en,category,price_npr,stock,delivery_fee_npr,cod_available,active"
MIXED = (
    FULL_HEADER,
    'SKU-K1,,,"1,950",8,100,yes,yes',  # kettle: only the price changes
    "SKU-T1,,,900,3,,,",  # tiffin: nothing changes
    "SKU-S1,,,480,5,,no,",  # socks: SB's product, SA starts selling it
    "NEW-NB-1,Lokta notebook,mens-fashion,450,12,,,",  # a product the catalogue lacks
)


class TestCsvImport:
    def test_a_check_reports_every_row_and_saves_nothing(
        self, sa: TestClient, shop: dict[str, Any], db_session: Session
    ) -> None:
        r = upload(sa, *MIXED)

        assert r.status_code == 200, r.text
        report = r.json()
        assert report["applied"] is False and report["problems"] == []
        assert [(row["sku"], row["action"], row["fields"]) for row in report["rows"]] == [
            ("SKU-K1", "update", ["price"]),
            ("SKU-T1", "unchanged", []),
            ("SKU-S1", "add", []),
            ("NEW-NB-1", "create", []),
        ]
        assert (report["created"], report["added"], report["updated"], report["unchanged"]) == (
            1,
            1,
            1,
            1,
        )
        assert offer_row(db_session, shop["offers"]["K1"]).price_paisa == 200_000
        assert listings(sa)["counts"]["all"] == 2

    def test_applying_saves_every_row(
        self, sa: TestClient, shop: dict[str, Any], db_session: Session
    ) -> None:
        r = upload(sa, *MIXED, dry_run=False)

        assert r.status_code == 200, r.text
        assert r.json()["applied"] is True
        assert offer_row(db_session, shop["offers"]["K1"]).price_paisa == 195_000
        page = listings(sa)
        assert page["counts"]["all"] == 4
        socks = next(i for i in page["items"] if i["sku"] == "SKU-S1")
        assert (socks["price_paisa"], socks["stock"], socks["cod_available"]) == (48_000, 5, False)
        # Two sellers now offer the socks; the buyer compares them on the product page.
        assert sorted(buyer_prices(sa, "product-s1")) == [48_000, 50_000]
        again = upload(sa, *MIXED, dry_run=False).json()
        assert again["applied"] is True
        assert {row["action"] for row in again["rows"]} == {"unchanged"}

    def test_one_problem_means_nothing_is_saved(
        self, sa: TestClient, shop: dict[str, Any], db_session: Session
    ) -> None:
        r = upload(
            sa,
            FULL_HEADER,
            "SKU-K1,,,1500,8,,,",
            "SKU-T1,,,abc,3,,,",
            "SKU-T1,,,1100,3,,,",
            "NEW-1,,mens-fashion,10,1,,,",
            "NEW-2,Thing,no-such-category,10,1,,,",
            dry_run=False,
        )

        report = r.json()
        assert report["applied"] is False
        assert [(p["line"], p["column"], p["code"]) for p in report["problems"]] == [
            (3, "price_npr", "bad_money"),
            (4, "price_npr", "price_above_mrp"),
            (5, "name_en", "required_for_new_sku"),
            (6, "category", "unknown_category"),
        ]
        assert offer_row(db_session, shop["offers"]["K1"]).price_paisa == 200_000

    def test_a_new_sku_needs_a_category_and_a_price_within_its_mrp(self, sa: TestClient) -> None:
        report = upload(
            sa,
            "sku,name_en,category,mrp_npr,price_npr,stock",
            "NEW-1,Thing,,,10,1",
            "NEW-2,Thing,mens-fashion,9,10,1",
            "NEW-3,Thing,Mens-Fashion,10,10,1",
        ).json()

        assert [(p["line"], p["column"], p["code"]) for p in report["problems"]] == [
            (2, "category", "required_for_new_sku"),
            (3, "price_npr", "price_above_mrp"),
        ]
        assert [(r["sku"], r["action"]) for r in report["rows"]] == [("NEW-3", "create")]

    def test_a_sku_of_a_removed_product_is_refused_in_the_check(
        self, sa: TestClient, db_session: Session
    ) -> None:
        """The check must catch what saving would refuse (the SKU column is unique)."""
        removed = db_session.scalars(select(Product).where(Product.external_ref == "S1")).one()
        removed.deleted_at = datetime.now(UTC)
        db_session.commit()

        report = upload(
            sa, "sku,name_en,category,price_npr,stock", "SKU-S1,Socks,mens-fashion,480,5"
        ).json()

        assert [(p["line"], p["column"], p["code"]) for p in report["problems"]] == [
            (2, "sku", "sku_taken")
        ]
        assert report["rows"] == []

    def test_product_details_of_an_existing_product_are_reported_not_dropped(
        self, sa: TestClient
    ) -> None:
        report = upload(
            sa,
            "sku,name_en,category,brand,mrp_npr,price_npr,stock",
            "SKU-K1,Kettle,mens-fashion-footwear,Testbrand,,2000,8",  # as exported: nothing
            "SKU-T1,Steel tiffin,mens-fashion-footwear,Testbrand,1200,900,3",
        ).json()

        assert report["problems"] == []
        assert [(r["sku"], r["action"], r["ignored"]) for r in report["rows"]] == [
            ("SKU-K1", "unchanged", []),
            ("SKU-T1", "unchanged", ["name_en", "mrp_npr"]),
        ]

    def test_rows_are_saved_together_or_not_at_all(
        self, shop: dict[str, Any], db_session: Session
    ) -> None:
        """If a row turns out to be stale while saving, the rows before it are undone too."""
        seller_id = shop["SA"].id
        changes = [
            catalog_service.UpdateOffer("SKU-K1", catalog_service.OfferChanges(stock=99)),
            catalog_service.UpdateOffer("SKU-S1", catalog_service.OfferChanges(stock=1)),
        ]

        with pytest.raises(catalog_service.OfferNotFoundError):
            catalog_service.apply_listing_changes(db_session, seller_id, changes)

        assert offer_row(db_session, shop["offers"]["K1"]).stock == 8
        with pytest.raises(catalog_service.ProductNotFoundError):
            catalog_service.apply_listing_changes(
                db_session,
                seller_id,
                [catalog_service.UpdateOffer("GONE-1", catalog_service.OfferChanges(stock=1))],
            )

    def test_only_csv_up_to_one_megabyte(self, sa: TestClient) -> None:
        wrong_type = sa.post(
            f"{API}/seller/products/import",
            json={"sku": "x"},
            headers=csrf_headers(sa),
        )
        too_big = sa.post(
            f"{API}/seller/products/import",
            content=b"x" * (csv_import.MAX_BYTES + 1),
            headers={**csrf_headers(sa), "Content-Type": "text/csv"},
        )
        no_csrf = sa.post(
            f"{API}/seller/products/import",
            content=b"sku,price_npr,stock\r\n",
            headers={"Content-Type": "text/csv"},
        )

        assert wrong_type.status_code == 415 and wrong_type.json()["code"] == "not_csv"
        assert too_big.status_code == 413 and too_big.json()["code"] == "file_too_large"
        assert no_csrf.status_code == 403


class TestCsvExport:
    def test_the_export_reads_back_unchanged(self, sa: TestClient) -> None:
        r = sa.get(f"{API}/seller/products/export")

        assert r.status_code == 200
        assert r.headers["content-type"].startswith("text/csv")
        assert "attachment" in r.headers["content-disposition"]
        text = r.content.decode("utf-8-sig")
        lines = text.strip().splitlines()
        assert lines[0] == ",".join(csv_import.EXPORT_COLUMNS)
        assert "SKU-K1,Kettle,,mens-fashion-footwear,Testbrand,,2000,8,100,yes,yes" in lines
        report = upload(sa, *lines).json()
        assert report["problems"] == []
        assert {row["action"] for row in report["rows"]} == {"unchanged"}


# --- Dashboard and payouts ---------------------------------------------------------------------


def place(session: Session, buyer: User, seller_id: uuid.UUID, offer_id: uuid.UUID) -> Order:
    """A prepaid order for one kettle, through the escrow service."""
    checkout = escrow.create_checkout(
        session,
        escrow.NewCheckout(
            buyer_id=buyer.id,
            guest_token_hash=None,
            idempotency_key=f"test-{uuid.uuid4()}",
            address={"district": "Lalitpur"},
            payment_method=PaymentMethod.ESEWA,
            orders=[
                escrow.NewOrder(
                    seller_id=seller_id,
                    ships_from_district="Kathmandu",
                    subtotal_paisa=200_000,
                    delivery_fee_paisa=10_000,
                    earliest_date=date(2026, 12, 9),
                    latest_date=date(2026, 12, 10),
                    risk_level=None,
                    deposit_paisa=0,
                    items=[
                        escrow.NewItem(
                            offer_id=offer_id,
                            product_slug="product-k1",
                            name_en="Kettle",
                            name_ne=None,
                            variant_attributes={},
                            image=None,
                            unit_price_paisa=200_000,
                            quantity=1,
                        )
                    ],
                )
            ],
        ),
    )
    session.commit()
    order = checkout.orders[0]
    escrow.transition(
        session,
        order.id,
        S.PAID_HELD,
        actor=escrow.SYSTEM,
        idempotency_key=f"pay-{order.id}",
        facts=escrow.Facts(payment_verified_paisa=KETTLE_TOTAL),
    )
    return order


def deliver(session: Session, order: Order, seller_id: uuid.UUID, rider: User) -> None:
    seller_actor = escrow.Actor(ActorRole.SELLER, seller_id)
    rider_actor = escrow.Actor(ActorRole.RIDER, rider.id)
    for target, actor, facts in (
        (S.SHIPPED, seller_actor, escrow.Facts(rider_id=rider.id)),
        (S.DELIVERED_AWAITING_OTP, rider_actor, escrow.Facts(rider_id=rider.id)),
        (S.COMPLETED, rider_actor, escrow.Facts(rider_id=rider.id, otp_verified=True)),
    ):
        escrow.transition(
            session,
            order.id,
            target,
            actor=actor,
            idempotency_key=f"{target.value}-{order.id}",
            facts=facts,
        )


@pytest.fixture
def trading(db_session: Session, shop: dict[str, Any]) -> dict[str, Any]:
    """SA: one kettle delivered (money released), one paid and waiting to ship."""
    buyer = make_user(db_session)
    rider = make_user(db_session, UserRole.RIDER)
    seller_id = shop["SA"].id
    done = place(db_session, buyer, seller_id, shop["offers"]["K1"])
    deliver(db_session, done, seller_id, rider)
    waiting = place(db_session, buyer, seller_id, shop["offers"]["K1"])
    return {"done": done, "waiting": waiting, "buyer": buyer}


COMMISSION = 10_500  # 5% of Rs 2,100


class TestOrderList:
    def orders(self, c: TestClient, **params: Any) -> dict[str, Any]:
        r = c.get(f"{API}/seller/orders", params=params)
        assert r.status_code == 200, r.text
        return dict(r.json())

    def test_the_longest_waiting_order_is_never_lost_behind_newer_ones(
        self,
        sa: TestClient,
        db_session: Session,
        shop: dict[str, Any],
        trading: dict[str, Any],
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        monkeypatch.setattr("app.modules.sellers.service.ORDER_PAGE_SIZE", 2)
        for _ in range(2):
            place(db_session, trading["buyer"], shop["SA"].id, shop["offers"]["K1"])

        first = self.orders(sa, view="to_ship")

        assert first["items"][0]["number"] == trading["waiting"].number
        assert (first["total"], first["next_offset"]) == (3, 2)
        rest = self.orders(sa, view="to_ship", offset=2)
        assert len(rest["items"]) == 1 and rest["next_offset"] is None

    def test_searches_by_number_and_product(self, sa: TestClient, trading: dict[str, Any]) -> None:
        number = trading["done"].number
        assert [o["number"] for o in self.orders(sa, q=number.lower())["items"]] == [number]
        assert self.orders(sa, q="kett")["total"] == 2
        assert self.orders(sa, q="kett", view="to_ship")["total"] == 1
        assert self.orders(sa, q="nothing")["items"] == []

    @pytest.mark.usefixtures("trading")
    def test_another_seller_finds_nothing(self, sb: TestClient) -> None:
        assert self.orders(sb, q="kett")["total"] == 0


@pytest.mark.usefixtures("trading")
class TestDashboard:
    def test_what_to_do_and_what_sold(self, sa: TestClient) -> None:
        r = sa.get(f"{API}/seller/dashboard")

        assert r.status_code == 200, r.text
        d = r.json()
        assert d["orders"]["to_ship"] == 1 and d["orders"]["completed"] == 1
        assert d["orders"]["on_the_way"] == 0 and d["orders"]["cancelled_or_refunded"] == 0
        assert d["sales_days"] == 30 and len(d["sales"]) == 30
        assert (d["sales_orders"], d["sales_gross_paisa"]) == (1, KETTLE_TOTAL)
        assert d["sales"][-1]["gross_paisa"] == KETTLE_TOTAL  # today, Kathmandu time
        assert d["top_products"] == [
            {"product_slug": "product-k1", "name_en": "Kettle", "units": 1, "gross_paisa": 200_000}
        ]
        assert [i["name_en"] for i in d["low_stock"]] == ["Tiffin box"]
        assert d["listings"] == {"all": 2, "low_stock": 1, "hidden": 0, "to_improve": 0}

    def test_another_seller_sees_none_of_it(self, sb: TestClient) -> None:
        d = sb.get(f"{API}/seller/dashboard").json()

        assert d["orders"]["to_ship"] == 0 and d["sales_gross_paisa"] == 0
        assert d["top_products"] == []


class TestPayouts:
    def test_released_held_and_commission(self, sa: TestClient, trading: dict[str, Any]) -> None:
        r = sa.get(f"{API}/seller/payouts")

        assert r.status_code == 200, r.text
        p = r.json()
        assert p["released_paisa"] == KETTLE_TOTAL - COMMISSION
        assert p["balance_paisa"] == KETTLE_TOTAL - COMMISSION
        assert p["commission_paisa"] == COMMISSION and p["commission_bps"] == 500
        assert p["held_paisa"] == KETTLE_TOTAL  # the order waiting to ship
        assert p["total"] == 1 and p["next_offset"] is None
        entry = p["entries"][0]
        assert entry["kind"] == "released" and entry["order_id"] == str(trading["done"].id)
        assert (entry["gross_paisa"], entry["commission_paisa"], entry["net_paisa"]) == (
            KETTLE_TOTAL,
            COMMISSION,
            KETTLE_TOTAL - COMMISSION,
        )
        assert entry["order_number"].endswith("-1")

    def test_a_return_takes_the_money_back(
        self, sa: TestClient, trading: dict[str, Any], db_session: Session, shop: dict[str, Any]
    ) -> None:
        done = trading["done"]
        buyer = escrow.Actor(ActorRole.BUYER, trading["buyer"].id)
        seller_actor = escrow.Actor(ActorRole.SELLER, shop["SA"].id)
        escrow.transition(
            db_session, done.id, S.RETURN_REQUESTED, actor=buyer, idempotency_key=f"ret-{done.id}"
        )
        escrow.transition(
            db_session,
            done.id,
            S.REFUNDED,
            actor=seller_actor,
            idempotency_key=f"refund-{done.id}",
            facts=escrow.Facts(item_received=True),
        )

        p = sa.get(f"{API}/seller/payouts").json()

        assert p["balance_paisa"] == 0 and p["clawed_back_paisa"] == KETTLE_TOTAL - COMMISSION
        assert p["commission_paisa"] == 0
        assert [e["kind"] for e in p["entries"]] == ["refunded_after_completion", "released"]
        assert p["entries"][0]["net_paisa"] == -(KETTLE_TOTAL - COMMISSION)
        d = sa.get(f"{API}/seller/dashboard").json()
        assert d["sales_gross_paisa"] == 0  # a refunded sale is no longer a sale

    def test_another_seller_sees_none_of_it(self, sb: TestClient) -> None:
        p = sb.get(f"{API}/seller/payouts").json()

        assert p["balance_paisa"] == 0 and p["entries"] == [] and p["held_paisa"] == 0
