"""Search and autosuggest against a real PostgreSQL with pg_trgm."""

from dataclasses import replace
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.modules.catalog.importing import ProductRecord, import_catalogue
from tests.factories.catalog import offer, product, seller

API = "/api/v1"


def item(ref: str, name: str, name_ne: str, romanized: str, **kw: str) -> ProductRecord:
    record = product(ref, name=name, offers=[offer("S1", 1000)], **kw)
    return replace(record, name_ne=name_ne, name_romanized=romanized)


@pytest.fixture
def catalogue(db_session: Session) -> None:
    import_catalogue(
        db_session,
        [seller("S1")],
        [
            item("Q1", "Goldstar G10 Sports Shoes", "जुत्ता", "shoes juta jutta"),
            item("Q2", "Bata Formal Leather Shoes", "जुत्ता", "shoes juta jutta"),
            item(
                "Q3",
                "Ilam Orthodox Tea 250g",
                "चिया",
                "tea chiya",
                category="Groceries & Pets",
                subcategory="Beverages",
            ),
            item(
                "Q4",
                "Samsung Galaxy A15",
                "मोबाइल",
                "mobile phone mobail",
                category="Electronic Devices",
                subcategory="Mobiles",
            ),
            item(
                "Q5",
                "Bike Phone Holder",
                "बाइक सामान",
                "bike motorbike baik",
                category="Automotive & Motorbike",
                subcategory="Accessories",
            ),
        ],
        demo_password="test-password-123",
    )


def search(client: TestClient, q: str, **params: str) -> dict[str, Any]:
    response = client.get(f"{API}/products", params={"q": q, **params})
    assert response.status_code == 200, response.text
    body: dict[str, Any] = response.json()
    return body


def names(body: dict[str, Any]) -> list[str]:
    return [i["name_en"] for i in body["items"]]


@pytest.mark.usefixtures("catalogue")
class TestSearch:
    @pytest.mark.parametrize("q", ["juta", "जुत्ता", "shoes", "JUTA", "jutaa"])
    def test_demo_gate_romanized_devanagari_english_and_typo(
        self, client: TestClient, q: str
    ) -> None:
        # Demo 1 exit gate: "juta" and "जुत्ता" both find shoes.
        assert sorted(names(search(client, q))) == [
            "Bata Formal Leather Shoes",
            "Goldstar G10 Sports Shoes",
        ]

    def test_tea_in_both_scripts(self, client: TestClient) -> None:
        assert (
            names(search(client, "chiya"))
            == names(search(client, "चिया"))
            == ["Ilam Orthodox Tea 250g"]
        )

    def test_product_type_outranks_a_word_in_the_title(self, client: TestClient) -> None:
        assert names(search(client, "mobile")) == ["Samsung Galaxy A15", "Bike Phone Holder"]

    def test_the_kind_of_product_outranks_a_word_in_the_nepali_name(
        self, client: TestClient, db_session: Session
    ) -> None:
        holder = item("Q5", "Bike Phone Holder", "बाइकको मोबाइल होल्डर", "bike baik")
        phone = item("Q4", "Samsung Galaxy A15", "सामसुङ ग्यालेक्सी A15", "phone मोबाइल")
        import_catalogue(db_session, [seller("S1")], [holder, phone], demo_password="x" * 12)

        assert names(search(client, "मोबाइल")) == ["Samsung Galaxy A15", "Bike Phone Holder"]

    def test_all_words_must_match(self, client: TestClient) -> None:
        body = search(client, "goldstar juta")

        assert body["match"] == "all"
        assert names(body) == ["Goldstar G10 Sports Shoes"]

    def test_falls_back_to_any_word_and_says_so(self, client: TestClient) -> None:
        body = search(client, "juta zzzz")

        assert body["match"] == "any"
        assert len(body["items"]) == 2

    def test_nothing_found(self, client: TestClient) -> None:
        body = search(client, "xyzzy")

        assert body["items"] == []
        assert body["match"] == "all"

    def test_a_bigger_misspelling_finds_similar_products_and_says_so(
        self, client: TestClient
    ) -> None:
        body = search(client, "orthdxo")  # too far off for the normal limit

        assert names(body) == ["Ilam Orthodox Tea 250g"]
        assert body["match"] == "similar"

    def test_similar_products_are_only_a_last_resort(self, client: TestClient) -> None:
        body = search(client, "orthdxo juta")  # "juta" alone already finds something

        assert body["match"] == "any"
        assert len(body["items"]) == 2

    def test_later_pages_of_similar_products_stay_similar(self, client: TestClient) -> None:
        first = search(client, "shooes", limit="1")
        second = search(client, "shooes", limit="1", cursor=first["next_cursor"])

        assert (first["match"], second["match"]) == ("similar", "similar")
        assert sorted(names(first) + names(second)) == [
            "Bata Formal Leather Shoes",
            "Goldstar G10 Sports Shoes",
        ]

    def test_search_combines_with_category_filter(self, client: TestClient) -> None:
        assert names(search(client, "phone", category="electronic-devices")) == [
            "Samsung Galaxy A15"
        ]

    def test_like_wildcards_are_literal(self, client: TestClient) -> None:
        assert search(client, "_")["items"] == []

    def test_blank_query_lists_everything_newest_first(self, client: TestClient) -> None:
        body = search(client, "   ")

        assert body["match"] == "none"
        assert len(body["items"]) == 5

    def test_query_length_is_limited(self, client: TestClient) -> None:
        assert client.get(f"{API}/products", params={"q": "a" * 201}).status_code == 422


@pytest.mark.usefixtures("catalogue")
class TestSuggest:
    def test_suggests_products_and_categories(self, client: TestClient) -> None:
        body = client.get(f"{API}/search/suggest", params={"q": "मोबाइल"}).json()

        assert [c["slug"] for c in body["categories"]] == ["electronic-devices-mobiles"]
        assert body["products"][0]["name_en"] == "Samsung Galaxy A15"
        assert body["products"][0]["best_price_paisa"] == 1000

    def test_partial_word(self, client: TestClient) -> None:
        body = client.get(f"{API}/search/suggest", params={"q": "jut"}).json()

        assert len(body["products"]) == 2

    def test_empty_query_returns_nothing(self, client: TestClient) -> None:
        body = client.get(f"{API}/search/suggest", params={"q": ""}).json()

        assert body == {"query": "", "categories": [], "products": []}

    def test_rate_limited(self, client: TestClient) -> None:
        statuses = {
            client.get(f"{API}/search/suggest", params={"q": "a"}).status_code for _ in range(121)
        }

        assert 429 in statuses
