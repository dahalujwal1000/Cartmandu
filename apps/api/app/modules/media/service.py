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
from app.modules.media.schemas import KycDocumentOut, MediaOut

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


def folder(purpose: MediaPurpose, media_id: uuid.UUID) -> Path:
    """Where the copies of a photo lie. The public route reads only {root}/{id}/, so evidence
    (evidence.py) is out of its reach."""
    if purpose is MediaPurpose.EVIDENCE:
        return root() / "private" / "evidence" / str(media_id)
    return root() / str(media_id)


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
    target = folder(purpose, media.id)
    target.mkdir(parents=True, exist_ok=True)
    try:
        for w, (body, _, _) in copies.items():
            (target / f"{w}.webp").write_bytes(body)
        session.commit()
    except Exception:
        shutil.rmtree(target, ignore_errors=True)
        raise
    return out(media)


def file_path(
    media_id: uuid.UUID, width: int, purpose: MediaPurpose = MediaPurpose.PRODUCT
) -> Path:
    path = folder(purpose, media_id) / f"{width}.webp"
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
    """Mark the owner's uploads as used and return them as images. Does not commit."""
    return [image(i, alt) for i in claim(session, owner_id, ids, purpose)]


def claim(
    session: Session, owner_id: uuid.UUID, ids: Sequence[uuid.UUID], purpose: MediaPurpose
) -> list[uuid.UUID]:
    """Mark the owner's uploads as used and return their ids, in the order given. Another user's
    upload, or one sent for another purpose, is not found. Does not commit."""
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
    return wanted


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
    """Delete uploads left unused for 24 hours, and KYC documents past their deletion date
    (N12), files first."""
    at = now or datetime.now(UTC)
    cutoff = at - timedelta(hours=PENDING_HOURS)
    unused = session.execute(
        select(MediaFile.id, MediaFile.purpose).where(
            MediaFile.status == MediaStatus.PENDING, MediaFile.created_at < cutoff
        )
    ).all()
    for media_id, purpose in unused:
        shutil.rmtree(folder(purpose, media_id), ignore_errors=True)
    expired = list(
        session.scalars(
            select(MediaFile).where(
                MediaFile.purpose == MediaPurpose.KYC, MediaFile.delete_after <= at
            )
        )
    )
    for doc in expired:
        _kyc_path(doc).unlink(missing_ok=True)
    gone = [row.id for row in unused] + [d.id for d in expired]
    if gone:
        session.execute(delete(MediaFile).where(MediaFile.id.in_(gone)))
        session.commit()
    return len(gone)


# --- KYC documents (Nepal roadmap N12) ---------------------------------------------------------
# A seller's PAN/VAT certificate. Stored under {MEDIA_ROOT}/private/kyc/, which the public photo
# route cannot reach (it serves only {MEDIA_ROOT}/{uuid}/{width}.webp). Photos are re-encoded
# like listing photos, so their metadata is gone; a PDF is kept as sent, and served to admins
# only, with a sandboxing Content-Security-Policy.

KYC_TYPES = {"image/jpeg": "JPEG", "image/png": "PNG", "application/pdf": "PDF"}
KYC_KEEP_DAYS = 30
KYC_WIDTH = 2000  # wide enough to read a certificate's small print
PDF = "application/pdf"
WEBP = "image/webp"


class NotADocumentError(DomainError):
    status_code = 415
    code = "not_a_document"
    title = "Send a JPG, PNG or PDF of the certificate"


class DocumentTooLargeError(DomainError):
    status_code = 413
    code = "document_too_large"
    title = "The document is larger than 5 MB"


class KycDocumentNotFoundError(NotFoundError):
    code = "kyc_document_not_found"
    title = "No verification document"


def _kyc_path(doc: MediaFile) -> Path:
    ext = "pdf" if doc.content_type == PDF else "webp"
    return root() / "private" / "kyc" / f"{doc.id}.{ext}"


def _kyc_out(doc: MediaFile) -> KycDocumentOut:
    return KycDocumentOut(
        content_type=doc.content_type or WEBP,
        uploaded_at=doc.created_at,
        delete_after=doc.delete_after,
    )


def _kyc_rows(session: Session, owner_ids: Sequence[uuid.UUID]) -> Sequence[MediaFile]:
    if not owner_ids:
        return []
    return session.scalars(
        select(MediaFile).where(
            MediaFile.purpose == MediaPurpose.KYC, MediaFile.owner_id.in_(owner_ids)
        )
    ).all()


def store_kyc(
    session: Session, owner_id: uuid.UUID, data: bytes, media_type: str
) -> KycDocumentOut:
    """Keep a seller's certificate, replacing any earlier one. Commits."""
    if len(data) > MAX_BYTES:
        raise DocumentTooLargeError()
    kind = KYC_TYPES.get(media_type)
    if kind is None:
        raise NotADocumentError()
    if kind == "PDF":
        if not data.startswith(b"%PDF-") or b"%%EOF" not in data[-2048:]:
            raise NotADocumentError("The file is not a PDF")
        body, content_type, width, height = data, PDF, 0, 0
    else:
        try:
            decoded = _decode(data, media_type)
        except NotAnImageError:
            raise NotADocumentError("The file is not the kind of image it says it is") from None
        copy = decoded.copy()
        if copy.width > KYC_WIDTH:
            copy = copy.resize(
                (KYC_WIDTH, max(1, round(copy.height * KYC_WIDTH / copy.width))),
                Image.Resampling.LANCZOS,
            )
        buffer = io.BytesIO()
        copy.save(buffer, "WEBP", quality=90, method=4)
        body, content_type, width, height = buffer.getvalue(), WEBP, copy.width, copy.height
    for old in _kyc_rows(session, [owner_id]):
        _kyc_path(old).unlink(missing_ok=True)
        session.delete(old)
    doc = MediaFile(
        owner_id=owner_id,
        purpose=MediaPurpose.KYC,
        status=MediaStatus.ATTACHED,
        width=width,
        height=height,
        content_type=content_type,
    )
    session.add(doc)
    session.flush()
    path = _kyc_path(doc)
    path.parent.mkdir(parents=True, exist_ok=True)
    try:
        path.write_bytes(body)
        session.commit()
    except Exception:
        path.unlink(missing_ok=True)
        raise
    session.refresh(doc)
    return _kyc_out(doc)


def kyc_document(session: Session, owner_id: uuid.UUID) -> KycDocumentOut | None:
    rows = _kyc_rows(session, [owner_id])
    return _kyc_out(rows[0]) if rows else None


def kyc_documents(
    session: Session, owner_ids: Sequence[uuid.UUID]
) -> dict[uuid.UUID, KycDocumentOut]:
    return {d.owner_id: _kyc_out(d) for d in _kyc_rows(session, owner_ids)}


def kyc_file(session: Session, owner_id: uuid.UUID) -> tuple[Path, str]:
    """The stored file and its media type, for an admin. Raises if there is none."""
    rows = _kyc_rows(session, [owner_id])
    if not rows or not _kyc_path(rows[0]).is_file():
        raise KycDocumentNotFoundError()
    return _kyc_path(rows[0]), rows[0].content_type or WEBP


def schedule_kyc_deletion(session: Session, owner_id: uuid.UUID, decided_at: datetime) -> None:
    """A verification decision was made: delete the document 30 days later. Does not commit."""
    for doc in _kyc_rows(session, [owner_id]):
        doc.delete_after = decided_at + timedelta(days=KYC_KEEP_DAYS)
    session.flush()
