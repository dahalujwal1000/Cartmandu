"""Photo uploads (ADR 0023).

Every upload is decoded by Pillow and written again as WebP at three widths, so what we serve is
always an image we made: EXIF (GPS included), comments and anything hidden after the image data
are gone. Uploads nothing uses are deleted after 24 hours (`sweep`).
"""

import io
import shutil
import uuid
from collections.abc import Sequence
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

from PIL import Image, ImageOps, UnidentifiedImageError
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import DomainError, NotFoundError
from app.modules.media.models import MediaFile, MediaPurpose, MediaStatus

__all__ = ["MediaPurpose"]  # other modules name the purpose through this service
from app.modules.media.schemas import MediaOut

MAX_BYTES = 5_000_000
MAX_PIXELS = 40_000_000  # about 7,000 x 5,700; refuses decompression bombs
WIDTHS = (320, 640, 1200)
PENDING_HOURS = 24
# Declared type -> what Pillow must find inside.
TYPES = {"image/jpeg": "JPEG", "image/png": "PNG", "image/webp": "WEBP"}
URL = "/api/v1/media/{id}/{width}.webp"


class NotAnImageError(DomainError):
    status_code = 415
    code = "not_an_image"
    title = "Send a JPEG, PNG or WebP photo"


class ImageTooLargeError(DomainError):
    status_code = 413
    code = "image_too_large"
    title = "The photo is larger than 5 MB"


class MediaNotFoundError(NotFoundError):
    code = "media_not_found"
    title = "Photo not found"


def root() -> Path:
    return Path(get_settings().media_root)


def url(media_id: uuid.UUID, width: int) -> str:
    return URL.format(id=media_id, width=width)


def out(media: MediaFile) -> MediaOut:
    return MediaOut(
        id=media.id,
        url=url(media.id, 1200),
        thumb=url(media.id, 640),
        width=media.width,
        height=media.height,
    )


def _decode(data: bytes, media_type: str) -> Image.Image:
    expected = TYPES.get(media_type)
    if expected is None:
        raise NotAnImageError()
    try:
        with Image.open(io.BytesIO(data)) as probe:
            if probe.format != expected:
                raise NotAnImageError("The file is not the kind of image it says it is")
            if probe.width * probe.height > MAX_PIXELS:
                raise ImageTooLargeError("The photo has too many pixels")
            probe.seek(0)  # the first frame of an animation
            probe.load()
            image = ImageOps.exif_transpose(probe)  # keep the orientation, drop the EXIF
    except (UnidentifiedImageError, OSError, SyntaxError, ValueError, Image.DecompressionBombError):
        raise NotAnImageError() from None
    has_alpha = image.mode in ("RGBA", "LA", "PA") or "transparency" in image.info
    return image.convert("RGBA" if has_alpha else "RGB")


def _encode(image: Image.Image, width: int) -> tuple[bytes, int, int]:
    copy = image.copy()
    if copy.width > width:
        height = max(1, round(copy.height * width / copy.width))
        copy = copy.resize((width, height), Image.Resampling.LANCZOS)
    buffer = io.BytesIO()
    copy.save(buffer, "WEBP", quality=82, method=4)  # no exif=, so no metadata is written
    return buffer.getvalue(), copy.width, copy.height


def store(
    session: Session, owner_id: uuid.UUID, purpose: MediaPurpose, data: bytes, media_type: str
) -> MediaOut:
    if len(data) > MAX_BYTES:
        raise ImageTooLargeError()
    image = _decode(data, media_type)
    copies = {w: _encode(image, w) for w in WIDTHS}
    _, width, height = copies[WIDTHS[-1]]
    media = MediaFile(owner_id=owner_id, purpose=purpose, width=width, height=height)
    session.add(media)
    session.flush()
    folder = root() / str(media.id)
    folder.mkdir(parents=True, exist_ok=True)
    try:
        for w, (body, _, _) in copies.items():
            (folder / f"{w}.webp").write_bytes(body)
        session.commit()
    except Exception:
        shutil.rmtree(folder, ignore_errors=True)
        raise
    return out(media)


def file_path(media_id: uuid.UUID, width: int) -> Path:
    path = root() / str(media_id) / f"{width}.webp"
    if width not in WIDTHS or not path.is_file():
        raise MediaNotFoundError()
    return path


def image(media_id: uuid.UUID, alt: str) -> dict[str, Any]:
    """The shape stored in `products.images` and `reviews.photos` (catalog ImageResponse)."""
    return {
        "url": url(media_id, 1200),
        "thumb": url(media_id, 640),
        "alt": alt,
        "source": "upload",
        "media_id": str(media_id),
    }


def attach(
    session: Session,
    owner_id: uuid.UUID,
    ids: Sequence[uuid.UUID],
    purpose: MediaPurpose,
    *,
    alt: str,
) -> list[dict[str, Any]]:
    """Mark the owner's uploads as used and return them as images, in the order given. Another
    user's upload, or one sent for another purpose, is not found. Does not commit."""
    wanted = list(dict.fromkeys(ids))
    if not wanted:
        return []
    rows = {
        m.id: m
        for m in session.scalars(
            select(MediaFile).where(
                MediaFile.id.in_(wanted),
                MediaFile.owner_id == owner_id,
                MediaFile.purpose == purpose,
            )
        )
    }
    if len(rows) != len(wanted):
        raise MediaNotFoundError()
    for m in rows.values():
        m.status = MediaStatus.ATTACHED
    return [image(i, alt) for i in wanted]


def release(
    session: Session, images: Sequence[dict[str, Any]], keep: Sequence[dict[str, Any]]
) -> None:
    """Uploads that were in `images` but are not in `keep` go back to pending, for the sweep."""
    kept = {i.get("media_id") for i in keep}
    gone = [
        uuid.UUID(i["media_id"]) for i in images if i.get("media_id") and i["media_id"] not in kept
    ]
    for m in session.scalars(select(MediaFile).where(MediaFile.id.in_(gone))) if gone else []:
        m.status = MediaStatus.PENDING
        m.created_at = datetime.now(UTC)


def sweep(session: Session, *, now: datetime | None = None) -> int:
    """Delete uploads left unused for 24 hours, files first."""
    cutoff = (now or datetime.now(UTC)) - timedelta(hours=PENDING_HOURS)
    ids = list(
        session.scalars(
            select(MediaFile.id).where(
                MediaFile.status == MediaStatus.PENDING, MediaFile.created_at < cutoff
            )
        )
    )
    for media_id in ids:
        shutil.rmtree(root() / str(media_id), ignore_errors=True)
    if ids:
        session.execute(delete(MediaFile).where(MediaFile.id.in_(ids)))
        session.commit()
    return len(ids)
