# ruff: noqa: F811 (fixtures shared from test_orders and test_reviews)
"""Festival sales (Nepal roadmap N9, ADR 0034): sellers opt offers in at their own sale price."""

import uuid
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.catalog import service as catalog_service
from app.modules.catalog.importing import import_catalogue
from app.modules.catalog.models import Offer
from app.modules.escrow import service as escrow_service
from app.modules.users.models import User, UserRole
from tests.factories.catalog import offer, product, seller
from tests.factories.users import csrf_headers, make_user
from tests.integration.test_orders import ADDRESS, add, offers, place  # noqa: F401
from tests.integration.test_returns import deliver
from tests.integration.test_reviews import as_user  # noqa: F401

API = "/api/v1"
SELLER_PASSWORD = "test-password-123"
NOW = datetime.now(UTC)


def iso(at: datetime) -> str:
    return at.isoformat()


@pytest.fixture
def admin(db_session: Session, as_user: Callable[[User], TestClient]) -> TestClient:
    return as_user(make_user(db_session, UserRole.ADMIN))


@pytest.fixture
def as_seller(app: Any, db_session: Session) -> Callable[[uuid.UUID], TestClient]:
    from app.core.db import get_db
    from tests.factories.users import login

    app.dependency_overrides[get_db] = lambda: db_session

    def make(offer_id: uuid.UUID) -> TestClient:
        offer = db_session.get(Offer, offer_id)
        assert offer is not None
        user = db_session.get(User, offer.seller_id)
        assert user is not None
        c = TestClient(app)
        login(c, user, SELLER_PASSWORD)
        return c

    return make


def create_event(
    admin: TestClient, start: datetime, end: datetime, name: str = "Dashain Sale"
) -> Any:
    r = admin.post(
        f"{API}/admin/sales",
        json={"name_en": name, "name_ne": "दशैं सेल", "starts_at": iso(start), "ends_at": iso(end)},
        headers=csrf_headers(admin),
    )
    assert r.status_code == 201, r.text
    return r.json()


def opt_in(seller: TestClient, event_id: str, offer_id: uuid.UUID, price: int, cap: int = 5) -> Any:
    return seller.post(
        f"{API}/seller/sales/{event_id}/offers",
        json={"offer_id": str(offer_id), "sale_price_paisa": price, "unit_cap": cap},
        headers=csrf_headers(seller),
    )


def cart_price(client: TestClient) -> int:
    lines = [i for g in client.get(f"{API}/cart").json()["groups"] for i in g["items"]]
    return int(lines[0]["unit_price_paisa"])


@pytest.fixture
def running(
    admin: TestClient, as_seller: Callable[[uuid.UUID], TestClient], offers: dict[str, uuid.UUID]
) -> dict[str, Any]:
    """A sale on now: the kettle (Rs. 2,000) at Rs. 1,800, at most 2 units."""
    event = create_event(admin, NOW - timedelta(hours=1), NOW + timedelta(hours=5))
    r = opt_in(as_seller(offers["O1"]), event["id"], offers["O1"], 180_000, cap=2)
    assert r.status_code == 201, r.text
    return event


def test_the_sale_price_applies_from_the_start_until_just_before_the_end(
    db_session: Session,
    admin: TestClient,
    as_seller: Callable[[uuid.UUID], TestClient],
    offers: dict[str, uuid.UUID],
) -> None:
    start, end = NOW + timedelta(days=1), NOW + timedelta(days=2)
    event = create_event(admin, start, end)
    assert opt_in(as_seller(offers["O1"]), event["id"], offers["O1"], 180_000).status_code == 201

    def price(at: datetime) -> int:
        return catalog_service.current_price(db_session, offers["O1"], at)

    assert price(start - timedelta(microseconds=1)) == 200_000
    assert price(start) == 180_000
    assert price(end - timedelta(microseconds=1)) == 180_000
    assert price(end) == 200_000


def test_cart_order_and_receipt_use_the_sale_price_and_the_ledger_stays_sound(
    client: TestClient, db_session: Session, running: dict[str, Any], offers: dict[str, uuid.UUID]
) -> None:
    add(client, offers["O1"])
    assert cart_price(client) == 180_000

    r = place(client)
    assert r.status_code == 201, r.text
    order_id = uuid.UUID(r.json()["orders"][0]["id"])
    receipt = client.get(f"{API}/orders/{order_id}/receipt").json()
    assert [i["unit_price_paisa"] for i in receipt["items"]] == [180_000]

    deliver(db_session, order_id)
    assert escrow_service.invariant_violations(db_session, order_id) == []


def test_an_upcoming_sale_does_not_change_todays_price(
    client: TestClient,
    admin: TestClient,
    as_seller: Callable[[uuid.UUID], TestClient],
    offers: dict[str, uuid.UUID],
) -> None:
    event = create_event(admin, NOW + timedelta(days=1), NOW + timedelta(days=2))
    opt_in(as_seller(offers["O1"]), event["id"], offers["O1"], 180_000)

    add(client, offers["O1"])

    assert cart_price(client) == 200_000


@pytest.mark.parametrize(("price", "status"), [(191_000, 422), (190_000, 201)])
def test_a_sale_price_must_be_at_least_5_percent_lower(
    price: int,
    status: int,
    admin: TestClient,
    as_seller: Callable[[uuid.UUID], TestClient],
    offers: dict[str, uuid.UUID],
) -> None:
    event = create_event(admin, NOW + timedelta(days=1), NOW + timedelta(days=2))

    r = opt_in(as_seller(offers["O1"]), event["id"], offers["O1"], price)

    assert r.status_code == status, r.text


def test_sellers_opt_in_only_their_own_offers(
    admin: TestClient, as_seller: Callable[[uuid.UUID], TestClient], offers: dict[str, uuid.UUID]
) -> None:
    event = create_event(admin, NOW + timedelta(days=1), NOW + timedelta(days=2))

    r = opt_in(as_seller(offers["O2"]), event["id"], offers["O1"], 180_000)

    assert r.status_code == 404


def test_the_unit_cap_ends_the_sale_price_and_a_stale_quote_is_refused(
    app: Any,
    client: TestClient,
    db_session: Session,
    running: dict[str, Any],
    offers: dict[str, uuid.UUID],
) -> None:
    late = TestClient(app)  # a second shopper who priced the cart while units were left
    add(late, offers["O1"])
    stale_total = int(
        late.post(f"{API}/checkout/quote", json={"address": ADDRESS}).json()["total_paisa"]
    )

    add(client, offers["O1"], quantity=2)  # takes both sale units
    assert place(client).status_code == 201

    assert cart_price(late) == 200_000
    r = place(late, expected=stale_total)
    assert r.status_code == 409
    assert r.json()["code"] == "price_changed"


def test_reserving_sale_units_never_goes_past_the_cap(
    db_session: Session, running: dict[str, Any], offers: dict[str, uuid.UUID]
) -> None:
    # Checkout claims sale units under a row lock (SELECT ... FOR UPDATE): a second checkout
    # waits, then finds the units gone. Two claims in a row show the same rule.
    info = catalog_service.get_offer_infos(db_session, [offers["O1"]])[offers["O1"]]
    assert info.unit_price(2) == 180_000 and info.unit_price(3) == 200_000
    catalog_service.claim_sale_units(db_session, {offers["O1"]: (2, 180_000)})
    with pytest.raises(catalog_service.SaleSoldOutError):
        catalog_service.claim_sale_units(db_session, {offers["O1"]: (1, 180_000)})
    # A line priced at the regular price claims nothing and passes.
    catalog_service.claim_sale_units(db_session, {offers["O1"]: (1, 200_000)})


def test_admins_create_and_end_sales_in_the_audit_log(
    client: TestClient, admin: TestClient, running: dict[str, Any], offers: dict[str, uuid.UUID]
) -> None:
    r = admin.post(f"{API}/admin/sales/{running['id']}/end", headers=csrf_headers(admin))
    assert r.status_code == 200, r.text

    assert client.get(f"{API}/sales/{running['slug']}").json()["items"] == []
    add(client, offers["O1"])
    assert cart_price(client) == 200_000
    actions = [
        e["action"]
        for e in admin.get(f"{API}/admin/audit-log", params={"entity_type": "sale_event"}).json()[
            "items"
        ]
    ]
    assert sorted(actions) == ["sale_created", "sale_ended"]


def test_only_admins_create_sales(
    db_session: Session, as_user: Callable[[User], TestClient]
) -> None:
    buyer = as_user(make_user(db_session))
    r = buyer.post(
        f"{API}/admin/sales",
        json={
            "name_en": "X",
            "name_ne": None,
            "starts_at": iso(NOW),
            "ends_at": iso(NOW + timedelta(days=1)),
        },
        headers=csrf_headers(buyer),
    )
    assert r.status_code == 403


def test_the_public_sale_page_lists_its_offers(
    client: TestClient, running: dict[str, Any], offers: dict[str, uuid.UUID]
) -> None:
    current = client.get(f"{API}/sales/current").json()
    assert [(s["slug"], s["status"]) for s in current] == [(running["slug"], "running")]

    page = client.get(f"{API}/sales/{running['slug']}").json()

    assert page["event"]["name_en"] == "Dashain Sale"
    [item] = page["items"]
    assert (item["sale_price_paisa"], item["regular_price_paisa"], item["units_left"]) == (
        180_000,
        200_000,
        2,
    )
    assert item["product"]["best_price_paisa"] == 180_000 + item["delivery_fee_paisa"]
    assert client.get(f"{API}/sales/no-such-sale").status_code == 404


def test_current_sales_count_only_what_the_sale_page_lists(
    client: TestClient,
    db_session: Session,
    admin: TestClient,
    running: dict[str, Any],
    as_seller: Callable[[uuid.UUID], TestClient],
    offers: dict[str, uuid.UUID],
) -> None:
    """The home hero hides "Shop the sale" when this is 0, so it must agree with the page."""
    from app.modules.catalog.models import SaleOffer

    joined = opt_in(as_seller(offers["O2"]), running["id"], offers["O2"], 450_000, cap=1)
    assert joined.status_code == 201, joined.text
    empty = create_event(admin, NOW + timedelta(days=1), NOW + timedelta(days=2), name="Tihar")
    [upcoming] = [s for s in client.get(f"{API}/sales/current").json() if s["id"] == empty["id"]]
    assert upcoming["available_offers"] == 0
    shawl = db_session.get(Offer, offers["O2"])
    assert shawl is not None
    [entry] = db_session.query(SaleOffer).filter(SaleOffer.offer_id == shawl.id).all()

    def counts() -> tuple[int, int]:
        db_session.flush()
        [sale] = [
            s for s in client.get(f"{API}/sales/current").json() if s["slug"] == running["slug"]
        ]
        page = client.get(f"{API}/sales/{running['slug']}").json()
        return sale["available_offers"], len(page["items"])

    assert counts() == (2, 2)
    shawl.stock = 0
    assert counts() == (1, 1)
    shawl.stock = 1
    shawl.is_active = False
    assert counts() == (1, 1)
    shawl.is_active = True
    entry.units_sold = entry.unit_cap
    assert counts() == (1, 1)
    entry.units_sold = 0
    shawl.price_paisa = 450_000
    assert counts() == (1, 1)
    shawl.price_paisa = 500_000
    assert counts() == (2, 2)


def test_the_product_page_shows_the_sale_price_beside_the_regular_one(
    client: TestClient, db_session: Session, running: dict[str, Any], offers: dict[str, uuid.UUID]
) -> None:
    offer = db_session.get(Offer, offers["O1"])
    assert offer is not None
    slug = offer.variant.product.slug

    detail = client.get(f"{API}/products/{slug}").json()

    [shown] = [o for v in detail["variants"] for o in v["offers"] if o["id"] == str(offer.id)]
    assert (shown["price_paisa"], shown["sale_price_paisa"]) == (200_000, 180_000)
    assert shown["sale"]["slug"] == running["slug"]


def card(client: TestClient, name: str, **params: Any) -> dict[str, Any] | None:
    """The product card a shopper sees in a list, or None when the list leaves it out."""
    r = client.get(f"{API}/products", params=params)
    assert r.status_code == 200, r.text
    return next((i for i in r.json()["items"] if i["name_en"] == name), None)


def card_price(client: TestClient, name: str, **params: Any) -> int:
    found = card(client, name, **params)
    assert found is not None
    return int(found["best_price_paisa"])


def test_lists_search_and_the_product_page_ask_the_same_sale_price(
    client: TestClient, running: dict[str, Any]
) -> None:
    # The kettle: Rs. 1,800 in the sale instead of Rs. 2,000, plus Rs. 100 delivery.
    assert card_price(client, "Kettle") == 190_000
    assert card_price(client, "Kettle", q="kettle") == 190_000

    found = card(client, "Kettle")
    assert found is not None
    page = client.get(f"{API}/products/{found['slug']}").json()
    assert page["best_price_paisa"] == 190_000
    # The chart's last point is today's price, before delivery.
    assert page["price_history"][-1]["price_paisa"] == 180_000
    # Only regular prices are recorded, so a sale never earns the "lowest in 30 days" badge.
    assert page["lowest_in_30_days"] is False


def test_the_price_filter_and_order_follow_the_sale_price(
    client: TestClient, db_session: Session, running: dict[str, Any]
) -> None:
    import_catalogue(
        db_session,
        [seller("SB")],
        [product("O3", name="Mug", offers=[offer("SB", 200_000, fee=0)])],
        demo_password=SELLER_PASSWORD,
    )

    def names(sort: str) -> list[str]:
        items = client.get(f"{API}/products", params={"sort": sort}).json()["items"]
        return [i["name_en"] for i in items]

    # Regular Rs. 2,100 would put the kettle after the mug; on sale it costs Rs. 1,900.
    assert names("price_asc") == ["Kettle", "Mug", "Shawl"]
    assert names("price_desc") == ["Shawl", "Mug", "Kettle"]
    assert card(client, "Kettle", max_price=195_000) is not None
    assert card(client, "Kettle", min_price=195_000) is None


def test_cards_go_back_to_the_regular_price_when_the_sale_ends(
    client: TestClient, admin: TestClient, running: dict[str, Any]
) -> None:
    assert card_price(client, "Kettle") == 190_000

    r = admin.post(f"{API}/admin/sales/{running['id']}/end", headers=csrf_headers(admin))
    assert r.status_code == 200, r.text

    assert card_price(client, "Kettle") == 210_000


def test_cards_go_back_to_the_regular_price_when_the_sale_units_are_gone(
    client: TestClient, running: dict[str, Any], offers: dict[str, uuid.UUID]
) -> None:
    add(client, offers["O1"], quantity=2)  # both sale units; one kettle is left in stock
    assert place(client).status_code == 201

    assert card_price(client, "Kettle") == 210_000


def test_a_deal_is_measured_at_the_running_sale_price(
    client: TestClient,
    db_session: Session,
    admin: TestClient,
    as_seller: Callable[[uuid.UUID], TestClient],
) -> None:
    listing = offer("SA", 100_000, history=[(40, 100_000)])
    import_catalogue(
        db_session,
        [seller("SA")],
        [product("P1", name="Lamp", offers=[listing])],
        demo_password=SELLER_PASSWORD,
    )
    offer_id = db_session.scalars(select(Offer.id)).one()
    assert client.get(f"{API}/deals").json()["items"] == []

    event = create_event(admin, NOW - timedelta(hours=1), NOW + timedelta(hours=5))
    assert opt_in(as_seller(offer_id), event["id"], offer_id, 85_000).status_code == 201

    [deal] = client.get(f"{API}/deals").json()["items"]
    assert (deal["price_paisa"], deal["usual_price_paisa"], deal["drop_percent"]) == (
        85_000,
        100_000,
        15,
    )


def test_an_upcoming_sale_leaves_cards_alone(
    client: TestClient,
    admin: TestClient,
    as_seller: Callable[[uuid.UUID], TestClient],
    offers: dict[str, uuid.UUID],
) -> None:
    event = create_event(admin, NOW + timedelta(days=1), NOW + timedelta(days=2))
    opt_in(as_seller(offers["O1"]), event["id"], offers["O1"], 180_000)

    assert card_price(client, "Kettle") == 210_000


def test_upcoming_sale_edits_keep_links_and_reject_live_changes(
    admin: TestClient,
    running: dict[str, Any],
) -> None:
    [live] = admin.get(f"{API}/admin/sales").json()
    assert (live["offer_count"], live["seller_count"]) == (1, 1)
    future = create_event(admin, NOW + timedelta(days=1), NOW + timedelta(days=2))
    body = {
        "name_en": "Updated festival",
        "starts_at": iso(NOW + timedelta(days=4)),
        "ends_at": iso(NOW + timedelta(days=5)),
    }

    def edit(event_id: str) -> Any:
        return admin.patch(f"{API}/admin/sales/{event_id}", json=body, headers=csrf_headers(admin))

    response = edit(future["id"])
    assert response.status_code == 200, response.text
    assert response.json()["slug"] == future["slug"]
    assert response.json()["name_en"] == body["name_en"]
    assert edit(running["id"]).status_code == 409
    body["starts_at"] = iso(NOW - timedelta(hours=1))
    assert edit(future["id"]).status_code == 409
    log = admin.get(f"{API}/admin/audit-log", params={"entity_type": "sale_event"}).json()
    assert [row["action"] for row in log["items"]].count("sale_updated") == 1


def test_admin_changes_running_theme_without_changing_terms(
    admin: TestClient,
    running: dict[str, Any],
    client: TestClient,
) -> None:
    path = f"{API}/admin/sales/{running['id']}/theme"
    assert running["theme"] == "classic"
    response = admin.patch(path, json={"theme": "dashain"}, headers=csrf_headers(admin))
    assert response.status_code == 200
    assert response.json() == {**running, "theme": "dashain"}
    assert client.get(f"{API}/sales/current").json()[0]["theme"] == "dashain"
    assert client.get(f"{API}/sales/{running['slug']}").json()["event"]["theme"] == "dashain"
    assert (
        admin.patch(path, json={"theme": "unknown"}, headers=csrf_headers(admin)).status_code == 422
    )
    admin.post(f"{API}/admin/sales/{running['id']}/end", headers=csrf_headers(admin))
    assert (
        admin.patch(path, json={"theme": "tihar"}, headers=csrf_headers(admin)).status_code == 409
    )


def test_scheduled_theme_survives_a_legacy_edit(admin: TestClient) -> None:
    body = {
        "name_en": "Tihar",
        "starts_at": iso(NOW + timedelta(days=1)),
        "ends_at": iso(NOW + timedelta(days=3)),
    }
    sale = admin.post(
        f"{API}/admin/sales", json={**body, "theme": "tihar"}, headers=csrf_headers(admin)
    ).json()
    assert sale["theme"] == "tihar"
    response = admin.patch(
        f"{API}/admin/sales/{sale['id']}", json=body, headers=csrf_headers(admin)
    )
    assert response.json()["theme"] == "tihar"


def test_a_running_sale_can_be_renamed_and_keeps_its_link_and_terms(
    admin: TestClient, running: dict[str, Any], client: TestClient
) -> None:
    path = f"{API}/admin/sales/{running['id']}/theme"
    names = {"name_en": "  Christmas   Sale ", "name_ne": "क्रिसमस सेल"}
    response = admin.patch(path, json={"theme": "christmas", **names}, headers=csrf_headers(admin))
    assert response.status_code == 200, response.text
    renamed = {"theme": "christmas", "name_en": "Christmas Sale", "name_ne": "क्रिसमस सेल"}
    assert response.json() == {**running, **renamed}
    page = client.get(f"{API}/sales/{running['slug']}").json()
    assert (page["event"]["name_en"], len(page["items"])) == ("Christmas Sale", 1)

    log = admin.get(f"{API}/admin/audit-log", params={"entity_type": "sale_event"}).json()
    [entry] = [row for row in log["items"] if row["action"] == "sale_updated"]
    assert entry["details"] == {
        "name": "Christmas Sale",
        "before": running["name_en"],
        "theme": "christmas",
    }


def test_the_nepali_name_can_be_taken_away_but_the_english_one_cannot(
    admin: TestClient, running: dict[str, Any]
) -> None:
    path = f"{API}/admin/sales/{running['id']}/theme"

    def change(**names: Any) -> Any:
        return admin.patch(path, json={"theme": "dashain", **names}, headers=csrf_headers(admin))

    assert change(name_ne=" ").json()["name_ne"] is None
    assert change(name_en="   ").status_code == 422
    assert change(name_en="x" * 81).status_code == 422
    assert change().json()["name_en"] == running["name_en"]


def test_a_sale_needs_a_name_that_is_not_only_spaces(admin: TestClient) -> None:
    body = {
        "name_en": "   ",
        "starts_at": iso(NOW + timedelta(days=1)),
        "ends_at": iso(NOW + timedelta(days=3)),
    }
    r = admin.post(f"{API}/admin/sales", json=body, headers=csrf_headers(admin))
    assert r.status_code == 422
