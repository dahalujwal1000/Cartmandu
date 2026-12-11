# ruff: noqa: F811 (fixtures shared from test_sellers)
"""Photo uploads for listings and reviews (ADR 0023)."""

import io
import uuid
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.media import service as media_service
from app.modules.media.models import MediaFile, MediaStatus
from app.modules.users.service import UserRole
from tests.factories.users import DEFAULT_PASSWORD, csrf_headers, make_user
from tests.integration.test_reviews import buy
from tests.integration.test_sellers import NEW_PRODUCT, as_user, sa, sb, shop  # noqa: F401

API = "/api/v1"


@pytest.fixture(autouse=True)
def media_root(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    monkeypatch.setattr(media_service, "root", lambda: tmp_path)
    return tmp_path


def photo(fmt: str = "JPEG", size: tuple[int, int] = (1600, 900), **save: Any) -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", size, (180, 90, 40)).save(buffer, fmt, **save)
    return buffer.getvalue()


def with_exif() -> bytes:
    exif = Image.Exif()
    exif[0x010F] = "SecretCam"  # camera make
    exif[0x013B] = "Lat 27.7172 Lon 85.3240"  # "artist": stands in for location data
    return photo(exif=exif.tobytes())


def upload(
    c: TestClient, body: bytes, media_type: str = "image/jpeg", purpose: str = "product"
) -> Any:
    return c.post(
        f"{API}/media",
        params={"purpose": purpose},
        content=body,
        headers={**csrf_headers(c), "Content-Type": media_type},
    )


def uploaded(c: TestClient, **kw: Any) -> str:
    r = upload(c, photo(), **kw)
    assert r.status_code == 201, r.text
    return str(r.json()["id"])


class TestUpload:
    def test_a_photo_is_stored_as_webp_at_three_widths_without_metadata(
        self, sa: TestClient, media_root: Path
    ) -> None:
        r = upload(sa, with_exif())
        assert r.status_code == 201, r.text
        body = r.json()
        assert body["url"] == f"/api/v1/media/{body['id']}/1200.webp"
        assert (body["width"], body["height"]) == (1200, 675)
        assert sorted(p.name for p in (media_root / body["id"]).iterdir()) == [
            "1200.webp",
            "320.webp",
            "640.webp",
        ]

        served = sa.get(body["url"])
        assert served.status_code == 200
        assert served.headers["content-type"] == "image/webp"
        assert served.headers["cache-control"] == "public, max-age=31536000, immutable"
        assert served.headers["x-content-type-options"] == "nosniff"
        assert b"SecretCam" not in served.content and b"27.7172" not in served.content
        with Image.open(io.BytesIO(served.content)) as img:
            assert img.format == "WEBP" and not dict(img.getexif())
        with Image.open(io.BytesIO(sa.get(body["thumb"]).content)) as img:
            assert img.width == 640

    def test_a_small_photo_is_never_enlarged(self, sa: TestClient) -> None:
        r = upload(sa, photo("PNG", size=(300, 200)), "image/png")
        assert r.status_code == 201
        assert (r.json()["width"], r.json()["height"]) == (300, 200)

    def test_the_declared_type_must_match_the_image(self, sa: TestClient) -> None:
        r = upload(sa, photo("JPEG"), "image/png")
        assert r.status_code == 415
        assert r.json()["code"] == "not_an_image"

    def test_text_and_other_types_are_refused(self, sa: TestClient) -> None:
        assert upload(sa, b"<html><script>alert(1)</script></html>").status_code == 415
        assert upload(sa, b"GIF89a....", "image/gif").status_code == 415
        assert upload(sa, photo(), "image/svg+xml").status_code == 415

    def test_a_polyglot_is_reencoded_so_nothing_after_the_image_survives(
        self, sa: TestClient
    ) -> None:
        r = upload(
            sa, photo("PNG", size=(400, 300)) + b"<html><script>alert(1)</script>", "image/png"
        )
        assert r.status_code == 201
        served = sa.get(r.json()["url"]).content
        assert b"<script" not in served and served[:4] == b"RIFF"

    def test_over_5_mb_is_refused(self, sa: TestClient) -> None:
        r = upload(sa, b"\xff\xd8" + b"0" * 5_000_001)
        assert r.status_code == 413
        assert r.json()["code"] in ("image_too_large", "payload_too_large")

    def test_the_2_mb_guard_still_applies_to_every_other_route(self, sa: TestClient) -> None:
        r = sa.post(
            f"{API}/seller/products",
            content=b"{" + b" " * 2_100_000 + b"}",
            headers={**csrf_headers(sa), "Content-Type": "application/json"},
        )
        assert r.status_code == 413

    def test_who_may_upload_what(
        self,
        sa: TestClient,
        as_user: Callable[..., TestClient],
        db_session: Session,
        client: TestClient,
    ) -> None:
        buyer = as_user(make_user(db_session, UserRole.BUYER), DEFAULT_PASSWORD)
        assert upload(buyer, photo(), purpose="product").status_code == 403
        assert upload(sa, photo(), purpose="review").status_code == 403
        assert upload(buyer, photo(), purpose="review").status_code == 201
        # KYC documents (N12) have their own private route, never the public photo upload.
        assert upload(sa, photo(), purpose="kyc").status_code == 403
        assert upload(sa, photo(), purpose="banner").status_code == 422
        guest = client.post(
            f"{API}/media",
            params={"purpose": "review"},
            content=photo(),
            headers={"Content-Type": "image/jpeg"},
        )
        assert guest.status_code in (401, 403)

    def test_unknown_files_and_widths_are_not_found(self, sa: TestClient) -> None:
        media_id = uploaded(sa)
        assert sa.get(f"{API}/media/{media_id}/800.webp").status_code == 404
        assert sa.get(f"{API}/media/{uuid.uuid4()}/640.webp").status_code == 404


class TestListingPhotos:
    def create(self, c: TestClient, **changes: Any) -> Any:
        return c.post(
            f"{API}/seller/products", json={**NEW_PRODUCT, **changes}, headers=csrf_headers(c)
        )

    def test_a_new_listing_shows_its_photos_main_first(
        self, sa: TestClient, db_session: Session
    ) -> None:
        first, second = uploaded(sa), uploaded(sa)
        r = self.create(sa, photo_ids=[second, first])
        assert r.status_code == 201, r.text
        listing = r.json()
        assert [p["media_id"] for p in listing["photos"]] == [second, first]
        assert listing["image"]["thumb"] == f"/api/v1/media/{second}/640.webp"
        assert listing["can_edit_photos"] is True
        page = sa.get(f"{API}/products/{listing['product_slug']}").json()
        assert [i["media_id"] for i in page["images"]] == [second, first]
        statuses = db_session.scalars(select(MediaFile.status)).all()
        assert set(statuses) == {MediaStatus.ATTACHED}

    def test_another_sellers_upload_cannot_be_used(self, sa: TestClient, sb: TestClient) -> None:
        theirs = uploaded(sb)
        r = self.create(sa, photo_ids=[theirs])
        assert r.status_code == 404
        assert r.json()["code"] == "media_not_found"

    def test_at_most_8_photos(self, sa: TestClient) -> None:
        ids = [str(uuid.uuid4()) for _ in range(9)]
        assert self.create(sa, photo_ids=ids).status_code == 422

    def test_photos_can_be_reordered_and_removed(self, sa: TestClient, db_session: Session) -> None:
        a, b, c = uploaded(sa), uploaded(sa), uploaded(sa)
        listing = self.create(sa, photo_ids=[a, b]).json()
        r = sa.put(
            f"{API}/seller/offers/{listing['offer_id']}/photos",
            json={"photo_ids": [c, a]},
            headers=csrf_headers(sa),
        )
        assert r.status_code == 200, r.text
        assert [p["media_id"] for p in r.json()["photos"]] == [c, a]
        removed = db_session.get(MediaFile, uuid.UUID(b))
        assert removed is not None and removed.status == MediaStatus.PENDING

    def test_catalogue_products_keep_their_photos(
        self, sa: TestClient, shop: dict[str, Any]
    ) -> None:
        r = sa.put(
            f"{API}/seller/offers/{shop['offers']['K1']}/photos",
            json={"photo_ids": [uploaded(sa)]},
            headers=csrf_headers(sa),
        )
        assert r.status_code == 403
        assert r.json()["code"] == "photos_not_yours"

    def test_another_sellers_listing_is_not_found(
        self, sa: TestClient, sb: TestClient, shop: dict[str, Any]
    ) -> None:
        r = sb.put(
            f"{API}/seller/offers/{shop['offers']['K1']}/photos",
            json={"photo_ids": []},
            headers=csrf_headers(sb),
        )
        assert r.status_code == 404


class TestReviewPhotos:
    def test_a_review_carries_up_to_3_photos(
        self, db_session: Session, shop: dict[str, Any], as_user: Callable[..., TestClient]
    ) -> None:
        maya = make_user(db_session, UserRole.BUYER)
        buy(db_session, {"kettle": shop["offers"]["K1"], "SA": shop["SA"]}, maya)
        c = as_user(maya, DEFAULT_PASSWORD)
        ids = [uploaded(c, purpose="review") for _ in range(4)]
        body = {"rating": 4, "body": "Works well, the lid is a little stiff."}
        url = f"{API}/products/product-k1/reviews"
        too_many = c.post(url, json={**body, "photo_ids": ids}, headers=csrf_headers(c))
        assert too_many.status_code == 422

        r = c.post(url, json={**body, "photo_ids": ids[:2]}, headers=csrf_headers(c))
        assert r.status_code == 201, r.text
        assert [p["media_id"] for p in r.json()["photos"]] == ids[:2]
        listed = c.get(url).json()["items"][0]
        assert len(listed["photos"]) == 2

        review_id = r.json()["id"]
        assert c.delete(f"{API}/reviews/{review_id}", headers=csrf_headers(c)).status_code == 204
        statuses = {
            m.status
            for m in db_session.scalars(select(MediaFile).where(MediaFile.owner_id == maya.id))
        }
        assert statuses == {MediaStatus.PENDING}


class TestSweep:
    def test_unused_uploads_are_deleted_after_24_hours(
        self, sa: TestClient, db_session: Session, media_root: Path
    ) -> None:
        old, used = uploaded(sa), uploaded(sa)
        TestListingPhotos().create(sa, photo_ids=[used])
        now = datetime.now(UTC) + timedelta(hours=25)
        assert media_service.sweep(db_session, now=now) == 1
        assert not (media_root / old).exists() and (media_root / used).exists()
        assert db_session.get(MediaFile, uuid.UUID(old)) is None

    def test_a_fresh_upload_is_kept(self, sa: TestClient, db_session: Session) -> None:
        uploaded(sa)
        assert media_service.sweep(db_session, now=datetime.now(UTC)) == 0
