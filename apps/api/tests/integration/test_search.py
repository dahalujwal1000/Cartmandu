"""Search and autosuggest against a real PostgreSQL with pg_trgm."""

from dataclasses import replace
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.modules.catalog.importing import ProductRecord, import_catalogue
from app.modules.catalog.models import Product
from app.modules.search.service import add_synonym, clear_synonym_cache
from app.modules.search.spelling import fold
from tests.factories.catalog import NOW, offer, product, seller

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

    def test_what_is_only_this_comes_before_what_is_made_for_it(
        self, client: TestClient, db_session: Session
    ) -> None:
        cover = item("Q5", "Back Cover", "मोबाइल कभर", "cover mobile cover phone case accessories")
        phone = item("Q4", "Samsung Galaxy A15", "मोबाइल", "mobile mobiles phone")
        import_catalogue(db_session, [seller("S1")], [cover, phone], demo_password="x" * 12)

        assert names(search(client, "mobile"))[:2] == ["Samsung Galaxy A15", "Back Cover"]

    def test_of_a_shared_kind_the_one_with_the_word_in_its_name_comes_first(
        self, client: TestClient, db_session: Session
    ) -> None:
        # The data set has one kind for both: "पेटी / टोपी".
        kind = "belt cap peti topi पेटी / टोपी"
        belt = item("Q5", "Classic Dress Belt", "क्लासिक ड्रेस बेल्ट", kind)
        cap = item("Q4", "Fitted Cap", "फिटेड क्याप", kind)
        import_catalogue(db_session, [seller("S1")], [belt, cap], demo_password="x" * 12)

        assert names(search(client, "cap")) == ["Fitted Cap", "Classic Dress Belt"]
        assert names(search(client, "belt")) == ["Classic Dress Belt", "Fitted Cap"]
        assert names(search(client, "टोपि")) == ["Fitted Cap", "Classic Dress Belt"]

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
        first = search(client, "xshoes", limit="1")
        second = search(client, "xshoes", limit="1", cursor=first["next_cursor"])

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
class TestMisspelled:
    """A word that the shop does not have, and that is close to one it has."""

    @pytest.mark.parametrize(
        ("typed", "meant"),
        [
            ("moblie", "mobile"),
            ("Shose", "shoes"),
            ("joota", "juta"),
            ("motorbyke", "motorbike"),
        ],
    )
    def test_finds_what_was_meant_and_says_so(
        self, client: TestClient, typed: str, meant: str
    ) -> None:
        body = search(client, typed)

        assert body["corrected"] == meant
        assert body["match"] == "all"
        assert names(body) == names(search(client, meant)) != []

    def test_can_be_searched_as_it_was_typed(self, client: TestClient) -> None:
        body = search(client, "moblie", as_typed="true")

        assert body["corrected"] is None
        assert names(body) == []

    def test_only_the_wrong_word_changes(self, client: TestClient) -> None:
        body = search(client, "Sports shose goldstar")

        assert body["corrected"] == "sports shoes goldstar"
        assert names(body) == ["Goldstar G10 Sports Shoes"]

    def test_beside_a_word_that_nothing_has(self, client: TestClient) -> None:
        body = search(client, "moblie zzzz")

        assert body["corrected"] == "mobile zzzz"
        assert body["match"] == "any"
        assert names(body) == ["Samsung Galaxy A15", "Bike Phone Holder"]

    @pytest.mark.parametrize(
        "typed",
        [
            "shoes",
            "holder",
            "mobil",  # the start of one
            "samsung galaxy",
            "cycle",  # a word that the shop knows, and has nothing of
            "holdar",  # only one product has this word: its own name could be the mistake
        ],
    )
    def test_other_searches_stay_as_they_are(self, client: TestClient, typed: str) -> None:
        assert search(client, typed)["corrected"] is None

    def test_an_admin_synonym_is_a_word_too(self, client: TestClient, db_session: Session) -> None:
        assert search(client, "moblie")["corrected"] == "mobile"

        add_synonym(db_session, "moblie", ["tea"], created_by=None)
        clear_synonym_cache()
        body = search(client, "moblie")

        assert (body["corrected"], names(body)) == (None, ["Ilam Orthodox Tea 250g"])

    def test_later_pages_stay_corrected(self, client: TestClient) -> None:
        first = search(client, "shose", limit="1")
        second = search(client, "shose", limit="1", cursor=first["next_cursor"])

        assert (first["corrected"], second["corrected"]) == ("shoes", "shoes")
        assert sorted(names(first) + names(second)) == [
            "Bata Formal Leather Shoes",
            "Goldstar G10 Sports Shoes",
        ]

    def test_products_that_are_gone_do_not_count(
        self, client: TestClient, db_session: Session
    ) -> None:
        db_session.execute(update(Product).values(deleted_at=NOW))

        assert search(client, "moblie")["corrected"] is None

    @pytest.mark.parametrize("typed", ["moblie", "mobl"])  # and before it is finished
    def test_suggestions_are_for_what_was_meant(self, client: TestClient, typed: str) -> None:
        body = client.get(f"{API}/search/suggest", params={"q": typed}).json()

        assert body["query"] == typed
        assert body["products"][0]["name_en"] == "Samsung Galaxy A15"
        assert [c["slug"] for c in body["categories"]] == ["electronic-devices-mobiles"]


@pytest.fixture
def departments(db_session: Session) -> None:
    kids, small = "Kids' Fashion", {"category": "TV & Home Appliances", "subcategory": "Small"}
    boys, girls, baby = "Boys' Clothes", "Girls' Clothes", "Baby Clothes"
    toys = {"category": "Babies & Toys", "subcategory": "Toys"}
    food = {"category": "Groceries & Pets", "subcategory": "Staples"}
    women = {"category": "Women's Fashion", "subcategory": "Ethnic Wear"}
    records = [
        item("D1", "Boys' Plain T-Shirt", "टिसर्ट", "tshirt", category=kids, subcategory=boys),
        item("D2", "Girls' Party Dress", "ड्रेस", "dress", category=kids, subcategory=girls),
        item("D3", "Knit Romper", "लुगा", "romper", category=kids, subcategory=baby),
        item("D4", "Red Canvas High Tops", "जुत्ता", "shoes", category=kids, subcategory="Footwear"),
        item("D5", "Kids Volume Limited Headphones", "हेडफोन", "headphone"),
        item("D6", "Wooden Blocks", "खेलौना", "toy", **toys),
        item("D7", "Chilka Moong Dal", "दाल", "dal lentils", **food),
        item("D8", "Cotton Kurta Set", "कुर्ता", "kurta", **women),
        item("D9", "Powder Detergents", "साबुन", "soap", **food),
        item("D10", "Basmati Rice 5kg", "चामल", "rice chamal", **food),
        item("D11", "Electric Rice Cooker 1.8L", "राइस कुकर", "rice cooker", **small),
        item("D12", "Leather Tote", "ह्यान्डब्याग", "handbag bag jhola", **women),
        item("D13", "College Backpack", "झोला / ब्याग", "backpack bag jhola"),
        item("D14", "XL Bean Bag Cover", "बिन ब्याग", "bean bag"),
    ]
    import_catalogue(db_session, [seller("S1")], records, demo_password="test-password-123")


@pytest.mark.usefixtures("departments")
class TestDepartments:
    """ "kids" is a part of the shop, not only a word in a name (ADR 0004)."""

    @pytest.mark.parametrize("q", ["kids", "children", "child", "बालबालिका", "बच्चाको"])
    def test_finds_all_of_it_before_anything_else(self, client: TestClient, q: str) -> None:
        found = names(search(client, q))
        assert set(found[:4]) == {
            "Boys' Plain T-Shirt",
            "Girls' Party Dress",
            "Knit Romper",
            "Red Canvas High Tops",
        }
        assert "Wooden Blocks" in found[4:]
        assert "Chilka Moong Dal" not in found

    def test_a_kind_within_it(self, client: TestClient) -> None:
        for q in ("kids shoes", "बच्चाको जुत्ता", "boys shoes"):
            body = search(client, q)
            assert (names(body), body["match"]) == (["Red Canvas High Tops"], "all"), q
        assert names(search(client, "kids toys")) == ["Wooden Blocks"]

    def test_ladies_and_gents(self, client: TestClient) -> None:
        assert set(names(search(client, "ladies"))) == {"Cotton Kurta Set", "Leather Tote"}
        body = search(client, "gents")
        assert "Powder Detergents" not in names(body)

    def test_only_a_part_of_it(self, client: TestClient) -> None:
        assert names(search(client, "girls"))[0] == "Girls' Party Dress"
        assert "Boys' Plain T-Shirt" not in names(search(client, "girls"))

    def test_the_other_filters_still_narrow(self, client: TestClient) -> None:
        body = search(client, "kids", category="kids-fashion-footwear")
        assert names(body) == ["Red Canvas High Tops"]
        assert search(client, "kids", max_price="1")["items"] == []

    def test_what_an_admin_added_counts_too(self, client: TestClient, db_session: Session) -> None:
        add_synonym(db_session, "gents", ["blocks"], None)
        db_session.commit()
        clear_synonym_cache()
        assert "Wooden Blocks" in names(search(client, "gents"))

    def test_is_suggested(self, client: TestClient) -> None:
        body = client.get(f"{API}/search/suggest", params={"q": "child"}).json()
        assert body["categories"][0]["name_en"] == "Kids' Fashion"


@pytest.fixture
def childrens_shoes(db_session: Session, departments: None) -> None:
    """All in one category: only their names say for whom they are."""
    place = {"category": "Kids' Fashion", "subcategory": "Footwear"}
    pairs = [
        ("F1", "Baby Star Print Shoes", "शिशुको तारा छापेको कालो जुत्ता", "shoes"),
        ("F2", "Girls' Bow Mary Jane Shoes", "केटीको बो भएको जुत्ता", "shoes"),
        ("F3", "Boys' Black School Shoes", "केटाको कालो स्कूल जुत्ता", "shoes"),
        ("F4", "Boys' and Girls' Blue Shoes", "केटा र केटीको निलो जुत्ता", "shoes"),
        ("F5", "Kids' Brown Shoes", "बच्चाको खैरो जुत्ता", "shoes"),
        ("F6", "Girls' Pink Sandals", "केटीको गुलाबी स्यान्डल", "sandals"),
        ("F7", "Kids' Strap Sandals", "बच्चाको फित्ते स्यान्डल", "sandals"),
        ("F8", "Women's Leather Shoes", "महिलाको जुत्ता", "shoes"),
    ]
    women = {"category": "Women's Fashion", "subcategory": "Footwear"}
    records = [
        item(ref, name, name_ne, kind, **(women if ref == "F8" else place))
        for ref, name, name_ne, kind in pairs
    ]
    import_catalogue(db_session, [seller("S1")], records, demo_password="test-password-123")


@pytest.mark.usefixtures("childrens_shoes")
class TestBoysAndGirls:
    """Children's shoes are in one category, so the name says whose they are (ADR 0004)."""

    @pytest.mark.parametrize(
        "q", ["boys shoes", "boy shoes", "केटाको जुत्ता", "keta ko jutta", "shoes for boys"]
    )
    def test_shoes_for_boys(self, client: TestClient, q: str) -> None:
        body = search(client, q)
        found = names(body)
        assert body["match"] == "all"
        assert set(found[:2]) == {"Boys' Black School Shoes", "Boys' and Girls' Blue Shoes"}
        assert found[2] == "Kids' Brown Shoes"
        assert set(found[3:]) == {"Baby Star Print Shoes", "Red Canvas High Tops"}

    @pytest.mark.parametrize("q", ["girls shoes", "girl shoes", "केटीको जुत्ता", "keti ko jutta"])
    def test_shoes_for_girls(self, client: TestClient, q: str) -> None:
        found = names(search(client, q))
        assert set(found[:2]) == {"Girls' Bow Mary Jane Shoes", "Boys' and Girls' Blue Shoes"}
        assert found[2] == "Kids' Brown Shoes"
        assert "Boys' Black School Shoes" not in found

    def test_sandals(self, client: TestClient) -> None:
        assert names(search(client, "boys sandals")) == ["Kids' Strap Sandals"]
        assert names(search(client, "girls sandals")) == [
            "Girls' Pink Sandals",
            "Kids' Strap Sandals",
        ]

    def test_the_word_alone(self, client: TestClient) -> None:
        boys, girls = names(search(client, "boys")), names(search(client, "girls"))
        assert "Girls' Bow Mary Jane Shoes" not in boys
        assert "Boys' Black School Shoes" not in girls
        assert boys[0] == "Boys' Plain T-Shirt"

    def test_also_when_not_every_word_is_found(self, client: TestClient) -> None:
        body = search(client, "boys velvet shoes")
        assert body["match"] == "any"
        assert "Girls' Bow Mary Jane Shoes" not in names(body)

    def test_both_or_all_children(self, client: TestClient) -> None:
        for q in ("boys and girls shoes", "kids shoes"):
            found = names(search(client, q))
            assert {"Boys' Black School Shoes", "Girls' Bow Mary Jane Shoes"} <= set(found), q
            assert "Women's Leather Shoes" not in found, q


@pytest.mark.usefixtures("departments")
class TestLongerNames:
    """A rice cooker is no rice, and a bean bag is no bag."""

    @pytest.mark.parametrize("q", ["rice", "chamal", "चामल"])
    def test_rice_is_not_a_rice_cooker(self, client: TestClient, q: str) -> None:
        assert names(search(client, q)) == ["Basmati Rice 5kg"]

    @pytest.mark.parametrize("q", ["rice cooker", "cooker", "electric rice cooker"])
    def test_a_rice_cooker_is_found_by_its_own_name(self, client: TestClient, q: str) -> None:
        assert "Electric Rice Cooker 1.8L" in names(search(client, q))

    def test_it_stays_in_the_suggestions_while_typing(self, client: TestClient) -> None:
        body = client.get(f"{API}/search/suggest", params={"q": "rice"}).json()
        assert "Electric Rice Cooker 1.8L" in [p["name_en"] for p in body["products"]]

    def test_is_better_than_nothing(self, client: TestClient, db_session: Session) -> None:
        gone = update(Product).where(Product.name_en == "Basmati Rice 5kg").values(deleted_at=NOW)
        db_session.execute(gone)
        db_session.commit()
        body = search(client, "rice")
        assert (names(body), body["match"]) == (["Electric Rice Cooker 1.8L"], "similar")

    def test_bags_come_in_the_same_order_in_both_scripts(self, client: TestClient) -> None:
        found = names(search(client, "jhola"))
        assert found == names(search(client, "झोला"))
        assert sorted(found) == ["College Backpack", "Leather Tote"]


@pytest.fixture
def short_words(db_session: Session) -> None:
    """Products whose names hold a short word inside a longer one."""
    records = [
        item("W1", "Toor Dal 1kg", "वेदका रहरको दाल", "dal lentils daal"),
        item("W2", "Tan Sandals", "ट्यान रङको स्यान्डल", "sandal chappal"),
        item("W3", "Men's Loafers", "पुरुष लोफर", "shoes juta"),
        item("W4", "Women's Loafers", "महिला लोफर", "shoes juta"),
        item("W5", "Apple iPhone 5 (16GB)", "एप्पल आइफोन 5", "phone mobail"),
        item("W6", "Apple iPhone 15 (128GB)", "एप्पल आइफोन 15", "phone mobail"),
        item("W7", "Garam Masala 25kg", "गरम मसला", "spices masala"),
        item("W8", "Pashmina Shawl", "पश्मिनाको सल", "shawl pashmina"),
        item("W9", "Samsung Tote Bags", "सामसुङ झोला", "jhola"),
        item("X1", "Yonex Badminton Racket", "योनेक्स ब्याडमिन्टन र्याकेट", "badminton khel"),
        item("X2", "Bookcase 7 Shelves", "किताब राख्ने फर्निचर", "furniture"),
    ]
    # Elsewhere than in Men's Fashion, which "men" means as a whole.
    elsewhere = [replace(r, category_slug="shop", category_name_en="Shop") for r in records]
    import_catalogue(db_session, [seller("S1")], elsewhere, demo_password="test-password-123")


@pytest.mark.usefixtures("short_words")
class TestShortWords:
    """Three letters or fewer are too often part of another word."""

    @pytest.mark.parametrize(
        ("q", "found"),
        [
            ("dal", ["Toor Dal 1kg"]),  # not sanDALs
            ("दाल", ["Toor Dal 1kg"]),
            ("men", ["Men's Loafers"]),  # not woMEN's
            ("सल", ["Pashmina Shawl"]),  # not मसला
            ("iphone 5", ["Apple iPhone 5 (16GB)"]),  # not iPhone 15
            ("bag", ["Samsung Tote Bags"]),  # more than one of them
            ("kg", ["Garam Masala 25kg", "Toor Dal 1kg"]),  # a unit stands behind its number
            ("25 kg", ["Garam Masala 25kg"]),
        ],
    )
    def test_are_found_as_whole_words(self, client: TestClient, q: str, found: list[str]) -> None:
        body = search(client, q)

        assert sorted(names(body)) == found
        assert body["match"] == "all"

    def test_a_number_alone_is_not_a_search_for_everything_with_it(
        self, client: TestClient
    ) -> None:
        body = search(client, "iphone 7")  # not in the shop

        assert sorted(names(body)) == ["Apple iPhone 15 (128GB)", "Apple iPhone 5 (16GB)"]
        assert body["match"] == "any"

    def test_find_what_starts_with_them_when_nothing_else_does(self, client: TestClient) -> None:
        body = search(client, "sam")

        assert names(body) == ["Samsung Tote Bags"]
        assert body["match"] == "similar"

    def test_are_the_start_of_a_word_while_typing(self, client: TestClient) -> None:
        def suggested(q: str) -> list[str]:
            body = client.get(f"{API}/search/suggest", params={"q": q}).json()
            return [p["name_en"] for p in body["products"]]

        assert suggested("sam") == ["Samsung Tote Bags"]
        assert suggested("da") == ["Toor Dal 1kg"]


@pytest.mark.usefixtures("db_session")
class TestNepaliSpelling:
    @pytest.mark.parametrize(
        ("name_ne", "typed"),
        [
            ("पाल्पाली टोपी", "टोपि"),
            ("ऊनी सल", "शल"),
            ("सामसुङ टिभी", "सामसुंग"),
            ("शर्ट, सुती", "सर्ट"),
            ("५ तहको र्\u200dयाक", "र्याक"),
            ("वेदका चीनी", "चिनी"),
        ],
    )
    def test_a_word_is_found_however_it_is_spelled(
        self, client: TestClient, db_session: Session, name_ne: str, typed: str
    ) -> None:
        records = [item("N1", "The one", name_ne, "x"), item("N2", "Another", "काठको टेबल", "y")]
        import_catalogue(db_session, [seller("S1")], records, demo_password="test-password-123")

        body = search(client, typed)

        assert names(body) == ["The one"]
        assert body["match"] == "all"

    def test_a_correction_shows_the_spelling_of_the_shop(
        self, client: TestClient, db_session: Session
    ) -> None:
        blanket = item("N1", "Fleece Blanket", "न्यानो कम्बल", "blanket कम्बल")
        import_catalogue(db_session, [seller("S1")], [blanket], demo_password="x" * 12)

        body = search(client, "कम्बाल")

        assert (body["corrected"], names(body)) == ("कम्बल", ["Fleece Blanket"])

    def test_the_database_folds_like_the_search_does(self, db_session: Session) -> None:
        """A new rule in spelling.py needs a migration that writes the columns again."""
        name = "जुत्ता सिङ्गिङ रन्ग्ग ऊँट र्\u200dयाक शर्ट इंग्लिस वन अन्य ऋषि"
        import_catalogue(
            db_session,
            [seller("S1")],
            [item("N1", "Bottle A15", name, name)],
            demo_password="x" * 12,
        )

        saved = db_session.scalars(select(Product)).one()

        assert saved.spelled_name == fold(f"Bottle A15 {name} {saved.brand}")
        assert saved.spelled_kind == fold(name)


@pytest.mark.usefixtures("catalogue")
class TestSuggest:
    def test_suggests_products_and_categories(self, client: TestClient) -> None:
        body = client.get(f"{API}/search/suggest", params={"q": "मोबाइल"}).json()
        assert body["products"][0]["name_ne"] == "मोबाइल"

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
