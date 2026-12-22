"""Locations, delivery estimates, saved addresses and the checkout quote."""

import uuid
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.catalog.importing import import_catalogue
from app.modules.catalog.models import Offer, Product, ProductVariant
from app.modules.users.service import User, UserRole
from tests.factories.catalog import offer, product, seller
from tests.factories.users import csrf_headers, login, make_user

API = "/api/v1"

# Synthetic data only (AGENTS.md rule 2).
ADDRESS: dict[str, Any] = {
    "recipient_name": "Sita Demo",
    "phone": "9800000001",
    "province": "Gandaki",
    "district": "Kaski",
    "municipality": "Pokhara Metropolitan City",
    "ward": 6,
    "tole": "Lakeside",
    "landmark": "Opposite the boat station",
}


@pytest.fixture
def offers(db_session: Session) -> dict[str, uuid.UUID]:
    """K1 ships from Kathmandu (COD), P1 from Kaski (no COD)."""
    import_catalogue(
        db_session,
        [seller("SK", ships_from="Kathmandu"), seller("SP", ships_from="Kaski")],
        [
            product("Q1", name="Kathmandu Kettle", offers=[offer("SK", 2000, fee=10000)]),
            product("Q2", name="Pokhara Pashmina", offers=[offer("SP", 5000, fee=0, cod=False)]),
        ],
        demo_password="test-password-123",
    )
    rows = db_session.execute(
        select(Product.external_ref, Offer.id)
        .join(ProductVariant, ProductVariant.product_id == Product.id)
        .join(Offer, Offer.variant_id == ProductVariant.id)
    ).all()
    by_ref = dict(rows)
    return {"K1": by_ref["Q1"], "P1": by_ref["Q2"]}


@pytest.fixture
def buyer(client: TestClient, db_session: Session) -> User:
    user = make_user(db_session)
    login(client, user)
    return user


def add_to_cart(client: TestClient, offer_id: uuid.UUID) -> None:
    headers = csrf_headers(client) if "tcn_csrf" in client.cookies else {}
    response = client.post(f"{API}/cart/items", json={"offer_id": str(offer_id)}, headers=headers)
    assert response.status_code == 201, response.text


def save_address(client: TestClient, **changes: Any) -> dict[str, Any]:
    response = client.post(
        f"{API}/addresses", json={**ADDRESS, **changes}, headers=csrf_headers(client)
    )
    assert response.status_code == 201, response.text
    body: dict[str, Any] = response.json()
    return body


def quote(client: TestClient, body: dict[str, Any]) -> Any:
    headers = csrf_headers(client) if "tcn_csrf" in client.cookies else {}
    return client.post(f"{API}/checkout/quote", json=body, headers=headers)


class TestLocationsAndEstimates:
    def test_locations(self, client: TestClient) -> None:
        provinces = client.get(f"{API}/locations").json()["provinces"]

        assert len(provinces) == 7
        assert sum(len(p["districts"]) for p in provinces) == 77
        bagmati = next(p for p in provinces if p["name_en"] == "Bagmati")
        assert bagmati["name_ne"] == "बागमती"
        assert "Kathmandu" in bagmati["districts"]

    @pytest.mark.parametrize(
        ("district", "zone", "days", "fee", "cod"),
        [
            ("Lalitpur", "local", (2, 3), 10000, True),
            ("Kaski", "city", (3, 4), 15000, True),
            ("Gorkha", "hill", (4, 5), 20000, True),
            ("Humla", "remote", (6, 9), 35000, False),
        ],
    )
    def test_estimate_by_district(
        self,
        client: TestClient,
        offers: dict[str, uuid.UUID],
        district: str,
        zone: str,
        days: tuple[int, int],
        fee: int,
        cod: bool,
    ) -> None:
        body = client.get(
            f"{API}/delivery/estimate",
            params={"district": district, "offer_id": [str(offers["K1"])]},
        ).json()

        (est,) = body["estimates"]
        assert body["district"] == district
        assert (est["zone"], (est["days_min"], est["days_max"])) == (zone, days)
        assert (est["fee_paisa"], est["cod_available"]) == (fee, cod)

    def test_estimate_is_relative_to_the_sellers_district(
        self, client: TestClient, offers: dict[str, uuid.UUID]
    ) -> None:
        body = client.get(
            f"{API}/delivery/estimate",
            params={"district": "kaski", "offer_id": [str(offers["K1"]), str(offers["P1"])]},
        ).json()

        assert [e["zone"] for e in body["estimates"]] == ["city", "local"]
        assert body["district"] == "Kaski"

    def test_unknown_district(self, client: TestClient, offers: dict[str, uuid.UUID]) -> None:
        response = client.get(
            f"{API}/delivery/estimate",
            params={"district": "Pokhara", "offer_id": [str(offers["K1"])]},
        )

        assert response.status_code == 400
        assert response.json()["code"] == "unknown_district"

    @pytest.mark.parametrize(("offers_asked", "status"), [(100, 200), (101, 422)])
    def test_estimate_offer_limit(self, client: TestClient, offers_asked: int, status: int) -> None:
        """Enough for a shoe: ten sellers with ten sizes each."""
        ids = [str(uuid.uuid4()) for _ in range(offers_asked)]

        response = client.get(
            f"{API}/delivery/estimate", params={"district": "Kaski", "offer_id": ids}
        )

        assert response.status_code == status


class TestAddresses:
    def test_first_address_is_the_default_and_carries_quality_flags(
        self, client: TestClient, buyer: User
    ) -> None:
        body = save_address(client, landmark=None, ward=None, phone="+977-9800000002")

        assert body["is_default"] is True
        assert body["phone"] == "9800000002"
        assert body["quality_flags"] == ["missing_ward", "missing_landmark"]

    def test_new_default_replaces_the_old_one(self, client: TestClient, buyer: User) -> None:
        first = save_address(client)
        second = save_address(client, tole="Damside", is_default=True)

        listed = client.get(f"{API}/addresses").json()

        assert [a["id"] for a in listed] == [second["id"], first["id"]]
        assert [a["is_default"] for a in listed] == [True, False]

    def test_update(self, client: TestClient, buyer: User) -> None:
        saved = save_address(client)

        response = client.put(
            f"{API}/addresses/{saved['id']}",
            json={**ADDRESS, "landmark": "Behind the Barahi temple"},
            headers=csrf_headers(client),
        )

        assert response.json()["landmark"] == "Behind the Barahi temple"

    def test_deleting_the_default_promotes_another(self, client: TestClient, buyer: User) -> None:
        first = save_address(client)
        save_address(client, tole="Damside")

        response = client.delete(f"{API}/addresses/{first['id']}", headers=csrf_headers(client))

        assert response.status_code == 204
        (remaining,) = client.get(f"{API}/addresses").json()
        assert remaining["is_default"] is True

    def test_buyers_cannot_see_or_change_each_others_addresses(
        self, client: TestClient, app: Any, db_session: Session, buyer: User
    ) -> None:
        saved = save_address(client)

        with TestClient(app) as other:
            login(other, make_user(db_session))
            headers = csrf_headers(other)
            assert other.get(f"{API}/addresses").json() == []
            assert (
                other.put(f"{API}/addresses/{saved['id']}", json=ADDRESS, headers=headers)
            ).status_code == 404
            assert (
                other.delete(f"{API}/addresses/{saved['id']}", headers=headers)
            ).status_code == 404

    def test_address_limit(
        self, client: TestClient, buyer: User, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        from app.modules.checkout import service

        monkeypatch.setattr(service, "MAX_ADDRESSES", 1)
        save_address(client)

        response = client.post(f"{API}/addresses", json=ADDRESS, headers=csrf_headers(client))

        assert response.json()["code"] == "address_limit"

    def test_district_must_match_province(self, client: TestClient, buyer: User) -> None:
        response = client.post(
            f"{API}/addresses",
            json={**ADDRESS, "district": "Morang"},
            headers=csrf_headers(client),
        )

        assert response.status_code == 422

    def test_guests_have_no_saved_addresses(self, client: TestClient) -> None:
        assert client.get(f"{API}/addresses").status_code == 401

    def test_sellers_have_no_saved_addresses(self, client: TestClient, db_session: Session) -> None:
        login(client, make_user(db_session, UserRole.SELLER))

        assert client.get(f"{API}/addresses").status_code == 403


class TestQuote:
    def test_guest_checkout_with_a_typed_address(
        self, client: TestClient, offers: dict[str, uuid.UUID]
    ) -> None:
        add_to_cart(client, offers["K1"])
        add_to_cart(client, offers["P1"])

        body = quote(client, {"address": ADDRESS}).json()

        kettle, pashmina = body["shipments"]
        assert (kettle["zone"], kettle["delivery_fee_paisa"]) == ("city", 15000)
        assert (pashmina["zone"], pashmina["delivery_fee_paisa"]) == ("local", 0)
        assert kettle["latest_date"] >= kettle["earliest_date"]
        assert body["subtotal_paisa"] == 7000
        assert body["total_paisa"] == 7000 + 15000
        assert body["address"]["quality_flags"] == []
        options = {o["method"]: o for o in body["payment_options"]}
        assert options["cod"] == {
            "method": "cod",
            "available": False,
            "reason": "cod_not_offered",
            "deposit_paisa": 0,
            "deposit_reasons": [],
        }
        assert options["esewa"]["reason"] == "coming_soon"

    def test_buyer_quotes_a_saved_address(
        self, client: TestClient, buyer: User, offers: dict[str, uuid.UUID]
    ) -> None:
        add_to_cart(client, offers["K1"])
        saved = save_address(client, landmark="near")

        body = quote(client, {"address_id": saved["id"]}).json()

        assert body["address"]["district"] == "Kaski"
        assert body["address"]["quality_flags"] == ["short_landmark"]
        assert body["payment_options"][0] == {
            "method": "cod",
            "available": True,
            "reason": None,
            "deposit_paisa": 0,
            "deposit_reasons": [],
        }

    def test_no_cod_to_remote_districts(
        self, client: TestClient, offers: dict[str, uuid.UUID]
    ) -> None:
        add_to_cart(client, offers["K1"])
        humla = {**ADDRESS, "province": "Karnali", "district": "Humla", "municipality": "Simkot"}

        body = quote(client, {"address": humla}).json()

        assert body["payment_options"][0]["reason"] == "cod_not_in_area"

    def test_someone_elses_address_cannot_be_used(
        self,
        client: TestClient,
        app: Any,
        db_session: Session,
        buyer: User,
        offers: dict[str, uuid.UUID],
    ) -> None:
        saved = save_address(client)

        with TestClient(app) as guest:
            add_to_cart(guest, offers["K1"])
            response = quote(guest, {"address_id": saved["id"]})

        assert response.status_code == 404
        assert response.json()["code"] == "address_not_found"

    def test_empty_cart_is_not_ready(self, client: TestClient) -> None:
        response = quote(client, {"address": ADDRESS})

        assert response.status_code == 409
        assert response.json()["code"] == "cart_not_ready"

    def test_cart_with_a_problem_is_not_ready(
        self, client: TestClient, db_session: Session, offers: dict[str, uuid.UUID]
    ) -> None:
        add_to_cart(client, offers["K1"])
        kettle = db_session.get(Offer, offers["K1"])
        assert kettle is not None
        kettle.stock = 0
        db_session.commit()

        assert quote(client, {"address": ADDRESS}).json()["code"] == "cart_not_ready"
