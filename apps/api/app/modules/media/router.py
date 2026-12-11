"""Photo uploads and the public photo files (ADR 0023)."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request, status
from fastapi.responses import FileResponse

from app.core.deps import DbSession
from app.core.errors import PermissionDeniedError
from app.core.rate_limit import RateLimiter
from app.modules.auth.dependencies import get_current_user, limit_per_user
from app.modules.media import service
from app.modules.media.models import MediaPurpose
from app.modules.media.schemas import MediaOut
from app.modules.users.service import User, UserRole

router = APIRouter(prefix="/media", tags=["media"])
upload_limiter = RateLimiter("media-upload", limit=30, window_seconds=60)
# Who may upload what: sellers photograph listings, buyers their reviews.
ROLES = {MediaPurpose.PRODUCT: UserRole.SELLER, MediaPurpose.REVIEW: UserRole.BUYER}


class WrongRoleError(PermissionDeniedError):
    code = "media_not_allowed"
    title = "Your account cannot upload this kind of photo"


async def image_body(request: Request) -> tuple[bytes, str]:
    """The raw photo, at most 5 MB (checked before and while reading)."""
    media_type = request.headers.get("content-type", "").split(";")[0].strip().lower()
    if media_type not in service.TYPES:
        raise service.NotAnImageError()
    declared = request.headers.get("content-length", "")
    if declared.isdigit() and int(declared) > service.MAX_BYTES:
        raise service.ImageTooLargeError()
    data = bytearray()
    async for chunk in request.stream():
        data += chunk
        if len(data) > service.MAX_BYTES:
            raise service.ImageTooLargeError()
    return bytes(data), media_type


@router.post(
    "",
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(limit_per_user(upload_limiter))],
    summary="Upload a photo for a listing or a review",
    description="The body is the photo itself (`image/jpeg`, `image/png` or `image/webp`, at most "
    "5 MB). It is stored as WebP at 320, 640 and 1200 px with all metadata removed. Attach it "
    "within 24 hours by sending its id with the listing or review, or it is deleted.",
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {
                t: {"schema": {"type": "string", "format": "binary"}} for t in service.TYPES
            },
        }
    },
)
def upload(
    purpose: Annotated[MediaPurpose, Query()],
    body: Annotated[tuple[bytes, str], Depends(image_body)],
    user: Annotated[User, Depends(get_current_user)],
    session: DbSession,
) -> MediaOut:
    if ROLES.get(purpose) != user.role:  # KYC documents have their own route (N12)
        raise WrongRoleError()
    data, media_type = body
    return service.store(session, user.id, purpose, data, media_type)


@router.get(
    "/{media_id}/{width}.webp",
    summary="A stored photo",
    response_class=FileResponse,
    responses={200: {"content": {"image/webp": {}}}},
)
def photo(media_id: uuid.UUID, width: int) -> FileResponse:
    return FileResponse(
        service.file_path(media_id, width),
        media_type="image/webp",
        # Each file never changes: a new photo gets a new id.
        headers={"Cache-Control": "public, max-age=31536000, immutable"},
    )
