"""Proof for a return or a dispute (ADR 0042): photos that only the buyer, the shop and Cartmandu
may see.

They lie apart from listing photos, where the public photo route cannot reach them. Whoever may
read the order gets links that open one photo for one to two hours. The link is the permission:
a plain <img> can show it, and a link that is passed on soon stops working.
"""

import hmac
import uuid
from collections.abc import Sequence
from datetime import UTC, datetime
from pathlib import Path

from sqlalchemy.orm import Session

from app.core.signing import keyed
from app.modules.media import service
from app.modules.media.models import MediaPurpose
from app.modules.media.schemas import MediaOut, PrivatePhoto

HOUR = 3600
URL = "/api/v1/media/evidence/{id}/{width}.webp?until={until}&sig={sig}"
FULL, THUMB = service.WIDTHS[-1], service.WIDTHS[1]


def _signature(media_id: uuid.UUID, width: int, until: int) -> str:
    return keyed(f"evidence:{media_id}:{width}:{until}").hex()


def _until(now: datetime) -> int:
    """The end of the next full hour. The link stays the same for an hour, so a browser that
    asks for the order again does not load the photo again."""
    return (int(now.timestamp()) // HOUR + 2) * HOUR


def link(media_id: uuid.UUID, width: int, *, now: datetime | None = None) -> str:
    until = _until(now or datetime.now(UTC))
    return URL.format(id=media_id, width=width, until=until, sig=_signature(media_id, width, until))


def photo(media_id: uuid.UUID) -> PrivatePhoto:
    return PrivatePhoto(url=link(media_id, FULL), thumb=link(media_id, THUMB))


def open_link(
    media_id: uuid.UUID, width: int, until: int, sig: str, *, now: datetime | None = None
) -> Path:
    """The file behind a link. A wrong or expired one is "not found": never say which."""
    expected = _signature(media_id, width, until)
    if not hmac.compare_digest(expected, sig) or (now or datetime.now(UTC)).timestamp() > until:
        raise service.MediaNotFoundError()
    return service.file_path(media_id, width, MediaPurpose.EVIDENCE)


def store(session: Session, owner_id: uuid.UUID, data: bytes, media_type: str) -> MediaOut:
    """Keep a photo until it is sent with a return, a report or an answer. Commits."""
    saved = service.store(session, owner_id, MediaPurpose.EVIDENCE, data, media_type)
    return saved.model_copy(update=photo(saved.id).model_dump())


def attach(session: Session, owner_id: uuid.UUID, ids: Sequence[uuid.UUID]) -> list[str]:
    """Mark the sender's photos as used. Only ids are kept: links expire. Does not commit."""
    return [str(i) for i in service.claim(session, owner_id, ids, MediaPurpose.EVIDENCE)]
