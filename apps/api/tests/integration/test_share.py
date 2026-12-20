# ruff: noqa: F811 (fixtures shared from test_reviews)
"""Share pages, sitemap and robots.txt (M9)."""

from datetime import UTC, datetime
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import update
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.modules.catalog.models import Offer, Product
from tests.integration.test_reviews import shop  # noqa: F401

API = "/api/v1"


def test_share_page_has_preview_tags_and_escapes_names(
    client: TestClient, db_session: Session, shop: dict[str, Any]
) -> None:
    db_session.execute(
        update(Product)
        .where(Product.slug == "product-k1")
        .values(name_en='Kettle "Deluxe" <script>alert(1)</script> & Co')
    )
    db_session.commit()
    r = client.get(f"{API}/share/products/product-k1")
    assert r.status_code == 200
    assert r.headers["content-type"].startswith("text/html")
    html = r.text
    assert "<script>" not in html
    assert "&lt;script&gt;" in html and "&quot;Deluxe&quot;" in html and "&amp; Co" in html
    assert '<meta property="og:title"' in html
    assert "Rs. 2,000 on Cartmandu" in html
    assert 'url=http://localhost:5173/products/product-k1"' in html
    assert '<meta name="robots" content="noindex">' in html  # previews only, never indexed


def test_deleted_products_have_no_share_page(
    client: TestClient, db_session: Session, shop: dict[str, Any]
) -> None:
    db_session.execute(
        update(Product).where(Product.slug == "product-k1").values(deleted_at=datetime.now(UTC))
    )
    db_session.commit()
    assert client.get(f"{API}/share/products/product-k1").status_code == 404
    assert client.get(f"{API}/share/products/nothing-here").status_code == 404


@pytest.fixture
def index_catalogue(monkeypatch: pytest.MonkeyPatch) -> Any:
    monkeypatch.setenv("SEO_INDEX_CATALOGUE", "true")
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()


def test_sitemap_lists_only_project_pages_by_default(
    client: TestClient, shop: dict[str, Any]
) -> None:
    r = client.get(f"{API}/sitemap.xml")
    assert r.status_code == 200 and r.headers["content-type"].startswith("application/xml")
    assert "<loc>http://localhost:5173/</loc>" in r.text
    assert "<loc>http://localhost:5173/about</loc>" in r.text
    assert r.text.count("<loc>") == 2  # the synthetic catalogue stays out of search engines
    assert "/products" not in r.text


def test_sitemap_lists_products_on_sale_only_when_catalogue_indexed(
    client: TestClient, db_session: Session, shop: dict[str, Any], index_catalogue: None
) -> None:
    db_session.execute(update(Offer).where(Offer.id == shop["socks"]).values(is_active=False))
    db_session.commit()
    r = client.get(f"{API}/sitemap.xml")
    assert r.status_code == 200
    assert "<loc>http://localhost:5173/about</loc>" in r.text
    assert "/products/product-k1</loc>" in r.text
    assert "product-s1" not in r.text  # its only listing is hidden
    assert "<lastmod>" in r.text


def test_robots_points_at_the_sitemap(client: TestClient) -> None:
    text = client.get(f"{API}/robots.txt").text
    assert "Sitemap: http://localhost:5173/sitemap.xml" in text
    assert "Disallow: /checkout" in text and "Allow: /api/v1/share/" in text
