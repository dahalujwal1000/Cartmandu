# ruff: noqa: F811 (the as_user fixture is shared from test_reviews)
"""Seller PAN/VAT documents for verification (Nepal roadmap N12)."""

import io
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy.orm import Session

from app.modules.media import service as media_service
from app.modules.users.models import User, UserRole
from tests.factories.users import csrf_headers, make_user
from tests.integration.test_reviews import as_user  # noqa: F401

API = "/api/v1"
PDF = b"%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n"


@pytest.fixture(autouse=True)
def media_root(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    monkeypatch.setattr(media_service, "root", lambda: tmp_path)
    return tmp_path


def image(fmt: str) -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", (900, 600), (240, 240, 230)).save(buffer, fmt)
    return buffer.getvalue()


def send(c: TestClient, body: bytes, media_type: str) -> Any:
    return c.post(
        f"{API}/seller/kyc-document",
        content=body,
        headers={**csrf_headers(c), "Content-Type": media_type},
    )


@pytest.fixture
def seller(db_session: Session) -> User:
    return make_user(db_session, UserRole.SELLER)


@pytest.fixture
def sc(seller: User, as_user: Callable[[User], TestClient]) -> TestClient:
    return as_user(seller)


@pytest.fixture
def admin(db_session: Session, as_user: Callable[[User], TestClient]) -> TestClient:
    return as_user(make_user(db_session, UserRole.ADMIN))


def document_url(seller: User) -> str:
    return f"{API}/admin/sellers/{seller.id}/kyc-document"


def test_a_seller_uploads_a_pdf_and_only_an_admin_can_open_it(
    sc: TestClient, admin: TestClient, seller: User
) -> None:
    r = send(sc, PDF, "application/pdf")

    assert r.status_code == 201, r.text
    mine = sc.get(f"{API}/seller/kyc-document").json()
    assert mine["content_type"] == "application/pdf" and mine["uploaded_at"]
    opened = admin.get(document_url(seller))
    assert opened.status_code == 200
    assert opened.content == PDF
    assert opened.headers["content-type"] == "application/pdf"
    assert opened.headers["cache-control"] == "no-store"
    assert opened.headers["x-content-type-options"] == "nosniff"
    assert "sandbox" in opened.headers["content-security-policy"]


def test_nobody_but_an_admin_reaches_the_document(
    client: TestClient,
    db_session: Session,
    as_user: Callable[[User], TestClient],
    sc: TestClient,
    seller: User,
    media_root: Path,
) -> None:
    send(sc, PDF, "application/pdf")
    other_seller = as_user(make_user(db_session, UserRole.SELLER))
    buyer = as_user(make_user(db_session))

    assert client.get(document_url(seller)).status_code == 401
    for who in (sc, other_seller, buyer):
        assert who.get(document_url(seller)).status_code == 403
    # No public photo URL leads to it either: the file lives outside the public photo folders.
    stored = [p for p in media_root.rglob("*") if p.is_file()]
    assert len(stored) == 1 and "private" in stored[0].parts


@pytest.mark.parametrize(("fmt", "media_type"), [("JPEG", "image/jpeg"), ("PNG", "image/png")])
def test_photos_of_the_certificate_are_accepted_and_re_encoded(
    fmt: str, media_type: str, sc: TestClient, admin: TestClient, seller: User
) -> None:
    assert send(sc, image(fmt), media_type).status_code == 201

    opened = admin.get(document_url(seller))

    assert opened.headers["content-type"] == "image/webp"
    assert Image.open(io.BytesIO(opened.content)).format == "WEBP"


@pytest.mark.parametrize(
    ("body", "media_type", "status"),
    [
        (image("GIF"), "image/gif", 415),
        (b"not a pdf at all", "application/pdf", 415),
        (image("PNG"), "image/jpeg", 415),
        (b"%PDF-1.4\n" + b"0" * 5_000_001, "application/pdf", 413),
    ],
)
def test_only_jpg_png_and_pdf_up_to_5_mb(
    body: bytes, media_type: str, status: int, sc: TestClient
) -> None:
    assert send(sc, body, media_type).status_code == status


def test_only_sellers_upload_one_and_the_general_upload_refuses_kyc(
    db_session: Session, as_user: Callable[[User], TestClient], sc: TestClient
) -> None:
    buyer = as_user(make_user(db_session))

    assert send(buyer, PDF, "application/pdf").status_code == 403
    r = sc.post(
        f"{API}/media",
        params={"purpose": "kyc"},
        content=image("PNG"),
        headers={**csrf_headers(sc), "Content-Type": "image/png"},
    )
    assert r.status_code == 403


def test_a_new_upload_replaces_the_old_one(
    sc: TestClient, admin: TestClient, seller: User, media_root: Path
) -> None:
    send(sc, PDF, "application/pdf")
    send(sc, image("PNG"), "image/png")

    assert admin.get(document_url(seller)).headers["content-type"] == "image/webp"
    assert len([p for p in media_root.rglob("*") if p.is_file()]) == 1


def test_the_verification_screen_shows_that_a_document_is_there(
    sc: TestClient, admin: TestClient, seller: User
) -> None:
    send(sc, PDF, "application/pdf")

    rows = admin.get(f"{API}/admin/sellers", params={"status": "pending"}).json()["items"]

    [row] = [r for r in rows if r["user_id"] == str(seller.id)]
    assert row["kyc_document"]["content_type"] == "application/pdf"


def test_the_document_is_deleted_30_days_after_the_decision(
    db_session: Session, sc: TestClient, admin: TestClient, seller: User, media_root: Path
) -> None:
    send(sc, PDF, "application/pdf")
    decided = datetime.now(UTC)
    r = admin.post(
        f"{API}/admin/sellers/{seller.id}/verification",
        json={"decision": "verified"},
        headers=csrf_headers(admin),
    )
    assert r.status_code == 200, r.text

    media_service.sweep(db_session, now=decided + timedelta(days=29))
    assert admin.get(document_url(seller)).status_code == 200

    media_service.sweep(db_session, now=decided + timedelta(days=30, minutes=1))
    gone = admin.get(document_url(seller))
    assert gone.status_code == 404
    assert gone.json()["code"] == "kyc_document_not_found"
    assert not [p for p in media_root.rglob("*") if p.is_file()]
